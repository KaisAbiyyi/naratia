import { READ_MIN_MS, READ_MS_PER_CHAR } from './constants';

/** Panjang dalam code point, sama dengan `char_length` Postgres (emoji = 1). */
export function codePointLength(text: string): number {
	return Array.from(text).length;
}

/** Waktu minimum sebuah paragraf harus terlihat supaya dihitung terbaca. */
export function minReadMs(body: string): number {
	return Math.max(READ_MIN_MS, codePointLength(body) * READ_MS_PER_CHAR);
}
