/** Terjemahkan galat dari create_story dan append_solo_paragraph. */
const MESSAGES: Record<string, string> = {
	invalid_length: 'Panjang paragraf harus 300–1000 karakter.',
	invalid_title: 'Judul harus 3–80 karakter.',
	invalid_genre: 'Pilih genre dari daftar.',
	invalid_mode: 'Pilih solo atau kolaborasi.',
	invalid_process: 'Catatan proses tidak terbaca. Aktifkan JavaScript, muat ulang, lalu coba lagi.',
	duplicate_paragraph: 'Paragraf ini sudah tersimpan.',
	rate_limited: 'Terlalu banyak kiriman. Tunggu beberapa saat, lalu coba lagi.',
	not_authenticated: 'Sesi kamu habis. Masuk lagi, ya.',
	not_owner: 'Hanya pembuat cerita solo ini yang bisa melanjutkannya.',
	not_solo: 'Cerita kolaborasi dilanjutkan lewat ronde.',
	story_not_active: 'Cerita ini sudah tidak bisa dilanjutkan.',
	story_not_found: 'Cerita tidak ditemukan.'
};

export function storyErrorMessage(dbMessage: string): string {
	return MESSAGES[dbMessage] ?? 'Belum bisa disimpan. Coba lagi sebentar lagi.';
}
