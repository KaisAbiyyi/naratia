<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { ECONOMY } from '#lib/game/economy.ts';
	import { noCopy } from '#lib/reading/no-copy.ts';
	import type { ObjectionView } from '#lib/server/continuity.ts';
	import type { Gate } from '#lib/server/reading.ts';
	import type { RoundTab } from '#lib/server/round.ts';
	import Button from './Button.svelte';
	import ChapterVotePanel from './ChapterVotePanel.svelte';
	import Icon from './Icon.svelte';
	import ObjectionBox from './ObjectionBox.svelte';
	import ObjectionSheet from './ObjectionSheet.svelte';
	import Pill from './Pill.svelte';
	import RoundResult from './RoundResult.svelte';

	interface Props {
		slug: string;
		/** Nomor paragraf yang sedang diperebutkan. */
		next: number;
		status: string;
		signedIn: boolean;
		round: RoundTab;
		/** Kemajuan membaca, `null` untuk tamu. */
		gate: (Gate & { next: { idx: number; chapter: number } | null }) | null;
		error?: string | null;
		objectionError?: string | null;
	}

	let {
		slug,
		next,
		status,
		signedIn,
		round,
		gate,
		error = null,
		objectionError = null
	}: Props = $props();

	const current = $derived(round.current);
	const base = $derived(resolve('/cerita/[slug]', { slug }));
	const threadsHref = $derived(`${base}?tab=threads`);
	const writeHref = $derived(resolve('/cerita/[slug]/tulis', { slug }));
	const loginHref = $derived(
		`${resolve('/masuk')}?next=${encodeURIComponent(`${base}?tab=ronde`)}`
	);
	const picking = $derived(Boolean(current?.waitingPick && current.isHolder));
	const canVote = $derived(Boolean(signedIn && current && !current.waitingPick && !current.myVote));

	const locked = $derived(Boolean(gate && gate.remaining > 0));
	const progress = $derived(gate ? `${gate.read}/${gate.total}` : '');
	const readHref = $derived(
		gate?.next ? `${base}?bab=${gate.next.chapter}#p-${gate.next.idx}` : base
	);

	let busy = $state<string | null>(null);
	let sheetOpen = $state(false);
	let sheetMode = $state<'file' | 'defend'>('file');
	let sheetCandidate = $state<{ id: string; name: string; body: string } | null>(null);
	let sheetObjection = $state<ObjectionView | null>(null);

	function openFileSheet(c: { id: string; name: string; body: string }) {
		sheetMode = 'file';
		sheetCandidate = c;
		sheetObjection = null;
		sheetOpen = true;
	}

	function openDefendSheet(ob: ObjectionView) {
		sheetMode = 'defend';
		sheetCandidate = null;
		sheetObjection = ob;
		sheetOpen = true;
	}
</script>

