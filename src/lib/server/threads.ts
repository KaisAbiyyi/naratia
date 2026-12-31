import {
	THREAD_SUPPORT_THRESHOLD,
	cardMatchesOrigin,
	threadPickupBonus,
	threadStaleCount
} from '#lib/game/threads.ts';
import type { StoryData } from '#lib/server/story.ts';
import type { Supabase } from '#lib/server/supabase.ts';

/** Batas kartu per pengguna di `save_card`, jadi syarat kartu selalu dicek terhadap semua kartu. */
const MAX_CARDS = 500;
/** Kartu terbaru yang ditawarkan di sheet usul thread. */
const MAX_CARD_OPTIONS = 100;

export interface BoardThread {
	id: string;
	name: string;
	kind: 'normal' | 'plot_hole';
	status: 'open' | 'closed';
	source: 'author' | 'reader';
	openedBy: string;
	proposer: string | null;
	openedParagraphId: string;
	openedParagraphIdx: number;
	openedChapterNumber: number;
	originQuote: string;
	lastParagraphIdx: number;
	lastChapterNumber: number;
	supportCount: number;
	stale: number;
	crossChapter: boolean;
	bonus: number;
	hasOriginCard: boolean;
	closedBy: string | null;
}

export interface ProposedThread {
	id: string;
	name: string;
	proposer: string;
	openedParagraphIdx: number;
	openedChapterNumber: number;
	originQuote: string;
	supportCount: number;
	supportNeeded: number;
	supportedByMe: boolean;
}

export interface StoryCardOption {
	id: string;
	paragraphId: string;
	idx: number;
	chapter: number;
	snapshot: string;
	value: number;
}

export interface WritableThread {
	id: string;
	name: string;
	kind: 'normal' | 'plot_hole';
	openedParagraphIdx: number;
	lastParagraphIdx: number;
	lastChapterNumber: number;
	stale: number;
	crossChapter: boolean;
	bonus: number;
	hasOriginCard: boolean;
}

/**
 * Isi tab Threads: daftar thread resmi (urut basi lalu dukungan), usulan pembaca,
 * thread ditutup, dan kartu milik pembaca di cerita ini (untuk mengusulkan thread baru).
 * Jumlah query tetap (1 untuk tamu, 3 paralel untuk pengguna masuk), tanpa N+1.
 */
