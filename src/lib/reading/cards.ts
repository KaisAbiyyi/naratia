import type { Range } from './segments';

export interface SavedCard extends Range {
	id: string;
	value: number;
}

export interface CardItem {
	id: string;
	text: string;
	value: number;
	idx: number;
	chapter: number;
	slug: string;
	title: string;
}

const OFFLINE = 'Belum tersambung ke internet. Coba lagi nanti.';

async function call<T>(method: string, body?: unknown): Promise<T> {
	const response = await fetch('/api/kartu', {
		method,
		headers: body ? { 'content-type': 'application/json' } : {},
		body: body ? JSON.stringify(body) : undefined
	}).catch(() => {
		throw new Error(OFFLINE);
	});
	const result = (await response.json().catch(() => ({}))) as T & { error?: string };
	if (!response.ok) throw new Error(result.error ?? 'Belum bisa disimpan. Coba lagi nanti.');
	return result;
}

/** Semua fungsi melempar `Error` dengan pesan yang siap ditampilkan. */
export const saveCard = (paragraph: string, { start, end }: Range) =>
	call<SavedCard>('POST', { paragraph, start, end });
export const deleteCard = (id: string) => call('DELETE', { id });
export const listCards = async () => (await call<{ cards: CardItem[] }>('GET')).cards;
