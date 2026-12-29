import { Script } from 'node:vm';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';

/*
 * Sebagian besar test memalsukan halaman cerita lewat context.route supaya tidak butuh database,
 * yang juga menangkap fetch dari service worker (Chromium). Tidak ada kode uji di aplikasi.
 */
const STORY = '/cerita/contoh';

const hasLogin = Boolean(
	process.env.PUBLIC_SUPABASE_URL &&
	process.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY &&
	process.env.DEV_TEST_PASSWORD
);

interface Net {
	offline: boolean;
	/** Penanda pemilik pada halaman cerita palsu. */
	viewer: string;
}

async function fakeNetwork(context: BrowserContext): Promise<Net> {
	const net: Net = { offline: false, viewer: 'tamu' };
	await context.route('**/*', async (route) => {
		if (net.offline) return route.abort('internetdisconnected');
		const url = new URL(route.request().url());
		if (!url.pathname.startsWith('/cerita/')) return route.fallback();
		const headers = { 'x-naratia-viewer': net.viewer };
		const id = url.pathname.split('/')[2];
		if (url.pathname.endsWith('/__data.json')) {
			return route.fulfill({
				headers,
				contentType: 'application/json',
				body: JSON.stringify({ type: 'data', nodes: [null, null] })
			});
		}
		return route.fulfill({
			headers,
			contentType: 'text/html; charset=utf-8',
			body: `<!doctype html><title>Cerita ${id}</title><h1>Isi cerita ${id}</h1>`
		});
	});
	return net;
}

async function install(page: Page) {
	await page.goto('/');
	await page.evaluate(async () => {
		await navigator.serviceWorker.ready;
		if (!navigator.serviceWorker.controller) {
			await new Promise((done) =>
				navigator.serviceWorker.addEventListener('controllerchange', done, { once: true })
			);
		}
	});
}

const cachedUrls = (page: Page, prefix = 'naratia-') =>
	page.evaluate(async (prefix) => {
		const urls: string[] = [];
		for (const name of await caches.keys()) {
			if (!name.startsWith(prefix)) continue;
			for (const request of await (await caches.open(name)).keys()) {
				const url = new URL(request.url);
				urls.push(url.pathname + url.search);
			}
		}
		return urls;
	}, prefix);

const stories = (page: Page) => cachedUrls(page, 'naratia-story-');

async function openStory(page: Page, path = STORY) {
	await page.goto(path);
	await expect.poll(() => stories(page)).toContain(path);
}

const offlineHeading = (page: Page) =>
	page.getByRole('heading', { name: 'Halaman ini belum tersimpan' });

