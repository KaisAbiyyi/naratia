import { error, fail, redirect } from '@sveltejs/kit';
import { DEV_TEST_PASSWORD } from '$app/env/private';
import { formText } from '#lib/auth/validate.ts';
import { parseTestUsername, testEmail } from '#lib/dev/accounts.ts';
import { timeLeft } from '#lib/round/round.ts';
import { devPanelEnabled } from '#lib/server/dev-panel.ts';
import type { Actions, PageServerLoad } from './$types';

export type DevTab = 'peta' | 'komponen' | 'akun' | 'ronde';
const TABS: readonly DevTab[] = ['peta', 'komponen', 'akun', 'ronde'];

/** Dipanggil di load DAN di setiap action: action SvelteKit tidak lewat gerbang load. */
function assertDevPanel() {
	// Di production (atau tanpa PUBLIC_DEV_PANEL=1) panel ini tidak ada sama sekali.
	if (!devPanelEnabled) error(404, 'Halaman tidak ditemukan');
}

/** Hasil fungsi penutupan ronde dalam bahasa yang bisa dibaca pemilik. */
const OUTCOME: Record<string, string> = {
	won: 'Ronde ditutup. Pemenangnya masuk narasi.',
	extended: 'Ronde diperpanjang.',
	awaiting_pick: 'Waktu habis tanpa suara. Sekarang menunggu pemegang estafet memilih.',
	sleeping: 'Tidak ada kandidat sampai batasnya. Cerita sekarang tidur.',
	not_due: 'Waktu dimajukan 1 jam. Ronde masih berjalan.',
	already_closed: 'Ronde ini sudah ditutup.'
};

const DEV_ERROR: Record<string, string> = {
	dev_tools_disabled: 'Alat dev dimatikan di database.',
	test_account_required: 'Masuk dulu sebagai akun uji.',
	story_not_allowed: 'Hanya untuk cerita contoh atau cerita buatan akun uji.',
	round_not_found: 'Tidak ada ronde terbuka di cerita ini.',
	round_closed: 'Waktu ronde ini sudah habis.',
	no_test_account_left: 'Semua akun uji sudah punya kandidat di ronde ini.'
};

const ROUND_TOOLS = {
	tutup: 'dev_close_round',
	majukan: 'dev_advance_time',
	kandidat: 'dev_add_test_candidate'
} as const;

export const load: PageServerLoad = async ({ url, setHeaders, locals }) => {
	assertDevPanel();
	setHeaders({ 'x-robots-tag': 'noindex, nofollow', 'cache-control': 'no-store' });

	const requested = url.searchParams.get('tab');
	const tab = TABS.find((t) => t === requested) ?? 'peta';
	const { data: rounds } = (await locals.supabase
		?.from('rounds')
		.select('id, number, candidate_count, closes_at, pick_until, stories!inner(id, slug, title)')
		.eq('status', 'open')
		.order('closes_at')
		.limit(30)) ?? { data: null };
	const now = new Date();

	return {
		tab,
		rounds: (rounds ?? []).map((r) => ({
			storyId: r.stories.id,
			slug: r.stories.slug,
			title: r.stories.title,
			summary: `Ronde ${r.number} · ${r.candidate_count} kandidat · ${
				r.pick_until
					? `estafet memilih, batasnya ${timeLeft(r.pick_until, now)}`
					: `ditutup ${timeLeft(r.closes_at, now)}`
			}`
		})),
		accounts: {
			connected: Boolean(locals.supabase),
			passwordSet: Boolean(DEV_TEST_PASSWORD),
			current: locals.viewer?.username ?? locals.viewer?.email ?? null,
			currentIsTest: locals.viewer?.isTestAccount ?? false
		}
	};
};

export const actions: Actions = {
	masuk: async ({ request, locals }) => {
		assertDevPanel();
		const username = parseTestUsername(formText(await request.formData(), 'akun'));
		if (!username) return fail(400, { error: 'Akun uji tidak dikenal.' });
		if (!locals.supabase) return fail(503, { error: 'Server belum terhubung ke database.' });
		if (!DEV_TEST_PASSWORD) {
			return fail(503, { error: 'DEV_TEST_PASSWORD belum diisi di env.' });
		}

		const { error: authError } = await locals.supabase.auth.signInWithPassword({
			email: testEmail(username),
			password: DEV_TEST_PASSWORD
		});
		if (authError) {
			return fail(400, { error: 'Masuk gagal. Akun uji belum dibuat atau password-nya berbeda.' });
		}
		redirect(303, '/');
	},

	reset: async ({ locals }) => {
		assertDevPanel();
		if (!locals.supabase) return fail(503, { error: 'Server belum terhubung ke database.' });
		if (!locals.viewer?.isTestAccount) {
			return fail(403, { error: 'Masuk dulu sebagai akun uji untuk mereset data contoh.' });
		}
		const { error: rpcError } = await locals.supabase.rpc('dev_reset_sample');
		if (rpcError) return fail(400, { error: 'Data contoh belum bisa direset.' });
		return { reset: true };
	},

	ronde: async ({ request, locals }) => {
		assertDevPanel();
		if (!locals.supabase) return fail(503, { error: 'Server belum terhubung ke database.' });
		const form = await request.formData();
		const tool = ROUND_TOOLS[formText(form, 'alat') as keyof typeof ROUND_TOOLS];
		if (!tool) return fail(400, { error: 'Alat tidak dikenal.' });
		const { data, error: rpcError } = await locals.supabase.rpc(tool, {
			p_story_id: formText(form, 'cerita')
		});
		if (rpcError) {
			return fail(400, { error: DEV_ERROR[rpcError.message] ?? 'Belum bisa dijalankan.' });
		}
		return { message: OUTCOME[data] ?? 'Kandidat uji ditambahkan.' };
	}
};
