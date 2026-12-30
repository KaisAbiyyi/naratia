/**
 * Test SQL WP-07 (threads: tanda penulis, usul pembaca, dukung, gabung otomatis,
 * kedaluwarsa 20 paragraf, syarat kartu, kata penting, ambil/tutup, basi, lintas bab,
 * solo, bonus menunggu pembayaran, kompatibilitas overload, dan RLS)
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
	`${tag}: ${extra} ${'Angin laut berembus pelan melewati dermaga kayu di ujung pulau yang sepi. '.repeat(5)}`.trim();
const proc = `'{"durationMs":12000,"revisions":1}'::jsonb`;

const users = {
	a: randomUUID(),
	b: randomUUID(),
	c: randomUUID()
};
const stories: string[] = [];

async function makeCollabStory(opts: {
	bodies: string[];
	authorIds?: string[];
	chapterSize?: number;
	chapterNumber?: number;
}) {
	const id = randomUUID();
	const chapter = randomUUID();
	const round = randomUUID();
	const paragraphs = opts.bodies.map(() => randomUUID());
	const authors = opts.authorIds ?? opts.bodies.map((_, i) => (i % 2 === 0 ? users.a : users.b));
	stories.push(id);
	await psql(`
		insert into public.stories (id, slug, title, genre, mode, license, created_by, chapter_size, paragraph_count)
		values ('${id}', 'uji7-${id}', 'Cerita Uji ${id.slice(0, 6)}', 'Misteri', 'collab', 'CC BY-NC-SA 4.0',
			'${authors[0]}', ${opts.chapterSize ?? 20}, ${opts.bodies.length});
		insert into public.chapters (id, story_id, number) values ('${chapter}', '${id}', ${opts.chapterNumber ?? 1});
		insert into public.paragraphs (id, story_id, chapter_id, idx, author_id, body) values
		${opts.bodies
			.map(
				(b, i) =>
					`('${paragraphs[i]}', '${id}', '${chapter}', ${i + 1}, '${authors[i]}', ${lit(b)})`
			)
			.join(',')};
		insert into public.rounds (id, story_id, number, holder_id, preset, closes_at)
		values ('${round}', '${id}', ${opts.bodies.length + 1}, '${authors.at(-1)}',
			'normal', now() + interval '24 hours');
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

describe.skipIf(!available())('WP-07 SQL Threads (Postgres lokal)', { timeout: 90_000 }, () => {
	beforeAll(async () => {
		const all = Object.values(users);
		await psql(`
			insert into auth.users (id, email, raw_app_meta_data) values
			${all
				.map(
					(id, i) =>
						`('${id}', 'wp07_${i}_${id.slice(0, 6)}@test.local', '{"test_account":false}'::jsonb)`
				)
				.join(',')}
			on conflict (id) do nothing;
			insert into public.profiles (id, username) values
			${all.map((id, i) => `('${id}', 'u7_${i}_${id.slice(0, 6)}')`).join(',')}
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

	it('tidak ada overload ganda dan panggilan argumen lama tetap jalan', async () => {
		const counts = await psql(`
			select proname, count(*)
			from pg_proc p
			join pg_namespace n on n.oid = p.pronamespace
			where n.nspname = 'public'
				and proname in ('submit_candidate', 'append_solo_paragraph', 'create_story')
			group by proname
			order by proname;
		`);
		expect(counts).toBe('append_solo_paragraph|1\ncreate_story|1\nsubmit_candidate|1');

		// Panggilan lama 6 argumen untuk create_story dan 3 argumen untuk submit_candidate.
		const slug = await run(
			users.c,
			`select public.create_story('Judul Lama', 'Misteri', 'collab', ${lit(bodyWith('Pembuka'))}, ${proc}, false)`
		);
		expect(slug).toMatch(/^judul-lama-/);
		const storyRow = await psql(
			`select s.id, r.id from public.stories s join public.rounds r on r.story_id = s.id where s.slug = ${lit(slug)}`
		);
		const [storyId, roundId] = storyRow.split('|');
		await markAllRead(users.b, storyId);
		const candId = await run(
			users.b,
			`select public.submit_candidate('${roundId}', ${lit(bodyWith('Lama3Arg'))}, ${proc})`
		);
		expect(candId).toMatch(/^[0-9a-f-]{36}$/);
	});

	it('penulis menandai frasa saat buat cerita & kirim kandidat: lahir hanya jika menang', async () => {
		const openBody = bodyWith('Buka', 'Di meja ada kompas perak tua.');
		const slug = await run(
			users.a,
			`select public.create_story(
				'Kompas Perak', 'Misteri', 'collab', ${lit(openBody)}, ${proc}, false,
				'[{"kind":"open","phrase":"kompas perak","name":"Kompas perak"}]'::jsonb
			)`
		);
		const storyInfo = await psql(`
			select s.id, r.id, t.status, t.source, t.proposer_id is null, m.action
			from public.stories s
			join public.rounds r on r.story_id = s.id and r.status = 'open'
			join public.threads t on t.story_id = s.id
			join public.thread_mentions m on m.thread_id = t.id
			where s.slug = ${lit(slug)};
		`);
		const [storyId, roundId, status, source, noProposer, action] = storyInfo.split('|');
		expect([status, source, noProposer, action]).toEqual(['open', 'author', 't', 'open']);

		await markAllRead(users.b, storyId);
		await markAllRead(users.c, storyId);

		// Kandidat B menandai frasa baru; sebelum ronde tutup, thread belum lahir (tidak membocorkan).
		const bBody = bodyWith('CandB', 'Ia menemukan surat tersegel merah di laci.');
		const cBody = bodyWith('CandC', 'Ia menemukan lentera biru di loteng.');
		const candB = await run(
			users.b,
			`select public.submit_candidate('${roundId}', ${lit(bBody)}, ${proc},
				'[{"kind":"open","phrase":"surat tersegel merah","name":"Surat tersegel"}]'::jsonb)`
		);
		await run(
			users.c,
			`select public.submit_candidate('${roundId}', ${lit(cBody)}, ${proc},
				'[{"kind":"open","phrase":"lentera biru","name":"Lentera biru"}]'::jsonb)`
		);

		const beforeClose = await psql(
			`select count(*) from public.threads where story_id = '${storyId}'`
		);
		expect(beforeClose).toBe('1');

		// User A memilih CandB -> CandB menang, hanya Surat tersegel yang lahir, Lentera biru tidak.
		await run(users.a, `select public.cast_vote('${roundId}', '${candB}')`);
		await expireAndCloseRound(roundId);

		const names = await psql(
			`select name from public.threads where story_id = '${storyId}' order by opened_paragraph_idx`
		);
		expect(names).toBe('Kompas perak\nSurat tersegel');

		// Validasi frasa tidak ada di paragraf ditolak.
		const nextRound = await psql(
			`select id from public.rounds where story_id = '${storyId}' and status = 'open'`
		);
		await markAllRead(users.a, storyId);
		await expect(
			run(
				users.a,
				`select public.submit_candidate('${nextRound}', ${lit(bodyWith('NoPhrase'))}, ${proc},
					'[{"kind":"open","phrase":"frasa khayalan"}]'::jsonb)`
			)
		).rejects.toThrow(/invalid_thread_phrase/);
	});

	it('usulan pembaca: butuh kartu sendiri, 1 dukungan per orang, resmi di 3 dukungan, gabung otomatis', async () => {
		const b1 = bodyWith('P1', 'Sebuah kotak musik berkarat berbunyi di loteng tua.');
		const s = await makeCollabStory({ bodies: [b1] });

		const start = b1.indexOf('kotak musik berkarat');
		const end = start + 'kotak musik berkarat'.length;
		const cardA = await run(
			users.a,
			`select id from public.save_card('${s.paragraphs[0]}', ${start}, ${end})`
		);

		// User B tidak boleh memakai kartu milik User A.
		await expect(
			run(users.b, `select * from public.propose_thread('${cardA}', 'Kotak musik')`)
		).rejects.toThrow(/card_not_found/);

		// User A mengusulkan -> status proposed, 1 dukungan (pengusul dihitung satu).
		const prop = await run(
			users.a,
			`select thread_id, status, support_count, merged from public.propose_thread('${cardA}', 'Kotak musik berkarat')`
		);
		const [threadId, st1, sup1, merged1] = prop.split('|');
		expect([st1, sup1, merged1]).toEqual(['proposed', '1', 'f']);

		// Pengusul tidak bisa mendukung usulannya sendiri lagi.
		await expect(
			run(users.a, `select * from public.support_thread('${threadId}')`)
		).rejects.toThrow(/already_supported/);

		// User B mengusulkan kutipan tumpang tindih ("musik berkarat berbunyi") -> gabung otomatis jadi dukungan ke-2!
		const startB = b1.indexOf('musik berkarat berbunyi');
		const endB = startB + 'musik berkarat berbunyi'.length;
		const cardB = await run(
			users.b,
			`select id from public.save_card('${s.paragraphs[0]}', ${startB}, ${endB})`
		);
		const mergedRes = await run(
			users.b,
			`select thread_id, status, support_count, merged from public.propose_thread('${cardB}', 'Bunyi musik')`
		);
		expect(mergedRes).toBe(`${threadId}|proposed|2|t`);

		// User C mendukung -> mencapai 3 dukungan, otomatis resmi (open) + sorotan pink lahir!
		const supC = await run(
			users.c,
			`select thread_id, status, support_count from public.support_thread('${threadId}')`
		);
		expect(supC).toBe(`${threadId}|open|3`);
		const mentionCount = await psql(
			`select count(*) from public.thread_mentions where thread_id = '${threadId}' and action = 'open'`
		);
		expect(mentionCount).toBe('1');

		// Usulan baru yang tumpang tindih dengan thread yang sudah resmi -> gabung tanpa duplikat.
		const cardC = await run(
			users.c,
			`select id from public.save_card('${s.paragraphs[0]}', ${start}, ${end})`
		);
		const overlapOpen = await run(
			users.c,
			`select thread_id, status, support_count, merged from public.propose_thread('${cardC}', 'Kotak lagi')`
		);
		expect(overlapOpen).toBe(`${threadId}|open|3|t`);
		const totalThreads = await psql(
			`select count(*) from public.threads where story_id = '${s.id}'`
		);
		expect(totalThreads).toBe('1');
	});

	it('usulan yang belum resmi kedaluwarsa setelah 20 paragraf baru', async () => {
		const slug = await run(
			users.a,
			`select public.create_story('Uji Kedaluwarsa', 'Drama', 'solo', ${lit(bodyWith('Solo1', 'Cincin perak tertinggal.'))}, ${proc}, false)`
		);
		const row = await psql(
			`select s.id, p.id, p.body from public.stories s join public.paragraphs p on p.story_id = s.id where s.slug = ${lit(slug)}`
		);
		const [storyId, p1Id, p1Body] = row.split('|');
		const st = p1Body.indexOf('Cincin perak');
		const cardId = await run(
			users.b,
			`select id from public.save_card('${p1Id}', ${st}, ${st + 'Cincin perak'.length})`
		);
		const prop = await run(
			users.b,
			`select thread_id from public.propose_thread('${cardId}', 'Cincin perak')`
		);

		// Tambah 19 paragraf -> masih proposed.
		for (let i = 2; i <= 20; i++) {
			await psql(`delete from private.rate_limits where user_id = '${users.a}'`);
			await run(
				users.a,
				`select * from public.append_solo_paragraph('${storyId}', ${lit(bodyWith(`Solo${i}`))}, ${proc})`
			);
		}
		expect(await psql(`select status from public.threads where id = '${prop}'`)).toBe('proposed');

		// Paragraf ke-21 (selisih 20 paragraf dari saat diusulkan) -> kedaluwarsa!
		await psql(`delete from private.rate_limits where user_id = '${users.a}'`);
		await run(
			users.a,
			`select * from public.append_solo_paragraph('${storyId}', ${lit(bodyWith('Solo21'))}, ${proc})`
		);
		expect(await psql(`select status from public.threads where id = '${prop}'`)).toBe('expired');
		await expect(run(users.c, `select * from public.support_thread('${prop}')`)).rejects.toThrow(
			/thread_not_proposed/
		);
	});

	it('syarat kartu, maks 2 klaim, kata penting, basi (>=5), tutup (+10), dan bonus pengusul (+10)', async () => {
		// 6 paragraf: ¶1 punya Kunci kuningan (stale=5 sebelum ¶7), ¶2 punya Lampu (stale=4 sebelum ¶7),
		// ¶5 punya Surat (diusulkan oleh user C lalu didukung A & B -> resmi).
		const bodies = [
			bodyWith('P1', 'Sebuah kunci kuningan dingin tergeletak di meja.'),
			bodyWith('P2', 'Lampu mercusuar menyala sendiri tiap malam.'),
			bodyWith('P3', 'Foto lama tersimpan di dapur.'),
			bodyWith('P4', 'Ombak menghantam batu hitam.'),
			bodyWith('P5', 'Ada catatan rahasia di bawah lantai.'),
			bodyWith('P6', 'Syal merah tersangkut di semak.')
		];
		const s = await makeCollabStory({
			bodies,
			authorIds: [users.a, users.b, users.a, users.b, users.a, users.b]
		});

		// Buat 3 thread resmi: T1 (¶1, author), T2 (¶2, author), T3 (¶5, reader proposed by C).
		const makeAuthorThread = async (pIdx: number, name: string, phrase: string) => {
			const b = bodies[pIdx - 1];
			const st = b.indexOf(phrase);
			const en = st + phrase.length;
			return psql(`
				insert into public.threads (
					story_id, name, kind, status, source, opened_by,
					opened_paragraph_id, opened_paragraph_idx, opened_chapter_number,
					origin_start, origin_end, origin_quote,
					last_paragraph_id, last_paragraph_idx, last_chapter_number,
					proposed_at_paragraph_count, support_count, promoted_at
				)
				values (
					'${s.id}', ${lit(name)}, 'normal', 'open', 'author', '${users.a}',
					'${s.paragraphs[pIdx - 1]}', ${pIdx}, 1, ${st}, ${en}, ${lit(phrase)},
					'${s.paragraphs[pIdx - 1]}', ${pIdx}, 1, ${pIdx}, 0, now()
				)
				returning id;
			`);
		};
		const t1 = await makeAuthorThread(1, 'Kunci kuningan', 'kunci kuningan');
		const t2 = await makeAuthorThread(2, 'Lampu mercusuar', 'Lampu mercusuar');

		const p5Start = bodies[4].indexOf('catatan rahasia');
		const cardC5 = await run(
			users.c,
			`select id from public.save_card('${s.paragraphs[4]}', ${p5Start}, ${p5Start + 'catatan rahasia'.length})`
		);
		const t3 = await run(
			users.c,
			`select thread_id from public.propose_thread('${cardC5}', 'Catatan rahasia')`
		);
		await run(users.a, `select * from public.support_thread('${t3}')`);
		await run(users.b, `select * from public.support_thread('${t3}')`);

		await markAllRead(users.a, s.id);
		await markAllRead(users.b, s.id);

		// Tanpa kartu asal -> ditolak thread_card_required.
		await expect(
			run(
				users.a,
				`select public.submit_candidate('${s.round}', ${lit(bodyWith('NoCard', 'Kunci itu dingin.'))}, ${proc},
					${lit(JSON.stringify([{ kind: 'claim', thread_id: t1, action: 'touch' }]))}::jsonb)`
			)
		).rejects.toThrow(/thread_card_required/);

		// Simpan kartu asal untuk T1 (kalimat penuh menutupi frasa), T2, dan T3 untuk user A.
		const s1Start = bodies[0].indexOf('Sebuah kunci kuningan');
		await run(
			users.a,
			`select id from public.save_card('${s.paragraphs[0]}', ${s1Start}, ${s1Start + 'Sebuah kunci kuningan dingin tergeletak di meja.'.length})`
		);
		const s2Start = bodies[1].indexOf('Lampu mercusuar');
		await run(
			users.a,
			`select id from public.save_card('${s.paragraphs[1]}', ${s2Start}, ${s2Start + 'Lampu mercusuar'.length})`
		);
		await run(
			users.a,
			`select id from public.save_card('${s.paragraphs[4]}', ${p5Start}, ${p5Start + 'catatan rahasia'.length})`
		);

		// Lebih dari 2 klaim -> ditolak too_many_thread_claims.
		await expect(
			run(
				users.a,
				`select public.submit_candidate('${s.round}', ${lit(bodyWith('TooMany', 'Kunci lampu catatan.'))}, ${proc},
					${lit(
						JSON.stringify([
							{ kind: 'claim', thread_id: t1, action: 'touch' },
							{ kind: 'claim', thread_id: t2, action: 'touch' },
							{ kind: 'claim', thread_id: t3, action: 'touch' }
						])
					)}::jsonb)`
			)
		).rejects.toThrow(/too_many_thread_claims/);

		// Klaim T1 (basi 5, touch) + T3 (biasa 1, close, diusulkan C). T1 menyebut 'kuncinya', T3 menyebut 'catatan'.
		const winBody = bodyWith(
			'Win7',
			'Raka menggenggam kuncinya dan akhirnya memecahkan catatan lama itu.'
		);
		const candWin = await run(
			users.a,
			`select public.submit_candidate('${s.round}', ${lit(winBody)}, ${proc},
				${lit(
					JSON.stringify([
						{ kind: 'claim', thread_id: t1, action: 'touch' },
						{ kind: 'claim', thread_id: t3, action: 'close' }
					])
				)}::jsonb)`
		);
		await markAllRead(users.b, s.id);
		await run(users.b, `select public.cast_vote('${s.round}', '${candWin}')`);
		await expireAndCloseRound(s.round);

		// T1: last_paragraph_idx jadi 7, status tetap open. T3: status jadi closed, proposer_rewarded_at terisi.
		expect(
			await psql(`select status, last_paragraph_idx from public.threads where id = '${t1}'`)
		).toBe('open|7');
		expect(
			await psql(
				`select status, last_paragraph_idx, proposer_rewarded_at is not null from public.threads where id = '${t3}'`
			)
		).toBe('closed|7|t');

		// Bonus thread langsung dibayar ke ledger oleh hook_pay_ink (WP-08):
		// T1 -> touch_stale +15 (stale_count = 5, dari 6 - 1!) untuk user A
		// T3 -> touch_normal +5 (stale_count = 1, dari 6 - 5) untuk user A
		// T3 -> close +10 untuk user A
		// T3 -> proposer_reward +10 untuk user C
		const bonuses = await psql(`
			select kind, amount, stale_count, status, recipient_id = '${users.a}', recipient_id = '${users.c}'
			from public.thread_bonuses
			where round_id = '${s.round}'
			order by kind, amount;
		`);
		expect(bonuses).toBe(
			[
				'close|10|1|paid|t|f',
				'proposer_reward|10|1|paid|f|t',
				'touch_normal|5|1|paid|t|f',
				'touch_stale|15|5|paid|t|f'
			].join('\n')
		);

		// Ronde 8: klaim T2 TANPA menyebut kata penting ('lampu'/'mercusuar') -> server tidak menerapkan klaim!
		const r8 = await psql(
			`select id from public.rounds where story_id = '${s.id}' and status = 'open'`
		);
		const candNoKw = await run(
			users.a,
			`select public.submit_candidate('${r8}', ${lit(bodyWith('NoKw8', 'Hujan turun deras sepanjang malam.'))}, ${proc},
				${lit(JSON.stringify([{ kind: 'claim', thread_id: t2, action: 'touch' }]))}::jsonb)`
		);
		await markAllRead(users.b, s.id);
		await run(users.b, `select public.cast_vote('${r8}', '${candNoKw}')`);
		await expireAndCloseRound(r8);
		expect(await psql(`select last_paragraph_idx from public.threads where id = '${t2}'`)).toBe(
			'2'
		);
		expect(await psql(`select count(*) from public.thread_bonuses where round_id = '${r8}'`)).toBe(
			'0'
		);
	});

	it('lintas bab memberi +30 (satu tingkat tertinggi saja, tidak ditambah +15 basi)', async () => {
		const b1 = bodyWith('Bab1P1', 'Lonceng perunggu berdentang sekali.');
		const s = await makeCollabStory({ bodies: [b1], chapterSize: 3 });

		const st = b1.indexOf('Lonceng perunggu');
		const tId = await psql(`
			insert into public.threads (
				story_id, name, kind, status, source, opened_by,
				opened_paragraph_id, opened_paragraph_idx, opened_chapter_number,
				origin_start, origin_end, origin_quote,
				last_paragraph_id, last_paragraph_idx, last_chapter_number,
				proposed_at_paragraph_count, support_count, promoted_at
			)
			values (
				'${s.id}', 'Lonceng perunggu', 'normal', 'open', 'author', '${users.a}',
				'${s.paragraphs[0]}', 1, 1, ${st}, ${st + 'Lonceng perunggu'.length}, 'Lonceng perunggu',
				'${s.paragraphs[0]}', 1, 1, 1, 0, now()
			)
			returning id;
		`);

		// Pindah ke Bab 2 (simulasi bab 1 sudah tutup & bab 2 terbuka) dengan 6 paragraf sebelumnya (sekaligus basi >=5).
		const ch2 = randomUUID();
		await psql(`
			update public.chapters set status = 'closed' where id = '${s.chapter}';
			insert into public.chapters (id, story_id, number, status) values ('${ch2}', '${s.id}', 2, 'open');
			insert into public.paragraphs (story_id, chapter_id, idx, author_id, body) values
				('${s.id}', '${s.chapter}', 2, '${users.b}', ${lit(bodyWith('P2'))}),
				('${s.id}', '${s.chapter}', 3, '${users.a}', ${lit(bodyWith('P3'))}),
				('${s.id}', '${ch2}', 4, '${users.b}', ${lit(bodyWith('P4'))}),
				('${s.id}', '${ch2}', 5, '${users.a}', ${lit(bodyWith('P5'))}),
				('${s.id}', '${ch2}', 6, '${users.b}', ${lit(bodyWith('P6'))});
			update public.stories set paragraph_count = 6 where id = '${s.id}';
		`);
		await markAllRead(users.a, s.id);
		await run(
			users.a,
			`select id from public.save_card('${s.paragraphs[0]}', ${st}, ${st + 'Lonceng perunggu'.length})`
		);

		const candCh2 = await run(
			users.a,
			`select public.submit_candidate('${s.round}', ${lit(bodyWith('Ch2Win', 'Suara lonceng kembali terdengar dari menara.'))}, ${proc},
				${lit(JSON.stringify([{ kind: 'claim', thread_id: tId, action: 'close' }]))}::jsonb)`
		);
		await markAllRead(users.b, s.id);
		await run(users.b, `select public.cast_vote('${s.round}', '${candCh2}')`);
		await expireAndCloseRound(s.round);

		// Lintas bab (+30) + tutup (+10), TIDAK ada touch_stale (+15).
		const bonuses = await psql(`
			select kind, amount from public.thread_bonuses
			where round_id = '${s.round}'
			order by kind;
		`);
		expect(bonuses).toBe('close|10\ntouch_cross_chapter|30');
	});

	it('cerita solo: buka, ambil, dan tutup thread berjalan tanpa baris thread_bonuses', async () => {
		const slug = await run(
			users.a,
			`select public.create_story('Solo Thread', 'Fantasi', 'solo',
				${lit(bodyWith('S1', 'Sebuah pedang kaca tergantung di dinding.'))}, ${proc}, false,
				'[{"kind":"open","phrase":"pedang kaca","name":"Pedang kaca"}]'::jsonb)`
		);
		const info = await psql(`
			select s.id, p.id, t.id, t.origin_start, t.origin_end
			from public.stories s
			join public.paragraphs p on p.story_id = s.id
			join public.threads t on t.story_id = s.id
			where s.slug = ${lit(slug)};
		`);
		const [storyId, p1Id, threadId, st, en] = info.split('|');

		await run(users.a, `select id from public.save_card('${p1Id}', ${st}, ${en})`);
		await run(
			users.a,
			`select * from public.append_solo_paragraph('${storyId}',
				${lit(bodyWith('S2', 'Ia mencabut pedang kaca itu lalu mematahkannya.'))}, ${proc},
				${lit(JSON.stringify([{ kind: 'claim', thread_id: threadId, action: 'close' }]))}::jsonb)`
		);

		expect(
			await psql(`select status, last_paragraph_idx from public.threads where id = '${threadId}'`)
		).toBe('closed|2');
		expect(
			await psql(`select count(*) from public.thread_bonuses where story_id = '${storyId}'`)
		).toBe('0');
	});

	it('RLS & hak akses: tulis langsung ditolak, thread_supports hanya milik sendiri', async () => {
		for (const table of ['threads', 'thread_supports', 'thread_mentions', 'thread_bonuses']) {
			await expect(run(null, `delete from public.${table}`)).rejects.toThrow(/permission denied/);
			await expect(run(users.a, `delete from public.${table}`)).rejects.toThrow(
				/permission denied/
			);
		}
		await expect(
			run(null, `select * from public.propose_thread('${randomUUID()}', 'Anon')`)
		).rejects.toThrow(/permission denied/);
		await expect(
			run(null, `select * from public.support_thread('${randomUUID()}')`)
		).rejects.toThrow(/permission denied/);

		// thread_supports RLS: user A hanya melihat dukungannya sendiri.
		const b1 = bodyWith('RlsP1', 'Sebuah topeng kayu tergantung di pintu.');
		const s = await makeCollabStory({ bodies: [b1] });
		const st = b1.indexOf('topeng kayu');
		const cardA = await run(
			users.a,
			`select id from public.save_card('${s.paragraphs[0]}', ${st}, ${st + 'topeng kayu'.length})`
		);
		const tId = await run(
			users.a,
			`select thread_id from public.propose_thread('${cardA}', 'Topeng kayu')`
		);
		await run(users.b, `select * from public.support_thread('${tId}')`);

		expect(
			await run(users.a, `select count(*) from public.thread_supports where thread_id = '${tId}'`)
		).toBe('1');
		expect(
			await run(null, `select count(*) from public.thread_supports where thread_id = '${tId}'`)
		).toBe('0');
	});
});
