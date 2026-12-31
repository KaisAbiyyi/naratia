<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { Button } from '#lib/components/index.ts';
	import { formatDelta } from '#lib/game/economy.ts';

	interface SampleChapter {
		storyId: string;
		slug: string;
		title: string;
		status: string;
		chapterSize: number;
		paragraphCount: number;
		chapterNumber: number;
		voting: boolean;
		votingClosesIn: string | null;
	}

	interface ScenarioResult {
		storySlug: string;
		balance: number;
		entries: { id: number; delta: number; balanceAfter: number; reason: string; label: string }[];
	}

	interface ContinuityScenarioResult extends ScenarioResult {
		case: 'valid' | 'invalid' | 'dispute';
		authorBalance: number;
	}

	interface Props {
		rounds: { storyId: string; slug: string; title: string; summary: string }[];
		sampleChapters: SampleChapter[];
		/** Alat hanya jalan saat masuk sebagai akun uji. */
		ready: boolean;
		form:
			| {
					error?: string;
					message?: string;
					scenario?: ScenarioResult;
					continuityScenario?: ContinuityScenarioResult;
			  }
			| null
			| undefined;
	}

	let { rounds, sampleChapters, ready, form }: Props = $props();
	let busy = $state(false);

	const TOOLS = [
		{ value: 'tutup', label: 'Tutup ronde sekarang' },
		{ value: 'majukan', label: 'Majukan waktu 1 jam' },
		{ value: 'kandidat', label: 'Tambah kandidat dari akun uji' }
	];
</script>

