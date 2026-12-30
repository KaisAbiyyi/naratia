<script lang="ts">
	import { onMount } from 'svelte';
	import { browser, dev } from '$app/env';
	import '#lib/styles/index.css';
	import { AppBar, CardSheet, Sheet, Toaster } from '#lib/components/index.ts';
	import { ECONOMY_DUMMY } from '#lib/dummy/home.ts';
	import { PROFILE_DUMMY } from '#lib/dummy/profile.ts';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	let tintaOpen = $state(false);
	let cardsOpen = $state(false);

	onMount(() => {
		if (!browser || dev || !('serviceWorker' in navigator)) return;
		// Daftar sebagai skrip klasik (tanpa { type: 'module' }) agar cookie preview Vercel terkirim.
		try {
			void navigator.serviceWorker.register('/service-worker.js').catch((err: unknown) => {
				console.error('Gagal mendaftarkan service worker:', err);
			});
		} catch (err) {
			console.error('Gagal mendaftarkan service worker:', err);
		}
	});
</script>

<a class="skip" href="#main">Lewati ke konten</a>

<AppBar
	tinta={ECONOMY_DUMMY.tinta}
	cards={data.cards}
	unreadNotifications={data.unreadNotifications}
	username={data.viewer?.username ?? null}
	streakDays={PROFILE_DUMMY.streakDays}
	tasks={PROFILE_DUMMY.tasks}
	devPanel={data.devPanel}
	onTinta={() => (tintaOpen = true)}
	onCards={() => (cardsOpen = true)}
/>

<main id="main" tabindex="-1">
	{@render children()}
</main>

<Sheet bind:open={tintaOpen} title="Tinta kamu: {ECONOMY_DUMMY.tinta}">
	<p>
		Tinta adalah bahan bakar untuk ikut ronde. Kamu mendapatkannya dengan membaca, memilih, dan
		menang. Kamu memakainya untuk mengirim kandidat paragraf.
	</p>
	<p class="muted">Riwayat tinta akan tampil di sini.</p>
</Sheet>

<CardSheet bind:open={cardsOpen} />

<Toaster />

<style>
	main {
		display: flex;
		flex-direction: column;
		width: min(100%, var(--col));
		margin-inline: auto;
		padding: 16px max(var(--gutter), env(safe-area-inset-right, 0px)) 96px
			max(var(--gutter), env(safe-area-inset-left, 0px));
	}
	main:focus {
		outline: none;
	}
	.skip {
		position: absolute;
		left: 12px;
		top: -100px;
		z-index: 60;
		padding: 10px 14px;
		border-radius: var(--r);
		border: var(--b);
		background: var(--hi);
		color: var(--on-hi);
		font-weight: 800;
	}
	.skip:focus {
		top: 12px;
	}
</style>
