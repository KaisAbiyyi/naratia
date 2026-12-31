<script lang="ts">
	import { checkConstraintWarning } from '#lib/game/constraints.ts';
	import { ECONOMY } from '#lib/game/economy.ts';
	import { noCopy } from '#lib/reading/no-copy.ts';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { Button, ParagraphEditor, ThreadClaimPicker } from '#lib/components/index.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	// Nilai awal: kiriman gagal tanpa JS, atau draf kandidat lama saat merevisi setelah gugur.
	// svelte-ignore state_referenced_locally
	let body = $state(form?.body ?? data.revising?.previousBody ?? '');
	let valid = $state(false);
	let sending = $state(false);
	let textarea = $state<HTMLTextAreaElement | null>(null);

	function getSelection() {
		if (!textarea) return '';
		const { selectionStart, selectionEnd } = textarea;
		return selectionEnd > selectionStart ? textarea.value.slice(selectionStart, selectionEnd) : '';
	}

	const constraintWarning = $derived(
		checkConstraintWarning(data.round?.constraintKey ?? null, body)
	);
</script>

<svelte:head>
	<title>Tulis ¶{data.next} · {data.story.title} · Naratia</title>
</svelte:head>

<div class="write">
	<header>
		<p class="back">
			<!-- eslint-disable svelte/no-navigation-without-resolve -- path sudah lewat resolve() -->
			<a
				href="{resolve('/cerita/[slug]', { slug: data.story.slug })}{data.round
					? '?tab=ronde'
					: ''}"
			>
				← {data.story.title}
			</a>
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
		</p>
		<h1>Tulis ¶{data.next}</h1>
	</header>

	{#if data.round}
		<p class="context">Ronde {data.round.number} · ditutup {data.round.timeLeft}</p>
		{#if data.revising}
			<div class="revise-box" role="status">
				<b>Merevisi kandidat yang gugur ({data.revising.reasonLabel})</b>
				<span>Alasan keberatan: {data.revising.reasonText}</span>
				<span>
					Perbaiki drafmu di bawah ini lalu kirim ulang (−{ECONOMY.candidateSubmitCost} tinta).
				</span>
			</div>
		{/if}
		{#if data.round.constraint}
			<div class="constraint">
				<b>Constraint ronde ini: {data.round.constraint}</b>
				{#if data.round.holder}<span>
						Dipasang oleh {data.round.holder}, pemegang estafet.
					</span>{/if}
			</div>
		{/if}
	{/if}

	{#if data.previous}
		<p class="context">
			Lanjutan dari ¶{data.next - 1}: <em {@attach noCopy}>“…{data.previous}”</em>
		</p>
	{/if}

	<form
		method="POST"
		use:enhance={() => {
			sending = true;
			return async ({ update }) => {
				await update({ reset: false });
				sending = false;
			};
		}}
	>
		<ParagraphEditor
			label="Paragraf lanjutan"
			bind:value={body}
			bind:valid
			bind:textarea
			error={form?.error}
		/>
		<div aria-live="polite">
			{#if constraintWarning}
				<p class="constraint-warn">{constraintWarning}</p>
			{/if}
		</div>
		<ThreadClaimPicker threads={data.threads} {body} mode={data.story.mode} {getSelection} />
		<Button type="submit" variant="primary" block disabled={!valid || sending}>
			{sending
				? 'Menyimpan…'
				: data.revising
					? `Kirim ulang kandidat · −${ECONOMY.candidateSubmitCost} tinta`
					: data.round
						? `Kirim kandidat · −${ECONOMY.candidateSubmitCost} tinta`
						: 'Tambahkan ke cerita'}
		</Button>
		{#if data.round}
			<p class="context">
				Namamu disembunyikan sampai ronde ditutup. Dengan mengirim, kamu setuju paragrafmu
				berlisensi CC BY-NC-SA 4.0.
			</p>
		{/if}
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
	.constraint {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 10px 12px;
		border-radius: var(--r);
		border: var(--b-thin);
		background: var(--warn-soft);
		color: var(--warn);
		font-size: 13px;
	}
	.revise-box {
		display: flex;
		flex-direction: column;
		gap: 3px;
		padding: 10px 12px;
		border-radius: var(--r);
		border: var(--b-thin);
		background: var(--benang-soft);
		color: var(--benang);
		font-size: 13px;
		font-weight: 600;
	}
	.constraint-warn {
		padding: 10px 12px;
		border-radius: var(--r);
		border: var(--b-thin);
		background: var(--warn-soft);
		color: var(--warn);
		font-size: 13px;
		font-weight: 700;
	}
	em {
		font-family: var(--f-story);
		font-weight: 400;
		font-size: 15px;
	}
</style>
