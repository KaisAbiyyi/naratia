import { error } from '@sveltejs/kit';
import { processLabel } from '#lib/editor/paragraph.ts';
import { canAppend, loadStory } from '#lib/server/story.ts';
import { chapterParam, timeAgo } from '#lib/story/format.ts';
import type { PageServerLoad } from './$types';

// Selalu dua query, berapa pun panjang ceritanya. Narasi dimuat satu bab (maksimal chapter_size).
export const load: PageServerLoad = async ({ locals, params, url }) => {
	const story = await loadStory(locals.supabase, params.slug);
	const latest = story.chapters[0]?.number ?? 1;
	const chapter = chapterParam(url.searchParams.get('bab'), latest);

	const { data, error: dbError } = await locals
		.supabase!.from('chapters')
		.select(
			'paragraphs(id, idx, body, process_json, created_at, author_id, profiles!paragraphs_author_id_profiles_id_fk(username))'
		)
		.eq('story_id', story.id)
		.eq('number', chapter)
		.order('idx', { referencedTable: 'paragraphs' })
		.maybeSingle();
	if (dbError) error(503, 'Narasi belum bisa dimuat.');

	const now = new Date();
	return {
		story: {
			slug: story.slug,
			title: story.title,
			genre: story.genre,
			mode: story.mode,
			license: story.license,
			paragraphCount: story.paragraph_count
		},
		chapter,
		latest,
		canAppend: canAppend(story, locals.viewer?.id),
		paragraphs: (data?.paragraphs ?? []).map((p) => ({
			id: p.id,
			idx: p.idx,
			body: p.body,
			author: p.profiles?.username ?? 'anonim',
			mine: p.author_id === locals.viewer?.id,
			createdAt: p.created_at,
			ago: timeAgo(p.created_at, now),
			process: processLabel(p.process_json)
		}))
	};
};
