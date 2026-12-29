/**
 * Menghitung berapa lama tiap paragraf terlihat dan menyusun batch untuk `record_reads`.
 * Murni: waktu (ms) selalu diberikan pemanggil, tidak ada timer atau DOM di sini.
 *
 * Alur pemakaian:
 *   add() tiap paragraf yang belum terbaca, show()/hide() dari IntersectionObserver,
 *   pause()/resume() saat tab disembunyikan, takeBatch() berkala, lalu settle() dengan
 *   id yang dikembalikan server (atau [] kalau panggilannya gagal).
 */
import { DWELL_MAX_MS, READ_BATCH_MAX } from './constants';
import { minReadMs } from './timing';

export type ReadEntry = { paragraph_id: string; dwell_ms: number };

type Item = {
	min: number;
	total: number;
	visible: boolean;
	since: number | null;
	sent: boolean;
};

export class DwellTracker {
	#items = new Map<string, Item>();
	#paused = false;

	add(id: string, body: string): void {
		if (this.#items.has(id)) return;
		this.#items.set(id, {
			min: minReadMs(body),
			total: 0,
			visible: false,
			since: null,
			sent: false
		});
	}

	show(id: string, now: number): void {
		const item = this.#items.get(id);
		if (!item || item.visible) return;
		item.visible = true;
		item.since = this.#paused ? null : now;
	}

	hide(id: string, now: number): void {
		const item = this.#items.get(id);
		if (!item) return;
		this.#stop(item, now);
		item.visible = false;
	}

	pause(now: number): void {
		if (this.#paused) return;
		this.#paused = true;
		for (const item of this.#items.values()) this.#stop(item, now);
	}

	resume(now: number): void {
		if (!this.#paused) return;
		this.#paused = false;
		for (const item of this.#items.values()) if (item.visible) item.since = now;
	}

	/** Paragraf yang sudah cukup lama terlihat dan belum sedang dikirim. */
	takeBatch(now: number, max: number = READ_BATCH_MAX): ReadEntry[] {
		const batch: ReadEntry[] = [];
		for (const [id, item] of this.#items) {
			if (batch.length >= Math.min(max, READ_BATCH_MAX)) break;
			const dwell = this.#dwell(item, now);
			if (item.sent || dwell < item.min) continue;
			item.sent = true;
			batch.push({ paragraph_id: id, dwell_ms: Math.min(Math.floor(dwell), DWELL_MAX_MS) });
		}
		return batch;
	}

	/**
	 * Hasil kiriman. Id yang diterima server dibuang; sisanya masuk antrean lagi
	 * (server bisa menolak sementara kalau terlalu banyak sekaligus).
	 */
	settle(batch: readonly ReadEntry[], accepted: readonly string[]): void {
		const ok = new Set(accepted);
		for (const { paragraph_id } of batch) {
			const item = this.#items.get(paragraph_id);
			if (!item) continue;
			if (ok.has(paragraph_id)) this.#items.delete(paragraph_id);
			else item.sent = false;
		}
	}

	/** Ms sampai ada paragraf terlihat yang mencapai minimum; null kalau tidak ada. */
	nextDueIn(now: number): number | null {
		let next: number | null = null;
		for (const item of this.#items.values()) {
			if (item.sent) continue;
			const left = Math.max(0, item.min - this.#dwell(item, now));
			if (left > 0 && item.since === null) continue;
			if (next === null || left < next) next = left;
		}
		return next;
	}

	#dwell(item: Item, now: number): number {
		return item.total + (item.since === null ? 0 : Math.max(0, now - item.since));
	}

	#stop(item: Item, now: number): void {
		item.total = this.#dwell(item, now);
		item.since = null;
	}
}
