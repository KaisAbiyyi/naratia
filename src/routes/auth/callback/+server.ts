import { redirect } from '@sveltejs/kit';
import { safeNext } from '#lib/auth/guard.ts';
import { emailOtpType } from '#lib/auth/validate.ts';
import { afterLoginPath } from '#lib/server/after-login.ts';
import type { RequestHandler } from './$types';

/**
 * Tujuan tautan email dan login Google.
 * - `token_hash` + `type`: tautan email. Bisa dibuka di browser mana saja.
 * - `code`: login Google dan tautan dari template email bawaan (PKCE, harus di browser yang sama).
 */
export const GET: RequestHandler = async ({ url, locals }) => {
	const next = safeNext(url.searchParams.get('next'));
	const failed = `/masuk?galat=tautan&next=${encodeURIComponent(next)}`;
	const tokenHash = url.searchParams.get('token_hash');

	if (tokenHash) {
		const type = emailOtpType(url.searchParams.get('type'));
		if (!type) redirect(303, failed);
		// Token sekali pakai tidak diverifikasi lewat GET: pemindai email ikut membuka tautan.
		const query = new URLSearchParams({ token_hash: tokenHash, type, next });
		redirect(303, `/auth/konfirmasi?${query}`);
	}

	const code = url.searchParams.get('code');
	if (!code || !locals.supabase) redirect(303, failed);

	const { data, error } = await locals.supabase.auth.exchangeCodeForSession(code);
	if (error || !data.user) redirect(303, failed);

	redirect(303, await afterLoginPath(locals.supabase, data.user.id, next));
};
