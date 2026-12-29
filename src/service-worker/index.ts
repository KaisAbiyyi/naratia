/**
 * Service worker Naratia: app shell disimpan di awal, halaman cerita yang pernah dibuka bisa
 * dibaca offline (network first), dan sisanya jatuh ke /offline.html.
 *
 * Pemisahan akun:
 * 1. Cache cerita dikosongkan sebelum DAN sesudah setiap request masuk/keluar.
 * 2. Server menandai setiap halaman dengan pemiliknya (VIEWER_HEADER). Kalau penanda yang datang
 *    beda dengan isi cache (misalnya sesi kedaluwarsa), cache dikosongkan sebelum menyimpan.
 * 3. `epoch` menolak respons yang sudah berjalan sebelum pengosongan.
 */
import { version } from '$app/env';
import { assets, immutable } from '$app/manifest';
import { self } from '$app/service-worker';
import {
	VIEWER_HEADER,
	changesIdentity,
	dataUrlFor,
	evictions,
	fullDataUrl,
	isCacheableData,
	isCacheableResponse,
	pageUrlFor,
	storyRequest,
	type Format
} from '#lib/pwa/cache-policy.ts';

const SHELL = `naratia-shell-${version}`;
const STORY_PREFIX = 'naratia-story-';
const STORIES = `${STORY_PREFIX}${version}`;

const absolute = (path: string) => new URL(path, self.location.href).href;
const OFFLINE_URL = absolute('offline.html');

// Aksara yang tidak dipakai Bahasa Indonesia tidak diunduh di awal (hemat kuota HP).
const SHELL_URLS = [...immutable, ...assets]
	.map(({ path }) => absolute(path))
	.filter((url) => !/(cyrillic|greek|vietnamese)[^/]*\.woff2$/.test(url));
const precached = new Set(SHELL_URLS);

let epoch = 0;
let queue: Promise<unknown> = Promise.resolve();

/** Operasi cache cerita dijalankan satu per satu, supaya pengosongan tidak disela penyimpanan. */
function locked<T>(task: () => Promise<T>): Promise<T> {
	const run = queue.then(task);
	queue = run.catch(() => {});
	return run;
}

async function deleteCaches(match: (name: string) => boolean): Promise<void> {
	await Promise.all((await caches.keys()).filter(match).map((name) => caches.delete(name)));
}

const wipeStories = () =>
	locked(async () => {
		epoch += 1;
		await deleteCaches((name) => name.startsWith(STORY_PREFIX));
	});

/**
 * Dipanggil untuk setiap halaman dari server. Mengembalikan epoch untuk menyimpan respons ini,
 * atau `null` kalau responsnya sudah basi (cache dikosongkan setelah request dimulai).
 */
const admit = (started: number, response: Response): Promise<number | null> =>
	locked(async () => {
		if (started !== epoch) return null;
		const viewer = response.headers.get(VIEWER_HEADER);
		if (viewer) {
			const cache = await caches.open(STORIES);
			// Semua entri punya pemilik yang sama, jadi cukup periksa satu.
			const [first] = await cache.keys();
			const owner = first && (await cache.match(first, { ignoreVary: true }));
			if (owner && owner.headers.get(VIEWER_HEADER) !== viewer) {
				epoch += 1;
				await caches.delete(STORIES);
			}
		}
		return epoch;
	});

const put = (admitted: number, url: string, response: Response, stale?: string) =>
	locked(async () => {
		if (admitted !== epoch) return;
		const cache = await caches.open(STORIES);
		if (stale) await cache.delete(stale, { ignoreVary: true });
		// Hapus dulu supaya entri pindah ke urutan terbaru.
		await cache.delete(url, { ignoreVary: true });
		await cache.put(url, response);
		const keys = (await cache.keys()).map((request) => request.url);
		for (const old of evictions(keys)) await cache.delete(old, { ignoreVary: true });
	});

/** Halaman sudah hilang atau dialihkan: salinan lamanya tidak boleh tampil lagi. */
const forget = (admitted: number, pageUrl: string) =>
	locked(async () => {
		if (admitted !== epoch) return;
		const cache = await caches.open(STORIES);
		await cache.delete(pageUrl, { ignoreVary: true });
		await cache.delete(dataUrlFor(pageUrl), { ignoreVary: true });
	});

const readStory = (url: string) => caches.match(url, { cacheName: STORIES, ignoreVary: true });

const cacheable = (format: Format, response: Response) =>
	isCacheableResponse(format, {
		status: response.status,
		type: response.type,
		redirected: response.redirected,
		contentType: response.headers.get('content-type'),
		viewer: response.headers.get(VIEWER_HEADER)
	});

