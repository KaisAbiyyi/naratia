<script lang="ts">
	import { invalidate } from '$app/navigation';
	import { ECONOMY } from '#lib/game/economy.ts';
	import { saveCard } from '#lib/reading/cards.ts';
	import { noCopy } from '#lib/reading/no-copy.ts';
	import { ReadRecorder } from '#lib/reading/recorder.svelte.ts';
	import { segmentsOf, type Range } from '#lib/reading/segments.ts';
	import { selectionToQuote } from '#lib/reading/selection.ts';
	import { splitSentences } from '#lib/reading/sentences.ts';
	import type { ObjectionView } from '#lib/server/continuity.ts';
	import type { Gate } from '#lib/server/reading.ts';
	import { toast } from '#lib/toast.svelte.ts';
	import Button from './Button.svelte';
	import ObjectionBox from './ObjectionBox.svelte';
	import ObjectionSheet from './ObjectionSheet.svelte';
	import Pill from './Pill.svelte';
	import Sheet from './Sheet.svelte';

	interface Paragraph {
		id: string;
		idx: number;
		body: string;
		author: string;
		mine: boolean;
		wound?: boolean;
		read: boolean;
		cards: (Range & { id: string })[];
		threads?: Range[];
		objections?: ObjectionView[];
		createdAt: string;
		ago: string;
		process: string | null;
	}

	interface Props {
		slug: string;
		paragraphs: Paragraph[];
		gate: (Gate & { next: { idx: number; chapter: number } | null }) | null;
		/** Path halaman cerita. */
		base: string;
		/** Sudah masuk: bacaan dicatat dan kartu bisa disimpan. */
		reader: boolean;
		error?: string | null;
		objectionError?: string | null;
	}

	let {
		slug,
		paragraphs,
		gate,
		base,
		reader,
		error = null,
		objectionError = null
	}: Props = $props();

	let defendOpen = $state(false);
	let defendTarget = $state<ObjectionView | null>(null);
	const threadsHref = $derived(`${base}?tab=threads`);

	function openDefend(ob: ObjectionView) {
		defendTarget = ob;
		defendOpen = true;
	}

	const recorder = new ReadRecorder(() => {
		// Perbarui chip tinta di header saat paragraf baru selesai dibaca.
		void invalidate('naratia:tinta');
		// Bab ini selesai tapi masih ada sisa: minta server menunjukkan paragraf berikutnya.
		if (paragraphs.every((p) => !isUnread(p)) && read < total) void invalidate('naratia:baca');
	});
	$effect(() => (reader ? recorder.start() : undefined));

	const isUnread = (p: Paragraph) => reader && !p.read && !recorder.accepted.has(p.id);

	const total = $derived(gate?.total ?? 0);
	const read = $derived(
		Math.min(
			total,
			(gate?.read ?? 0) + paragraphs.filter((p) => !p.read && recorder.accepted.has(p.id)).length
		)
	);

	/** Kartu yang disimpan sejak data terakhir dimuat. Kosong lagi begitu `paragraphs` diperbarui. */
	let added = $derived.by((): Record<string, (Range & { id: string })[]> => {
		void paragraphs;
		return {};
	});
	/** Kutipan yang sedang dikirim. Per kutipan, supaya kartu lain tetap bisa disimpan sambil menunggu. */
	let saving: string[] = [];

	const rendered = $derived(
		paragraphs.map((p) => {
			const sentences = splitSentences(p.body);
			const cards = [...p.cards, ...(added[p.id] ?? [])];
			return {
				...p,
				sentences,
				cards,
				segments: segmentsOf(p.body, sentences, cards, p.threads ?? [])
			};
		})
	);
	type Rendered = (typeof rendered)[number];

	const hasCard = (p: Rendered, r: Range) =>
		p.cards.some((c) => c.start === r.start && c.end === r.end);

	async function save(p: Rendered, range: Range) {
		if (!reader) return toast.show('Masuk dulu untuk menyimpan kartu kutipan.');
		if (hasCard(p, range)) return toast.show('Bagian ini sudah ada di kartumu.');
		const key = `${p.id}:${range.start}:${range.end}`;
		if (saving.includes(key)) return;
		saving = [...saving, key];
		try {
			const card = await saveCard(p.id, range);
			added = { ...added, [p.id]: [...(added[p.id] ?? []), card] };
			toast.show(`Kartu tersimpan dari ¶${p.idx} · nilai ${card.value}.`);
			await invalidate('naratia:kartu');
		} catch (e) {
			toast.show((e as Error).message);
		} finally {
			saving = saving.filter((k) => k !== key);
		}
	}

	function onSentenceClick(p: Rendered, index: number) {
		// Klik di akhir menyeleksi teks bukan ketukan kalimat.
		if (!document.getSelection()?.isCollapsed) return;
		void save(p, p.sentences[index]);
	}

	/** Seleksi teks di desktop, menunggu tombol "Simpan kutipan". */
	let picked = $state<{ p: Rendered; range: Range } | null>(null);

	function onselectionchange() {
		picked = null;
		const selection = document.getSelection();
		if (!selection || selection.isCollapsed || selection.rangeCount === 0) return;
		const range = selection.getRangeAt(0);
		const host = (range.startContainer.parentElement ?? null)?.closest<HTMLElement>('[data-quote]');
		if (!host?.contains(range.endContainer)) return;
		const p = rendered.find((x) => x.id === host.dataset.quote);
		if (!p) return;
		const before = range.cloneRange();
		before.selectNodeContents(host);
		before.setEnd(range.startContainer, range.startOffset);
		const start = before.toString().length;
		const quote = selectionToQuote(p.body, start, start + range.toString().length);
		if (quote) picked = { p, range: { start: quote.start, end: quote.end } };
	}

	function savePicked() {
		if (!picked) return;
		const { p, range } = picked;
		document.getSelection()?.removeAllRanges();
		void save(p, range);
	}

	/** Jalur keyboard dan pembaca layar: daftar kalimat satu paragraf di dalam sheet. */
	let sheetFor = $state<string | null>(null);
	const sheetParagraph = $derived(rendered.find((p) => p.id === sheetFor));
