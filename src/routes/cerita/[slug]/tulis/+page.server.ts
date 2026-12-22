import { fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { formText } from '#lib/auth/validate.ts';
import { parseProcess } from '#lib/editor/paragraph.ts';
import { canAppend, loadStory } from '#lib/server/story.ts';
import { storyErrorMessage } from '#lib/story/errors.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, params }) => {
	const back = resolve('/cerita/[slug]', { slug: params.slug });
	if (!locals.viewer) redirect(303, `/masuk?next=${encodeURIComponent(`${back}/tulis`)}`);
	const story = await loadStory(locals.supabase, params.slug);
	if (!canAppend(story, locals.viewer.id)) redirect(303, back);

	const { data: last } = await locals
		.supabase!.from('paragraphs')
		.select('body')
		.eq('story_id', story.id)
		.eq('idx', story.paragraph_count)
		.maybeSingle();

	return {
		story: { slug: story.slug, title: story.title },
		next: story.paragraph_count + 1,
		// Ujung paragraf sebelumnya sebagai pengingat.
		previous: last ? [...last.body].slice(-240).join('') : null
	};
};

export const actions: Actions = {
	default: async ({ request, locals, params }) => {
		if (!locals.viewer || !locals.supabase) redirect(303, '/masuk');
		const form = await request.formData();
		const body = formText(form, 'body');
		const story = await loadStory(locals.supabase, params.slug);

		// Pemilik, mode, panjang, dan rate limit diperiksa di dalam fungsi.
		const { data, error } = await locals.supabase.rpc('append_solo_paragraph', {
			p_story_id: story.id,
			p_body: body,
			p_process: parseProcess(formText(form, 'process')) as never
		});
		if (error) return fail(400, { body, error: storyErrorMessage(error.message) });

		const slug = resolve('/cerita/[slug]', { slug: params.slug });
		redirect(303, `${slug}?bab=${data[0].chapter_number}#p-${data[0].paragraph_idx}`);
	}
};
