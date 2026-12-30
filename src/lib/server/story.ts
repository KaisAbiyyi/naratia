import { error } from '@sveltejs/kit';
import { isDue } from '#lib/round/round.ts';
import type { Supabase } from '#lib/server/supabase.ts';

// Satu literal utuh supaya supabase-js bisa menurunkan tipe hasilnya.
const STORY_COLUMNS =
	'id, slug, title, genre, mode, license, status, chapter_size, paragraph_count, created_by, chapters(id, number, status, voting_closes_at, voting_outcome, continue_votes, end_votes), rounds(id, number, status, preset, constraint_key, closes_at, pick_until, holder_id, holder_configured_at, vote_extended, extended_count, candidate_count, winner_candidate_id, holder:profiles!rounds_holder_id_profiles_id_fk(username))';

async function fetchStory(supabase: Supabase, slug: string) {
	const { data, error: dbError } = await supabase
		.from('stories')
		.select(STORY_COLUMNS)
		.eq('slug', slug)
		.order('number', { referencedTable: 'chapters', ascending: false })
		.limit(1, { referencedTable: 'chapters' })
		.order('number', { referencedTable: 'rounds', ascending: false })
		.limit(2, { referencedTable: 'rounds' })
		.maybeSingle();
	if (dbError) error(503, 'Cerita belum bisa dimuat.');
	if (!data) error(404, 'Cerita tidak ditemukan.');
	return data;
}

/**
 * Satu query (index stories_slug_key, chapters_story_number_key, rounds_story_number_key): cerita,
 * bab terbaru, dan dua ronde terakhir. Kalau ronde atau voting bab sudah lewat waktunya tapi
 * pg_cron belum sempat menutupnya, ditutup dulu secara idempoten lalu dimuat ulang sekali.
 */
export async function loadStory(supabase: Supabase | null, slug: string) {
	if (!supabase) error(503, 'Cerita belum bisa dimuat.');
	const story = await fetchStory(supabase, slug);
	if (story.status !== 'active') return story;

	const now = new Date();
	const round = openRound(story);
	if (round && isDue(round, now)) {
		const { error: closeError } = await supabase.rpc('close_round', { p_round_id: round.id });
		return closeError ? story : fetchStory(supabase, slug);
	}

	const voting = votingChapter(story);
	if (voting?.voting_closes_at && new Date(voting.voting_closes_at).getTime() <= now.getTime()) {
		const { error: closeError } = await supabase.rpc('close_chapter_vote', {
			p_chapter_id: voting.id
		});
		return closeError ? story : fetchStory(supabase, slug);
	}

	return story;
}

export type StoryData = Awaited<ReturnType<typeof loadStory>>;

/** Ronde yang sedang berjalan, kalau ada (selalu yang bernomor paling besar). */
export function openRound<R extends { status: string }>(story: { rounds: R[] }): R | null {
	return story.rounds.find((r) => r.status === 'open') ?? null;
}

/** Bab yang sedang dalam voting lanjut/tamat, kalau ada. */
export function votingChapter<C extends { status: string }>(story: { chapters: C[] }): C | null {
	const latest = story.chapters[0];
	return latest?.status === 'voting' ? latest : null;
}

/** Hanya pembuat cerita solo yang masih aktif yang boleh menambah paragraf langsung. */
export function canAppend(
	story: { mode: string; status: string; created_by: string },
	viewerId: string | undefined
): boolean {
	return story.mode === 'solo' && story.status === 'active' && story.created_by === viewerId;
}
