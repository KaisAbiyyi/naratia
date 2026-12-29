import { processLabel } from '#lib/editor/paragraph.ts';
import { constraintLabel } from '#lib/game/constraints.ts';
import {
	candidateName,
	extensionNote,
	presetLabel,
	timeLeft,
	winReason
} from '#lib/round/round.ts';
import { openRound, type StoryData } from '#lib/server/story.ts';
import type { Supabase } from '#lib/server/supabase.ts';

/**
 * Isi tab Ronde. Paling banyak empat query paralel, berapa pun panjang cerita: kandidat, tulisan
 * sendiri, suara sendiri, dan hasil ronde sebelumnya. Penulis dan jumlah suara ronde yang masih
 * terbuka tidak pernah ikut dimuat (database juga menolaknya).
 */
export async function loadRoundTab(
	supabase: Supabase,
	story: StoryData,
	viewerId: string | undefined,
	now: Date
) {
	const round = openRound(story);
	const last = story.rounds.find((r) => r.status === 'closed') ?? null;

	const [candidates, mine, vote, results] = await Promise.all([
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
		last ? supabase.rpc('get_round_results', { p_round_id: last.id }) : null
	]);
	const failed = Boolean(candidates?.error || mine?.error || vote?.error || results?.error);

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

	return {
		failed,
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
