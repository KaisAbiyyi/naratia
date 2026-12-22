/**
 * Aturan editor paragraf. Fungsi murni supaya mudah dites. Batas dan cara menghitung sama dengan
 * private.clean_paragraph di database, yang tetap jadi penentu.
 */
export const PARAGRAPH_MIN = 300;
export const PARAGRAPH_MAX = 1000;

/** Satu paragraf: semua spasi dan baris baru beruntun dirapatkan jadi satu spasi. */
export function normalizeParagraph(raw: string): string {
	return raw.replace(/\s+/g, ' ').trim();
}

/** Panjang dalam karakter (code point), sama dengan char_length di Postgres. */
export function paragraphLength(raw: string): number {
	return [...normalizeParagraph(raw)].length;
}

/** Keterangan sisa karakter untuk penghitung. */
export function lengthHint(length: number): string {
	if (length < PARAGRAPH_MIN) return `kurang ${PARAGRAPH_MIN - length} karakter`;
	if (length > PARAGRAPH_MAX) return `kelebihan ${length - PARAGRAPH_MAX} karakter`;
	return 'panjangnya pas';
}

export const PASTE_MESSAGE = 'Tempel (paste) dimatikan. Paragraf diketik langsung, ya.';
export const DROP_MESSAGE = 'Seret dan lepas teks dimatikan. Paragraf diketik langsung, ya.';

/** Pesan penolakan untuk `beforeinput.inputType`, atau `null` kalau boleh. */
export function blockedInputMessage(inputType: string): string | null {
	if (inputType === 'insertFromDrop') return DROP_MESSAGE;
	if (inputType.startsWith('insertFromPaste') || inputType === 'insertFromYank') {
		return PASTE_MESSAGE;
	}
	return null;
}

export interface WritingProcess {
	durationMs: number;
	revisions: number;
}

/** Jeda yang lebih lama dari ini dianggap berhenti menulis, jadi hanya dihitung sebatas ini. */
const IDLE_CAP_MS = 60_000;

/**
 * Catatan proses: lama mengetik (jeda panjang dipotong) dan jumlah revisi.
 * Satu revisi = satu rangkaian hapus setelah mengetik.
 */
export function createProcessTracker() {
	let durationMs = 0;
	let revisions = 0;
	let last: number | null = null;
	let deleting = false;
	return {
		record(inputType: string, now: number): WritingProcess {
			if (last !== null) durationMs += Math.min(Math.max(now - last, 0), IDLE_CAP_MS);
			const isDelete = inputType.startsWith('delete');
			if (isDelete && !deleting && last !== null) revisions += 1;
			deleting = isDelete;
			last = now;
			return { durationMs: Math.round(durationMs), revisions };
		}
	};
}

/** Baca isian tersembunyi `process` dari form. Validasi ketat dilakukan database. */
export function parseProcess(raw: string): WritingProcess | null {
	if (!raw || raw.length > 200) return null;
	try {
		const value = JSON.parse(raw) as Partial<WritingProcess> | null;
		const { durationMs, revisions } = value ?? {};
		if (!Number.isInteger(durationMs) || !Number.isInteger(revisions)) return null;
		return { durationMs: durationMs!, revisions: revisions! };
	} catch {
		return null;
	}
}

/** "diketik langsung · 7 menit · 3 revisi", atau `null` kalau tidak ada catatan yang sah. */
export function processLabel(value: unknown): string | null {
	if (!value || typeof value !== 'object') return null;
	const { durationMs, revisions } = value as Record<string, unknown>;
	if (typeof durationMs !== 'number' || typeof revisions !== 'number') return null;
	const minutes = Math.round(durationMs / 60_000);
	const time = minutes < 1 ? 'kurang dari 1 menit' : `${minutes} menit`;
	return `diketik langsung · ${time} · ${revisions} revisi`;
}
