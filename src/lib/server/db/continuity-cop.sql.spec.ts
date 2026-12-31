/**
 * Test SQL WP-09 (Continuity Cop: RLS, izin, bukti kartu/kalimat, taruhan 10,
 * pembelaan kartu tandingan, putusan unik & kuorum, diskualifikasi & kirim ulang,
 * tidak sah -> taruhan ke penulis, seri/kosong -> sengketa, luka kontinuitas +
 * thread plot hole +40, idempoten, transaksi bersamaan, anonimitas, dan skenario /dev)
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
const procSlow = `'{"durationMs":720000,"revisions":3}'::jsonb`;

const users = {
	author: randomUUID(),
	reporter: randomUUID(),
	r1: randomUUID(),
	r2: randomUUID(),
	r3: randomUUID(),
	broke: randomUUID(),
	author2: randomUUID(),
	reporter2: randomUUID(),
	proposer: randomUUID(),
	outsider: randomUUID()
};
const stories: string[] = [];

async function balanceOf(uid: string): Promise<number> {
	return Number(await run(uid, 'select public.my_ink_balance()'));
}

async function makeCollabStory(bodies: string[], holderId: string = users.author) {
	const id = randomUUID();
	const chapter = randomUUID();
	const round = randomUUID();
	const paragraphs = bodies.map(() => randomUUID());
	stories.push(id);
	await psql(`
		insert into public.stories (id, slug, title, genre, mode, license, created_by, paragraph_count)
		values ('${id}', 'uji9-${id}', 'Cerita Cop ${id.slice(0, 6)}', 'Misteri', 'collab', 'CC BY-NC-SA 4.0',
			'${users.author}', ${bodies.length});
		insert into public.chapters (id, story_id, number) values ('${chapter}', '${id}', 1);
		insert into public.paragraphs (id, story_id, chapter_id, idx, author_id, body) values
		${bodies
			.map(
				(b, i) =>
					`('${paragraphs[i]}', '${id}', '${chapter}', ${i + 1}, '${users.author}', ${lit(b)})`
			)
			.join(',')};
		insert into public.rounds (id, story_id, number, holder_id, preset, closes_at)
		values ('${round}', '${id}', ${bodies.length + 1}, '${holderId}', 'normal', now() + interval '24 hours');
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
	'WP-09 SQL Continuity Cop (Postgres lokal)',
	{ timeout: 90_000 },
	() => {
		beforeAll(async () => {
			const all = Object.values(users);
			await psql(`
				insert into auth.users (id, email, raw_app_meta_data) values
				${all
					.map(
						(id, i) =>
							`('${id}', 'wp09_${i}_${id.slice(0, 6)}@test.local', '{"test_account":false}'::jsonb)`
					)
					.join(',')}
				on conflict (id) do nothing;
				insert into public.profiles (id, username) values
				${all.map((id, i) => `('${id}', 'u9_${i}_${id.slice(0, 6)}')`).join(',')}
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

		it('RLS, izin, validasi bukti server, pembelaan, dan anonimitas penulis selama ronde berjalan', async () => {
			const p1Body = bodyWith('P1', 'Sekar adalah putri tunggal penjaga mercusuar.');
			const s = await makeCollabStory([p1Body]);
			await markAllRead(users.author, s.id);
			await markAllRead(users.reporter, s.id);

			const cand = await run(
				users.author,
				`select public.submit_candidate('${s.round}', ${lit(bodyWith('Seruni', 'Seruni adalah putri tunggal penjaga.'))}, ${procSlow})`
			);

			// Tulis langsung ke 3 tabel WP-09 ditolak.
			await expect(
				run(
					users.reporter,
					`insert into public.objections (story_id, round_id, candidate_id, reporter_id, reason_key, reason_text)
					 values ('${s.id}', '${s.round}', '${cand}', '${users.reporter}', 'nama_tokoh', 'Alasan langsung ditolak.')`
				)
			).rejects.toThrow(/permission denied/);
			await expect(
				run(
					users.reporter,
					`insert into public.objection_evidences (objection_id, side, paragraph_id, paragraph_idx, start_offset, end_offset, snapshot)
					 values ('${randomUUID()}', 'reporter', '${s.paragraphs[0]}', 1, 0, 5, 'palsu')`
				)
			).rejects.toThrow(/permission denied/);
			await expect(
				run(
					users.r1,
					`insert into public.objection_rulings (objection_id, user_id, verdict)
					 values ('${randomUUID()}', '${users.r1}', 'valid')`
				)
			).rejects.toThrow(/permission denied/);

			// Tidak boleh melaporkan kandidat sendiri.
			const st = p1Body.indexOf('Sekar adalah putri tunggal');
			const en = st + 'Sekar adalah putri tunggal penjaga mercusuar.'.length;
			const directEv = lit(JSON.stringify([{ paragraph_id: s.paragraphs[0], start: st, end: en }]));
			await expect(
				run(
					users.author,
					`select public.file_objection('${cand}', 'nama_tokoh', 'Melaporkan diri sendiri harus ditolak.', ${directEv}::jsonb)`
				)
			).rejects.toThrow(/own_candidate/);

			// Kartu milik orang lain tidak bisa dipakai sebagai bukti.
			const otherCard = await run(
				users.r1,
				`select id from public.save_card('${s.paragraphs[0]}', ${st}, ${en})`
			);
			await expect(
				run(
					users.reporter,
					`select public.file_objection('${cand}', 'nama_tokoh', 'Memakai kartu orang lain harus ditolak.',
					 ${lit(JSON.stringify([{ card_id: otherCard }]))}::jsonb)`
				)
			).rejects.toThrow(/card_not_found/);

			// Pelapor mengajukan keberatan dengan kalimat langsung -> server memotong snapshot & potong -10.
			const repBefore = await balanceOf(users.reporter);
			const objId = await run(
				users.reporter,
				`select public.file_objection('${cand}', 'nama_tokoh', 'Putri penjaga bernama Sekar, bukan Seruni.', ${directEv}::jsonb)`
			);
			expect(await balanceOf(users.reporter)).toBe(repBefore - 10);

			// Snapshot benar-benar dipotong server dari paragraf (bukan dari klien).
			expect(
				await run(
					null,
					`select snapshot from public.objection_evidences where objection_id = '${objId}' and side = 'reporter'`
				)
			).toBe('Sekar adalah putri tunggal penjaga mercusuar.');

			// Hanya penulis kandidat yang boleh membela.
			await expect(
				run(
					users.r1,
					`select public.defend_objection('${objId}', ${directEv}::jsonb, 'Bukan penulis tidak boleh membela.')`
				)
			).rejects.toThrow(/not_candidate_author/);

			// Penulis membela dengan kartu tandingan.
			const authorCard = await run(
				users.author,
				`select id from public.save_card('${s.paragraphs[0]}', 0, 15)`
			);
			await run(
				users.author,
				`select public.defend_objection('${objId}', ${lit(JSON.stringify([{ card_id: authorCard }]))}::jsonb, 'Seruni adalah nama panggilan Sekar di luar pulau.')`
			);
			// Pembelaan kedua ditolak.
			await expect(
				run(
					users.author,
					`select public.defend_objection('${objId}', ${lit(JSON.stringify([{ card_id: authorCard }]))}::jsonb, 'Coba bela dua kali.')`
				)
			).rejects.toThrow(/already_defended/);

			// ANONIMITAS: selama ronde berjalan, tidak ada kolom/baris publik yang membocorkan author_id!
			await expect(
				run(users.r1, `select author_id from public.candidates where id = '${cand}'`)
			).rejects.toThrow(/permission denied/);
			const objDump = await run(
				users.r1,
				`select row_to_json(o)::text from public.objections o where o.id = '${objId}'`
			);
			const evDump = await run(
				users.r1,
				`select coalesce(json_agg(e), '[]')::text from public.objection_evidences e where e.objection_id = '${objId}'`
			);
			expect(objDump).not.toContain(users.author);
			expect(evDump).not.toContain(users.author);

			// Pelapor & penulis kandidat tidak boleh ikut memutus.
			await expect(
				run(users.reporter, `select * from public.rule_objection('${objId}', 'valid')`)
			).rejects.toThrow(/own_objection/);
			await expect(
				run(users.author, `select * from public.rule_objection('${objId}', 'invalid')`)
			).rejects.toThrow(/own_candidate/);

			// r1 memutus 1x -> belum cukup kuorum (tetap 'open'), dan r2 tidak melihat baris ruling r1 (RLS select_own).
			expect(
				await run(users.r1, `select status from public.rule_objection('${objId}', 'valid')`)
			).toBe('open');
			expect(
				await run(
					users.r2,
					`select count(*) from public.objection_rulings where objection_id = '${objId}'`
				)
			).toBe('0');
			await expect(
				run(users.r1, `select * from public.rule_objection('${objId}', 'valid')`)
			).rejects.toThrow(/already_ruled/);

			// r2 memutus valid -> 2 vs 0 -> langsung putus sah saat ronde berjalan!
			expect(
				await run(users.r2, `select status from public.rule_objection('${objId}', 'valid')`)
			).toBe('valid');
			// Pelapor dapat +25 (net +15), kandidat jadi disqualified, candidate_count turun jadi 0.
			expect(await balanceOf(users.reporter)).toBe(repBefore - 10 + 25);
			expect(
				await psql(
					`select c.status, r.candidate_count from public.candidates c join public.rounds r on r.id = c.round_id where c.id = '${cand}'`
				)
			).toBe('disqualified|0');

			// Tidak bisa dibayar dua kali walau settle_objection dipanggil ulang.
			await psql(`select private.settle_objection('${objId}', 'valid', 'in_round')`);
			expect(await balanceOf(users.reporter)).toBe(repBefore - 10 + 25);

			// KIRIM ULANG: penulis yang didiskualifikasi bisa merevisi & mengirim ulang selama ronde berjalan (-10 lagi)!
			const authorBeforeResubmit = await balanceOf(users.author);
			const candRevised = await run(
				users.author,
				`select public.submit_candidate('${s.round}', ${lit(bodyWith('SekarRevisi', 'Sekar yang sebenarnya dicari Raka.'))}, ${procSlow})`
			);
			expect(candRevised).not.toBe(cand);
			expect(await balanceOf(users.author)).toBe(authorBeforeResubmit - 10);

			// Tutup ronde dengan suara ke kandidat revisi -> penulis menang (+30), kandidat lama yang gugur TIDAK dapat +5!
			await markAllRead(users.r1, s.id);
			await run(users.r1, `select public.cast_vote('${s.round}', '${candRevised}')`);
			await expireAndCloseRound(s.round);
			expect(await balanceOf(users.author)).toBe(authorBeforeResubmit - 10 + 30);
		});

		it('keberatan tidak sah memindahkan taruhan 10 ke penulis kandidat dan kandidat tetap aktif', async () => {
			const p1Body = bodyWith('Inv1', 'Lampu menyala setiap Kamis malam.');
			const s = await makeCollabStory([p1Body]);
			await markAllRead(users.author, s.id);
			await markAllRead(users.reporter, s.id);
			await markAllRead(users.r1, s.id);

			const cand = await run(
				users.author,
				`select public.submit_candidate('${s.round}', ${lit(bodyWith('Konsisten'))}, ${procSlow})`
			);

			const repBefore = await balanceOf(users.reporter);
			const authBefore = await balanceOf(users.author);
			const ev = lit(JSON.stringify([{ paragraph_id: s.paragraphs[0], start: 0, end: 25 }]));
			const objId = await run(
				users.reporter,
				`select public.file_objection('${cand}', 'waktu_tidak_cocok', 'Tuduhan tidak tepat terhadap kandidat ini.', ${ev}::jsonb)`
			);
			expect(await balanceOf(users.reporter)).toBe(repBefore - 10);

			// r1 memutus tidak sah (0 vs 1), lalu ronde ditutup -> taruhan 10 pindah ke penulis!
			await run(users.r1, `select * from public.rule_objection('${objId}', 'invalid')`);
			await run(users.r1, `select public.cast_vote('${s.round}', '${cand}')`);
			await expireAndCloseRound(s.round);

			// Idempoten: tutup ulang tidak bayar dua kali.
			expect(await expireAndCloseRound(s.round)).toBe('already_closed');

			expect(await psql(`select status from public.objections where id = '${objId}'`)).toBe(
				'invalid'
			);
			expect(await balanceOf(users.reporter)).toBe(repBefore - 10);
			// Penulis dapat +10 (taruhan keberatan tidak sah) + 30 (menang ronde).
			expect(await balanceOf(users.author)).toBe(authBefore + 10 + 30);

			// Ledger penulis yang menerima taruhan tidak bisa dibaca orang lain (RLS).
			expect(
				await run(
					users.reporter,
					`select count(*) from public.ledger where user_id = '${users.author}'`
				)
			).toBe('0');
		});

		it('tanpa putusan atau seri saat ronde ditutup -> sengketa; menang -> luka kontinuitas + plot hole (+40 saat ditutup)', async () => {
			const p1Body = bodyWith('Disp1', 'Di dapur Raka menemukan foto Sekar, putri sang penjaga.');
			const s = await makeCollabStory([p1Body]);
			await markAllRead(users.author, s.id);
			await markAllRead(users.reporter, s.id);
			await markAllRead(users.r1, s.id);
			await markAllRead(users.r2, s.id);

			const candBad = await run(
				users.author,
				`select public.submit_candidate('${s.round}', ${lit(bodyWith('SeruniWin', 'Raka mencari Seruni di tebing utara.'))}, ${procSlow})`
			);
			const candLose = await run(
				users.r3,
				`select public.submit_candidate('${s.round}', ${lit(bodyWith('KalahDisp'))}, ${procSlow})`
			).catch(async () => {
				await markAllRead(users.r3, s.id);
				return run(
					users.r3,
					`select public.submit_candidate('${s.round}', ${lit(bodyWith('KalahDisp'))}, ${procSlow})`
				);
			});

			const ev = lit(JSON.stringify([{ paragraph_id: s.paragraphs[0], start: 0, end: 30 }]));
			// Keberatan 1 pada candBad: seri 1 vs 1 saat ronde ditutup -> jadi sengketa!
			const repBefore = await balanceOf(users.reporter);
			const objWin = await run(
				users.reporter,
				`select public.file_objection('${candBad}', 'nama_tokoh', 'Sekar bukan Seruni di foto dapur.', ${ev}::jsonb)`
			);
			await run(users.r1, `select * from public.rule_objection('${objWin}', 'valid')`);
			await run(users.r2, `select * from public.rule_objection('${objWin}', 'invalid')`);

			// Keberatan 2 pada candLose: tanpa putusan (0 vs 0) -> kandidat kalah -> taruhan kembali +10!
			const r1Before = await balanceOf(users.r1);
			const objLose = await run(
				users.r1,
				`select public.file_objection('${candLose}', 'kontinuitas_lain', 'Keberatan tanpa putusan pada kandidat kalah.', ${ev}::jsonb)`
			);

			// r1 memilih candBad agar candBad menang dengan sengketa.
			await run(users.r1, `select public.cast_vote('${s.round}', '${candBad}')`);
			const r1AfterVote = await balanceOf(users.r1);
			await expireAndCloseRound(s.round);

			// Keberatan pada kandidat kalah dibatalkan & taruhan 10 kembali ke r1.
			expect(await psql(`select status from public.objections where id = '${objLose}'`)).toBe(
				'dismissed'
			);
			expect(await balanceOf(users.r1)).toBe(r1AfterVote + 10);
			expect(r1Before).toBeGreaterThan(0);

			// Keberatan pada pemenang menempel ke ¶2 dengan status 'dispute', wound masih false.
			const dispState = await psql(`
				select o.status, p.idx, p.wound, o.wound_thread_id is null
				from public.objections o
				join public.paragraphs p on p.id = o.paragraph_id
				where o.id = '${objWin}'
			`);
			expect(dispState).toBe('dispute|2|f|t');

			// Pasca-ronde: r3 memberi putusan valid (jadi 2 valid vs 1 invalid) -> luka kontinuitas + thread plot_hole!
			const ruleOut = await run(
				users.r3,
				`select status || '|' || coalesce(wound_thread_id::text, '') from public.rule_objection('${objWin}', 'valid')`
			);
			const [finalStatus, plotHoleThreadId] = ruleOut.split('|');
			expect(finalStatus).toBe('valid');
			expect(plotHoleThreadId).toMatch(/^[0-9a-f-]{36}$/);

			// Paragraf 2 ditandai wound = true, thread plot_hole terbuka, pelapor dibayar +25.
			expect(
				await psql(`select wound from public.paragraphs where story_id = '${s.id}' and idx = 2`)
			).toBe('t');
			expect(
				await psql(`select kind, status from public.threads where id = '${plotHoleThreadId}'`)
			).toBe('plot_hole|open');
			expect(await balanceOf(users.reporter)).toBe(repBefore - 10 + 25);

			// Menutup thread plot_hole di ronde berikutnya membayar +40!
			const nextRound = await psql(
				`select id from public.rounds where story_id = '${s.id}' and status = 'open'`
			);
			const p2Id = await psql(
				`select id from public.paragraphs where story_id = '${s.id}' and idx = 2`
			);
			await markAllRead(users.r2, s.id);
			await markAllRead(users.r3, s.id);
			await run(users.r2, `select id from public.save_card('${p2Id}', 0, 20)`);

			const r2BeforePatch = await balanceOf(users.r2);
			const claim = lit(
				JSON.stringify([{ kind: 'claim', thread_id: plotHoleThreadId, action: 'close' }])
			);
			const patchCand = await run(
				users.r2,
				`select public.submit_candidate('${nextRound}', ${lit(bodyWith('Tambal', 'Ternyata Sekar memakai nama samaran Seruni saat pergi dari pulau.'))}, ${procSlow}, ${claim}::jsonb)`
			);
			await run(users.r3, `select public.cast_vote('${nextRound}', '${patchCand}')`);
			await expireAndCloseRound(nextRound);

			// r2: -10 kirim + 30 menang Normal + 40 tambal luka kontinuitas = +60 net!
			expect(await balanceOf(users.r2)).toBe(r2BeforePatch - 10 + 30 + 40);
			expect(await psql(`select status from public.threads where id = '${plotHoleThreadId}'`)).toBe(
				'closed'
			);
			expect(
				await psql(
					`select kind, amount, status from public.thread_bonuses where round_id = '${nextRound}' and thread_id = '${plotHoleThreadId}'`
				)
			).toBe('close_plot_hole|40|paid');
		});

		it('ronde diperpanjang: keberatan tetap terbuka, masih bisa dibela dan diputus, lalu dibayar sekali', async () => {
			const p1Body = bodyWith('P1', 'Sekar adalah putri tunggal penjaga mercusuar.');
			const s = await makeCollabStory([p1Body]);
			const ev = lit(JSON.stringify([{ paragraph_id: s.paragraphs[0], start: 0, end: 15 }]));
			for (const uid of [users.author, users.r3, users.reporter, users.r1, users.r2]) {
				await markAllRead(uid, s.id);
			}
			// Pemegang estafet ikut menulis dan tidak ada suara: ronde diperpanjang, bukan ditutup.
			const cand = await run(
				users.author,
				`select public.submit_candidate('${s.round}', ${lit(bodyWith('PanjangA'))}, ${procSlow})`
			);
			await run(
				users.r3,
				`select public.submit_candidate('${s.round}', ${lit(bodyWith('PanjangB'))}, ${procSlow})`
			);
			const objId = await run(
				users.reporter,
				`select public.file_objection('${cand}', 'nama_tokoh', 'Nama tokoh berbeda dari paragraf satu.', ${ev}::jsonb)`
			);

			expect(await expireAndCloseRound(s.round)).toBe('extended');
			expect(await run(null, `select status from public.objections where id = '${objId}'`)).toBe(
				'open'
			);

			await run(users.author, `select public.defend_objection('${objId}', ${ev}::jsonb, null)`);
			const before = await balanceOf(users.reporter);
			await run(users.r1, `select * from public.rule_objection('${objId}', 'valid')`);
			await run(users.r2, `select * from public.rule_objection('${objId}', 'valid')`);
			expect(await balanceOf(users.reporter)).toBe(before + 25);

			// Kandidat yang gugur tidak ikut menang; penutupan berikutnya tidak membayar lagi.
			expect(await expireAndCloseRound(s.round)).toBe('won');
			expect(await balanceOf(users.reporter)).toBe(before + 25);
			expect(await psql(`select status from public.candidates where id = '${cand}'`)).toBe(
				'disqualified'
			);
		});

		it('ronde diperpanjang tanpa putusan lalu tutup kedua: pemenang jadi dispute ber-paragraph_id, lainnya dismissed (+10 sekali)', async () => {
			const p1Body = bodyWith('ExtDisp', 'Lampu menara menyala setiap Kamis malam.');
			const s = await makeCollabStory([p1Body], users.author2);
			const ev = lit(JSON.stringify([{ paragraph_id: s.paragraphs[0], start: 0, end: 20 }]));
			for (const uid of [users.author2, users.r3, users.reporter2, users.r1]) {
				await markAllRead(uid, s.id);
			}

			// Pemegang estafet (author2) ikut menulis & tanpa suara -> penutupan pertama memperpanjang ronde.
			const candA = await run(
				users.author2,
				`select public.submit_candidate('${s.round}', ${lit(bodyWith('ExtA'))}, ${procSlow})`
			);
			const candB = await run(
				users.r3,
				`select public.submit_candidate('${s.round}', ${lit(bodyWith('ExtB'))}, ${procSlow})`
			);
			const objA = await run(
				users.reporter2,
				`select public.file_objection('${candA}', 'nama_tokoh', 'Keberatan tanpa putusan pada kandidat A.', ${ev}::jsonb)`
			);
			const objB = await run(
				users.r1,
				`select public.file_objection('${candB}', 'waktu_tidak_cocok', 'Keberatan tanpa putusan pada kandidat B.', ${ev}::jsonb)`
			);

			expect(await expireAndCloseRound(s.round)).toBe('extended');
			expect(
				await psql(
					`select status || '|' || (paragraph_id is null) from public.objections where id = '${objA}'`
				)
			).toBe('open|true');
			expect(
				await psql(
					`select status || '|' || (paragraph_id is null) from public.objections where id = '${objB}'`
				)
			).toBe('open|true');

			const balRepA = await balanceOf(users.reporter2);
			const balRepB = await balanceOf(users.r1);

			// Penutupan kedua (masih tanpa suara -> diundi): pemenang jadi 'dispute' + paragraph_id terisi,
			// kandidat kalah 'dismissed' + taruhan 10 kembali tepat sekali.
			expect(await expireAndCloseRound(s.round)).toBe('won');
			const [winnerId, paraId] = (
				await psql(`
					select r.winner_candidate_id || '|' || p.id
					from public.rounds r
					join public.paragraphs p on p.story_id = r.story_id and p.idx = 2
					where r.id = '${s.round}'
				`)
			).split('|');

			const winObj = winnerId === candA ? objA : objB;
			const loseObj = winnerId === candA ? objB : objA;
			const winRep = winnerId === candA ? users.reporter2 : users.r1;
			const loseRep = winnerId === candA ? users.r1 : users.reporter2;
			const winRepBefore = winnerId === candA ? balRepA : balRepB;
			const loseRepBefore = winnerId === candA ? balRepB : balRepA;

			expect(
				await psql(
					`select status || '|' || coalesce(paragraph_id::text, '') from public.objections where id = '${winObj}'`
				)
			).toBe(`dispute|${paraId}`);
			expect(
				await psql(
					`select status || '|' || (paragraph_id is null) from public.objections where id = '${loseObj}'`
				)
			).toBe('dismissed|true');

			expect(await balanceOf(winRep)).toBe(winRepBefore);
			expect(await balanceOf(loseRep)).toBe(loseRepBefore + 10);

			// Idempoten: tutup ulang & settle_objection ulang tidak mengembalikan taruhan dua kali.
			expect(await expireAndCloseRound(s.round)).toBe('already_closed');
			await psql(`select private.settle_objection('${loseObj}', 'dismissed', 'close_round')`);
			expect(await balanceOf(loseRep)).toBe(loseRepBefore + 10);
			expect(
				await psql(
					`select count(*) from public.ledger where user_id = '${loseRep}' and reason = 'objection_refund' and ref_id = '${loseObj}'`
				)
			).toBe('1');
		});

		it('jalur pick_winner: keberatan pada pemenang jadi dispute ber-paragraph_id, lainnya dismissed (+10 sekali)', async () => {
			const p1Body = bodyWith('PickDisp', 'Syal merah berinisial S tersangkut di semak.');
			// Pemegang estafet (r2) bukan kandidat -> tanpa suara masuk awaiting_pick.
			const s = await makeCollabStory([p1Body], users.r2);
			const ev = lit(JSON.stringify([{ paragraph_id: s.paragraphs[0], start: 0, end: 20 }]));
			for (const uid of [users.author2, users.r3, users.reporter2, users.r1]) {
				await markAllRead(uid, s.id);
			}

			const candA = await run(
				users.author2,
				`select public.submit_candidate('${s.round}', ${lit(bodyWith('PickA'))}, ${procSlow})`
			);
			const candB = await run(
				users.r3,
				`select public.submit_candidate('${s.round}', ${lit(bodyWith('PickB'))}, ${procSlow})`
			);
			const objA = await run(
				users.reporter2,
				`select public.file_objection('${candA}', 'nama_tokoh', 'Keberatan menunggu pilihan pada kandidat A.', ${ev}::jsonb)`
			);
			const objB = await run(
				users.r1,
				`select public.file_objection('${candB}', 'waktu_tidak_cocok', 'Keberatan menunggu pilihan pada kandidat B.', ${ev}::jsonb)`
			);

			expect(await expireAndCloseRound(s.round)).toBe('awaiting_pick');
			// Selama awaiting_pick, keberatan tetap 'open' tapi putusan & pembelaan ditolak.
			expect(await run(null, `select status from public.objections where id = '${objA}'`)).toBe(
				'open'
			);
			await expect(
				run(users.outsider, `select * from public.rule_objection('${objA}', 'valid')`)
			).rejects.toThrow(/round_closed/);
			await expect(
				run(users.author2, `select public.defend_objection('${objA}', ${ev}::jsonb, null)`)
			).rejects.toThrow(/round_closed/);

			const balRepA = await balanceOf(users.reporter2);
			const balRepB = await balanceOf(users.r1);

			// Pemegang estafet memilih candA -> objA menjadi 'dispute' di ¶2, objB 'dismissed' (+10 ke r1).
			await run(users.r2, `select public.pick_winner('${s.round}', '${candA}')`);
			const p2Id = await psql(
				`select id from public.paragraphs where story_id = '${s.id}' and idx = 2`
			);

			expect(
				await psql(
					`select status || '|' || coalesce(paragraph_id::text, '') from public.objections where id = '${objA}'`
				)
			).toBe(`dispute|${p2Id}`);
			expect(
				await psql(
					`select status || '|' || (paragraph_id is null) from public.objections where id = '${objB}'`
				)
			).toBe('dismissed|true');

			expect(await balanceOf(users.reporter2)).toBe(balRepA);
			expect(await balanceOf(users.r1)).toBe(balRepB + 10);

			// Idempoten: settle ulang tidak mengembalikan taruhan dua kali.
			await psql(`select private.settle_objection('${objB}', 'dismissed', 'close_round')`);
			expect(await balanceOf(users.r1)).toBe(balRepB + 10);
			expect(
				await psql(
					`select count(*) from public.ledger where user_id = '${users.r1}' and reason = 'objection_refund' and ref_id = '${objB}'`
				)
			).toBe('1');
		});

		it('lock_round_ink_users memegang kunci pengusul thread (pg_locks) dan hook_resolve_objections tidak mengunci tanpa mayoritas', async () => {
			const p1Body = bodyWith('LockTh', 'Ada kompas tembaga di laci meja.');
			const s = await makeCollabStory([p1Body], users.author2);
			const st = p1Body.indexOf('kompas tembaga');
			const en = st + 'kompas tembaga'.length;

			// users.proposer mengusulkan thread (bukan penulis kandidat dan bukan pelapor keberatan di ronde ini).
			const propCard = await run(
				users.proposer,
				`select id from public.save_card('${s.paragraphs[0]}', ${st}, ${en})`
			);
			const threadId = await run(
				users.proposer,
				`select thread_id from public.propose_thread('${propCard}', 'Kompas tembaga')`
			);
			await run(users.r1, `select * from public.support_thread('${threadId}')`);
			await run(users.r2, `select * from public.support_thread('${threadId}')`);

			// author2 mengklaim thread usulan proposer, reporter2 mengajukan keberatan (0 putusan -> tanpa mayoritas).
			await markAllRead(users.author2, s.id);
			await run(
				users.author2,
				`select id from public.save_card('${s.paragraphs[0]}', ${st}, ${en})`
			);
			const claim = lit(JSON.stringify([{ kind: 'claim', thread_id: threadId, action: 'touch' }]));
			const cand = await run(
				users.author2,
				`select public.submit_candidate('${s.round}', ${lit(bodyWith('ClaimProp', 'Kompas tembaga itu berputar ke utara.'))}, ${procSlow}, ${claim}::jsonb)`
			);
			const ev = lit(JSON.stringify([{ paragraph_id: s.paragraphs[0], start: 0, end: 20 }]));
			await run(
				users.reporter2,
				`select public.file_objection('${cand}', 'nama_tokoh', 'Keberatan tanpa mayoritas untuk cek kunci.', ${ev}::jsonb)`
			);

			// 1. Tanpa keberatan bermayoritas, hook_resolve_objections tidak mengambil advisory lock saldo apa pun.
			const locksWithoutMajority = await psql(`
				begin;
				select private.hook_resolve_objections('${s.round}') \\g /dev/null
				select count(*)
				from pg_locks
				where pid = pg_backend_pid() and locktype = 'advisory' and objsubid = 1 and granted;
				rollback;
			`);
			expect(locksWithoutMajority).toBe('0');

			// 2. Kalau ada keberatan bermayoritas, hook_resolve_objections mengunci himpunan LENGKAP
			// (penulis kandidat, pelapor, DAN proposer_id thread yang belum dibayar), bukan sebagian.
			const objId = await psql(
				`select id from public.objections where round_id = '${s.round}' limit 1`
			);
			const locksWithMajority = await psql(`
				begin;
				update public.objections set valid_count = 1 where id = '${objId}';
				select private.hook_resolve_objections('${s.round}') \\g /dev/null
				with held as (
					select ((classid::bigint << 32) | objid::bigint) as k
					from pg_locks
					where pid = pg_backend_pid() and locktype = 'advisory' and objsubid = 1 and granted
				)
				select
					exists (select 1 from held where k = hashtextextended('naratia.ink:${users.author2}', 0)) || '|' ||
					exists (select 1 from held where k = hashtextextended('naratia.ink:${users.reporter2}', 0)) || '|' ||
					exists (select 1 from held where k = hashtextextended('naratia.ink:${users.proposer}', 0)) || '|' ||
					exists (select 1 from held where k = hashtextextended('naratia.ink:${users.outsider}', 0));
				rollback;
			`);
			expect(locksWithMajority).toBe('true|true|true|false');

			// 3. lock_round_ink_users langsung juga memegang himpunan lengkap tersebut.
			const lockCheck = await psql(`
				begin;
				select private.lock_round_ink_users('${s.round}') \\g /dev/null
				with held as (
					select ((classid::bigint << 32) | objid::bigint) as k
					from pg_locks
					where pid = pg_backend_pid() and locktype = 'advisory' and objsubid = 1 and granted
				)
				select
					exists (select 1 from held where k = hashtextextended('naratia.ink:${users.author2}', 0)) || '|' ||
					exists (select 1 from held where k = hashtextextended('naratia.ink:${users.reporter2}', 0)) || '|' ||
					exists (select 1 from held where k = hashtextextended('naratia.ink:${users.proposer}', 0)) || '|' ||
					exists (select 1 from held where k = hashtextextended('naratia.ink:${users.outsider}', 0));
				rollback;
			`);
			expect(lockCheck).toBe('true|true|true|false');

			// 3. Jika pengusul sudah pernah dibayar (proposer_rewarded_at terisi), tidak perlu dikunci lagi.
			const lockAfterRewarded = await psql(`
				begin;
				update public.threads set proposer_rewarded_at = now() where id = '${threadId}';
				select private.lock_round_ink_users('${s.round}') \\g /dev/null
				select exists (
					select 1
					from pg_locks
					where pid = pg_backend_pid()
						and locktype = 'advisory'
						and objsubid = 1
						and granted
						and ((classid::bigint << 32) | objid::bigint) = hashtextextended('naratia.ink:${users.proposer}', 0)
				);
				rollback;
			`);
			expect(lockAfterRewarded).toBe('f');
		});

		it('transaksi bersamaan: dua file_objection dan dua rule_objection serentak aman & tidak dobel bayar', async () => {
			const p1Body = bodyWith('Conc1', 'Kunci kuningan di meja penjaga.');
			const s = await makeCollabStory([p1Body]);
			await markAllRead(users.author, s.id);
			const cand = await run(
				users.author,
				`select public.submit_candidate('${s.round}', ${lit(bodyWith('ConcCand'))}, ${procSlow})`
			);
			const ev = lit(JSON.stringify([{ paragraph_id: s.paragraphs[0], start: 0, end: 20 }]));

			// Dua pengguna mengajukan keberatan bersamaan pada kandidat yang sama -> tepat 1 berhasil.
			const fileResults = await Promise.allSettled([
				run(
					users.reporter,
					`select public.file_objection('${cand}', 'nama_tokoh', 'Keberatan serentak pertama.', ${ev}::jsonb)`
				),
				run(
					users.r3,
					`select public.file_objection('${cand}', 'nama_tokoh', 'Keberatan serentak kedua.', ${ev}::jsonb)`
				)
			]);
			const okFile = fileResults.filter((r) => r.status === 'fulfilled');
			const failFile = fileResults.filter((r) => r.status === 'rejected');
			expect(okFile).toHaveLength(1);
			expect(failFile).toHaveLength(1);
			expect(String(failFile[0].reason)).toMatch(/objection_exists/);

			const objId = okFile[0].value;
			const actualReporter = await psql(
				`select reporter_id from public.objections where id = '${objId}'`
			);
			const repBalAfterStake = await balanceOf(actualReporter);

			// Dua pembaca memutus sah secara serentak -> tepat +25 sekali (tidak dobel bayar).
			const [r1Res, r2Res] = await Promise.allSettled([
				run(users.r1, `select * from public.rule_objection('${objId}', 'valid')`),
				run(users.r2, `select * from public.rule_objection('${objId}', 'valid')`)
			]);
			expect(r1Res.status).toBe('fulfilled');
			expect(r2Res.status).toBe('fulfilled');
			expect(await balanceOf(actualReporter)).toBe(repBalAfterStake + 25);

			const payoutCount = await psql(
				`select count(*) from public.ledger where user_id = '${actualReporter}' and reason = 'objection_valid' and ref_id = '${objId}'`
			);
			expect(payoutCount).toBe('1');
		});

		it('saldo kurang (<10) dan rate limit menolak file_objection', async () => {
			// Kurangi saldo users.broke dari 50 -> 5 (buat cerita kolab -40 -> 10, usul 2 thread -6 -> 4).
			const s = await makeCollabStory([bodyWith('Broke1'), bodyWith('Broke2')]);
			await markAllRead(users.author, s.id);
			const cand = await run(
				users.author,
				`select public.submit_candidate('${s.round}', ${lit(bodyWith('BrokeTarget'))}, ${procSlow})`
			);
			await run(
				users.broke,
				`select public.create_story('Habiskan Saldo', 'Misteri', 'collab', ${lit(bodyWith('HS1'))}, ${procSlow}, false)`
			);
			const card = await run(
				users.broke,
				`select id from public.save_card('${s.paragraphs[0]}', 0, 12)`
			);
			await run(users.broke, `select * from public.propose_thread('${card}', 'Kurangi Tinta')`);
			expect(await balanceOf(users.broke)).toBe(7);

			const ev = lit(JSON.stringify([{ paragraph_id: s.paragraphs[0], start: 0, end: 15 }]));
			await expect(
				run(
					users.broke,
					`select public.file_objection('${cand}', 'nama_tokoh', 'Saldo kurang dari 10 harus ditolak.', ${ev}::jsonb)`
				)
			).rejects.toThrow(/insufficient_ink/);
			expect(await balanceOf(users.broke)).toBe(7);

			// Satu transaksi: file tes lain mengosongkan private.rate_limits saat berjalan bersamaan.
			await expect(
				psql(`
					begin;
					insert into private.rate_limits (user_id, action, window_start, hits)
					values ('${users.reporter}', 'file_objection', now(), 10)
					on conflict (user_id, action) do update set window_start = now(), hits = 10;
					${asUser(
						users.reporter,
						`select public.file_objection('${cand}', 'nama_tokoh', 'Melebihi batas rate limit per jam.', ${ev}::jsonb)`
					)}
					rollback;
				`)
			).rejects.toThrow(/rate_limited/);
		});

		it('skenario /dev WP-09 (120 valid, invalid taruhan->penulis, dispute->luka), reset bersih, dan skenario WP-08 (105) tetap utuh', async () => {
			const raw = await psql(`
				begin;
				insert into private.app_flags (key, value) values ('dev_tools', true)
					on conflict (key) do update set value = true;
				select private.seed_test_users('PasswordUjiLokal123!') \\g /dev/null

				do $$
				declare
					v_kamu uuid;
					v_lentera uuid;
					v_out_valid jsonb;
					v_out_invalid jsonb;
					v_out_dispute jsonb;
					v_out_old jsonb;
					v_wound_after boolean;
					v_leftover_obj integer;
					v_leftover_helper integer;
				begin
					select id into v_kamu from public.profiles where username = 'kamu_uji';
					select id into v_lentera from public.profiles where username = 'lentera';
					perform set_config(
						'request.jwt.claims',
						json_build_object('sub', v_kamu, 'app_metadata', json_build_object('test_account', true))::text,
						true
					);

					-- 1. Skenario valid (Seruni vs Sekar) -> saldo akhir kamu_uji = 120.
					v_out_valid := public.dev_run_continuity_scenario('valid');

					-- 2. Skenario invalid -> taruhan 10 pindah ke lentera (50 + 10 + 30 = 90).
					v_out_invalid := public.dev_run_continuity_scenario('invalid');

					-- 3. Skenario dispute -> 1 klik putusan sah oleh lentera memicu luka kontinuitas di ¶7.
					v_out_dispute := public.dev_run_continuity_scenario('dispute');
					perform set_config(
						'request.jwt.claims',
						json_build_object('sub', v_lentera, 'app_metadata', json_build_object('test_account', true))::text,
						true
					);
					perform public.rule_objection((v_out_dispute ->> 'objectionId')::uuid, 'valid');
					select p.wound into v_wound_after
					from public.paragraphs p
					join public.stories s on s.id = p.story_id
					where s.slug = 'mercusuar-pulau-garam' and p.idx = 7;

					-- 4. Reset membersihkan semua data WP-09 & helper senja_pembaca.
					perform public.dev_reset_sample();
					select count(*) into v_leftover_obj
					from public.objections o
					join public.stories s on s.id = o.story_id
					where s.slug = 'mercusuar-pulau-garam';
					select count(*) into v_leftover_helper
					from auth.users where email = 'senja_pembaca@naratia.test';

					-- 5. Skenario prototipe WP-08 tetap menghasilkan 105!
					v_out_old := public.dev_run_prototype_scenario();

					perform set_config('naratia.wp09_out', jsonb_build_object(
						'validBalance', (v_out_valid ->> 'balance')::integer,
						'invalidAuthorBalance', (v_out_invalid ->> 'authorBalance')::integer,
						'woundAfter', v_wound_after,
						'leftoverObj', v_leftover_obj,
						'leftoverHelper', v_leftover_helper,
						'oldProtoBalance', (v_out_old ->> 'balance')::integer
					)::text, true);
				end;
				$$;

				select current_setting('naratia.wp09_out');
				rollback;
			`);
			const parsed = JSON.parse(raw) as {
				validBalance: number;
				invalidAuthorBalance: number;
				woundAfter: boolean;
				leftoverObj: number;
				leftoverHelper: number;
				oldProtoBalance: number;
			};

			expect(parsed.validBalance).toBe(120);
			expect(parsed.invalidAuthorBalance).toBe(90);
			expect(parsed.woundAfter).toBe(true);
			expect(parsed.leftoverObj).toBe(0);
			expect(parsed.leftoverHelper).toBe(0);
			expect(parsed.oldProtoBalance).toBe(105);
		});
	}
);
