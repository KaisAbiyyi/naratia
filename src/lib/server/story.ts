import { error } from '@sveltejs/kit';
import { isDue } from '#lib/round/round.ts';
import type { Supabase } from '#lib/server/supabase.ts';

// Satu literal utuh supaya supabase-js bisa menurunkan tipe hasilnya.
const STORY_COLUMNS =
	'id, slug, title, genre, mode, license, status, paragraph_count, created_by, chapters(number), rounds(id, number, status, preset, constraint_key, closes_at, pick_until, holder_id, vote_extended, extended_count, candidate_count, winner_candidate_id, holder:profiles!rounds_holder_id_profiles_id_fk(username))';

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
 * nomor bab terbaru, dan dua ronde terakhir. Kalau ronde sudah lewat waktunya tapi pg_cron belum
 * sempat menutupnya, ronde ditutup dulu (idempoten, server yang memutuskan) lalu dimuat ulang sekali.
 */
export async function loadStory(supabase: Supabase | null, slug: string) {
	if (!supabase) error(503, 'Cerita belum bisa dimuat.');
	const story = await fetchStory(supabase, slug);
	const round = openRound(story);
	if (!round || story.status !== 'active' || !isDue(round, new Date())) return story;
	const { error: closeError } = await supabase.rpc('close_round', { p_round_id: round.id });
	return closeError ? story : fetchStory(supabase, slug);
}

export type StoryData = Awaited<ReturnType<typeof loadStory>>;

/** Ronde yang sedang berjalan, kalau ada (selalu yang bernomor paling besar). */
export function openRound<R extends { status: string }>(story: { rounds: R[] }): R | null {
	return story.rounds.find((r) => r.status === 'open') ?? null;
}

/** Hanya pembuat cerita solo yang masih aktif yang boleh menambah paragraf langsung. */
export function canAppend(
	story: { mode: string; status: string; created_by: string },
	viewerId: string | undefined
): boolean {
	return story.mode === 'solo' && story.status === 'active' && story.created_by === viewerId;
}
