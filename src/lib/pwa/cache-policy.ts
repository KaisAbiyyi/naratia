/**
 * Aturan cache service worker, sebagai fungsi murni supaya bisa diuji.
 * Prinsipnya daftar izin: hanya halaman cerita (story-path.ts) yang pernah disimpan.
 */
import { storyIdOf } from './story-path.ts';

/** Header dari server: untuk siapa halaman ini dirender. Dipakai memisahkan cache antar akun. */
export const VIEWER_HEADER = 'x-naratia-viewer';

export const viewerTag = (userId: string | null | undefined): string => userId ?? 'tamu';

export const MAX_STORIES = 20;
export const MAX_PAGES_PER_STORY = 10;

const DATA_SUFFIX = '/__data.json';

export type Format = 'html' | 'data';

/** `null` kalau URL ini bukan halaman cerita (maupun data SvelteKit-nya). */
export function storyRequest(url: URL): { format: Format; storyId: string } | null {
	// Tab Ronde cepat basi (sisa waktu, suara), jadi hanya narasi yang disimpan.
	if (url.searchParams.has('tab')) return null;
	const isData = url.pathname.endsWith(DATA_SUFFIX);
	const storyId = storyIdOf(isData ? url.pathname.slice(0, -DATA_SUFFIX.length) : url.pathname);
	return storyId === null ? null : { format: isData ? 'data' : 'html', storyId };
}

/**
 * URL data lengkap: tanpa `x-sveltekit-invalidated`, server mengirim semua node, sehingga
 * salinannya cukup untuk dibuka dari halaman mana pun.
 */
export function fullDataUrl(url: URL): string {
	const full = new URL(url);
	full.searchParams.delete('x-sveltekit-invalidated');
	full.hash = '';
	return full.href;
}

export function dataUrlFor(pageUrl: string): string {
	const url = new URL(pageUrl);
	url.pathname += DATA_SUFFIX;
	return url.href;
}

export function pageUrlFor(dataUrl: string): string {
	const url = new URL(dataUrl);
	url.pathname = url.pathname.slice(0, -DATA_SUFFIX.length);
	return url.href;
}

/** Request yang bisa mengganti siapa yang sedang masuk: cache cerita harus dikosongkan. */
export function changesIdentity(method: string, pathname: string): boolean {
	const path = pathname.endsWith(DATA_SUFFIX) ? pathname.slice(0, -DATA_SUFFIX.length) : pathname;
	if (path === '/keluar' || path.startsWith('/auth/')) return true;
	// Membuka (atau sekadar prefetch) /masuk tidak mengubah apa pun. Mengirim formnya bisa.
	return method !== 'GET' && ['/masuk', '/mulai', '/dev'].includes(path);
}

export interface ResponseFacts {
	status: number;
	type: string;
	redirected: boolean;
	contentType: string | null;
	viewer: string | null;
}

export function isCacheableResponse(format: Format, res: ResponseFacts): boolean {
	const type = res.contentType ?? '';
	const expected =
		format === 'html'
			? type.startsWith('text/html')
			: type.startsWith('application/json') || type.startsWith('text/sveltekit-data');
	return (
		res.status === 200 && res.type === 'basic' && !res.redirected && Boolean(res.viewer) && expected
	);
}

/** Respons `__data.json` bisa 200 padahal isinya pengalihan atau galat. */
export function isCacheableData(body: string): boolean {
	try {
		const [first, ...chunks] = body
			.split('\n')
			.filter(Boolean)
			.map((line) => JSON.parse(line) as { type?: string; error?: unknown; nodes?: unknown[] });
		return (
			first?.type === 'data' &&
			Array.isArray(first.nodes) &&
			first.nodes.every((node) => {
				const type = (node as { type?: string } | null)?.type;
				return type !== 'error' && type !== 'skip';
			}) &&
			chunks.every((chunk) => !chunk.error)
		);
	} catch {
		return false;
	}
}

/**
 * Entri yang harus dibuang. `urls` berurutan dari yang paling lama disimpan (urutan `Cache.keys()`).
 * HTML dan data satu halaman dihitung satu. O(n) atas entri, dan n dibatasi fungsi ini sendiri.
 */
export function evictions(
	urls: string[],
	maxStories = MAX_STORIES,
	maxPages = MAX_PAGES_PER_STORY
): string[] {
	const stories = new Map<string, Set<string>>();
	const drop: string[] = [];
	for (let i = urls.length - 1; i >= 0; i -= 1) {
		const url = new URL(urls[i]);
		const story = storyRequest(url);
		if (!story) {
			drop.push(urls[i]);
			continue;
		}
		let pages = stories.get(story.storyId);
		if (!pages) {
			if (stories.size >= maxStories) {
				drop.push(urls[i]);
				continue;
			}
			stories.set(story.storyId, (pages = new Set()));
		}
		const page = story.format === 'data' ? pageUrlFor(url.href) : url.href;
		if (!pages.has(page) && pages.size >= maxPages) drop.push(urls[i]);
		else pages.add(page);
	}
	return drop;
}
