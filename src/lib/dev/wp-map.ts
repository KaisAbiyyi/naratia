/**
 * Peta WP untuk panel /dev. Sumber kebenarannya tetap docs/work-packages.md.
 * Setiap WP yang selesai memperbarui status dan langkah ceknya di sini (lihat docs/workflow.md).
 */

export type WpStatus =
	'backlog' | 'siap' | 'dikerjakan' | 'review' | 'siap-dicek' | 'revisi' | 'selesai' | 'terblokir';

export interface WpCheck {
	text: string;
	/** Tautan langsung ke halaman yang dicek, kalau ada. */
	href?: string;
}

export interface WorkPackage {
	id: string;
	title: string;
	milestone: 'M0' | 'M1' | 'M2' | 'M3' | 'M4';
	status: WpStatus;
	checks: WpCheck[];
}

export const STATUS_LABEL: Record<WpStatus, string> = {
	backlog: 'Backlog',
	siap: 'Siap',
	dikerjakan: 'Dikerjakan',
	review: 'Review',
	'siap-dicek': 'Siap dicek',
	revisi: 'Revisi',
	selesai: 'Selesai',
	terblokir: 'Terblokir'
};

/** Status yang berarti WP sedang berjalan (lane "Now"). */
const ACTIVE: ReadonlySet<WpStatus> = new Set(['dikerjakan', 'review', 'siap-dicek', 'revisi']);
/** Status yang berarti WP belum dimulai. */
const PENDING: ReadonlySet<WpStatus> = new Set(['backlog', 'siap']);

