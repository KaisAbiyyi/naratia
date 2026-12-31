<script lang="ts">
	import { OBJECTION_VALID_PAYOUT } from '#lib/game/continuity.ts';
	import { ECONOMY, roundWinPayout } from '#lib/game/economy.ts';
	import { noCopy } from '#lib/reading/no-copy.ts';
	import type { RoundTab } from '#lib/server/round.ts';
	import Button from './Button.svelte';
	import Pill from './Pill.svelte';
	import Sheet from './Sheet.svelte';

	interface Props {
		last: NonNullable<RoundTab['last']>;
		/** Tautan ke paragraf pemenang di narasi. */
		narrativeHref: string;
	}

	let { last, narrativeHref }: Props = $props();

	let open = $state(false);
	const winner = $derived(last.rows.find((r) => r.winner));
	const cleanLosers = $derived(last.rows.filter((r) => !r.winner && !r.disqualified && r.ink > 0));
	const disqualifiedRows = $derived(last.rows.filter((r) => r.disqualified));
	const winPay = $derived(roundWinPayout(last.preset));
	const most = $derived(Math.max(1, ...last.rows.map((r) => r.votes)));
</script>

<section class="result" aria-label="Hasil ronde {last.number}">
	<h2 class="sec">Ronde {last.number} · selesai</h2>
	{#if winner}
		<p>
			<b>{winner.mine ? 'Kamu' : winner.author}</b> menang dan tulisannya jadi ¶{last.paragraph}.
		</p>
	{:else}
		<p>Ditutup tanpa pemenang karena tidak ada kandidat.</p>
	{/if}
	{#if last.rows.length > 0}
		<Button block onclick={() => (open = true)}>Lihat hasil ronde {last.number}</Button>
	{/if}
</section>

<Sheet bind:open title="Ronde {last.number} ditutup">
	<ol>
		<li>
			{#if last.objections.length === 0}
				<b>Tidak ada keberatan</b>
				<p>Semua kandidat ikut dihitung.</p>
			{:else}
				<b>Keberatan diputus</b>
				{#each last.objections as ob (ob.id)}
					<div class="obj-res">
						<div class="bonus-row">
							<span>
								<b>{ob.candidateName}</b> ({ob.reasonLabel})
							</span>
							{#if ob.status === 'valid'}
								<span class="val">+{OBJECTION_VALID_PAYOUT}</span>
							{:else if ob.status === 'invalid'}
								<span class="val">+{ob.stake}</span>
							{/if}
						</div>
						<p>
							{ob.validCount} setuju, {ob.invalidCount} menolak ·
							{#if ob.status === 'valid'}
								Sah ({ob.isReporter ? 'kamu' : ob.reporter} mendapat +{OBJECTION_VALID_PAYOUT}
								tinta{ob.resolvedPhase === 'post_round'
									? ', luka kontinuitas di narasi'
									: ', kandidat gugur'}).
							{:else if ob.status === 'invalid'}
								Tidak sah (taruhan {ob.stake} tinta pindah ke {ob.isCandidateAuthor
									? 'kamu'
									: ob.candidateAuthor}).
							{:else if ob.status === 'dispute'}
								Sengketa: ikut menempel ke ¶{last.paragraph} untuk diputus belakangan di narasi.
							{:else}
								Sengketa dibatalkan karena kandidat tidak masuk narasi (taruhan {ob.stake} kembali).
							{/if}
						</p>
					</div>
				{/each}
			{/if}
		</li>
		<li>
			<b>Suara dihitung</b>
			{#each last.rows as r (r.id)}
				<div class="bar" class:lose={!r.winner} class:out={r.disqualified}>
					<span class="who">{r.name.replace('Kandidat ', '')} · {r.mine ? 'kamu' : r.author}</span>
					<span class="track">
						<i style:width="{r.disqualified ? 0 : (r.votes / most) * 100}%"></i>
					</span>
					<b>{r.disqualified ? 'gugur' : r.votes}</b>
				</div>
			{/each}
		</li>
		{#if winner}
			<li>
				<div class="bonus-row">
					<b>{winner.mine ? 'Kamu' : winner.author} menang ronde {last.number}</b>
					{#if winner.ink > 0}<span class="val">+{winner.ink}</span>{/if}
				</div>
				<p>
					{last.reason}
					{#if winner.ink > 0 && winner.votes > 0}
						Hadiah pemenang {ECONOMY.roundWinBase} × {winPay.label}.
					{:else if winner.ink > 0}
						Belum ada yang memberi suara, jadi hanya sebagian biaya kirim yang kembali.
					{/if}
				</p>
			</li>
			{#each last.threadBonuses as b (b.id)}
				<li>
					<div class="bonus-row">
						<b>{b.title}</b>
						<span class="val">+{b.amount}</span>
					</div>
					<p>
						Untuk {b.mine ? 'kamu' : b.recipient} ·
						{b.status === 'paid' ? 'masuk ke riwayat tinta' : 'menunggu pembayaran'}
					</p>
				</li>
			{/each}
			{#if cleanLosers.length > 0}
				<li>
					<div class="bonus-row">
						<b>Pengembalian kalah bersih</b>
						<span class="val">+{ECONOMY.candidateCleanLossRefund}</span>
					</div>
					<p>
						{cleanLosers.map((r) => (r.mine ? 'Kamu' : r.author)).join(', ')} mendapat +{ECONOMY.candidateCleanLossRefund}
						tinta kembali karena kalah tanpa keberatan sah.
						{#if disqualifiedRows.length > 0}
							Penulis kandidat yang gugur tidak mendapat pengembalian.
						{/if}
					</p>
				</li>
			{:else if disqualifiedRows.length > 0}
				<li>
					<b>Kandidat gugur tanpa pengembalian</b>
					<p>
						{disqualifiedRows.map((r) => (r.mine ? 'Kamu' : r.author)).join(', ')} tidak mendapat pengembalian
						{ECONOMY.candidateCleanLossRefund} tinta karena keberatan sah.
					</p>
				</li>
			{/if}
			<li>
				<b>Tulisannya jadi ¶{last.paragraph}</b>
				<p>{winner.mine ? 'Kamu' : winner.author} juga jadi pemegang estafet ronde berikutnya.</p>
			</li>
		{/if}
	</ol>
	<Button variant="primary" block href={narrativeHref}>Lihat di narasi</Button>

	<h3 class="sec">Semua kandidat</h3>
	{#each last.rows as r (r.id)}
		<article class:won={r.winner} class:disq={r.disqualified}>
			<header>
				<b>{r.name}</b>
				<span class="muted">ditulis {r.mine ? 'kamu' : r.author}</span>
				{#if r.winner}<Pill tone="warn">Menang</Pill>{/if}
				{#if r.disqualified}<Pill tone="default">Gugur</Pill>{/if}
			</header>
			<p class="text" {@attach noCopy}>{r.body}</p>
		</article>
	{/each}
</Sheet>

<style>
	.result {
		display: flex;
		flex-direction: column;
		gap: 10px;
		margin-top: 8px;
	}
	ol {
		list-style: none;
		margin: 0;
		padding: 0;
		counter-reset: step;
	}
	li {
		counter-increment: step;
		position: relative;
		padding: 12px 0 12px 38px;
		border-bottom: 1.5px solid var(--line);
	}
	li::before {
		content: counter(step);
		position: absolute;
		left: 0;
		top: 11px;
		display: grid;
		place-items: center;
		width: 26px;
		height: 26px;
		border-radius: 8px;
		background: var(--hi);
		color: var(--on-hi);
		border: var(--b-thin);
		font-size: 12.5px;
		font-weight: 800;
	}
	li p {
		font-size: 13px;
		color: var(--muted);
	}
	.obj-res {
		margin-top: 6px;
		padding-top: 6px;
		border-top: 1px dashed var(--line);
	}
	.obj-res:first-of-type {
		margin-top: 4px;
		padding-top: 0;
		border-top: 0;
	}
	.bonus-row {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 10px;
	}
	.val {
		font-weight: 800;
		color: var(--ok);
		font-variant-numeric: tabular-nums;
	}
	.bar {
		display: grid;
		grid-template-columns: minmax(0, 110px) 1fr auto;
		gap: 8px;
		align-items: center;
		margin-top: 6px;
		font-size: 12.5px;
		font-weight: 600;
	}
	.who {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.track {
		height: 12px;
		border-radius: 999px;
		border: var(--b-thin);
		background: var(--sunk);
		overflow: hidden;
	}
	.track i {
		display: block;
		height: 100%;
		background: var(--ok);
	}
	.lose .track i {
		background: var(--muted);
	}
	.out {
		color: var(--muted);
		text-decoration: line-through;
	}
	article {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 12px;
		border-radius: var(--r);
		border: var(--b-thin);
	}
	.won {
		background: var(--ok-soft);
	}
	.disq {
		opacity: 0.7;
		border-style: dashed;
	}
	header {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 2px 8px;
		font-size: 13px;
	}
	.text {
		font: 15px/1.6 var(--f-story);
		overflow-wrap: anywhere;
	}
</style>
