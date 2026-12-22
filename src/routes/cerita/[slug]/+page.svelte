<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { Button, Narrative, RoundPanel, Tabs } from '#lib/components/index.ts';
	import { modeLabel } from '#lib/story/format.ts';
	import type { PageProps } from './$types';

	type Tab = PageProps['data']['tab'];

	let { data, form }: PageProps = $props();

	// Tab mengikuti URL, dan langsung berpindah saat diketuk sambil isinya dimuat.
	let tab = $derived<Tab>(data.tab);
	const tabs = $derived([
		{ value: 'narasi' as const, label: 'Narasi' },
		...(data.story.mode === 'collab'
			? [
					{
						value: 'ronde' as const,
						label: data.roundNumber ? `Ronde ${data.roundNumber}` : 'Ronde'
					}
				]
			: [])
	]);
	const base = $derived(resolve('/cerita/[slug]', { slug: data.story.slug }));

	function onchange(value: Tab) {
		// Path sudah lewat resolve(); aturan lint tidak mengenali template string.
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		void goto(value === 'ronde' ? `${base}?tab=ronde` : base, {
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
		<h1>{data.story.title}</h1>
		<p class="meta">
			{data.story.genre} · {modeLabel(data.story.mode)} · {data.story.paragraphCount} paragraf
		</p>
		<p class="license">Lisensi: {data.story.license}</p>
	</header>

	<Tabs items={tabs} bind:value={tab} label="Bagian cerita" {onchange}>
		{#snippet panel(value: Tab)}
			{#if value !== data.tab}
				<p class="empty" role="status">Memuat…</p>
			{:else if data.round}
				<RoundPanel
					slug={data.story.slug}
					next={data.story.paragraphCount + 1}
					status={data.story.status}
					signedIn={Boolean(data.viewer)}
					round={data.round}
					gate={data.gate}
					error={form && 'error' in form ? form.error : null}
				/>
			{:else}
				{#if data.chapter > 1}
					<Button size="sm" href="{base}?bab={data.chapter - 1}">← Bab {data.chapter - 1}</Button>
				{/if}

				<h2 class="divider">Bab {data.chapter}</h2>

				<Narrative
					paragraphs={data.paragraphs}
					gate={data.gate}
					{base}
					reader={Boolean(data.viewer)}
				/>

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
				{:else if data.roundNumber}
					<Button variant="primary" block href="{base}?tab=ronde">
						Ke ronde {data.roundNumber}
					</Button>
				{/if}
			{/if}
		{/snippet}
	</Tabs>
</div>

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
