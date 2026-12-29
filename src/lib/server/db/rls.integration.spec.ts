/**
 * Test keamanan terhadap database dev sungguhan (docs/work-packages.md, WP-02:
 * "test membuktikan pengguna tidak bisa menulis langsung ke tabel paragraf").
 *
 * Test memakai kunci publishable yang sama dengan browser, jadi yang dibuktikan adalah
 * apa yang BISA dilakukan penyerang lewat API publik. Dilewati kalau env belum diisi.
 * Test ini hanya membaca atau mencoba menulis (dan harus ditolak), jadi data tidak berubah.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { loadEnv } from 'vite';
import { beforeAll, describe, expect, it, vi } from 'vitest';

const env = { ...loadEnv('', process.cwd(), ''), ...process.env };
const url = env.PUBLIC_SUPABASE_URL;
const key = env.PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const password = env.DEV_TEST_PASSWORD;

// Satu test bisa berisi beberapa permintaan berurutan ke Singapura; dari runner CI itu lebih dari 5 detik.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const configured = Boolean(url && key);
const canLogin = configured && Boolean(password);

const ZERO = '00000000-0000-0000-0000-000000000000';
/** Setiap tabel dengan satu kolom uuid miliknya (`votes` dan `reads` tidak punya `id`). */
const WRITE_TABLES = [
	['profiles', 'id'],
	['stories', 'id'],
	['chapters', 'id'],
	['paragraphs', 'id'],
	['rounds', 'id'],
	['candidates', 'id'],
	['votes', 'round_id'],
	['reads', 'paragraph_id'],
	['cards', 'id']
] as const;
/** Kode Postgres insufficient_privilege. */
const DENIED = '42501';

const newClient = () =>
	createClient(url!, key!, {
		auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
	});

async function signedIn(username: string): Promise<SupabaseClient> {
	const client = newClient();
	const { error } = await client.auth.signInWithPassword({
		email: `${username}@naratia.test`,
		password: password!
	});
	if (error) throw new Error(`Masuk sebagai ${username} gagal: ${error.message}`);
	return client;
}

/**
 * Tulis harus ditolak karena izin, bukan karena galat lain (kolom wajib, baris tidak ada).
 * Database ini dipakai bersama: kalau ternyata lolos, ZERO membuatnya tidak mengubah apa pun
 * (INSERT gagal di kolom wajib atau foreign key, UPDATE/DELETE tidak kena baris).
 * Tanpa `.select()`, supaya penolakan tidak datang dari hak baca kolom.
 */
async function expectDenied(client: SupabaseClient, table: string, column: string) {
	const row = { [column]: ZERO };
	const results = {
		insert: await client.from(table).insert(row),
		update: await client.from(table).update(row).eq(column, ZERO),
		delete: await client.from(table).delete().eq(column, ZERO)
	};
	for (const [action, { error }] of Object.entries(results)) {
		expect(error?.code, `${action} ${table}`).toBe(DENIED);
	}
}

describe.skipIf(!configured)('RLS: tamu (anon)', () => {
	let anon: SupabaseClient;
	beforeAll(() => {
		anon = newClient();
	});

	it('boleh membaca cerita, paragraf, ronde, dan view Beranda', async () => {
		for (const table of ['stories', 'chapters', 'paragraphs', 'rounds', 'profiles']) {
			const { data, error } = await anon.from(table).select('id').limit(1);
			expect(error, table).toBeNull();
			expect(data?.length, table).toBe(1);
		}
		const { data, error } = await anon.from('home_stories').select('slug').limit(5);
		expect(error).toBeNull();
		expect(data?.length).toBeGreaterThan(0);
	});

	it.each(WRITE_TABLES)('tidak bisa INSERT, UPDATE, atau DELETE di %s', async (table, column) => {
		await expectDenied(anon, table, column);
	});

	it('tidak bisa memanggil fungsi tulis atau fungsi dev', async () => {
		expect((await anon.rpc('claim_username', { p_username: 'peretas' })).error).not.toBeNull();
		expect((await anon.rpc('dev_reset_sample')).error).not.toBeNull();
	});

	it('suara bersifat rahasia: tamu tidak melihat satu pun', async () => {
		const { data } = await anon.from('votes').select('*');
		expect(data ?? []).toHaveLength(0);
	});

	it('penulis kandidat anonim: kolom author_id tidak bisa dibaca', async () => {
		const bad = await anon.from('candidates').select('author_id').limit(1);
		expect(bad.error).not.toBeNull();
		const star = await anon.from('candidates').select('*').limit(1);
		expect(star.error).not.toBeNull();
		const ok = await anon.from('candidates').select('id, body, status').limit(5);
		expect(ok.error).toBeNull();
		expect(ok.data?.length).toBeGreaterThan(0);
	});

	it('skema private tidak terekspos lewat API', async () => {
		const { error } = await anon.schema('private').from('app_flags').select('*');
		expect(error).not.toBeNull();
	});
});

describe.skipIf(!canLogin)('RLS: pengguna yang sudah masuk', () => {
	let lentera: SupabaseClient;
	beforeAll(async () => {
		lentera = await signedIn('lentera');
	});

	it.each(WRITE_TABLES)('tetap TIDAK bisa menulis langsung ke %s', async (table, column) => {
		await expectDenied(lentera, table, column);
	});

	it('hanya bisa melihat suara sendiri, dan tetap tidak bisa membaca author_id kandidat', async () => {
		const { data } = await lentera.from('votes').select('voter_id');
		const { data: me } = await lentera.auth.getUser();
		for (const row of data ?? []) expect(row.voter_id).toBe(me.user!.id);

		const { error } = await lentera.from('candidates').select('author_id').limit(1);
		expect(error).not.toBeNull();
	});

	it('claim_username menolak nama sistem, nama terpakai, dan format salah', async () => {
		const reserved = await lentera.rpc('claim_username', { p_username: 'admin' });
		expect(reserved.error?.message).toContain('reserved_username');
		const taken = await lentera.rpc('claim_username', { p_username: 'ombak' });
		expect(taken.error?.message).toContain('username_taken');
		const bad = await lentera.rpc('claim_username', { p_username: 'Nama Salah!' });
		expect(bad.error?.message).toContain('invalid_username');
	});

	it('akun uji punya flag test_account di JWT, dan data profilnya cocok', async () => {
		const { data } = await lentera.auth.getUser();
		expect(data.user?.app_metadata.test_account).toBe(true);
		const { data: profile } = await lentera
			.from('profiles')
			.select('username')
			.eq('id', data.user!.id)
			.single();
		expect(profile?.username).toBe('lentera');
	});
});
