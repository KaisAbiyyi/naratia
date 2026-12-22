/**
 * Test SQL WP-06 (reads, record_reads, gerbang membaca, kartu) terhadap Postgres LOKAL di Docker.
 * Dilewati kalau container-nya tidak ada (mis. di CI). Tidak pernah menyentuh Supabase cloud.
 *
 *   docker run -d --name naratia-wp06-db -e POSTGRES_PASSWORD=postgres -p 55406:5432 \
 *     public.ecr.aws/supabase/postgres:17.12.0.000
 *   pnpm run test:unit --run reads-cards
 *
 * Nama container bisa diganti lewat NARATIA_TEST_DB_CONTAINER. Migrasi diterapkan otomatis kalau
 * database masih kosong. Setelah migrasi berubah, buat ulang container-nya.
 */
import { execFile, execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { minReadMs } from '../../reading/timing';

const container = process.env.NARATIA_TEST_DB_CONTAINER ?? 'naratia-wp06-db';

function available(): boolean {
	try {
		return (
			execFileSync('docker', ['inspect', '-f', '{{.State.Running}}', container], {
				stdio: ['ignore', 'pipe', 'ignore'],
				timeout: 10_000
			})
				.toString()
				.trim() === 'true'
		);
	} catch {
		return false;
	}
}

/** Menjalankan skrip lewat psql; hasilnya baris-baris output tanpa header. */
function psql(script: string): Promise<string> {
	return new Promise((resolve, reject) => {
		const child = execFile(
			'docker',
			['exec', '-i', container, 'psql', '-U', 'postgres', '-XqAt', '-v', 'ON_ERROR_STOP=1'],
			{ maxBuffer: 4 * 1024 * 1024 },
			(error, stdout, stderr) =>
				error ? reject(new Error(stderr || error.message)) : resolve(stdout.trim())
		);
		child.stdin!.end(script);
	});
}

const lit = (value: string) => `'${value.replaceAll("'", "''")}'`;
const asUser = (uid: string | null, sql: string) => `
set role ${uid ? 'authenticated' : 'anon'};
select set_config('request.jwt.claim.sub', ${lit(uid ?? '')}, false) \\g /dev/null
${sql};`;
const run = (uid: string | null, sql: string) => psql(asUser(uid, sql));

const users = { reader: randomUUID(), other: randomUUID(), writer: randomUUID() };
const noProfile = randomUUID();
const stories: string[] = [];

type Story = { id: string; paragraphs: string[] };

async function makeStory(bodies: string[]): Promise<Story> {
	const id = randomUUID();
	const chapter = randomUUID();
	const paragraphs = bodies.map(() => randomUUID());
	stories.push(id);
	await psql(`
		insert into public.stories (id, slug, title, genre, mode, license, created_by, paragraph_count)
		values ('${id}', 'uji-${id}', 'Uji', 'Uji', 'collab', 'CC', '${users.writer}', ${bodies.length});
		insert into public.chapters (id, story_id, number) values ('${chapter}', '${id}', 1);
		insert into public.paragraphs (id, story_id, chapter_id, idx, author_id, body) values
		${bodies.map((b, i) => `('${paragraphs[i]}', '${id}', '${chapter}', ${i + 1}, '${users.writer}', ${lit(b)})`).join(',')};
	`);
	return { id, paragraphs };
}

const batch = (ids: string[], dwell = 60_000) =>
	lit(JSON.stringify(ids.map((paragraph_id) => ({ paragraph_id, dwell_ms: dwell }))));
const record = async (uid: string | null, ids: string[], dwell?: number) => {
	const out = await run(uid, `select unnest(public.record_reads(${batch(ids, dwell)}::jsonb))`);
	return out ? out.split('\n').sort() : [];
};
const gate = (uid: string, story: string) =>
	run(uid, `select total_count, read_count, remaining from public.reading_gate('${story}')`);
const refill = (uid: string) => psql(`delete from private.read_budgets where user_id = '${uid}'`);
const save = (uid: string | null, paragraph: string, start: number, end: number) =>
	run(
		uid,
		`select id, value, snapshot from public.save_card('${paragraph}', ${start}, ${end})`
	).then((out) => {
		const [id, value, ...snapshot] = out.split('|');
		return { id, value: Number(value), snapshot: snapshot.join('|') };
	});

describe.skipIf(!available())('WP-06 SQL', { timeout: 60_000 }, () => {
	beforeAll(async () => {
		if ((await psql(`select to_regclass('public.stories') is null`)) === 't') {
			const dir = join(process.cwd(), 'supabase', 'migrations');
			for (const file of readdirSync(dir)
				.filter((f) => f.endsWith('.sql'))
				.sort()) {
				await psql(`begin;\n${readFileSync(join(dir, file), 'utf8')}\n;commit;`);
			}
		}
		const all = [...Object.values(users), noProfile];
		await psql(`
			insert into auth.users (id, email) values ${all.map((id) => `('${id}', '${id}@uji.test')`).join(',')};
			insert into public.profiles (id, username) values
			${Object.values(users)
				.map((id) => `('${id}', 'u_${id.replaceAll('-', '').slice(0, 16)}')`)
				.join(',')};
		`);
	}, 120_000);

	afterAll(async () => {
		const ids = [...Object.values(users), noProfile].map(lit).join(',');
		await psql(`
			delete from public.stories where id in (${stories.map(lit).join(',')});
			delete from auth.users where id in (${ids});
		`);
	});

	it('waktu minimum SQL sama dengan TypeScript, termasuk emoji', async () => {
		for (const body of ['Halo.', 'a'.repeat(601), '😀'.repeat(400)]) {
			const out = await psql(`select private.read_min_ms(char_length(${lit(body)}))`);
			expect(Number(out)).toBe(minReadMs(body));
		}
	});

	it('paragraf baru dihitung hanya dengan dwell cukup, dan idempoten', async () => {
		const s = await makeStory(['a'.repeat(600), 'Pendek.']);
		const [long, short] = s.paragraphs;
		await refill(users.reader);
		expect(await gate(users.reader, s.id)).toBe('2|0|2');
		expect(await record(users.reader, [long], 8999)).toEqual([]);
		expect(await record(users.reader, [short], 3999)).toEqual([]);
		expect(await record(users.reader, [long, long, short], 9000)).toEqual([long, short].sort());
		expect(await record(users.reader, [long, short], 9000)).toEqual([long, short].sort());
		expect(await gate(users.reader, s.id)).toBe('2|2|0');
		expect(await record(users.reader, [randomUUID()])).toEqual([]);
	});

	it('paragraf sendiri otomatis terbaca', async () => {
		const s = await makeStory(['Satu.', 'Dua.']);
		expect(await gate(users.writer, s.id)).toBe('2|2|0');
	});

	it('gerbang internal menolak sampai semua terbaca', async () => {
		const s = await makeStory(['Satu.']);
		const check = `select private.assert_read_gate('${s.id}', '${users.reader}')`;
		await expect(psql(check)).rejects.toThrow('reading_incomplete');
		await refill(users.reader);
		await record(users.reader, s.paragraphs);
		expect(await psql(check)).toBe('');
		await expect(run(users.reader, check)).rejects.toThrow('permission denied');
		await expect(gate(users.reader, randomUUID())).rejects.toThrow('story_not_found');
	});

	it('satu panggilan instan tidak bisa mengklaim cerita panjang; kredit terisi lagi', async () => {
		const s = await makeStory(Array.from({ length: 20 }, () => 'a'.repeat(600)));
		await refill(users.other);
		const first = await record(users.other, s.paragraphs);
		expect(first).toEqual(s.paragraphs.slice(0, 3).sort()); // 3 x 9 dtk <= 30 dtk
		expect(await record(users.other, s.paragraphs)).toEqual(first);
		await psql(`update private.read_budgets set refreshed_at = refreshed_at - interval '20 s'
			where user_id = '${users.other}'`);
		expect(await record(users.other, s.paragraphs)).toHaveLength(5);
		expect(await gate(users.other, s.id)).toBe('20|5|15');
	});

	it('paragraf terpanjang (2000 karakter) masih muat dalam kredit', async () => {
		const s = await makeStory(['a'.repeat(2000)]);
		await refill(users.other);
		expect(await record(users.other, s.paragraphs)).toEqual(s.paragraphs);
	});

	it('panggilan serentak menghitung tiap paragraf sekali', async () => {
		const s = await makeStory(['Satu.', 'Dua.', 'Tiga.']);
		await refill(users.reader);
		await Promise.all(Array.from({ length: 6 }, () => record(users.reader, s.paragraphs)));
		expect(await gate(users.reader, s.id)).toBe('3|3|0');
		const credit = await psql(
			`select credit_ms from private.read_budgets where user_id = '${users.reader}'`
		);
		expect(Number(credit)).toBeGreaterThanOrEqual(18_000);
	});

	it('menghapus paragraf menurunkan penghitung', async () => {
		const s = await makeStory(['Satu.', 'Dua.']);
		await refill(users.reader);
		await record(users.reader, s.paragraphs);
		await psql(`delete from public.paragraphs where id = '${s.paragraphs[1]}';
			update public.stories set paragraph_count = 1 where id = '${s.id}'`);
		const count = await psql(`select read_count from private.read_progress
			where story_id = '${s.id}' and user_id = '${users.reader}'`);
		expect(count).toBe('1');
	});

	it('batch tidak sah ditolak', async () => {
		const s = await makeStory(['Satu.']);
		const id = s.paragraphs[0];
		const bad = [
			'{}',
			'[1]',
			'[{"paragraph_id":"x","dwell_ms":5000}]',
			`[{"paragraph_id":"${id}"}]`,
			`[{"paragraph_id":"${id}","dwell_ms":"5000"}]`,
			`[{"paragraph_id":"${id}","dwell_ms":-1}]`,
			`[{"paragraph_id":"${id}","dwell_ms":4000.5}]`,
			`[{"paragraph_id":"${id}","dwell_ms":1e12}]`
		];
		for (const value of bad) {
			await expect(
				run(users.reader, `select public.record_reads(${lit(value)}::jsonb)`),
				value
			).rejects.toThrow('invalid_batch');
		}
		await expect(record(users.reader, Array<string>(51).fill(id))).rejects.toThrow(
			'batch_too_large'
		);
	});

	it('tamu dan akun tanpa profil ditolak', async () => {
		const s = await makeStory(['Satu.']);
		const p = s.paragraphs[0];
		await expect(record(null, s.paragraphs)).rejects.toThrow('permission denied');
		await expect(
			psql(`set role authenticated; select * from public.reading_gate('${s.id}')`)
		).rejects.toThrow('not_authenticated');
		await expect(save(null, p, 0, 3)).rejects.toThrow('permission denied');
		await expect(record(noProfile, s.paragraphs)).rejects.toThrow('profile_required');
		await expect(save(noProfile, p, 0, 3)).rejects.toThrow('profile_required');
		await expect(run(null, 'select * from public.cards')).resolves.toBe('');
		await expect(run(null, 'select * from public.reads')).resolves.toBe('');
	});

	it('pengguna hanya melihat barisnya sendiri dan tidak bisa menulis langsung', async () => {
		const s = await makeStory(['Kalimat uji.']);
		const p = s.paragraphs[0];
		await refill(users.reader);
		await record(users.reader, [p]);
		const card = await save(users.reader, p, 0, 7);
		const seen = (uid: string) =>
			run(
				uid,
				`select (select count(*) from public.cards where paragraph_id = '${p}'),
				(select count(*) from public.reads where paragraph_id = '${p}')`
			);
		expect(await seen(users.reader)).toBe('1|1');
		expect(await seen(users.other)).toBe('0|0');
		expect(await run(users.other, `select public.delete_card('${card.id}')`)).toBe('f');

		for (const sql of [
			`insert into public.reads values ('${users.other}', '${p}', '${s.id}', 9000)`,
			`update public.cards set value = 99`,
			`delete from public.cards`,
			`delete from public.reads`,
			`select * from private.read_progress`,
			`select private.mark_own_paragraphs_read()`
		]) {
			await expect(run(users.other, sql), sql).rejects.toThrow('permission denied');
		}

		expect(await run(users.reader, `select public.delete_card('${card.id}')`)).toBe('t');
		expect(await run(users.reader, `select public.delete_card('${card.id}')`)).toBe('f');
	});

	it('snapshot dipotong server dengan offset UTF-16, emoji utuh', async () => {
		const body = 'Kunci 😀 kuningan 👨‍👩‍👧 é dingin.';
		const s = await makeStory([body]);
		const p = s.paragraphs[0];
		for (const [start, end] of [
			[0, body.length],
			[6, 8],
			[9, body.indexOf(' é')]
		]) {
			expect((await save(users.other, p, start, end)).snapshot).toBe(body.slice(start, end));
		}
		for (const [start, end] of [
			[7, 10],
			[0, 7],
			[-1, 3],
			[3, 3],
			[5, 2],
			[0, body.length + 1]
		]) {
			await expect(save(users.other, p, start, end), `${start}-${end}`).rejects.toThrow(
				'invalid_offsets'
			);
		}
		await expect(save(users.other, p, 5, 6)).rejects.toThrow('empty_quote');
		await expect(save(users.other, p, 0, 1001)).rejects.toThrow('quote_too_long');
		await expect(save(users.other, randomUUID(), 0, 3)).rejects.toThrow('paragraph_not_found');
	});

	it('simpan ulang dan simpan serentak tidak membuat duplikat', async () => {
		const s = await makeStory(['Kalimat uji.']);
		const p = s.paragraphs[0];
		const cards = await Promise.all(Array.from({ length: 5 }, () => save(users.reader, p, 0, 7)));
		expect(new Set(cards.map((c) => c.id)).size).toBe(1);
	});

	it('nilai naik makin jauh ke belakang dan turun kalau sering dikutip', async () => {
		const s = await makeStory(Array.from({ length: 6 }, (_, i) => `Paragraf ${i}.`));
		const [first, , , , , last] = s.paragraphs;
		expect((await save(users.reader, last, 0, 8)).value).toBe(3);
		expect((await save(users.reader, first, 0, 8)).value).toBe(8);
		expect((await save(users.other, first, 0, 8)).value).toBe(7);
	});

	it('batas 30 kartu per menit dan 500 kartu per pengguna', async () => {
		const uid = randomUUID();
		const s = await makeStory(['a'.repeat(600)]);
		const p = s.paragraphs[0];
		await psql(`insert into auth.users (id, email) values ('${uid}', '${uid}@uji.test');
			insert into public.profiles (id, username) values ('${uid}', 'u_${uid.slice(0, 8)}');`);
		const fill = (from: number, to: number, age: string) =>
			psql(`insert into public.cards (user_id, paragraph_id, start_offset, end_offset, snapshot, value, created_at)
				select '${uid}', '${p}', g, g + 1, 'a', 1, now() - interval '${age}'
				from generate_series(${from}, ${to}) g`);
		try {
			await fill(1, 30, '10 s');
			await expect(save(uid, p, 0, 5)).rejects.toThrow('rate_limited');
			await psql(
				`update public.cards set created_at = now() - interval '1 h' where user_id = '${uid}'`
			);
			await fill(31, 500, '1 h');
			await expect(save(uid, p, 0, 5)).rejects.toThrow('card_limit_reached');
			expect((await save(uid, p, 1, 2)).snapshot).toBe('a'); // yang sudah ada tetap bisa
		} finally {
			await psql(`delete from auth.users where id = '${uid}'`);
		}
	});
});
