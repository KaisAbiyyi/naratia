import { describe, expect, it } from 'vitest';
import { DwellTracker } from './dwell';
import { codePointLength, minReadMs } from './timing';

const short = 'Halo.';
const long = 'a'.repeat(600);

describe('minReadMs', () => {
	it('15 ms per karakter, minimal 4 detik', () => {
		expect(minReadMs(short)).toBe(4000);
		expect(minReadMs(long)).toBe(9000);
	});

	it('emoji dihitung satu karakter, seperti char_length', () => {
		expect(codePointLength('a😀b')).toBe(3);
		expect(minReadMs('😀'.repeat(400))).toBe(6000);
	});
});

describe('DwellTracker', () => {
	const tracker = () => {
		const t = new DwellTracker();
		t.add('a', short);
		t.add('b', long);
		return t;
	};

	it('lewat sekilas tidak dihitung; kunjungan diakumulasi', () => {
		const t = tracker();
		t.show('a', 0);
		t.hide('a', 500);
		expect(t.takeBatch(10_000)).toEqual([]);
		t.show('a', 10_000);
		expect(t.takeBatch(13_500)).toEqual([{ paragraph_id: 'a', dwell_ms: 4000 }]);
		expect(t.takeBatch(20_000)).toEqual([]);
	});

	it('waktu saat tab disembunyikan tidak dihitung', () => {
		const t = tracker();
		t.show('a', 0);
		t.pause(1000);
		t.show('b', 2000);
		t.resume(60_000);
		expect(t.takeBatch(62_000)).toEqual([]);
		expect(t.takeBatch(63_000)).toEqual([{ paragraph_id: 'a', dwell_ms: 4000 }]);
		expect(t.nextDueIn(63_000)).toBe(6000);
	});

	it('yang ditolak server dikirim ulang, yang diterima dibuang', () => {
		const t = tracker();
		t.show('a', 0);
		t.show('b', 0);
		const batch = t.takeBatch(10_000);
		expect(batch).toHaveLength(2);
		t.settle(batch, ['a']);
		expect(t.takeBatch(11_000)).toEqual([{ paragraph_id: 'b', dwell_ms: 11_000 }]);
	});

	it('batch dibatasi', () => {
		const t = new DwellTracker();
		for (let i = 0; i < 60; i++) {
			t.add(`p${i}`, short);
			t.show(`p${i}`, 0);
		}
		expect(t.takeBatch(5000)).toHaveLength(50);
		expect(t.takeBatch(5000)).toHaveLength(10);
		expect(t.nextDueIn(5000)).toBeNull();
	});
});