{#if round.failed}
	<p class="note-box bad" role="alert">
		Sebagian isi ronde belum bisa dimuat. Muat ulang halaman ini.
	</p>
{/if}

{#if round.chapterVote}
	<ChapterVotePanel
		{slug}
		chapterId={round.chapterVote.id}
		chapterNumber={round.chapterVote.number}
		timeLeft={round.chapterVote.timeLeft}
		{signedIn}
		myChoice={round.chapterVote.myChoice}
		{gate}
		{error}
	/>
{:else if current}
	<section class="info" aria-label="Ronde {current.number}">
		<div class="row">
			<h2>Ronde {current.number}</h2>
			<span class="muted">menulis ¶{next}</span>
			<span class="due">
				{current.waitingPick ? 'waktu habis' : `ditutup ${current.timeLeft}`}
			</span>
		</div>
		<p>
			{#if current.holder}
				Pemegang estafet: <b>{current.isHolder ? 'kamu' : current.holder}</b> ·
			{/if}
			{current.preset}
		</p>
		{#if current.constraint}<Pill tone="warn">Constraint: {current.constraint}</Pill>{/if}
		{#if current.extension}<p class="muted">{current.extension}</p>{/if}
	</section>

	{#if current.waitingPick}
		<p class="note-box warn">
			{#if picking}
				Tidak ada yang memberi suara. Sebagai pemegang estafet, kamu yang memilih pemenangnya. Batas
				waktumu {current.timeLeft}.
			{:else}
				Tidak ada yang memberi suara, jadi {current.holder} memilih pemenangnya. Batas waktunya {current.timeLeft}.
			{/if}
		</p>
	{:else if !signedIn}
		<p class="note-box">Masuk dulu untuk memilih, mengajukan keberatan, atau mengirim kandidat.</p>
	{:else if locked}
		<div class="note-box warn gate">
			<p>
				{progress} paragraf terbaca. Baca sisanya untuk memilih dan menulis.
			</p>
			<Button size="sm" href={readHref}>Lanjut membaca</Button>
		</div>
	{:else if current.candidates.some((c) => c.status === 'active') && !current.myVote}
		<p class="note-box">
			Satu suara per ronde dan tidak bisa diganti. Penulis dan jumlah suara baru terlihat setelah
			ronde ditutup.
		</p>
	{/if}

	{#if error}<p class="note-box bad" role="alert">{error}</p>{/if}
	{#if objectionError && !sheetOpen}<p class="note-box bad" role="alert">{objectionError}</p>{/if}

	{#each current.candidates as c (c.id)}
		{@const chosen = current.myVote === c.id}
		{@const disqualified = c.status === 'disqualified'}
		{@const hasOpenObjection = c.objections.some((o) => o.status === 'open')}
		{@const alreadyObjectedByMe = c.objections.some((o) => o.isReporter)}
		{@const canObject =
			signedIn &&
			!current.waitingPick &&
			!disqualified &&
			!c.mine &&
			!hasOpenObjection &&
			!alreadyObjectedByMe}
		<article class="cand" class:mine={c.mine} class:out={disqualified} aria-label={c.name}>
			<header>
				<h3>{c.name}</h3>
				{#if c.mine}<Pill tone="ok">tulisanmu</Pill>{:else}
					<span class="muted">penulis disembunyikan</span>
				{/if}
				{#if disqualified}<Pill tone="warn">Gugur</Pill>{/if}
			</header>
			<p class="text" {@attach noCopy}>{c.body}</p>
			{#if c.process}<p class="proc">{c.process}</p>{/if}

			{#each c.objections as ob (ob.id)}
				<ObjectionBox
					objection={ob}
					context="round"
					{signedIn}
					{threadsHref}
					waitingPick={current.waitingPick}
					ondefend={openDefendSheet}
				/>
			{/each}

			{#if !disqualified}
				<div class="cact">
					{#if chosen}
						<p class="chosen"><Icon name="check" /> Pilihanmu</p>
					{:else if c.mine && !current.waitingPick}
						<p class="muted small">Kamu tidak bisa memilih tulisanmu sendiri.</p>
					{:else if picking || (canVote && !c.mine)}
						<form
							method="POST"
							action="?/{picking ? 'pemenang' : 'pilih'}&tab=ronde"
							use:enhance={() => {
								busy = c.id;
								return async ({ update }) => {
									await update();
									await invalidate('naratia:tinta');
									busy = null;
								};
							}}
						>
							<input type="hidden" name="ronde" value={current.id} />
							<input type="hidden" name="kandidat" value={c.id} />
							<Button
								type="submit"
								size="sm"
								disabled={busy !== null || (locked && !picking)}
								aria-label="{picking ? 'Jadikan pemenang' : 'Pilih'} {c.name}"
							>
								{#if busy === c.id}Menyimpan…{:else if picking}Jadikan pemenang{:else if locked}
									<Icon name="lock" /> Pilih · {progress}{:else}Pilih{/if}
							</Button>
						</form>
					{/if}

					{#if canObject}
						<Button
							type="button"
							size="sm"
							onclick={() => openFileSheet({ id: c.id, name: c.name, body: c.body })}
							aria-label="Ajukan keberatan untuk {c.name}"
						>
							Keberatan
						</Button>
					{/if}
				</div>
			{:else if c.mine && current.canRevise}
				<p class="muted small">
					Kandidat ini didiskualifikasi dan tidak mendapat pengembalian tinta. Kamu masih bisa
					merevisi dan mengirim ulang selama ronde berjalan.
				</p>
			{/if}
		</article>
	{:else}
		<p class="note-box empty">Belum ada kandidat. Paragrafmu bisa jadi yang pertama.</p>
	{/each}

	{#if !current.waitingPick}
		{#if !signedIn}
			<Button variant="primary" block href={loginHref}>Masuk untuk ikut ronde</Button>
		{:else if current.submitted}
			<p class="muted small">
				Kandidatmu sudah masuk. Hasilnya muncul di sini setelah ronde ditutup.
			</p>
		{:else if current.canRevise}
			{#if locked}
				<Button variant="primary" block disabled>
					<Icon name="lock" /> Revisi &amp; kirim ulang · {progress}
				</Button>
			{:else}
				<Button variant="primary" block href={writeHref}>
					Revisi &amp; kirim ulang · −{ECONOMY.candidateSubmitCost} tinta
				</Button>
			{/if}
		{:else if locked}
			<Button variant="primary" block disabled>
				<Icon name="lock" /> Tulis lanjutan · {progress}
			</Button>
		{:else}
			<Button variant="primary" block href={writeHref}>Tulis lanjutan</Button>
		{/if}
	{/if}
{:else}
	<p class="note-box empty">
		{#if status === 'sleeping'}
			Cerita ini sedang tidur karena beberapa ronde berturut-turut tidak ada kandidat.
		{:else if status === 'ended'}
			Cerita ini sudah tamat, jadi tidak ada ronde baru.
		{:else}
			Belum ada ronde yang terbuka.
		{/if}
	</p>
{/if}

{#if round.last}
	<RoundResult
		last={round.last}
		narrativeHref="{base}{round.last.paragraph ? `#p-${round.last.paragraph}` : ''}"
	/>
{/if}

{#if signedIn && current}
	<ObjectionSheet
		bind:open={sheetOpen}
		{slug}
		context="round"
		mode={sheetMode}
		candidate={sheetCandidate}
		objection={sheetObjection}
		error={objectionError}
	/>
{/if}

<style>
	h2,
	h3 {
		font-size: 16px;
		font-weight: 800;
	}
	.info {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 6px;
		padding: 14px;
		border-radius: var(--r-l);
		border: var(--b);
		background: var(--sunk);
		font-size: 13.5px;
	}
	.row {
		width: 100%;
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 2px 8px;
	}
	.due {
		margin-left: auto;
		font-weight: 800;
	}
	.note-box {
		padding: 10px 12px;
		border-radius: var(--r);
		border: var(--b-thin);
		background: var(--surface);
		font-size: 13px;
		font-weight: 600;
	}
	.warn {
		background: var(--warn-soft);
		color: var(--warn);
	}
	.gate {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 10px;
	}
	.bad {
		background: var(--benang-soft);
		color: var(--benang);
	}
	.empty {
		border-style: dashed;
		background: var(--sunk);
		color: var(--muted);
		padding: 14px 16px;
	}
	.cand {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 9px;
		padding: 14px;
		border-radius: var(--r-l);
		border: var(--b);
		background: var(--surface);
		box-shadow: var(--sh-l);
	}
	.cand.mine {
		background: var(--ok-soft);
	}
	.cand.out {
		opacity: 0.72;
		box-shadow: none;
		border-style: dashed;
	}
	header {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px 10px;
		font-size: 12.5px;
	}
	.text {
		font: 16px/1.65 var(--f-story);
		overflow-wrap: anywhere;
	}
	.proc {
		padding: 2px 9px;
		border-radius: 999px;
		background: var(--sunk);
		border: 1.5px solid var(--line);
		font-size: 12px;
		font-weight: 700;
		color: var(--muted);
	}
	.cact {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px;
	}
	.chosen {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: var(--tap);
		padding: 0 13px;
		border-radius: var(--r);
		border: var(--b);
		background: var(--hi);
		color: var(--on-hi);
		font-size: 14px;
		font-weight: 800;
	}
	.small {
		font-size: 13px;
	}
</style>
