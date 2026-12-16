<script lang="ts" generics="T extends string">
	/**
	 * One control for "pick one of a few", replacing three hand-made copies (the
	 * theme switch, the mode switch, the review's view switch) that had three
	 * radii, three heights and three ideas of what "selected" looks like.
	 *
	 * A group of pressed buttons rather than a radiogroup: arrow-key roving would
	 * be the radiogroup contract, and two of the three uses sit in a bar where
	 * Tab is the expected way through. `aria-pressed` states the selection in
	 * words as well as in the raised background.
	 *
	 * Labels never wrap and never clip. "Coller du texte" broke onto two lines in
	 * a 13rem rail; here each segment is as wide as its label and the group
	 * scrolls rather than squeezing, which a caller can prevent by giving it room.
	 */
	interface Option {
		value: T;
		label: string;
	}

	interface Props {
		options: Option[];
		value: T;
		/** Accessible name for the group. */
		label: string;
		size?: 'sm' | 'md';
		/** On the deep-green bar, which keeps its colours in both themes. */
		tone?: 'surface' | 'bar';
		/** Fill the container, segments sharing the width equally. */
		fill?: boolean;
		onchange: (value: T) => void;
	}

	let { options, value, label, size = 'md', tone = 'surface', fill = false, onchange }: Props = $props();
</script>

<div class="seg {size} {tone}" class:fill role="group" aria-label={label}>
	{#each options as option (option.value)}
		<button
			type="button"
			class:on={option.value === value}
			aria-pressed={option.value === value}
			onclick={() => onchange(option.value)}
		>
			{option.label}
		</button>
	{/each}
</div>

<style>
	.seg {
		display: inline-flex;
		flex: none;
		max-width: 100%;
		overflow-x: auto;
		gap: 2px;
		padding: 3px;
		border-radius: var(--radius-2);
		background: var(--bg-subtle);
	}

	.seg.fill {
		display: flex;
	}
	.seg.fill button {
		flex: 1 1 0;
	}

	button {
		flex: none;
		border: 0;
		border-radius: 6px;
		background: none;
		color: var(--text-2);
		font-family: var(--font-sans);
		font-weight: var(--weight-medium);
		white-space: nowrap;
		cursor: pointer;
		transition:
			background var(--dur-1) var(--ease-out),
			color var(--dur-1) var(--ease-out);
	}
	.md button {
		padding: 6px var(--space-3);
		font-size: var(--text-sm);
		min-height: 2rem;
	}
	.sm button {
		padding: 4px 10px;
		font-size: var(--text-xs);
		min-height: 1.75rem;
	}
	button:hover {
		color: var(--text);
	}
	button.on {
		background: var(--surface);
		color: var(--text);
		font-weight: var(--weight-semibold);
		box-shadow: var(--shadow-1);
	}

	.bar {
		background: var(--bar-bg);
		box-shadow: inset 0 0 0 1px var(--bar-border);
	}
	.bar button {
		color: var(--bar-text-2);
	}
	.bar button:hover {
		color: var(--bar-text);
	}
	.bar button.on {
		background: var(--bar-raised);
		color: var(--bar-text);
		box-shadow: inset 0 0 0 1px var(--bar-border-strong);
	}
</style>
