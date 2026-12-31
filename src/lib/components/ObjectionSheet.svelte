<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidate } from '$app/navigation';
	import {
		OBJECTION_DEFENSE_MAX,
		OBJECTION_DEFENSE_MIN,
		OBJECTION_MAX_EVIDENCES,
		OBJECTION_REASONS,
		OBJECTION_REASON_MAX,
		OBJECTION_REASON_MIN,
		OBJECTION_STAKE,
		OBJECTION_VALID_PAYOUT,
		OBJECTION_VALID_REWARD,
		cleanSingleLine,
		type ObjectionReasonKey
	} from '#lib/game/continuity.ts';
	import { noCopy } from '#lib/reading/no-copy.ts';
	import { splitSentences } from '#lib/reading/sentences.ts';
	import type { ObjectionView } from '#lib/server/continuity.ts';
	import { toast } from '#lib/toast.svelte.ts';
	import Button from './Button.svelte';
	import Icon from './Icon.svelte';
	import Sheet from './Sheet.svelte';

	interface CardOption {
		id: string;
		paragraphId: string;
		idx: number;
		start: number;
		end: number;
		snapshot: string;
		value: number;
	}

	interface ParaOption {
		id: string;
		idx: number;
		body: string;
	}

	interface EvidenceResponse {
		chapter: number;
		totalChapters: number;
		cards: CardOption[];
		paragraphs: ParaOption[];
	}

	type SelectedEvidence =
		| { key: string; kind: 'card'; cardId: string; idx: number; snapshot: string }
		| {
				key: string;
				kind: 'sentence';
				paragraphId: string;
				idx: number;
				start: number;
				end: number;
				snapshot: string;
		  };

	interface Props {
		open: boolean;
		slug: string;
		/** Konteks halaman tempat lembar dibuka (menentukan parameter tab di action form). */
		context: 'round' | 'narrative';
		/** Mode 'file' = ajukan keberatan baru; 'defend' = pembelaan penulis kandidat. */
		mode: 'file' | 'defend';
		/** Untuk mode 'file': kandidat target. */
		candidate?: { id: string; name: string; body: string } | null;
		/** Untuk mode 'defend': keberatan yang dibela. */
		objection?: ObjectionView | null;
		error?: string | null;
	}

	let {
		open = $bindable(false),
		slug,
		context,
		mode,
		candidate = null,
		objection = null,
		error = null
	}: Props = $props();

	let loading = $state(false);
	let loadError = $state('');
	let chapter = $state(1);
	let totalChapters = $state(1);
	let cards = $state<CardOption[]>([]);
	let paragraphs = $state<ParaOption[]>([]);
	let selected = $state<SelectedEvidence[]>([]);
	let reasonKey = $state<ObjectionReasonKey>('nama_tokoh');
	let reasonText = $state('');
	let defenseNote = $state('');
	let submitting = $state(false);

	const cleanReason = $derived(cleanSingleLine(reasonText));
	const cleanDefense = $derived(cleanSingleLine(defenseNote));

	const reasonValid = $derived(
		cleanReason.length >= OBJECTION_REASON_MIN && cleanReason.length <= OBJECTION_REASON_MAX
	);
	const defenseValid = $derived(
		cleanDefense.length === 0 ||
			(cleanDefense.length >= OBJECTION_DEFENSE_MIN && cleanDefense.length <= OBJECTION_DEFENSE_MAX)
	);
	const canSubmit = $derived(
		!submitting &&
			selected.length >= 1 &&
			selected.length <= OBJECTION_MAX_EVIDENCES &&
			(mode === 'file' ? reasonValid : defenseValid)
	);

	const payload = $derived(
		JSON.stringify(
			selected.map((s) =>
				s.kind === 'card'
					? { card_id: s.cardId }
					: { paragraph_id: s.paragraphId, start: s.start, end: s.end }
			)
		)
	);

	const renderedParagraphs = $derived(
		paragraphs.map((p) => ({
			...p,
			sentences: splitSentences(p.body)
		}))
	);

	const title = $derived(
		mode === 'file'
			? `Keberatan untuk ${candidate?.name ?? 'kandidat'}`
			: 'Bela dengan kartu tandingan'
	);

	const formAction = $derived.by(() => {
		const tabSuffix = context === 'round' ? '&tab=ronde' : '';
		return mode === 'file' ? `?/ajukan_keberatan${tabSuffix}` : `?/bela_keberatan${tabSuffix}`;
	});

	async function loadEvidence(bab?: number) {
		loading = true;
		loadError = '';
		try {
			const qs = bab ? `?bab=${bab}` : '';
			const res = await fetch(`/api/cerita/${encodeURIComponent(slug)}/bukti${qs}`);
			if (!res.ok) {
				const err = (await res.json().catch(() => null)) as { error?: string } | null;
				throw new Error(err?.error ?? 'Bukti narasi belum bisa dimuat.');
			}
			const data = (await res.json()) as EvidenceResponse;
			chapter = data.chapter;
			totalChapters = data.totalChapters;
			cards = data.cards;
			paragraphs = data.paragraphs;
		} catch (e) {
			loadError = (e as Error).message || 'Bukti narasi belum bisa dimuat.';
		} finally {
			loading = false;
		}
	}

	// Reset pilihan tiap kali lembar dibuka untuk target baru.
	let lastOpenKey = '';
	$effect(() => {
		if (!open) {
			lastOpenKey = '';
			return;
		}
		const key = `${mode}:${candidate?.id ?? ''}:${objection?.id ?? ''}`;
		if (key !== lastOpenKey) {
			lastOpenKey = key;
			selected = [];
			reasonKey = 'nama_tokoh';
			reasonText = '';
			defenseNote = '';
			void loadEvidence();
		}
	});

	function isSelected(key: string): boolean {
		return selected.some((s) => s.key === key);
	}

	function toggleEvidence(item: SelectedEvidence) {
		if (isSelected(item.key)) {
			selected = selected.filter((s) => s.key !== item.key);
			return;
		}
		if (selected.length >= OBJECTION_MAX_EVIDENCES) {
			toast.show(`Maksimal ${OBJECTION_MAX_EVIDENCES} bukti per kiriman.`);
			return;
		}
		selected = [...selected, item];
	}

	function cardKey(c: CardOption): string {
		return `${c.paragraphId}:${c.start}:${c.end}`;
	}
