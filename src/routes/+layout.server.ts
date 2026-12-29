import { devPanelEnabled } from '#lib/server/dev-panel.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals, depends }) => {
	depends('naratia:kartu');
	// Hitungan di index cards_user_created_idx, maksimal 500 baris per pengguna.
	const cards = locals.viewer?.username
		? await locals.supabase!.from('cards').select('id', { count: 'exact', head: true })
		: null;

	return {
		cards: cards?.count ?? 0,
		devPanel: devPanelEnabled,
		viewer: locals.viewer?.username
			? { username: locals.viewer.username, isTestAccount: locals.viewer.isTestAccount }
			: null
	};
};
