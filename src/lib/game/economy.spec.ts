import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ECONOMY, formatDelta, roundWinPayout, wibDayString } from './economy';

const dir = join(process.cwd(), 'supabase', 'migrations');
const inkFile = readdirSync(dir).find((f) => f.endsWith('_ink_ledger.sql'))!;
const threadFile = readdirSync(dir).find((f) => f.endsWith('_threads.sql'))!;
const copFile = readdirSync(dir).find((f) => f.endsWith('_continuity_cop.sql'))!;
const inkSql = readFileSync(join(dir, inkFile), 'utf8');
const threadSql = readFileSync(join(dir, threadFile), 'utf8');
const copSql = readFileSync(join(dir, copFile), 'utf8');

const sqlDefault = (source: string, column: string) => {
	const m = new RegExp(
		`${column}\\s+(?:integer|numeric\\([^)]+\\))\\s+not\\s+null\\s+default\\s+([0-9.]+)`
	).exec(source);
	return m ? Number(m[1]) : Number.NaN;
};

describe('angka ekonomi TS sama persis dengan migrasi SQL', () => {
	it('semua kolom private.economy_config cocok dengan ECONOMY', () => {
		expect(sqlDefault(inkSql, 'initial_balance')).toBe(ECONOMY.initialBalance);
		expect(sqlDefault(inkSql, 'read_paragraph')).toBe(ECONOMY.readParagraph);
		expect(sqlDefault(inkSql, 'vote_cast')).toBe(ECONOMY.voteCast);
		expect(sqlDefault(inkSql, 'daily_read_vote_cap')).toBe(ECONOMY.dailyReadVoteCap);
		expect(sqlDefault(inkSql, 'candidate_submit_cost')).toBe(ECONOMY.candidateSubmitCost);
		expect(sqlDefault(inkSql, 'candidate_clean_loss_refund')).toBe(
			ECONOMY.candidateCleanLossRefund
		);
		expect(sqlDefault(inkSql, 'round_win_base')).toBe(ECONOMY.roundWinBase);
		expect(sqlDefault(inkSql, 'mult_kilat')).toBe(ECONOMY.roundMultiplier.kilat);
		expect(sqlDefault(inkSql, 'mult_normal')).toBe(ECONOMY.roundMultiplier.normal);
		expect(sqlDefault(inkSql, 'mult_panjang')).toBe(ECONOMY.roundMultiplier.panjang);
		expect(sqlDefault(inkSql, 'sprint_bonus')).toBe(ECONOMY.sprintBonus);
		expect(sqlDefault(inkSql, 'sprint_max_ms')).toBe(ECONOMY.sprintMaxMs);
		expect(sqlDefault(inkSql, 'thread_propose_cost')).toBe(ECONOMY.threadProposeCost);
		expect(sqlDefault(inkSql, 'story_create_collab_cost')).toBe(ECONOMY.storyCreateCollabCost);
		expect(inkSql).toContain(`at time zone '${ECONOMY.dailyTimezone}'`);
	});

	it('semua bonus thread di private.thread_config cocok dengan ECONOMY', () => {
		expect(sqlDefault(threadSql, 'bonus_touch_normal')).toBe(ECONOMY.threadTouchNormal);
		expect(sqlDefault(threadSql, 'bonus_touch_stale')).toBe(ECONOMY.threadTouchStale);
		expect(sqlDefault(threadSql, 'bonus_touch_cross_chapter')).toBe(
			ECONOMY.threadTouchCrossChapter
		);
		expect(sqlDefault(threadSql, 'bonus_close')).toBe(ECONOMY.threadCloseBonus);
		expect(sqlDefault(threadSql, 'bonus_proposer')).toBe(ECONOMY.threadProposerReward);
		expect(sqlDefault(copSql, 'objection_stake')).toBe(ECONOMY.objectionStake);
		expect(sqlDefault(copSql, 'objection_valid_reward')).toBe(ECONOMY.objectionValidReward);
		expect(sqlDefault(copSql, 'plot_hole_close_bonus')).toBe(ECONOMY.plotHoleCloseBonus);
	});
});

describe('helper ekonomi murni', () => {
	it('menghitung hadiah pemenang ronde sesuai preset', () => {
		expect(roundWinPayout('kilat')).toEqual({ amount: 45, multiplier: 1.5, label: 'Kilat ×1,5' });
		expect(roundWinPayout('normal')).toEqual({ amount: 30, multiplier: 1, label: 'Normal ×1' });
		expect(roundWinPayout('panjang')).toEqual({
			amount: 24,
			multiplier: 0.8,
			label: 'Panjang ×0,8'
		});
	});

	it('memformat delta dan tanggal WIB dengan tepat di batas tengah malam', () => {
		expect(formatDelta(15)).toBe('+15');
		expect(formatDelta(-10)).toBe('−10');
		// 16:59:59 UTC = 23:59:59 WIB (masih hari yang sama); 17:00:00 UTC = 00:00:00 WIB (hari berikutnya).
		expect(wibDayString(new Date('2026-12-30T16:59:59Z'))).toBe('2026-12-30');
		expect(wibDayString(new Date('2026-12-30T17:00:00Z'))).toBe('2026-12-31');
	});
});
