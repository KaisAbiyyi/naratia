/** Menu constraint & preset durasi ronde (design.md §2, pemegang estafet). */

export const MIN_PARAGRAPHS_FOR_CONSTRAINT = 3;

export const ROUND_PRESETS = [
	{ id: 'kilat', name: 'Kilat', duration: '1 jam' },
	{ id: 'normal', name: 'Normal', duration: '24 jam' },
	{ id: 'panjang', name: 'Panjang', duration: '3 hari' }
] as const;

export type RoundPreset = (typeof ROUND_PRESETS)[number]['id'];

export const CONSTRAINT_LABEL: Record<string, string> = {
	tanpa_dialog: 'Tanpa dialog',
	pov_lain: 'Dari sudut pandang tokoh lain',
	maks_satu_tokoh_baru: 'Maksimal 1 tokoh baru',
	kilas_balik: 'Harus ada kilas balik',
	tanpa_tiba_tiba: 'Tanpa kata “tiba-tiba”'
};

export const CONSTRAINTS = Object.entries(CONSTRAINT_LABEL).map(([key, label]) => ({ key, label }));

export function constraintLabel(key: string | null | undefined): string | null {
	if (!key) return null;
	return CONSTRAINT_LABEL[key] ?? null;
}

/** Tanda kutip dialog yang lazim dipakai di Bahasa Indonesia (lurus, lengkung, guillemet). */
const DIALOGUE_QUOTE = /["“”«»]/;
/** Kata "tiba-tiba" atau "tiba tiba" sebagai kata utuh (tidak mencocokkan potongan kata lain). */
const TIBA_TIBA = /\btiba[\s-]+tiba\b/i;

/**
 * Peringatan sederhana di editor untuk constraint yang bisa dideteksi secara mekanis.
 * Tidak memblokir kiriman (design.md §2: pelanggaran constraint dinilai pembaca lewat Continuity Cop).
 */
export function checkConstraintWarning(
	constraintKey: string | null | undefined,
	body: string
): string | null {
	if (!constraintKey || !body) return null;
	if (constraintKey === 'tanpa_dialog' && DIALOGUE_QUOTE.test(body)) {
		return 'Ada tanda kutip dialog di teks ini, padahal ronde memakai constraint “Tanpa dialog”. Kamu tetap bisa mengirim, tapi kandidat berisiko digugat.';
	}
	if (constraintKey === 'tanpa_tiba_tiba' && TIBA_TIBA.test(body)) {
		return 'Kata “tiba-tiba” terdeteksi, padahal ronde memakai constraint “Tanpa kata ‘tiba-tiba’”. Kamu tetap bisa mengirim, tapi kandidat berisiko digugat.';
	}
	return null;
}
