import { error, fail } from '@sveltejs/kit';
import { formText } from '#lib/auth/validate.ts';
import { processLabel } from '#lib/editor/paragraph.ts';
import { firstUnread, loadGate } from '#lib/server/reading.ts';
import { loadRoundTab } from '#lib/server/round.ts';
import { canAppend, loadStory, openRound } from '#lib/server/story.ts';
import { storyErrorMessage } from '#lib/story/errors.ts';
import { chapterParam, timeAgo } from '#lib/story/format.ts';
import type { Actions, PageServerLoad } from './$types';

type Locals = App.Locals;

/** Satu bab narasi (maksimal chapter_size paragraf), satu query. */
async function loadChapter(locals: Locals, storyId: string, chapter: number, now: Date) {
	const { data, error: dbError } = await locals
		.supabase!.from('chapters')
		.select(
			'paragraphs(id, idx, body, process_json, created_at, author_id, profiles!paragraphs_author_id_profiles_id_fk(username), reads(user_id), cards(id, start_offset, end_offset))'
		)
		.eq('story_id', storyId)
		.eq('number', chapter)
		.order('idx', { referencedTable: 'paragraphs' })
		.maybeSingle();
	if (dbError) error(503, 'Narasi belum bisa dimuat.');
	return (data?.paragraphs ?? []).map((p) => ({
		id: p.id,
		idx: p.idx,
		body: p.body,
		author: p.profiles?.username ?? 'anonim',
		mine: p.author_id === locals.viewer?.id,
		// RLS: hanya baris milik pembaca sendiri yang ikut.
		read: p.reads.length > 0,
		cards: p.cards.map((c) => ({ id: c.id, start: c.start_offset, end: c.end_offset })),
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
	const tab: 'narasi' | 'ronde' =
		collab && url.searchParams.get('tab') === 'ronde' ? 'ronde' : 'narasi';
	const latest = story.chapters[0]?.number ?? 1;
	const chapter = chapterParam(url.searchParams.get('bab'), latest);
	const now = new Date();
	const reader = Boolean(locals.viewer?.username);

	const [paragraphs, round, gate] = await Promise.all([
		tab === 'narasi' ? loadChapter(locals, story.id, chapter, now) : [],
		tab === 'ronde' ? loadRoundTab(locals.supabase!, story, locals.viewer?.id, now) : null,
		reader ? loadGate(locals.supabase!, story.id) : null
	]);
	// Tautan ke paragraf pertama yang belum terbaca, hanya kalau tidak ada di layar ini.
	const elsewhere = Boolean(gate?.remaining) && paragraphs.every((p) => p.read);

	return {
		story: {
			slug: story.slug,
			title: story.title,
			genre: story.genre,
			mode: story.mode,
			status: story.status,
			license: story.license,
			paragraphCount: story.paragraph_count
		},
		tab,
		roundNumber: collab ? (openRound(story)?.number ?? null) : null,
		chapter,
		latest,
		canAppend: canAppend(story, locals.viewer?.id),
		paragraphs,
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
	pemenang: (event) => choose('pick_winner', event)
};
