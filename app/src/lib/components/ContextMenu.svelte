<script lang="ts">
	/**
	 * A right-click menu at the pointer. Arrow keys move, Enter chooses, Escape
	 * or a click elsewhere closes; focus returns to where it was, so closing a
	 * menu the keyboard was in does not restart Tab from the top of the window.
	 */
	import { onMount } from 'svelte';
	import Icon from './Icon.svelte';
	import type { IconName } from './icons';

	export interface MenuItem {
		label: string;
		icon?: IconName;
		onselect: () => void;
	}

	interface Props {
		x: number;
		y: number;
		/** Says what the menu acts on, for assistive technology. */
		label: string;
		items: MenuItem[];
		onclose: () => void;
	}

	let { x, y, label, items, onclose }: Props = $props();

	let menu: HTMLElement | undefined = $state();
	let left = $state(0);
	let top = $state(0);
	const before = document.activeElement as HTMLElement | null;

	function close(): void {
		onclose();
		before?.focus?.();
	}

	onMount(() => {
		// Kept inside the window: a menu opened near the right or bottom edge
		// would otherwise be cut off.
		const box = menu!.getBoundingClientRect();
		left = Math.max(4, Math.min(x, window.innerWidth - box.width - 4));
		top = Math.max(4, Math.min(y, window.innerHeight - box.height - 4));
		menu!.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
		const away = (event: Event) => {
			if (menu && !menu.contains(event.target as Node)) close();
		};
		window.addEventListener('pointerdown', away, true);
		window.addEventListener('blur', close);
		window.addEventListener('resize', close);
		return () => {
			window.removeEventListener('pointerdown', away, true);
			window.removeEventListener('blur', close);
			window.removeEventListener('resize', close);
		};
	});

	function onKeydown(event: KeyboardEvent): void {
		const all = [...menu!.querySelectorAll<HTMLElement>('[role="menuitem"]')];
		const at = all.indexOf(document.activeElement as HTMLElement);
		if (event.key === 'Escape') close();
		else if (event.key === 'ArrowDown') all[(at + 1) % all.length]?.focus();
		else if (event.key === 'ArrowUp') all[(at - 1 + all.length) % all.length]?.focus();
		else if (event.key === 'Tab') close();
		else return;
		event.preventDefault();
		event.stopPropagation();
	}
</script>

<div
	class="menu"
	role="menu"
	tabindex="-1"
	aria-label={label}
	bind:this={menu}
	style:left="{left}px"
	style:top="{top}px"
	onkeydown={onKeydown}
>
	{#each items as item (item.label)}
		<button
			type="button"
			role="menuitem"
			tabindex="-1"
			onclick={() => {
				// The action first: closing clears the caller's state, and an
				// action reading it afterwards found nothing.
				item.onselect();
				onclose();
			}}
		>
			{#if item.icon}<Icon name={item.icon} size={16} />{/if}
			<span>{item.label}</span>
		</button>
	{/each}
</div>

<style>
	.menu {
		position: fixed;
		z-index: 50;
		min-width: 14rem;
		max-width: 24rem;
		padding: var(--space-1);
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-2);
		background: var(--surface);
		box-shadow: var(--shadow-3);
	}
	button {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		width: 100%;
		padding: var(--space-2);
		border: 0;
		border-radius: var(--radius-1);
		background: none;
		color: var(--text);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	button span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	button:hover,
	button:focus {
		background: var(--bg-subtle);
		outline: none;
	}
</style>