export const WP_MAP: readonly WorkPackage[] = [
	{
		id: 'WP-01',
		title: 'Fondasi SvelteKit & deploy',
		milestone: 'M0',
		status: 'selesai',
		checks: [
			{
				text: 'Buka di HP dan laptop. Beranda tampil dengan gaya Stabilo (garis tebal, bayangan padat).',
				href: '/'
			},
			{
				text: 'Ketuk ikon profil di kanan atas. Tugas hari ini dan pilihan tema muncul di sana.',
				href: '/'
			},
			{
				text: 'Ganti tema HP/OS ke gelap, atau pilih Gelap di menu profil. Semua teks nyaman dibaca.',
				href: '/'
			},
			{ text: 'Buka /dev. Peta WP menampilkan WP-01 dan WP-02 sebagai berikutnya.', href: '/dev' },
			{
				text: 'Di tab Komponen, coba tombol, chip, kartu, sheet, dan toast di HP.',
				href: '/dev?tab=komponen'
			}
		]
	},
	{
		id: 'WP-02',
		title: 'Supabase, auth, skema inti & data contoh',
		milestone: 'M0',
		status: 'selesai',
		checks: [
			{
				text: 'Buka /masuk, isi emailmu, lalu ketuk tautan di email. Setelah itu pilih nama pena (login Google menyusul setelah diaktifkan).',
				href: '/masuk'
			},
			{
				text: 'Beranda menampilkan tiga cerita contoh dari database (Mercusuar Pulau Garam, Pasar Malam Terakhir, Kota yang Lupa Hujan), bukan data tiruan lagi.',
				href: '/'
			},
			{
				text: 'Di /dev tab Akun uji, masuk sebagai lentera. Ikon profil berganti jadi L dan menu profil menampilkan lentera.',
				href: '/dev?tab=akun'
			},
			{
				text: 'Ketuk ikon profil lalu Profil: nama dan email hanya terlihat oleh pemilik akun. Keluar mengembalikanmu jadi tamu.',
				href: '/profil'
			}
		]
	},
	{
		id: 'WP-03',
		title: 'Baca & tulis cerita (solo)',
		milestone: 'M1',
		status: 'selesai',
		checks: [
			{
				text: 'Masuk sebagai akun uji, ketuk Tulis cerita baru, buat cerita solo, lalu tulis 2 paragraf lanjutan.',
				href: '/cerita/baru'
			},
			{
				text: 'Coba tempel (paste) atau seret teks ke editor. Ditolak dengan pesan.',
				href: '/cerita/baru'
			},
			{
				text: 'Buka ceritanya di HP. Setiap paragraf punya nomor ¶, nama, waktu, dan badge proses.',
				href: '/profil'
			},
			{
				text: 'Di Beranda, ketuk Mercusuar Pulau Garam. Narasinya terbuka dengan pemisah bab.',
				href: '/cerita/mercusuar-pulau-garam'
			}
		]
	},
	{
		id: 'WP-04',
		title: 'Ronde, suara & penutupan ronde',
		milestone: 'M1',
		status: 'selesai',
		checks: [
			{
				text: 'Buat cerita kolaborasi sebagai kamu_uji. Kirim kandidat dari lentera dan ombak, beri suara dari kamu_uji, lalu tutup rondenya di /dev. Pemenang masuk narasi dengan namanya.',
				href: '/dev?tab=ronde'
			},
			{
				text: 'Ronde dengan 1 kandidat tanpa suara: tutup lewat /dev. Kandidatnya otomatis diterima.',
				href: '/dev?tab=ronde'
			},
			{
				text: 'Mercusuar Pulau Garam: 2 kandidat dan pemegang estafet ikut menulis. Tutup sekali, ronde diperpanjang. Tutup lagi, pemenangnya diundi.',
				href: '/cerita/mercusuar-pulau-garam?tab=ronde'
			}
		]
	},
	{
		id: 'WP-05',
		title: 'Pemegang estafet, bab & cerita tidur',
		milestone: 'M1',
		status: 'selesai',
		checks: [
			{
				text: 'Menangkan ronde dengan akun uji lalu buka halaman ceritanya. Banner pemegang estafet muncul di bawah tab dan membuka sheet pengaturan durasi & constraint.',
				href: '/dev?tab=ronde'
			},
			{
				text: 'Sebagai ombak, buka Kota yang Lupa Hujan: constraint terkunci (1/3). Lalu di /dev tutup ronde Mercusuar Pulau Garam dua kali, masuk sebagai pemenangnya (lentera atau ombak), pasang "Tanpa dialog" di ronde 8, dan ketik tanda kutip di editor: peringatan muncul tanpa memblokir.',
				href: '/cerita/kota-yang-lupa-hujan?tab=ronde'
			},
			{
				text: 'Di /dev, set ukuran bab = 5 lalu tutup ronde untuk memicu voting akhir bab (lanjut/tamat). Cek juga notifikasi lonceng di kanan atas dan label Tidur/Tamat.',
				href: '/dev?tab=ronde'
			}
		]
	},
	{
		id: 'WP-06',
		title: 'Gerbang membaca & kartu kutipan',
		milestone: 'M2',
		status: 'selesai',
		checks: [
			{
				text: 'Masuk sebagai kamu_uji, buka tab Ronde. Tombol Pilih terkunci dengan tulisan 0/6.',
				href: '/cerita/mercusuar-pulau-garam?tab=ronde'
			},
			{
				text: 'Gulir narasinya pelan sampai habis, lalu buka lagi tab Ronde: tombol Pilih terbuka. Gulir cepat sekali lewat tidak dihitung.',
				href: '/cerita/mercusuar-pulau-garam'
			},
			{
				text: 'Simpan kartu: di HP ketuk satu kalimat, di desktop blok teks lalu Simpan kutipan. Kalimatnya menyala kuning dan jumlah kartu di atas bertambah.',
				href: '/cerita/mercusuar-pulau-garam'
			}
		]
	},
	{
		id: 'WP-07',
		title: 'Threads',
		milestone: 'M2',
		status: 'review',
		checks: [
			{
				text: 'Masuk sebagai kamu_uji lalu Reset data contoh di /dev. Buka Mercusuar Pulau Garam: frasa thread menyala pink, dan saat dikutip (kuning) tumpukannya tetap terbaca.',
				href: '/dev?tab=akun'
			},
			{
				text: 'Buka tab Threads: cek papan urut basi (Kunci kuningan +15 di atas), dukung usulan pembaca hingga 3/3 resmi, dan usulkan thread baru dari kartu kutipanmu.',
				href: '/cerita/mercusuar-pulau-garam?tab=threads'
			},
			{
				text: 'Simpan kartu ¶1 (kunci kuningan), ambil thread Kunci kuningan saat menulis kandidat ronde 7, tutup ronde di /dev: Kunci kuningan pindah jadi "baru disentuh" (¶7).',
				href: '/cerita/mercusuar-pulau-garam?tab=ronde'
			}
		]
	},
	{
		id: 'WP-08',
		title: 'Tinta & ledger',
		milestone: 'M3',
		status: 'review',
		checks: [
			{
				text: 'Di /dev tab Ronde, klik "Jalankan skenario prototipe". Cek urutan riwayat dan saldo akhir kamu_uji = 105 (50 +12 baca +3 suara −10 kirim +5 sprint +30 menang +15 thread basi).',
				href: '/dev?tab=ronde'
			},
			{
				text: 'Ketuk chip tinta di header untuk membuka sheet Riwayat tinta (dimuat bertahap) dan cek rincian bayaran di sheet Hasil ronde 7.',
				href: '/cerita/mercusuar-pulau-garam?tab=ronde'
			},
			{
				text: 'Uji batas harian 25/hari WIB: baca & beri suara sampai 25/25, tinta berhenti bertambah tapi status terbaca dan gerbang membaca tetap terbuka.',
				href: '/cerita/mercusuar-pulau-garam'
			}
		]
	},
	{
		id: 'WP-09',
		title: 'Continuity Cop',
		milestone: 'M3',
		status: 'dikerjakan',
		checks: [
			{
				text: 'Langkah 5–6 prototipe (Seruni vs Sekar): di /dev jalankan skenario "1 · Seruni vs Sekar (+25 → 120)" atau ajukan keberatan manual atas Kandidat B dengan bukti ¶3, putus sah, lalu tutup ronde. Keberatan sah memberi +25 dan saldo kamu_uji = 120.',
				href: '/dev?tab=ronde'
			},
			{
				text: 'Keberatan tidak sah: jalankan skenario "2 · Keberatan tidak sah" di /dev (atau ajukan keberatan atas Kandidat A, bela sebagai lentera dengan kartu tandingan, putus tidak sah sebagai ombak). Taruhan 10 pindah ke penulis kandidat.',
				href: '/cerita/mercusuar-pulau-garam?tab=ronde'
			},
			{
				text: 'Sengketa & luka kontinuitas: jalankan skenario "3 · Sengketa di ¶7", masuk sebagai lentera di /dev tab Akun uji, buka ¶7 di narasi, lalu ketuk Putus: Sah. Muncul luka kontinuitas di ¶7 dan thread plot hole (+40) di tab Threads.',
				href: '/cerita/mercusuar-pulau-garam#p-7'
			}
		]
	},
	{
		id: 'WP-10',
		title: 'Penanya, Jejak, tugas & streak',
		milestone: 'M3',
		status: 'backlog',
		checks: [
			{ text: 'Menu profil menampilkan tugas dan streak hari ini dengan data asli.' },
			{ text: 'Tanya di sebuah paragraf, lalu jawab dari akun lain lewat kandidat yang menang.' },
			{ text: 'Profil menampilkan Jejak, bukan saldo tinta.' }
		]
	},
	{
		id: 'WP-11',
		title: 'Bounty, cabang & bangunkan cerita',
		milestone: 'M3',
		status: 'backlog',
		checks: [
			{ text: 'Pasang bounty 50 di sebuah thread, lalu menangkan dari akun lain. Bounty cair 45.' },
			{ text: 'Buat cabang dari kandidat yang kalah.' }
		]
	},
	{
		id: 'WP-12',
		title: 'Integritas tulisan & PWA dasar',
		milestone: 'M4',
		status: 'backlog',
		checks: [
			{ text: 'Pasang aplikasi ke layar utama HP.' },
			{ text: 'Matikan internet. Cerita yang pernah dibuka tetap bisa dibaca.' }
		]
	},
	{
		id: 'WP-13',
		title: 'Panduan pertama kali',
		milestone: 'M4',
		status: 'backlog',
		checks: [
			{ text: 'Daftar dengan akun baru. Panduan muncul dan bisa diselesaikan, atau dilewati.' }
		]
	}
];

/** WP yang sedang berjalan (lane "Now"), atau `undefined` kalau tidak ada. */
export function currentWp(map: readonly WorkPackage[]): WorkPackage | undefined {
	return map.find((wp) => ACTIVE.has(wp.status));
}

/** WP berikutnya: yang belum dimulai, setelah WP yang sedang berjalan. */
export function nextWp(map: readonly WorkPackage[]): WorkPackage | undefined {
	const now = currentWp(map);
	const from = now ? map.indexOf(now) + 1 : 0;
	return map.slice(from).find((wp) => PENDING.has(wp.status));
}

/** WP terakhir yang selesai (lane "Last Done"). */
export function lastDoneWp(map: readonly WorkPackage[]): WorkPackage | undefined {
	return map.findLast((wp) => wp.status === 'selesai');
}

/** Jumlah WP selesai, untuk progress keseluruhan. */
export function doneCount(map: readonly WorkPackage[]): number {
	return map.reduce((n, wp) => n + (wp.status === 'selesai' ? 1 : 0), 0);
}
