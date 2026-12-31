import { fail, redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { formText } from '#lib/auth/validate.ts';
import { parseProcess } from '#lib/editor/paragraph.ts';
import { constraintLabel } from '#lib/game/constraints.ts';
import { objectionReasonLabel } from '#lib/game/continuity.ts';
import { timeLeft } from '#lib/round/round.ts';
import { loadGate } from '#lib/server/reading.ts';
import { canAppend, loadStory, openRound, type StoryData } from '#lib/server/story.ts';
import { loadWritableThreads } from '#lib/server/threads.ts';
import { storyErrorMessage } from '#lib/story/errors.ts';
import type { Json } from '#lib/supabase/database.types.ts';
import type { Actions, PageServerLoad } from './$types';

function parseThreadClaims(raw: string): Json {
	if (!raw) return [];
	try {
		const parsed = JSON.parse(raw) as unknown;
		return Array.isArray(parsed) ? (parsed as Json) : [];
	} catch {
		return [];
	}
}

/** Ronde yang masih menerima kandidat, atau `null` untuk cerita solo dan ronde yang sudah lewat. */
function writableRound(story: StoryData) {
	if (story.mode !== 'collab' || story.status !== 'active') return null;
	const round = openRound(story);
	return round && !round.pick_until ? round : null;
}

export const load: PageServerLoad = async ({ locals, params }) => {
	const back = resolve('/cerita/[slug]', { slug: params.slug });
	if (!locals.viewer) redirect(303, `/masuk?next=${encodeURIComponent(`${back}/tulis`)}`);
	const story = await loadStory(locals.supabase, params.slug);
	const round = writableRound(story);
	if (!round && !canAppend(story, locals.viewer.id)) redirect(303, back);
	let revising: { previousBody: string; reasonLabel: string; reasonText: string } | null = null;
	if (round) {
		// Satu kandidat aktif per ronde; kandidat yang gugur (WP-09) boleh direvisi & dikirim ulang.
		// Gerbang membaca: yang belum selesai membaca kembali ke tab Ronde.
		const [{ data: mine }, gate] = await Promise.all([
			locals.supabase!.rpc('my_candidate_ids', { p_round_id: round.id }),
			loadGate(locals.supabase!, story.id)
		]);
		if (gate?.remaining) redirect(303, `${back}?tab=ronde`);
		if (mine?.length) {
			const { data: myCands } = await locals
				.supabase!.from('candidates')
				.select('id, body, status, objections(reason_key, reason_text, status)')
				.in('id', mine)
				.order('created_at', { ascending: false });
			if ((myCands ?? []).some((c) => c.status === 'active')) {
				redirect(303, `${back}?tab=ronde`);
			}
			const disq = (myCands ?? []).find((c) => c.status === 'disqualified');
			if (disq) {
				const validObj = (disq.objections ?? []).find((o) => o.status === 'valid');
				revising = {
					previousBody: disq.body,
					reasonLabel: validObj ? objectionReasonLabel(validObj.reason_key) : 'Keberatan sah',
					reasonText: validObj?.reason_text ?? 'Kandidat sebelumnya didiskualifikasi.'
				};
			}
		}
	}

	const currentChapter = story.chapters[0]?.number ?? 1;
	const [{ data: last }, writableThreads] = await Promise.all([
		locals
			.supabase!.from('paragraphs')
			.select('body')
			.eq('story_id', story.id)
			.eq('idx', story.paragraph_count)
			.maybeSingle(),
		loadWritableThreads(
			locals.supabase!,
			story.id,
			story.paragraph_count,
			currentChapter,
			locals.viewer.id
		)
	]);

	return {
		story: { slug: story.slug, title: story.title, mode: story.mode as 'solo' | 'collab' },
		round: round && {
			number: round.number,
			timeLeft: timeLeft(round.closes_at, new Date()),
			constraintKey: round.constraint_key,
			constraint: constraintLabel(round.constraint_key),
			holder: round.holder?.username ?? null
		},
		threads: writableThreads,
		revising,
		next: story.paragraph_count + 1,
		// Ujung paragraf sebelumnya sebagai pengingat.
		previous: last ? [...last.body].slice(-240).join('') : null
	};
};

export const actions: Actions = {
	default: async ({ request, locals, params }) => {
		if (!locals.viewer || !locals.supabase) redirect(303, '/masuk');
		const form = await request.formData();
		const body = formText(form, 'body');
		const story = await loadStory(locals.supabase, params.slug);

		const process = parseProcess(formText(form, 'process')) as never;
		const threadClaims = parseThreadClaims(formText(form, 'thread_claims'));
		const back = resolve('/cerita/[slug]', { slug: params.slug });

		if (story.mode === 'collab') {
			const round = writableRound(story);
			if (!round) return fail(400, { body, error: storyErrorMessage('round_closed') });
			const { error } = await locals.supabase.rpc('submit_candidate', {
				p_round_id: round.id,
				p_body: body,
				p_process: process,
				p_thread_claims: threadClaims
			});
			if (error) return fail(400, { body, error: storyErrorMessage(error.message) });
			redirect(303, `${back}?tab=ronde`);
		}

		// Pemilik, mode, panjang, dan rate limit diperiksa di dalam fungsi.
		const { data, error } = await locals.supabase.rpc('append_solo_paragraph', {
			p_story_id: story.id,
			p_body: body,
			p_process: process,
			p_thread_claims: threadClaims
		});
		if (error) return fail(400, { body, error: storyErrorMessage(error.message) });

		redirect(303, `${back}?bab=${data[0].chapter_number}#p-${data[0].paragraph_idx}`);
	}
};
