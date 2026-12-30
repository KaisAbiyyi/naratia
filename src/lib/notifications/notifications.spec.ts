import { describe, expect, it } from 'vitest';
import { notificationSubtext, notificationText } from './notifications';

describe('teks notifikasi', () => {
	it('membentuk pesan menang ronde dan hampir ditutup', () => {
		expect(
			notificationText({ kind: 'round_won', title: 'Mercusuar Pulau Garam', roundNumber: 7 })
		).toBe('Kamu menang Ronde 7 di Mercusuar Pulau Garam');
		expect(
			notificationText({
				kind: 'round_closing_soon',
				title: 'Kota yang Lupa Hujan',
				roundNumber: 2
			})
		).toBe('Ronde 2 di Kota yang Lupa Hujan hampir ditutup');
		expect(notificationSubtext('round_won')).toContain('estafet');
		expect(notificationSubtext('round_closing_soon')).toContain('waktu ronde habis');
	});
});
