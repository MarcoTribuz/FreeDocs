<script lang="ts">
	import { machine } from '$lib/vm/machine.svelte';
	/**
	 * Right-click on a selection in the document: "add this to the values to
	 * remove". One item, and it goes where the sidebar's switch says - the term
	 * list or this document - exactly as typing it into the add field would.
	 *
	 * Offered only when the selection lies inside `within`, is a value (not
	 * empty, not too long), and is not already being removed. Otherwise the
	 * webview's own menu is left alone. Nothing here judges the value: the
	 * engine matches it and says what it found.
	 */
	import { decisions } from '$lib/vm/decisions.svelte';
	import type { Inspection } from '$lib/engine';
	import { i18n } from '$lib/i18n/index.svelte';
	import { alreadyRemoved, selectedValue } from '$lib/selection';
	import ContextMenu from './ContextMenu.svelte';

	interface Props {
		within: HTMLElement | undefined;
		path: string;
		inspection: Inspection;
		/** Off in the model's view, where a selection holds placeholders. */
		enabled?: boolean;
	}

	let { within, path, inspection, enabled = true }: Props = $props();
	const m = $derived(i18n.m);

	let menu = $state<{ x: number; y: number; value: string } | null>(null);

	$effect(() => {
		const element = within;
		if (!element || !enabled) return;
		const open = (event: MouseEvent) => {
			const selection = window.getSelection();
			if (!selection || selection.isCollapsed || !selection.rangeCount) return;
			if (!element.contains(selection.getRangeAt(0).commonAncestorContainer)) return;
			const value = selectedValue(selection.toString(), machine.caps?.term_max_characters);
			if (!value || alreadyRemoved(value, inspection.findings)) return;
			event.preventDefault();
			menu = { x: event.clientX, y: event.clientY, value };
		};
		element.addEventListener('contextmenu', open);
		return () => element.removeEventListener('contextmenu', open);
	});

	const shown = $derived(
		menu ? ([...menu.value].length > 40 ? `${[...menu.value].slice(0, 39).join('')}…` : menu.value) : ''
	);
</script>

{#if menu}
	{@const chosen = menu.value}
	<ContextMenu
		x={menu.x}
		y={menu.y}
		label={m.selectionMenu()}
		items={[
			{
				label: m.selectionAdd({ value: shown }),
				icon: 'plus',
				onselect: () => {
					const value = chosen;
					window.getSelection()?.removeAllRanges();
					void decisions.addSelected(path, value);
				}
			}
		]}
		onclose={() => (menu = null)}
	/>
{/if}
