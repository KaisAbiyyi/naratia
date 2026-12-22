/**
 * Satu-satunya tempat yang menentukan halaman cerita mana yang boleh disimpan untuk dibaca offline.
 * Sesuaikan di sini kalau bentuk rute cerita (WP-03) berbeda dari `/cerita/<id>`.
 *
 * Hanya halaman baca. Form (`/cerita/baru`, editor) dan sub-rute tidak disimpan.
 */
const STORY_PATH = /^\/cerita\/(?!(?:baru|tulis)$)([^/]+)$/;

/** Id cerita dari path halaman baca, atau `null` kalau path ini tidak boleh disimpan. */
export function storyIdOf(pathname: string): string | null {
	return STORY_PATH.exec(pathname)?.[1] ?? null;
}
