import { json } from '@sveltejs/kit';
import { storyErrorMessage } from '#lib/story/errors.ts';

/**
 * Isi JSON sebuah permintaan. Content-type wajib JSON: situs lain tidak bisa mengirimnya tanpa
 * izin CORS, jadi endpoint ini aman dari CSRF walau memakai cookie.
 */
export async function readJson(request: Request): Promise<unknown> {
	if (!request.headers.get('content-type')?.startsWith('application/json')) return undefined;
	return request.json().catch(() => undefined);
}

export const apiError = (code: string, status = 400) =>
	json({ error: storyErrorMessage(code) }, { status });
