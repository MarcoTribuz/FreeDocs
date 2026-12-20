<script lang="ts">
	import { machine } from '$lib/vm/machine.svelte';
	/**
	 * The type of one term-list entry, changeable in place.
	 *
	 * A bare select with an accessible name rather than a labelled field: it sits
	 * in a row beside the value it describes, which is what the name says. The
	 * choice is sent to the engine at once - retyping is a save of the list.
	 */
	import { i18n } from '$lib/i18n/index.svelte';

	interface Props {
		value: string;
		/** The entry's value, for the accessible name. */
		of: string;
		disabled?: boolean;
		onchange: (entity: string) => void;
	}

	let { value, of, disabled = false, onchange }: Props = $props();
	const m = $derived(i18n.m);

	// OTHER is named for what it means here; its ordinary label is "yours",
	// which is right in the findings table and wrong in a picker.
	const options = $derived(
		machine.entityList.map((entity) => ({
			value: entity.name,
			label:
				entity.name === 'OTHER'
					? m.termsEntityUnspecified()
					: (m.entity[entity.name]?.() ?? entity.name)
		}))
	);
</script>

<select
	class="type"
	aria-label={m.termType({ value: of })}
	{value}
	{disabled}
	onchange={(event) => onchange((event.currentTarget as HTMLSelectElement).value)}
>
	{#each options as option (option.value)}
		<option value={option.value}>{option.label}</option>
	{/each}
</select>

<style>
	.type {
		max-width: 10rem;
		padding: 2px var(--space-1);
		border: 1px solid transparent;
		border-radius: var(--radius-1);
		background: transparent;
		color: var(--text-2);
		font: inherit;
		font-size: var(--text-xs);
		cursor: pointer;
	}
	.type:hover,
	.type:focus {
		border-color: var(--border-strong);
		color: var(--text);
	}
</style>
