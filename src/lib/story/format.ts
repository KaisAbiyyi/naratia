/** Teks tampilan halaman cerita. Dipanggil di server supaya tidak ada selisih saat hidrasi. */

const dateFormat = new Intl.DateTimeFormat('id-ID', {
	day: 'numeric',
	month: 'long',
	year: 'numeric',
	timeZone: 'Asia/Jakarta'
});

export function timeAgo(iso: string, now: Date): string {
	const minutes = Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000);
	if (Number.isNaN(minutes)) return '';
	if (minutes < 1) return 'baru saja';
	if (minutes < 60) return `${minutes} menit lalu`;
	if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} jam lalu`;
	const days = Math.floor(minutes / (24 * 60));
	if (days <= 30) return `${days} hari lalu`;
	return dateFormat.format(new Date(iso));
}

export function modeLabel(mode: string): string {
	return mode === 'solo' ? 'Solo' : 'Kolaborasi';
}

/** Nomor bab dari query `?bab=`. Nilai tak sah jatuh ke bab terbaru. */
export function chapterParam(raw: string | null, latest: number): number {
	const n = Number(raw);
	return Number.isInteger(n) && n >= 1 && n <= latest ? n : latest;
}
