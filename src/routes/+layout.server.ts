import { devPanelEnabled } from '#lib/server/dev-panel.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals, depends }) => {
	depends('naratia:kartu');
	depends('naratia:notif');
	// Keduanya ringan & tetap: hitungan kartu maks 500 baris (index), notifikasi O(1) lewat penghitung.
	const [cards, unread] = locals.viewer?.username
		? await Promise.all([
				locals.supabase!.from('cards').select('id', { count: 'exact', head: true }),
				locals.supabase!.rpc('unread_notification_count')
			])
		: [null, null];

	return {
		cards: cards?.count ?? 0,
		unreadNotifications: unread?.data ?? 0,
		devPanel: devPanelEnabled,
		viewer: locals.viewer?.username
			? { username: locals.viewer.username, isTestAccount: locals.viewer.isTestAccount }
			: null
	};
};
