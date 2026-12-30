/**
 * Test SQL WP-05 (pemegang estafet, bab kolaborasi & voting akhir bab, notifikasi, alat /dev)
 * terhadap Postgres LOKAL di Docker (`bash supabase/tests/local-db.sh up`).
 * Tidak pernah menyentuh Supabase cloud.
 */
import { execFile, execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const container = 'naratia-wp04-db';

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
const asUser = (uid: string | null, sql: string, testAccount = false) => `
set role ${uid ? 'authenticated' : 'anon'};
select set_config('request.jwt.claims', ${lit(
	uid ? JSON.stringify({ sub: uid, app_metadata: { test_account: testAccount } }) : ''
)}, false) \\g /dev/null
${sql};`;
const run = (uid: string | null, sql: string, testAccount = false) =>
	psql(asUser(uid, sql, testAccount));

const body = (tag: string) =>
	`${tag}: ${'Angin malam membawa bau garam dari dermaga tua di ujung pulau. '.repeat(6)}`.trim();
const proc = `'{"durationMs":12000,"revisions":1}'::jsonb`;

const users = {
	a: randomUUID(),
	b: randomUUID(),
	c: randomUUID()
};
const stories: string[] = [];

async function makeCollabStory(opts: {
	authorIds: string[];
	chapterSize?: number;
	holderId?: string;
	roundNumber?: number;
	preset?: 'kilat' | 'normal' | 'panjang';
	closesOffset?: string;
}) {
	const id = randomUUID();
	const chapter = randomUUID();
	const round = randomUUID();
	const paragraphs = opts.authorIds.map(() => randomUUID());
	const holder = opts.holderId ?? opts.authorIds.at(-1)!;
	stories.push(id);
	await psql(`
		insert into public.stories (id, slug, title, genre, mode, license, created_by, chapter_size, paragraph_count)
		values ('${id}', 'uji5-${id}', 'Cerita Uji ${id.slice(0, 6)}', 'Misteri', 'collab', 'CC BY-NC-SA 4.0',
			'${opts.authorIds[0]}', ${opts.chapterSize ?? 20}, ${opts.authorIds.length});
		insert into public.chapters (id, story_id, number) values ('${chapter}', '${id}', 1);
		insert into public.paragraphs (id, story_id, chapter_id, idx, author_id, body) values
		${opts.authorIds
			.map(
				(author, i) =>
					`('${paragraphs[i]}', '${id}', '${chapter}', ${i + 1}, '${author}', ${lit(body(`P${i + 1}`))})`
			)
			.join(',')};
		insert into public.rounds (id, story_id, number, holder_id, preset, closes_at)
		values ('${round}', '${id}', ${opts.roundNumber ?? opts.authorIds.length + 1}, '${holder}',
			'${opts.preset ?? 'normal'}', now() + interval '${opts.closesOffset ?? '24 hours'}');
	`);
	return { id, chapter, round, paragraphs };
}

async function markAllRead(uid: string, storyId: string) {
	await psql(`
		insert into public.reads (user_id, paragraph_id, story_id, dwell_ms)
		select '${uid}', p.id, p.story_id, 10000
		from public.paragraphs p
		where p.story_id = '${storyId}'
		on conflict (user_id, paragraph_id) do nothing;
	`);
}

/** Memajukan tenggat ronde dan menutupnya dalam satu transaksi agar tidak diserobot worker paralel. */
const expireAndCloseRound = (roundId: string) =>
	psql(`
		begin;
		update public.rounds set closes_at = now() - interval '1 minute' where id = '${roundId}';
		set local role anon;
		select public.close_round('${roundId}');
		commit;
	`);

describe.skipIf(!available())('WP-05 SQL (Postgres lokal)', { timeout: 90_000 }, () => {
	beforeAll(async () => {
		const all = Object.values(users);
		await psql(`
			insert into auth.users (id, email, raw_app_meta_data) values
			${all
				.map(
					(id) =>
						`('${id}', '${id}@uji5.test', '{"provider":"email","providers":["email"]}'::jsonb)`
				)
				.join(',')};
			insert into public.profiles (id, username) values
			${all.map((id) => `('${id}', 'w5_${id.replaceAll('-', '').slice(0, 14)}')`).join(',')};
		`);
	}, 120_000);

	afterAll(async () => {
		const ids = Object.values(users).map(lit).join(',');
		const storyIds = stories.map(lit).join(',');
		await psql(`
			${stories.length ? `delete from public.stories where id in (${storyIds});` : ''}
			delete from auth.users where id in (${ids});
		`);
	});

	describe('hak pemegang estafet (configure_round)', () => {
		it('menolak bukan pemegang, kedua kali, dan saat sudah ada kandidat', async () => {
			const s = await makeCollabStory({
				authorIds: [users.a, users.a, users.a],
				holderId: users.a
			});
			await markAllRead(users.b, s.id);

			// Bukan pemegang estafet
			await expect(
				run(users.b, `select id from public.configure_round('${s.round}', 'kilat', null)`)
			).rejects.toThrow('not_holder');

			// Pemegang mengatur sekali: berhasil, preset & closes_at berubah
			const configured = await run(
				users.a,
				`select preset, constraint_key, holder_configured_at is not null,
					closes_at <= now() + interval '65 minutes'
				 from public.configure_round('${s.round}', 'kilat', 'tanpa_dialog')`
			);
			expect(configured).toBe('kilat|tanpa_dialog|t|t');

			// Mengatur kedua kali ditolak
			await expect(
				run(users.a, `select id from public.configure_round('${s.round}', 'panjang', null)`)
			).rejects.toThrow('round_already_configured');

			// Sudah ada kandidat masuk sebelum diatur: ditolak
			const s2 = await makeCollabStory({ authorIds: [users.a], holderId: users.a });
			await markAllRead(users.b, s2.id);
			await run(
				users.b,
				`select public.submit_candidate('${s2.round}', ${lit(body('Kandidat1'))}, ${proc})`
			);
			await expect(
				run(users.a, `select id from public.configure_round('${s2.round}', 'kilat', null)`)
			).rejects.toThrow('round_has_candidates');
		});

		it('constraint terkunci saat 2 paragraf dan terbuka saat 3 paragraf', async () => {
			const s2 = await makeCollabStory({ authorIds: [users.a, users.a], holderId: users.a });
			await expect(
				run(
					users.a,
					`select id from public.configure_round('${s2.round}', 'normal', 'tanpa_dialog')`
				)
			).rejects.toThrow('constraint_locked');

			// Tanpa constraint tetap boleh walau baru 2 paragraf
			const okWithout = await run(
				users.a,
				`select preset, coalesce(constraint_key, '') from public.configure_round('${s2.round}', 'panjang', null)`
			);
			expect(okWithout).toBe('panjang|');

			// 3 paragraf diterima: constraint diizinkan
			const s3 = await makeCollabStory({
				authorIds: [users.a, users.b, users.a, users.a],
				holderId: users.a
			});
			const okWith = await run(
				users.a,
				`select constraint_key from public.configure_round('${s3.round}', 'normal', 'tanpa_tiba_tiba')`
			);
			expect(okWith).toBe('tanpa_tiba_tiba');
		});
	});

	describe('bab cerita kolaborasi & voting akhir bab', () => {
		it('bab masuk voting tepat di chapter_size, tidak membuka ronde selama voting, lalu lanjut membuka bab baru dengan estafet pemenang', async () => {
			const s = await makeCollabStory({
				authorIds: [users.a, users.b],
				chapterSize: 3,
				holderId: users.b
			});
			await markAllRead(users.c, s.id);

			// Kirim kandidat dari C (1 kandidat -> otomatis diterima jadi ¶3)
			await run(
				users.c,
				`select public.submit_candidate('${s.round}', ${lit(body('Paragraf3'))}, ${proc})`
			);
			expect(await expireAndCloseRound(s.round)).toBe('won');

			// Bab 1 sekarang voting, tidak ada ronde terbuka, next_holder_id = C
			const chState = await psql(`
				select status, voting_closes_at is not null, next_holder_id
				from public.chapters where id = '${s.chapter}';
			`);
			expect(chState).toBe(`voting|t|${users.c}`);
			expect(
				await psql(
					`select count(*) from public.rounds where story_id = '${s.id}' and status = 'open'`
				)
			).toBe('0');

			// Gerbang membaca: A belum membaca ¶3 -> ditolak
			await expect(
				run(users.a, `select public.cast_chapter_vote('${s.chapter}', 'continue')`)
			).rejects.toThrow('reading_incomplete');

			// A baca ¶3 lalu vote lanjut; suara kedua ditolak
			await markAllRead(users.a, s.id);
			await run(users.a, `select public.cast_chapter_vote('${s.chapter}', 'continue')`);
			await expect(
				run(users.a, `select public.cast_chapter_vote('${s.chapter}', 'end')`)
			).rejects.toThrow('already_voted_chapter');

			// Sebelum tenggat tidak bisa ditutup klien
			expect(await run(null, `select public.close_chapter_vote('${s.chapter}')`)).toBe('not_due');

			// Lewati tenggat -> tutup voting -> bab 2 dan ronde baru dengan holder = C (pemenang ¶3)
			await psql(
				`update public.chapters set voting_closes_at = now() - interval '1 minute' where id = '${s.chapter}'`
			);
			expect(await run(null, `select public.close_chapter_vote('${s.chapter}')`)).toBe('continued');

			const after = await psql(`
				select
					(select status || '|' || voting_outcome || '|' || continue_votes || '|' || end_votes
					 from public.chapters where id = '${s.chapter}'),
					(select count(*) from public.chapters where story_id = '${s.id}' and number = 2 and status = 'open'),
					(select holder_id from public.rounds where story_id = '${s.id}' and status = 'open');
			`);
			expect(after).toBe(`closed|continue|1|0|1|${users.c}`);

			// C bisa langsung pakai hak estafet di ronde pertama Bab 2!
			const newRound = await psql(
				`select id from public.rounds where story_id = '${s.id}' and status = 'open'`
			);
			expect(
				await run(
					users.c,
					`select preset from public.configure_round('${newRound}', 'kilat', null)`
				)
			).toBe('kilat');
		});

		it('chapter_size diperkecil di bawah isi bab sekarang memicu voting setelah paragraf berikutnya diterima', async () => {
			const s = await makeCollabStory({
				authorIds: [users.a, users.b, users.a, users.b],
				chapterSize: 20,
				holderId: users.b
			});
			await psql(`update public.stories set chapter_size = 3 where id = '${s.id}'`);
			await markAllRead(users.c, s.id);
			await run(
				users.c,
				`select public.submit_candidate('${s.round}', ${lit(body('Paragraf5'))}, ${proc})`
			);
			expect(await expireAndCloseRound(s.round)).toBe('won');
			expect(await psql(`select status from public.chapters where id = '${s.chapter}'`)).toBe(
				'voting'
			);
		});

		it('voting tamat menang hanya bila end > continue; seri dan kosong berarti lanjut', async () => {
			// 1. Tamat menang (1 end vs 0 continue)
			const sEnd = await makeCollabStory({ authorIds: [users.a, users.b], chapterSize: 3 });
			await markAllRead(users.a, sEnd.id);
			await markAllRead(users.b, sEnd.id);
			await psql(`
				update public.chapters set status = 'voting', voting_closes_at = now() + interval '1 hour', next_holder_id = '${users.b}'
				where id = '${sEnd.chapter}';
				delete from public.rounds where id = '${sEnd.round}';
			`);
			await run(users.a, `select public.cast_chapter_vote('${sEnd.chapter}', 'end')`);
			await psql(
				`update public.chapters set voting_closes_at = now() - interval '1 minute' where id = '${sEnd.chapter}'`
			);
			expect(await run(null, `select public.close_chapter_vote('${sEnd.chapter}')`)).toBe('ended');
			expect(
				await psql(`
					select s.status, c.voting_outcome, c.continue_votes, c.end_votes,
						(select count(*) from public.rounds r where r.story_id = s.id and r.status = 'open')
					from public.stories s join public.chapters c on c.id = '${sEnd.chapter}'
					where s.id = '${sEnd.id}';
				`)
			).toBe('ended|end|0|1|0');

			// 2. Seri (1 continue vs 1 end) -> lanjut
			const sTie = await makeCollabStory({ authorIds: [users.a, users.b], chapterSize: 3 });
			await markAllRead(users.a, sTie.id);
			await markAllRead(users.b, sTie.id);
			await psql(`
				update public.chapters set status = 'voting', voting_closes_at = now() + interval '1 hour', next_holder_id = '${users.b}'
				where id = '${sTie.chapter}';
				delete from public.rounds where id = '${sTie.round}';
			`);
			await run(users.a, `select public.cast_chapter_vote('${sTie.chapter}', 'continue')`);
			await run(users.b, `select public.cast_chapter_vote('${sTie.chapter}', 'end')`);
			await psql(
				`update public.chapters set voting_closes_at = now() - interval '1 minute' where id = '${sTie.chapter}'`
			);
			expect(await run(null, `select public.close_chapter_vote('${sTie.chapter}')`)).toBe(
				'continued'
			);

			// 3. Kosong (0 suara) -> lanjut
			const sEmpty = await makeCollabStory({ authorIds: [users.a, users.b], chapterSize: 3 });
			await psql(`
				update public.chapters set status = 'voting', voting_closes_at = now() - interval '1 minute', next_holder_id = '${users.b}'
				where id = '${sEmpty.chapter}';
				delete from public.rounds where id = '${sEmpty.round}';
			`);
			expect(await psql(`select private.close_due_chapter_votes()`)).toBe('1');
			expect(
				await psql(`select voting_outcome from public.chapters where id = '${sEmpty.chapter}'`)
			).toBe('continue');
		});

		it('penutupan voting bab bersamaan idempoten: hanya satu bab baru dan satu ronde baru', async () => {
			const s = await makeCollabStory({ authorIds: [users.a, users.b], chapterSize: 3 });
			await psql(`
				update public.chapters set status = 'voting', voting_closes_at = now() - interval '1 minute', next_holder_id = '${users.b}'
				where id = '${s.chapter}';
				delete from public.rounds where id = '${s.round}';
			`);
			const results = await Promise.all([
				run(null, `select public.close_chapter_vote('${s.chapter}')`),
				run(null, `select public.close_chapter_vote('${s.chapter}')`),
				run(null, `select public.close_chapter_vote('${s.chapter}')`)
			]);
			expect(results.filter((r) => r === 'continued')).toHaveLength(1);
			expect(results.filter((r) => r === 'already_closed')).toHaveLength(2);
			expect(await psql(`select count(*) from public.chapters where story_id = '${s.id}'`)).toBe(
				'2'
			);
			expect(
				await psql(
					`select count(*) from public.rounds where story_id = '${s.id}' and status = 'open'`
				)
			).toBe('1');
		});

		it('cerita solo tetap berganti bab otomatis tanpa voting', async () => {
			const slug = await run(
				users.a,
				`select public.create_story('Solo Bab', 'Drama', 'solo', ${lit(body('Solo1'))}, ${proc}, false)`
			);
			const storyId = await psql(`select id from public.stories where slug = ${lit(slug)}`);
			stories.push(storyId);
			await psql(`update public.stories set chapter_size = 3 where id = '${storyId}'`);

			await run(
				users.a,
				`select paragraph_idx, chapter_number from public.append_solo_paragraph('${storyId}', ${lit(body('Solo2'))}, ${proc})`
			);
			await run(
				users.a,
				`select paragraph_idx, chapter_number from public.append_solo_paragraph('${storyId}', ${lit(body('Solo3'))}, ${proc})`
			);
			const fourth = await run(
				users.a,
				`select paragraph_idx, chapter_number from public.append_solo_paragraph('${storyId}', ${lit(body('Solo4'))}, ${proc})`
			);
			expect(fourth).toBe('4|2');
			expect(
				await psql(
					`select count(*) from public.chapters where story_id = '${storyId}' and status = 'voting'`
				)
			).toBe('0');
		});
	});

	describe('notifikasi, RLS, dan tidak dobel', () => {
		it('notifikasi menang ronde & hampir ditutup dibuat sekali, hanya ke penulis yang belum memilih', async () => {
			await psql(
				`delete from public.notifications where user_id in (${Object.values(users).map(lit).join(',')})`
			);

			const s = await makeCollabStory({
				authorIds: [users.a, users.b],
				holderId: users.b,
				preset: 'kilat',
				closesOffset: '10 minutes'
			});
			// A dan B adalah penulis di cerita ini; B sudah memilih kandidat C, A belum memilih.
			await markAllRead(users.c, s.id);
			const cand = await run(
				users.c,
				`select public.submit_candidate('${s.round}', ${lit(body('KandidatNotif'))}, ${proc})`
			);
			await markAllRead(users.b, s.id);
			await run(users.b, `select public.cast_vote('${s.round}', '${cand}')`);

			// Kilat <= 15 menit -> hanya A (belum vote) yang dapat notif, bukan B (sudah vote), bukan C (bukan penulis paragraf)
			expect(await psql(`select private.notify_closing_rounds()`)).toBe('1');
			// Dipanggil lagi -> 0 (tidak dobel)
			expect(await psql(`select private.notify_closing_rounds()`)).toBe('0');

			expect(await run(users.a, `select public.unread_notification_count()`)).toBe('1');
			expect(await run(users.b, `select public.unread_notification_count()`)).toBe('0');

			// Tutup ronde -> C menang -> C dapat notif round_won (1x)
			expect(await expireAndCloseRound(s.round)).toBe('won');
			expect(await run(users.c, `select public.unread_notification_count()`)).toBe('1');
			expect(
				await run(users.c, `select kind from public.notifications where round_id = '${s.round}'`)
			).toBe('round_won');

			// Tandai dibaca menurunkan counter O(1)
			expect(await run(users.c, `select public.mark_notifications_read(null)`)).toBe('1');
			expect(await run(users.c, `select public.unread_notification_count()`)).toBe('0');
			// Tidak mempengaruhi notifikasi milik A
			expect(await run(users.a, `select public.unread_notification_count()`)).toBe('1');
		});

		it('RLS: notifikasi dan suara bab hanya terbaca pemiliknya dan menolak tulis langsung', async () => {
			const s = await makeCollabStory({ authorIds: [users.a, users.b], chapterSize: 3 });
			await markAllRead(users.a, s.id);
			await psql(`
				update public.chapters set status = 'voting', voting_closes_at = now() + interval '1 hour'
				where id = '${s.chapter}';
				delete from public.rounds where id = '${s.round}';
			`);
			await run(users.a, `select public.cast_chapter_vote('${s.chapter}', 'continue')`);

			// B dan tamu tidak melihat suara bab milik A
			expect(
				await run(
					users.b,
					`select count(*) from public.chapter_votes where chapter_id = '${s.chapter}'`
				)
			).toBe('0');
			expect(
				await run(
					null,
					`select count(*) from public.chapter_votes where chapter_id = '${s.chapter}'`
				)
			).toBe('0');
			expect(
				await run(
					users.a,
					`select count(*) from public.chapter_votes where chapter_id = '${s.chapter}'`
				)
			).toBe('1');

			// B tidak melihat notifikasi milik A
			const notifCountA = Number(await run(users.a, `select count(*) from public.notifications`));
			expect(notifCountA).toBeGreaterThan(0);
			expect(
				await run(users.b, `select count(*) from public.notifications where user_id = '${users.a}'`)
			).toBe('0');

			// Tulis langsung ke chapter_votes & notifications ditolak (permission denied)
			await expect(
				run(
					users.b,
					`insert into public.chapter_votes (chapter_id, voter_id, choice) values ('${s.chapter}', '${users.b}', 'end')`
				)
			).rejects.toThrow(/permission denied/);
			await expect(
				run(users.a, `update public.notifications set read_at = now() where user_id = '${users.a}'`)
			).rejects.toThrow(/permission denied/);
			await expect(
				run(users.a, `delete from public.notifications where user_id = '${users.a}'`)
			).rejects.toThrow(/permission denied/);
		});

		it('alat /dev ukuran bab & tutup voting bab hanya untuk akun uji dan cerita contoh', async () => {
			await psql(`
				insert into private.app_flags (key, value) values ('dev_tools', true)
				on conflict (key) do update set value = true;
			`);
			const nonSample = await makeCollabStory({ authorIds: [users.a], chapterSize: 20 });

			// Cerita bukan cerita contoh ditolak walau pemanggil akun uji
			await expect(
				run(users.a, `select public.dev_set_chapter_size('${nonSample.id}', 5)`, true)
			).rejects.toThrow('story_not_allowed');

			// Bukan akun uji ditolak
			await expect(
				run(users.a, `select public.dev_set_chapter_size('${nonSample.id}', 5)`, false)
			).rejects.toThrow('test_account_required');

			// Ukuran selain 5 atau 20 ditolak
			await expect(
				run(users.a, `select public.dev_set_chapter_size('${nonSample.id}', 7)`, true)
			).rejects.toThrow('invalid_chapter_size');

			// seed_sample dalam transaksi ROLLBACK agar tidak menambah test_account ke worker paralel lain.
			const sampleResult = await psql(`
				begin;
				select private.seed_test_users('PasswordUjiSementara123!') \\g /dev/null
				select private.seed_sample() \\g /dev/null
				set local role authenticated;
				select set_config('request.jwt.claims', ${lit(
					JSON.stringify({ sub: users.a, app_metadata: { test_account: true } })
				)}, true) \\g /dev/null
				select public.dev_close_chapter_vote((select id from public.stories where slug = 'pasar-malam-terakhir'));
				select
					(select max(number) from public.chapters where story_id = (select id from public.stories where slug = 'pasar-malam-terakhir')),
					(select number from public.rounds where story_id = (select id from public.stories where slug = 'pasar-malam-terakhir') and status = 'open'),
					public.dev_set_chapter_size((select id from public.stories where slug = 'pasar-malam-terakhir'), 5);
				rollback;
			`);
			expect(sampleResult).toBe('continued\n2|4|5');
		});
	});
});
