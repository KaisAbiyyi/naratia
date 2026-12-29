import type { Sentence } from './sentences';

export interface Range {
	start: number;
	end: number;
}

export interface Segment {
	text: string;
	/** Indeks kalimat, `null` untuk spasi di antara kalimat. */
	sentence: number | null;
	/** Sudah jadi kartu milik pembaca. */
	carded: boolean;
}

/**
 * Memotong paragraf di setiap batas kalimat dan batas kartu, supaya sorotan kartu bisa mulai dan
 * selesai di mana saja. Gabungan `text` selalu sama persis dengan isi paragraf.
 */
export function segmentsOf(
	body: string,
	sentences: readonly Sentence[],
	cards: readonly Range[]
): Segment[] {
	const cuts = new Set([0, body.length]);
	for (const { start, end } of [...sentences, ...cards]) cuts.add(start).add(end);
	const points = [...cuts].filter((n) => n >= 0 && n <= body.length).sort((a, b) => a - b);

	const segments: Segment[] = [];
	let s = 0;
	for (let i = 0; i + 1 < points.length; i++) {
		const [start, end] = [points[i], points[i + 1]];
		while (s < sentences.length && sentences[s].end <= start) s++;
		segments.push({
			text: body.slice(start, end),
			sentence: s < sentences.length && sentences[s].start <= start ? s : null,
			carded: cards.some((c) => c.start <= start && c.end >= end)
		});
	}
	return segments;
}
