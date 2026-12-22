<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { Button, ParagraphEditor } from '#lib/components/index.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	// Nilai awal hanya untuk kiriman tanpa JavaScript yang gagal.
	// svelte-ignore state_referenced_locally
	let body = $state(form?.body ?? '');
	let valid = $state(false);
	let sending = $state(false);
</script>

<svelte:head>
	<title>Tulis ¶{data.next} · {data.story.title} · Naratia</title>
</svelte:head>

<div class="write">
	<header>
		<p class="back">
			<a href={resolve('/cerita/[slug]', { slug: data.story.slug })}>← {data.story.title}</a>
		</p>
		<h1>Tulis ¶{data.next}</h1>
	</header>

	{#if data.previous}
		<p class="context">Lanjutan dari ¶{data.next - 1}: <em>“…{data.previous}”</em></p>
	{/if}

	<form
		method="POST"
		use:enhance={() => {
			sending = true;
			return async ({ update }) => {
				await update();
				sending = false;
			};
		}}
	>
		<ParagraphEditor label="Paragraf lanjutan" bind:value={body} bind:valid error={form?.error} />
		<Button type="submit" variant="primary" block disabled={!valid || sending}>
			{sending ? 'Menyimpan…' : 'Tambahkan ke cerita'}
		</Button>
	</form>
</div>

<style>
	.write,
	form {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	.back a {
		display: inline-flex;
		align-items: center;
		min-height: var(--tap);
		font-weight: 700;
		font-size: 13.5px;
		overflow-wrap: anywhere;
	}
	h1 {
		font-size: 28px;
		font-weight: 800;
		letter-spacing: -0.04em;
	}
	.context {
		font-size: 13px;
		font-weight: 600;
		color: var(--muted);
	}
	em {
		font-family: var(--f-story);
		font-weight: 400;
		font-size: 15px;
	}
</style>
