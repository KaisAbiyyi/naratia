import { describe, expect, it } from 'vitest';
import {
	DROP_MESSAGE,
	PASTE_MESSAGE,
	blockedInputMessage,
	createProcessTracker,
	lengthHint,
	paragraphLength,
	parseProcess,
	processLabel
} from './paragraph';

describe('editor menolak tempel dan seret', () => {
	it.each(['insertFromPaste', 'insertFromPasteAsQuotation', 'insertFromYank'])(
		'%s ditolak dengan pesan tempel',
		(type) => expect(blockedInputMessage(type)).toBe(PASTE_MESSAGE)
	);

	it('seret-lepas ditolak dengan pesan sendiri', () => {
		expect(blockedInputMessage('insertFromDrop')).toBe(DROP_MESSAGE);
	});

	it('mengetik, menghapus, dan koreksi otomatis tetap boleh', () => {
		for (const type of [
			'insertText',
			'insertCompositionText',
			'insertReplacementText',
			'deleteContentBackward'
		]) {
			expect(blockedInputMessage(type)).toBeNull();
		}
	});
});

describe('panjang paragraf', () => {
	it('dihitung setelah spasi dirapatkan, per code point', () => {
		expect(paragraphLength('  a \n\n b  ')).toBe(3);
		expect(paragraphLength('🙂🙂')).toBe(2);
		expect(lengthHint(299)).toBe('kurang 1 karakter');
		expect(lengthHint(1001)).toBe('kelebihan 1 karakter');
		expect(lengthHint(300)).toBe('panjangnya pas');
	});
});

describe('catatan proses', () => {
	it('memotong jeda panjang dan menghitung rangkaian hapus sebagai satu revisi', () => {
		const tracker = createProcessTracker();
		tracker.record('insertText', 0);
		tracker.record('insertText', 1_000);
		tracker.record('deleteContentBackward', 2_000);
		tracker.record('deleteContentBackward', 3_000);
		tracker.record('insertText', 603_000);
		expect(tracker.record('deleteContentBackward', 604_000)).toEqual({
			durationMs: 64_000,
			revisions: 2
		});
	});

	it('isian form yang rusak ditolak', () => {
		expect(parseProcess('{"durationMs":10,"revisions":1}')).toEqual({
			durationMs: 10,
			revisions: 1
		});
		for (const bad of ['', 'null', '{', '{"durationMs":"1","revisions":1}', 'x'.repeat(300)]) {
			expect(parseProcess(bad)).toBeNull();
		}
	});

	it('badge dibaca dari JSON yang tidak dipercaya', () => {
		expect(processLabel({ durationMs: 420_000, revisions: 3 })).toBe(
			'diketik langsung · 7 menit · 3 revisi'
		);
		expect(processLabel({ durationMs: 5_000, revisions: 0 })).toContain('kurang dari 1 menit');
		expect(processLabel(null)).toBeNull();
		expect(processLabel({ durationMs: '<b>', revisions: 1 })).toBeNull();
	});
});
