import { describe, expect, it } from 'vitest';
import { storyErrorMessage } from './errors';
import { chapterParam, timeAgo } from './format';

describe('tampilan cerita', () => {
	it('waktu relatif', () => {
		const now = new Date('2026-12-22T12:00:00Z');
		expect(timeAgo('2026-12-22T11:59:30Z', now)).toBe('baru saja');
		expect(timeAgo('2026-12-22T11:00:00Z', now)).toBe('1 jam lalu');
		expect(timeAgo('2026-12-18T12:00:00Z', now)).toBe('4 hari lalu');
		expect(timeAgo('2026-10-01T12:00:00Z', now)).toBe('1 Oktober 2026');
	});

	it('nomor bab tak sah jatuh ke bab terbaru', () => {
		expect(chapterParam('1', 3)).toBe(1);
		for (const bad of [null, '0', '4', '1.5', 'abc']) expect(chapterParam(bad, 3)).toBe(3);
	});

	it('galat database diterjemahkan tanpa membocorkan pesan asli', () => {
		expect(storyErrorMessage('rate_limited')).toMatch(/Tunggu/);
		expect(storyErrorMessage('relation "x" does not exist')).toMatch(/Coba lagi/);
	});
});
