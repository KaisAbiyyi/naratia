/**
 * Mengubah seleksi teks jadi offset kartu. Semua offset dalam satuan UTF-16 (sama dengan
 * DOM Range pada text node), relatif terhadap teks polos paragraf (`paragraphs.body`).
 */
import { QUOTE_MAX_UNITS } from './constants';

export type Quote = { start: number; end: number; text: string };

/**
 * Paragraf yang dirender sebagai beberapa potongan (mis. span stabilo): posisi di dalam
 * potongan ke-`index` menjadi offset di seluruh teks.
 */
export function offsetInSegments(
	segments: readonly string[],
	index: number,
	offset: number
): number {
	let total = offset;
	for (let i = 0; i < index; i++) total += segments[i].length;
	return total;
}

/** true kalau offset jatuh di tengah pasangan surrogate (emoji). */
function splitsPair(text: string, offset: number): boolean {
	const before = text.charCodeAt(offset - 1);
	const after = text.charCodeAt(offset);
	return before >= 0xd800 && before <= 0xdbff && after >= 0xdc00 && after <= 0xdfff;
}

/** true kalau offset jatuh di tengah kata. */
function splitsWord(text: string, offset: number): boolean {
	return (
		offset > 0 &&
		offset < text.length &&
		/^[\p{L}\p{N}]{2}$/u.test(text.slice(offset - 1, offset + 1))
	);
}

/**
 * Merapikan seleksi (arah bebas): dibatasi ke teks, diperlebar supaya kata dan emoji utuh, spasi di
 * ujung dibuang. null kalau kosong atau lebih panjang dari batas kutipan.
 */
export function selectionToQuote(text: string, anchor: number, focus: number): Quote | null {
	const clamp = (n: number) => Math.min(Math.max(Math.trunc(n), 0), text.length);
	let start = clamp(Math.min(anchor, focus));
	let end = clamp(Math.max(anchor, focus));
	if (start === end) return null;
	if (splitsPair(text, start)) start--;
	if (splitsPair(text, end)) end++;
	while (splitsWord(text, start)) start--;
	while (splitsWord(text, end)) end++;

	const piece = text.slice(start, end);
	const trimmed = piece.trim();
	if (!trimmed || trimmed.length > QUOTE_MAX_UNITS) return null;
	start += piece.length - piece.trimStart().length;
	return { start, end: start + trimmed.length, text: trimmed };
}
