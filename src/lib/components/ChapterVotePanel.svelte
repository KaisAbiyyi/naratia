<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import type { Gate } from '#lib/server/reading.ts';
	import Button from './Button.svelte';
	import Icon from './Icon.svelte';

	interface Props {
		slug: string;
		chapterId: string;
		chapterNumber: number;
		timeLeft: string;
		signedIn: boolean;
		myChoice: 'continue' | 'end' | null;
		gate: (Gate & { next: { idx: number; chapter: number } | null }) | null;
		error?: string | null;
	}

	let {
		slug,
		chapterId,
		chapterNumber,
		timeLeft,
		signedIn,
		myChoice,
		gate,
		error = null
	}: Props = $props();

	let busy = $state<'continue' | 'end' | null>(null);

	const base = $derived(resolve('/cerita/[slug]', { slug }));
	const loginHref = $derived(
		`${resolve('/masuk')}?next=${encodeURIComponent(`${base}?tab=ronde`)}`
	);
	const locked = $derived(Boolean(gate && gate.remaining > 0));
	const progress = $derived(gate ? `${gate.read}/${gate.total}` : '');
	const readHref = $derived(
		gate?.next ? `${base}?bab=${gate.next.chapter}#p-${gate.next.idx}` : base
	);
</script>

<section class="card" aria-label="Voting akhir Bab {chapterNumber}">
	<div class="row">
		<h2>Bab {chapterNumber} selesai</h2>
		<span class="due">ditutup {timeLeft}</span>
	</div>
	<p class="desc">
		Cerita ini boleh lanjut ke Bab {chapterNumber + 1} atau berakhir di sini. Tamat hanya menang kalau
		suaranya lebih banyak. Seri atau tanpa suara berarti lanjut. Jumlah suara disembunyikan sampai voting
		ditutup.
	</p>

	{#if !signedIn}
		<p class="note">Masuk dulu untuk ikut voting akhir bab.</p>
		<Button variant="primary" block href={loginHref}>Masuk untuk memilih</Button>
	{:else if myChoice}
		<p class="chosen">
			<Icon name="check" />
			Pilihanmu: {myChoice === 'end' ? 'Tamat di sini' : `Lanjut ke Bab ${chapterNumber + 1}`}
		</p>
	{:else if locked}
		<div class="note warn">
			<p>{progress} paragraf terbaca. Baca sisanya untuk ikut memilih lanjut atau tamat.</p>
			<Button size="sm" href={readHref}>Lanjut membaca</Button>
		</div>
		<div class="actions">
			<Button variant="primary" block disabled>
				<Icon name="lock" /> Lanjut ke Bab {chapterNumber + 1} · {progress}
			</Button>
			<Button block disabled>
				<Icon name="lock" /> Tamat · {progress}
			</Button>
		</div>
	{:else}
		<form
			method="POST"
			action="?/pilih_bab&tab=ronde"
			use:enhance={({ submitter }) => {
				const val = (submitter as HTMLButtonElement | null)?.value;
				busy = val === 'end' ? 'end' : 'continue';
				return async ({ update }) => {
					await update();
					busy = null;
				};
			}}
		>
			<input type="hidden" name="bab" value={chapterId} />
			<div class="actions">
				<Button
					type="submit"
					variant="primary"
					block
					name="pilihan"
					value="continue"
					disabled={busy !== null}
				>
					{busy === 'continue' ? 'Menyimpan…' : `Lanjut ke Bab ${chapterNumber + 1}`}
				</Button>
				<Button type="submit" block name="pilihan" value="end" disabled={busy !== null}>
					{busy === 'end' ? 'Menyimpan…' : 'Tamat'}
				</Button>
			</div>
		</form>
	{/if}

	{#if error}<p class="note bad" role="alert">{error}</p>{/if}
</section>

<style>
	.card {
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding: 16px;
		border-radius: var(--r-l);
		border: var(--b);
		background: var(--surface);
		box-shadow: var(--sh-l);
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 4px 10px;
	}
	h2 {
		font-size: 18px;
		font-weight: 800;
		letter-spacing: -0.02em;
	}
	.due {
		margin-left: auto;
		font-size: 12.5px;
		font-weight: 800;
		color: var(--benang);
	}
	.desc {
		font-size: 13.5px;
		color: var(--muted);
		font-weight: 600;
	}
	.actions {
		display: grid;
		grid-template-columns: 1fr;
		gap: 10px;
	}
	@media (min-width: 520px) {
		.actions {
			grid-template-columns: 1fr 1fr;
		}
	}
	.note {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 10px;
		padding: 10px 12px;
		border-radius: var(--r);
		border: var(--b-thin);
		background: var(--sunk);
		font-size: 13px;
		font-weight: 600;
	}
	.warn {
		background: var(--warn-soft);
		color: var(--warn);
	}
	.bad {
		background: var(--benang-soft);
	}
	.chosen {
		display: inline-flex;
		align-items: center;
		align-self: flex-start;
		gap: 6px;
		min-height: var(--tap);
		padding: 0 14px;
		border-radius: var(--r);
		border: var(--b);
		background: var(--hi);
		color: var(--on-hi);
		font-size: 14px;
		font-weight: 800;
	}
</style>
