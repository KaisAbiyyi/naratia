import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';

// Keluar hanya lewat POST (form), supaya tautan atau prefetch tidak bisa mengeluarkan pengguna.
export const load: PageServerLoad = () => redirect(303, '/');

export const actions: Actions = {
	default: async ({ locals }) => {
		// Hanya sesi di perangkat ini; perangkat lain tetap masuk.
		await locals.supabase?.auth.signOut({ scope: 'local' });
		redirect(303, '/');
	}
};
