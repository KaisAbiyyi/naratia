import { describe, expect, it } from 'vitest';
import { offsetInSegments, selectionToQuote } from './selection';

const body = 'Kunci 😀 kuningan itu dingin.';

describe('selectionToQuote', () => {
	it('arah terbalik, spasi ujung, dan di luar batas dirapikan', () => {
		expect(selectionToQuote(body, 18, 5)).toEqual({ start: 6, end: 17, text: '😀 kuningan' });
		expect(selectionToQuote(body, -5, 999)).toEqual({ start: 0, end: body.length, text: body });
	});

	it('tidak membelah emoji', () => {
		expect(selectionToQuote(body, 7, 9)?.text).toBe('😀');
		expect(selectionToQuote(body, 0, 7)?.text).toBe('Kunci 😀');
	});

	it('kosong atau terlalu panjang ditolak', () => {
		expect(selectionToQuote(body, 3, 3)).toBeNull();
		expect(selectionToQuote(body, 5, 6)).toBeNull();
		expect(selectionToQuote('a'.repeat(1001), 0, 1001)).toBeNull();
	});

	it('posisi di dalam potongan jadi offset seluruh teks', () => {
		expect(offsetInSegments(['Kunci ', '😀', ' kuningan'], 2, 1)).toBe(9);
	});

	it('memperlebar seleksi sampai kata utuh', () => {
		const text = 'Raka tiba di pulau.';
		expect(selectionToQuote(text, 7, 15)).toEqual({ start: 5, end: 18, text: 'tiba di pulau' });
		expect(selectionToQuote(text, 5, 9)?.text).toBe('tiba');
	});
});
