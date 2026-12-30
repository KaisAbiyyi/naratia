<script lang="ts">
	import { resolve } from '$app/paths';
	import Chip from './Chip.svelte';
	import NotificationMenu from './NotificationMenu.svelte';
	import ProfileMenu from './ProfileMenu.svelte';
	import type { DailyTask } from '#lib/dummy/profile.ts';

	interface Props {
		/** `null` = saldo belum bisa dimuat. */
		tinta: number | null;
		cards: number;
		unreadNotifications?: number;
		/** `null` = tamu. */
		username: string | null;
		streakDays: number;
		tasks: DailyTask[];
		devPanel?: boolean;
		onTinta?: () => void;
		onCards?: () => void;
	}

	let {
		tinta,
		cards,
		unreadNotifications = 0,
		username,
		streakDays,
		tasks,
		devPanel = false,
		onTinta,
		onCards
	}: Props = $props();
</script>

<header class="abar">
	<div class="row">
		<a class="logo" href={resolve('/')}>Naratia</a>
		{#if devPanel}
			<a class="dev" href={resolve('/dev')}>dev</a>
		{/if}
		<span class="grow"></span>
		{#if username}
			<Chip
				tone="tinta"
				icon="drop"
				value={tinta ?? '–'}
				label={tinta === null
					? 'Saldo tinta belum bisa dimuat, lihat riwayat'
					: `Tinta ${tinta}, lihat riwayat`}
				onclick={onTinta}
			/>
			<Chip icon="card" value={cards} label="{cards} kartu kutipan" onclick={onCards} />
			<NotificationMenu unread={unreadNotifications} />
		{/if}
		<ProfileMenu {username} {streakDays} {tasks} />
	</div>
</header>

<style>
	.abar {
		position: sticky;
		top: 0;
		z-index: 10;
		background: var(--surface);
		border-bottom: var(--b);
		padding-top: env(safe-area-inset-top, 0px);
	}
	.row {
		display: flex;
		align-items: center;
		gap: 6px;
		width: min(100%, var(--col));
		height: 64px;
		margin-inline: auto;
		padding-inline: max(var(--gutter), env(safe-area-inset-left, 0px))
			max(var(--gutter), env(safe-area-inset-right, 0px));
	}
	@media (min-width: 440px) {
		.row {
			gap: 8px;
		}
	}
	.logo {
		display: inline-flex;
		align-items: center;
		min-height: var(--tap);
		font-weight: 800;
		font-size: 22px;
		letter-spacing: -0.04em;
		text-transform: lowercase;
		text-decoration: none;
	}
	.dev {
		display: inline-flex;
		align-items: center;
		min-height: var(--tap);
		padding: 0 4px;
		font-size: 11.5px;
		font-weight: 800;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--muted);
	}
	.grow {
		flex: 1;
	}
</style>
