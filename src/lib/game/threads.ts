/**
 * Aturan dan angka Threads (docs/design.md §3, WP-07).
 * Angka dan daftar stopword harus sama dengan migrasi `*_threads.sql` (dicek oleh threads.spec.ts).
 */

import { THREAD_BONUS } from './economy';

export { THREAD_BONUS };

export const THREAD_SUPPORT_THRESHOLD = 3;
export const THREAD_EXPIRE_PARAGRAPHS = 20;
export const THREAD_MAX_CLAIMS = 2;
export const THREAD_MAX_MARKS = 2;
export const THREAD_STALE_THRESHOLD = 5;
export const THREAD_LABEL_MIN = 2;
export const THREAD_LABEL_MAX = 80;

/** Daftar stopword Bahasa Indonesia yang sama persis dengan `private.thread_keywords`. */
export const THREAD_STOPWORDS: readonly string[] = [
	'yang',
	'dan',
	'atau',
	'dari',
	'dengan',
	'untuk',
	'pada',
	'dalam',
	'tidak',
	'bukan',
	'sudah',
	'akan',
	'bisa',
	'ada',
	'ini',
	'itu',
	'nya',
	'oleh',
	'sebuah',
	'seorang',
	'para',
	'adalah',
	'ialah',
	'juga',
	'lagi',
	'masih',
	'telah',
	'harus',
	'dapat',
	'sangat',
	'lebih',
	'paling',
	'seperti',
	'ketika',
	'saat',
	'tentang',
	'antara',
	'setiap',
	'tiap',
	'siapa',
	'apa',
	'mengapa',
	'kenapa',
	'bagaimana',
	'mana',
	'kapan',
	'berapa',
	'dia',
	'mereka',
	'kami',
	'kita',
	'kamu',
	'aku',
	'saya',
	'bahwa',
	'karena',
	'sebab',
	'maka',
	'lalu',
	'kemudian',
	'tapi',
	'tetapi',
	'namun',
	'melainkan',
	'bila',
	'kalau',
	'jika',
	'agar',
	'supaya',
	'hingga',
	'sampai',
	'baru',
	'lama',
	'saja',
	'pun',
	'kah',
	'lah'
];

const STOPWORD_SET = new Set(THREAD_STOPWORDS);

/**
 * Ekstrak kata penting dari nama thread. Identik dengan `private.thread_keywords`.
 * Minimal 3 huruf dan bukan stopword; fallback ke semua token >= 2 huruf bila kosong.
 */
export function threadKeywords(name: string): string[] {
	const raw = name.trim().toLowerCase();
	if (!raw) return [];
	const parts = raw.split(/[^a-z0-9]+/).filter(Boolean);
	const unique = (list: string[]) => [...new Set(list)];

	const important = unique(parts.filter((tok) => tok.length >= 3 && !STOPWORD_SET.has(tok)));
	if (important.length > 0) return important;

	return unique(parts.filter((tok) => tok.length >= 2));
}

/**
 * Apakah teks paragraf menyebut minimal satu kata penting dari nama thread.
 * Identik dengan `private.body_mentions_thread` (kecocokan awal kata, case-insensitive).
 */
export function bodyMentionsThread(body: string, threadName: string): boolean {
	if (!body) return false;
	const keywords = threadKeywords(threadName);
	if (keywords.length === 0) return false;
	const lower = body.toLowerCase();
	return keywords.some((kw) => new RegExp(`(?<![a-z0-9])${kw}`).test(lower));
}

/** Tingkat basi dihitung dari keadaan sebelum paragraf baru masuk (total paragraf - terakhir disentuh). */
export function threadStaleCount(totalParagraphs: number, lastParagraphIdx: number): number {
	return Math.max(0, totalParagraphs - lastParagraphIdx);
}

/** Hadiah dasar mengambil thread (satu tingkat tertinggi: lintas bab > basi >= 5 > biasa). */
export function threadPickupBonus(
	staleCount: number,
	crossChapter: boolean
): { tier: 'normal' | 'stale' | 'cross_chapter'; amount: number } {
	if (crossChapter) return { tier: 'cross_chapter', amount: THREAD_BONUS.touchCrossChapter };
	if (staleCount >= THREAD_STALE_THRESHOLD) {
		return { tier: 'stale', amount: THREAD_BONUS.touchStale };
	}
	return { tier: 'normal', amount: THREAD_BONUS.touchNormal };
}

/** Apakah sebuah kartu kutipan menutupi atau tumpang tindih dengan kutipan asal thread. */
export function cardMatchesOrigin(
	card: { paragraphId: string; start: number; end: number },
	thread: { openedParagraphId: string; originStart: number; originEnd: number }
): boolean {
	return (
		card.paragraphId === thread.openedParagraphId &&
		card.start < thread.originEnd &&
		card.end > thread.originStart
	);
}

export type ThreadBonusKind =
	| 'touch_normal'
	| 'touch_stale'
	| 'touch_cross_chapter'
	| 'close'
	| 'close_plot_hole'
	| 'proposer_reward';

export function threadBonusTitle(kind: string, threadName: string): string {
	switch (kind) {
		case 'touch_cross_chapter':
			return `Thread lintas bab disentuh: ${threadName}`;
		case 'touch_stale':
			return `Thread basi disentuh: ${threadName}`;
		case 'touch_normal':
			return `Thread disentuh: ${threadName}`;
		case 'close':
			return `Menutup thread: ${threadName}`;
		case 'close_plot_hole':
			return `Luka kontinuitas ditambal: ${threadName}`;
		case 'proposer_reward':
			return `Usulan thread diambil: ${threadName}`;
		default:
			return `Bonus thread: ${threadName}`;
	}
}

export interface ThreadClaimInput {
	kind: 'claim';
	thread_id: string;
	action: 'touch' | 'close';
}

export interface ThreadMarkInput {
	kind: 'open';
	phrase: string;
	name?: string;
}

export type ThreadSubmissionItem = ThreadClaimInput | ThreadMarkInput;

/**
 * Peringatan editor (tidak memblokir kirim) bila penulis mengklaim thread
 * tetapi paragraf belum menyebut kata penting dari nama thread.
 */
export function checkThreadClaimWarnings(
	claims: readonly { name: string; action: 'touch' | 'close' }[],
	body: string
): string[] {
	if (body.trim().length === 0) return [];
	const warnings: string[] = [];
	for (const claim of claims) {
		if (!bodyMentionsThread(body, claim.name)) {
			const kws = threadKeywords(claim.name).slice(0, 3).join(', ');
			const verb = claim.action === 'close' ? 'menutup' : 'mengambil';
			warnings.push(
				`Kamu memilih ${verb} thread “${claim.name}”, tapi paragrafmu belum menyebut kata pentingnya (${kws}). Klaim dan bonusnya tidak akan cair kalau belum disebut.`
			);
		}
	}
	return warnings;
}

/** Cek apakah frasa tanda thread baru muncul di teks paragraf (setelah normalisasi spasi). */
export function phraseInBody(body: string, phrase: string): boolean {
	const cleanBody = body.replace(/\s+/g, ' ').trim().toLowerCase();
	const cleanPhrase = phrase.replace(/\s+/g, ' ').trim().toLowerCase();
	return cleanPhrase.length >= THREAD_LABEL_MIN && cleanBody.includes(cleanPhrase);
}
