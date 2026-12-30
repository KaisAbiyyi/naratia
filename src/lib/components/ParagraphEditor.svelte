<script lang="ts">
	/**
	 * Editor paragraf: dipakai di paragraf pembuka, cerita solo, dan (WP-04) kandidat ronde.
	 * Di dalam <form>, isinya terkirim sebagai `name` dan catatan prosesnya sebagai `processName` (JSON).
	 */
	import {
		DROP_MESSAGE,
		PARAGRAPH_MAX,
		PARAGRAPH_MIN,
		PASTE_MESSAGE,
		blockedInputMessage,
		createProcessTracker,
		lengthHint,
		paragraphLength,
		type WritingProcess
	} from '#lib/editor/paragraph.ts';

	interface Props {
		label: string;
		value?: string;
		/** `true` kalau panjangnya sudah boleh dikirim. */
		valid?: boolean;
		name?: string;
		processName?: string;
		placeholder?: string;
		/** Pesan galat dari server. */
		error?: string | null;
		/** Referensi elemen textarea (dipakai pemilih frasa thread). */
		textarea?: HTMLTextAreaElement | null;
	}

	let {
		label,
		value = $bindable(''),
		valid = $bindable(false),
		name = 'body',
		processName = 'process',
		placeholder = 'Lanjutkan ceritanya di sini…',
		error = null,
		textarea = $bindable<HTMLTextAreaElement | null>(null)
	}: Props = $props();

	const uid = $props.id();
	const tracker = createProcessTracker();

	let process = $state<WritingProcess>({ durationMs: 0, revisions: 0 });
	let blocked = $state('');

	const length = $derived(paragraphLength(value));
	const fits = $derived(length >= PARAGRAPH_MIN && length <= PARAGRAPH_MAX);
	$effect(() => {
		valid = fits;
	});

	function refuse(event: Event, message: string) {
		event.preventDefault();
		blocked = message;
	}

	function onbeforeinput(event: InputEvent) {
		const message = blockedInputMessage(event.inputType);
		if (message) refuse(event, message);
	}

	function oninput(event: Event) {
		blocked = '';
		process = tracker.record((event as InputEvent).inputType ?? '', performance.now());
	}
</script>

<div class="editor">
	<label for="{uid}-input">{label}</label>
	<textarea
		bind:this={textarea}
		id="{uid}-input"
		{name}
		{placeholder}
		bind:value
		rows="8"
		required
		aria-invalid={error ? 'true' : undefined}
		aria-describedby="{uid}-count {uid}-msg"
		{onbeforeinput}
		{oninput}
		onpaste={(e) => refuse(e, PASTE_MESSAGE)}
		ondrop={(e) => refuse(e, DROP_MESSAGE)}></textarea>
	<input type="hidden" name={processName} value={JSON.stringify(process)} />

	<p class="meta" id="{uid}-count">
		<span class:ok={fits} class:over={length > PARAGRAPH_MAX}>
			{length} / {PARAGRAPH_MIN}–{PARAGRAPH_MAX}
		</span>
		<span>{lengthHint(length)}</span>
	</p>

	<div id="{uid}-msg" aria-live="polite">
		{#if blocked}<p class="warn">{blocked}</p>{/if}
		{#if error}<p class="error">{error}</p>{/if}
	</div>
</div>

<style>
	.editor {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	label {
		font-size: 13px;
		font-weight: 800;
	}
	textarea {
		display: block;
		width: 100%;
		min-height: 220px;
		/* Tumbuh mengikuti isi di browser yang mendukung. */
		field-sizing: content;
		resize: vertical;
		padding: 12px 13px;
		border-radius: var(--r);
		border: var(--b);
		background: var(--surface);
		color: var(--ink);
		font: 16.5px/1.65 var(--f-story);
	}
	textarea:focus-visible {
		outline: 3px solid var(--tinta);
		outline-offset: 2px;
	}
	textarea[aria-invalid='true'] {
		border-color: var(--benang);
	}
	.meta {
		display: flex;
		justify-content: space-between;
		gap: 12px;
		font-size: 12.5px;
		font-weight: 700;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}
	.ok {
		color: var(--ok);
		font-weight: 800;
	}
	.over {
		color: var(--benang);
		font-weight: 800;
	}
	.warn,
	.error {
		padding: 9px 11px;
		border-radius: var(--r);
		border: var(--b-thin);
		font-size: 13px;
		font-weight: 700;
	}
	.warn {
		background: var(--warn-soft);
		color: var(--warn);
	}
	.error {
		background: var(--benang-soft);
		color: var(--benang);
	}
</style>
