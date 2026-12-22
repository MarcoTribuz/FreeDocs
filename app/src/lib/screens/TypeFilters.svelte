<script lang="ts">
	import type { Inspection } from '$lib/engine';
	import { byFrequency } from '$lib/added';
	import { categoryOf } from '$lib/entities';
	import { i18n } from '$lib/i18n/index.svelte';
	import { filterBy, review } from '$lib/vm/review.svelte';
	import { summary } from '$lib/vm/documents.svelte';

	/**
	 * The types found, as filters: a column beside the page on a wide window, a
	 * row of chips above it on a narrower one. Split out of `ReviewStep.svelte`
	 * (step 8 of docs/plans/frontend-mvvm.md); choosing one goes through
	 * `filterBy`, which also moves to the first value of that type.
	 */
	let { inspection, kind }: { inspection: Inspection; kind: 'list' | 'chips' } = $props();

	const m = $derived(i18n.m);

	/* Most frequent first: the long tail of a type with one value is what a
	   person looks at last. */
	const groups = $derived(byFrequency(summary(inspection)));
	/** How many types the chip row shows before "N more". */
	const CHIPS = 6;
	let allChips = $state(false);
</script>

<ul class={kind} aria-label={m.filterByType()}>
	<li>
		<button
			type="button"
			class="filter all"
			aria-pressed={review.filter === ''}
			onclick={() => (review.filter = '')}
		>
			<span class="label">{m.allTypes()}</span>
			<span class="n">{inspection.findings.length}</span>
		</button>
	</li>
	{#each groups as [entity, total], index (entity)}
		<li
			class:extra={kind === 'chips' &&
				!allChips &&
				index >= CHIPS &&
				review.filter !== entity}
		>
			<button
				type="button"
				class="filter"
				aria-pressed={review.filter === entity}
				style:--e-line={`var(--e-${categoryOf(entity)}-line)`}
				onclick={() => filterBy(entity, inspection)}
			>
				<span class="swatch" aria-hidden="true"></span>
				<span class="label">{m.entity[entity]?.() ?? entity}</span>
				<span class="n">{total}</span>
			</button>
		</li>
	{/each}
	{#if kind === 'chips' && groups.length > CHIPS}
		<li>
			<button type="button" class="filter more" onclick={() => (allChips = !allChips)}>
				{allChips ? m.fewerTypes() : m.moreTypes({ count: groups.length - CHIPS })}
			</button>
		</li>
	{/if}
</ul>

<style>
	.list {
		list-style: none;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.filter {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		width: 100%;
		padding: 6px var(--space-2);
		border: 0;
		border-radius: var(--radius-2);
		background: none;
		color: var(--text-2);
		font: inherit;
		font-size: var(--text-sm);
		text-align: left;
		cursor: pointer;
	}

	.filter:hover {
		background: var(--surface-hover);
		color: var(--text);
	}

	.filter[aria-pressed='true'] {
		background: var(--surface);
		color: var(--text);
		font-weight: var(--weight-medium);
		box-shadow: var(--shadow-1);
	}

	.filter .label {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.all .label::first-letter {
		text-transform: uppercase;
	}

	.swatch {
		width: 10px;
		height: 10px;
		flex: none;
		border-radius: 3px;
		background: var(--e-line);
	}

	.n {
		font-variant-numeric: tabular-nums;
		font-size: var(--text-xs);
		color: var(--text-3);
	}

	.chips {
		list-style: none;
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
	}

	.chips .filter {
		width: auto;
		padding: 4px 10px;
		border: 1px solid var(--border);
		border-radius: var(--radius-full);
		font-size: var(--text-xs);
	}

	.chips .extra {
		display: none;
	}

	.chips .more {
		border-style: dashed;
		color: var(--accent-text);
	}

	.chips .filter[aria-pressed='true'] {
		border-color: var(--accent-line);
	}
</style>
