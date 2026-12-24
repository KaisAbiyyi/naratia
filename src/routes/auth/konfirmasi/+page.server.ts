import { redirect } from '@sveltejs/kit';
import { safeNext } from '#lib/auth/guard.ts';
import { emailOtpType, formText } from '#lib/auth/validate.ts';
import { afterLoginPath } from '#lib/server/after-login.ts';
import type { Actions, PageServerLoad } from './$types';

const failedPath = (next: string) => `/masuk?galat=tautan&next=${encodeURIComponent(next)}`;

export const load: PageServerLoad = ({ url }) => {
	const next = safeNext(url.searchParams.get('next'));
	const tokenHash = url.searchParams.get('token_hash');
	const type = emailOtpType(url.searchParams.get('type'));
	if (!tokenHash || !type) redirect(303, failedPath(next));
	return { tokenHash, type, next };
};

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const form = await request.formData();
		const next = safeNext(formText(form, 'next'));
		const tokenHash = formText(form, 'token_hash');
		const type = emailOtpType(formText(form, 'type'));
		if (!tokenHash || !type || !locals.supabase) redirect(303, failedPath(next));

		const { data, error } = await locals.supabase.auth.verifyOtp({
			token_hash: tokenHash,
			type
		});
		if (error || !data.user) redirect(303, failedPath(next));

		redirect(303, await afterLoginPath(locals.supabase, data.user.id, next));
	}
};
