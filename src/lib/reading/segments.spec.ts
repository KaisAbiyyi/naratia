import { describe, expect, it } from 'vitest';
import { segmentsOf } from './segments';
import { splitSentences } from './sentences';

const body = 'Raka tiba. Lampu padam 🌊 lagi. Sunyi.';

describe('segmentsOf', () => {
	it('tanpa kartu: satu potongan per kalimat dan isi tetap utuh', () => {
		const out = segmentsOf(body, splitSentences(body), []);
		expect(out.map((s) => s.text).join('')).toBe(body);
		expect(out.filter((s) => s.sentence !== null)).toHaveLength(3);
		expect(out.some((s) => s.carded)).toBe(false);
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
});
