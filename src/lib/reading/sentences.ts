/**
 * Memecah paragraf Bahasa Indonesia jadi kalimat untuk "ketuk kalimat untuk mengutip".
 * Offset dalam satuan UTF-16, [start, end), tanpa spasi di ujung: langsung bisa dipakai
 * sebagai p_start/p_end `save_card`.
 */
export type Sentence = { start: number; end: number; text: string };

/** Singkatan yang titiknya tidak mengakhiri kalimat (gelar, sapaan, alamat). */
const NON_FINAL = new Set(
	'bpk dr dra drs hj hlm ir jl kh mr mrs ny prof rp sdr sdri st tn yth'.split(' ')
);

const TERMINATOR = /[.!?…]+["'”’»)\]]*|\n+/gu;

export function splitSentences(text: string): Sentence[] {
	const sentences: Sentence[] = [];
	let from = 0;

	const push = (to: number) => {
		const piece = text.slice(from, to);
		const trimmed = piece.trim();
		if (trimmed) {
			const start = from + piece.length - piece.trimStart().length;
			sentences.push({ start, end: start + trimmed.length, text: trimmed });
		}
		from = to;
	};

	for (const match of text.matchAll(TERMINATOR)) {
		const mark = match[0];
		const end = match.index + mark.length;
		if (!mark.startsWith('\n')) {
			const rest = text.slice(end);
			// "3.5", "pukul 10.30", "a.n." : harus diikuti spasi atau akhir teks.
			if (rest && !/^\s/u.test(rest)) continue;
			// Huruf kecil sesudahnya berarti kalimat berlanjut: `"Mau ke mana?" tanyanya.`
			if (/^\s+\p{Ll}/u.test(rest)) continue;
			if (/^\.(?!\.)/u.test(mark)) {
				const word = /(\p{L}+)$/u.exec(text.slice(from, match.index))?.[1];
				// Inisial ("H. Umar") atau gelar ("dr. Sari").
				if (word && (/^\p{Lu}$/u.test(word) || NON_FINAL.has(word.toLowerCase()))) continue;
			}
		}
		push(end);
	}
	push(text.length);
	return sentences;
}

/** Kalimat di posisi offset; spasi di antara kalimat tidak termasuk kalimat mana pun. */
export function sentenceAt(sentences: readonly Sentence[], offset: number): Sentence | null {
	return sentences.find((s) => offset >= s.start && offset < s.end) ?? null;
}
