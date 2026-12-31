<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import {
		Button,
		EstafetSheet,
		Narrative,
		Pill,
		RoundPanel,
		Tabs,
		ThreadsPanel
	} from '#lib/components/index.ts';
	import { modeLabel } from '#lib/story/format.ts';
	import type { PageProps } from './$types';

	type Tab = PageProps['data']['tab'];

	let { data, form }: PageProps = $props();

	// Tab mengikuti URL, dan langsung berpindah saat diketuk sambil isinya dimuat.
	let tab = $derived<Tab>(data.tab);
	let estafetOpen = $state(false);

	const secondTabLabel = $derived(
		data.votingChapterNumber
			? `Voting bab ${data.votingChapterNumber}`
			: data.roundNumber
				? `Ronde ${data.roundNumber}`
				: 'Ronde'
	);
	const tabs = $derived([
		{ value: 'narasi' as const, label: 'Narasi' },
		{ value: 'threads' as const, label: 'Threads', count: data.openThreadCount },
		...(data.story.mode === 'collab' ? [{ value: 'ronde' as const, label: secondTabLabel }] : [])
	]);
	const base = $derived(resolve('/cerita/[slug]', { slug: data.story.slug }));

	function onchange(value: Tab) {
		const query = value === 'narasi' ? '' : `?tab=${value}`;
		// Path sudah lewat resolve(); aturan lint tidak mengenali template string.
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		void goto(`${base}${query}`, {
			reset: false,
			replace: true
		});
	}
</script>

<svelte:head>
	<title>{data.story.title} · Naratia</title>
	<meta name="description" content="{data.story.genre} · {data.story.title} di Naratia" />
</svelte:head>

