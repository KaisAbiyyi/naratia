import { fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { formText } from '#lib/auth/validate.ts';
import { parseProcess } from '#lib/editor/paragraph.ts';
import { storyErrorMessage } from '#lib/story/errors.ts';
import type { Json } from '#lib/supabase/database.types.ts';
import type { Actions, PageServerLoad } from './$types';

const LOGIN = `/masuk?next=${encodeURIComponent('/cerita/baru')}`;

function parseMarks(raw: string): Json {
	if (!raw) return [];
	try {
		const parsed = JSON.parse(raw) as unknown;
		return Array.isArray(parsed) ? (parsed as Json) : [];
	} catch {
		return [];
	}
}

export const load: PageServerLoad = ({ locals }) => {
	if (!locals.viewer?.username) redirect(303, LOGIN);
};

export const actions: Actions = {
	default: async ({ request, locals }) => {
		if (!locals.viewer || !locals.supabase) redirect(303, LOGIN);
		const form = await request.formData();
		const values = {
			title: formText(form, 'title'),
			genre: formText(form, 'genre'),
			mode: formText(form, 'mode') === 'collab' ? 'collab' : 'solo',
			shareCc: formText(form, 'share_cc') === 'on',
			body: formText(form, 'body')
		};

		// Semua isian divalidasi ulang di dalam create_story.
		const { data: slug, error } = await locals.supabase.rpc('create_story', {
			p_title: values.title,
			p_genre: values.genre,
			p_mode: values.mode,
			p_body: values.body,
			p_process: parseProcess(formText(form, 'process')) as never,
			p_share_cc: values.shareCc,
			p_thread_marks: parseMarks(formText(form, 'thread_marks'))
		});
		if (error) return fail(400, { ...values, error: storyErrorMessage(error.message) });

		redirect(303, resolve('/cerita/[slug]', { slug }));
	}
};
