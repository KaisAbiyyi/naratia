import type { Supabase } from '#lib/server/supabase.ts';

export interface Gate {
	total: number;
	read: number;
	remaining: number;
}

/** O(1): database menyimpan penghitung baca per pengguna per cerita. `null` kalau gagal dibaca. */
export async function loadGate(supabase: Supabase, storyId: string): Promise<Gate | null> {
	const { data } = await supabase.rpc('reading_gate', { p_story_id: storyId });
	const row = data?.[0];
	return row ? { total: row.total_count, read: row.read_count, remaining: row.remaining } : null;
}

/** Paragraf paling awal yang belum dibaca pengguna ini (RLS membatasi `reads` ke miliknya). */
export async function firstUnread(
	supabase: Supabase,
	storyId: string
): Promise<{ idx: number; chapter: number } | null> {
	const { data } = await supabase
		.from('paragraphs')
		.select('idx, chapters(number), reads!left(user_id)')
		.eq('story_id', storyId)
		.is('reads', null)
		.order('idx')
		.limit(1)
		.maybeSingle();
	return data ? { idx: data.idx, chapter: data.chapters?.number ?? 1 } : null;
}
