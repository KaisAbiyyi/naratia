import { describe, expect, it } from 'vitest';
import { segmentsOf } from './segments';
import { splitSentences } from './sentences';

const body = 'Raka tiba. Lampu padam 🌊 lagi. Sunyi.';

describe('segmentsOf', () => {
	it('tanpa kartu dan thread: satu potongan per kalimat dan isi tetap utuh', () => {
		const out = segmentsOf(body, splitSentences(body), []);
		expect(out.map((s) => s.text).join('')).toBe(body);
		expect(out.filter((s) => s.sentence !== null)).toHaveLength(3);
		expect(out.some((s) => s.carded)).toBe(false);
		expect(out.some((s) => s.threaded)).toBe(false);
	});

	it('kartu sebagian dan kartu lintas kalimat tersorot tepat', () => {
		const start = body.indexOf('padam');
		const end = body.indexOf('Sunyi') + 3;
		const out = segmentsOf(body, splitSentences(body), [{ start, end }]);
		expect(out.map((s) => s.text).join('')).toBe(body);
		expect(
			out
				.filter((s) => s.carded)
				.map((s) => s.text)
				.join('')
		).toBe(body.slice(start, end));
	});

	it('frasa thread pink dan kutipan kuning yang bertumpuk terpotong rapi tanpa merusak teks', () => {
		const sents = splitSentences(body);
		const card = sents[1]; // "Lampu padam 🌊 lagi."
		const tStart = body.indexOf('padam 🌊');
		const tEnd = tStart + 'padam 🌊'.length;
		const out = segmentsOf(body, sents, [card], [{ start: tStart, end: tEnd }]);

		expect(out.map((s) => s.text).join('')).toBe(body);
		expect(
			out
				.filter((s) => s.threaded)
				.map((s) => s.text)
				.join('')
		).toBe('padam 🌊');
		expect(
			out
				.filter((s) => s.carded && s.threaded)
				.map((s) => s.text)
				.join('')
		).toBe('padam 🌊');
		expect(
			out
				.filter((s) => s.carded && !s.threaded)
				.map((s) => s.text)
				.join('')
		).toBe('Lampu  lagi.');
	});

	it('tumpang tindih parsial antara kartu dan thread', () => {
		const card = { start: body.indexOf('Lampu'), end: body.indexOf('🌊') };
		const thread = { start: body.indexOf('padam'), end: body.indexOf('lagi') + 4 };
		const out = segmentsOf(body, splitSentences(body), [card], [thread]);
		expect(out.map((s) => s.text).join('')).toBe(body);
		expect(
			out
				.filter((s) => s.carded && s.threaded)
				.map((s) => s.text)
				.join('')
		).toBe('padam ');
	});
});