export async function loadThreadsTab(
	supabase: Supabase,
	story: StoryData,
	viewerId: string | undefined
) {
	const currentChapter = story.chapters[0]?.number ?? 1;

	const [threadsRes, cardsRes, supportsRes] = await Promise.all([
		supabase
			.from('threads')
			.select(
				'id, name, kind, status, source, opened_paragraph_id, opened_paragraph_idx, opened_chapter_number, origin_start, origin_end, origin_quote, last_paragraph_idx, last_chapter_number, support_count, opened_user:profiles!threads_opened_by_profiles_id_fk(username), proposer_user:profiles!threads_proposer_id_profiles_id_fk(username), closed_user:profiles!threads_closed_by_profiles_id_fk(username)'
			)
			.eq('story_id', story.id)
			.in('status', ['open', 'proposed', 'closed'])
			.order('last_paragraph_idx', { ascending: true })
			.order('support_count', { ascending: false })
			.order('created_at', { ascending: true })
			.order('id', { ascending: true })
			.limit(200),
		viewerId
			? supabase
					.from('cards')
					.select(
						'id, paragraph_id, start_offset, end_offset, snapshot, value, paragraphs!inner(idx, story_id, chapters(number))'
					)
					.eq('paragraphs.story_id', story.id)
					.order('created_at', { ascending: false })
					.limit(MAX_CARDS)
			: null,
		viewerId
			? supabase
					.from('thread_supports')
					.select('thread_id, threads!inner(story_id, status)')
					.eq('threads.story_id', story.id)
					.eq('threads.status', 'proposed')
					.limit(200)
			: null
	]);

	const failed = Boolean(threadsRes.error || cardsRes?.error || supportsRes?.error);
	const myCards = (cardsRes?.data ?? []).map((c) => ({
		id: c.id,
		paragraphId: c.paragraph_id,
		start: c.start_offset,
		end: c.end_offset,
		snapshot: c.snapshot,
		value: c.value,
		idx: c.paragraphs?.idx ?? 0,
		chapter: c.paragraphs?.chapters?.number ?? 1
	}));
	const supportedIds = new Set((supportsRes?.data ?? []).map((s) => s.thread_id));

	const open: BoardThread[] = [];
	const closed: BoardThread[] = [];
	const proposed: ProposedThread[] = [];

	for (const row of threadsRes.data ?? []) {
		if (row.status === 'proposed') {
			proposed.push({
				id: row.id,
				name: row.name,
				proposer: row.proposer_user?.username ?? row.opened_user?.username ?? 'pembaca',
				openedParagraphIdx: row.opened_paragraph_idx,
				openedChapterNumber: row.opened_chapter_number,
				originQuote: row.origin_quote,
				supportCount: row.support_count,
				supportNeeded: THREAD_SUPPORT_THRESHOLD,
				supportedByMe: supportedIds.has(row.id)
			});
			continue;
		}
		const stale = threadStaleCount(story.paragraph_count, row.last_paragraph_idx);
		const crossChapter = currentChapter > row.last_chapter_number;
		const { amount } = threadPickupBonus(stale, crossChapter);
		const hasOriginCard = myCards.some((card) =>
			cardMatchesOrigin(card, {
				openedParagraphId: row.opened_paragraph_id,
				originStart: row.origin_start,
				originEnd: row.origin_end
			})
		);
		const item: BoardThread = {
			id: row.id,
			name: row.name,
			kind: row.kind === 'plot_hole' ? 'plot_hole' : 'normal',
			status: row.status === 'closed' ? 'closed' : 'open',
			source: row.source === 'reader' ? 'reader' : 'author',
			openedBy: row.opened_user?.username ?? 'penulis',
			proposer: row.proposer_user?.username ?? null,
			openedParagraphId: row.opened_paragraph_id,
			openedParagraphIdx: row.opened_paragraph_idx,
			openedChapterNumber: row.opened_chapter_number,
			originQuote: row.origin_quote,
			lastParagraphIdx: row.last_paragraph_idx,
			lastChapterNumber: row.last_chapter_number,
			supportCount: row.support_count,
			stale,
			crossChapter,
			bonus: amount,
			hasOriginCard,
			closedBy: row.closed_user?.username ?? null
		};
		if (item.status === 'closed') closed.push(item);
		else open.push(item);
	}

	// Usulan pembaca diurutkan dari dukungan terbanyak lalu terlama.
	proposed.sort(
		(a, b) => b.supportCount - a.supportCount || a.openedParagraphIdx - b.openedParagraphIdx
	);

	const cardOptions: StoryCardOption[] = myCards.slice(0, MAX_CARD_OPTIONS).map((c) => ({
		id: c.id,
		paragraphId: c.paragraphId,
		idx: c.idx,
		chapter: c.chapter,
		snapshot: c.snapshot,
		value: c.value
	}));

	return {
		failed,
		open,
		proposed,
		closed,
		myCards: cardOptions
	};
}

export type ThreadsTab = Awaited<ReturnType<typeof loadThreadsTab>>;

/**
 * Daftar thread resmi yang terbuka untuk halaman `/tulis`, beserta status kepemilikan kartu asal.
 * Dua query paralel, konstan.
 */
export async function loadWritableThreads(
	supabase: Supabase,
	storyId: string,
	paragraphCount: number,
	currentChapterNumber: number,
	viewerId: string
): Promise<WritableThread[]> {
	const [threadsRes, cardsRes] = await Promise.all([
		supabase
			.from('threads')
			.select(
				'id, name, kind, opened_paragraph_id, opened_paragraph_idx, origin_start, origin_end, last_paragraph_idx, last_chapter_number, support_count'
			)
			.eq('story_id', storyId)
			.eq('status', 'open')
			.order('last_paragraph_idx', { ascending: true })
			.order('support_count', { ascending: false })
			.order('created_at', { ascending: true })
			.limit(100),
		supabase
			.from('cards')
			.select('id, paragraph_id, start_offset, end_offset, paragraphs!inner(story_id)')
			.eq('user_id', viewerId)
			.eq('paragraphs.story_id', storyId)
			.limit(MAX_CARDS)
	]);

	const myCards = (cardsRes.data ?? []).map((c) => ({
		paragraphId: c.paragraph_id,
		start: c.start_offset,
		end: c.end_offset
	}));

	return (threadsRes.data ?? []).map((t) => {
		const stale = threadStaleCount(paragraphCount, t.last_paragraph_idx);
		const crossChapter = currentChapterNumber > t.last_chapter_number;
		const { amount } = threadPickupBonus(stale, crossChapter);
		return {
			id: t.id,
			name: t.name,
			kind: t.kind === 'plot_hole' ? ('plot_hole' as const) : ('normal' as const),
			openedParagraphIdx: t.opened_paragraph_idx,
			lastParagraphIdx: t.last_paragraph_idx,
			lastChapterNumber: t.last_chapter_number,
			stale,
			crossChapter,
			bonus: amount,
			hasOriginCard: myCards.some((card) =>
				cardMatchesOrigin(card, {
					openedParagraphId: t.opened_paragraph_id,
					originStart: t.origin_start,
					originEnd: t.origin_end
				})
			)
		};
	});
}
