/**
 * WP-04: aturan ronde (design.md §2), keamanan, dan anonimitas, terhadap Postgres lokal.
 *
 * Siapkan dulu: `bash supabase/tests/local-db.sh up`. Tanpa container itu (misalnya di CI)
 * semua test dilewati. Tidak pernah menyentuh project Supabase mana pun.
 */
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const CONTAINER = 'naratia-wp04-db';
const PSQL = ['exec', '-i', CONTAINER, 'psql', '-qtAX', '-v', 'ON_ERROR_STOP=1'];
const CONNECT = ['-h', '127.0.0.1', '-U', 'postgres', '-d', 'postgres'];

const available =
	spawnSync('docker', ['exec', CONTAINER, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres'], {
		timeout: 10_000
	}).status === 0;

/** Satu sesi psql. Gagal dengan pesan galat Postgres. */
function sql(script: string): Promise<string> {
	return new Promise((resolve, reject) => {
		const child = spawn('docker', [...PSQL, ...CONNECT]);
		let out = '';
		let err = '';
		child.stdout.on('data', (d) => (out += String(d)));
		child.stderr.on('data', (d) => (err += String(d)));
		child.on('close', (code) => (code === 0 ? resolve(out.trim()) : reject(new Error(err))));
		child.stdin.end(script);
	});
}

type User = { id: string; name: string; test: boolean };

/** Awalan sesi: berperan seperti permintaan API. null = tamu. */
function as(user: User | null): string {
	if (!user) return 'set role anon;\n';
	const claims = JSON.stringify({ sub: user.id, app_metadata: { test_account: user.test } });
	return `set request.jwt.claims = '${claims}';\nset role authenticated;\n`;
}

const run = (user: User | null, query: string) => sql(as(user) + query);
const json = async <T>(query: string): Promise<T> =>
	JSON.parse(await sql(`select coalesce(json_agg(t), '[]') from (${query}) t;`)) as T;

const suffix = randomUUID().slice(0, 6);
const newUser = (name: string, test = false): User => ({
	id: randomUUID(),
	name: `${name}_${suffix}`,
	test
});

const holder = newUser('pemegang');
const ani = newUser('ani');
const budi = newUser('budi');
const citra = newUser('citra');
const dedi = newUser('dedi');
const tester = newUser('uji', true);
const users = [holder, ani, budi, citra, dedi, tester];

const BODY = 'x'.repeat(320);
const PROCESS = '{"durationMs": 60000, "revisions": 2}';

type Story = { story: string; round: string };

async function newStory(
	opts: { mode?: 'solo' | 'collab'; holder?: User | null; creator?: User } = {}
): Promise<Story> {
	const story = randomUUID();
	const chapter = randomUUID();
	const round = randomUUID();
	const creator = opts.creator ?? holder;
	const h = opts.holder === undefined ? holder : opts.holder;
	await sql(`
		delete from private.rate_limits;
		insert into public.stories (id, slug, title, genre, mode, license, created_by, paragraph_count)
		values ('${story}', 't-${suffix}-${story.slice(0, 8)}', 'Uji', 'Drama', '${opts.mode ?? 'collab'}',
			'CC', '${creator.id}', 1);
		insert into public.chapters (id, story_id, number) values ('${chapter}', '${story}', 1);
		insert into public.paragraphs (story_id, chapter_id, idx, author_id, body)
		values ('${story}', '${chapter}', 1, '${creator.id}', 'Pembuka.');
		insert into public.rounds (id, story_id, number, holder_id, closes_at)
		values ('${round}', '${story}', 1, ${h ? `'${h.id}'` : 'null'}, now() + interval '1 day');
	`);
	return { story, round };
}

/** Gerbang membaca (WP-06) diuji di blok sendiri; di test lain semua paragraf dianggap terbaca. */
const readAll = (user: User | null, round: string) =>
	user
		? `insert into public.reads (user_id, paragraph_id, story_id, dwell_ms)
			select '${user.id}', p.id, p.story_id, 60000
			from public.rounds r join public.paragraphs p on p.story_id = r.story_id
			where r.id = '${round}' on conflict do nothing;\n`
		: '';

