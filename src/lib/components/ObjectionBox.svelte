<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidate } from '$app/navigation';
	import {
		OBJECTION_MIN_RULINGS,
		OBJECTION_VALID_PAYOUT,
		objectionStatusLabel
	} from '#lib/game/continuity.ts';
	import { ECONOMY } from '#lib/game/economy.ts';
	import { noCopy } from '#lib/reading/no-copy.ts';
	import type { ObjectionView } from '#lib/server/continuity.ts';
	import { toast } from '#lib/toast.svelte.ts';
	import Button from './Button.svelte';
	import Icon from './Icon.svelte';
	import Pill from './Pill.svelte';

	interface Props {
		objection: ObjectionView;
		/** Konteks tampilan: di tab Ronde atau menempel di paragraf Narasi. */
		context: 'round' | 'narrative';
		signedIn: boolean;
		/** Path tab Threads untuk menautkan thread plot hole (+40). */
		threadsHref: string;
		/** Ronde sedang menunggu pilihan pemegang estafet: putusan & pembelaan ditutup sementara. */
		waitingPick?: boolean;
		/** Dipanggil saat penulis kandidat mengetuk "Bela dengan kartu tandingan". */
		ondefend?: (objection: ObjectionView) => void;
	}

	let {
		objection,
		context,
		signedIn,
		threadsHref,
		waitingPick = false,
		ondefend
	}: Props = $props();

	let busy = $state<'valid' | 'invalid' | null>(null);

	const active = $derived(objection.status === 'open' || objection.status === 'dispute');
	const pausedForPick = $derived(context === 'round' && waitingPick && objection.status === 'open');
	const canRule = $derived(
		signedIn &&
			active &&
			!pausedForPick &&
			!objection.isReporter &&
			!objection.isCandidateAuthor &&
			objection.myVerdict === null
	);
	const canDefend = $derived(
		signedIn &&
			active &&
			!pausedForPick &&
			objection.isCandidateAuthor &&
			!objection.defended &&
			Boolean(ondefend)
	);
	const actionQuery = $derived(
		context === 'round' ? '?/putus_keberatan&tab=ronde' : '?/putus_keberatan'
	);

	const pillTone = $derived(
		objection.status === 'valid'
			? ('warn' as const)
			: objection.status === 'invalid'
				? ('ok' as const)
				: objection.status === 'dispute'
					? ('new' as const)
					: ('default' as const)
	);

	const statusHint = $derived.by(() => {
		if (pausedForPick) {
			return 'Menunggu pilihan pemegang estafet. Putusan dan pembelaan ditutup sementara; jika kandidat ini dipilih, keberatan berlanjut sebagai sengketa di narasi.';
		}
		if (objection.status === 'open') {
			return `Putus saat ronde ditutup, atau otomatis setelah ≥${OBJECTION_MIN_RULINGS} putusan mayoritas.`;
		}
		if (objection.status === 'dispute') {
			return `Sengketa terbuka · butuh ≥${OBJECTION_MIN_RULINGS} putusan dengan mayoritas jelas.`;
		}
		if (objection.status === 'valid') {
			return objection.resolvedPhase === 'post_round'
				? `Diputus sah · pelapor +${OBJECTION_VALID_PAYOUT} tinta, paragraf ditandai luka kontinuitas.`
				: `Diputus sah · pelapor +${OBJECTION_VALID_PAYOUT} tinta, kandidat gugur.`;
		}
		if (objection.status === 'invalid') {
			return `Diputus tidak sah · taruhan ${objection.stake} tinta pindah ke penulis.`;
		}
		return `Dibatalkan · kandidat tidak masuk narasi, taruhan ${objection.stake} tinta kembali ke pelapor.`;
	});
</script>

