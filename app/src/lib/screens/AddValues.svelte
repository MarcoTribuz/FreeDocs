<script lang="ts">
	import type { Inspection } from '$lib/engine';
	import { findingAt, firstOccurrence, looksLikeRegister, toggled, usageByValue } from '$lib/added';
	import { i18n } from '$lib/i18n/index.svelte';
	import { review } from '$lib/vm/review.svelte';
	import { decisions } from '$lib/vm/decisions.svelte';
	import { documents } from '$lib/vm/documents.svelte';
	import { terms } from '$lib/vm/terms.svelte';
	import { wizard } from '$lib/vm/wizard.svelte';
	import Button from '$lib/components/Button.svelte';
	import TextField from '$lib/components/TextField.svelte';
	import TermListPanel from './TermListPanel.svelte';

	/**
	 * The review's "add what it missed" pane: the field, the term list's offer,
	 * what was typed and what each did, the list's own entries.
	 *
	 * Split out of `ReviewStep.svelte` (step 8 of docs/plans/frontend-mvvm.md).
	 * What it works out is in `lib/added.ts`, pure and tested; this lays it out
	 * and forwards the clicks to `decisions` and `terms`.
	 */
	let { path, inspection }: { path: string; inspection: Inspection } = $props();

	const m = $derived(i18n.m);

	let addField: HTMLInputElement | undefined = $state();

	/** What the person typed for this file, and what each did, by value. */
	const typed = $derived(decisions.extraValues[path] ?? []);
	const usage = $derived(usageByValue(inspection));
	/**
	 * An unlocked list brings its own add field, with the "this document /
	 * always" switch, so the plain one goes. A locked list cannot take a value,
	 * so until it is unlocked the plain field stays.
	 */
	const sidebarList = $derived(wizard.mode !== 'text' && !!terms.path && terms.unlocked);
	/** The list's entries that matched here; only while the list is in use. */
	const listed = $derived(terms.inUse ? (inspection.terms_found ?? []) : []);
	/** Values the person unticked in the offer; the rest are added. */
	let unticked = $state<Set<string>>(new Set());
	const offered = $derived(
		(terms.offer?.values ?? []).filter((item) => !unticked.has(item.value))
	);

	/** `a` in the review: to the add field, or the list's when it has one. */
	export function focus(): void {
		(addField ?? document.querySelector<HTMLInputElement>('#term-add input'))?.focus();
	}
</script>

<!-- The other half of the loop. Detection is measured, not complete, so
     the person reading the preview is the only one who can add what it
     missed — and the engine, not this window, decides what happens to it. -->
