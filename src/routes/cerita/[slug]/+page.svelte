<script lang="ts">
	import { resolve } from '$app/paths';
	import { Button, Pill, Tabs } from '#lib/components/index.ts';
	import { modeLabel } from '#lib/story/format.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let tab = $state<'narasi'>('narasi');
	const base = $derived(resolve('/cerita/[slug]', { slug: data.story.slug }));
</script>

<svelte:head>
	<title>{data.story.title} · Naratia</title>
	<meta name="description" content="{data.story.genre} · {data.story.title} di Naratia" />
</svelte:head>

<div class="story">
	<header class="head">
		<h1>{data.story.title}</h1>
		<p class="meta">
			{data.story.genre} · {modeLabel(data.story.mode)} · {data.story.paragraphCount} paragraf
		</p>
		<p class="license">Lisensi: {data.story.license}</p>
	</header>

	<Tabs items={[{ value: 'narasi', label: 'Narasi' }]} bind:value={tab} label="Bagian cerita">
		{#snippet panel()}
			{#if data.chapter > 1}
				<Button size="sm" href="{base}?bab={data.chapter - 1}">← Bab {data.chapter - 1}</Button>
			{/if}

			<h2 class="divider">Bab {data.chapter}</h2>

			{#each data.paragraphs as p (p.id)}
				<article class="para" id="p-{p.idx}">
					<p class="pmeta">
						<span class="pn">¶{p.idx}</span>
						<span class="by">{p.author}</span>
						<time datetime={p.createdAt}>{p.ago}</time>
						{#if p.mine}<Pill tone="ok">tulisanmu</Pill>{/if}
					</p>
					<p class="text">{p.body}</p>
					{#if p.process}<p class="proc">{p.process}</p>{/if}
				</article>
			{:else}
				<p class="empty">Bab ini belum punya paragraf.</p>
			{/each}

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
			{:else if data.story.mode === 'collab'}
				<p class="empty">Mengirim kandidat untuk ronde segera hadir.</p>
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
	/* Baru satu tab. Selebar satu dari tiga (Threads dan Ronde menyusul) supaya tidak seperti tombol. */
	.story :global([role='tablist']) {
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
	.para {
		display: flex;
		flex-direction: column;
		gap: 6px;
		/* Tidak tertutup app bar saat dibuka lewat #p-N. */
		scroll-margin-top: 80px;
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
	.text {
		font: 17px/1.7 var(--f-story);
		overflow-wrap: anywhere;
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
</style>
