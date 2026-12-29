/** Terjemahkan galat dari fungsi tulis cerita dan ronde. */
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
	story_not_found: 'Cerita tidak ditemukan.',
	no_profile: 'Pilih nama pena dulu.',
	profile_required: 'Pilih nama pena dulu.',
	round_not_found: 'Ronde tidak ditemukan.',
	round_closed: 'Ronde ini sudah ditutup.',
	not_collab: 'Cerita ini tidak memakai ronde.',
	candidate_exists: 'Kamu sudah mengirim kandidat di ronde ini.',
	invalid_candidate: 'Kandidat ini sudah tidak bisa dipilih.',
	own_candidate: 'Kamu tidak bisa memilih tulisanmu sendiri.',
	already_voted: 'Kamu sudah memilih di ronde ini.',
	not_holder: 'Hanya pemegang estafet yang bisa memilih pemenang.',
	reading_incomplete: 'Masih ada paragraf yang belum kamu baca. Baca dulu, lalu coba lagi.',
	paragraph_not_found: 'Paragrafnya tidak ditemukan. Muat ulang halaman ini.',
	invalid_offsets: 'Bagian ini tidak bisa disimpan. Coba pilih ulang.',
	empty_quote: 'Pilih teksnya dulu.',
	quote_too_long: 'Kutipannya terlalu panjang. Pilih bagian yang lebih pendek.',
	card_limit_reached: 'Kartumu sudah 500. Hapus beberapa dulu.',
	pick_not_allowed: 'Waktu memilih pemenang sudah lewat.'
};

export function storyErrorMessage(dbMessage: string): string {
	return MESSAGES[dbMessage] ?? 'Belum bisa disimpan. Coba lagi sebentar lagi.';
}
