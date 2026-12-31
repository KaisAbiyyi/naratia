import { error, fail, redirect } from '@sveltejs/kit';
import { DEV_TEST_PASSWORD } from '$app/env/private';
import { formText } from '#lib/auth/validate.ts';
import { parseTestUsername, testEmail } from '#lib/dev/accounts.ts';
import { timeLeft } from '#lib/round/round.ts';
import { devPanelEnabled } from '#lib/server/dev-panel.ts';
import type { Actions, PageServerLoad } from './$types';

export type DevTab = 'peta' | 'komponen' | 'akun' | 'ronde';
const TABS: readonly DevTab[] = ['peta', 'komponen', 'akun', 'ronde'];
const SAMPLE_SLUGS = ['mercusuar-pulau-garam', 'pasar-malam-terakhir', 'kota-yang-lupa-hujan'];
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Dipanggil di load DAN di setiap action: action SvelteKit tidak lewat gerbang load. */
function assertDevPanel() {
	// Di production (atau tanpa PUBLIC_DEV_PANEL=1) panel ini tidak ada sama sekali.
	if (!devPanelEnabled) error(404, 'Halaman tidak ditemukan');
}

/** Hasil fungsi penutupan ronde atau voting bab dalam bahasa yang bisa dibaca pemilik. */
const OUTCOME: Record<string, string> = {
	won: 'Ronde ditutup. Pemenangnya masuk narasi.',
	extended: 'Ronde diperpanjang.',
	awaiting_pick: 'Waktu habis tanpa suara. Sekarang menunggu pemegang estafet memilih.',
	sleeping: 'Tidak ada kandidat sampai batasnya. Cerita sekarang tidur.',
	not_due: 'Waktu dimajukan 1 jam. Ronde masih berjalan.',
	already_closed: 'Ronde atau voting bab ini sudah ditutup.',
	continued: 'Voting bab ditutup. Cerita lanjut ke bab berikutnya.',
	ended: 'Voting bab ditutup. Cerita sekarang tamat.'
};

