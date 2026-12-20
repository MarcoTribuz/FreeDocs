<script lang="ts">
	import { wizard } from '$lib/vm/wizard.svelte';
	import AdvancedPanel from './AdvancedPanel.svelte';
	import KeyFilePanel from './KeyFilePanel.svelte';
	import TermListPanel from './TermListPanel.svelte';
	import TextKeepPanel from './TextKeepPanel.svelte';

	/**
	 * Everything that shapes the next run and is not a decision about one value:
	 * the key file (or, for a paste, where its mapping goes), the term list, and
	 * the advanced settings.
	 *
	 * One home, opened from the bar. These were rendered on the file step, the
	 * text step and the review screen, three copies of one state, and on the
	 * review they filled a sticky side column 1101px tall in a 760px window, so
	 * the bottom of it could not be reached at all. From the bar they are one
	 * click away on every step that runs a scrub, including before a document is
	 * loaded, which is the reason they were on the file step in the first place.
	 */
</script>

<div class="options">
	<!-- The reverse path, decided before the run: the engine writes the key
	     file inside the scrub request, which is what keeps the mapping from ever
	     crossing the pipe into this window. -->
	{#if wizard.mode === 'text'}
		<TextKeepPanel />
	{:else}
		<KeyFilePanel />
	{/if}
	<TermListPanel />
	<AdvancedPanel />
</div>

<style>
	.options {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}
</style>