</script>

<Sheet bind:open {title}>
	{#if mode === 'file' && candidate}
		<blockquote class="q" {@attach noCopy}>
			{candidate.body}
			<cite>{candidate.name}</cite>
		</blockquote>
	{:else if mode === 'defend' && objection}
		<div class="def-ctx">
			<b>Keberatan: {objection.reasonLabel}</b>
			<p>{objection.reasonText}</p>
		</div>
	{/if}

	<form
		method="POST"
		action={formAction}
		class="o-form"
		use:enhance={() => {
			submitting = true;
			return async ({ result, update }) => {
				await update({ reset: false });
				submitting = false;
				if (result.type === 'success') {
					open = false;
					await Promise.all([invalidate('naratia:tinta'), invalidate('naratia:kartu')]);
					toast.show(
						mode === 'file'
							? `Keberatan terkirim (−${OBJECTION_STAKE} tinta). Pembaca lain bisa ikut memutus.`
							: 'Pembelaan terkirim. Namamu tetap disembunyikan sampai ronde ditutup.'
					);
				}
			};
		}}
	>
		{#if mode === 'file' && candidate}
			<input type="hidden" name="kandidat" value={candidate.id} />
		{:else if mode === 'defend' && objection}
			<input type="hidden" name="keberatan" value={objection.id} />
		{/if}
		<input type="hidden" name="bukti" value={payload} />

		<div class="section">
			<p class="lbl">
				1 · {mode === 'file' ? 'Tarik bukti dari narasi' : 'Pilih kartu tandingan'}
				({selected.length}/{OBJECTION_MAX_EVIDENCES})
			</p>
			<p class="hint">
				Pilih dari kartu kutipanmu atau ketuk kalimat langsung di paragraf cerita (server memotong
				kutipannya otomatis).
			</p>

			{#if selected.length > 0}
				<ul class="picked-list" aria-label="Bukti terpilih">
					{#each selected as item (item.key)}
						<li>
							<span>
								<b>¶{item.idx}</b> · “{item.snapshot}”
							</span>
							<button
								type="button"
								class="rm-btn"
								onclick={() => toggleEvidence(item)}
								aria-label="Hapus bukti dari paragraf {item.idx}"
							>
								Hapus
							</button>
						</li>
					{/each}
				</ul>
			{/if}

			{#if loadError}
				<div class="err-box" role="alert">
					<p>{loadError}</p>
					<Button type="button" size="sm" onclick={() => loadEvidence(chapter)}>Coba lagi</Button>
				</div>
			{:else if loading}
				<p class="muted" role="status">Memuat kartu dan paragraf…</p>
			{:else}
				{#if cards.length > 0}
					<div class="mycards">
						<span class="muted">Dari kartumu:</span>
						{#each cards as c (c.id)}
							{@const key = cardKey(c)}
							<button
								type="button"
								class="evchip"
								class:on={isSelected(key)}
								aria-pressed={isSelected(key)}
								onclick={() =>
									toggleEvidence({
										key,
										kind: 'card',
										cardId: c.id,
										idx: c.idx,
										snapshot: c.snapshot
									})}
							>
								¶{c.idx} · {c.snapshot.slice(0, 32)}{c.snapshot.length > 32 ? '…' : ''}
							</button>
						{/each}
					</div>
				{/if}

				{#if totalChapters > 1}
					<div class="chap-nav">
						<Button
							type="button"
							size="sm"
							disabled={chapter <= 1 || loading}
							onclick={() => loadEvidence(chapter - 1)}
						>
							← Bab {chapter - 1}
						</Button>
						<span class="muted">Bab {chapter} dari {totalChapters}</span>
						<Button
							type="button"
							size="sm"
							disabled={chapter >= totalChapters || loading}
							onclick={() => loadEvidence(chapter + 1)}
						>
							Bab {chapter + 1} →
						</Button>
					</div>
				{/if}

				{#if renderedParagraphs.length === 0}
					<p class="muted">Belum ada paragraf di bab ini.</p>
				{:else}
					<div class="evlist" aria-label="Pilih kalimat bukti dari narasi">
						{#each renderedParagraphs as p (p.id)}
							<div class="evp">
								<span class="pn">¶{p.idx}</span>
								<div class="evp-sents">
									{#each p.sentences as s (s.start)}
										{@const key = `${p.id}:${s.start}:${s.end}`}
										<button
											type="button"
											class="evs"
											class:on={isSelected(key)}
											aria-pressed={isSelected(key)}
											onclick={() =>
												toggleEvidence({
													key,
													kind: 'sentence',
													paragraphId: p.id,
													idx: p.idx,
													start: s.start,
													end: s.end,
													snapshot: s.text
												})}
										>
											{s.text}
										</button>
									{/each}
								</div>
							</div>
						{/each}
					</div>
				{/if}
			{/if}
		</div>

		{#if mode === 'file'}
			<div class="section">
				<p class="lbl">2 · Jenis masalah</p>
				<div class="chips" role="radiogroup" aria-label="Jenis masalah">
					{#each OBJECTION_REASONS as r (r.key)}
						<button
							type="button"
							role="radio"
							aria-checked={reasonKey === r.key}
							class="chipb"
							class:on={reasonKey === r.key}
							onclick={() => (reasonKey = r.key)}
						>
							{r.label}
						</button>
					{/each}
				</div>
				<input type="hidden" name="jenis" value={reasonKey} />
			</div>

			<div class="section">
				<label class="lbl" for="obj-reason">3 · Alasan satu kalimat</label>
				<input
					id="obj-reason"
					name="alasan"
					type="text"
					bind:value={reasonText}
					minlength={OBJECTION_REASON_MIN}
					maxlength={OBJECTION_REASON_MAX}
					required
					placeholder="Misal: Putri sang penjaga di ¶3 bernama Sekar, bukan Seruni."
					autocomplete="off"
				/>
				<span class="count" class:ok={reasonValid}>
					{cleanReason.length} / {OBJECTION_REASON_MIN}–{OBJECTION_REASON_MAX} karakter
				</span>
			</div>

			<div class="stake">
				<Icon name="drop" size={16} />
				<span>
					Taruhan <b>{OBJECTION_STAKE} tinta</b>. Kalau sah, kamu dapat
					<b>+{OBJECTION_VALID_PAYOUT}</b> (taruhan kembali + hadiah {OBJECTION_VALID_REWARD}).
					Kalau tidak sah, taruhanmu pindah ke penulis kandidat.
				</span>
			</div>
		{:else}
			<div class="section">
				<label class="lbl" for="def-note">2 · Penjelasan singkat (opsional)</label>
				<input
					id="def-note"
					name="catatan"
					type="text"
					bind:value={defenseNote}
					maxlength={OBJECTION_DEFENSE_MAX}
					placeholder="Jelaskan singkat kenapa kutipan ini konsisten…"
					autocomplete="off"
				/>
				<span class="count" class:ok={defenseValid}>
					{cleanDefense.length === 0
						? 'Boleh dikosongkan'
						: `${cleanDefense.length} / ${OBJECTION_DEFENSE_MIN}–${OBJECTION_DEFENSE_MAX} karakter`}
				</span>
			</div>

			<p class="hint">
				Namamu tetap disembunyikan sampai ronde ditutup. Kartu tandingan akan tampil di bawah
				keberatan ini.
			</p>
		{/if}

		{#if error}
			<p class="err-line" role="alert">{error}</p>
		{/if}

		<Button type="submit" variant="primary" block disabled={!canSubmit}>
			{#if submitting}
				Mengirim…
			{:else if mode === 'file'}
				Kirim keberatan · −{OBJECTION_STAKE} tinta
			{:else}
				Kirim pembelaan
			{/if}
		</Button>
	</form>
</Sheet>

<style>
	.o-form {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	.section {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.lbl {
		margin: 0;
		font-size: 12px;
		font-weight: 800;
		letter-spacing: 0.05em;
		text-transform: uppercase;
		color: var(--muted);
	}
	.hint {
		margin: 0;
		font-size: 12.5px;
		color: var(--muted);
		font-weight: 600;
	}
	.q {
		margin: 0;
		padding: 10px 12px;
		border: var(--b-thin);
		border-left-width: 6px;
		background: var(--sunk);
		border-radius: var(--r-s);
		font: 14.5px/1.6 var(--f-story);
		overflow-wrap: anywhere;
	}
	.q cite {
		display: block;
		margin-top: 4px;
		font: 700 12px var(--f-ui);
		color: var(--muted);
		font-style: normal;
	}
	.def-ctx {
		padding: 10px 12px;
		border-radius: var(--r);
		border: var(--b-thin);
		background: var(--benang-soft);
		font-size: 13px;
	}
	.def-ctx b {
		color: var(--benang);
	}
	.def-ctx p {
		margin: 4px 0 0;
		font-weight: 600;
	}
	.picked-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.picked-list li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		padding: 6px 10px;
		border-radius: var(--r-s);
		border: var(--b-thin);
		background: var(--hi-mark);
		font-size: 13px;
	}
	.picked-list span {
		overflow-wrap: anywhere;
	}
	.rm-btn {
		flex: none;
		min-height: var(--tap);
		padding: 0 8px;
		font-size: 12.5px;
		font-weight: 800;
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	.mycards {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		align-items: center;
		font-size: 12.5px;
	}
	.evchip {
		min-height: var(--tap);
		padding: 6px 12px;
		border-radius: 999px;
		border: var(--b-thin);
		font-size: 12.5px;
		font-weight: 700;
		background: var(--surface);
		color: var(--ink);
	}
	.evchip.on {
		background: var(--hi);
		color: var(--on-hi);
	}
	.chap-nav {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		font-size: 12.5px;
		font-weight: 700;
	}
	.evlist {
		display: flex;
		flex-direction: column;
		gap: 2px;
		max-height: 240px;
		overflow-y: auto;
		border: var(--b);
		border-radius: var(--r);
		padding: 4px 10px;
		background: var(--surface);
	}
	.evp {
		display: grid;
		grid-template-columns: 36px 1fr;
		gap: 6px;
		padding: 8px 0;
		border-bottom: 1.5px solid var(--line);
	}
	.evp:last-child {
		border-bottom: 0;
	}
	.pn {
		font-weight: 800;
		font-size: 12.5px;
		padding-top: 6px;
		font-variant-numeric: tabular-nums;
	}
	.evp-sents {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.evs {
		min-height: var(--tap);
		padding: 6px 8px;
		border-radius: 8px;
		border: 1.5px solid transparent;
		background: transparent;
		color: var(--ink);
		font: 14.5px/1.55 var(--f-story);
		text-align: left;
		overflow-wrap: anywhere;
	}
	@media (hover: hover) {
		.evs:hover {
			background: var(--sunk);
		}
	}
	.evs.on {
		background: var(--hi-mark);
		border-color: var(--edge);
		font-weight: 600;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.chipb {
		min-height: var(--tap);
		padding: 6px 13px;
		border-radius: 999px;
		border: var(--b-thin);
		font-size: 13px;
		font-weight: 700;
		background: var(--surface);
		color: var(--ink);
	}
	.chipb.on {
		background: var(--ink);
		color: var(--surface);
	}
	input[type='text'] {
		min-height: var(--tap);
		padding: 8px 12px;
		border-radius: var(--r);
		border: var(--b);
		background: var(--surface);
		color: var(--ink);
		font: 600 14.5px/1.35 var(--f-ui);
	}
	.count {
		font-size: 12px;
		font-weight: 700;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}
	.count.ok {
		color: var(--ok);
	}
	.stake {
		display: flex;
		gap: 8px;
		align-items: flex-start;
		padding: 11px 12px;
		border-radius: var(--r);
		background: var(--tinta-soft);
		border: var(--b-thin);
		font-size: 13px;
		color: var(--ink);
		font-weight: 600;
	}
	.err-box {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 8px;
		padding: 10px 12px;
		border-radius: var(--r);
		border: var(--b-thin);
		background: var(--benang-soft);
		color: var(--benang);
		font-size: 13px;
		font-weight: 700;
	}
	.err-box p {
		margin: 0;
	}
	.err-line {
		margin: 0;
		padding: 10px 12px;
		border-radius: var(--r);
		border: var(--b-thin);
		background: var(--benang-soft);
		color: var(--benang);
		font-size: 13px;
		font-weight: 700;
	}
</style>
