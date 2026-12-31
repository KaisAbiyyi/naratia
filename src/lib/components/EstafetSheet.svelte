<script lang="ts">
	import { enhance } from '$app/forms';
	import { CONSTRAINTS, ROUND_PRESETS, type RoundPreset } from '#lib/game/constraints.ts';
	import { toast } from '#lib/toast.svelte.ts';
	import Button from './Button.svelte';
	import Icon from './Icon.svelte';
	import Sheet from './Sheet.svelte';

	interface Props {
		open: boolean;
		roundId: string;
		roundNumber: number;
		initialPreset: string;
		acceptedParagraphs: number;
		requiredParagraphs: number;
		error?: string | null;
		/** Tab yang sedang dibuka, supaya kirim form tidak memindahkan pembaca. */
		tab?: 'narasi' | 'threads' | 'ronde';
	}

	let {
		open = $bindable(false),
		roundId,
		roundNumber,
		initialPreset,
		acceptedParagraphs,
		requiredParagraphs,
		error = null,
		tab = 'narasi'
	}: Props = $props();

	let preset = $state<RoundPreset>('normal');
	let constraint = $state('');
	let busy = $state(false);

	$effect(() => {
		if (open) {
			preset = initialPreset === 'kilat' || initialPreset === 'panjang' ? initialPreset : 'normal';
			constraint = '';
		}
	});

	const unlocked = $derived(acceptedParagraphs >= requiredParagraphs);
	const progressPct = $derived(
		Math.min(100, Math.round((acceptedParagraphs / Math.max(1, requiredParagraphs)) * 100))
	);
</script>

<Sheet bind:open title="Kamu pemegang estafet">
	<p class="note">
		Hakmu berlaku untuk ronde {roundNumber} saja, sebelum ada kandidat yang masuk. Setelah itu estafet
		pindah ke pemenang berikutnya.
	</p>

	<form
		method="POST"
		action="?/atur_ronde{tab === 'ronde' ? '&tab=ronde' : tab === 'threads' ? '&tab=threads' : ''}"
		use:enhance={() => {
			busy = true;
			return async ({ result, update }) => {
				await update();
				busy = false;
				if (result.type === 'success') {
					open = false;
					toast.show(`Ronde ${roundNumber} diperbarui.`);
				}
			};
		}}
	>
		<input type="hidden" name="ronde" value={roundId} />
		<input type="hidden" name="preset" value={preset} />
		<input type="hidden" name="constraint" value={unlocked ? constraint : ''} />

		<fieldset class="group">
			<legend class="sec">Durasi ronde {roundNumber}</legend>
			<div class="presets">
				{#each ROUND_PRESETS as item (item.id)}
					<button
						type="button"
						class="preset"
						class:on={preset === item.id}
						aria-pressed={preset === item.id}
						onclick={() => (preset = item.id)}
					>
						<b>{item.name}</b>
						<span>{item.duration}</span>
					</button>
				{/each}
			</div>
		</fieldset>

		<fieldset class="group">
			<legend class="sec">Constraint (opsional)</legend>
			{#if unlocked}
				<div class="choices" role="radiogroup" aria-label="Pilih constraint">
					<label class="choice" class:selected={constraint === ''}>
						<input type="radio" name="constraint_pick" value="" bind:group={constraint} />
						<span>Tanpa constraint</span>
					</label>
					{#each CONSTRAINTS as item (item.key)}
						<label class="choice" class:selected={constraint === item.key}>
							<input type="radio" name="constraint_pick" value={item.key} bind:group={constraint} />
							<span>{item.label}</span>
						</label>
					{/each}
				</div>
			{:else}
				<div class="lockbox">
					<Icon name="lock" size={18} />
					<div class="lockbody">
						<b>Terkunci untukmu ({acceptedParagraphs}/{requiredParagraphs})</b>
						<span>
							Butuh {requiredParagraphs} paragraf diterima di cerita ini. Kamu baru punya
							{acceptedParagraphs}.
						</span>
						<span
							class="bar"
							role="progressbar"
							aria-valuenow={acceptedParagraphs}
							aria-valuemin={0}
							aria-valuemax={requiredParagraphs}
							aria-label="Syarat paragraf untuk constraint"
						>
							<i style:width="{progressPct}%"></i>
						</span>
					</div>
				</div>
				<ul class="clist">
					{#each CONSTRAINTS as item (item.key)}
						<li>{item.label}</li>
					{/each}
				</ul>
			{/if}
		</fieldset>

		{#if error}<p class="err" role="alert">{error}</p>{/if}

		<Button type="submit" variant="primary" block disabled={busy}>
			{busy ? 'Menyimpan…' : `Simpan pengaturan ronde ${roundNumber}`}
		</Button>
	</form>
</Sheet>

<style>
	.note {
		font-size: 13px;
		color: var(--muted);
		font-weight: 600;
	}
	form {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.group {
		display: flex;
		flex-direction: column;
		gap: 8px;
		border: 0;
		margin: 0;
		padding: 0;
		min-width: 0;
	}
	legend {
		padding: 0;
		margin-bottom: 6px;
	}
	.presets {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 8px;
	}
	.preset {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-height: 76px;
		padding: 10px 9px;
		border-radius: var(--r);
		border: var(--b);
		box-shadow: var(--sh);
		background: var(--surface);
		color: var(--ink);
		font-size: 12.5px;
		font-weight: 600;
	}
	.preset b {
		font-size: 15px;
		font-weight: 800;
	}
	.preset.on {
		background: var(--hi);
		color: var(--on-hi);
	}
	.preset:active {
		transform: translate(2px, 2px);
		box-shadow: none;
	}
	.choices {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.choice {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: var(--tap);
		padding: 8px 12px;
		border-radius: var(--r);
		border: var(--b-thin);
		background: var(--surface);
		font-size: 14px;
		font-weight: 700;
		cursor: pointer;
	}
	.choice.selected {
		background: var(--hi);
		color: var(--on-hi);
	}
	.choice input {
		width: 18px;
		height: 18px;
		margin: 0;
		accent-color: var(--tinta);
	}
	.lockbox {
		display: flex;
		gap: 10px;
		padding: 12px;
		border-radius: var(--r);
		background: var(--sunk);
		border: var(--b-thin);
		border-style: dashed;
		font-size: 13px;
		color: var(--muted);
		font-weight: 600;
	}
	.lockbody {
		display: flex;
		flex-direction: column;
		gap: 6px;
		flex: 1;
	}
	.lockbody b {
		color: var(--ink);
		font-weight: 800;
	}
	.bar {
		display: block;
		height: 10px;
		border-radius: 5px;
		border: var(--b-thin);
		background: var(--surface);
		overflow: hidden;
	}
	.bar i {
		display: block;
		height: 100%;
		background: var(--tinta);
		transition: width 0.3s;
	}
	.clist {
		margin: 4px 0 0;
		padding-left: 18px;
		color: var(--muted);
		font-size: 13px;
	}
	.err {
		padding: 10px 12px;
		border-radius: var(--r);
		border: var(--b-thin);
		background: var(--benang-soft);
		font-size: 13px;
		font-weight: 700;
	}
</style>
