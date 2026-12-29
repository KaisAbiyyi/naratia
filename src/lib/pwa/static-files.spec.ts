import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(path, 'utf8');
const tokens = read('src/lib/styles/tokens.css');

/** Nilai token pada kemunculan pertama (terang) dan terakhir (gelap). */
const values = (css: string, name: string) => {
	const all = [...css.matchAll(new RegExp(`${name}: (#[0-9a-f]{6});`, 'g'))].map((m) => m[1]);
	return [all[0], all.at(-1)];
};

describe('berkas PWA statis', () => {
	it('warna halaman offline sama dengan token Stabilo', () => {
		const offline = read('static/offline.html');
		for (const name of ['bg', 'surface', 'ink', 'muted', 'edge', 'tinta', 'on-tinta', 'hi']) {
			expect(values(offline, `--${name}`), name).toEqual(values(tokens, `--${name}`));
		}
	});

	it('manifest memakai warna latar token dan ikon dengan ukuran yang benar', () => {
		const manifest = JSON.parse(read('static/manifest.webmanifest')) as {
			theme_color: string;
			background_color: string;
			display: string;
			icons: { src: string; sizes: string; purpose?: string }[];
		};
		const bg = values(tokens, '--bg')[0];
		expect([manifest.theme_color, manifest.background_color]).toEqual([bg, bg]);
		expect(manifest.display).toBe('standalone');
		expect(manifest.icons.some((icon) => icon.purpose === 'maskable')).toBe(true);
		for (const { src, sizes } of [
			...manifest.icons,
			{ src: '/icons/apple-touch-icon.png', sizes: '180x180' }
		]) {
			const png = readFileSync(`static${src}`);
			expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, src).toBe(sizes);
		}
	});

	it('app.html memuat manifest dengan crossorigin use-credentials', () => {
		const html = read('src/app.html');
		expect(html).toMatch(/<link\b[^>]*rel="manifest"[^>]*crossorigin="use-credentials"[^>]*>/);
	});
});
