<script lang="ts">
	import { machine } from '$lib/vm/machine.svelte';
	import { passphraseMinimum } from '$lib/app.svelte';
	import { decisions } from '$lib/vm/decisions.svelte';
	import { terms } from '$lib/vm/terms.svelte';
	import { basename } from '$lib/format';
	import type { TermFound } from '$lib/engine';
	import { i18n } from '$lib/i18n/index.svelte';
	import Button from '$lib/components/Button.svelte';
	import Callout from '$lib/components/Callout.svelte';
	import Card from '$lib/components/Card.svelte';
	import SegmentedControl from '$lib/components/SegmentedControl.svelte';
	import Select from '$lib/components/Select.svelte';
	import TermTypeSelect from '$lib/components/TermTypeSelect.svelte';
	import TextField from '$lib/components/TextField.svelte';

	/**
	 * The firm's term list: open or create it, unlock it once, edit it, and say
	 * whether this run uses it.
	 *
	 * Holds no rules. Whether a list can be opened is `capabilities.terms_available`,
	 * the passphrase floor and the entry limits are the engine's and re-checked
	 * there, and what an entry matches is decided in `core/overrides.py`. The
	 * entries never live here beyond the slice on screen: the engine holds the
	 * list, and a search asks it again rather than filtering a copy.
	 *
	 * One panel in two places, like the advanced settings: before a file is loaded,
	 * so the first preview can already use the list, and on the review screen,
	 * where its effect is visible.
	 */

	interface Props {
		/**
		 * The review's sidebar copy: unlock, the toggle and the entries, with
		 * the entries found in this document marked and walkable. Import,
		 * passphrase change and export stay in the run options, and the add field
		 * is the sidebar's own, which already says where a value goes.
		 */
		compact?: boolean;
		/** Entries that matched in the document on screen. */
		found?: TermFound[];
		/** Show the first occurrence of an entry found here. */
		onjump?: (term: TermFound) => void;
		/** The document on screen, for a value added to it alone. */
		path?: string;
	}
	let { compact = false, found = [], onjump, path }: Props = $props();
	const m = $derived(i18n.m);
	const scopes = $derived([
		{ value: 'document' as const, label: m.addScopeDocument() },
		{ value: 'list' as const, label: m.addScopeList() }
	]);
	function add(): void {
		if (compact && path) void decisions.addFromSidebar(path);
		else void terms.add();
	}
	const foundBy = $derived(new Map(found.map((term) => [term.value, term])));


	const available = $derived(terms.available);
	const blocker = $derived(terms.blocker);
	const passphraseError = $derived(
		terms.passphrase && blocker === 'passphrase'
			? m.termsNeedsPassphrase({ min: passphraseMinimum() })
			: terms.confirm && blocker === 'mismatch'
				? m.termsMismatch()
				: undefined
	);

	/**
	 * Every entity type the engine publishes, with OTHER named for what it means
	 * here. Its ordinary label is "yours", which is right in the findings table
	 * and wrong in a picker asking what a value is.
	 */
	const entityOptions = $derived(
		machine.entityList.map((entity) => ({
			value: entity.name,
			label:
				entity.name === 'OTHER'
					? m.termsEntityUnspecified()
					: (m.entity[entity.name]?.() ?? entity.name)
		}))
	);

	const rekey = $derived(terms.rekeyBlocker);
	const rekeyError = $derived(
		terms.next && rekey === 'passphrase'
			? m.termsNeedsPassphrase({ min: passphraseMinimum() })
			: terms.nextConfirm && rekey === 'mismatch'
				? m.termsMismatch()
				: undefined
	);

	/** A search asks the engine again; a keystroke per request is fine at 10 000 entries. */
	let searchTimer: ReturnType<typeof setTimeout> | undefined;
	function search(): void {
		clearTimeout(searchTimer);
		searchTimer = setTimeout(() => void terms.refresh(), 150);
	}
</script>

