<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { Button } from '#lib/components/index.ts';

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

	interface Props {
		rounds: { storyId: string; slug: string; title: string; summary: string }[];
		sampleChapters: SampleChapter[];
		/** Alat hanya jalan saat masuk sebagai akun uji. */
		ready: boolean;
		form: { error?: string; message?: string } | null | undefined;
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
</style>
