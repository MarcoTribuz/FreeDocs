<script lang="ts">
	// Imported for its side effect as well as its API: the module stamps
	// `data-theme` on <html> while it loads, which is before any of this markup
	// exists, so there is no frame painted in the wrong theme. i18n does the same
	// for `lang`.
	import '$lib/theme.svelte';
	import { i18n } from '$lib/i18n/index.svelte';
	import { live } from '$lib/announce.svelte';
	import '../app.css';

	let { children } = $props();

	const m = $derived(i18n.m);
</script>

<!-- First focusable element in the document, and the only reason <main> has an
     id. Without it, reaching the file list by keyboard means tabbing through
     every control in the chrome. -->
<a class="skip" href="#main">{m.skipToContent()}</a>

<!-- Language and appearance moved into the bar's settings panel
     (lib/components/TopBar.svelte), which every screen renders. -->
{@render children()}

<!--
	The two live regions, empty until something is announced.

	Separate elements rather than one with a switchable `aria-live`: changing the
	politeness of a region is not reliably picked up, and the two queues are
	independent — a refused override must not wait behind a progress message.
-->
<div class="sr-only" role="status" aria-live="polite" aria-atomic="true">{live.polite}</div>
<div class="sr-only" role="alert" aria-atomic="true">{live.assertive}</div>

<style>
	.skip {
		position: absolute;
		top: var(--space-2);
		left: var(--space-2);
		z-index: var(--z-tooltip);
		padding: var(--space-2) var(--space-3);
		border-radius: var(--radius-2);
		background: var(--surface);
		box-shadow: var(--shadow-2);
		color: var(--accent-text);
		font-size: var(--text-sm);
		/* Moved out of view rather than hidden: `display: none` would take it out
		   of the tab order, which is the one thing it exists for. */
		transform: translateY(-200%);
		transition: transform var(--dur-2) var(--ease-out);
	}
	.skip:focus {
		transform: translateY(0);
	}
</style>
