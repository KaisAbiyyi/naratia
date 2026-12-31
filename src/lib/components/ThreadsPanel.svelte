<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { ECONOMY } from '#lib/game/economy.ts';
	import { THREAD_BONUS, THREAD_LABEL_MAX, THREAD_LABEL_MIN } from '#lib/game/threads.ts';
	import { noCopy } from '#lib/reading/no-copy.ts';
	import type { BoardThread, ThreadsTab } from '#lib/server/threads.ts';
	import { toast } from '#lib/toast.svelte.ts';
	import Button from './Button.svelte';
	import Icon from './Icon.svelte';
	import Pill from './Pill.svelte';
	import Sheet from './Sheet.svelte';

	interface Props {
		slug: string;
		mode: 'solo' | 'collab';
		status: string;
		signedIn: boolean;
		threads: ThreadsTab;
		error?: string | null;
	}

	let { slug, mode, status, signedIn, threads, error = null }: Props = $props();

	const base = $derived(resolve('/cerita/[slug]', { slug }));
	const loginHref = $derived(
		`${resolve('/masuk')}?next=${encodeURIComponent(`${base}?tab=threads`)}`
	);
	const canInteract = $derived(signedIn && status === 'active');

	let selectedId = $state<string | null>(null);
	const selected = $derived<BoardThread | null>(
		threads.open.find((t) => t.id === selectedId) ??
			threads.closed.find((t) => t.id === selectedId) ??
			null
	);

	let proposeOpen = $state(false);
	let pickedCardId = $state('');
	let proposeName = $state('');
	let proposing = $state(false);
	let supportingId = $state<string | null>(null);

	$effect(() => {
		if (proposeOpen && !pickedCardId && threads.myCards.length > 0) {
			pickedCardId = threads.myCards[0].id;
		}
	});

	const dots = (stale: number) => Array.from({ length: 6 }, (_, i) => i < Math.min(stale, 6));
	const staleText = (t: BoardThread) =>
		t.crossChapter
			? `Lintas bab · ${t.stale === 0 ? 'bab baru' : `${t.stale} paragraf lalu`}`
			: t.stale === 0
				? 'baru disentuh'
				: `${t.stale} paragraf tidak disentuh`;
</script>

