import { error, fail } from '@sveltejs/kit';
import { formText } from '#lib/auth/validate.ts';
import { processLabel } from '#lib/editor/paragraph.ts';
import { MIN_PARAGRAPHS_FOR_CONSTRAINT } from '#lib/game/constraints.ts';
import { isObjectionReasonKey } from '#lib/game/continuity.ts';
import { mapObjectionRow } from '#lib/server/continuity.ts';
import { firstUnread, loadGate } from '#lib/server/reading.ts';
import { loadRoundTab } from '#lib/server/round.ts';
import { canAppend, loadStory, openRound, votingChapter } from '#lib/server/story.ts';
import { loadThreadsTab } from '#lib/server/threads.ts';
import { storyErrorMessage } from '#lib/story/errors.ts';
import { chapterParam, timeAgo } from '#lib/story/format.ts';
import type { Json } from '#lib/supabase/database.types.ts';
import type { Actions, PageServerLoad } from './$types';

type Locals = App.Locals;

/** Satu bab narasi (maksimal chapter_size paragraf), satu query (termasuk sorotan kartu, thread & sengketa). */
async function loadChapter(locals: Locals, storyId: string, chapter: number, now: Date) {
	const { data, error: dbError } = await locals
		.supabase!.from('chapters')
		.select(
			'paragraphs(id, idx, body, process_json, wound, created_at, author_id, profiles!paragraphs_author_id_profiles_id_fk(username), reads(user_id), cards(id, start_offset, end_offset), thread_mentions(start_offset, end_offset, threads!inner(status)), objections!objections_paragraph_id_paragraphs_id_fk(id, candidate_id, paragraph_id, reporter_id, reason_key, reason_text, stake, status, valid_count, invalid_count, defense_note, defended_at, resolved_phase, wound_thread_id, reporter:profiles!objections_reporter_id_profiles_id_fk(username), objection_evidences(id, side, paragraph_idx, snapshot), objection_rulings(verdict)))'
		)
		.eq('story_id', storyId)
		.eq('number', chapter)
		.order('idx', { referencedTable: 'paragraphs' })
		.maybeSingle();
	if (dbError) error(503, 'Narasi belum bisa dimuat.');
	const viewerId = locals.viewer?.id;
	return (data?.paragraphs ?? []).map((p) => ({
		id: p.id,
		idx: p.idx,
		body: p.body,
		author: p.profiles?.username ?? 'anonim',
		mine: p.author_id === viewerId,
		wound: p.wound,
		// RLS: hanya baris milik pembaca sendiri yang ikut.
		read: p.reads.length > 0,
		cards: p.cards.map((c) => ({ id: c.id, start: c.start_offset, end: c.end_offset })),
		threads: (p.thread_mentions ?? [])
			.filter((m) => m.threads?.status === 'open' || m.threads?.status === 'closed')
			.map((m) => ({ start: m.start_offset, end: m.end_offset })),
		objections: (p.objections ?? []).map((o) =>
			mapObjectionRow(o, {
				viewerId,
				isCandidateAuthor: p.author_id === viewerId
			})
		),
		createdAt: p.created_at,
		ago: timeAgo(p.created_at, now),
		process: processLabel(p.process_json)
	}));
}

