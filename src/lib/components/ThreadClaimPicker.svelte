<script lang="ts">
	/**
	 * Pemilih klaim thread resmi (maks 2) dan penanda frasa thread baru (maks 2, gratis)
	 * di halaman tulis paragraf dan buat cerita. Mengirimkan JSON lewat input tersembunyi.
	 */
	import {
		THREAD_BONUS,
		THREAD_LABEL_MAX,
		THREAD_LABEL_MIN,
		THREAD_MAX_CLAIMS,
		THREAD_MAX_MARKS,
		checkThreadClaimWarnings,
		phraseInBody,
		type ThreadSubmissionItem
	} from '#lib/game/threads.ts';
	import type { WritableThread } from '#lib/server/threads.ts';
	import Button from './Button.svelte';
	import Icon from './Icon.svelte';

	interface Props {
		/** Daftar thread resmi yang terbuka. Kosong untuk cerita baru. */
		threads?: WritableThread[];
		/** Teks paragraf saat ini (untuk peringatan kata penting & validasi frasa). */
		body: string;
		/** Mode cerita: solo tidak menampilkan angka bonus tinta. */
		mode?: 'solo' | 'collab';
		/** Nama field input tersembunyi. */
		name?: string;
		/** Opsional: ref textarea untuk tombol "Tandai frasa terpilih". */
		getSelection?: () => string;
	}

	let {
		threads = [],
		body,
		mode = 'collab',
		name = 'thread_claims',
		getSelection
	}: Props = $props();

	let selectedClaims = $state<Record<string, 'touch' | 'close'>>({});
	let marks = $state<{ phrase: string; name: string }[]>([]);
	let phraseInput = $state('');
	let nameInput = $state('');
	let markError = $state('');

	const claimCount = $derived(Object.keys(selectedClaims).length);

	function toggleClaim(id: string) {
		if (selectedClaims[id]) {
			const next = { ...selectedClaims };
			delete next[id];
			selectedClaims = next;
			return;
		}
		if (claimCount >= THREAD_MAX_CLAIMS) return;
		const target = threads.find((t) => t.id === id);
		selectedClaims = {
			...selectedClaims,
			[id]: target?.kind === 'plot_hole' ? 'close' : 'touch'
		};
	}

	function setClaimAction(id: string, action: 'touch' | 'close') {
		if (!selectedClaims[id]) return;
		selectedClaims = { ...selectedClaims, [id]: action };
	}

	function useSelectedText() {
		markError = '';
		const picked = (getSelection?.() ?? '').replace(/\s+/g, ' ').trim();
		if (picked.length < THREAD_LABEL_MIN || picked.length > THREAD_LABEL_MAX) {
			markError = `Blok dulu frasa sepanjang ${THREAD_LABEL_MIN}–${THREAD_LABEL_MAX} karakter di dalam paragraf.`;
			return;
		}
		phraseInput = picked;
		if (!nameInput.trim()) nameInput = picked;
	}

	function addMark() {
		markError = '';
		const phrase = phraseInput.replace(/\s+/g, ' ').trim();
		const label = nameInput.replace(/\s+/g, ' ').trim() || phrase;
		if (marks.length >= THREAD_MAX_MARKS) {
			markError = `Maksimal ${THREAD_MAX_MARKS} frasa thread baru per paragraf.`;
			return;
		}
		if (phrase.length < THREAD_LABEL_MIN || phrase.length > THREAD_LABEL_MAX) {
			markError = `Frasa harus ${THREAD_LABEL_MIN}–${THREAD_LABEL_MAX} karakter.`;
			return;
		}
		if (!phraseInBody(body, phrase)) {
			markError = 'Frasa ini belum ada di dalam paragrafmu.';
			return;
		}
		if (marks.some((m) => m.phrase.toLowerCase() === phrase.toLowerCase())) {
			markError = 'Frasa ini sudah ditandai.';
			return;
		}
		marks = [...marks, { phrase, name: label }];
		phraseInput = '';
		nameInput = '';
	}

	function removeMark(index: number) {
		marks = marks.filter((_, i) => i !== index);
	}

	const activeClaimsMeta = $derived(
		Object.entries(selectedClaims)
			.map(([id, action]) => {
				const t = threads.find((x) => x.id === id);
				return t ? { id, name: t.name, action } : null;
			})
			.filter((x): x is NonNullable<typeof x> => x !== null)
	);

	const claimWarnings = $derived(checkThreadClaimWarnings(activeClaimsMeta, body));
	const missingMarkWarnings = $derived(
		marks
			.filter((m) => !phraseInBody(body, m.phrase))
			.map(
				(m) =>
					`Frasa thread baru “${m.phrase}” sudah tidak ditemukan di paragrafmu. Perbaiki atau hapus tandanya sebelum mengirim.`
			)
	);

	const payload = $derived<ThreadSubmissionItem[]>([
		...activeClaimsMeta.map((c) => ({
			kind: 'claim' as const,
			thread_id: c.id,
			action: c.action
		})),
		...marks.map((m) => ({
			kind: 'open' as const,
			phrase: m.phrase,
			name: m.name
		}))
	]);
