export interface NotificationItem {
	id: string;
	kind: 'round_won' | 'round_closing_soon';
	slug: string;
	title: string;
	roundNumber: number;
	read: boolean;
	ago: string;
	createdAt: string;
}

export function notificationText(item: Pick<NotificationItem, 'kind' | 'title' | 'roundNumber'>) {
	if (item.kind === 'round_won') {
		return `Kamu menang Ronde ${item.roundNumber} di ${item.title}`;
	}
	return `Ronde ${item.roundNumber} di ${item.title} hampir ditutup`;
}

export function notificationSubtext(kind: NotificationItem['kind']) {
	if (kind === 'round_won') {
		return 'Paragrafmu masuk narasi. Kamu pemegang estafet ronde berikutnya.';
	}
	return 'Beri suaramu sebelum waktu ronde habis.';
}

const OFFLINE = 'Belum tersambung ke internet. Coba lagi nanti.';

export async function listNotifications(): Promise<NotificationItem[]> {
	const response = await fetch('/api/notifikasi').catch(() => {
		throw new Error(OFFLINE);
	});
	const result = (await response.json().catch(() => ({}))) as {
		notifications?: NotificationItem[];
		error?: string;
	};
	if (!response.ok) throw new Error(result.error ?? 'Notifikasi belum bisa dimuat.');
	return result.notifications ?? [];
}

export async function markNotificationsRead(input: { all: true } | { ids: string[] }) {
	const response = await fetch('/api/notifikasi', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(input)
	}).catch(() => {
		throw new Error(OFFLINE);
	});
	if (!response.ok) {
		const result = (await response.json().catch(() => ({}))) as { error?: string };
		throw new Error(result.error ?? 'Belum bisa menandai dibaca.');
	}
}
