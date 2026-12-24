<script lang="ts">
	import { Button } from '#lib/components/index.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let sending = $state(false);
</script>

<svelte:head>
	<title>Lanjutkan masuk · Naratia</title>
	<meta name="referrer" content="same-origin" />
</svelte:head>

<div class="confirm">
	<h1>Satu ketukan lagi</h1>
	<p class="muted">Ketuk tombol di bawah untuk masuk di browser ini.</p>
	<form method="POST" onsubmit={() => (sending = true)}>
		<input type="hidden" name="token_hash" value={data.tokenHash} />
		<input type="hidden" name="type" value={data.type} />
		<input type="hidden" name="next" value={data.next} />
		<Button type="submit" variant="primary" block disabled={sending}>
			{sending ? 'Memeriksa…' : 'Lanjutkan masuk'}
		</Button>
	</form>
</div>

<style>
	.confirm {
		display: flex;
		flex-direction: column;
		gap: 16px;
		padding-top: 8px;
	}
	h1 {
		font-size: 30px;
		font-weight: 800;
		letter-spacing: -0.04em;
		line-height: 1.05;
	}
</style>
