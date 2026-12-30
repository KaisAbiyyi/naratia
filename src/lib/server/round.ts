import { processLabel } from '#lib/editor/paragraph.ts';
import { constraintLabel } from '#lib/game/constraints.ts';
import {
	candidateName,
	extensionNote,
	presetLabel,
	timeLeft,
	winReason
} from '#lib/round/round.ts';
import { openRound, votingChapter, type StoryData } from '#lib/server/story.ts';
import type { Supabase } from '#lib/server/supabase.ts';

/**
 * Isi tab Ronde / Voting Bab. Jumlah query tetap dan paralel, berapa pun panjang cerita.
 * Penulis kandidat, jumlah suara ronde, dan jumlah suara voting bab tidak pernah dimuat selama
 * masih terbuka (database juga menolaknya via RLS).
 */
export async function loadRoundTab(
	supabase: Supabase,
	story: StoryData,
	viewerId: string | undefined,
	now: Date
) {
	const round = openRound(story);
	const voting = votingChapter(story);
	const last = story.rounds.find((r) => r.status === 'closed') ?? null;

	const [candidates, mine, vote, results, chapterVote] = await Promise.all([
		round
			? supabase
					.from('candidates')
					.select('id, body, process_json')
					.eq('round_id', round.id)
					.eq('status', 'active')
					.order('created_at')
					.order('id')
			: null,
		round && viewerId ? supabase.rpc('my_candidate_ids', { p_round_id: round.id }) : null,
		round && viewerId
			? supabase
					.from('votes')
					.select('candidate_id')
					.eq('round_id', round.id)
					.eq('voter_id', viewerId)
					.maybeSingle()
			: null,
		last ? supabase.rpc('get_round_results', { p_round_id: last.id }) : null,
		voting && viewerId
			? supabase
					.from('chapter_votes')
					.select('choice')
					.eq('chapter_id', voting.id)
					.eq('voter_id', viewerId)
					.maybeSingle()
			: null
	]);
	const failed = Boolean(
		candidates?.error || mine?.error || vote?.error || results?.error || chapterVote?.error
	);

	const mineIds = new Set(mine?.data ?? []);
	const waitingPick = Boolean(round?.pick_until);
	const rows = (results?.data ?? []).map((r, i) => ({
		id: r.candidate_id,
		name: candidateName(i),
		author: r.author_username,
		mine: r.author_id === viewerId,
		body: r.body,
		process: processLabel(r.process_json),
		votes: r.vote_count,
		winner: r.is_winner,
		disqualified: r.status === 'disqualified'
	}));

	const rawChoice = chapterVote?.data?.choice;
	const myChapterChoice: 'continue' | 'end' | null =
		rawChoice === 'end' ? 'end' : rawChoice === 'continue' ? 'continue' : null;

	return {
		failed,
		chapterVote: voting && {
			id: voting.id,
			number: voting.number,
			timeLeft: voting.voting_closes_at ? timeLeft(voting.voting_closes_at, now) : '24 jam lagi',
			myChoice: myChapterChoice
		},
		current: round && {
			id: round.id,
			number: round.number,
			preset: presetLabel(round.preset),
			constraint: constraintLabel(round.constraint_key),
			holder: round.holder?.username ?? null,
			isHolder: round.holder_id !== null && round.holder_id === viewerId,
			waitingPick,
			timeLeft: timeLeft(round.pick_until ?? round.closes_at, now),
			extension: extensionNote(round),
			myVote: vote?.data?.candidate_id ?? null,
			submitted: mineIds.size > 0,
			candidates: (candidates?.data ?? []).map((c, i) => ({
				id: c.id,
				name: candidateName(i),
				body: c.body,
				process: processLabel(c.process_json),
				mine: mineIds.has(c.id)
			}))
		},
		last: last && {
			number: last.number,
			/** Paragraf cerita kolaborasi hanya bertambah lewat ronde, jadi pemenang terakhir = ¶ terakhir. */
			paragraph: last.winner_candidate_id ? story.paragraph_count : null,
			reason: winReason(rows, last.vote_extended),
			rows
		}
	};
}

export type RoundTab = Awaited<ReturnType<typeof loadRoundTab>>;
