/**
 * Test fungsi tulis cerita (WP-03) terhadap database dev, lewat API publik.
 * Dilewati kalau env belum diisi. Cerita yang dibuat dibersihkan lewat dev_reset_sample,
 * yang hanya menghapus cerita buatan akun uji.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { loadEnv } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../../supabase/database.types';

const env = { ...loadEnv('', process.cwd(), ''), ...process.env };
const url = env.PUBLIC_SUPABASE_URL;
const key = env.PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const password = env.DEV_TEST_PASSWORD;

const newClient = () =>
	createClient<Database>(url!, key!, {
		auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
	});

async function signedIn(username: string): Promise<SupabaseClient<Database>> {
	const client = newClient();
	const { error } = await client.auth.signInWithPassword({
		email: `${username}@naratia.test`,
		password: password!
	});
	if (error) throw new Error(`Masuk sebagai ${username} gagal: ${error.message}`);
	return client;
}

const body = (mark: string, length = 320) => `${mark} `.padEnd(length, 'a');
const note = { durationMs: 1000, revisions: 1 };

describe.skipIf(!url || !key || !password)('cerita: create_story & append_solo_paragraph', () => {
	let owner: SupabaseClient<Database>;
	let other: SupabaseClient<Database>;
	let soloId: string;
	let collabId: string;

	const create = (args: Record<string, unknown> = {}) =>
		owner.rpc('create_story', {
			p_title: 'Uji Otomatis WP-03',
			p_genre: 'Drama',
			p_mode: 'solo',
			p_body: body('pembuka'),
			p_process: note,
			...args
		});

	const append = (client: SupabaseClient<Database>, p_body: string, p_process: unknown = note) =>
		client.rpc('append_solo_paragraph', {
			p_story_id: soloId,
			p_body,
			p_process: p_process as never
		});

	const story = async (slug: string) => {
		const { data } = await owner.from('stories').select('*').eq('slug', slug).single();
		return data!;
	};

	beforeAll(async () => {
		[owner, other] = await Promise.all([signedIn('kamu_uji'), signedIn('lentera')]);
		expect((await owner.rpc('dev_reset_sample')).error).toBeNull();

		const solo = await create();
		expect(solo.error).toBeNull();
		soloId = (await story(solo.data as string)).id;
		const collab = await create({ p_mode: 'collab' });
		expect(collab.error).toBeNull();
		collabId = (await story(collab.data as string)).id;
	});

	afterAll(async () => {
		await owner.rpc('dev_reset_sample');
	});

	it('cerita solo: hak dilindungi, tanpa ronde; kolaborasi: CC dan ronde 1 terbuka', async () => {
		const { data } = await owner
			.from('stories')
			.select('id, license, paragraph_count, rounds(number, status)')
			.in('id', [soloId, collabId]);
		const solo = data!.find((s) => s.id === soloId)!;
		const collab = data!.find((s) => s.id === collabId)!;
		expect(solo).toMatchObject({ license: 'Semua hak dilindungi', paragraph_count: 1, rounds: [] });
		expect(collab.license).toBe('CC BY-NC-SA 4.0');
		expect(collab.rounds).toEqual([{ number: 1, status: 'open' }]);
	});

	it('create_story menolak isian tak sah dan tamu', async () => {
		expect((await create({ p_title: 'ab' })).error?.message).toBe('invalid_title');
		expect((await create({ p_genre: 'Lain' })).error?.message).toBe('invalid_genre');
		expect((await create({ p_mode: 'duet' })).error?.message).toBe('invalid_mode');
		expect((await create({ p_body: 'pendek' })).error?.message).toBe('invalid_length');
		const guest = await newClient().rpc('create_story', {
			p_title: 'Tamu',
			p_genre: 'Drama',
			p_mode: 'solo',
			p_body: body('tamu'),
			p_process: note
		});
		expect(guest.error).not.toBeNull();
	});

	it('pemilik menambah paragraf: nomor dan penghitung berurutan, spasi dirapatkan', async () => {
		const { data, error } = await append(owner, `  kedua\n\n\n${body('isi')}  `);
		expect(error).toBeNull();
		expect(data).toEqual([{ paragraph_idx: 2, chapter_number: 1 }]);
		const { data: row } = await owner
			.from('paragraphs')
			.select('body, process_json')
			.eq('story_id', soloId)
			.eq('idx', 2)
			.single();
		expect(row!.body).toBe(`kedua ${body('isi')}`);
		expect(row!.process_json).toEqual(note);
	});

	it('kiriman bersamaan tetap berurutan tanpa nomor ganda', async () => {
		const results = await Promise.all(
			['tiga', 'empat', 'lima'].map((mark) => append(owner, body(mark)))
		);
		for (const r of results) expect(r.error).toBeNull();
		expect(results.map((r) => r.data![0].paragraph_idx).sort()).toEqual([3, 4, 5]);
		const { data } = await owner
			.from('stories')
			.select('paragraph_count, paragraphs(idx)')
			.eq('id', soloId)
			.single();
		expect(data!.paragraph_count).toBe(5);
		expect(data!.paragraphs.map((p) => p.idx).sort()).toEqual([1, 2, 3, 4, 5]);
	});

	it('kiriman ganda paragraf yang sama ditolak', async () => {
		expect((await append(owner, body('ganda'))).error).toBeNull();
		expect((await append(owner, body('ganda'))).error?.message).toBe('duplicate_paragraph');
	});

	it('pengguna lain dan tamu ditolak', async () => {
		expect((await append(other, body('asing'))).error?.message).toBe('not_owner');
		expect((await append(newClient(), body('tamu'))).error).not.toBeNull();
	});

	it('cerita kolaborasi ditolak', async () => {
		const { error } = await owner.rpc('append_solo_paragraph', {
			p_story_id: collabId,
			p_body: body('kolab'),
			p_process: note
		});
		expect(error?.message).toBe('not_solo');
	});

	it('terlalu pendek dan terlalu panjang ditolak, batasnya diterima', async () => {
		for (const bad of [body('x', 299), body('x', 1001), ' '.repeat(400), 'a'.repeat(9000)]) {
			expect((await append(owner, bad)).error?.message).toBe('invalid_length');
		}
		expect((await append(owner, body('min', 300))).error).toBeNull();
		expect((await append(owner, body('maks', 1000))).error).toBeNull();
	});

	it('catatan proses yang aneh ditolak', async () => {
		for (const bad of [
			null,
			[],
			{ durationMs: 1 },
			{ durationMs: '1', revisions: 0 },
			{ durationMs: -1, revisions: 0 },
			{ durationMs: 1.5, revisions: 0 },
			{ durationMs: 1, revisions: 0, html: '<b>' },
			{ durationMs: 1, revisions: 'x'.repeat(500) }
		]) {
			expect((await append(owner, body('proses'), bad)).error?.message).toBe('invalid_process');
		}
	});

	it('tulis langsung ke tabel tetap ditolak, juga oleh pemilik cerita', async () => {
		const insert = await owner.from('paragraphs').insert({
			story_id: soloId,
			chapter_id: soloId,
			idx: 99,
			author_id: soloId,
			body: body('selundup')
		});
		expect(insert.error?.code).toBe('42501');
		const update = await owner
			.from('stories')
			.update({ paragraph_count: 0 } as never)
			.eq('id', soloId)
			.select();
		expect(update.error?.code).toBe('42501');
		const remove = await owner.from('paragraphs').delete().eq('story_id', soloId).select();
		expect(remove.error?.code).toBe('42501');
	});
});