<div class="obox" class:dispute={objection.status === 'dispute'} class:settled={!active}>
	<div class="otop">
		<span class="otitle">
			{objection.isReporter ? 'Keberatanmu' : 'Keberatan'} · {objection.reasonLabel}
		</span>
		<Pill tone={pillTone}>{objectionStatusLabel(objection.status)}</Pill>
	</div>

	<p class="oreason">{objection.reasonText}</p>

	{#if objection.evidences.length > 0}
		<div class="ev-group">
			{#each objection.evidences as ev (ev.id)}
				<blockquote class="oq" {@attach noCopy}>
					<span class="oq-ref">Bukti ¶{ev.paragraphIdx}:</span> “{ev.snapshot}”
				</blockquote>
			{/each}
		</div>
	{/if}

	{#if objection.defended}
		<div class="defense">
			<span class="def-title">Pembelaan penulis</span>
			{#if objection.defenseNote}
				<p class="def-note">{objection.defenseNote}</p>
			{/if}
			{#each objection.defenses as dev (dev.id)}
				<blockquote class="oq def-q" {@attach noCopy}>
					<span class="oq-ref">Kartu tandingan ¶{dev.paragraphIdx}:</span> “{dev.snapshot}”
				</blockquote>
			{/each}
		</div>
	{/if}

	<div class="ovotes">
		<span>Sah <b>{objection.validCount}</b></span>
		<span>Tidak sah <b>{objection.invalidCount}</b></span>
		{#if objection.myVerdict}
			<span class="my-v">
				<Icon name="check" size={13} /> Putusanmu: {objection.myVerdict === 'valid'
					? 'Sah'
					: 'Tidak sah'}
			</span>
		{/if}
	</div>

	<p class="ohint">{statusHint}</p>

	{#if objection.status === 'valid' && objection.woundThreadId}
		<!-- threadsHref sudah lewat resolve(). -->
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
		<a class="wound-link" href={threadsHref}>
			Tambal luka kontinuitas di tab Threads (+{ECONOMY.plotHoleCloseBonus} tinta) →
		</a>
	{/if}

	{#if canDefend || canRule}
		<div class="oactions">
			{#if canDefend && ondefend}
				<Button size="sm" variant="highlight" onclick={() => ondefend(objection)}>
					Bela dengan kartu tandingan
				</Button>
			{/if}
			{#if canRule}
				<form
					method="POST"
					action={actionQuery}
					class="rule-form"
					use:enhance={({ formData }) => {
						const v = formData.get('putusan');
						busy = v === 'invalid' ? 'invalid' : 'valid';
						return async ({ result, update }) => {
							await update();
							await invalidate('naratia:tinta');
							busy = null;
							if (result.type === 'success') {
								const d = result.data as { status?: string; woundCreated?: boolean } | undefined;
								if (d?.woundCreated) {
									toast.show('Sengketa diputus sah. Luka kontinuitas dan thread plot hole lahir!');
								} else if (d?.status === 'valid') {
									toast.show('Putusan tercatat. Keberatan diputus sah.');
								} else if (d?.status === 'invalid') {
									toast.show('Putusan tercatat. Keberatan diputus tidak sah.');
								} else {
									toast.show('Putusanmu tercatat.');
								}
							}
						};
					}}
				>
					<input type="hidden" name="keberatan" value={objection.id} />
					<Button type="submit" size="sm" name="putusan" value="valid" disabled={busy !== null}>
						{busy === 'valid' ? 'Menyimpan…' : 'Putus: Sah'}
					</Button>
					<Button type="submit" size="sm" name="putusan" value="invalid" disabled={busy !== null}>
						{busy === 'invalid' ? 'Menyimpan…' : 'Tidak sah'}
					</Button>
				</form>
			{/if}
		</div>
	{:else if active && !pausedForPick && objection.isReporter}
		<p class="onote">Pelapor tidak ikut memutus keberatannya sendiri.</p>
	{:else if active && !pausedForPick && objection.isCandidateAuthor}
		<p class="onote">
			Penulis kandidat tidak ikut memutus.{objection.defended ? ' Pembelaanmu sudah tampil.' : ''}
		</p>
	{/if}
</div>

<style>
	.obox {
		width: 100%;
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 12px;
		border-radius: var(--r);
		border: var(--b-thin);
		background: var(--benang-soft);
		font-size: 13px;
	}
	.obox.dispute {
		background: var(--warn-soft);
	}
	.obox.settled {
		background: var(--sunk);
	}
	.otop {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 6px 10px;
	}
	.otitle {
		font-weight: 800;
		color: var(--benang);
	}
	.obox.dispute .otitle {
		color: var(--warn);
	}
	.obox.settled .otitle {
		color: var(--ink);
	}
	.oreason {
		margin: 0;
		font-weight: 700;
		color: var(--ink);
		overflow-wrap: anywhere;
	}
	.ev-group {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.oq {
		margin: 0;
		padding: 8px 10px;
		border-radius: var(--r-s);
		border: 1.5px solid var(--edge);
		border-left-width: 5px;
		background: var(--surface);
		font: italic 14px/1.55 var(--f-story);
		color: var(--ink);
		overflow-wrap: anywhere;
	}
	.oq-ref {
		font: 800 12px var(--f-ui);
		font-style: normal;
		color: var(--muted);
	}
	.defense {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 9px 10px;
		border-radius: var(--r-s);
		border: 1.5px dashed var(--edge);
		background: var(--surface);
	}
	.def-title {
		font-size: 12px;
		font-weight: 800;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--tinta);
	}
	.def-note {
		margin: 0;
		font-size: 13px;
		font-weight: 600;
		color: var(--ink);
		overflow-wrap: anywhere;
	}
	.def-q {
		background: var(--sunk);
	}
	.ovotes {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px 14px;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	.my-v {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		color: var(--ok);
		font-weight: 800;
	}
	.ohint,
	.onote {
		margin: 0;
		font-size: 12.5px;
		color: var(--muted);
		font-weight: 600;
	}
	.wound-link {
		display: inline-flex;
		align-items: center;
		min-height: var(--tap);
		font-weight: 800;
		color: var(--benang);
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	.oactions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		padding-top: 2px;
	}
	.rule-form {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
</style>