test.describe('PWA', () => {
	test('manifest dan ikon bisa diambil', async ({ page, request }) => {
		await page.goto('/');
		const manifestLink = page.locator('link[rel="manifest"]');
		await expect(manifestLink).toHaveAttribute('crossorigin', 'use-credentials');
		const href = await manifestLink.getAttribute('href');
		const manifest = (await (await request.get(href!)).json()) as {
			name: string;
			icons: { src: string }[];
		};
		expect(manifest.name).toBe('Naratia');
		for (const icon of manifest.icons) expect((await request.get(icon.src)).ok()).toBe(true);
		await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);
	});

	test('service worker didaftarkan sebagai skrip klasik (bukan module)', async ({
		page,
		request
	}) => {
		await page.addInitScript(() => {
			const calls: { url: string; type: string | null }[] = [];
			(window as unknown as { __swCalls: typeof calls }).__swCalls = calls;
			const orig = navigator.serviceWorker.register.bind(navigator.serviceWorker);
			navigator.serviceWorker.register = (url: string | URL, options?: RegistrationOptions) => {
				calls.push({ url: String(url), type: options?.type ?? null });
				return orig(url, options);
			};
		});

		const response = await page.goto('/');
		const html = await response!.text();
		expect(html).not.toContain('serviceWorker.register');

		await page.evaluate(() => navigator.serviceWorker.ready);
		const calls = await page.evaluate(
			() => (window as unknown as { __swCalls: { url: string; type: string | null }[] }).__swCalls
		);
		expect(calls.length).toBeGreaterThan(0);
		for (const call of calls) {
			expect(call.url).toMatch(/\/service-worker\.js$/);
			expect(call.type).not.toBe('module');
		}

		const swRes = await request.get('/service-worker.js');
		expect(swRes.ok()).toBe(true);
		const swText = await swRes.text();
		expect(swText.length).toBeGreaterThan(0);
		// Skrip klasik tidak mendukung import/export tingkat atas; vm.Script mem-parse sebagai skrip klasik.
		expect(() => new Script(swText)).not.toThrow();
	});

	test('server menandai pemilik halaman', async ({ page }) => {
		const response = await page.goto('/');
		expect(response!.headers()['x-naratia-viewer']).toBe('tamu');
	});

	test('cerita yang pernah dibuka terbaca offline, sisanya halaman offline', async ({
		page,
		context
	}) => {
		const net = await fakeNetwork(context);
		await install(page);
		await openStory(page);
		// Data SvelteKit (navigasi di dalam aplikasi), dengan daftar node sebagian.
		const data = `${STORY}/__data.json`;
		await page.evaluate((url) => fetch(`${url}?x-sveltekit-invalidated=01`), data);
		await expect.poll(() => stories(page)).toContain(data);

		net.offline = true;
		await page.goto(STORY);
		await expect(page.getByRole('heading', { name: 'Isi cerita contoh' })).toBeVisible();
		const status = await page.evaluate(
			async (url) => (await fetch(`${url}?x-sveltekit-invalidated=01`)).status,
			data
		);
		expect(status).toBe(200);

		await page.goto('/cerita/lain');
		await expect(offlineHeading(page)).toBeVisible();
		await expect(page.getByRole('link', { name: 'Cerita contoh', exact: true })).toBeVisible();
		await page.getByRole('link', { name: 'Cerita contoh', exact: true }).click();
		await expect(page.getByRole('heading', { name: 'Isi cerita contoh' })).toBeVisible();
	});

	test('navigasi di dalam aplikasi saat offline jatuh ke halaman offline', async ({
		page,
		context
	}) => {
		const net = await fakeNetwork(context);
		await install(page);
		await page.reload();
		await page.getByRole('button', { name: /^Menu tamu/ }).click();
		net.offline = true;
		await page.getByRole('link', { name: 'Masuk' }).click();
		await expect(offlineHeading(page)).toBeVisible();
		await expect(page.getByText('Belum ada cerita yang tersimpan.')).toBeVisible();
	});

	test('cerita yang dibuka lewat data saja juga disimpan HTML-nya', async ({ page, context }) => {
		await fakeNetwork(context);
		await install(page);
		await page.evaluate((url) => fetch(url), `${STORY}/__data.json`);
		await expect.poll(() => stories(page)).toContain(STORY);
	});

	test('rute pribadi tidak pernah masuk Cache Storage', async ({ page }) => {
		await install(page);
		for (const path of ['/', '/masuk', '/mulai', '/profil', '/dev', '/keluar', '/auth/callback']) {
			await page.goto(path);
			await page.evaluate((url) => fetch(`${url.replace(/\/$/, '')}/__data.json`), path);
		}
		const urls = await cachedUrls(page);
		expect(urls).toContain('/offline.html');
		expect(
			urls.filter((url) => /^\/(masuk|mulai|auth|profil|keluar|dev)([/?]|$)/.test(url))
		).toEqual([]);
		expect(urls.filter((url) => url === '/' || url.includes('__data.json'))).toEqual([]);
		expect(await stories(page)).toEqual([]);
	});

	test('halaman milik akun lain mengosongkan cache cerita', async ({ page, context }) => {
		const net = await fakeNetwork(context);
		await install(page);
		await openStory(page);
		net.viewer = 'akun-lain';
		await openStory(page, '/cerita/kedua');
		expect(await stories(page)).toEqual(['/cerita/kedua']);
	});

	test('keluar mengosongkan cerita tersimpan', async ({ page, context }) => {
		test.skip(!hasLogin, 'Butuh env Supabase dan DEV_TEST_PASSWORD.');
		const net = await fakeNetwork(context);
		await install(page);
		await openStory(page);

		// Masuk akun uji mengosongkan cache tamu. Cerita lain bisa langsung tersimpan lagi untuk akun
		// baru, karena kursor di atas tautan Beranda memuatnya lebih awal.
		await page.goto('/dev?tab=akun');
		await page.getByRole('button', { name: /^lentera/ }).click();
		await expect(page).toHaveURL('/');
		expect(await stories(page)).not.toContain(STORY);

		const own = await page.reload();
		net.viewer = own!.headers()['x-naratia-viewer']!;
		expect(net.viewer).not.toBe('tamu');
		await openStory(page);

		await page.goto('/');
		await page.getByRole('button', { name: /^Profil lentera/ }).click();
		await page.getByRole('button', { name: 'Keluar' }).click();
		await expect(page.getByRole('button', { name: /^Menu tamu/ })).toBeVisible();
		expect(await stories(page)).not.toContain(STORY);

		net.offline = true;
		await page.goto(STORY);
		await expect(offlineHeading(page)).toBeVisible();
	});

	test('cerita asli yang pernah dibuka terbaca offline', async ({ page, context }) => {
		test.skip(!hasLogin, 'Butuh env Supabase dan data contoh.');
		let offline = false;
		await context.route('**/*', (route) =>
			offline ? route.abort('internetdisconnected') : route.fallback()
		);
		await install(page);
		await openStory(page, '/cerita/kota-yang-lupa-hujan');
		// Tab Ronde cepat basi, jadi tidak ikut disimpan.
		await page.goto('/cerita/kota-yang-lupa-hujan?tab=ronde');
		await expect(page.getByRole('tab', { name: 'Ronde 2' })).toBeVisible();
		expect(await stories(page)).not.toContain('/cerita/kota-yang-lupa-hujan?tab=ronde');

		offline = true;
		await page.goto('/cerita/kota-yang-lupa-hujan');
		await expect(page.getByText(/Sudah tujuh tahun hujan tidak turun/)).toBeVisible();
	});
});