const submitUnread = (user: User | null, round: string, body = BODY) =>
	run(user, `select public.submit_candidate('${round}', '${body}', '${PROCESS}');`);
const voteUnread = (user: User | null, round: string, candidate: string) =>
	run(user, `select public.cast_vote('${round}', '${candidate}');`);
const submit = (user: User | null, round: string, body = BODY) =>
	sql(
		readAll(user, round) +
			as(user) +
			`select public.submit_candidate('${round}', '${body}', '${PROCESS}');`
	);
const vote = (user: User | null, round: string, candidate: string) =>
	sql(readAll(user, round) + as(user) + `select public.cast_vote('${round}', '${candidate}');`);
const pick = (user: User | null, round: string, candidate: string) =>
	run(user, `select public.pick_winner('${round}', '${candidate}');`);
const close = (round: string, user: User | null = null) =>
	run(user, `select public.close_round('${round}');`);
const expire = (round: string) =>
	sql(
		`update public.rounds set closes_at = now() - interval '1 second' where id = '${round}' and status = 'open';`
	);
const expirePick = (round: string) =>
	sql(
		`update public.rounds set pick_until = now() - interval '1 second' where id = '${round}' and pick_until is not null;`
	);
const closeNow = async (round: string) => {
	await expire(round);
	return close(round);
};

type Round = {
	status: string;
	number: number;
	holder_id: string | null;
	winner_candidate_id: string | null;
	extended_count: number;
	vote_extended: boolean;
	candidate_count: number;
	open_for_hours: number;
	pick_until: string | null;
	preset: string;
};

async function rounds(story: string) {
	return json<Round[]>(`
		select *, extract(epoch from closes_at - now()) / 3600 as open_for_hours
		from public.rounds where story_id = '${story}' order by number`);
}

async function state(story: string) {
	const [s] = await json<{ status: string; paragraph_count: number }[]>(
		`select status, paragraph_count from public.stories where id = '${story}'`
	);
	const paragraphs = await json<{ idx: number; author_id: string; body: string }[]>(
		`select idx, author_id, body from public.paragraphs where story_id = '${story}' order by idx`
	);
	return { ...s, paragraphs, rounds: await rounds(story) };
}

const statuses = async (round: string) =>
	Object.fromEntries(
		(
			await json<{ id: string; status: string }[]>(
				`select id, status from public.candidates where round_id = '${round}'`
			)
		).map((c) => [c.id, c.status])
	);

/** Tunggu sampai ada sesi lain yang sedang pg_sleep (artinya sudah memegang kuncinya). */
async function waitForSleeper() {
	for (let i = 0; i < 40; i++) {
		const n = await sql(
			`select count(*) from pg_stat_activity where wait_event = 'PgSleep' and query like '%pg_sleep(3)%';`
		);
		if (n !== '0') return;
	}
	throw new Error('sesi pertama tidak pernah tidur');
}

