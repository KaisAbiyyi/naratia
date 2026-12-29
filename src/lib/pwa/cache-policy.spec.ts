import { describe, expect, it } from 'vitest';
import {
	changesIdentity,
	dataUrlFor,
	evictions,
	fullDataUrl,
	isCacheableData,
	isCacheableResponse,
	pageUrlFor,
	storyRequest,
	type ResponseFacts
} from './cache-policy.ts';
import { storyIdOf } from './story-path.ts';

const at = (path: string) => new URL(path, 'https://naratia.test');
const href = (path: string) => at(path).href;

describe('storyIdOf', () => {
	it('hanya halaman baca cerita', () => {
		expect(storyIdOf('/cerita/abc-123')).toBe('abc-123');
		for (const path of [
			'/',
			'/cerita',
			'/cerita/',
			'/cerita/baru',
			'/cerita/tulis',
			'/cerita/abc/tulis',
			'/masuk',
			'/mulai',
			'/auth/callback',
			'/profil',
			'/keluar',
			'/dev'
		]) {
			expect(storyIdOf(path), path).toBeNull();
		}
	});
});

describe('storyRequest', () => {
	it('tab Ronde tidak disimpan', () => {
		expect(storyRequest(at('/cerita/abc?tab=ronde'))).toBeNull();
		expect(storyRequest(at('/cerita/abc/__data.json?tab=ronde'))).toBeNull();
		expect(storyRequest(at('/cerita/abc?bab=2'))).not.toBeNull();
	});

	it('mengenali HTML dan data halaman cerita', () => {
		expect(storyRequest(at('/cerita/a?bab=2'))).toEqual({ format: 'html', storyId: 'a' });
		expect(storyRequest(at('/cerita/a/__data.json'))).toEqual({ format: 'data', storyId: 'a' });
		expect(storyRequest(at('/profil/__data.json'))).toBeNull();
		expect(storyRequest(at('/__data.json'))).toBeNull();
	});

	it('URL data lengkap membuang daftar node, bukan parameter lain', () => {
		expect(fullDataUrl(at('/cerita/a/__data.json?bab=2&x-sveltekit-invalidated=01'))).toBe(
			href('/cerita/a/__data.json?bab=2')
		);
		expect(dataUrlFor(href('/cerita/a?bab=2'))).toBe(href('/cerita/a/__data.json?bab=2'));
		expect(pageUrlFor(href('/cerita/a/__data.json?bab=2'))).toBe(href('/cerita/a?bab=2'));
	});
});

describe('changesIdentity', () => {
	it('mengosongkan cache saat keluar, callback login, dan kirim form identitas', () => {
		expect(changesIdentity('POST', '/keluar')).toBe(true);
		expect(changesIdentity('GET', '/auth/callback')).toBe(true);
		expect(changesIdentity('POST', '/masuk')).toBe(true);
		expect(changesIdentity('POST', '/mulai')).toBe(true);
		expect(changesIdentity('POST', '/dev')).toBe(true);
	});

	it('tidak mengosongkan hanya karena halaman masuk di-prefetch atau cerita ditulis', () => {
		expect(changesIdentity('GET', '/masuk')).toBe(false);
		expect(changesIdentity('GET', '/masuk/__data.json')).toBe(false);
		expect(changesIdentity('GET', '/dev')).toBe(false);
		expect(changesIdentity('POST', '/cerita/a')).toBe(false);
	});
});

describe('isCacheableResponse', () => {
	const ok: ResponseFacts = {
		status: 200,
		type: 'basic',
		redirected: false,
		contentType: 'text/html; charset=utf-8',
		viewer: 'tamu'
	};

	it('menerima respons 200 dari origin sendiri yang berpenanda', () => {
		expect(isCacheableResponse('html', ok)).toBe(true);
		expect(isCacheableResponse('data', { ...ok, contentType: 'application/json' })).toBe(true);
	});

	it.each<[string, Partial<ResponseFacts>]>([
		['pengalihan', { redirected: true }],
		['pengalihan manual', { status: 0, type: 'opaqueredirect' }],
		['galat klien', { status: 404 }],
		['galat server', { status: 500 }],
		['cross-origin', { type: 'cors' }],
		['opaque', { status: 0, type: 'opaque' }],
		['tanpa penanda pemilik', { viewer: null }],
		['bukan HTML', { contentType: 'image/png' }]
	])('menolak %s', (_, override) => {
		expect(isCacheableResponse('html', { ...ok, ...override })).toBe(false);
	});
});

describe('isCacheableData', () => {
	const data = (nodes: unknown[]) => JSON.stringify({ type: 'data', nodes });

	it('hanya data lengkap tanpa galat atau pengalihan', () => {
		expect(isCacheableData(data([{ type: 'data' }, null]))).toBe(true);
		expect(isCacheableData(data([{ type: 'skip' }, { type: 'data' }]))).toBe(false);
		expect(isCacheableData(data([{ type: 'error' }]))).toBe(false);
		expect(isCacheableData('{"type":"redirect","location":"/masuk"}')).toBe(false);
		expect(isCacheableData(`${data([])}\n{"type":"chunk","id":1,"error":{}}\n`)).toBe(false);
		expect(isCacheableData('<!doctype html>')).toBe(false);
		expect(isCacheableData('')).toBe(false);
	});
});

describe('evictions', () => {
	it('membuang cerita yang paling lama disimpan; HTML dan data dihitung satu', () => {
		const urls = ['/cerita/a', '/cerita/b', '/cerita/b/__data.json', '/cerita/c'].map(href);
		expect(evictions(urls, 2)).toEqual([href('/cerita/a')]);
		expect(evictions(urls, 3)).toEqual([]);
	});

	it('membatasi halaman per cerita', () => {
		const urls = ['/cerita/a?bab=1', '/cerita/a?bab=2', '/cerita/a?bab=3'].map(href);
		expect(evictions(urls, 2, 2)).toEqual([href('/cerita/a?bab=1')]);
	});

	it('membuang entri yang bukan halaman cerita', () => {
		expect(evictions([href('/profil')])).toEqual([href('/profil')]);
	});
});
