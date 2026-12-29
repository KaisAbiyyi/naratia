import { toast } from '#lib/toast.svelte.ts';

/** Teks cerita tidak bisa disalin (design.md): hanya bisa dikutip jadi kartu. */
export function noCopy(node: HTMLElement) {
	const block = (event: Event) => {
		event.preventDefault();
		if (event.type === 'copy') {
			toast.show('Teks cerita tidak bisa disalin. Simpan kalimatnya sebagai kartu kutipan.');
		}
	};
	const events = ['copy', 'cut', 'dragstart'] as const;
	for (const name of events) node.addEventListener(name, block);
	return () => {
		for (const name of events) node.removeEventListener(name, block);
	};
}
