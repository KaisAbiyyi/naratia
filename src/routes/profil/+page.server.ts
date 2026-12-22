import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.viewer?.username || !locals.supabase) {
		redirect(303, `/masuk?next=${encodeURIComponent('/profil')}`);
	}

	const [{ data: profile }, { data: stories, error: storiesError }] = await Promise.all([
		locals.supabase
			.from('profiles')
			.select('username, created_at')
			.eq('id', locals.viewer.id)
			.single(),
		// Index stories_creator_updated_idx.
		locals.supabase
			.from('stories')
			.select('slug, title, mode, paragraph_count')
			.eq('created_by', locals.viewer.id)
			.order('updated_at', { ascending: false })
			.limit(30)
	]);

	return {
		/** `null` = gagal dimuat. */
		stories: storiesError ? null : stories,
		username: profile?.username ?? locals.viewer.username,
		joinedAt: profile?.created_at ?? null,
		// Email hanya ditampilkan ke pemiliknya sendiri.
		email: locals.viewer.email
	};
};