{#if threads.failed}
	<p class="note-box bad" role="alert">
		Sebagian daftar thread belum bisa dimuat. Muat ulang halaman ini.
	</p>
{/if}

{#if error}
	<p class="note-box bad" role="alert">{error}</p>
{/if}

<p class="lead">
	Benang cerita yang belum selesai. Makin lama tidak disentuh, makin besar bonusnya{mode === 'solo'
		? ' (di cerita solo, thread tetap tercatat tanpa perpindahan tinta)'
		: ''}.
</p>

{#if threads.open.length > 0}
	<div class="list">
		{#each threads.open as t (t.id)}
			<button
				type="button"
				class="tcard"
				class:plothole={t.kind === 'plot_hole'}
				onclick={() => (selectedId = t.id)}
			>
				<span class="trow">
					<span class="tname">
						{#if t.kind === 'plot_hole'}<span class="ph-tag">Plot hole</span>{/if}
						{t.name}
					</span>
					{#if mode === 'collab'}
						<span class="bonus">
							+{t.kind === 'plot_hole' ? THREAD_BONUS.closePlotHole : t.bonus}
						</span>
					{/if}
				</span>
				<span class="stale">
					<span class="dots" aria-hidden="true">
						{#each dots(t.stale) as filled, i (i)}
							<i class:f={filled}></i>
						{/each}
					</span>
					<span>{staleText(t)}</span>
				</span>
				<span class="tmeta">
					dibuka ¶{t.openedParagraphIdx} · terakhir disentuh ¶{t.lastParagraphIdx}
					{#if t.source === 'reader' && t.supportCount > 0}
						· {t.supportCount} dukungan
					{/if}
				</span>
				<span class="own" class:ok={t.hasOriginCard}>
					{#if t.hasOriginCard}
						<Icon name="check" size={14} /> kamu punya kartu ¶{t.openedParagraphIdx}
					{:else}
						<Icon name="lock" size={13} /> butuh kartu dari ¶{t.openedParagraphIdx} untuk mengambil
					{/if}
				</span>
			</button>
		{/each}
	</div>
{:else}
	<p class="note-box empty">
		Belum ada thread resmi di cerita ini. Penulis bisa menandai frasa saat menulis, atau pembaca
		bisa mengusulkan dari kartu kutipan.
	</p>
{/if}

<div class="sec-row">
	<h2 class="sec">Usulan pembaca</h2>
	{#if canInteract}
		<Button size="sm" onclick={() => (proposeOpen = true)}>Usulkan thread</Button>
	{:else if !signedIn && status === 'active'}
		<Button size="sm" href={loginHref}>Masuk untuk mengusulkan</Button>
	{/if}
</div>

{#if threads.proposed.length > 0}
	<div class="list">
		{#each threads.proposed as p (p.id)}
			<article class="tcard prop" aria-label="Usulan: {p.name}">
				<span class="tname">{p.name}</span>
				<blockquote class="mini-q" {@attach noCopy}>“{p.originQuote}”</blockquote>
				<span class="tmeta">
					¶{p.openedParagraphIdx} · diusulkan {p.proposer} · {p.supportCount} dari {p.supportNeeded}
					dukungan
				</span>
				{#if p.supportedByMe}
					<Pill tone="ok">Sudah kamu dukung</Pill>
				{:else if canInteract}
					<form
						method="POST"
						action="?/dukung_thread&tab=threads"
						use:enhance={() => {
							supportingId = p.id;
							return async ({ result, update }) => {
								await update();
								supportingId = null;
								if (result.type === 'success') {
									const data = result.data as { promoted?: boolean } | undefined;
									toast.show(
										data?.promoted
											? 'Dukungan tercatat. Usulan ini resmi menjadi thread!'
											: 'Dukungan tercatat.'
									);
								}
							};
						}}
					>
						<input type="hidden" name="thread" value={p.id} />
						<Button type="submit" size="sm" disabled={supportingId !== null}>
							{supportingId === p.id ? 'Menyimpan…' : 'Dukung'}
						</Button>
					</form>
				{:else if !signedIn && status === 'active'}
					<Button size="sm" href={loginHref}>Masuk untuk mendukung</Button>
				{/if}
			</article>
		{/each}
	</div>
{:else}
	<p class="note-box empty">
		Belum ada usulan pembaca. Simpan kartu kutipan di narasi, lalu usulkan benang cerita baru.
	</p>
{/if}

{#if threads.closed.length > 0}
	<h2 class="sec">Thread ditutup</h2>
	<div class="list">
		{#each threads.closed as t (t.id)}
			<button type="button" class="tcard closed" onclick={() => (selectedId = t.id)}>
				<span class="trow">
					<span class="tname">{t.name}</span>
					<Pill tone="ok">Ditutup</Pill>
				</span>
				<span class="tmeta">
					dibuka ¶{t.openedParagraphIdx} · ditutup ¶{t.lastParagraphIdx}
					{#if t.closedBy}oleh {t.closedBy}{/if}
				</span>
			</button>
		{/each}
	</div>
{/if}

<Sheet
	bind:open={
		() => selected !== null,
		(open) => {
			if (!open) selectedId = null;
		}
	}
	title={selected?.name ?? 'Thread'}
>
	{#if selected}
		<div class="trow2">
			{#if mode === 'collab' && selected.status === 'open'}
				<span class="bonus big">
					+{selected.kind === 'plot_hole' ? THREAD_BONUS.closePlotHole : selected.bonus}
				</span>
			{/if}
			<span>
				{#if selected.kind === 'plot_hole' && selected.status === 'open'}
					Luka kontinuitas · tambal di narasi untuk +{THREAD_BONUS.closePlotHole}
				{:else if selected.status === 'closed'}
					Ditutup di ¶{selected.lastParagraphIdx}
				{:else}
					{staleText(selected)}
				{/if}
			</span>
		</div>

		<blockquote class="q" {@attach noCopy}>
			{selected.originQuote}
			<cite>Kutipan asal · ¶{selected.openedParagraphIdx}</cite>
		</blockquote>

		<dl class="kv">
			<dt>Dibuka</dt>
			<dd>¶{selected.openedParagraphIdx} oleh {selected.openedBy}</dd>
			<dt>Terakhir disentuh</dt>
			<dd>¶{selected.lastParagraphIdx} (Bab {selected.lastChapterNumber})</dd>
			<dt>Status</dt>
			<dd>{selected.status === 'closed' ? 'Ditutup' : 'Terbuka'}</dd>
			{#if selected.source === 'reader' && selected.proposer}
				<dt>Diusulkan</dt>
				<dd>{selected.proposer} ({selected.supportCount} dukungan)</dd>
			{/if}
		</dl>

		{#if selected.status === 'open'}
			<div class="req" class:ok={selected.hasOriginCard}>
				<Icon name={selected.hasOriginCard ? 'check' : 'lock'} size={15} />
				<span>
					Syarat mengambil: punya kartu kutipan dari kutipan asal (¶{selected.openedParagraphIdx}).
					{#if selected.hasOriginCard}
						Kamu punya.
					{:else}
						Kamu belum punya.
						<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
						<a
							href="{base}?bab={selected.openedChapterNumber}#p-{selected.openedParagraphIdx}"
							onclick={() => (selectedId = null)}
						>
							Buka ¶{selected.openedParagraphIdx} di narasi
						</a>
					{/if}
				</span>
			</div>
			<p class="note">
				Ambil atau tutup thread ini saat menulis paragraf baru, lalu sebut kata pentingnya di
				paragrafmu.{mode === 'collab'
					? ' Kalau paragrafmu menang dengan minimal satu suara, bonusnya cair.'
					: ''}
			</p>
		{/if}

		{#if mode === 'collab'}
			<h4 class="subh">Bonus thread</h4>
			<table class="bt">
				<tbody>
					<tr><td>Disentuh biasa</td><td>+{THREAD_BONUS.touchNormal}</td></tr>
					<tr><td>Basi, 5 paragraf atau lebih</td><td>+{THREAD_BONUS.touchStale}</td></tr>
					<tr><td>Lintas bab</td><td>+{THREAD_BONUS.touchCrossChapter}</td></tr>
					<tr><td>Menutup thread (tambahan di atasnya)</td><td>+{THREAD_BONUS.close}</td></tr>
					<tr>
						<td>Menambal luka kontinuitas (plot hole)</td><td>+{THREAD_BONUS.closePlotHole}</td>
					</tr>
					<tr>
						<td>Pengusul, saat threadnya pertama diambil orang lain</td><td>
							+{THREAD_BONUS.proposer}
						</td>
					</tr>
				</tbody>
			</table>
		{/if}
	{/if}
</Sheet>

<Sheet bind:open={proposeOpen} title="Usulkan thread">
	{#if threads.myCards.length === 0}
		<p class="note">
			Kamu belum punya kartu kutipan di cerita ini. Buka tab Narasi, lalu ketuk kalimat untuk
			menyimpan kartu terlebih dahulu.
		</p>
		<Button variant="primary" block href={base} onclick={() => (proposeOpen = false)}>
			Ke tab Narasi
		</Button>
	{:else}
		<form
			method="POST"
			action="?/usul_thread&tab=threads"
			class="propose-form"
			use:enhance={() => {
				proposing = true;
				return async ({ result, update }) => {
					await update({ reset: false });
					proposing = false;
					if (result.type === 'success') {
						const data = result.data as { merged?: boolean; promoted?: boolean } | undefined;
						proposeOpen = false;
						proposeName = '';
						toast.show(
							data?.promoted
								? 'Usulanmu digabung dan langsung menjadi thread resmi!'
								: data?.merged
									? 'Kutipannya tumpang tindih dengan thread yang ada, jadi digabung otomatis.'
									: 'Usulan thread dikirim. Butuh 3 dukungan agar menjadi resmi.'
						);
					}
				};
			}}
		>
			<div class="field">
				<label for="propose-name">Nama thread</label>
				<input
					id="propose-name"
					name="nama"
					type="text"
					bind:value={proposeName}
					minlength={THREAD_LABEL_MIN}
					maxlength={THREAD_LABEL_MAX}
					required
					placeholder="Misal: Kunci pintu ruang lampu"
					autocomplete="off"
				/>
			</div>

			<fieldset class="cards-pick">
				<legend>Pilih kartu kutipan ({threads.myCards.length})</legend>
				{#each threads.myCards as c (c.id)}
					<label class="card-choice" class:selected={pickedCardId === c.id}>
						<input type="radio" name="kartu" value={c.id} bind:group={pickedCardId} required />
						<span>
							<b>¶{c.idx} · nilai {c.value}</b>
							<em {@attach noCopy}>“{c.snapshot}”</em>
						</span>
					</label>
				{/each}
			</fieldset>

			<p class="note">
				Pengusul dihitung 1 dukungan. Usulan jadi thread resmi setelah 3 dukungan, dan digabung
				otomatis kalau kutipannya tumpang tindih.{mode === 'collab'
					? ' Mengusulkan thread baru dikenai 3 tinta (pengusul dapat +10 saat pertama kali diambil orang lain).'
					: ''}
			</p>

			{#if error}<p class="note-box bad" role="alert">{error}</p>{/if}

			<Button
				type="submit"
				variant="primary"
				block
				disabled={proposing || proposeName.trim().length < THREAD_LABEL_MIN || !pickedCardId}
			>
				{proposing
					? 'Mengirim…'
					: mode === 'collab'
						? `Kirim usulan thread · −${ECONOMY.threadProposeCost} tinta`
						: 'Kirim usulan thread'}
			</Button>
		</form>
	{/if}
</Sheet>

<style>
	.lead {
		margin: 0;
		color: var(--muted);
		font-size: 14px;
		font-weight: 600;
	}
	.list {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.sec-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		margin-top: 8px;
	}
	.tcard {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 7px;
		width: 100%;
		padding: 14px;
		border-radius: var(--r-l);
		border: var(--b);
		background: var(--surface);
		box-shadow: var(--sh);
		text-align: left;
	}
	button.tcard:active {
		transform: translate(2px, 2px);
		box-shadow: none;
	}
	.tcard.prop {
		background: var(--sunk);
		border-style: dashed;
		box-shadow: none;
	}
	.tcard.closed {
		background: var(--sunk);
		box-shadow: none;
		opacity: 0.88;
	}
	.tcard.plothole {
		background: var(--benang-soft);
	}
	.ph-tag {
		display: inline-block;
		margin-right: 6px;
		padding: 1px 7px;
		border-radius: 999px;
		border: 1.5px solid var(--edge);
		background: var(--surface);
		color: var(--benang);
		font-size: 11px;
		font-weight: 800;
		text-transform: uppercase;
		vertical-align: middle;
	}
	.trow {
		display: flex;
		width: 100%;
		justify-content: space-between;
		align-items: center;
		gap: 10px;
	}
	.tname {
		font-weight: 800;
		font-size: 15.5px;
		letter-spacing: -0.01em;
		overflow-wrap: anywhere;
	}
	.bonus {
		flex: none;
		display: inline-flex;
		align-items: center;
		padding: 2px 9px;
		border-radius: 999px;
		background: var(--pink);
		color: var(--on-hi);
		border: var(--b-thin);
		font-weight: 800;
		font-size: 12.5px;
		font-variant-numeric: tabular-nums;
	}
	.bonus.big {
		font-size: 15px;
		padding: 3px 11px;
	}
	.stale {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 12.5px;
		color: var(--benang);
		font-weight: 700;
	}
	.dots {
		display: inline-flex;
		gap: 3px;
	}
	.dots i {
		width: 10px;
		height: 10px;
		border-radius: 3px;
		background: var(--surface);
		border: 1.5px solid var(--edge);
	}
	.dots i.f {
		background: var(--pink);
	}
	.tmeta {
		font-size: 12.5px;
		color: var(--muted);
		font-weight: 600;
	}
	.own {
		font-size: 12.5px;
		color: var(--muted);
		display: inline-flex;
		align-items: center;
		gap: 5px;
		font-weight: 600;
	}
	.own.ok {
		color: var(--ok);
		font-weight: 800;
	}
	.mini-q {
		margin: 0;
		font: 14px/1.5 var(--f-story);
		color: var(--ink);
		overflow-wrap: anywhere;
	}
	.note-box {
		padding: 12px 14px;
		border-radius: var(--r);
		border: var(--b-thin);
		background: var(--surface);
		font-size: 13px;
		font-weight: 600;
	}
	.note-box.bad {
		background: var(--benang-soft);
		color: var(--benang);
	}
	.note-box.empty {
		border-style: dashed;
		background: var(--sunk);
		color: var(--muted);
	}
	.trow2 {
		display: flex;
		align-items: center;
		gap: 10px;
		font-size: 13.5px;
		color: var(--benang);
		font-weight: 700;
	}
	.q {
		margin: 0;
		padding: 10px 12px;
		border: var(--b-thin);
		border-left-width: 6px;
		background: var(--sunk);
		border-radius: var(--r-s);
		font: 15px/1.6 var(--f-story);
		overflow-wrap: anywhere;
	}
	.q cite {
		display: block;
		margin-top: 4px;
		font: 700 12px var(--f-ui);
		color: var(--muted);
		font-style: normal;
	}
	.kv {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 4px 14px;
		margin: 0;
		font-size: 13.5px;
	}
	.kv dt {
		color: var(--muted);
		font-weight: 600;
	}
	.kv dd {
		margin: 0;
		font-weight: 700;
	}
	.req {
		display: flex;
		gap: 8px;
		align-items: flex-start;
		padding: 10px 12px;
		border-radius: var(--r);
		background: var(--sunk);
		border: var(--b-thin);
		font-size: 13px;
		font-weight: 600;
	}
	.req.ok {
		background: var(--ok-soft);
		color: var(--ok);
	}
	.req a {
		color: var(--ink);
		font-weight: 800;
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	.note {
		font-size: 13px;
		color: var(--muted);
		font-weight: 600;
		margin: 0;
	}
	.subh {
		margin: 6px 0 0;
		font-size: 14px;
		font-weight: 800;
	}
	.bt {
		width: 100%;
		border-collapse: collapse;
		font-size: 13px;
	}
	.bt td {
		padding: 6px 0;
		border-bottom: 1.5px solid var(--line);
	}
	.bt td:last-child {
		text-align: right;
		font-weight: 800;
		color: var(--benang);
		font-variant-numeric: tabular-nums;
	}
	.propose-form {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.field label,
	.cards-pick legend {
		font-size: 13px;
		font-weight: 800;
	}
	.field input {
		min-height: var(--tap);
		padding: 8px 12px;
		border-radius: var(--r);
		border: var(--b);
		background: var(--surface);
		color: var(--ink);
		font: 600 15px/1.3 var(--f-ui);
	}
	.cards-pick {
		display: flex;
		flex-direction: column;
		gap: 8px;
		border: 0;
		margin: 0;
		padding: 0;
		min-width: 0;
	}
	.cards-pick legend {
		padding: 0;
		margin-bottom: 6px;
	}
	.card-choice {
		display: flex;
		align-items: flex-start;
		gap: 10px;
		min-height: var(--tap);
		padding: 10px 12px;
		border-radius: var(--r);
		border: var(--b-thin);
		background: var(--surface);
		cursor: pointer;
	}
	.card-choice.selected {
		background: var(--hi);
		color: var(--on-hi);
	}
	.card-choice input {
		width: 18px;
		height: 18px;
		margin: 2px 0 0;
		flex: none;
		accent-color: var(--tinta);
	}
	.card-choice span {
		display: flex;
		flex-direction: column;
		gap: 2px;
		font-size: 13px;
	}
	.card-choice em {
		font: 14px/1.5 var(--f-story);
		font-style: normal;
	}
</style>