<p class="muted">Untuk cerita contoh dan cerita buatan akun uji.</p>
{#if !ready}
	<p class="banner bad">Masuk dulu sebagai akun uji di tab Akun uji.</p>
{/if}
{#if form?.error}
	<p class="banner bad" role="alert">{form.error}</p>
{:else if form?.message}
	<p class="banner ok" role="status">{form.message}</p>
{/if}

<h2 class="sec">Skenario prototipe</h2>
<section aria-label="Skenario prototipe">
	<h3>Jalankan alur Mercusuar Pulau Garam (WP-07 + WP-08)</h3>
	<p class="muted">
		Mereset data contoh lalu menjalankan langkah <code>kamu_uji</code>: baca 6 paragraf (+12),
		simpan kartu ¶1, beri suara (+3), kirim kandidat sprint (−10 +5) dengan klaim thread basi Kunci
		kuningan, lalu menang ronde 7 (+30 +15) hingga saldo akhir <b>105</b>. Hasil 120 di prototipe
		memakai keberatan (−10 +25) yang dikerjakan di WP-09.
	</p>
	<form
		method="POST"
		action="?/skenario&tab=ronde"
		use:enhance={() => {
			busy = true;
			return async ({ update }) => {
				await update();
				await Promise.all([
					invalidate('naratia:tinta'),
					invalidate('naratia:kartu'),
					invalidate('naratia:notif')
				]);
				busy = false;
			};
		}}
	>
		<Button type="submit" variant="primary" size="sm" disabled={!ready || busy}>
			{busy ? 'Menjalankan…' : 'Jalankan skenario prototipe'}
		</Button>
	</form>

	{#if form?.scenario}
		<div class="scenario-out" aria-label="Riwayat tinta skenario prototipe">
			<p class="scenario-sum">
				Saldo akhir <code>kamu_uji</code>: <b>{form.scenario.balance}</b>
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
				<a href="{resolve('/cerita/[slug]', { slug: form.scenario.storySlug })}?tab=ronde">
					Lihat hasil ronde &amp; narasi →
				</a>
			</p>
			<table class="ledger">
				<thead>
					<tr>
						<th>Keterangan</th>
						<th>Tinta</th>
						<th>Saldo</th>
					</tr>
				</thead>
				<tbody>
					{#each form.scenario.entries as entry (entry.id)}
						<tr>
							<td>{entry.label}</td>
							<td class:pos={entry.delta > 0} class:neg={entry.delta < 0}>
								{formatDelta(entry.delta)}
							</td>
							<td class="bal">{entry.balanceAfter}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</section>

<h2 class="sec">Skenario Continuity Cop (WP-09)</h2>
<section aria-label="Skenario Continuity Cop">
	<h3>Uji 3 cek Continuity Cop di Mercusuar Pulau Garam</h3>
	<p class="muted">
		Setiap tombol mereset data contoh lalu menyiapkan salah satu skenario WP-09 memakai fungsi
		database asli (tanpa mengubah skenario prototipe 105 di atas).
	</p>
	<form
		method="POST"
		action="?/skenario_keberatan&tab=ronde"
		use:enhance={() => {
			busy = true;
			return async ({ update }) => {
				await update();
				await Promise.all([
					invalidate('naratia:tinta'),
					invalidate('naratia:kartu'),
					invalidate('naratia:notif')
				]);
				busy = false;
			};
		}}
	>
		<Button
			type="submit"
			variant="primary"
			size="sm"
			name="kasus"
			value="valid"
			disabled={!ready || busy}
		>
			1 · Seruni vs Sekar (+25 → 120)
		</Button>
		<Button type="submit" size="sm" name="kasus" value="invalid" disabled={!ready || busy}>
			2 · Keberatan tidak sah (taruhan → penulis)
		</Button>
		<Button type="submit" size="sm" name="kasus" value="dispute" disabled={!ready || busy}>
			3 · Sengketa di ¶7 (siap diputus → luka)
		</Button>
	</form>

	{#if form?.continuityScenario}
		{@const cs = form.continuityScenario}
		{@const ownerName = cs.case === 'invalid' ? 'lentera' : 'kamu_uji'}
		{@const shownBal = cs.case === 'invalid' ? cs.authorBalance : cs.balance}
		{@const targetHref =
			cs.case === 'dispute'
				? `${resolve('/cerita/[slug]', { slug: cs.storySlug })}#p-7`
				: `${resolve('/cerita/[slug]', { slug: cs.storySlug })}?tab=ronde`}
		<div class="scenario-out" aria-label="Riwayat tinta skenario Continuity Cop">
			<p class="scenario-sum">
				Saldo akhir <code>{ownerName}</code>: <b>{shownBal}</b>
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
				<a href={targetHref}>
					{cs.case === 'dispute' ? 'Buka ¶7 di narasi →' : 'Lihat hasil ronde →'}
				</a>
			</p>
			<table class="ledger">
				<thead>
					<tr>
						<th>Keterangan</th>
						<th>Tinta</th>
						<th>Saldo</th>
					</tr>
				</thead>
				<tbody>
					{#each cs.entries as entry (entry.id)}
						<tr>
							<td>{entry.label}</td>
							<td class:pos={entry.delta > 0} class:neg={entry.delta < 0}>
								{formatDelta(entry.delta)}
							</td>
							<td class="bal">{entry.balanceAfter}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</section>

<h2 class="sec">Ronde terbuka</h2>
{#each rounds as round (round.storyId)}
	<section aria-label={round.title}>
		<h3>
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
			<a href="{resolve('/cerita/[slug]', { slug: round.slug })}?tab=ronde">{round.title}</a>
		</h3>
		<p class="muted">{round.summary}</p>
		<form
			method="POST"
			action="?/ronde&tab=ronde"
			use:enhance={() => {
				busy = true;
				return async ({ update }) => {
					await update();
					busy = false;
				};
			}}
		>
			<input type="hidden" name="cerita" value={round.storyId} />
			{#each TOOLS as tool (tool.value)}
				<Button type="submit" size="sm" name="alat" value={tool.value} disabled={!ready || busy}>
					{tool.label}
				</Button>
			{/each}
		</form>
	</section>
{:else}
	<p class="muted">Tidak ada ronde yang terbuka.</p>
{/each}

<h2 class="sec">Bab &amp; voting cerita contoh</h2>
{#each sampleChapters as story (story.storyId)}
	<section aria-label="Bab {story.title}">
		<h3>
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
			<a href="{resolve('/cerita/[slug]', { slug: story.slug })}?tab=ronde">{story.title}</a>
		</h3>
		<p class="muted">
			Bab {story.chapterNumber} · {story.paragraphCount} paragraf · ukuran bab {story.chapterSize}
			{#if story.voting}· voting ditutup {story.votingClosesIn}{/if}
			{#if story.status === 'ended'}· tamat{:else if story.status === 'sleeping'}· tidur{/if}
		</p>
		<div class="row">
			<form
				method="POST"
				action="?/bab_ukuran&tab=ronde"
				use:enhance={() => {
					busy = true;
					return async ({ update }) => {
						await update();
						busy = false;
					};
				}}
			>
				<input type="hidden" name="cerita" value={story.storyId} />
				<Button
					type="submit"
					size="sm"
					name="ukuran"
					value="5"
					disabled={!ready || busy || story.chapterSize === 5}
				>
					Ukuran bab 5
				</Button>
				<Button
					type="submit"
					size="sm"
					name="ukuran"
					value="20"
					disabled={!ready || busy || story.chapterSize === 20}
				>
					Ukuran bab 20
				</Button>
			</form>
			{#if story.voting}
				<form
					method="POST"
					action="?/bab_tutup&tab=ronde"
					use:enhance={() => {
						busy = true;
						return async ({ update }) => {
							await update();
							busy = false;
						};
					}}
				>
					<input type="hidden" name="cerita" value={story.storyId} />
					<Button type="submit" size="sm" variant="primary" disabled={!ready || busy}>
						Tutup voting bab sekarang
					</Button>
				</form>
			{/if}
		</div>
	</section>
{/each}

<style>
	section {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 14px;
		border-radius: var(--r-l);
		border: var(--b);
		background: var(--surface);
	}
	h3 {
		font-size: 16px;
		font-weight: 800;
		margin: 0;
	}
	h3 a {
		display: inline-flex;
		align-items: center;
		min-height: var(--tap);
	}
	.row,
	form {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
	}
	.row,
	section > form {
		margin-top: 4px;
	}
	.banner {
		padding: 12px 14px;
		border-radius: var(--r);
		border: var(--b-thin);
		font-size: 14px;
	}
	.ok {
		background: var(--ok-soft);
	}
	.bad {
		background: var(--benang-soft);
	}
	.scenario-out {
		display: flex;
		flex-direction: column;
		gap: 8px;
		margin-top: 8px;
		padding-top: 10px;
		border-top: 1.5px solid var(--line);
	}
	.scenario-sum {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		gap: 6px 12px;
		font-size: 13.5px;
		font-weight: 700;
	}
	.scenario-sum a {
		display: inline-flex;
		align-items: center;
		min-height: var(--tap);
		font-weight: 800;
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	.ledger {
		width: 100%;
		border-collapse: collapse;
		font-size: 13px;
		font-variant-numeric: tabular-nums;
	}
	.ledger th {
		text-align: left;
		font-size: 11px;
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
		padding: 6px 0;
		border-bottom: 1.5px solid var(--line);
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
</style>