describe.skipIf(!available)('WP-04 ronde (Postgres lokal)', { timeout: 60_000 }, () => {
	beforeAll(async () => {
		await sql(
			users
				.map(
					(u) => `
			insert into auth.users (id, email, raw_app_meta_data)
			values ('${u.id}', '${u.name}@uji.test', '${JSON.stringify({ test_account: u.test })}');
			insert into public.profiles (id, username) values ('${u.id}', '${u.name}');`
				)
				.join('\n')
		);
	}, 60_000);

	afterAll(async () => {
		const ids = users.map((u) => `'${u.id}'`).join(',');
		await sql(`
			delete from public.stories where created_by in (${ids});
			delete from auth.users where id in (${ids});
			update private.app_flags set value = false where key = 'dev_tools';
		`);
	}, 60_000);

	describe('tabel aturan ronde', () => {
		let s: Story;
		beforeEach(async () => {
			s = await newStory();
		});

		it('ada suara: suara terbanyak menang, paragraf dan ronde berikutnya dibuat', async () => {
			const a = await submit(ani, s.round, 'a'.repeat(300));
			const b = await submit(budi, s.round, 'b'.repeat(300));
			await vote(citra, s.round, b);
			await vote(dedi, s.round, b);
			await vote(holder, s.round, a);

			expect(await closeNow(s.round)).toBe('won');
			const after = await state(s.story);
			expect(after.paragraph_count).toBe(2);
			expect(after.paragraphs[1]).toEqual({ idx: 2, author_id: budi.id, body: 'b'.repeat(300) });
			expect(await statuses(s.round)).toEqual({ [a]: 'lost', [b]: 'won' });
			const [first, next] = after.rounds;
			expect(first).toMatchObject({ status: 'closed', winner_candidate_id: b, candidate_count: 2 });
			expect(next).toMatchObject({
				status: 'open',
				number: 2,
				holder_id: budi.id,
				preset: 'normal',
				candidate_count: 0
			});
			expect(next.open_for_hours).toBeCloseTo(24, 0);
		});

		it('seri: kiriman paling awal menang', async () => {
			const a = await submit(ani, s.round);
			const b = await submit(budi, s.round);
			await vote(citra, s.round, b);
			await vote(dedi, s.round, a);
			expect(await closeNow(s.round)).toBe('won');
			expect((await rounds(s.story))[0].winner_candidate_id).toBe(a);
		});

		it('tanpa suara, 1 kandidat: otomatis diterima', async () => {
			const a = await submit(ani, s.round);
			expect(await closeNow(s.round)).toBe('won');
			expect((await rounds(s.story))[0].winner_candidate_id).toBe(a);
		});

		it('tanpa suara, >1 kandidat: pemegang estafet (bukan kandidat) memilih', async () => {
			const a = await submit(ani, s.round);
			const b = await submit(budi, s.round);
			await expect(pick(holder, s.round, a)).rejects.toThrow('pick_not_allowed');
			expect(await closeNow(s.round)).toBe('awaiting_pick');
			expect(await close(s.round)).toBe('awaiting_pick');
			const [waiting] = await rounds(s.story);
			expect(waiting.status).toBe('open');
			expect(waiting.pick_until).not.toBeNull();

			await expect(vote(citra, s.round, a)).rejects.toThrow('round_closed');
			await expect(submit(citra, s.round)).rejects.toThrow('round_closed');
			await expect(pick(ani, s.round, a)).rejects.toThrow('not_holder');
			await expect(pick(null, s.round, a)).rejects.toThrow('permission denied');
			await expect(pick(holder, s.round, randomUUID())).rejects.toThrow('invalid_candidate');

			await pick(holder, s.round, b);
			const after = await state(s.story);
			expect(after.rounds[0]).toMatchObject({ status: 'closed', winner_candidate_id: b });
			expect(after.rounds[1].holder_id).toBe(budi.id);
			await expect(pick(holder, s.round, a)).rejects.toThrow('pick_not_allowed');
		});

		it('pemegang estafet tidak memilih: diperpanjang sekali, lalu diundi', async () => {
			const a = await submit(ani, s.round);
			const b = await submit(budi, s.round);
			expect(await closeNow(s.round)).toBe('awaiting_pick');
			await expirePick(s.round);
			await expect(pick(holder, s.round, a)).rejects.toThrow('pick_not_allowed');
			expect(await close(s.round)).toBe('extended');
			const [extended] = await rounds(s.story);
			expect(extended).toMatchObject({ extended_count: 1, vote_extended: true, pick_until: null });
			expect(extended.open_for_hours).toBeCloseTo(24, 0);

			expect(await closeNow(s.round)).toBe('won');
			expect([a, b]).toContain((await rounds(s.story))[0].winner_candidate_id);
			expect((await state(s.story)).paragraph_count).toBe(2);
		});

		it('pemegang estafet ikut menulis: langsung diperpanjang, suara susulan menentukan', async () => {
			await submit(holder, s.round);
			const b = await submit(budi, s.round);
			expect(await closeNow(s.round)).toBe('extended');
			expect((await rounds(s.story))[0]).toMatchObject({ vote_extended: true, pick_until: null });
			await vote(citra, s.round, b);
			expect(await closeNow(s.round)).toBe('won');
			expect((await rounds(s.story))[0].winner_candidate_id).toBe(b);
		});

		it('ronde tanpa pemegang estafet: diperpanjang sekali, lalu diundi', async () => {
			s = await newStory({ holder: null });
			await submit(ani, s.round);
			await submit(budi, s.round);
			expect(await closeNow(s.round)).toBe('extended');
			expect(await closeNow(s.round)).toBe('won');
		});

		it('tanpa kandidat: diperpanjang 3 kali, lalu cerita tidur tanpa ronde baru', async () => {
			for (let i = 1; i <= 3; i++) {
				expect(await closeNow(s.round)).toBe('extended');
				expect((await rounds(s.story))[0].extended_count).toBe(i);
			}
			expect(await closeNow(s.round)).toBe('sleeping');
			const after = await state(s.story);
			expect(after.status).toBe('sleeping');
			expect(after.paragraph_count).toBe(1);
			expect(after.rounds).toHaveLength(1);
			expect(after.rounds[0]).toMatchObject({ status: 'closed', winner_candidate_id: null });
		});

		it('perpanjangan karena kosong tidak memakai jatah perpanjangan tanpa suara', async () => {
			expect(await closeNow(s.round)).toBe('extended');
			await submit(ani, s.round);
			await submit(budi, s.round);
			expect(await closeNow(s.round)).toBe('awaiting_pick');
		});
	});

	describe('penutupan', () => {
		it('klien tidak bisa menutup lebih awal', async () => {
			const s = await newStory();
			await submit(ani, s.round);
			expect(await close(s.round)).toBe('not_due');
			expect(await close(s.round, ani)).toBe('not_due');
			await expect(run(ani, `select private.close_round('${s.round}');`)).rejects.toThrow(
				'permission denied'
			);
			await expect(run(ani, `select private.close_due_rounds();`)).rejects.toThrow(
				'permission denied'
			);
			expect((await rounds(s.story))[0].status).toBe('open');
		});

		it('ditutup dua kali: hanya satu paragraf', async () => {
			const s = await newStory();
			await submit(ani, s.round);
			expect(await closeNow(s.round)).toBe('won');
			expect(await close(s.round)).toBe('already_closed');
			const after = await state(s.story);
			expect(after.paragraph_count).toBe(2);
			expect(after.rounds).toHaveLength(2);
		});

		it('dua penutupan bersamaan dan suara terlambat: satu hasil saja', async () => {
			const s = await newStory();
			const a = await submit(ani, s.round);
			await expire(s.round);
			const first = sql(`begin;
				select public.close_round('${s.round}');
				select pg_sleep(3);
				commit;`);
			await waitForSleeper();
			// Keduanya melihat ronde masih 'open', lalu menunggu kunci baris.
			const second = close(s.round);
			const late = vote(citra, s.round, a).then(
				() => 'diterima',
				(e: Error) => e.message
			);
			expect((await first).split('\n')[0]).toBe('won');
			expect(await second).toBe('already_closed');
			expect(await late).toContain('round_closed');
			const after = await state(s.story);
			expect(after.paragraph_count).toBe(2);
			expect(after.rounds).toHaveLength(2);
		});

		it('suara yang sedang berjalan saat tenggat ikut dihitung', async () => {
			const s = await newStory();
			await submit(ani, s.round);
			const b = await submit(budi, s.round);
			await sql(
				`update public.rounds set closes_at = now() + interval '2 seconds' where id = '${s.round}';`
			);
			const voting = sql(`${readAll(citra, s.round)}${as(citra)}begin;
				select public.cast_vote('${s.round}', '${b}');
				select pg_sleep(3);
				commit;`);
			await waitForSleeper();
			await sql('select pg_sleep(2);');
			expect(await close(s.round)).toBe('won');
			await voting;
			expect((await rounds(s.story))[0].winner_candidate_id).toBe(b);
		});

		it('tugas pg_cron menutup semua ronde jatuh tempo saja', async () => {
			const due = await newStory();
			const later = await newStory();
			await submit(ani, due.round);
			await submit(ani, later.round);
			await expire(due.round);
			await sql('select private.close_due_rounds();');
			expect((await rounds(due.story))[0].status).toBe('closed');
			expect((await rounds(later.story))[0].status).toBe('open');
			expect(
				await sql(`select schedule from cron.job where jobname = 'naratia-close-rounds';`)
			).toBe('* * * * *');
		});
	});

	describe('validasi', () => {
		let s: Story;
		beforeEach(async () => {
			s = await newStory();
		});

		it('tamu boleh membaca, tidak boleh menulis', async () => {
			const a = await submit(ani, s.round);
			await expect(submit(null, s.round)).rejects.toThrow('permission denied');
			await expect(vote(null, s.round, a)).rejects.toThrow('permission denied');
			await expect(run(null, `select public.dev_close_round('${s.story}');`)).rejects.toThrow(
				'permission denied'
			);
			expect(await run(null, `select count(*) from public.rounds where id = '${s.round}';`)).toBe(
				'1'
			);
		});

		it('tanpa sesi atau tanpa profil ditolak', async () => {
			const ghost: User = { id: randomUUID(), name: 'hantu', test: false };
			await expect(submitUnread(ghost, s.round)).rejects.toThrow('profile_required');
			await expect(
				sql(
					`set role authenticated; select public.submit_candidate('${s.round}', '${BODY}', '${PROCESS}');`
				)
			).rejects.toThrow('not_authenticated');
		});

		it('panjang 300 sampai 1000 karakter setelah dirapikan', async () => {
			await expect(submit(ani, s.round, 'x'.repeat(299))).rejects.toThrow('invalid_length');
			await expect(submit(ani, s.round, `   ${'x'.repeat(299)}\n\n`)).rejects.toThrow(
				'invalid_length'
			);
			await expect(submit(ani, s.round, 'x'.repeat(1001))).rejects.toThrow('invalid_length');
			await submit(ani, s.round, 'x'.repeat(300));
			await submit(budi, s.round, 'x'.repeat(1000));
			await expect(
				run(citra, `select public.submit_candidate('${s.round}', '${BODY}', '[1]');`)
			).rejects.toThrow('invalid_process');
		});

		it('hanya cerita kolaborasi', async () => {
			const solo = await newStory({ mode: 'solo' });
			await expect(submit(ani, solo.round)).rejects.toThrow('not_collab');
		});

		it('satu kandidat aktif per penulis per ronde', async () => {
			await submit(ani, s.round);
			await expect(submit(ani, s.round)).rejects.toThrow('candidate_exists');
			expect((await rounds(s.story))[0].candidate_count).toBe(1);
		});

		it('tidak bisa memilih tulisan sendiri, dua kali, atau kandidat ronde lain', async () => {
			const a = await submit(ani, s.round);
			const b = await submit(budi, s.round);
			await expect(vote(ani, s.round, a)).rejects.toThrow('own_candidate');
			await vote(citra, s.round, a);
			await expect(vote(citra, s.round, b)).rejects.toThrow('already_voted');
			const other = await newStory();
			const elsewhere = await submit(dedi, other.round);
			await expect(vote(holder, s.round, elsewhere)).rejects.toThrow('invalid_candidate');
			await sql(`update public.candidates set status = 'disqualified' where id = '${b}';`);
			await expect(vote(holder, s.round, b)).rejects.toThrow('invalid_candidate');
		});

		it('kiriman dan suara terlambat ditolak walau ronde belum sempat ditutup', async () => {
			const a = await submit(ani, s.round);
			await expire(s.round);
			await expect(submit(budi, s.round)).rejects.toThrow('round_closed');
			await expect(vote(citra, s.round, a)).rejects.toThrow('round_closed');
		});

		it('gerbang membaca: pilih dan kirim terkunci sampai semua paragraf terbaca', async () => {
			const s = await newStory();
			const c = await submit(ani, s.round);
			await expect(submitUnread(budi, s.round)).rejects.toThrow('reading_incomplete');
			await expect(voteUnread(budi, s.round, c)).rejects.toThrow('reading_incomplete');
			// Galat membatalkan semuanya: tidak ada kandidat, hitungan, atau suara yang tersisa.
			expect((await rounds(s.story))[0].candidate_count).toBe(1);
			expect(await sql(`select count(*) from public.votes where round_id = '${s.round}';`)).toBe(
				'0'
			);
			await vote(budi, s.round, c);
			// Penulis pembuka tidak perlu "membaca" paragrafnya sendiri.
			await submitUnread(holder, s.round);
		});

		it('kiriman dibatasi per jam', async () => {
			await sql(
				`insert into private.rate_limits values ('${ani.id}', 'submit_candidate', now(), 10);`
			);
			await expect(submit(ani, s.round)).rejects.toThrow('rate_limited');
			await sql(
				`update private.rate_limits set window_start = now() - interval '2 hours' where user_id = '${ani.id}';`
			);
			await submit(ani, s.round);
		});
	});

	describe('anonimitas', () => {
		it('selama ronde terbuka penulis dan jumlah suara tertutup, sesudahnya terbuka', async () => {
			const s = await newStory();
			const a = await submit(ani, s.round);
			const b = await submit(budi, s.round);
			await vote(citra, s.round, a);
			const results = `select public.get_round_results('${s.round}');`;

			for (const who of [null, ani, dedi]) {
				await expect(run(who, results)).rejects.toThrow('round_open');
				for (const leak of [
					'select author_id from public.candidates',
					'select * from public.candidates',
					'select c from public.candidates c',
					`select id from public.candidates where author_id = '${ani.id}'`,
					'select 1 from public.candidates c join public.profiles p on p.id = c.author_id'
				]) {
					await expect(run(who, leak), leak).rejects.toThrow('permission denied');
				}
			}
			// Suara orang lain tidak terlihat; suara sendiri terlihat.
			const countVotes = `select count(*) from public.votes where round_id = '${s.round}';`;
			expect(await run(dedi, countVotes)).toBe('0');
			expect(await run(citra, countVotes)).toBe('1');
			expect(await run(ani, `select public.my_candidate_ids('${s.round}');`)).toBe(a);
			expect(await run(dedi, `select public.my_candidate_ids('${s.round}');`)).toBe('');
			await expect(run(null, `select public.my_candidate_ids('${s.round}');`)).rejects.toThrow(
				'permission denied'
			);
			await expect(run(ani, 'select * from private.rate_limits;')).rejects.toThrow(
				'permission denied'
			);

			await closeNow(s.round);
			const rows = await run(
				null,
				`select candidate_id, author_username, vote_count, is_winner
				from public.get_round_results('${s.round}');`
			);
			expect(rows.split('\n')).toEqual([`${a}|${ani.name}|1|t`, `${b}|${budi.name}|0|f`]);
			await expect(run(ani, 'select author_id from public.candidates')).rejects.toThrow(
				'permission denied'
			);
		});
	});

	describe('alat dev', () => {
		const dev = (user: User, fn: string, story: string) =>
			run(user, `select public.${fn}('${story}');`);
		const flag = (on: boolean) =>
			sql(`insert into private.app_flags values ('dev_tools', ${on})
				on conflict (key) do update set value = excluded.value;`);

		it('butuh flag, akun uji, dan cerita uji', async () => {
			const s = await newStory({ creator: tester });
			const real = await newStory({ creator: ani });
			for (const fn of ['dev_close_round', 'dev_advance_time', 'dev_add_test_candidate']) {
				await flag(false);
				await expect(dev(tester, fn, s.story)).rejects.toThrow('dev_tools_disabled');
				await flag(true);
				await expect(dev(ani, fn, s.story)).rejects.toThrow('test_account_required');
				await expect(dev(tester, fn, real.story)).rejects.toThrow('story_not_allowed');
			}
		});

		it('tambah kandidat, majukan waktu, dan tutup sekarang', async () => {
			await flag(true);
			const s = await newStory({ creator: tester, holder: null });
			await dev(tester, 'dev_add_test_candidate', s.story);
			await expect(dev(tester, 'dev_add_test_candidate', s.story)).rejects.toThrow(
				'no_test_account_left'
			);
			expect(await dev(tester, 'dev_advance_time', s.story)).toBe('not_due');
			expect((await rounds(s.story))[0].open_for_hours).toBeCloseTo(23, 0);
			expect(await dev(tester, 'dev_close_round', s.story)).toBe('won');
			expect((await state(s.story)).paragraph_count).toBe(2);
		});
	});
});
