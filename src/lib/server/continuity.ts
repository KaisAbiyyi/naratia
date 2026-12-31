import { objectionReasonLabel, type ObjectionStatus } from '#lib/game/continuity.ts';

export interface EvidenceItem {
	id: string;
	side: 'reporter' | 'defense';
	paragraphIdx: number;
	snapshot: string;
}

export interface ObjectionView {
	id: string;
	candidateId: string;
	paragraphId: string | null;
	reasonKey: string;
	reasonLabel: string;
	reasonText: string;
	stake: number;
	status: ObjectionStatus;
	validCount: number;
	invalidCount: number;
	reporter: string;
	isReporter: boolean;
	isCandidateAuthor: boolean;
	defenseNote: string | null;
	defended: boolean;
	resolvedPhase: 'in_round' | 'close_round' | 'post_round' | null;
	woundThreadId: string | null;
	evidences: EvidenceItem[];
	defenses: EvidenceItem[];
	myVerdict: 'valid' | 'invalid' | null;
}

export interface RawObjectionRow {
	id: string;
	candidate_id: string;
	paragraph_id: string | null;
	reporter_id: string;
	reason_key: string;
	reason_text: string;
	stake: number;
	status: string;
	valid_count: number;
	invalid_count: number;
	defense_note: string | null;
	defended_at: string | null;
	resolved_phase: string | null;
	wound_thread_id: string | null;
	reporter?: { username: string } | null;
	objection_evidences?:
		| {
				id: string;
				side: string;
				paragraph_idx: number;
				snapshot: string;
		  }[]
		| null;
	objection_rulings?: { verdict: string }[] | null;
}

/**
 * Konversi baris keberatan dari PostgREST ke bentuk tampilan aman (tanpa pernah
 * membocorkan `candidates.author_id` selama ronde berjalan).
 */
export function mapObjectionRow(
	row: RawObjectionRow,
	opts: {
		viewerId: string | undefined;
		isCandidateAuthor: boolean;
		myVerdict?: 'valid' | 'invalid' | null;
	}
): ObjectionView {
	const rawEvs = row.objection_evidences ?? [];
	const evidences: EvidenceItem[] = [];
	const defenses: EvidenceItem[] = [];
	for (const e of rawEvs) {
		const item: EvidenceItem = {
			id: e.id,
			side: e.side === 'defense' ? 'defense' : 'reporter',
			paragraphIdx: e.paragraph_idx,
			snapshot: e.snapshot
		};
		if (item.side === 'defense') defenses.push(item);
		else evidences.push(item);
	}

	const rawVerdict = opts.myVerdict ?? row.objection_rulings?.[0]?.verdict ?? null;
	const myVerdict: 'valid' | 'invalid' | null =
		rawVerdict === 'valid' ? 'valid' : rawVerdict === 'invalid' ? 'invalid' : null;

	const phase =
		row.resolved_phase === 'in_round' ||
		row.resolved_phase === 'close_round' ||
		row.resolved_phase === 'post_round'
			? row.resolved_phase
			: null;

	const status: ObjectionStatus =
		row.status === 'valid' ||
		row.status === 'invalid' ||
		row.status === 'dispute' ||
		row.status === 'dismissed'
			? row.status
			: 'open';

	return {
		id: row.id,
		candidateId: row.candidate_id,
		paragraphId: row.paragraph_id,
		reasonKey: row.reason_key,
		reasonLabel: objectionReasonLabel(row.reason_key),
		reasonText: row.reason_text,
		stake: row.stake,
		status,
		validCount: row.valid_count,
		invalidCount: row.invalid_count,
		reporter: row.reporter?.username ?? 'pembaca',
		isReporter: Boolean(opts.viewerId && row.reporter_id === opts.viewerId),
		isCandidateAuthor: opts.isCandidateAuthor,
		defenseNote: row.defense_note,
		defended: Boolean(row.defended_at),
		resolvedPhase: phase,
		woundThreadId: row.wound_thread_id,
		evidences,
		defenses,
		myVerdict
	};
}
