import { devPanelEnabled } from '#lib/server/dev-panel.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals, depends }) => {
	depends('naratia:kartu');
	depends('naratia:notif');
	depends('naratia:tinta');
	// Semuanya ringan & tetap: kartu maks 500 (index), notifikasi O(1) penghitung, tinta O(1) satu baris.
	const [cards, unread, ink] = locals.viewer?.username
		? await Promise.all([
				locals.supabase!.from('cards').select('id', { count: 'exact', head: true }),
				locals.supabase!.rpc('unread_notification_count'),
				locals.supabase!.rpc('my_ink_balance')
			])
		: [null, null, null];

	return {
		/** `null` = saldo gagal dimuat; jangan tampilkan angka tebakan. */
		tinta: ink?.data ?? null,
		cards: cards?.count ?? 0,
		unreadNotifications: unread?.data ?? 0,
		devPanel: devPanelEnabled,
		viewer: locals.viewer?.username
			? { username: locals.viewer.username, isTestAccount: locals.viewer.isTestAccount }
			: null
	};
};
