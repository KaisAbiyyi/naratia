import { json } from '@sveltejs/kit';
import { apiError } from '#lib/server/api.ts';
import { chapterParam } from '#lib/story/format.ts';
import type { RequestHandler } from './$types';

const MAX_CARDS = 100;

/**
 * Daftar kartu milik pengguna + paragraf satu bab untuk Lembar Keberatan / Pembelaan.
 * Dimuat malas saat lembar dibuka agar SSR tab Ronde tetap ringan dan jumlah query tetap.
 */
export const GET: RequestHandler = async ({ locals, params, url }) => {
	if (!locals.viewer || !locals.supabase) return apiError('not_authenticated', 401);

	const { data: story, error: storyError } = await locals.supabase
		.from('stories')
		.select('id, chapters(number)')
		.eq('slug', params.slug)
		.order('number', { referencedTable: 'chapters', ascending: false })
		.limit(1, { referencedTable: 'chapters' })
		.maybeSingle();

	if (storyError) return apiError(storyError.message, 503);
	if (!story) return apiError('story_not_found', 404);

	const totalChapters = story.chapters[0]?.number ?? 1;
	const chapter = chapterParam(url.searchParams.get('bab'), totalChapters);

	const [cardsRes, chapterRes] = await Promise.all([
		locals.supabase
			.from('cards')
			.select(
				'id, paragraph_id, start_offset, end_offset, snapshot, value, paragraphs!inner(idx, story_id)'
			)
			.eq('paragraphs.story_id', story.id)
			.order('created_at', { ascending: false })
			.limit(MAX_CARDS),
		locals.supabase
			.from('chapters')
			.select('paragraphs(id, idx, body)')
			.eq('story_id', story.id)
			.eq('number', chapter)
			.order('idx', { referencedTable: 'paragraphs' })
			.maybeSingle()
	]);

	if (cardsRes.error || chapterRes.error) {
		return apiError(cardsRes.error?.message ?? chapterRes.error?.message ?? 'error', 503);
	}

	return json(
		{
			chapter,
			totalChapters,
			cards: (cardsRes.data ?? []).map((c) => ({
				id: c.id,
				paragraphId: c.paragraph_id,
				idx: c.paragraphs?.idx ?? 0,
				start: c.start_offset,
				end: c.end_offset,
				snapshot: c.snapshot,
				value: c.value
			})),
			paragraphs: (chapterRes.data?.paragraphs ?? []).map((p) => ({
				id: p.id,
				idx: p.idx,
				body: p.body
			}))
		},
		{ headers: { 'cache-control': 'private, no-store' } }
	);
};
