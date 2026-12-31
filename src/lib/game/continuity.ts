/**
 * Aturan & konfigurasi Continuity Cop (docs/design.md §4, WP-09).
 * Daftar jenis masalah, batas panjang, dan kuorum putusan harus sama dengan
 * migrasi `*_continuity_cop.sql` (dicek otomatis oleh `continuity.spec.ts`).
 */

import { ECONOMY } from './economy';

export const OBJECTION_REASONS = [
	{ key: 'nama_tokoh', label: 'Nama tokoh berbeda' },
	{ key: 'waktu_tidak_cocok', label: 'Waktu tidak cocok' },
	{ key: 'tokoh_dua_tempat', label: 'Tokoh di dua tempat' },
	{ key: 'langgar_constraint', label: 'Melanggar constraint' },
	{ key: 'klaim_thread_palsu', label: 'Klaim thread palsu' },
	{ key: 'kontinuitas_lain', label: 'Ketidakkonsistenan lain' }
] as const;

export type ObjectionReasonKey = (typeof OBJECTION_REASONS)[number]['key'];

export type ObjectionStatus = 'open' | 'valid' | 'invalid' | 'dispute' | 'dismissed';

export const OBJECTION_REASON_MIN = 10;
export const OBJECTION_REASON_MAX = 200;
export const OBJECTION_DEFENSE_MIN = 5;
export const OBJECTION_DEFENSE_MAX = 200;
export const OBJECTION_MAX_EVIDENCES = 3;
export const OBJECTION_MIN_RULINGS = 2;

export const OBJECTION_STAKE = ECONOMY.objectionStake;
export const OBJECTION_VALID_REWARD = ECONOMY.objectionValidReward;
export const OBJECTION_VALID_PAYOUT = ECONOMY.objectionValidPayout;

const REASON_MAP = new Map<string, string>(OBJECTION_REASONS.map((r) => [r.key, r.label]));

export function isObjectionReasonKey(value: string): value is ObjectionReasonKey {
	return REASON_MAP.has(value);
}

export function objectionReasonLabel(key: string): string {
	return REASON_MAP.get(key) ?? 'Masalah kontinuitas';
}

export function objectionStatusLabel(status: string): string {
	switch (status) {
		case 'open':
			return 'Diperiksa';
		case 'valid':
			return 'Sah';
		case 'invalid':
			return 'Tidak sah';
		case 'dispute':
			return 'Sengketa';
		case 'dismissed':
			return 'Dibatalkan';
		default:
			return status;
	}
}

/** Apakah hitungan putusan sudah mencapai kuorum dan mayoritas ketat (untuk putus dini/sengketa). */
export function immediateRulingOutcome(
	validCount: number,
	invalidCount: number
): 'valid' | 'invalid' | null {
	if (validCount >= OBJECTION_MIN_RULINGS && validCount > invalidCount) return 'valid';
	if (invalidCount >= OBJECTION_MIN_RULINGS && invalidCount > validCount) return 'invalid';
	return null;
}

/** Hasil putusan saat ronde ditutup (`close_round`): mayoritas menang; 0 suara atau seri jadi sengketa. */
export function closeRoundRulingOutcome(
	validCount: number,
	invalidCount: number
): 'valid' | 'invalid' | 'dispute' {
	if (validCount > invalidCount) return 'valid';
	if (invalidCount > validCount) return 'invalid';
	return 'dispute';
}

export function cleanSingleLine(raw: string): string {
	return raw.replace(/\s+/g, ' ').trim();
}