<!-- An id so the review's invite can open the run options right here. -->
<div id={compact ? undefined : 'term-list'} tabindex="-1" class="anchor">
<Card padding="tight">
	{#snippet header()}
		<h3>{m.termsTitle()}</h3>
	{/snippet}

	{#if !compact}<p class="hint">{m.termsHint()}</p>{/if}

	{#if !available}
		<!-- Disabled rather than offered and refused. The engine's sentence says
		     which half is missing, so it is quoted. -->
		<p class="error">{m.termsUnavailable()}</p>
		{#if machine.caps?.terms_unavailable_reason}
			<p class="hint" lang="en">{machine.caps.terms_unavailable_reason}</p>
		{/if}
	{:else if !terms.unlocked}
		<div class="row">
			{#if terms.path}
				<span class="mono path" title={terms.path}>{basename(terms.path)}</span>
			{/if}
			<Button variant="secondary" icon="folder-open" onclick={() => terms.pickFile()}>{m.termsOpen()}</Button>
			<Button variant="secondary" icon="plus" onclick={() => terms.pickNewFile()}>{m.termsNew()}</Button>
		</div>

		{#if terms.path}
			{#if terms.creating}
				<!-- Said before the file exists. Nothing recovers a forgotten
				     passphrase, and the second field is here for the same reason. -->
				<Callout tone="warn"><p>{m.termsNewWarning()}</p></Callout>
			{/if}
			<!-- Held for the life of the unlock and never stored: see
			     `vm/terms.svelte.ts`. -->
			<TextField
				type="password"
				autocomplete={terms.creating ? 'new-password' : 'current-password'}
				label={m.termsPassphrase()}
				error={terms.creating ? undefined : passphraseError}
				bind:value={() => terms.passphrase, (value) => terms.typePassphrase(value)}
				onEnter={terms.creating ? undefined : () => terms.unlock()}
			/>
			{#if terms.creating}
				<TextField
					type="password"
					autocomplete="new-password"
					label={m.termsConfirm()}
					error={passphraseError}
					bind:value={() => terms.confirm, (value) => terms.typeConfirm(value)}
					onEnter={() => terms.unlock()}
				/>
			{/if}
			<div class="row">
				<Button
					variant="primary"
					loading={terms.busy}
					disabled={blocker !== null}
					onclick={() => terms.unlock()}
				>
					{terms.creating ? m.termsCreate() : m.termsUnlock()}
				</Button>
				{#if terms.creating}
					<Button variant="ghost" onclick={() => terms.cancelNew()}>{m.termsCancel()}</Button>
				{:else}
					<Button variant="ghost" onclick={() => terms.close()}>{m.termsForget()}</Button>
				{/if}
			</div>
		{/if}
	{:else}
		<div class="row">
			<span class="mono path" title={terms.path ?? ''}>
				{terms.path ? basename(terms.path) : ''}
			</span>
			<span class="count">{m.termsCount({ count: terms.count })}</span>
			<Button variant="secondary" onclick={() => terms.lock()}>{m.termsLock()}</Button>
			<Button variant="ghost" onclick={() => terms.close()}>{m.termsForget()}</Button>
		</div>

		<label class="toggle">
			<input
				type="checkbox"
				checked={terms.use}
				onchange={(event) => terms.setUse(event.currentTarget.checked)}
			/>
			<span>{m.termsUse()}</span>
		</label>

		{#if compact && path}
			<!-- The sidebar's only add field once a list is open: where the value
			     goes is the remembered switch, see `decisions.addScope`. -->
			<SegmentedControl
				size="sm"
				fill
				label={m.addScopeLabel()}
				options={scopes}
				value={decisions.addScope}
				onchange={(scope) => decisions.setAddScope(scope)}
			/>
		{/if}
		<div class="add" id={compact ? 'term-add' : undefined}>
			<TextField
				label={compact ? m.addValueLabel() : m.termsNewValue()}
				bind:value={() => terms.newValue, (value) => terms.setNewValue(value)}
				maxlength={machine.caps?.term_max_characters}
				onEnter={add}
			/>
			<Select label={m.termsEntity()} bind:value={() => terms.newEntity, (value) => terms.setNewEntity(value)} options={entityOptions} />
			<Button
				variant="secondary"
				icon="plus"
				loading={terms.busy}
				disabled={terms.newValue.trim().length < (machine.caps?.term_min_characters ?? 1)}
				onclick={add}
			>
				{m.termsAdd()}
			</Button>
		</div>

		<TextField
			type="search"
			label={m.termsSearch()}
			bind:value={() => terms.query, (value) => terms.setQuery(value)}
			oninput={search}
		/>

		{#if terms.shown.length}
			<ul class="terms" class:stacked={compact}>
				{#each terms.shown as term (term.value)}
					{@const here = foundBy.get(term.value)}
					<li>
						{#if here && onjump}
							<button type="button" class="found" onclick={() => onjump(here)}>
								<code>{term.value}</code>
								<span class="count">{m.addedRemoved({ count: here.removed })}</span>
							</button>
						{:else}
							<code>{term.value}</code>
						{/if}
						<TermTypeSelect
							value={term.entity}
							of={term.value}
							disabled={terms.busy}
							onchange={(entity) => terms.retype(term.value, entity)}
						/>
						<Button
							variant="ghost"
							size="sm"
							icon="x"
							label={m.termsRemoveOne({ value: term.value })}
							disabled={terms.busy}
							onclick={() => terms.remove(term.value)}
						/>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="hint">{terms.query.trim() ? m.termsNoMatch() : m.termsEmpty()}</p>
		{/if}

		{#if !compact}
		<div class="row">
			<Button variant="secondary" disabled={terms.busy} onclick={() => terms.importFile()}>
				{m.termsImport()}
			</Button>
			{#if !terms.rekeying}
				<Button variant="ghost" disabled={terms.busy} onclick={() => terms.startRekey(true)}>
					{m.termsRekey()}
				</Button>
			{/if}
			{#if !terms.exportArmed}
				<Button variant="ghost" disabled={terms.busy} onclick={() => terms.armExport(true)}>
					{m.termsExport()}
				</Button>
			{/if}
		</div>

		{#if terms.rekeying}
			<!-- The current passphrase is asked again, not taken from the held one:
			     an unlocked window is not the owner. The warning is the new-list
			     one, because the consequence of forgetting is the same. -->
			<div class="rekey">
				<Callout tone="warn"><p>{m.termsNewWarning()}</p></Callout>
				<TextField
					type="password"
					autocomplete="current-password"
					label={m.termsCurrentPassphrase()}
					bind:value={() => terms.old, (value) => terms.typeOld(value)}
				/>
				<TextField
					type="password"
					autocomplete="new-password"
					label={m.termsNextPassphrase()}
					bind:value={() => terms.next, (value) => terms.typeNext(value)}
				/>
				<TextField
					type="password"
					autocomplete="new-password"
					label={m.termsConfirm()}
					error={rekeyError}
					bind:value={() => terms.nextConfirm, (value) => terms.typeNextConfirm(value)}
					onEnter={() => terms.rekey()}
				/>
				<div class="row">
					<Button
						variant="primary"
						loading={terms.busy}
						disabled={rekey !== null}
						onclick={() => terms.rekey()}
					>
						{m.termsRekeyConfirm()}
					</Button>
					<Button variant="ghost" onclick={() => terms.startRekey(false)}>{m.termsCancel()}</Button>
				</div>
			</div>
		{/if}

		{#if terms.exportArmed}
			<!-- Two clicks, and the cost is named between them. This is the one way
			     the list leaves its encryption. -->
			<Callout tone="danger">
				<p>{m.termsExportWarning()}</p>
				<div class="row">
					<Button variant="danger" onclick={() => terms.exportFile()}>{m.termsExportConfirm()}</Button>
					<Button variant="ghost" onclick={() => terms.armExport(false)}>{m.termsCancel()}</Button>
				</div>
			</Callout>
		{/if}

		{#if terms.imported}
			<Callout tone="warn" title={m.termsImportedTitle(terms.imported)} live>
				<p>{m.termsDeleteSource({ file: basename(terms.imported.source) })}</p>
				<p class="mono path">{terms.imported.source}</p>
				<Button variant="secondary" size="sm" onclick={() => terms.dismissImported()}>{m.termsDismiss()}</Button>
			</Callout>
		{/if}

		{#if terms.exported}
			<Callout tone="warn" title={m.termsExportedTitle()} verbatim live>
				<p>{terms.exported.warning}</p>
				<p class="mono path">{terms.exported.output}</p>
			</Callout>
		{/if}
		{/if}
	{/if}

	{#if terms.problem}
		<Callout tone="danger" verbatim live>
			<p>{terms.problem}</p>
		</Callout>
	{/if}
</Card>
</div>

<style>
	.found {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		min-width: 0;
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.found:hover code {
		text-decoration: underline;
	}
	.found .count {
		font-size: var(--text-xs);
		color: var(--text-2);
	}
	.found {
		flex: 1;
	}
	.found .count {
		color: var(--accent-text, var(--accent));
	}
	/* In the sidebar a row is too narrow for value, type and x on one line:
	   the value and its x on top, the type under the value. */
	.stacked li {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: start;
		column-gap: var(--space-1);
		row-gap: 2px;
		padding: var(--space-2) 0;
	}
	.stacked li > :global(.type) {
		grid-column: 1;
		grid-row: 2;
		justify-self: start;
		margin-left: calc(-1 * var(--space-1));
	}
	.stacked li > :global(button:last-child) {
		grid-column: 2;
		grid-row: 1;
	}
	.stacked code {
		overflow-wrap: break-word;
		word-break: normal;
	}
	.anchor:focus {
		outline: none;
	}
	.hint {
		margin-bottom: var(--space-3);
	}
	.row {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin: var(--space-3) 0;
	}

	.add {
		display: flex;
		align-items: flex-end;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin-bottom: var(--space-3);
	}

	.add > :global(:first-child) {
		flex: 1;
		min-width: 12rem;
	}

	.rekey {
		margin-bottom: var(--space-3);
	}

	.toggle {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		font-size: var(--text-sm);
		cursor: pointer;
		margin-bottom: var(--space-3);
	}

	.path {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: var(--text-xs);
		color: var(--text-2);
	}

	.count {
		font-size: var(--text-sm);
		color: var(--text-2);
	}

	.terms {
		list-style: none;
		margin: var(--space-2) 0 0;
		padding: 0;
		max-height: 16rem;
		overflow-y: auto;
	}

	.terms li {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		padding: var(--space-1) 0;
		border-bottom: 1px solid var(--border);
	}

	.terms code {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
		font-size: var(--text-sm);
	}


	.error {
		font-size: var(--text-sm);
		color: var(--danger-text);
	}

	.mono {
		font-family: var(--font-mono);
	}
</style>
