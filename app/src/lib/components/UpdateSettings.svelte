<script lang="ts">
	import { onMount } from 'svelte';
	import { updates } from '$lib/vm/updates.svelte';
	import { wizard } from '$lib/vm/wizard.svelte';
	import { i18n } from '$lib/i18n/index.svelte';
	import Button from './Button.svelte';

	/**
	 * Absent, not disabled, where the build has no updater: the Store and the
	 * portable copy are updated another way, and a dead switch would say
	 * otherwise.
	 */
	const m = $derived(i18n.m);
	onMount(() => void updates.refresh());
</script>

{#if updates.status}
	<div class="updates">
		<span>{m.updates()}</span>
		<label>
			<input
				type="checkbox"
				checked={updates.status.automatic}
				onchange={(event) => updates.setAutomatic(event.currentTarget.checked)}
			/>
			<span>{m.updatesAutomatic()}</span>
		</label>
		<p>{m.updatesNote()}</p>
		<div>
			<Button size="sm" disabled={wizard.busy !== null} onclick={() => updates.check()}>
				{m.updatesCheck()}
			</Button>
		</div>
	</div>
{/if}

<style>
	.updates {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		max-width: 20rem;
		font-size: var(--text-sm);
		font-weight: var(--weight-medium);
		color: var(--text-2);
	}
	label {
		display: flex;
		gap: var(--space-2);
		align-items: baseline;
		font-weight: var(--weight-normal);
		color: var(--text);
	}
	p {
		margin: 0;
		font-size: var(--text-xs);
		font-weight: var(--weight-normal);
		color: var(--text-3);
	}
</style>
