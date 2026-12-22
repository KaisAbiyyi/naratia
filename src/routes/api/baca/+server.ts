import { json } from '@sveltejs/kit';
import { READ_BATCH_MAX } from '#lib/reading/constants.ts';
import { apiError, readJson } from '#lib/server/api.ts';
import type { RequestHandler } from './$types';

/** Mencatat paragraf yang terbaca. Isi batch dan kewajaran waktunya diperiksa `record_reads`. */
export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.viewer || !locals.supabase) return apiError('not_authenticated', 401);
	const batch = await readJson(request);
	if (!Array.isArray(batch) || batch.length > READ_BATCH_MAX) return apiError('invalid_batch');
	const { data, error } = await locals.supabase.rpc('record_reads', { p_reads: batch });
	return error ? apiError(error.message) : json({ read: data });
};
