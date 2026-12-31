<script lang="ts">
	import { enhance } from '$app/forms';
	import { Button, ParagraphEditor, TextField, ThreadClaimPicker } from '#lib/components/index.ts';
	import { ECONOMY } from '#lib/game/economy.ts';
	import { GENRES, TITLE_MAX, TITLE_MIN } from '#lib/game/genres.ts';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();

	// Nilai awal hanya untuk kiriman tanpa JavaScript yang gagal.
	// svelte-ignore state_referenced_locally
	let body = $state(form?.body ?? '');
	// svelte-ignore state_referenced_locally
	let title = $state(form?.title ?? '');
	// svelte-ignore state_referenced_locally
	let genre = $state(form?.genre ?? '');
	// svelte-ignore state_referenced_locally
	let mode = $state<'solo' | 'collab'>(form?.mode === 'collab' ? 'collab' : 'solo');
	let valid = $state(false);
	let sending = $state(false);
	let textarea = $state<HTMLTextAreaElement | null>(null);

	function getSelection() {
		if (!textarea) return '';
		const { selectionStart, selectionEnd } = textarea;
		return selectionEnd > selectionStart ? textarea.value.slice(selectionStart, selectionEnd) : '';
	}

	const titleOk = $derived(title.trim().length >= TITLE_MIN);
</script>

<svelte:head>
	<title>Cerita baru · Naratia</title>
</svelte:head>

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
	<h1>Cerita baru</h1>

	<TextField
		label="Judul"
		name="title"
		bind:value={title}
		required
		minlength={TITLE_MIN}
		maxlength={TITLE_MAX}
		autocomplete="off"
	/>

	<div class="field">
		<label for="genre">Genre</label>
		<select id="genre" name="genre" bind:value={genre} required>
			<option value="" disabled>Pilih genre</option>
			{#each GENRES as g (g)}<option value={g}>{g}</option>{/each}
		</select>
	</div>

	<fieldset>
		<legend>Cara menulis</legend>
		<label class="choice">
			<input type="radio" name="mode" value="solo" bind:group={mode} />
			<span>
				<b>Solo</b><small>Kamu menulis sendiri, paragraf demi paragraf. Gratis, tanpa tinta.</small>
			</span>
		</label>
		<label class="choice">
			<input type="radio" name="mode" value="collab" bind:group={mode} />
			<span>
				<b>Kolaborasi</b><small>
					Lanjutannya dipilih lewat ronde. Biaya buat: −{ECONOMY.storyCreateCollabCost} tinta.
				</small>
			</span>
		</label>
	</fieldset>

	{#if mode === 'solo'}
		<label class="check">
			<input type="checkbox" name="share_cc" checked={form?.shareCc ?? false} />
			<span>Bagikan dengan lisensi CC BY-NC-SA 4.0 (kalau tidak, semua hak dilindungi)</span>
		</label>
	{:else}
		<p class="note">
			Dengan mengirim, kamu setuju paragrafmu berlisensi CC BY-NC-SA 4.0: boleh dibagikan dan
			diteruskan dengan namamu, tidak untuk dijual.
		</p>
	{/if}

	<ParagraphEditor
		label="Paragraf pembuka"
		placeholder="Mulai ceritanya di sini…"
		bind:value={body}
		bind:valid
		bind:textarea
	/>

	<ThreadClaimPicker {body} {mode} name="thread_marks" {getSelection} />

	{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}

	<Button type="submit" variant="primary" block disabled={!valid || !titleOk || !genre || sending}>
		{sending
			? 'Menyimpan…'
			: mode === 'collab'
				? `Terbitkan cerita · −${ECONOMY.storyCreateCollabCost} tinta`
				: 'Terbitkan cerita'}
	</Button>
</form>

<style>
	form,
	.field,
	fieldset {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.field,
	fieldset {
		gap: 8px;
	}
	h1 {
		font-size: 28px;
		font-weight: 800;
		letter-spacing: -0.04em;
	}
	fieldset {
		border: 0;
		margin: 0;
		padding: 0;
		min-width: 0;
	}
	legend,
	.field label {
		font-size: 13px;
		font-weight: 800;
		padding: 0;
		margin-bottom: 8px;
	}
	.field label {
		margin-bottom: 0;
	}
	select {
		min-height: 48px;
		padding: 0 12px;
		border-radius: var(--r);
		border: var(--b);
		background: var(--surface);
		color: var(--ink);
		font: 600 16px/1.2 var(--f-ui);
	}
	.choice,
	.check {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: var(--tap);
		cursor: pointer;
	}
	.choice {
		padding: 10px 13px;
		border-radius: var(--r);
		border: var(--b);
		background: var(--surface);
	}
	.choice:has(:checked) {
		background: var(--tinta-soft);
		box-shadow: var(--sh);
	}
	.choice span {
		display: flex;
		flex-direction: column;
	}
	small,
	.note,
	.check {
		font-size: 13px;
		color: var(--muted);
		font-weight: 600;
	}
	input[type='radio'],
	input[type='checkbox'] {
		flex: none;
		width: 20px;
		height: 20px;
		margin: 0;
		accent-color: var(--tinta);
	}
	.error {
		padding: 10px 12px;
		border-radius: var(--r);
		border: var(--b-thin);
		background: var(--benang-soft);
		color: var(--benang);
		font-size: 13px;
		font-weight: 700;
	}
</style>
