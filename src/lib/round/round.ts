/** Aturan tampilan ronde. Fungsi murni; keputusan sebenarnya selalu dibuat database. */

export interface RoundTimes {
	closes_at: string;
	pick_until: string | null;
}

/** Waktu ronde (atau waktu memilih pemegang estafet) sudah habis dan ronde perlu ditutup. */
export function isDue(round: RoundTimes, now: Date): boolean {
	return new Date(round.pick_until ?? round.closes_at).getTime() <= now.getTime();
}

const PRESET_LABEL: Record<string, string> = {
	kilat: 'Kilat · 1 jam',
	normal: 'Normal · 24 jam',
	panjang: 'Panjang · 3 hari'
};

export function presetLabel(preset: string): string {
	return PRESET_LABEL[preset] ?? preset;
}

/** Kandidat A, B, …, Z, 27, 28, … menurut urutan kiriman. */
export function candidateName(index: number): string {
	return `Kandidat ${index < 26 ? String.fromCharCode(65 + index) : index + 1}`;
}

/** "21 jam lagi", "35 menit lagi". */
export function timeLeft(until: string, now: Date): string {
	const minutes = Math.floor((new Date(until).getTime() - now.getTime()) / 60_000);
	if (Number.isNaN(minutes) || minutes < 1) return 'sebentar lagi';
	if (minutes < 60) return `${minutes} menit lagi`;
	const hours = Math.floor(minutes / 60);
	return hours < 48 ? `${hours} jam lagi` : `${Math.floor(hours / 24)} hari lagi`;
}

/** Penjelasan kenapa ronde ini diperpanjang, atau `null`. */
export function extensionNote(round: {
	extended_count: number;
	vote_extended: boolean;
}): string | null {
	if (round.vote_extended) {
		return 'Diperpanjang sekali karena belum ada suara. Kalau tetap tidak ada, pemenangnya diundi.';
	}
	if (round.extended_count > 0) {
		return `Diperpanjang ${round.extended_count} kali karena belum ada kandidat.`;
	}
	return null;
}

export interface ResultRow {
	name: string;
	author: string;
	votes: number;
	winner: boolean;
	disqualified: boolean;
}

/** Kenapa kandidat ini menang (tabel aturan ronde, design.md §2). */
export function winReason(rows: readonly ResultRow[], voteExtended: boolean): string {
	const counted = rows.filter((r) => !r.disqualified);
	const winner = counted.find((r) => r.winner);
	if (!winner) return '';
	if (winner.votes > 0) {
		const tied = counted.some((r) => !r.winner && r.votes === winner.votes);
		return tied
			? 'Suaranya seri, jadi kiriman paling awal yang menang.'
			: 'Mendapat suara terbanyak.';
	}
	if (counted.length === 1) return 'Satu-satunya kandidat, jadi otomatis diterima.';
	return voteExtended
		? 'Tidak ada suara sampai akhir, jadi pemenangnya diundi.'
		: 'Tidak ada suara, jadi pemegang estafet yang memilih.';
}
