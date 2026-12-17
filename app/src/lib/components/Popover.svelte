<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * A button that opens a small panel under itself: the settings, the file
	 * switcher on a narrow window, the overflow menu.
	 *
	 * A disclosure, not `role="menu"`. The panels hold form controls (a language
	 * select, a theme switch, a list of files with a remove button each), and the
	 * menu role promises arrow-key navigation between menu items that a select
	 * inside it would break. `aria-expanded` on the trigger is the whole contract.
	 *
	 * Escape and a click outside close it, and Escape puts focus back on the
	 * trigger: closing a panel the keyboard was inside must not drop focus to the
	 * document, which restarts Tab from the top of the window.
	 */
	interface Props {
		/** Accessible name of the trigger when its content is only a glyph. */
		label?: string;
		/** Which edge of the trigger the panel lines up with. */
		align?: 'start' | 'end';
		/** For a panel holding a form rather than a short list. */
		wide?: boolean;
		/** Class for the trigger, so the caller styles it for where it sits. */
		triggerClass?: string;
		trigger: Snippet;
		children: Snippet<[() => void]>;
		/** Bindable, so a request from elsewhere in the window can open it. */
		open?: boolean;
	}

	let {
		label,
		align = 'end',
		wide = false,
		triggerClass = '',
		trigger,
		children,
		open = $bindable(false)
	}: Props = $props();
	let root: HTMLElement | undefined = $state();
	let button: HTMLButtonElement | undefined = $state();
	const panelId = $props.id();

	function close(refocus = false) {
		open = false;
		if (refocus) button?.focus();
	}

	function onWindowPointer(event: PointerEvent) {
		if (open && root && !root.contains(event.target as Node)) close();
	}

	function onKeydown(event: KeyboardEvent) {
		if (open && event.key === 'Escape') {
			event.stopPropagation();
			close(true);
		}
	}
</script>

<svelte:window onpointerdown={onWindowPointer} />

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="pop" bind:this={root} onkeydown={onKeydown}>
	<button
		bind:this={button}
		type="button"
		class={triggerClass}
		aria-label={label}
		aria-expanded={open}
		aria-controls={panelId}
		onclick={() => (open = !open)}
	>
		{@render trigger()}
	</button>
	{#if open}
		<div class="panel {align}" class:wide id={panelId}>
			{@render children(() => close(true))}
		</div>
	{/if}
</div>

<style>
	.pop {
		position: relative;
		display: inline-flex;
		min-width: 0;
	}

	.panel {
		position: absolute;
		top: calc(100% + 6px);
		z-index: var(--z-panel);
		min-width: 16rem;
		max-width: min(24rem, calc(100vw - 2rem));
		max-height: calc(100vh - 5rem);
		overflow: auto;
		padding: var(--space-3);
		border: 1px solid var(--border);
		border-radius: var(--radius-3);
		background: var(--surface);
		color: var(--text);
		box-shadow: var(--shadow-3);
	}
	.panel.wide {
		width: min(34rem, calc(100vw - 2rem));
		max-width: none;
	}
	.panel.end {
		right: 0;
	}
	.panel.start {
		left: 0;
	}
</style>
