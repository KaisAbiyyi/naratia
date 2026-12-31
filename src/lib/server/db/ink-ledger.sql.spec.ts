/**
 * Test SQL WP-08 (tinta & ledger: semua angka v0.3, batas harian 25/hari WIB,
 * pergantian hari WIB, saldo kurang, pembayaran idempoten, transaksi bersamaan,
 * append-only, RLS, anonimitas, dan skenario prototipe 105)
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

const bodyWith = (tag: string, extra = '') =>
	`${tag}: ${extra} ${'Angin malam menyapu batu karang di sekitar mercusuar tua di tepi pulau. '.repeat(5)}`.trim();
const procSprint = `'{"durationMs":120000,"revisions":2}'::jsonb`;
const procSlow = `'{"durationMs":720000,"revisions":3}'::jsonb`;

const users = {
	a: randomUUID(),
	b: randomUUID(),
	c: randomUUID(),
	broke: randomUUID(),
	concurrent: randomUUID(),
	daily: randomUUID()
};
const stories: string[] = [];

async function balanceOf(uid: string): Promise<number> {
	return Number(await run(uid, 'select public.my_ink_balance()'));
}

async function makeCollabStory(opts: {
	bodies: string[];
	authorIds?: string[];
	preset?: 'kilat' | 'normal' | 'panjang';
	roundNumber?: number;
}) {
	const id = randomUUID();
	const chapter = randomUUID();
	const round = randomUUID();
	const paragraphs = opts.bodies.map(() => randomUUID());
	const authors = opts.authorIds ?? opts.bodies.map(() => users.a);
	stories.push(id);
	await psql(`
		insert into public.stories (id, slug, title, genre, mode, license, created_by, paragraph_count)
		values ('${id}', 'uji8-${id}', 'Cerita Ink ${id.slice(0, 6)}', 'Misteri', 'collab', 'CC BY-NC-SA 4.0',
			'${authors[0]}', ${opts.bodies.length});
		insert into public.chapters (id, story_id, number) values ('${chapter}', '${id}', 1);
		insert into public.paragraphs (id, story_id, chapter_id, idx, author_id, body) values
		${opts.bodies
			.map(
				(b, i) =>
					`('${paragraphs[i]}', '${id}', '${chapter}', ${i + 1}, '${authors[i]}', ${lit(b)})`
			)
			.join(',')};
		insert into public.rounds (id, story_id, number, holder_id, preset, closes_at)
		values ('${round}', '${id}', ${opts.roundNumber ?? opts.bodies.length + 1}, '${authors.at(-1)}',
			'${opts.preset ?? 'normal'}', now() + interval '24 hours');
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

const expireAndCloseRound = (roundId: string) =>
	psql(`
		begin;
		update public.rounds set closes_at = now() - interval '1 minute' where id = '${roundId}';
		set local role anon;
		select public.close_round('${roundId}');
		commit;
	`);

describe.skipIf(!available())(
	'WP-08 SQL Tinta & Ledger (Postgres lokal)',
	{ timeout: 90_000 },
	() => {
		beforeAll(async () => {
			const all = Object.values(users);
			await psql(`
			insert into auth.users (id, email, raw_app_meta_data) values
			${all
				.map(
					(id, i) =>
						`('${id}', 'wp08_${i}_${id.slice(0, 6)}@test.local', '{"test_account":false}'::jsonb)`
				)
				.join(',')}
			on conflict (id) do nothing;
			insert into public.profiles (id, username) values
			${all.map((id, i) => `('${id}', 'u8_${i}_${id.slice(0, 6)}')`).join(',')}
			on conflict (id) do nothing;
		`);
		});

		afterAll(async () => {
			const all = Object.values(users);
			await psql(`
			delete from public.stories where id = any (array[${stories.map(lit).join(',')}]::uuid[]);
			delete from public.stories where created_by = any (array[${all.map(lit).join(',')}]::uuid[]);
			delete from private.rate_limits where user_id = any (array[${all.map(lit).join(',')}]::uuid[]);
			delete from auth.users where id = any (array[${all.map(lit).join(',')}]::uuid[]);
		`);
		});

		it('saldo awal 50 otomatis untuk pengguna baru, dibaca O(1)', async () => {
			expect(await balanceOf(users.a)).toBe(50);
			expect(await balanceOf(users.b)).toBe(50);
			expect(await balanceOf(users.c)).toBe(50);
		});

		it('batas harian 25 WIB: baca +2, suara +3, sisa jatah parsial, gerbang tetap terbuka, pergantian hari WIB', async () => {
			// Buat cerita dengan 15 paragraf oleh user A.
			const s = await makeCollabStory({
				bodies: Array.from({ length: 15 }, (_, i) => bodyWith(`D${i + 1}`))
			});
			const d = users.daily;
			expect(await balanceOf(d)).toBe(50);

			// Baca 12 paragraf (dalam batch 4 agar muat kredit 30s) -> 12 * 2 = +24 tinta (saldo 74).
			for (let start = 0; start < 12; start += 4) {
				await psql(`delete from private.read_budgets where user_id = '${d}'`);
				const batch = s.paragraphs
					.slice(start, start + 4)
					.map((id) => ({ paragraph_id: id, dwell_ms: 12000 }));
				await run(d, `select public.record_reads(${lit(JSON.stringify(batch))}::jsonb)`);
			}
			expect(await balanceOf(d)).toBe(74);

			// Baca paragraf ke-13, 14, 15: sisa jatah 25 - 24 = 1, jadi hanya +1 (saldo 75),
			// tetapi semua 15 paragraf tetap tercatat terbaca dan gerbang terbuka (remaining = 0)!
			await psql(`delete from private.read_budgets where user_id = '${d}'`);
			const rest = s.paragraphs.slice(12).map((id) => ({ paragraph_id: id, dwell_ms: 12000 }));
			await run(d, `select public.record_reads(${lit(JSON.stringify(rest))}::jsonb)`);
			expect(await balanceOf(d)).toBe(75);
			expect(await run(d, `select remaining from public.reading_gate('${s.id}')`)).toBe('0');

			// Beri suara saat jatah harian sudah 25/25: suara tetap berhasil, tinta +0 (saldo tetap 75).
			await markAllRead(users.b, s.id);
			const candB = await run(
				users.b,
				`select public.submit_candidate('${s.round}', ${lit(bodyWith('VoteCap'))}, ${procSlow})`
			);
			await run(d, `select public.cast_vote('${s.round}', '${candB}')`);
			expect(await balanceOf(d)).toBe(75);

			// Cek pergantian hari WIB: 16:59:59 UTC vs 17:00:00 UTC.
			expect(
				await psql(
					`select private.wib_today('2026-12-30 16:59:59+00'::timestamptz), private.wib_today('2026-12-30 17:00:00+00'::timestamptz)`
				)
			).toBe('2026-12-30|2026-12-31');

			// Simulasi hari WIB baru lewat private.award_daily_ink dengan p_at besok: dapat +3 lagi!
			const paidNextDay = await psql(`
			select private.award_daily_ink(
				'${d}', 3, 'cast_vote', 'Memberi suara', 'vote', '${randomUUID()}',
				'test_next_day:${randomUUID()}', clock_timestamp() + interval '1 day'
			);
		`);
			expect(paidNextDay).toBe('3');
			expect(await balanceOf(d)).toBe(78);
		});

		it('kirim -10, sprint +5 (<10m) vs tanpa sprint (>=10m), menang Kilat 45 / Normal 30 / Panjang 24, kalah bersih +5, gugur 0', async () => {
			const presets: Array<{ preset: 'kilat' | 'normal' | 'panjang'; expectedWin: number }> = [
				{ preset: 'kilat', expectedWin: 45 },
				{ preset: 'normal', expectedWin: 30 },
				{ preset: 'panjang', expectedWin: 24 }
			];

			for (const { preset, expectedWin } of presets) {
				const s = await makeCollabStory({ bodies: [bodyWith(`Base-${preset}`)], preset });
				await markAllRead(users.a, s.id);
				await markAllRead(users.b, s.id);
				await markAllRead(users.c, s.id);

				const beforeA = await balanceOf(users.a);
				const beforeB = await balanceOf(users.b);
				const beforeC = await balanceOf(users.c);

				// A kirim dengan sprint (-10 +5 = -5), B kirim lambat (-10), C kirim lambat lalu didiskualifikasi (-10).
				const candA = await run(
					users.a,
					`select public.submit_candidate('${s.round}', ${lit(bodyWith(`A-${preset}`))}, ${procSprint})`
				);
				await run(
					users.b,
					`select public.submit_candidate('${s.round}', ${lit(bodyWith(`B-${preset}`))}, ${procSlow})`
				);
				const candC = await run(
					users.c,
					`select public.submit_candidate('${s.round}', ${lit(bodyWith(`C-${preset}`))}, ${procSlow})`
				);

				expect(await balanceOf(users.a)).toBe(beforeA - 10 + 5);
				expect(await balanceOf(users.b)).toBe(beforeB - 10);
				expect(await balanceOf(users.c)).toBe(beforeC - 10);

				// Tandai C disqualified (seperti WP-09), lalu B memilih A agar A menang.
				await psql(`update public.candidates set status = 'disqualified' where id = '${candC}'`);
				const bBeforeVote = await balanceOf(users.b);
				await run(users.b, `select public.cast_vote('${s.round}', '${candA}')`);
				const bVoteDelta = (await balanceOf(users.b)) - bBeforeVote;

				await expireAndCloseRound(s.round);
				// Tutup ronde kedua kali & panggil hook_pay_ink ulang -> idempoten, tidak bayar dua kali!
				expect(await expireAndCloseRound(s.round)).toBe('already_closed');
				await psql(`select private.hook_pay_ink('${s.round}', '${candA}')`);

				expect(await balanceOf(users.a)).toBe(beforeA - 10 + 5 + expectedWin);
				expect(await balanceOf(users.b)).toBe(beforeB - 10 + bVoteDelta + 5);
				// Disqualified tidak mendapat pengembalian +5!
				expect(await balanceOf(users.c)).toBe(beforeC - 10);
			}
		});

		it('menang tanpa suara: hanya +5 kembali, thread tetap diperbarui tanpa bonus, hasil ronde sesuai ledger', async () => {
			const b1 = bodyWith('Sunyi1', 'Ada jam pasir retak.');
			const s = await makeCollabStory({ bodies: [b1] });
			const st = b1.indexOf('jam pasir');
			const cardC = await run(
				users.c,
				`select id from public.save_card('${s.paragraphs[0]}', ${st}, ${st + 9})`
			);
			const threadId = await run(
				users.c,
				`select thread_id from public.propose_thread('${cardC}', 'Jam pasir')`
			);
			await run(users.a, `select * from public.support_thread('${threadId}')`);
			await run(users.b, `select * from public.support_thread('${threadId}')`);
			await markAllRead(users.a, s.id);
			await run(users.a, `select id from public.save_card('${s.paragraphs[0]}', ${st}, ${st + 9})`);
			const claim = lit(JSON.stringify([{ kind: 'claim', thread_id: threadId, action: 'touch' }]));
			const submit = (round: string, tag: string) =>
				run(
					users.a,
					`select public.submit_candidate('${round}', ${lit(bodyWith(tag, 'Jam pasir itu berhenti.'))}, ${procSlow}, ${claim}::jsonb)`
				);
			const beforeA = await balanceOf(users.a);
			const beforeC = await balanceOf(users.c);
			const paid = (round: string) =>
				run(null, `select ink_paid from public.get_round_results('${round}')`);

			await submit(s.round, 'Sunyi2');
			await expireAndCloseRound(s.round);
			expect(await balanceOf(users.a)).toBe(beforeA - 10 + 5);
			expect(await balanceOf(users.c)).toBe(beforeC);
			expect(await paid(s.round)).toBe('5');
			expect(
				await psql(
					`select last_paragraph_idx, proposer_rewarded_at is null from public.threads where id = '${threadId}'`
				)
			).toBe('2|t');

			// Ronde berikutnya mendapat suara: bonus pengusul belum hangus dan ikut cair.
			const next = await psql(
				`select id from public.rounds where story_id = '${s.id}' and status = 'open'`
			);
			await markAllRead(users.a, s.id);
			await markAllRead(users.b, s.id);
			const cand = await submit(next, 'Ramai3');
			await run(users.b, `select public.cast_vote('${next}', '${cand}')`);
			await expireAndCloseRound(next);
			expect(await balanceOf(users.a)).toBe(beforeA - 20 + 5 + 30 + 5);
			expect(await balanceOf(users.c)).toBe(beforeC + 10);
			expect(await paid(next)).toBe('30');
		});

		it('usul thread -3, bonus pengusul +10 saat pertama diambil orang lain, buat cerita kolaborasi -40, solo gratis 0', async () => {
			const b1 = bodyWith('Prop1', 'Ada lentera kaca yang retak.');
			const s = await makeCollabStory({ bodies: [b1] });
			const st = b1.indexOf('lentera kaca');
			const cardC = await run(
				users.c,
				`select id from public.save_card('${s.paragraphs[0]}', ${st}, ${st + 'lentera kaca'.length})`
			);

			const beforeC = await balanceOf(users.c);
			const threadId = await run(
				users.c,
				`select thread_id from public.propose_thread('${cardC}', 'Lentera kaca')`
			);
			expect(await balanceOf(users.c)).toBe(beforeC - 3);

			await run(users.a, `select * from public.support_thread('${threadId}')`);
			await run(users.b, `select * from public.support_thread('${threadId}')`);

			// A ambil thread usulan C -> C dapat +10, A dapat +5 (normal) + 30 (menang).
			await markAllRead(users.a, s.id);
			await run(
				users.a,
				`select id from public.save_card('${s.paragraphs[0]}', ${st}, ${st + 'lentera kaca'.length})`
			);
			const beforeA = await balanceOf(users.a);
			const candTake = await run(
				users.a,
				`select public.submit_candidate('${s.round}', ${lit(bodyWith('TakeC', 'Lentera itu menyala redup.'))}, ${procSlow},
				${lit(JSON.stringify([{ kind: 'claim', thread_id: threadId, action: 'touch' }]))}::jsonb)`
			);
			await markAllRead(users.b, s.id);
			await run(users.b, `select public.cast_vote('${s.round}', '${candTake}')`);
			await expireAndCloseRound(s.round);

			expect(await balanceOf(users.a)).toBe(beforeA - 10 + 30 + 5);
			expect(await balanceOf(users.c)).toBe(beforeC - 3 + 10);
			expect(
				await psql(
					`select status from public.thread_bonuses where round_id = '${s.round}' and kind = 'proposer_reward'`
				)
			).toBe('paid');

			// Buat cerita kolaborasi -40, cerita solo gratis & tidak menghasilkan tinta.
			const aBeforeCollab = await balanceOf(users.a);
			await run(
				users.a,
				`select public.create_story('Kolab Berbayar', 'Misteri', 'collab', ${lit(bodyWith('KC'))}, ${procSprint}, false)`
			);
			expect(await balanceOf(users.a)).toBe(aBeforeCollab - 40);

			const aBeforeSolo = await balanceOf(users.a);
			const soloSlug = await run(
				users.a,
				`select public.create_story('Solo Gratis', 'Drama', 'solo', ${lit(bodyWith('SG1', 'Cincin batu.'))}, ${procSprint}, false,
				'[{"kind":"open","phrase":"Cincin batu"}]'::jsonb)`
			);
			const soloInfo = await psql(
				`select s.id, p.id, t.id, t.origin_start, t.origin_end from public.stories s join public.paragraphs p on p.story_id = s.id join public.threads t on t.story_id = s.id where s.slug = ${lit(soloSlug)}`
			);
			const [soloId, soloP1, soloT, sSt, sEn] = soloInfo.split('|');
			await run(users.a, `select id from public.save_card('${soloP1}', ${sSt}, ${sEn})`);
			await run(
				users.a,
				`select * from public.append_solo_paragraph('${soloId}', ${lit(bodyWith('SG2', 'Cincin itu hilang.'))}, ${procSprint},
				${lit(JSON.stringify([{ kind: 'claim', thread_id: soloT, action: 'close' }]))}::jsonb)`
			);
			expect(await balanceOf(users.a)).toBe(aBeforeSolo);
		});

		it('saldo tidak boleh minus: tolak buat cerita kolaborasi, kirim kandidat, dan usul thread saat tinta kurang', async () => {
			// Habiskan saldo users.broke dari 50 -> 10 (buat 1 cerita kolaborasi -40), lalu -> 5 (kirim -10 + sprint +5)...
			// Lebih langsung: buat 1 cerita kolab (-40 -> 10), lalu coba buat cerita kolab lagi (-40) -> ditolak!
			await run(
				users.broke,
				`select public.create_story('Cerita Pertama', 'Misteri', 'collab', ${lit(bodyWith('BP1'))}, ${procSlow}, false)`
			);
			expect(await balanceOf(users.broke)).toBe(10);

			await expect(
				run(
					users.broke,
					`select public.create_story('Cerita Kedua', 'Misteri', 'collab', ${lit(bodyWith('BP2'))}, ${procSlow}, false)`
				)
			).rejects.toThrow(/insufficient_ink/);
			expect(await balanceOf(users.broke)).toBe(10);

			// Kurangi jadi 2 tinta lewat usul thread? Usul 3x (-9 -> 1 tinta) pada cerita berbeda/paragraf berbeda:
			const s = await makeCollabStory({
				bodies: [bodyWith('BrokeA'), bodyWith('BrokeB'), bodyWith('BrokeC'), bodyWith('BrokeD')]
			});
			for (let i = 0; i < 3; i++) {
				const card = await run(
					users.broke,
					`select id from public.save_card('${s.paragraphs[i]}', 0, 12)`
				);
				await run(users.broke, `select * from public.propose_thread('${card}', 'Usulan ${i + 1}')`);
			}
			expect(await balanceOf(users.broke)).toBe(1);

			// Usul ke-4 (-3) ditolak!
			const card4 = await run(
				users.broke,
				`select id from public.save_card('${s.paragraphs[3]}', 0, 12)`
			);
			await expect(
				run(users.broke, `select * from public.propose_thread('${card4}', 'Usulan 4')`)
			).rejects.toThrow(/insufficient_ink/);

			// Kirim kandidat (-10) dengan saldo 1 ditolak (walau sprint +5 akan membuatnya seolah 6)!
			await markAllRead(users.broke, s.id);
			await expect(
				run(
					users.broke,
					`select public.submit_candidate('${s.round}', ${lit(bodyWith('BrokeCand'))}, ${procSprint})`
				)
			).rejects.toThrow(/insufficient_ink/);
			expect(await balanceOf(users.broke)).toBe(1);
		});

		it('dua transaksi bersamaan untuk pengguna yang sama terkunci aman, tidak pernah minus atau balapan', async () => {
			// users.concurrent punya saldo 50. Dua panggilan create_story kolaborasi (-40) serentak:
			// tepat SATU berhasil (saldo 10) dan SATU gagal insufficient_ink!
			const call = (tag: string) =>
				run(
					users.concurrent,
					`select public.create_story('Serentak ${tag}', 'Misteri', 'collab', ${lit(bodyWith(tag))}, ${procSlow}, false)`
				);
			const results = await Promise.allSettled([call('T1'), call('T2')]);
			const ok = results.filter((r) => r.status === 'fulfilled');
			const fail = results.filter((r) => r.status === 'rejected');
			expect(ok).toHaveLength(1);
			expect(fail).toHaveLength(1);
			expect(String(fail[0].reason)).toMatch(/insufficient_ink/);
			expect(await balanceOf(users.concurrent)).toBe(10);
		});

		it('append-only & RLS: UPDATE/DELETE ledger ditolak, ledger hanya milik sendiri', async () => {
			await expect(run(null, 'select * from public.ledger')).resolves.toBe('');
			await expect(run(users.a, 'update public.ledger set delta = 999')).rejects.toThrow(
				/permission denied/
			);
			await expect(run(users.a, 'delete from public.ledger')).rejects.toThrow(/permission denied/);
			// Bahkan role postgres tidak boleh UPDATE atau DELETE langsung di ledger!
			await expect(
				psql(`update public.ledger set delta = 999 where user_id = '${users.a}'`)
			).rejects.toThrow(/ledger_immutable/);
			await expect(psql(`delete from public.ledger where user_id = '${users.a}'`)).rejects.toThrow(
				/ledger_immutable/
			);

			// User A hanya melihat baris ledger miliknya sendiri.
			const foreignCount = await run(
				users.a,
				`select count(*) from public.ledger where user_id <> '${users.a}'`
			);
			expect(foreignCount).toBe('0');
		});

		it('skenario prototipe: urutan riwayat tepat dan saldo akhir persis 105', async () => {
			// Akun biasa (non test_account) ditolak menjalankan skenario (di dalam transaksi yang di-rollback).
			await expect(
				psql(`
					begin;
					insert into private.app_flags (key, value) values ('dev_tools', true)
						on conflict (key) do update set value = true;
					set local role authenticated;
					select set_config('request.jwt.claims', ${lit(
						JSON.stringify({ sub: users.a, app_metadata: { test_account: false } })
					)}, true) \\g /dev/null
					select public.dev_run_prototype_scenario();
					rollback;
				`)
			).rejects.toThrow(/test_account_required/);

			// Jalankan skenario prototipe + verifikasi di satu transaksi lalu rollback
			// supaya akun uji & flag dev_tools tidak mengganggu file tes paralel lain.
			const aBalBeforeReset = await balanceOf(users.a);
			const raw = await psql(`
				begin;
				insert into private.app_flags (key, value) values ('dev_tools', true)
					on conflict (key) do update set value = true;
				select private.seed_test_users('PasswordUjiLokal123!') \\g /dev/null

				do $$
				declare
					v_kamu uuid;
					v_out jsonb;
					v_stale integer;
					v_kamu_after_reset integer;
					v_a_after_reset integer;
				begin
					select id into v_kamu from public.profiles where username = 'kamu_uji';
					perform set_config(
						'request.jwt.claims',
						json_build_object('sub', v_kamu, 'app_metadata', json_build_object('test_account', true))::text,
						true
					);
					v_out := public.dev_run_prototype_scenario();

					select s.paragraph_count - t.last_paragraph_idx into v_stale
					from public.threads t
					join public.stories s on s.id = t.story_id
					where s.slug = 'mercusuar-pulau-garam' and t.name = 'Kunci kuningan';

					perform public.dev_reset_sample();
					select l.balance_after into v_kamu_after_reset
					from public.ledger l where l.user_id = v_kamu order by l.id desc limit 1;
					select l.balance_after into v_a_after_reset
					from public.ledger l where l.user_id = '${users.a}' order by l.id desc limit 1;

					perform set_config('naratia.scenario_out', jsonb_build_object(
						'scenario', v_out,
						'staleAfter', v_stale,
						'kamuAfterReset', v_kamu_after_reset,
						'aAfterReset', v_a_after_reset
					)::text, true);
				end;
				$$;

				select current_setting('naratia.scenario_out');
				rollback;
			`);
			const parsed = JSON.parse(raw) as {
				scenario: {
					storySlug: string;
					balance: number;
					entries: { reason: string; delta: number; balanceAfter: number; label: string }[];
				};
				staleAfter: number;
				kamuAfterReset: number;
				aAfterReset: number;
			};

			expect(parsed.scenario.storySlug).toBe('mercusuar-pulau-garam');
			expect(parsed.scenario.balance).toBe(105);

			// Urutan riwayat: initial 50 -> 6x read (+2 = +12 -> 62) -> vote (+3 -> 65) ->
			// submit (-10 -> 55) -> sprint (+5 -> 60) -> win (+30 -> 90) -> thread basi (+15 -> 105).
			const reasons = parsed.scenario.entries.map(
				(e) => `${e.reason}:${e.delta}:${e.balanceAfter}`
			);
			expect(reasons).toEqual([
				'initial_balance:50:50',
				'read_paragraph:2:52',
				'read_paragraph:2:54',
				'read_paragraph:2:56',
				'read_paragraph:2:58',
				'read_paragraph:2:60',
				'read_paragraph:2:62',
				'cast_vote:3:65',
				'candidate_submit:-10:55',
				'sprint_bonus:5:60',
				'round_win:30:90',
				'thread_touch_stale:15:105'
			]);

			// Thread Kunci kuningan sekarang di ¶7 (baru disentuh).
			expect(parsed.staleAfter).toBe(0);

			// Reset data contoh mengembalikan saldo akun uji ke 50 tanpa menyentuh akun non-uji.
			expect(parsed.kamuAfterReset).toBe(50);
			expect(parsed.aAfterReset).toBe(aBalBeforeReset);
		});
	}
);