</script>

<input type="hidden" {name} value={JSON.stringify(payload)} />

{#if threads.length > 0}
	<section class="box" aria-label="Ambil atau tutup thread">
		<div class="box-head">
			<b>Ambil atau tutup thread resmi</b>
			<span class="muted">
				Maks {THREAD_MAX_CLAIMS} · terpilih {claimCount}/{THREAD_MAX_CLAIMS}
			</span>
		</div>

		<div class="claims">
			{#each threads as t (t.id)}
				{@const action = selectedClaims[t.id]}
				{@const disabled = !t.hasOriginCard || (!action && claimCount >= THREAD_MAX_CLAIMS)}
				<div class="take" class:picked={Boolean(action)} class:locked={!t.hasOriginCard}>
					<label class="take-main">
						<input
							type="checkbox"
							checked={Boolean(action)}
							{disabled}
							onchange={() => toggleClaim(t.id)}
						/>
						<span class="take-title">
							<b>
								{#if t.kind === 'plot_hole'}[Plot hole]
								{/if}{t.name}
							</b>
							<small class:ok={t.hasOriginCard}>
								{#if t.hasOriginCard}
									<Icon name="check" size={13} /> Punya kartu ¶{t.openedParagraphIdx} · terakhir ¶{t.lastParagraphIdx}
								{:else}
									<Icon name="lock" size={12} /> Butuh kartu kutipan dari ¶{t.openedParagraphIdx}
								{/if}
							</small>
						</span>
						{#if mode === 'collab'}
							<span class="bonus">
								+{t.kind === 'plot_hole' && action !== 'touch'
									? THREAD_BONUS.closePlotHole
									: action === 'close'
										? t.bonus + THREAD_BONUS.close
										: t.bonus}
							</span>
						{/if}
					</label>

					{#if action}
						<div class="mode-row" role="radiogroup" aria-label="Aksi untuk {t.name}">
							<label class="mode-opt" class:on={action === 'touch'}>
								<input
									type="radio"
									name="action-{t.id}"
									value="touch"
									checked={action === 'touch'}
									onchange={() => setClaimAction(t.id, 'touch')}
								/>
								<span>Ambil thread</span>
							</label>
							<label class="mode-opt" class:on={action === 'close'}>
								<input
									type="radio"
									name="action-{t.id}"
									value="close"
									checked={action === 'close'}
									onchange={() => setClaimAction(t.id, 'close')}
								/>
								<span>
									{t.kind === 'plot_hole' ? 'Tambal luka kontinuitas' : 'Tutup thread'}{mode ===
									'collab'
										? ` (+${t.kind === 'plot_hole' ? THREAD_BONUS.closePlotHole : THREAD_BONUS.close})`
										: ''}
								</span>
							</label>
						</div>
					{/if}
				</div>
			{/each}
		</div>
	</section>
{/if}

<details class="box" open={marks.length > 0}>
	<summary class="box-head summary">
		<b>Tandai frasa sebagai thread baru (opsional)</b>
		<span class="muted">Gratis · {marks.length}/{THREAD_MAX_MARKS}</span>
	</summary>
	<p class="hint">
		Tandai benda, tokoh, atau misteri dari paragrafmu. Thread baru langsung resmi kalau paragraf ini
		masuk narasi.
	</p>

	{#if marks.length > 0}
		<ul class="marks">
			{#each marks as m, i (m.phrase)}
				<li>
					<span>
						<b>{m.name}</b>
						{#if m.name !== m.phrase}<small>frasa: “{m.phrase}”</small>{/if}
					</span>
					<button
						type="button"
						class="rm"
						onclick={() => removeMark(i)}
						aria-label="Hapus tanda thread {m.name}"
					>
						Hapus
					</button>
				</li>
			{/each}
		</ul>
	{/if}

	{#if marks.length < THREAD_MAX_MARKS}
		<div class="mark-inputs">
			<div class="field">
				<label for="mark-phrase">Frasa di paragrafmu</label>
				<input
					id="mark-phrase"
					type="text"
					bind:value={phraseInput}
					maxlength={THREAD_LABEL_MAX}
					placeholder="Misal: kunci kuningan"
					autocomplete="off"
				/>
			</div>
			<div class="field">
				<label for="mark-name">Nama thread (opsional)</label>
				<input
					id="mark-name"
					type="text"
					bind:value={nameInput}
					maxlength={THREAD_LABEL_MAX}
					placeholder="Kosongkan untuk memakai frasa"
					autocomplete="off"
				/>
			</div>
			<div class="mark-actions">
				{#if getSelection}
					<Button type="button" size="sm" onclick={useSelectedText}>Tandai frasa terpilih</Button>
				{/if}
				<Button type="button" size="sm" onclick={addMark}>Tambah tanda</Button>
			</div>
			{#if markError}<p class="warn-line" role="alert">{markError}</p>{/if}
		</div>
	{/if}
</details>

<div aria-live="polite" class="warnings">
	{#each claimWarnings as w (w)}
		<p class="warn-line">{w}</p>
	{/each}
	{#each missingMarkWarnings as w (w)}
		<p class="warn-line">{w}</p>
	{/each}
</div>

<style>
	.box {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 12px 14px;
		border-radius: var(--r);
		border: var(--b-thin);
		background: var(--sunk);
	}
	.box-head {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		gap: 4px 10px;
		font-size: 13.5px;
	}
	.summary {
		cursor: pointer;
		min-height: var(--tap);
		list-style: none;
	}
	.summary::-webkit-details-marker {
		display: none;
	}
	/* Tanda bahwa kotak ini bisa dibuka dan ditutup. */
	.summary b::before {
		content: '+';
		display: inline-block;
		width: 1.1em;
	}
	.box[open] > .summary b::before {
		content: '−';
	}
	.hint {
		font-size: 12.5px;
		color: var(--muted);
		font-weight: 600;
		margin: 0;
	}
	.claims {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.take {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 10px 12px;
		border-radius: var(--r);
		border: var(--b-thin);
		background: var(--surface);
	}
	.take.picked {
		box-shadow: var(--sh-s);
		border-color: var(--edge);
	}
	.take.locked {
		opacity: 0.72;
	}
	.take-main {
		display: grid;
		grid-template-columns: auto 1fr auto;
		align-items: center;
		gap: 10px;
		min-height: var(--tap);
		cursor: pointer;
	}
	.take.locked .take-main {
		cursor: default;
	}
	.take-main input {
		width: 20px;
		height: 20px;
		margin: 0;
		accent-color: var(--tinta);
	}
	.take-title {
		display: flex;
		flex-direction: column;
		gap: 2px;
		font-size: 14px;
	}
	.take-title small {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		font-size: 12px;
		color: var(--muted);
		font-weight: 600;
	}
	.take-title small.ok {
		color: var(--ok);
		font-weight: 700;
	}
	.bonus {
		display: inline-flex;
		align-items: center;
		padding: 2px 8px;
		border-radius: 999px;
		background: var(--pink);
		color: var(--on-hi);
		border: var(--b-thin);
		font-size: 12.5px;
		font-weight: 800;
		font-variant-numeric: tabular-nums;
	}
	.mode-row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		padding-left: 30px;
	}
	.mode-opt {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: var(--tap);
		padding: 0 12px;
		border-radius: var(--r);
		border: var(--b-thin);
		background: var(--surface);
		font-size: 13px;
		font-weight: 700;
		cursor: pointer;
	}
	.mode-opt.on {
		background: var(--hi);
		color: var(--on-hi);
	}
	.mode-opt input {
		width: 16px;
		height: 16px;
		margin: 0;
		accent-color: var(--tinta);
	}
	.marks {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.marks li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		padding: 6px 10px;
		border-radius: var(--r-s);
		border: var(--b-thin);
		background: var(--pink-mark);
		font-size: 13.5px;
	}
	.marks li span {
		display: flex;
		flex-direction: column;
	}
	.marks small {
		font-size: 12px;
		color: var(--ink);
		opacity: 0.85;
	}
	.rm {
		min-height: var(--tap);
		padding: 0 8px;
		font-size: 13px;
		font-weight: 800;
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	.mark-inputs {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.field label {
		font-size: 12.5px;
		font-weight: 800;
	}
	.field input {
		min-height: var(--tap);
		padding: 8px 11px;
		border-radius: var(--r);
		border: var(--b-thin);
		background: var(--surface);
		color: var(--ink);
		font: 600 14.5px/1.3 var(--f-ui);
	}
	.mark-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.warnings {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.warn-line {
		margin: 0;
		padding: 9px 11px;
		border-radius: var(--r);
		border: var(--b-thin);
		background: var(--warn-soft);
		color: var(--warn);
		font-size: 13px;
		font-weight: 700;
	}
</style>
