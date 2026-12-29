import { SvelteSet } from 'svelte/reactivity';
import { DwellTracker, type ReadEntry } from './dwell';

const RETRY_MS = 4000;
/** Terlihat 60%, atau memenuhi separuh layar untuk paragraf panjang di layar kecil. */
const VISIBLE_RATIO = 0.6;
const THRESHOLDS = Array.from({ length: 11 }, (_, i) => i / 10);

/**
 * Mencatat paragraf yang benar-benar dibaca: menghitung lama terlihat, mengirimnya ke server, dan
 * menandai yang diterima. Server yang memutuskan; ini hanya pengirim dan tampilan.
 */
export class ReadRecorder {
	/** Id yang diterima server sejak halaman dibuka. */
	readonly accepted = new SvelteSet<string>();
	#tracker = new DwellTracker();
	#observer: IntersectionObserver | undefined;
	#timer: ReturnType<typeof setTimeout> | undefined;
	#sending = false;
	#onaccept: () => void;

	constructor(onaccept: () => void) {
		this.#onaccept = onaccept;
	}

	/** Attachment untuk paragraf yang belum terbaca. */
	watch(id: string, body: string) {
		return (node: HTMLElement) => {
			this.#tracker.add(id, body);
			node.dataset.readId = id;
			this.#observe().observe(node);
			return () => {
				this.#observer?.unobserve(node);
				this.#tracker.hide(id, performance.now());
			};
		};
	}

	/** Dipasang sekali: jeda saat tab disembunyikan, dan bersih-bersih. */
	start() {
		const onvisibility = () => {
			const now = performance.now();
			if (document.hidden) {
				this.#tracker.pause(now);
				void this.#flush();
			} else {
				this.#tracker.resume(now);
				this.#schedule();
			}
		};
		if (document.hidden) this.#tracker.pause(performance.now());
		document.addEventListener('visibilitychange', onvisibility);
		return () => {
			document.removeEventListener('visibilitychange', onvisibility);
			clearTimeout(this.#timer);
			this.#observer?.disconnect();
			void this.#flush();
		};
	}

	#observe() {
		return (this.#observer ??= new IntersectionObserver(
			(entries) => {
				const now = performance.now();
				for (const entry of entries) {
					const id = (entry.target as HTMLElement).dataset.readId!;
					const seen =
						entry.isIntersecting &&
						(entry.intersectionRatio >= VISIBLE_RATIO ||
							entry.intersectionRect.height >= (entry.rootBounds?.height ?? Infinity) / 2);
					if (seen) this.#tracker.show(id, now);
					else this.#tracker.hide(id, now);
				}
				this.#schedule();
			},
			{ threshold: THRESHOLDS }
		));
	}

	#schedule(atLeast = 0) {
		clearTimeout(this.#timer);
		const due = this.#tracker.nextDueIn(performance.now());
		if (due !== null) this.#timer = setTimeout(() => void this.#flush(), Math.max(due, atLeast));
	}

	async #flush() {
		if (this.#sending) return;
		const batch = this.#tracker.takeBatch(performance.now());
		if (batch.length === 0) return this.#schedule();
		this.#sending = true;
		const read = await send(batch);
		this.#sending = false;
		this.#tracker.settle(batch, read);
		for (const id of read) this.accepted.add(id);
		if (read.length > 0) this.#onaccept();
		// Ditolak sementara atau jaringan putus: coba lagi nanti, tidak bertubi-tubi.
		this.#schedule(read.length < batch.length ? RETRY_MS : 0);
	}
}

async function send(batch: ReadEntry[]): Promise<string[]> {
	try {
		const response = await fetch('/api/baca', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(batch),
			// Tetap terkirim walau pembaca langsung menutup halaman.
			keepalive: true
		});
		if (!response.ok || response.redirected) return [];
		return ((await response.json()) as { read: string[] }).read;
	} catch {
		return [];
	}
}
