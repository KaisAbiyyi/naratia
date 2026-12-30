<script lang="ts">
	import { afterNavigate, invalidate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import {
		listNotifications,
		markNotificationsRead,
		notificationSubtext,
		notificationText,
		type NotificationItem
	} from '#lib/notifications/notifications.ts';
	import { toast } from '#lib/toast.svelte.ts';
	import Button from './Button.svelte';
	import Icon from './Icon.svelte';

	interface Props {
		unread: number;
	}

	let { unread }: Props = $props();

	let menu: HTMLDivElement | undefined = $state();
	let items = $state<NotificationItem[] | null>(null);
	let error = $state('');
	let busy = $state(false);

	const uid = $props.id();
	const menuId = `${uid}-notif`;

	const badge = $derived(unread > 99 ? '99+' : String(unread));
	const label = $derived(
		unread > 0 ? `Notifikasi, ${unread} belum dibaca` : 'Notifikasi, tidak ada yang belum dibaca'
	);

	afterNavigate(() => {
		try {
			menu?.hidePopover();
		} catch {
			// Sudah tertutup.
		}
	});

	async function load() {
		error = '';
		try {
			items = await listNotifications();
		} catch (e) {
			error = (e as Error).message;
		}
	}

	function ontoggle(event: ToggleEvent) {
		if (event.newState === 'open') void load();
	}

	async function markOne(item: NotificationItem) {
		if (item.read) return;
		item.read = true;
		try {
			await markNotificationsRead({ ids: [item.id] });
			await invalidate('naratia:notif');
		} catch {
			// Tetap lanjut navigasi walau gagal menandai dibaca.
		}
	}

	async function markAll() {
		if (busy) return;
		busy = true;
		try {
			await markNotificationsRead({ all: true });
			if (items) items = items.map((n) => ({ ...n, read: true }));
			await invalidate('naratia:notif');
		} catch (e) {
			toast.show((e as Error).message);
		} finally {
			busy = false;
		}
	}
</script>

<button type="button" class="bell" popovertarget={menuId} aria-label={label}>
	<Icon name="bell" size={19} />
	{#if unread > 0}<span class="badge" aria-hidden="true">{badge}</span>{/if}
</button>

<div
	bind:this={menu}
	id={menuId}
	class="menu"
	popover="auto"
	aria-labelledby="{uid}-title"
	{ontoggle}
>
	<header class="head">
		<h2 id="{uid}-title">Notifikasi</h2>
		{#if unread > 0}
			<button type="button" class="mark-all" disabled={busy} onclick={markAll}>
				{busy ? 'Menyimpan…' : 'Tandai semua dibaca'}
			</button>
		{/if}
	</header>

	{#if error}
		<p class="err" role="alert">{error}</p>
		<Button size="sm" onclick={load}>Coba lagi</Button>
	{:else if !items}
		<p class="muted" role="status">Memuat…</p>
	{:else if items.length === 0}
		<p class="none">Belum ada notifikasi.</p>
		<p class="muted">Kamu akan diberi tahu saat menang ronde atau ronde hampir ditutup.</p>
	{:else}
		<ul class="list">
			{#each items as item (item.id)}
				<li class:unread={!item.read}>
					<!-- eslint-disable svelte/no-navigation-without-resolve -- path sudah lewat resolve() -->
					<a
						href="{resolve('/cerita/[slug]', { slug: item.slug })}?tab=ronde"
						onclick={() => {
							void markOne(item);
							try {
								menu?.hidePopover();
							} catch {
								// Sudah tertutup.
							}
						}}
					>
						<span class="row">
							<b>{notificationText(item)}</b>
							{#if !item.read}<span class="dot" aria-label="Belum dibaca"></span>{/if}
						</span>
						<span class="sub">{notificationSubtext(item.kind)}</span>
						<time datetime={item.createdAt}>{item.ago}</time>
					</a>
					<!-- eslint-enable svelte/no-navigation-without-resolve -->
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.bell {
		position: relative;
		display: grid;
		place-items: center;
		flex: none;
		width: var(--tap);
		height: var(--tap);
		border-radius: 50%;
		border: var(--b);
		box-shadow: var(--sh-s);
		background: var(--surface);
		color: var(--ink);
	}
	.bell:active {
		transform: translate(2px, 2px);
		box-shadow: none;
	}
	.badge {
		position: absolute;
		top: -6px;
		right: -7px;
		display: grid;
		place-items: center;
		min-width: 20px;
		height: 20px;
		padding: 0 5px;
		border-radius: 999px;
		border: var(--b-thin);
		background: var(--pink);
		color: var(--on-hi);
		font-size: 11px;
		font-weight: 800;
		font-variant-numeric: tabular-nums;
	}
	.menu {
		position: fixed;
		inset: auto;
		top: calc(64px + env(safe-area-inset-top, 0px) + 8px);
		right: max(var(--gutter), calc((100vw - var(--col)) / 2 + var(--gutter)));
		width: min(350px, calc(100vw - 2 * var(--gutter)));
		max-height: calc(100dvh - 96px);
		margin: 0;
		padding: 16px;
		overflow-y: auto;
		border: 3px solid var(--edge);
		border-radius: var(--r-l);
		background: var(--surface);
		color: var(--ink);
		box-shadow: var(--sh-l);
	}
	.menu:popover-open {
		display: flex;
		flex-direction: column;
		gap: 12px;
		animation: drop 0.16s ease-out;
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}
	h2 {
		font-size: 17px;
		font-weight: 800;
		letter-spacing: -0.02em;
	}
	.mark-all {
		display: inline-flex;
		align-items: center;
		min-height: var(--tap);
		padding: 0 6px;
		font-size: 12.5px;
		font-weight: 800;
		color: var(--tinta);
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	.list {
		display: flex;
		flex-direction: column;
		gap: 8px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	li a {
		display: flex;
		flex-direction: column;
		gap: 3px;
		padding: 10px 12px;
		border-radius: var(--r);
		border: var(--b-thin);
		background: var(--sunk);
		text-decoration: none;
		font-size: 13.5px;
	}
	li.unread a {
		background: var(--tinta-soft);
	}
	.row {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 8px;
	}
	.row b {
		font-weight: 800;
		line-height: 1.3;
	}
	.dot {
		flex: none;
		width: 9px;
		height: 9px;
		margin-top: 5px;
		border-radius: 50%;
		background: var(--tinta);
	}
	.sub {
		font-size: 12.5px;
		color: var(--muted);
		font-weight: 600;
	}
	time {
		font-size: 11.5px;
		color: var(--muted);
		font-weight: 700;
	}
	.none {
		font-weight: 800;
	}
	.err {
		padding: 9px 11px;
		border-radius: var(--r);
		border: var(--b-thin);
		background: var(--benang-soft);
		font-size: 13px;
		font-weight: 700;
	}
	@keyframes drop {
		from {
			opacity: 0;
			transform: translateY(-6px);
		}
	}
</style>
