import { describe, expect, it } from 'vitest';
import { sentenceAt, splitSentences } from './sentences';

const texts = (input: string) => splitSentences(input).map((s) => s.text);

describe('splitSentences', () => {
	it('memecah di titik, tanya, seru, dan baris baru', () => {
		expect(texts('Raka tiba. Siapa dia? Lari!  Ia diam…\nBaris baru tanpa titik')).toEqual([
			'Raka tiba.',
			'Siapa dia?',
			'Lari!',
			'Ia diam…',
			'Baris baru tanpa titik'
		]);
	});

	it('tidak memecah di gelar, inisial, dan angka', () => {
		expect(texts('Dr. Sari dan H. Umar datang pukul 10.30 membawa Rp. 5.000. Selesai.')).toEqual([
			'Dr. Sari dan H. Umar datang pukul 10.30 membawa Rp. 5.000.',
			'Selesai.'
		]);
	});

	it('dialog tetap satu kalimat kalau lanjutannya huruf kecil', () => {
		expect(texts('“Mau ke mana?” tanyanya. “Pulang.” Ia pergi, dll. lalu diam.')).toEqual([
			'“Mau ke mana?” tanyanya.',
			'“Pulang.”',
			'Ia pergi, dll. lalu diam.'
		]);
	});

	it('offset cocok dengan slice, juga dengan emoji', () => {
		const body = '  Hujan turun 🌧️😀. Ia tertawa.  ';
		const result = splitSentences(body);
		expect(result.map((s) => body.slice(s.start, s.end))).toEqual([
			'Hujan turun 🌧️😀.',
			'Ia tertawa.'
		]);
		expect(sentenceAt(result, result[1].start)?.text).toBe('Ia tertawa.');
		expect(sentenceAt(result, 0)).toBeNull();
		expect(splitSentences('   ')).toEqual([]);
	});
});
