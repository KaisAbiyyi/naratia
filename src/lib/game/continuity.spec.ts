import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	OBJECTION_DEFENSE_MAX,
	OBJECTION_DEFENSE_MIN,
	OBJECTION_MAX_EVIDENCES,
	OBJECTION_MIN_RULINGS,
	OBJECTION_REASONS,
	OBJECTION_REASON_MAX,
	OBJECTION_REASON_MIN,
	OBJECTION_STAKE,
	OBJECTION_VALID_PAYOUT,
	OBJECTION_VALID_REWARD,
	cleanSingleLine,
	closeRoundRulingOutcome,
	immediateRulingOutcome,
	isObjectionReasonKey,
	objectionReasonLabel,
	objectionStatusLabel
} from './continuity';
import { ECONOMY } from './economy';

const dir = join(process.cwd(), 'supabase', 'migrations');
const copFile = readdirSync(dir).find((f) => f.endsWith('_continuity_cop.sql'))!;
const copSql = readFileSync(join(dir, copFile), 'utf8');

const sqlDefault = (column: string) => {
	const m = new RegExp(`${column}\\s+integer\\s+not\\s+null\\s+default\\s+(\\d+)`).exec(copSql);
	return m ? Number(m[1]) : Number.NaN;
};

describe('konfigurasi Continuity Cop TS sama persis dengan migrasi SQL', () => {
	it('angka ekonomi dan kuorum cocok dengan alter private.economy_config', () => {
		expect(sqlDefault('objection_stake')).toBe(ECONOMY.objectionStake);
		expect(sqlDefault('objection_valid_reward')).toBe(ECONOMY.objectionValidReward);
		expect(sqlDefault('plot_hole_close_bonus')).toBe(ECONOMY.plotHoleCloseBonus);
		expect(sqlDefault('objection_min_rulings')).toBe(OBJECTION_MIN_RULINGS);
		expect(OBJECTION_STAKE + OBJECTION_VALID_REWARD).toBe(OBJECTION_VALID_PAYOUT);
	});

	it('daftar jenis masalah dan batas panjang cocok dengan constraint SQL', () => {
		for (const r of OBJECTION_REASONS) {
			expect(copSql).toContain(`'${r.key}'`);
		}
		expect(copSql).toContain(`between ${OBJECTION_REASON_MIN} and ${OBJECTION_REASON_MAX}`);
		expect(copSql).toContain(`between ${OBJECTION_DEFENSE_MIN} and ${OBJECTION_DEFENSE_MAX}`);
		expect(copSql).toContain(`c_max_evidences constant integer := ${OBJECTION_MAX_EVIDENCES};`);
	});
});

describe('logika Continuity Cop murni', () => {
	it('memetakan jenis masalah dan status ke label Bahasa Indonesia', () => {
		expect(isObjectionReasonKey('nama_tokoh')).toBe(true);
		expect(isObjectionReasonKey('asal_asalan')).toBe(false);
		expect(objectionReasonLabel('nama_tokoh')).toBe('Nama tokoh berbeda');
		expect(objectionReasonLabel('klaim_thread_palsu')).toBe('Klaim thread palsu');
		expect(objectionReasonLabel('tidak_dikenal')).toBe('Masalah kontinuitas');

		expect(objectionStatusLabel('open')).toBe('Diperiksa');
		expect(objectionStatusLabel('valid')).toBe('Sah');
		expect(objectionStatusLabel('invalid')).toBe('Tidak sah');
		expect(objectionStatusLabel('dispute')).toBe('Sengketa');
		expect(objectionStatusLabel('dismissed')).toBe('Dibatalkan');
	});

	it('kuorum putus langsung butuh >= 2 putusan dengan mayoritas ketat (tahan 1 akun)', () => {
		expect(immediateRulingOutcome(0, 0)).toBeNull();
		expect(immediateRulingOutcome(1, 0)).toBeNull();
		expect(immediateRulingOutcome(0, 1)).toBeNull();
		expect(immediateRulingOutcome(1, 1)).toBeNull();
		expect(immediateRulingOutcome(2, 2)).toBeNull();
		expect(immediateRulingOutcome(2, 0)).toBe('valid');
		expect(immediateRulingOutcome(2, 1)).toBe('valid');
		expect(immediateRulingOutcome(0, 2)).toBe('invalid');
		expect(immediateRulingOutcome(1, 2)).toBe('invalid');
	});

	it('saat ronde ditutup, mayoritas ketat menang dan kosong/seri jadi sengketa', () => {
		expect(closeRoundRulingOutcome(0, 0)).toBe('dispute');
		expect(closeRoundRulingOutcome(1, 1)).toBe('dispute');
		expect(closeRoundRulingOutcome(2, 2)).toBe('dispute');
		expect(closeRoundRulingOutcome(1, 0)).toBe('valid');
		expect(closeRoundRulingOutcome(3, 1)).toBe('valid');
		expect(closeRoundRulingOutcome(0, 1)).toBe('invalid');
		expect(closeRoundRulingOutcome(1, 2)).toBe('invalid');
	});

	it('menormalkan spasi alasan satu kalimat', () => {
		expect(cleanSingleLine('  Sekar\n  bukan\tSeruni.  ')).toBe('Sekar bukan Seruni.');
	});
});
