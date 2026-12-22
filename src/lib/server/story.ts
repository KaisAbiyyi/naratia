import { error } from '@sveltejs/kit';
import type { Supabase } from '#lib/server/supabase.ts';

/** Satu query (index stories_slug_key + chapters_story_number_key): cerita dan nomor bab terbaru. */
export async function loadStory(supabase: Supabase | null, slug: string) {
	if (!supabase) error(503, 'Cerita belum bisa dimuat.');
	const { data, error: dbError } = await supabase
		.from('stories')
		.select(
			'id, slug, title, genre, mode, license, status, paragraph_count, created_by, chapters(number)'
		)
		.eq('slug', slug)
		.order('number', { referencedTable: 'chapters', ascending: false })
		.limit(1, { referencedTable: 'chapters' })
		.maybeSingle();
	if (dbError) error(503, 'Cerita belum bisa dimuat.');
	if (!data) error(404, 'Cerita tidak ditemukan.');
	return data;
}

/** Hanya pembuat cerita solo yang masih aktif yang boleh menambah paragraf langsung. */
export function canAppend(
	story: { mode: string; status: string; created_by: string },
	viewerId: string | undefined
): boolean {
	return story.mode === 'solo' && story.status === 'active' && story.created_by === viewerId;
}