<div class="add">
	{#if !sidebarList}
	<div class="addrow">
		<div class="grow">
		<TextField
			bind:element={addField}
			label={m.addValueLabel()}
			placeholder={m.addValuePlaceholder()}
			bind:value={() => decisions.pending[path] ?? '', (value) => decisions.setPending(path, value)}
			onEnter={() => decisions.addValue(path)}
		/>
		</div>
		<Button
			icon="plus"
			onclick={() => decisions.addValue(path)}
			disabled={!(decisions.pending[path] ?? '').trim()}
		>
			{m.add()}
		</Button>
	</div>
	{/if}
	{#if terms.offer && terms.unlocked && terms.offer.path === path}
		<!-- The list was opened from the invite, for these values. Offered,
		     never added silently: an ordinary word in a firm-wide list is
		     removed from every document after. -->
		<div class="invite">
			<p><strong>{m.termsOfferTitle({ count: terms.offer.values.length })}</strong></p>
			<p>{m.termsOfferBody()}</p>
			<ul class="offer">
				{#each terms.offer.values as item (item.value)}
					<li>
						<label>
							<input
								type="checkbox"
								checked={!unticked.has(item.value)}
								onchange={() => (unticked = toggled(unticked, item.value))}
							/>
							<span class="mono">{item.value}</span>
						</label>
					</li>
				{/each}
			</ul>
			<div class="invite-actions">
				<Button
					size="sm"
					loading={terms.busy}
					disabled={offered.length === 0}
					onclick={async () => {
						await decisions.saveValuesToTerms(offered);
						terms.dismissOffer();
						unticked = new Set();
					}}
				>
					{m.termsOfferConfirm({ count: offered.length })}
				</Button>
				<Button
					size="sm"
					variant="ghost"
					onclick={() => {
						terms.dismissOffer();
						unticked = new Set();
					}}
				>
					{m.notNow()}
				</Button>
			</div>
		</div>
	{/if}

	{#if typed.length}
		<!-- Where what was typed went. "Add" used to clear the field and
		     re-read the file with nothing on screen to say what it did; a
		     value that matched nothing looked exactly like one that worked. -->
		<section class="typed" aria-label={m.addedByYou()}>
			<h4>{m.addedByYou()}</h4>
			<ul>
				{#each typed as item (item.value)}
					{@const use = usage.get(item.value)}
					{@const target = firstOccurrence(inspection, use)}
					<li>
						<div class="typed-row">
							<button
								type="button"
								class="typed-value"
								disabled={target === null}
								onclick={() => (review.jump = target)}
							>
								<span class="mono">{item.value}</span>
								<span
									class="typed-state"
									class:missing={use && !use.present}
								>
									{#if !use}
										…
									{:else if use.removed}
										{m.addedRemoved({ count: use.removed })}
									{:else if use.present}
										{m.addedCovered()}
									{:else}
										{m.addedNotFound()}
									{/if}
								</span>
							</button>
							<Button
								variant="ghost"
								size="sm"
								icon="x"
								label={m.dropAdded({ value: item.value })}
								onclick={() => decisions.dropValue(path, item.value)}
							/>
						</div>
						{#if wizard.mode !== 'text' && documents.files.length > 1 && decisions.valueSpread(item.value) < documents.files.length}
							<Button
								variant="link"
								onclick={() => decisions.addValueElsewhere(path, item.value)}
							>
								{m.addedElsewhere()}
							</Button>
						{/if}
					</li>
				{/each}
			</ul>
		</section>

		{#if wizard.mode !== 'text' && !(terms.offer && terms.unlocked) && looksLikeRegister(typed.map((item) => item.value), (value) => decisions.valueSpread(value))}
			<!-- A list typed again for every document is a register. The
			     encrypted term list is where a register belongs. -->
			<div class="invite">
				<p><strong>{m.termsInviteTitle()}</strong> {m.termsInviteBody()}</p>
				{#if terms.unlocked}
					<Button
						size="sm"
						loading={terms.busy}
						onclick={() => decisions.saveValuesToTerms(typed)}
					>
						{m.termsInviteSave({ count: typed.length })}
					</Button>
				{:else}
					<!-- Straight to the file, then the run options open on the
					     term list for the passphrase. -->
					<div class="invite-actions">
						<Button
							size="sm"
							variant="secondary"
							icon="folder-open"
							onclick={async () => {
								if (path) terms.offerValues(path, [...typed]);
								await terms.pickFile();
							}}
						>
							{m.termsOpen()}
						</Button>
						<Button
							size="sm"
							variant="secondary"
							icon="plus"
							onclick={async () => {
								if (path) terms.offerValues(path, [...typed]);
								await terms.pickNewFile();
							}}
						>
							{m.termsNew()}
						</Button>
					</div>
				{/if}
			</div>
		{/if}
	{/if}
	{#if (decisions.keptSpans[path] ?? []).length > 0}
		<p class="hint">
			{m.keptOnPurpose({ count: (decisions.keptSpans[path] ?? []).length })}
			<Button variant="link" onclick={() => decisions.clearSpans(path)}>{m.undoAll()}</Button>
		</p>
	{/if}
	{#if wizard.mode !== 'text' && terms.path}
		<!-- Once a list exists it lives here, where its effect is seen:
		     unlock, use, retype or drop an entry without opening the run
		     options. The entries found in this document are marked. -->
		<div class="terms-side">
			<TermListPanel
				compact
				{path}
				found={listed}
				onjump={(term) => {
					const target = findingAt(inspection, term.first);
					if (target !== null) review.jump = target;
				}}
			/>
		</div>
	{/if}
	{#if inspection.terms}
		<!-- Counts only: a client register is mostly absent from any one
		     document, so which entries did not match is named nowhere. -->
		<p class="hint">{m.termsMatched(inspection.terms)}</p>
	{/if}
</div>

<style>
	.add {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	.addrow {
		display: flex;
		align-items: flex-end;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.grow {
		flex: 1 1 12rem;
		min-width: 0;
	}

	.typed h4 {
		margin: var(--space-3) 0 var(--space-1);
		font-size: var(--text-sm);
	}

	.typed ul {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.typed-row {
		display: flex;
		align-items: center;
		gap: var(--space-1);
	}

	.typed-value {
		display: flex;
		flex: 1;
		min-width: 0;
		flex-direction: column;
		align-items: flex-start;
		padding: var(--space-1) var(--space-2);
		border: 1px solid var(--border);
		border-radius: var(--radius-2);
		background: var(--surface);
		color: var(--text);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}

	.typed-value:disabled {
		cursor: default;
	}

	.typed-value:not(:disabled):hover {
		border-color: var(--accent-line);
	}

	.typed-value .mono {
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.typed-state {
		font-size: var(--text-xs);
		color: var(--text-2);
	}

	.typed-state.missing {
		color: var(--warn-text);
	}

	.invite {
		margin-top: var(--space-3);
		padding: var(--space-2) var(--space-3);
		border-radius: var(--radius-2);
		background: var(--accent-soft);
		font-size: var(--text-sm);
	}

	.add :global(.seg) {
		margin-bottom: var(--space-2);
	}

	.offer {
		margin: 0 0 var(--space-2);
		padding: 0;
		list-style: none;
	}

	.offer label {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}

	.terms-side {
		margin-top: var(--space-3);
	}

	.invite-actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.invite p {
		margin: 0 0 var(--space-2);
	}
</style>