/** 5xx sementara tidak menghapus salinan yang masih bagus. */
const isGone = (response: Response) =>
	response.type === 'opaqueredirect' || (response.status >= 300 && response.status < 500);

async function keepDocument(started: number, url: string, response: Response, fresh: boolean) {
	const admitted = await admit(started, response);
	if (admitted === null || !storyRequest(new URL(url))) return;
	if (cacheable('html', response)) {
		// Halaman baru: data lama dibuang, navigasi offline akan memakai HTML ini.
		await put(admitted, url, response, fresh ? dataUrlFor(url) : undefined);
	} else if (isGone(response)) {
		await forget(admitted, url);
	}
}

/** Mengambil HTML halaman cerita di latar belakang, supaya bisa dibuka langsung saat offline. */
async function warm(started: number, pageUrl: string) {
	const response = await fetch(pageUrl, {
		headers: { accept: 'text/html' },
		redirect: 'manual'
	}).catch(() => null);
	if (response) await keepDocument(started, pageUrl, response, false);
}

async function keepData(started: number, url: string, response: Response) {
	const admitted = await admit(started, response);
	if (admitted === null) return;
	const pageUrl = pageUrlFor(url);
	const body = cacheable('data', response) ? await response.clone().text() : null;
	if (body === null || !isCacheableData(body)) {
		if (isGone(response) || body !== null) await forget(admitted, pageUrl);
		return;
	}
	const previous = await (await readStory(url))?.text();
	await put(admitted, url, response);
	// Pindah halaman di dalam aplikasi hanya mengambil data. HTML-nya diambil sekali, dan lagi
	// hanya kalau isinya berubah.
	if (previous !== body || !(await readStory(pageUrl))) await warm(admitted, pageUrl);
}

const offlinePage = async () =>
	(await caches.match(OFFLINE_URL, { cacheName: SHELL, ignoreVary: true })) ?? Response.error();

async function navigate(event: FetchEvent, url: URL): Promise<Response> {
	const started = epoch;
	url.hash = '';
	try {
		const response = await fetch(event.request);
		event.waitUntil(keepDocument(started, url.href, response.clone(), true));
		return response;
	} catch {
		const saved = storyRequest(url) ? await readStory(url.href) : undefined;
		return saved ?? offlinePage();
	}
}

/** `__data.json`: hanya data halaman cerita yang disimpan, yang lain cuma diperiksa pemiliknya. */
async function pageData(event: FetchEvent, url: URL): Promise<Response> {
	const started = epoch;
	if (!storyRequest(url)) {
		const response = await fetch(event.request);
		event.waitUntil(admit(started, response));
		return response;
	}
	const full = fullDataUrl(url);
	try {
		const response = await fetch(full, { headers: event.request.headers });
		event.waitUntil(keepData(started, full, response.clone()));
		return response;
	} catch {
		// Tanpa salinan data, SvelteKit memuat ulang halaman penuh: HTML tersimpan atau /offline.
		return (await readStory(full)) ?? Response.error();
	}
}

async function identityChange(request: Request): Promise<Response> {
	await wipeStories();
	try {
		return await fetch(request);
	} catch {
		return request.mode === 'navigate' ? offlinePage() : Response.error();
	} finally {
		await wipeStories();
	}
}

self.addEventListener('install', (event) => {
	event.waitUntil(
		(async () => {
			const cache = await caches.open(SHELL);
			await cache.addAll(SHELL_URLS.map((url) => new Request(url, { cache: 'reload' })));
			await self.skipWaiting();
		})()
	);
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		(async () => {
			await deleteCaches(
				(name) => name.startsWith('naratia-') && name !== SHELL && name !== STORIES
			);
			await self.clients.claim();
			// Halaman cerita yang sudah terbuka sebelum service worker aktif ikut disimpan.
			for (const client of await self.clients.matchAll({ type: 'window' })) {
				const url = new URL(client.url);
				url.hash = '';
				if (storyRequest(url)) await warm(epoch, url.href);
			}
		})()
	);
});

self.addEventListener('fetch', (event) => {
	const { request } = event;
	const url = new URL(request.url);
	if (url.origin !== self.location.origin) return;

	if (changesIdentity(request.method, url.pathname)) {
		event.respondWith(identityChange(request));
	} else if (request.method !== 'GET') {
		return;
	} else if (precached.has(url.href)) {
		event.respondWith(
			caches
				.match(url.href, { cacheName: SHELL, ignoreVary: true })
				.then((saved) => saved ?? fetch(request))
		);
	} else if (url.pathname.endsWith('/__data.json')) {
		event.respondWith(pageData(event, url));
	} else if (request.mode === 'navigate') {
		event.respondWith(navigate(event, url));
	}
});
