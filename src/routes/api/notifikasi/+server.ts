import { json } from '@sveltejs/kit';
import { apiError, readJson } from '#lib/server/api.ts';
import { timeAgo } from '#lib/story/format.ts';
import type { RequestHandler } from './$types';

const LIST_MAX = 30;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Notifikasi terbaru milik sendiri (RLS). Satu query pada index notifications_user_created_idx. */
export const GET: RequestHandler = async ({ locals }) => {
	if (!locals.viewer || !locals.supabase) return apiError('not_authenticated', 401);
	const { data, error } = await locals.supabase
		.from('notifications')
		.select('id, kind, story_slug, story_title, round_number, read_at, created_at')
		.order('created_at', { ascending: false })
		.order('id', { ascending: false })
		.limit(LIST_MAX);
	if (error) return apiError(error.message, 503);

	const now = new Date();
	return json(
		{
			notifications: data.map((n) => ({
				id: n.id,
				kind: n.kind === 'round_won' ? 'round_won' : 'round_closing_soon',
				slug: n.story_slug,
				title: n.story_title,
				roundNumber: n.round_number,
				read: n.read_at !== null,
				ago: timeAgo(n.created_at, now),
				createdAt: n.created_at
			}))
		},
		{ headers: { 'cache-control': 'private, no-store' } }
	);
};

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.viewer || !locals.supabase) return apiError('not_authenticated', 401);
	const input = (await readJson(request)) as Record<string, unknown> | null | undefined;
	if (input?.all === true) {
		const { data, error } = await locals.supabase.rpc('mark_notifications_read', { p_ids: null });
		return error ? apiError(error.message) : json({ updated: data ?? 0 });
	}
	const ids = input?.ids;
	if (!Array.isArray(ids) || ids.length === 0 || ids.length > 100) {
		return apiError('invalid_batch');
	}
	if (!ids.every((id): id is string => typeof id === 'string' && UUID.test(id))) {
		return apiError('invalid_batch');
	}
	const { data, error } = await locals.supabase.rpc('mark_notifications_read', { p_ids: ids });
	return error ? apiError(error.message) : json({ updated: data ?? 0 });
};
