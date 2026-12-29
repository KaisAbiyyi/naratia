<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { Button } from '#lib/components/index.ts';

	interface Props {
		rounds: { storyId: string; slug: string; title: string; summary: string }[];
		/** Alat hanya jalan saat masuk sebagai akun uji. */
		ready: boolean;
		form: { error?: string; message?: string } | null | undefined;
	}

	let { rounds, ready, form }: Props = $props();
	let busy = $state(false);

	const TOOLS = [
		{ value: 'tutup', label: 'Tutup ronde sekarang' },
		{ value: 'majukan', label: 'Majukan waktu 1 jam' },
		{ value: 'kandidat', label: 'Tambah kandidat dari akun uji' }
	];
</script>

<p class="muted">Untuk cerita contoh dan cerita buatan akun uji.</p>
{#if !ready}
	<p class="banner bad">Masuk dulu sebagai akun uji di tab Akun uji.</p>
{/if}
{#if form?.error}
	<p class="banner bad" role="alert">{form.error}</p>
{:else if form?.message}
	<p class="banner ok" role="status">{form.message}</p>
{/if}

{#each rounds as round (round.storyId)}
	<section aria-label={round.title}>
		<h2>
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
			<a href="{resolve('/cerita/[slug]', { slug: round.slug })}?tab=ronde">{round.title}</a>
		</h2>
		<p class="muted">{round.summary}</p>
		<form
			method="POST"
			action="?/ronde&tab=ronde"
			use:enhance={() => {
				busy = true;
				return async ({ update }) => {
					await update();
					busy = false;
				};
			}}
		>
			<input type="hidden" name="cerita" value={round.storyId} />
			{#each TOOLS as tool (tool.value)}
				<Button type="submit" size="sm" name="alat" value={tool.value} disabled={!ready || busy}>
					{tool.label}
				</Button>
			{/each}
		</form>
	</section>
{:else}
	<p class="muted">Tidak ada ronde yang terbuka.</p>
{/each}

<style>
	section {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 14px;
		border-radius: var(--r-l);
		border: var(--b);
		background: var(--surface);
	}
	h2 {
		font-size: 16px;
		font-weight: 800;
	}
	h2 a {
		display: inline-flex;
		align-items: center;
		min-height: var(--tap);
	}
	form {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
		margin-top: 4px;
	}
	.banner {
		padding: 12px 14px;
		border-radius: var(--r);
		border: var(--b-thin);
		font-size: 14px;
	}
	.ok {
		background: var(--ok-soft);
	}
	.bad {
		background: var(--benang-soft);
	}
</style>
