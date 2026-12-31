<script lang="ts">
	import { ECONOMY, formatDelta } from '#lib/game/economy.ts';
	import { timeAgo } from '#lib/story/format.ts';
	import Button from './Button.svelte';
	import Sheet from './Sheet.svelte';

	interface LedgerItem {
		id: number;
		delta: number;
		balanceAfter: number;
		reason: string;
		label: string;
		createdAt: string;
	}

	interface LedgerResponse {
		balance: number;
		dailyUsed: number;
		dailyCap: number;
		items: LedgerItem[];
		nextBefore: number | null;
	}

	interface Props {
		open: boolean;
		balance: number | null;
	}

	let { open = $bindable(false), balance }: Props = $props();

	let items = $state<LedgerItem[] | null>(null);
	let liveBalance = $state<number | null>(null);
	let dailyUsed = $state(0);
	let dailyCap = $state<number>(ECONOMY.dailyReadVoteCap);
	let nextBefore = $state<number | null>(null);
	let error = $state('');
	let loadingMore = $state(false);

	const shownBalance = $derived(liveBalance ?? balance);
	const dailyPct = $derived(Math.min(100, Math.round((dailyUsed / Math.max(1, dailyCap)) * 100)));

	async function loadFirst() {
		error = '';
		items = null;
		nextBefore = null;
		try {
			const res = await fetch('/api/tinta?limit=20');
			if (!res.ok) {
				const err = (await res.json().catch(() => null)) as { error?: string } | null;
				throw new Error(err?.error ?? 'Riwayat tinta belum bisa dimuat.');
			}
			const data = (await res.json()) as LedgerResponse;
			liveBalance = data.balance;
			dailyUsed = data.dailyUsed;
			dailyCap = data.dailyCap;
			items = data.items;
			nextBefore = data.nextBefore;
		} catch (e) {
			error = (e as Error).message || 'Riwayat tinta belum bisa dimuat.';
		}
	}

	async function loadMore() {
		if (!nextBefore || loadingMore) return;
		loadingMore = true;
		error = '';
		try {
			const res = await fetch(`/api/tinta?before=${nextBefore}&limit=20`);
			if (!res.ok) throw new Error('Gagal memuat riwayat berikutnya.');
			const data = (await res.json()) as LedgerResponse;
			items = [...(items ?? []), ...data.items];
			nextBefore = data.nextBefore;
		} catch (e) {
			error = (e as Error).message || 'Gagal memuat riwayat berikutnya.';
		} finally {
			loadingMore = false;
		}
	}

	$effect(() => {
		if (open) void loadFirst();
	});
</script>

<Sheet
	bind:open
	title={shownBalance === null ? 'Riwayat tinta' : `Riwayat tinta · ${shownBalance}`}
>
	<div class="daily" aria-label="Batas tinta harian baca dan suara">
		<div class="daily-row">
			<span>Jatah baca &amp; suara hari ini (WIB)</span>
			<b>{dailyUsed}/{dailyCap}</b>
		</div>
		<span
			class="bar"
			role="progressbar"
			aria-valuenow={dailyUsed}
			aria-valuemin={0}
			aria-valuemax={dailyCap}
		>
			<i style:width="{dailyPct}%"></i>
		</span>
		{#if dailyUsed >= dailyCap}
			<small>
				Batas harian tercapai. Status terbaca dan gerbang membaca tetap berjalan normal.
			</small>
		{/if}
	</div>

	{#if error}
		<p class="err" role="alert">{error}</p>
		<Button size="sm" onclick={loadFirst}>Coba lagi</Button>
	{:else if !items}
		<p class="muted" role="status">Memuat riwayat tinta…</p>
	{:else if items.length === 0}
		<p class="muted">Belum ada catatan tinta.</p>
	{:else}
		<table class="ledger">
			<thead>
				<tr>
					<th>Keterangan</th>
					<th>Tinta</th>
					<th>Saldo</th>
				</tr>
			</thead>
			<tbody>
				{#each items as item (item.id)}
					<tr>
						<td>
							<span class="lbl">{item.label}</span>
							<small class="ago">{timeAgo(item.createdAt, new Date())}</small>
						</td>
						<td class:pos={item.delta > 0} class:neg={item.delta < 0}>
							{formatDelta(item.delta)}
						</td>
						<td class="bal">{item.balanceAfter}</td>
					</tr>
				{/each}
			</tbody>
		</table>

		{#if nextBefore !== null}
			<Button size="sm" block onclick={loadMore} disabled={loadingMore}>
				{loadingMore ? 'Memuat…' : 'Muat lebih banyak'}
			</Button>
		{/if}
	{/if}

	<p class="note">
		Tinta dipakai untuk mengirim kandidat ({ECONOMY.candidateSubmitCost}), bertaruh di keberatan ({ECONOMY.objectionStake}),
		mengusulkan thread ({ECONOMY.threadProposeCost}), dan membuat cerita kolaborasi ({ECONOMY.storyCreateCollabCost}).
		Menulis di cerita solo gratis dan tidak menghasilkan tinta.
	</p>
</Sheet>

<style>
	.daily {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 10px 12px;
		border-radius: var(--r);
		border: var(--b-thin);
		background: var(--sunk);
		font-size: 13px;
	}
	.daily-row {
		display: flex;
		justify-content: space-between;
		gap: 8px;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}
	.daily small {
		font-size: 12px;
		color: var(--muted);
		font-weight: 600;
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
	.ledger {
		width: 100%;
		border-collapse: collapse;
		font-size: 13.5px;
		font-variant-numeric: tabular-nums;
	}
	.ledger th {
		text-align: left;
		font-size: 11.5px;
		letter-spacing: 0.05em;
		text-transform: uppercase;
		color: var(--muted);
		padding: 0 0 6px;
		border-bottom: var(--b-thin);
	}
	.ledger th:nth-child(2),
	.ledger th:nth-child(3),
	.ledger td:nth-child(2),
	.ledger td:nth-child(3) {
		text-align: right;
		padding-left: 10px;
		white-space: nowrap;
	}
	.ledger td {
		padding: 8px 0;
		border-bottom: 1.5px solid var(--line);
		vertical-align: top;
	}
	.lbl {
		display: block;
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.ago {
		display: block;
		font-size: 11.5px;
		color: var(--muted);
		font-weight: 600;
	}
	.pos {
		color: var(--ok);
		font-weight: 800;
	}
	.neg {
		color: var(--benang);
		font-weight: 800;
	}
	.bal {
		color: var(--muted);
		font-weight: 700;
	}
	.err {
		padding: 10px 12px;
		border-radius: var(--r);
		border: var(--b-thin);
		background: var(--benang-soft);
		color: var(--benang);
		font-size: 13px;
		font-weight: 700;
	}
	.note {
		font-size: 12.5px;
		color: var(--muted);
		font-weight: 600;
		margin: 4px 0 0;
	}
</style>