<div class="story" class:single={tabs.length === 1}>
	<header class="head">
		<div class="title-row">
			<h1>{data.story.title}</h1>
			{#if data.story.status === 'sleeping'}
				<Pill tone="warn">Tidur</Pill>
			{:else if data.story.status === 'ended'}
				<Pill tone="ok">Tamat</Pill>
			{/if}
		</div>
		<p class="meta">
			{data.story.genre} · {modeLabel(data.story.mode)} · {data.story.paragraphCount} paragraf
		</p>
		<p class="license">Lisensi: {data.story.license}</p>
	</header>

	{#if data.story.status === 'sleeping'}
		<p class="status-banner warn">
			Cerita ini sedang tidur karena beberapa ronde berturut-turut tidak ada kandidat. Narasinya
			tetap bisa dibaca.
		</p>
	{:else if data.story.status === 'ended'}
		<p class="status-banner ok">
			Cerita ini sudah tamat lewat voting akhir bab, jadi tidak ada ronde baru.
		</p>
	{/if}

	<Tabs items={tabs} bind:value={tab} label="Bagian cerita" {onchange}>
		{#snippet panel(value: Tab)}
			{#if data.estafet}
				<button type="button" class="ebanner" onclick={() => (estafetOpen = true)}>
					<b>Kamu pemegang estafet ronde {data.estafet.roundNumber}</b>
					<span>Atur durasi dan constraint ronde berikutnya →</span>
				</button>
			{/if}

			{#if value !== data.tab}
				<p class="empty" role="status">Memuat…</p>
			{:else if data.threads}
				<ThreadsPanel
					slug={data.story.slug}
					mode={data.story.mode}
					status={data.story.status}
					signedIn={Boolean(data.viewer)}
					threads={data.threads}
					error={form && 'threadError' in form ? form.threadError : null}
				/>
			{:else if data.round}
				<RoundPanel
					slug={data.story.slug}
					next={data.story.paragraphCount + 1}
					status={data.story.status}
					signedIn={Boolean(data.viewer)}
					round={data.round}
					gate={data.gate}
					error={form && 'error' in form ? form.error : null}
					objectionError={form && 'objectionError' in form ? form.objectionError : null}
				/>
			{:else}
				{#if data.chapter > 1}
					<Button size="sm" href="{base}?bab={data.chapter - 1}">← Bab {data.chapter - 1}</Button>
				{/if}

				<h2 class="divider">Bab {data.chapter}</h2>

				<Narrative
					slug={data.story.slug}
					paragraphs={data.paragraphs}
					gate={data.gate}
					{base}
					reader={Boolean(data.viewer)}
					error={form && 'error' in form ? form.error : null}
					objectionError={form && 'objectionError' in form ? form.objectionError : null}
				/>

				{#if data.story.status === 'ended' && data.chapter === data.latest}
					<div class="tamat" aria-label="Cerita tamat">
						<span class="tamat-badge">Tamat</span>
						<p>
							Cerita ini berakhir di Bab {data.latest}.
							{#if data.endedSummary}
								Hasil voting akhir bab: {data.endedSummary.endVotes} pilih tamat,
								{data.endedSummary.continueVotes} pilih lanjut.
							{/if}
						</p>
					</div>
				{/if}

				{#if data.chapter < data.latest}
					<Button size="sm" href="{base}?bab={data.chapter + 1}">Bab {data.chapter + 1} →</Button>
				{/if}

				{#if data.canAppend}
					<Button
						variant="primary"
						block
						href={resolve('/cerita/[slug]/tulis', { slug: data.story.slug })}
					>
						Tulis ¶{data.story.paragraphCount + 1}
					</Button>
				{:else if data.votingChapterNumber}
					<Button variant="primary" block href="{base}?tab=ronde">
						Ikut voting akhir Bab {data.votingChapterNumber}
					</Button>
				{:else if data.roundNumber}
					<Button variant="primary" block href="{base}?tab=ronde">
						Ke ronde {data.roundNumber}
					</Button>
				{/if}
			{/if}
		{/snippet}
	</Tabs>
</div>

{#if data.estafet}
	<EstafetSheet
		bind:open={estafetOpen}
		roundId={data.estafet.roundId}
		roundNumber={data.estafet.roundNumber}
		tab={data.tab}
		initialPreset={data.estafet.preset}
		acceptedParagraphs={data.estafet.acceptedParagraphs}
		requiredParagraphs={data.estafet.requiredParagraphs}
		error={form && 'estafetError' in form ? form.estafetError : null}
	/>
{/if}

<style>
	.story {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	/* Cerita solo hanya punya satu tab. Dipersempit supaya tidak seperti tombol. */
	.single :global([role='tablist']) {
		align-self: flex-start;
		width: 34%;
		min-width: 120px;
	}
	.head {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.title-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px 10px;
	}
	h1 {
		font-size: 30px;
		font-weight: 800;
		letter-spacing: -0.04em;
		line-height: 1.08;
		overflow-wrap: anywhere;
	}
	.meta {
		font-size: 13.5px;
		font-weight: 700;
		color: var(--muted);
	}
	.license {
		font-size: 12px;
		color: var(--muted);
	}
	.status-banner {
		padding: 10px 12px;
		border-radius: var(--r);
		border: var(--b-thin);
		font-size: 13px;
		font-weight: 600;
	}
	.status-banner.warn {
		background: var(--warn-soft);
		color: var(--warn);
	}
	.status-banner.ok {
		background: var(--ok-soft);
		color: var(--ok);
	}
	.ebanner {
		display: flex;
		flex-direction: column;
		gap: 2px;
		width: 100%;
		min-height: var(--tap);
		padding: 12px 14px;
		border-radius: var(--r);
		background: var(--tinta);
		color: var(--on-tinta);
		border: var(--b);
		box-shadow: var(--sh);
		font-size: 14px;
		font-weight: 600;
	}
	.ebanner b {
		font-weight: 800;
	}
	.ebanner span {
		font-size: 13px;
		opacity: 0.92;
	}
	.ebanner:active {
		transform: translate(2px, 2px);
		box-shadow: none;
	}
	.divider {
		display: flex;
		align-items: center;
		gap: 12px;
		font-size: 12px;
		font-weight: 800;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--muted);
	}
	.divider::before,
	.divider::after {
		content: '';
		flex: 1;
		border-top: var(--b-thin);
	}
	.tamat {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
		padding: 16px;
		border-radius: var(--r-l);
		border: var(--b);
		background: var(--ok-soft);
		text-align: center;
		font-size: 13.5px;
		font-weight: 600;
	}
	.tamat-badge {
		padding: 2px 12px;
		border-radius: 999px;
		border: var(--b-thin);
		background: var(--hi);
		color: var(--on-hi);
		font-size: 13px;
		font-weight: 800;
		letter-spacing: 0.06em;
		text-transform: uppercase;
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
</style>