const DEV_ERROR: Record<string, string> = {
	dev_tools_disabled: 'Alat dev dimatikan di database.',
	test_account_required: 'Masuk dulu sebagai akun uji.',
	story_not_allowed: 'Hanya untuk cerita contoh atau cerita buatan akun uji.',
	round_not_found: 'Tidak ada ronde terbuka di cerita ini.',
	round_closed: 'Waktu ronde ini sudah habis.',
	no_test_account_left: 'Semua akun uji sudah punya kandidat di ronde ini.',
	invalid_chapter_size: 'Ukuran bab hanya bisa 5 atau 20.',
	chapter_vote_not_found: 'Tidak ada voting bab yang sedang berjalan di cerita ini.',
	invalid_scenario: 'Skenario Continuity Cop tidak dikenal.'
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
	const [roundsRes, samplesRes] = locals.supabase
		? await Promise.all([
				locals.supabase
					.from('rounds')
					.select(
						'id, number, candidate_count, closes_at, pick_until, stories!inner(id, slug, title)'
					)
					.eq('status', 'open')
					.order('closes_at')
					.limit(30),
				locals.supabase
					.from('stories')
					.select(
						'id, slug, title, status, chapter_size, paragraph_count, chapters(number, status, voting_closes_at)'
					)
					.in('slug', SAMPLE_SLUGS)
					.order('number', { referencedTable: 'chapters', ascending: false })
					.limit(1, { referencedTable: 'chapters' })
			])
		: [{ data: null }, { data: null }];
	const now = new Date();

	return {
		tab,
		rounds: (roundsRes.data ?? []).map((r) => ({
			storyId: r.stories.id,
			slug: r.stories.slug,
			title: r.stories.title,
			summary: `Ronde ${r.number} · ${r.candidate_count} kandidat · ${
				r.pick_until
					? `estafet memilih, batasnya ${timeLeft(r.pick_until, now)}`
					: `ditutup ${timeLeft(r.closes_at, now)}`
			}`
		})),
		sampleChapters: (samplesRes.data ?? []).map((s) => {
			const latest = s.chapters[0];
			return {
				storyId: s.id,
				slug: s.slug,
				title: s.title,
				status: s.status,
				chapterSize: s.chapter_size,
				paragraphCount: s.paragraph_count,
				chapterNumber: latest?.number ?? 1,
				voting: latest?.status === 'voting',
				votingClosesIn: latest?.voting_closes_at ? timeLeft(latest.voting_closes_at, now) : null
			};
		}),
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
		const storyId = formText(form, 'cerita');
		if (!tool || !UUID.test(storyId))
			return fail(400, { error: 'Alat atau cerita tidak dikenal.' });
		const { data, error: rpcError } = await locals.supabase.rpc(tool, {
			p_story_id: storyId
		});
		if (rpcError) {
			return fail(400, { error: DEV_ERROR[rpcError.message] ?? 'Belum bisa dijalankan.' });
		}
		return { message: OUTCOME[data] ?? 'Kandidat uji ditambahkan.' };
	},

	bab_ukuran: async ({ request, locals }) => {
		assertDevPanel();
		if (!locals.supabase) return fail(503, { error: 'Server belum terhubung ke database.' });
		const form = await request.formData();
		const storyId = formText(form, 'cerita');
		const size = Number(formText(form, 'ukuran'));
		if (!UUID.test(storyId) || (size !== 5 && size !== 20)) {
			return fail(400, { error: 'Ukuran bab hanya bisa 5 atau 20.' });
		}
		const { data, error: rpcError } = await locals.supabase.rpc('dev_set_chapter_size', {
			p_story_id: storyId,
			p_size: size
		});
		if (rpcError) {
			return fail(400, { error: DEV_ERROR[rpcError.message] ?? 'Belum bisa mengubah ukuran bab.' });
		}
		return { message: `Ukuran bab diubah menjadi ${data} paragraf.` };
	},

	bab_tutup: async ({ request, locals }) => {
		assertDevPanel();
		if (!locals.supabase) return fail(503, { error: 'Server belum terhubung ke database.' });
		const form = await request.formData();
		const storyId = formText(form, 'cerita');
		if (!UUID.test(storyId)) return fail(400, { error: 'Cerita tidak dikenal.' });
		const { data, error: rpcError } = await locals.supabase.rpc('dev_close_chapter_vote', {
			p_story_id: storyId
		});
		if (rpcError) {
			return fail(400, { error: DEV_ERROR[rpcError.message] ?? 'Belum bisa menutup voting bab.' });
		}
		return { message: OUTCOME[data] ?? 'Voting bab ditutup.' };
	},

	skenario: async ({ locals }) => {
		assertDevPanel();
		if (!locals.supabase) return fail(503, { error: 'Server belum terhubung ke database.' });
		if (!locals.viewer?.isTestAccount) {
			return fail(403, { error: 'Masuk dulu sebagai akun uji untuk menjalankan skenario.' });
		}
		const { data, error: rpcError } = await locals.supabase.rpc('dev_run_prototype_scenario');
		if (rpcError) {
			return fail(400, {
				error: DEV_ERROR[rpcError.message] ?? 'Skenario prototipe belum bisa dijalankan.'
			});
		}
		const scenario = data as {
			storySlug: string;
			balance: number;
			entries: { id: number; delta: number; balanceAfter: number; reason: string; label: string }[];
		};
		return {
			message: `Skenario prototipe selesai. Saldo akhir kamu_uji: ${scenario.balance} tinta.`,
			scenario
		};
	},

	skenario_keberatan: async ({ request, locals }) => {
		assertDevPanel();
		if (!locals.supabase) return fail(503, { error: 'Server belum terhubung ke database.' });
		if (!locals.viewer?.isTestAccount) {
			return fail(403, { error: 'Masuk dulu sebagai akun uji untuk menjalankan skenario.' });
		}
		const form = await request.formData();
		const kasus = formText(form, 'kasus');
		if (kasus !== 'valid' && kasus !== 'invalid' && kasus !== 'dispute') {
			return fail(400, { error: DEV_ERROR.invalid_scenario });
		}
		const { data, error: rpcError } = await locals.supabase.rpc('dev_run_continuity_scenario', {
			p_case: kasus
		});
		if (rpcError) {
			return fail(400, {
				error: DEV_ERROR[rpcError.message] ?? 'Skenario Continuity Cop belum bisa dijalankan.'
			});
		}
		const scenario = data as {
			case: 'valid' | 'invalid' | 'dispute';
			storySlug: string;
			balance: number;
			authorBalance: number;
			entries: { id: number; delta: number; balanceAfter: number; reason: string; label: string }[];
		};
		const message =
			scenario.case === 'valid'
				? `Skenario 1 (Seruni vs Sekar) selesai. Keberatan sah +25; saldo kamu_uji: ${scenario.balance} tinta.`
				: scenario.case === 'invalid'
					? `Skenario 2 (keberatan tidak sah) selesai. Taruhan 10 pindah ke lentera (saldo lentera: ${scenario.authorBalance}).`
					: 'Skenario 3 (sengketa di ¶7) siap. Masuk sebagai lentera lalu buka ¶7 untuk memutus sah dan melihat luka kontinuitas.';
		return {
			message,
			continuityScenario: scenario
		};
	}
};