// Jumlah query tetap, berapa pun panjang ceritanya. Hanya isi tab yang dibuka yang dimuat.
export const load: PageServerLoad = async ({ locals, params, url, depends }) => {
	depends('naratia:baca');
	const story = await loadStory(locals.supabase, params.slug);
	const collab = story.mode === 'collab';
	const rawTab = url.searchParams.get('tab');
	const tab: 'narasi' | 'threads' | 'ronde' =
		rawTab === 'threads' ? 'threads' : collab && rawTab === 'ronde' ? 'ronde' : 'narasi';
	const latestChapter = story.chapters[0] ?? null;
	const latest = latestChapter?.number ?? 1;
	const chapter = chapterParam(url.searchParams.get('bab'), latest);
	const now = new Date();
	const reader = Boolean(locals.viewer?.username);
	const activeRound = collab ? openRound(story) : null;
	const voting = collab ? votingChapter(story) : null;

	const canConfigureEstafet = Boolean(
		reader &&
		activeRound &&
		story.status === 'active' &&
		activeRound.holder_id === locals.viewer?.id &&
		!activeRound.holder_configured_at &&
		!activeRound.pick_until &&
		activeRound.candidate_count === 0
	);

	const [paragraphs, threads, round, gate, ownParagraphs, openThreadsCount] = await Promise.all([
		tab === 'narasi' ? loadChapter(locals, story.id, chapter, now) : [],
		tab === 'threads' ? loadThreadsTab(locals.supabase!, story, locals.viewer?.id) : null,
		tab === 'ronde' ? loadRoundTab(locals.supabase!, story, locals.viewer?.id, now) : null,
		reader ? loadGate(locals.supabase!, story.id) : null,
		// Cek syarat >= 3 paragraf pada index paragraphs_story_author_idx, maks 3 baris (O(1)).
		canConfigureEstafet
			? locals
					.supabase!.from('paragraphs')
					.select('id')
					.eq('story_id', story.id)
					.eq('author_id', locals.viewer!.id)
					.limit(MIN_PARAGRAPHS_FOR_CONSTRAINT)
			: null,
		locals
			.supabase!.from('threads')
			.select('id', { count: 'exact', head: true })
			.eq('story_id', story.id)
			.eq('status', 'open')
	]);
	// Tautan ke paragraf pertama yang belum terbaca, hanya kalau tidak ada di layar ini.
	const elsewhere = Boolean(gate?.remaining) && paragraphs.every((p) => p.read);

	return {
		story: {
			slug: story.slug,
			title: story.title,
			genre: story.genre,
			mode: story.mode as 'solo' | 'collab',
			status: story.status,
			license: story.license,
			paragraphCount: story.paragraph_count
		},
		tab,
		openThreadCount: openThreadsCount.count ?? 0,
		roundNumber: activeRound?.number ?? null,
		votingChapterNumber: voting?.number ?? null,
		endedSummary:
			story.status === 'ended' && latestChapter?.voting_outcome === 'end'
				? {
						chapter: latestChapter.number,
						continueVotes: latestChapter.continue_votes ?? 0,
						endVotes: latestChapter.end_votes ?? 0
					}
				: null,
		estafet: canConfigureEstafet
			? {
					roundId: activeRound!.id,
					roundNumber: activeRound!.number,
					preset: activeRound!.preset,
					acceptedParagraphs: ownParagraphs?.data?.length ?? 0,
					requiredParagraphs: MIN_PARAGRAPHS_FOR_CONSTRAINT
				}
			: null,
		chapter,
		latest,
		canAppend: canAppend(story, locals.viewer?.id),
		paragraphs,
		threads,
		round,
		gate: gate && {
			...gate,
			next: elsewhere ? await firstUnread(locals.supabase!, story.id) : null
		}
	};
};

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Memilih kandidat: sebagai pembaca (`cast_vote`) atau pemegang estafet (`pick_winner`). */
async function choose(
	fn: 'cast_vote' | 'pick_winner',
	{ request, locals }: { request: Request; locals: Locals }
) {
	if (!locals.viewer || !locals.supabase) {
		return fail(401, { error: storyErrorMessage('not_authenticated') });
	}
	const form = await request.formData();
	const round = formText(form, 'ronde');
	const candidate = formText(form, 'kandidat');
	if (!UUID.test(round) || !UUID.test(candidate)) {
		return fail(400, { error: storyErrorMessage('invalid_candidate') });
	}
	const { error: dbError } = await locals.supabase.rpc(fn, {
		p_round_id: round,
		p_candidate_id: candidate
	});
	if (dbError) return fail(400, { error: storyErrorMessage(dbError.message) });
	return { done: true };
}