</script>

<svelte:document {onselectionchange} />

{#if gate && read < total}
	<div class="readbar">
		<div class="row">
			<span aria-live="polite">{read}/{total} paragraf terbaca</span>
			<progress value={read} max={total} aria-label="Kemajuan membaca"></progress>
		</div>
		{#if gate.next}
			<!-- base sudah lewat resolve(). -->
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
			<a href="{base}?bab={gate.next.chapter}#p-{gate.next.idx}">
				Lanjut ke ¶{gate.next.idx} yang belum terbaca →
			</a>
		{/if}
	</div>
{/if}

{#if error}<p class="nar-err" role="alert">{error}</p>{/if}
{#if objectionError && !defendOpen}<p class="nar-err" role="alert">{objectionError}</p>{/if}

{#each rendered as p (p.id)}
	{@const unread = isUnread(p)}
	{@const hasDispute = (p.objections ?? []).some((o) => o.status === 'dispute')}
	<article
		class="para"
		class:unread
		class:wounded={Boolean(p.wound)}
		id="p-{p.idx}"
		aria-label="Paragraf {p.idx}"
		{@attach unread && recorder.watch(p.id, p.body)}
	>
		<p class="pmeta">
			<span class="pn">¶{p.idx}</span>
			<span class="by">{p.author}</span>
			<time datetime={p.createdAt}>{p.ago}</time>
			{#if unread}<span class="new">baru</span>{/if}
			{#if p.mine}<Pill tone="ok">tulisanmu</Pill>{/if}
			{#if p.wound}<span class="wound-tag">Luka kontinuitas</span>{/if}
			{#if hasDispute}<Pill tone="warn">Sengketa</Pill>{/if}
			{#if reader}
				<button type="button" class="quote" onclick={() => (sheetFor = p.id)}>
					Kutip kalimat dari ¶{p.idx}
				</button>
			{/if}
		</p>
		<!-- Ketukan hanya jalan pintas; keyboard dan pembaca layar memakai tombol "Kutip kalimat". -->
		<!-- prettier-ignore -->
		<p class="text" data-quote={p.id} {@attach noCopy}>{#each p.segments as s, i (i)}{#if s.sentence === null}<span class:carded={s.carded} class:threaded={s.threaded}>{s.text}</span>{:else}<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions --><span class="sn" class:carded={s.carded} class:threaded={s.threaded} onclick={() => onSentenceClick(p, s.sentence!)}>{s.text}</span>{/if}{/each}</p>
		{#if p.process}<p class="proc">{p.process}</p>{/if}
		{#if p.wound}
			<p class="wound-banner">
				Paragraf ini punya luka kontinuitas.
				<!-- threadsHref sudah lewat resolve(). -->
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
				<a href={threadsHref}>
					Tambal lewat thread plot hole (+{ECONOMY.plotHoleCloseBonus} tinta) →
				</a>
			</p>
		{/if}
		{#if p.objections && p.objections.length > 0}
			{#each p.objections as ob (ob.id)}
				<ObjectionBox
					objection={ob}
					context="narrative"
					signedIn={reader}
					{threadsHref}
					ondefend={openDefend}
				/>
			{/each}
		{/if}
	</article>
{:else}
	<p class="empty">Bab ini belum punya paragraf.</p>
{/each}

{#if picked}
	<div class="pick">
		<!-- mousedown dicegah supaya seleksi tidak hilang sebelum disimpan. -->
		<Button
			variant="highlight"
			onmousedown={(e: MouseEvent) => e.preventDefault()}
			onclick={savePicked}
		>
			Simpan kutipan
		</Button>
	</div>
{/if}

<Sheet
	bind:open={
		() => sheetFor !== null,
		(open) => {
			if (!open) sheetFor = null;
		}
	}
	title="Kutip dari ¶{sheetParagraph?.idx ?? ''}"
>
	{#if sheetParagraph}
		<p class="muted">Pilih satu kalimat untuk disimpan sebagai kartu.</p>
		{#each sheetParagraph.sentences as s (s.start)}
			{@const done = hasCard(sheetParagraph, s)}
			<button
				type="button"
				class="choice"
				class:done
				disabled={done}
				onclick={() => {
					const p = sheetParagraph;
					sheetFor = null;
					void save(p, s);
				}}
			>
				{s.text}
			</button>
		{/each}
	{/if}
</Sheet>

{#if reader}
	<ObjectionSheet
		bind:open={defendOpen}
		{slug}
		context="narrative"
		mode="defend"
		objection={defendTarget}
		error={objectionError}
	/>
{/if}

<style>
	.readbar {
		/* Menempel di bawah app bar supaya kemajuan terlihat selama membaca. */
		position: sticky;
		top: calc(66px + env(safe-area-inset-top, 0px));
		z-index: 5;
		padding: 8px 0;
		background: var(--bg);
		display: flex;
		flex-direction: column;
		font-size: 12.5px;
		font-weight: 700;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}
	.row {
		display: grid;
		grid-template-columns: auto 1fr;
		align-items: center;
		gap: 10px;
	}
	progress {
		appearance: none;
		width: 100%;
		height: 12px;
		border: var(--b-thin);
		border-radius: 6px;
		background: var(--surface);
		overflow: hidden;
	}
	progress::-webkit-progress-bar {
		background: var(--surface);
	}
	progress::-webkit-progress-value {
		background: var(--tinta);
		transition: inline-size 0.3s;
	}
	progress::-moz-progress-bar {
		background: var(--tinta);
	}
	.readbar a {
		display: inline-flex;
		align-items: center;
		min-height: var(--tap);
		color: var(--ink);
	}
	.para {
		display: flex;
		flex-direction: column;
		gap: 6px;
		/* Tidak tertutup app bar saat dibuka lewat #p-N. */
		scroll-margin-top: 112px;
		padding-bottom: 6px;
	}
	.pmeta {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 4px 10px;
		font-size: 12.5px;
		font-weight: 600;
		color: var(--muted);
	}
	.pn {
		padding: 0 7px;
		border-radius: 6px;
		border: var(--b-thin);
		background: var(--hi);
		color: var(--on-hi);
		font-weight: 800;
		font-variant-numeric: tabular-nums;
	}
	.by {
		color: var(--ink);
		font-weight: 800;
	}
	.new {
		padding: 0 7px;
		border-radius: 999px;
		background: var(--tinta);
		color: var(--on-tinta);
		font-size: 11px;
		font-weight: 800;
		letter-spacing: 0.04em;
		text-transform: uppercase;
	}
	/* Hanya terlihat saat difokus keyboard; pembaca layar selalu menemukannya. */
	.quote:not(:focus-visible) {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	.quote {
		min-height: var(--tap);
		padding: 0 10px;
		color: var(--ink);
		font-weight: 800;
	}
	.text {
		font: 17px/1.7 var(--f-story);
		overflow-wrap: anywhere;
		white-space: pre-line;
	}
	.sn {
		cursor: pointer;
		border-radius: 3px;
	}
	.carded {
		background: var(--hi-mark);
		box-decoration-break: clone;
		-webkit-box-decoration-break: clone;
	}
	.threaded {
		background: var(--pink-mark);
		border-radius: 3px;
		box-decoration-break: clone;
		-webkit-box-decoration-break: clone;
	}
	.carded.threaded {
		background: linear-gradient(180deg, var(--hi-mark) 0 54%, var(--pink-mark) 54% 100%);
		box-shadow: inset 0 -2px 0 var(--benang);
	}
	@media (hover: hover) {
		.sn:not(.carded):not(.threaded):hover {
			background: var(--sunk);
		}
	}
	/* Di HP, tekan lama tidak memunculkan menu salin; kalimat cukup diketuk. */
	@media (pointer: coarse) {
		.text {
			user-select: none;
			-webkit-user-select: none;
			-webkit-touch-callout: none;
		}
	}
	.proc {
		align-self: flex-start;
		padding: 2px 9px;
		border-radius: 999px;
		background: var(--sunk);
		border: 1.5px solid var(--line);
		font-size: 12px;
		font-weight: 700;
		color: var(--muted);
	}
	.empty {
		padding: 14px 16px;
		border-radius: var(--r-l);
		border: var(--b);
		border-style: dashed;
		background: var(--sunk);
		color: var(--muted);
		font-weight: 600;
	}
	.pick {
		position: fixed;
		inset: auto 0 calc(18px + env(safe-area-inset-bottom, 0px));
		z-index: 40;
		display: flex;
		justify-content: center;
		pointer-events: none;
	}
	.pick > :global(*) {
		pointer-events: auto;
	}
	.choice {
		min-height: var(--tap);
		padding: 10px 12px;
		border-radius: var(--r);
		border: var(--b-thin);
		background: var(--surface);
		font: 15px/1.6 var(--f-story);
	}
	.done {
		background: var(--hi-mark);
		cursor: default;
	}
	.nar-err {
		padding: 10px 12px;
		border-radius: var(--r);
		border: var(--b-thin);
		background: var(--benang-soft);
		color: var(--benang);
		font-size: 13px;
		font-weight: 700;
	}
	.para.wounded {
		border-left: 5px solid var(--benang);
		padding-left: 12px;
	}
	.wound-tag {
		padding: 1px 8px;
		border-radius: 999px;
		border: var(--b-thin);
		background: var(--benang-soft);
		color: var(--benang);
		font-size: 11.5px;
		font-weight: 800;
	}
	.wound-banner {
		margin: 0;
		padding: 8px 11px;
		border-radius: var(--r-s);
		border: var(--b-thin);
		background: var(--benang-soft);
		color: var(--benang);
		font-size: 13px;
		font-weight: 700;
	}
	.wound-banner a {
		color: var(--ink);
		font-weight: 800;
		text-decoration: underline;
		text-underline-offset: 3px;
	}
</style>
