import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	THREAD_BONUS,
	THREAD_EXPIRE_PARAGRAPHS,
	THREAD_MAX_CLAIMS,
	THREAD_MAX_MARKS,
	THREAD_STALE_THRESHOLD,
	THREAD_STOPWORDS,
	THREAD_SUPPORT_THRESHOLD,
	bodyMentionsThread,
	cardMatchesOrigin,
	checkThreadClaimWarnings,
	phraseInBody,
	threadKeywords,
	threadPickupBonus,
	threadStaleCount
} from './threads';

const dir = join(process.cwd(), 'supabase', 'migrations');
const file = readdirSync(dir).find((f) => f.endsWith('_threads.sql'))!;
const sql = readFileSync(join(dir, file), 'utf8');

const colDefault = (name: string) =>
	Number(new RegExp(`${name}\\s+integer\\s+not\\s+null\\s+default\\s+(\\d+)`).exec(sql)?.[1]);

describe('angka thread TS sama dengan migrasi SQL', () => {
	it('semua batas dan bonus cocok dengan private.thread_config', () => {
		expect(colDefault('support_threshold')).toBe(THREAD_SUPPORT_THRESHOLD);
		expect(colDefault('proposal_expire_paragraphs')).toBe(THREAD_EXPIRE_PARAGRAPHS);
		expect(colDefault('max_claims_per_paragraph')).toBe(THREAD_MAX_CLAIMS);
		expect(colDefault('max_marks_per_paragraph')).toBe(THREAD_MAX_MARKS);
		expect(colDefault('stale_threshold')).toBe(THREAD_STALE_THRESHOLD);
		expect(colDefault('bonus_touch_normal')).toBe(THREAD_BONUS.touchNormal);
		expect(colDefault('bonus_touch_stale')).toBe(THREAD_BONUS.touchStale);
		expect(colDefault('bonus_touch_cross_chapter')).toBe(THREAD_BONUS.touchCrossChapter);
		expect(colDefault('bonus_close')).toBe(THREAD_BONUS.close);
		expect(colDefault('bonus_proposer')).toBe(THREAD_BONUS.proposer);
	});

	it('daftar stopword TS sama persis dengan private.thread_keywords', () => {
		const match = /c_stopwords constant text\[\] := array\[([\s\S]*?)\];/.exec(sql);
		expect(match).not.toBeNull();
		const sqlWords = [...match![1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
		expect(sqlWords).toEqual([...THREAD_STOPWORDS]);
	});
});

describe('logika thread murni', () => {
	it('mengekstrak kata penting dan menyaring stopword', () => {
		expect(threadKeywords('Kunci kuningan')).toEqual(['kunci', 'kuningan']);
		expect(threadKeywords('Lampu menyala tiap Kamis')).toEqual(['lampu', 'menyala', 'kamis']);
		expect(threadKeywords('Syal merah berinisial S')).toEqual(['syal', 'merah', 'berinisial']);
		expect(threadKeywords('Siapa yang mengganti kunci pintu ruang lampu?')).toEqual([
			'mengganti',
			'kunci',
			'pintu',
			'ruang',
			'lampu'
		]);
		expect(threadKeywords('Di dalam itu')).toEqual(['di', 'dalam', 'itu']);
	});

	it('mencocokkan kata penting pada awal kata termasuk akhiran Indonesia', () => {
		expect(bodyMentionsThread('Raka meraih kuncinya di meja.', 'Kunci kuningan')).toBe(true);
		expect(bodyMentionsThread('Ia menatap ombak di tebing.', 'Kunci kuningan')).toBe(false);
		expect(bodyMentionsThread('Tetapi lampu itu padam.', 'Api unggun')).toBe(false);
		expect(bodyMentionsThread('Nyala api kecil terlihat.', 'Api unggun')).toBe(true);
	});

	it('menghitung tingkat basi dan bonus tertinggi', () => {
		expect(threadStaleCount(6, 1)).toBe(5);
		expect(threadStaleCount(6, 6)).toBe(0);
		expect(threadPickupBonus(4, false)).toEqual({ tier: 'normal', amount: 5 });
		expect(threadPickupBonus(5, false)).toEqual({ tier: 'stale', amount: 15 });
		expect(threadPickupBonus(0, true)).toEqual({ tier: 'cross_chapter', amount: 30 });
		expect(threadPickupBonus(10, true)).toEqual({ tier: 'cross_chapter', amount: 30 });
	});

	it('memeriksa kartu kutipan yang tumpang tindih dengan kutipan asal thread', () => {
		const thread = { openedParagraphId: 'p1', originStart: 100, originEnd: 114 };
		expect(cardMatchesOrigin({ paragraphId: 'p1', start: 50, end: 150 }, thread)).toBe(true);
		expect(cardMatchesOrigin({ paragraphId: 'p1', start: 110, end: 130 }, thread)).toBe(true);
		expect(cardMatchesOrigin({ paragraphId: 'p1', start: 114, end: 130 }, thread)).toBe(false);
		expect(cardMatchesOrigin({ paragraphId: 'p2', start: 50, end: 150 }, thread)).toBe(false);
	});

	it('peringatan editor muncul saat klaim belum disebut di draf', () => {
		expect(
			checkThreadClaimWarnings(
				[{ name: 'Kunci kuningan', action: 'touch' }],
				'Raka berjalan menuju tebing utara.'
			)
		).toHaveLength(1);
		expect(
			checkThreadClaimWarnings(
				[{ name: 'Kunci kuningan', action: 'touch' }],
				'Raka menggenggam kunci kuningan itu erat-erat.'
			)
		).toHaveLength(0);
	});

	it('mengecek frasa thread baru dengan normalisasi spasi', () => {
		expect(phraseInBody('Sebuah   kunci\nkuningan dingin.', 'kunci kuningan')).toBe(true);
		expect(phraseInBody('Sebuah syal merah.', 'kunci kuningan')).toBe(false);
	});
});