export const actions: Actions = {
	pilih: (event) => choose('cast_vote', event),
	pemenang: (event) => choose('pick_winner', event),
	atur_ronde: async ({ request, locals }) => {
		if (!locals.viewer || !locals.supabase) {
			return fail(401, { estafetError: storyErrorMessage('not_authenticated') });
		}
		const form = await request.formData();
		const round = formText(form, 'ronde');
		const preset = formText(form, 'preset');
		const constraint = formText(form, 'constraint') || null;
		if (!UUID.test(round)) {
			return fail(400, { estafetError: storyErrorMessage('round_not_found') });
		}
		const { error: dbError } = await locals.supabase.rpc('configure_round', {
			p_round_id: round,
			p_preset: preset,
			p_constraint_key: constraint
		});
		if (dbError) return fail(400, { estafetError: storyErrorMessage(dbError.message) });
		return { estafetDone: true };
	},
	pilih_bab: async ({ request, locals }) => {
		if (!locals.viewer || !locals.supabase) {
			return fail(401, { error: storyErrorMessage('not_authenticated') });
		}
		const form = await request.formData();
		const chapter = formText(form, 'bab');
		const choice = formText(form, 'pilihan');
		if (!UUID.test(chapter)) {
			return fail(400, { error: storyErrorMessage('chapter_not_found') });
		}
		if (choice !== 'continue' && choice !== 'end') {
			return fail(400, { error: storyErrorMessage('invalid_chapter_choice') });
		}
		const { error: dbError } = await locals.supabase.rpc('cast_chapter_vote', {
			p_chapter_id: chapter,
			p_choice: choice
		});
		if (dbError) return fail(400, { error: storyErrorMessage(dbError.message) });
		return { done: true };
	},
	usul_thread: async ({ request, locals }) => {
		if (!locals.viewer || !locals.supabase) {
			return fail(401, { threadError: storyErrorMessage('not_authenticated') });
		}
		const form = await request.formData();
		const card = formText(form, 'kartu');
		const name = formText(form, 'nama');
		if (!UUID.test(card)) {
			return fail(400, { threadError: storyErrorMessage('card_not_found') });
		}
		const { data, error: dbError } = await locals.supabase.rpc('propose_thread', {
			p_card_id: card,
			p_name: name
		});
		if (dbError) return fail(400, { threadError: storyErrorMessage(dbError.message) });
		const row = data?.[0];
		return {
			threadProposed: true,
			merged: Boolean(row?.merged),
			promoted: row?.status === 'open'
		};
	},
	dukung_thread: async ({ request, locals }) => {
		if (!locals.viewer || !locals.supabase) {
			return fail(401, { threadError: storyErrorMessage('not_authenticated') });
		}
		const form = await request.formData();
		const thread = formText(form, 'thread');
		if (!UUID.test(thread)) {
			return fail(400, { threadError: storyErrorMessage('thread_not_found') });
		}
		const { data, error: dbError } = await locals.supabase.rpc('support_thread', {
			p_thread_id: thread
		});
		if (dbError) return fail(400, { threadError: storyErrorMessage(dbError.message) });
		return {
			threadSupported: true,
			promoted: data?.[0]?.status === 'open'
		};
	},
	ajukan_keberatan: async ({ request, locals }) => {
		if (!locals.viewer || !locals.supabase) {
			return fail(401, { objectionError: storyErrorMessage('not_authenticated') });
		}
		const form = await request.formData();
		const candidate = formText(form, 'kandidat');
		const reasonKey = formText(form, 'jenis');
		const reasonText = formText(form, 'alasan');
		const rawEvidences = formText(form, 'bukti');
		if (!UUID.test(candidate)) {
			return fail(400, { objectionError: storyErrorMessage('invalid_candidate') });
		}
		if (!isObjectionReasonKey(reasonKey)) {
			return fail(400, { objectionError: storyErrorMessage('invalid_objection_reason') });
		}
		let evidences: Json;
		try {
			const parsed = JSON.parse(rawEvidences) as unknown;
			if (!Array.isArray(parsed) || parsed.length === 0) {
				return fail(400, { objectionError: storyErrorMessage('invalid_evidence') });
			}
			evidences = parsed as Json;
		} catch {
			return fail(400, { objectionError: storyErrorMessage('invalid_evidence') });
		}
		const { error: dbError } = await locals.supabase.rpc('file_objection', {
			p_candidate_id: candidate,
			p_reason_key: reasonKey,
			p_reason_text: reasonText,
			p_evidences: evidences
		});
		if (dbError) return fail(400, { objectionError: storyErrorMessage(dbError.message) });
		return { objectionFiled: true };
	},
	bela_keberatan: async ({ request, locals }) => {
		if (!locals.viewer || !locals.supabase) {
			return fail(401, { objectionError: storyErrorMessage('not_authenticated') });
		}
		const form = await request.formData();
		const objection = formText(form, 'keberatan');
		const note = formText(form, 'catatan') || null;
		const rawEvidences = formText(form, 'bukti');
		if (!UUID.test(objection)) {
			return fail(400, { objectionError: storyErrorMessage('objection_not_found') });
		}
		let evidences: Json;
		try {
			const parsed = JSON.parse(rawEvidences) as unknown;
			if (!Array.isArray(parsed) || parsed.length === 0) {
				return fail(400, { objectionError: storyErrorMessage('invalid_evidence') });
			}
			evidences = parsed as Json;
		} catch {
			return fail(400, { objectionError: storyErrorMessage('invalid_evidence') });
		}
		const { error: dbError } = await locals.supabase.rpc('defend_objection', {
			p_objection_id: objection,
			p_evidences: evidences,
			p_note: note
		});
		if (dbError) return fail(400, { objectionError: storyErrorMessage(dbError.message) });
		return { defenseSubmitted: true };
	},
	putus_keberatan: async ({ request, locals }) => {
		if (!locals.viewer || !locals.supabase) {
			return fail(401, { error: storyErrorMessage('not_authenticated') });
		}
		const form = await request.formData();
		const objection = formText(form, 'keberatan');
		const verdict = formText(form, 'putusan');
		if (!UUID.test(objection)) {
			return fail(400, { error: storyErrorMessage('objection_not_found') });
		}
		if (verdict !== 'valid' && verdict !== 'invalid') {
			return fail(400, { error: storyErrorMessage('invalid_verdict') });
		}
		const { data, error: dbError } = await locals.supabase.rpc('rule_objection', {
			p_objection_id: objection,
			p_verdict: verdict
		});
		if (dbError) return fail(400, { error: storyErrorMessage(dbError.message) });
		const row = data?.[0];
		return {
			rulingSaved: true,
			status: row?.status ?? null,
			woundCreated: Boolean(row?.wound_thread_id)
		};
	}
};
