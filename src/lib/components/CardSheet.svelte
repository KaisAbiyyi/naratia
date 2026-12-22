<script lang="ts">
	import { invalidate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { deleteCard, listCards, type CardItem } from '#lib/reading/cards.ts';
	import { noCopy } from '#lib/reading/no-copy.ts';
	import { toast } from '#lib/toast.svelte.ts';
	import Button from './Button.svelte';
	import Sheet from './Sheet.svelte';

	let { open = $bindable(false) }: { open: boolean } = $props();

	let cards = $state<CardItem[] | null>(null);
	let error = $state('');
	let busy = $state('');

	async function load() {
		error = '';
		try {
			cards = await listCards();
		} catch (e) {
			error = (e as Error).message;
		}
	}

	// Dimuat hanya saat dibuka, supaya halaman biasa tidak menanggung bebannya.
	$effect(() => {
		if (open) void load();
	});

	async function remove(card: CardItem) {
		busy = card.id;
		try {
			await deleteCard(card.id);
			cards = cards?.filter((c) => c.id !== card.id) ?? null;
			await Promise.all([invalidate('naratia:kartu'), invalidate('naratia:baca')]);
		} catch (e) {
			toast.show((e as Error).message);
		}
		busy = '';
	}
</script>

<Sheet bind:open title="Kartu kutipan">
	{#if error}
		<p role="alert">{error}</p>
		<Button size="sm" onclick={load}>Coba lagi</Button>
	{:else if !cards}
		<p class="muted" role="status">Memuat…</p>
	{:else}
		{#each cards as card (card.id)}
			<article>
				<blockquote {@attach noCopy}>{card.text}</blockquote>
				<p class="meta">
					<!-- eslint-disable svelte/no-navigation-without-resolve -- path sudah lewat resolve() -->
					<a
						href="{resolve('/cerita/[slug]', {
							slug: card.slug
						})}?bab={card.chapter}#p-{card.idx}"
						onclick={() => (open = false)}
					>
						{card.title} ¶{card.idx}
					</a>
					<!-- eslint-enable svelte/no-navigation-without-resolve -->
					<span>nilai {card.value}</span>
					<button
						type="button"
						disabled={busy === card.id}
						onclick={() => remove(card)}
						aria-label="Hapus kartu dari {card.title} ¶{card.idx}"
					>
						{busy === card.id ? 'Menghapus…' : 'Hapus'}
					</button>
				</p>
			</article>
		{:else}
			<p class="none">Belum ada kartu.</p>
			<p class="muted">
				Saat membaca cerita, ketuk sebuah kalimat untuk menyimpannya sebagai kartu. Kartu dipakai
				sebagai bukti saat menulis atau mengajukan keberatan.
			</p>
		{/each}
	{/if}
</Sheet>

<style>
	article {
		padding: 12px 14px 4px;
		border-radius: var(--r);
		border: var(--b-thin);
		background: var(--sunk);
	}
	blockquote {
		margin: 0;
		font: 15px/1.6 var(--f-story);
		overflow-wrap: anywhere;
	}
	.meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0 12px;
		font-size: 12.5px;
		font-weight: 700;
		color: var(--muted);
	}
	a,
	button {
		display: inline-flex;
		align-items: center;
		min-height: var(--tap);
		color: var(--ink);
		font-weight: 800;
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	button {
		margin-left: auto;
		padding: 0 4px;
	}
	.none {
		font-weight: 800;
	}
</style>
