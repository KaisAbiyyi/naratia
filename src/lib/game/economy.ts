/**
 * Satu-satunya file konfigurasi angka ekonomi Naratia v0.3 (docs/design.md §7, WP-08).
 * Salinan di SQL (`private.economy_config` & `private.thread_config`) dijaga identik
 * oleh `src/lib/game/economy.spec.ts`.
 */

export const ECONOMY = {
	initialBalance: 50,
	readParagraph: 2,
	voteCast: 3,
	dailyReadVoteCap: 25,
	dailyTimezone: 'Asia/Jakarta',
	candidateSubmitCost: 10,
	candidateCleanLossRefund: 5,
	roundWinBase: 30,
	roundMultiplier: {
		kilat: 1.5,
		normal: 1,
		panjang: 0.8
	},
	sprintBonus: 5,
	sprintMaxMs: 600_000,
	threadProposeCost: 3,
	threadProposerReward: 10,
	threadTouchNormal: 5,
	threadTouchStale: 15,
	threadTouchCrossChapter: 30,
	threadCloseBonus: 10,
	plotHoleCloseBonus: 40,
	objectionStake: 10,
	objectionValidReward: 15,
	objectionValidPayout: 25,
	storyCreateCollabCost: 40,
	soloCost: 0,
	soloReward: 0
} as const;

export const THREAD_BONUS = {
	touchNormal: ECONOMY.threadTouchNormal,
	touchStale: ECONOMY.threadTouchStale,
	touchCrossChapter: ECONOMY.threadTouchCrossChapter,
	close: ECONOMY.threadCloseBonus,
	closePlotHole: ECONOMY.plotHoleCloseBonus,
	proposer: ECONOMY.threadProposerReward
} as const;

export type RoundPresetKey = keyof typeof ECONOMY.roundMultiplier;

/** Hadiah pemenang ronde sesuai preset durasi (Kilat 45, Normal 30, Panjang 24). */
export function roundWinPayout(preset: string): {
	amount: number;
	multiplier: number;
	label: string;
} {
	if (preset === 'kilat') {
		return {
			amount: Math.round(ECONOMY.roundWinBase * ECONOMY.roundMultiplier.kilat),
			multiplier: ECONOMY.roundMultiplier.kilat,
			label: 'Kilat ×1,5'
		};
	}
	if (preset === 'panjang') {
		return {
			amount: Math.round(ECONOMY.roundWinBase * ECONOMY.roundMultiplier.panjang),
			multiplier: ECONOMY.roundMultiplier.panjang,
			label: 'Panjang ×0,8'
		};
	}
	return {
		amount: Math.round(ECONOMY.roundWinBase * ECONOMY.roundMultiplier.normal),
		multiplier: ECONOMY.roundMultiplier.normal,
		label: 'Normal ×1'
	};
}

/** Format perubahan tinta dengan tanda + atau minus tipografi (−). */
export function formatDelta(delta: number): string {
	return delta > 0 ? `+${delta}` : `−${Math.abs(delta)}`;
}

/** Tanggal hari ini menurut WIB (Asia/Jakarta), format YYYY-MM-DD. */
export function wibDayString(now: Date = new Date()): string {
	const parts = new Intl.DateTimeFormat('en-CA', {
		timeZone: ECONOMY.dailyTimezone,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit'
	}).formatToParts(now);
	const y = parts.find((p) => p.type === 'year')?.value ?? '1970';
	const m = parts.find((p) => p.type === 'month')?.value ?? '01';
	const d = parts.find((p) => p.type === 'day')?.value ?? '01';
	return `${y}-${m}-${d}`;
}
