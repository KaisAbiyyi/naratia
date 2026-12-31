import { json } from '@sveltejs/kit';
import { ECONOMY, wibDayString } from '#lib/game/economy.ts';
import { apiError } from '#lib/server/api.ts';
import type { RequestHandler } from './$types';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

/**
 * Riwayat tinta milik pengguna yang sedang masuk (RLS: ledger_select_own).
 * Memakai keyset pagination pada index (user_id, id DESC) — O(1) per halaman tanpa OFFSET/SUM.
 */
export const GET: RequestHandler = async ({ locals, url }) => {
	if (!locals.viewer || !locals.supabase) return apiError('not_authenticated', 401);

	const rawLimit = Number(url.searchParams.get('limit') ?? DEFAULT_LIMIT);
	const limit =
		Number.isInteger(rawLimit) && rawLimit >= 1 ? Math.min(rawLimit, MAX_LIMIT) : DEFAULT_LIMIT;
	const rawBefore = url.searchParams.get('before');
	const before = rawBefore !== null ? Number(rawBefore) : null;
	if (before !== null && (!Number.isSafeInteger(before) || before <= 0)) {
		return apiError('invalid_batch');
	}

	let query = locals.supabase
		.from('ledger')
		.select('id, delta, balance_after, reason, label, created_at')
		.order('id', { ascending: false })
		.limit(limit + 1);
	if (before !== null) query = query.lt('id', before);

	const todayWib = wibDayString(new Date());
	const [entriesRes, balanceRes, dailyRes] = await Promise.all([
		query,
		before === null ? locals.supabase.rpc('my_ink_balance') : null,
		before === null
			? locals.supabase
					.from('daily_progress')
					.select('read_vote_tinta')
					.eq('day', todayWib)
					.maybeSingle()
			: null
	]);

	if (entriesRes.error) return apiError(entriesRes.error.message, 503);

	const rows = entriesRes.data ?? [];
	const hasMore = rows.length > limit;
	const page = hasMore ? rows.slice(0, limit) : rows;
	const nextBefore = hasMore ? (page.at(-1)?.id ?? null) : null;

	return json(
		{
			balance: balanceRes?.data ?? page[0]?.balance_after ?? ECONOMY.initialBalance,
			dailyUsed: dailyRes?.data?.read_vote_tinta ?? 0,
			dailyCap: ECONOMY.dailyReadVoteCap,
			items: page.map((r) => ({
				id: r.id,
				delta: r.delta,
				balanceAfter: r.balance_after,
				reason: r.reason,
				label: r.label,
				createdAt: r.created_at
			})),
			nextBefore
		},
		{ headers: { 'cache-control': 'private, no-store' } }
	);
};
