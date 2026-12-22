import { json } from '@sveltejs/kit';
import { apiError, readJson } from '#lib/server/api.ts';
import type { RequestHandler } from './$types';

const LIST_MAX = 50;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Kartu terbaru milik sendiri (RLS). Satu query, index cards_user_created_idx. */
export const GET: RequestHandler = async ({ locals }) => {
	if (!locals.viewer || !locals.supabase) return apiError('not_authenticated', 401);
	const { data, error } = await locals.supabase
		.from('cards')
		.select('id, snapshot, value, paragraphs(idx, chapters(number), stories(slug, title))')
		.order('created_at', { ascending: false })
		.limit(LIST_MAX);
	if (error) return apiError(error.message, 503);
	return json(
		{
			cards: data.map((c) => ({
				id: c.id,
				text: c.snapshot,
				value: c.value,
				idx: c.paragraphs?.idx ?? 0,
				chapter: c.paragraphs?.chapters?.number ?? 1,
				slug: c.paragraphs?.stories?.slug ?? '',
				title: c.paragraphs?.stories?.title ?? ''
			}))
		},
		{ headers: { 'cache-control': 'private, no-store' } }
	);
};

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.viewer || !locals.supabase) return apiError('not_authenticated', 401);
	const input = (await readJson(request)) as Record<string, unknown> | null | undefined;
	const { paragraph, start, end } = input ?? {};
	if (typeof paragraph !== 'string' || !UUID.test(paragraph)) {
		return apiError('paragraph_not_found');
	}
	if (!Number.isInteger(start) || !Number.isInteger(end)) return apiError('invalid_offsets');
	const { data, error } = await locals.supabase.rpc('save_card', {
		p_paragraph_id: paragraph,
		p_start: start as number,
		p_end: end as number
	});
	if (error) return apiError(error.message);
	return json({ id: data.id, start: data.start_offset, end: data.end_offset, value: data.value });
};

export const DELETE: RequestHandler = async ({ request, locals }) => {
	if (!locals.viewer || !locals.supabase) return apiError('not_authenticated', 401);
	const input = (await readJson(request)) as Record<string, unknown> | null | undefined;
	const id = input?.id;
	if (typeof id !== 'string' || !UUID.test(id)) return apiError('invalid_offsets');
	const { error } = await locals.supabase.rpc('delete_card', { p_card_id: id });
	return error ? apiError(error.message) : json({ deleted: true });
};
