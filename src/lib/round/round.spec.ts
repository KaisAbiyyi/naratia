import { describe, expect, it } from 'vitest';
import { candidateName, extensionNote, isDue, timeLeft, winReason, type ResultRow } from './round';

const now = new Date('2026-12-22T12:00:00Z');
const row = (votes: number, winner = false, disqualified = false): ResultRow => ({
	name: 'Kandidat',
	author: 'x',
	votes,
	winner,
	disqualified
});

describe('tampilan ronde', () => {
	it('jatuh tempo mengikuti waktu memilih pemegang estafet kalau ada', () => {
		const past = '2026-12-22T11:00:00Z';
		const future = '2026-12-22T13:00:00Z';
		expect(isDue({ closes_at: past, pick_until: null }, now)).toBe(true);
		expect(isDue({ closes_at: future, pick_until: null }, now)).toBe(false);
		expect(isDue({ closes_at: past, pick_until: future }, now)).toBe(false);
	});

	it('nama kandidat dan sisa waktu', () => {
		expect([0, 25, 26].map(candidateName)).toEqual(['Kandidat A', 'Kandidat Z', 'Kandidat 27']);
		expect(timeLeft('2026-12-22T12:35:00Z', now)).toBe('35 menit lagi');
		expect(timeLeft('2026-12-23T09:00:00Z', now)).toBe('21 jam lagi');
		expect(timeLeft('2026-12-25T12:00:00Z', now)).toBe('3 hari lagi');
		expect(timeLeft('2026-12-22T11:00:00Z', now)).toBe('sebentar lagi');
	});

	it('alasan perpanjangan', () => {
		expect(extensionNote({ extended_count: 0, vote_extended: false })).toBeNull();
		expect(extensionNote({ extended_count: 2, vote_extended: false })).toMatch(/2 kali/);
		expect(extensionNote({ extended_count: 1, vote_extended: true })).toMatch(/diundi/);
	});

	it('alasan menang mengikuti tabel aturan ronde', () => {
		expect(winReason([row(2, true), row(1)], false)).toMatch(/terbanyak/);
		expect(winReason([row(2, true), row(2)], false)).toMatch(/seri/);
		expect(winReason([row(0, true)], false)).toMatch(/Satu-satunya/);
		expect(winReason([row(0, true), row(0)], false)).toMatch(/pemegang estafet/);
		expect(winReason([row(0, true), row(0)], true)).toMatch(/diundi/);
		expect(winReason([row(1, true), row(3, false, true)], false)).toMatch(/terbanyak/);
	});
});
