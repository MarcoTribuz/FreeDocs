<script lang="ts">
	import {
		addValue,
		addValueElsewhere,
		clearSpans,
		dropValue,
		loadPlaceholders,
		pickNewTermsFile,
		pickTermsFile,
		removeTerm,
		retypeTerm,
		saveValuesToTerms,
		session,
		setAddScope,
		termsInUse,
		summary,
		valueSpread
	} from '$lib/app.svelte';
	import type { RemovalUse } from '$lib/engine';
	import { showTermList } from '$lib/ui.svelte';
	import TermTypeSelect from '$lib/components/TermTypeSelect.svelte';
	import { folding, review, viewFor } from '$lib/review.svelte';
	import { i18n } from '$lib/i18n/index.svelte';
	import { basename } from '$lib/format';
	import { categoryOf } from '$lib/entities';
	import Badge from '$lib/components/Badge.svelte';
	import Button from '$lib/components/Button.svelte';
	import Callout from '$lib/components/Callout.svelte';
	import Card from '$lib/components/Card.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import SegmentedControl from '$lib/components/SegmentedControl.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import TextField from '$lib/components/TextField.svelte';
	import DocumentText from './DocumentText.svelte';
	import PdfPages from './PdfPages.svelte';
	import FindingDetail from './FindingDetail.svelte';
	import FindingsTable from './FindingsTable.svelte';
	import HiddenList from './HiddenList.svelte';

	/**
	 * The review: what was found, on the page, with one value's decision beside it.
	 *
	 * Three panes that scroll themselves. The previous layout was one long page
	 * with a sticky side column, and both halves of that failed on a real
	 * document: the column was 1101px tall in a 760px window, so its bottom could
	 * not be reached, and below 62rem it stacked under a 6300px document, which
	 * put the decision for a value 5801px below the value (measured, see
	 * docs/plans/ui-redesign.md). Now:
	 *
	 *  - ≥1180px: the values found on the left as filters, the page, the detail.
	 *  - 900–1180px: the filters become a row of chips above the page.
	 *  - <900px: the detail is a panel over the page, opened by choosing a value
	 *    (or by `a`) and closed by Escape or its button.
	 *
	 * Everything that shapes the run rather than one value — key file, term
	 * list, advanced settings — is in the bar's Options panel (RunOptions), and
	 * the scrub itself is the bar's primary action.
	 */

	const m = $derived(i18n.m);

	const path = $derived(session.activePath ?? session.files[0] ?? null);
	const inspection = $derived(path ? (session.inspections[path] ?? null) : null);

	let heading: HTMLHeadingElement | undefined = $state();
	let addField: HTMLInputElement | undefined = $state();

	/* Most frequent first: the long tail of a type with one value is what a
	   person looks at last. */
	const groups = $derived(
		inspection ? [...summary(inspection)].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])) : []
	);
	/** How many types the chip row shows before "N more". */
	const CHIPS = 6;
	let allChips = $state(false);

	const views = $derived([
		{ value: 'document' as const, label: m.viewDocument() },
		{ value: 'list' as const, label: m.viewList() }
	]);
	/** What the person typed for this file, and what each did, by value. */
	const typed = $derived(path ? (session.extraValues[path] ?? []) : []);
	const usage = $derived(new Map((inspection?.removals ?? []).map((use) => [use.value, use])));
	/** The finding at a typed value's first occurrence: the engine's offsets. */
	function firstOf(use: RemovalUse | undefined): number | null {
		return use ? indexAt(use.first) : null;
	}
	function indexAt(start: number | null): number | null {
		if (start === null || !inspection) return null;
		const index = inspection.findings.findIndex((finding) => finding.start === start);
		return index === -1 ? null : index;
	}
	/** The list's entries that matched here; only while the list is in use. */
	const listOn = $derived(termsInUse());
	const listed = $derived(listOn ? (inspection?.terms_found ?? []) : []);
	const scopes = $derived([
		{ value: 'document' as const, label: m.addScopeDocument() },
		{ value: 'list' as const, label: m.addScopeList() }
	]);
	/** Values the person unticked in the offer; the rest are added. */
	let unticked = $state<Set<string>>(new Set());
	const offered = $derived(
		(session.termsOffer?.values ?? []).filter((item) => !unticked.has(item.value))
	);

	const surfaces = $derived([
		{ value: 'pages' as const, label: m.viewPages() },
		{ value: 'text' as const, label: m.viewText() }
	]);
	/** The engine could not draw this file's first page: show its text instead. */
	let pagesFailed = $state(false);
	$effect(() => {
		void path;
		pagesFailed = false;
	});
	const showPages = $derived(
		review.mode === 'document' && !!inspection?.pages && review.pages && !pagesFailed
	);
	const readings = $derived([
		{ value: 'original' as const, label: m.viewOriginal() },
		{ value: 'model' as const, label: m.viewAsModel() }
	]);

	/* The placeholders for the view as the model reads it, asked of the engine
	   only while that view is showing and again after every decision. */
	$effect(() => {
		if (review.asModel && path && inspection) void loadPlaceholders(path);
	});
	const placeholders = $derived.by(() => {
		if (!review.asModel || !path || !inspection) return null;
		const planned = session.placeholders[path];
		return planned?.inspection === inspection ? planned.byFinding : null;
	});

	/* A value chosen opens the detail where it is a panel; nothing chosen closes it. */
	$effect(() => {
		if (review.selected !== null) review.detailOpen = true;
	});

	function closeDetail() {
		review.selected = null;
		review.detailOpen = false;
	}

	function focusAddValue() {
		review.detailOpen = true;
		requestAnimationFrame(() => addField?.focus());
	}
</script>

{#snippet filters(kind: 'list' | 'chips')}
	<ul class={kind} aria-label={m.filterByType()}>
		<li>
			<button
				type="button"
				class="filter all"
				aria-pressed={review.filter === ''}
				onclick={() => (review.filter = '')}
			>
				<span class="label">{m.allTypes()}</span>
				<span class="n">{inspection?.findings.length ?? 0}</span>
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
					onclick={() => (review.filter = review.filter === entity ? '' : entity)}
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
{/snippet}

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
	class="review"
	class:open={review.detailOpen}
	onkeydown={(event) => {
		if (event.key === 'Escape' && review.detailOpen) closeDetail();
	}}
>
	{#if inspection && inspection.findings.length}
		<aside class="groups">
			<h3>{m.valuesFound()}</h3>
			{@render filters('list')}
		</aside>
	{/if}

	<section class="center">
		<div class="head">
			<div class="title">
				<!-- tabindex so the page can move focus here on a step change: an SPA
				     has no page load, and without it a step change is silent. -->
				<h2 bind:this={heading} tabindex="-1">
					{session.mode === 'text'
						? m.textReviewTitle()
						: path
							? m.reviewOf({ file: basename(path) })
							: m.stepReview()}
				</h2>
				{#if inspection}
					<p class="counts">
						{m.findingCount({ count: inspection.findings.length })} · {m.fileSummary({
							format: inspection.format,
							characters: inspection.characters
						})}
						{#if session.reviewModel}
							<Badge tone="accent">{m.reviewBadge({ model: session.reviewModel })}</Badge>
						{/if}
					</p>
				{/if}
			</div>

			{#if inspection}
				<div class="tools">
					<SegmentedControl
						size="sm"
						label={m.stepReview()}
						options={views}
						value={review.mode}
						onchange={(value) => (review.mode = value)}
					/>
					{#if review.mode === 'document' && inspection.pages && !pagesFailed}
						<SegmentedControl
							size="sm"
							label={m.viewPages()}
							options={surfaces}
							value={review.pages ? 'pages' : 'text'}
							onchange={(value) => (review.pages = value === 'pages')}
						/>
					{/if}
					{#if review.mode === 'document' && inspection.text && !showPages}
						{@const view = viewFor(path ?? '', inspection)}
						<button
							type="button"
							class="fold"
							aria-pressed={folding(view)}
							onclick={() => (review.onlyFindings = !folding(view))}
						>
							{m.onlyFindings()}
						</button>
					{:else if review.mode === 'list'}
						<TextField label={m.searchValues()} inline bind:value={review.query} />
					{/if}
				</div>
			{/if}
		</div>

		{#if inspection && inspection.findings.length}
			<div class="chiprow">{@render filters('chips')}</div>
		{/if}

		<div class="scroller">
			{#if !path}
				<EmptyState icon="file-text" title={m.stepReviewLocked()} level={3} />
			{:else if session.busy === path && !inspection}
				<Card><Skeleton label={m.reading()} lines={8} /></Card>
			{:else if inspection}
				{#if inspection.warnings.length}
					<!-- Quoted in English, each in its own lang="en" paragraph so the
					     translated toggle beside it is not announced as English. A
					     warning that lists parts comes with the engine's brief form;
					     the list folds behind the toggle instead of filling the screen. -->
					<Callout tone="warn">
						{#each inspection.warnings as warning, at (warning)}
							{@const listed = inspection.warning_parts?.[at]}
							{#if listed}
								<p lang="en">{listed.brief}</p>
								<details class="parts">
									<summary>{m.showFiles({ count: listed.parts.length })}</summary>
									<ul lang="en">
										{#each listed.parts as part (part)}<li class="mono">{part}</li>{/each}
									</ul>
								</details>
							{:else}
								<p lang="en">{warning}</p>
							{/if}
						{/each}
					</Callout>
				{/if}

				{#if inspection.hidden?.length}
					<!-- The leak users do not expect, said before the scrub rather than
					     after. `kind` is a closed vocabulary with real words; `detail` is
					     an engine f-string, quoted behind a toggle. Neither is a value. -->
					<div class="hidden-note">
						<h4>{m.hiddenPendingTitle()}</h4>
						<HiddenList items={inspection.hidden} />
					</div>
				{/if}

				{#if inspection.findings.length === 0}
					<Card><EmptyState icon="shield-check" title={m.nothingMatched()} level={3} /></Card>
				{/if}

				{#if review.mode === 'document'}
					{#if inspection.text}
						<!-- Centred over the page and full size, as in the approved
						     preview: it changes what the page itself says, so it sits
						     on the page rather than among the toolbar's switches. -->
						<div class="reading">
							<SegmentedControl
								label={m.viewAsModel()}
								options={readings}
								value={review.asModel ? 'model' : 'original'}
								onchange={(value) => (review.asModel = value === 'model')}
							/>
						</div>
					{/if}
					{#if showPages && path}
						<PdfPages
							{path}
							{inspection}
							pages={inspection.pages ?? 0}
							{placeholders}
							{focusAddValue}
							onfail={() => (pagesFailed = true)}
						/>
					{:else}
						<article class="page on-page">
							<DocumentText {path} {inspection} {placeholders} {focusAddValue} />
						</article>
					{/if}
				{:else}
					<Card padding="normal"><FindingsTable {path} {inspection} /></Card>
				{/if}
			{/if}
		</div>
	</section>

	{#if path && inspection}
		<aside class="detail">
			<div class="close">
				<Button variant="ghost" size="sm" icon="x" label={m.closeDetail()} onclick={closeDetail} />
			</div>

			<FindingDetail {path} {inspection} />

			<!-- The other half of the loop. Detection is measured, not complete, so
			     the person reading the preview is the only one who can add what it
			     missed — and the engine, not this window, decides what happens to it. -->
			<div class="add">
				{#if listOn}
					<!-- Only with a list in use: the choice does not exist without one.
					     Remembered, see `session.addScope`. -->
					<SegmentedControl
						size="sm"
						fill
						label={m.addScopeLabel()}
						options={scopes}
						value={session.addScope}
						onchange={setAddScope}
					/>
				{/if}
				<div class="addrow">
					<div class="grow">
					<TextField
						bind:element={addField}
						label={m.addValueLabel()}
						placeholder={m.addValuePlaceholder()}
						bind:value={session.pending[path]}
						onEnter={() => addValue(path)}
					/>
					</div>
					<Button
						icon="plus"
						onclick={() => addValue(path)}
						disabled={!(session.pending[path] ?? '').trim()}
					>
						{m.add()}
					</Button>
				</div>
				{#if session.termsOffer && session.termsUnlocked && session.termsOffer.path === path}
					<!-- The list was opened from the invite, for these values. Offered,
					     never added silently: an ordinary word in a firm-wide list is
					     removed from every document after. -->
					<div class="invite">
						<p><strong>{m.termsOfferTitle({ count: session.termsOffer.values.length })}</strong></p>
						<p>{m.termsOfferBody()}</p>
						<ul class="offer">
							{#each session.termsOffer.values as item (item.value)}
								<li>
									<label>
										<input
											type="checkbox"
											checked={!unticked.has(item.value)}
											onchange={() => {
												const next = new Set(unticked);
												if (next.has(item.value)) next.delete(item.value);
												else next.add(item.value);
												unticked = next;
											}}
										/>
										<span class="mono">{item.value}</span>
									</label>
								</li>
							{/each}
						</ul>
						<div class="invite-actions">
							<Button
								size="sm"
								loading={session.termsBusy}
								disabled={offered.length === 0}
								onclick={async () => {
									await saveValuesToTerms(offered);
									session.termsOffer = null;
									unticked = new Set();
								}}
							>
								{m.termsOfferConfirm({ count: offered.length })}
							</Button>
							<Button
								size="sm"
								variant="ghost"
								onclick={() => {
									session.termsOffer = null;
									unticked = new Set();
								}}
							>
								{m.notNow()}
							</Button>
						</div>
					</div>
				{/if}

				{#if typed.length || listed.length}
					<!-- Where what was typed went. "Add" used to clear the field and
					     re-read the file with nothing on screen to say what it did; a
					     value that matched nothing looked exactly like one that worked. -->
					<section class="typed" aria-label={m.addedByYou()}>
						<h4>{m.addedByYou()}</h4>
						<ul>
							{#each typed as item (item.value)}
								{@const use = usage.get(item.value)}
								{@const target = firstOf(use)}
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
											onclick={() => dropValue(path, item.value)}
										/>
									</div>
									{#if session.mode !== 'text' && session.files.length > 1 && valueSpread(item.value) < session.files.length}
										<Button
											variant="link"
											onclick={() => addValueElsewhere(path, item.value)}
										>
											{m.addedElsewhere()}
										</Button>
									{/if}
								</li>
							{/each}
							{#each listed as term (term.value)}
								{@const target = indexAt(term.first)}
								<!-- An entry of the firm's list that matched here: retyped or
								     taken out of the list from where the person is looking. -->
								<li>
									<div class="typed-row">
										<button
											type="button"
											class="typed-value"
											disabled={target === null}
											onclick={() => (review.jump = target)}
										>
											<span class="mono">{term.value}</span>
											<span class="typed-state">
												<span class="badge">{m.termBadge()}</span>
												{m.addedRemoved({ count: term.removed })}
											</span>
										</button>
										<Button
											variant="ghost"
											size="sm"
											icon="x"
											label={m.termsRemoveOne({ value: term.value })}
											disabled={session.termsBusy}
											onclick={() => removeTerm(term.value)}
										/>
									</div>
									<TermTypeSelect
										value={term.entity}
										of={term.value}
										disabled={session.termsBusy}
										onchange={(entity) => retypeTerm(term.value, entity)}
									/>
								</li>
							{/each}
						</ul>
					</section>

					{#if session.mode !== 'text' && !(session.termsOffer && session.termsUnlocked) && (typed.length >= 5 || typed.some((item) => valueSpread(item.value) >= 2))}
						<!-- A list typed again for every document is a register. The
						     encrypted term list is where a register belongs. -->
						<div class="invite">
							<p><strong>{m.termsInviteTitle()}</strong> {m.termsInviteBody()}</p>
							{#if session.termsUnlocked}
								<Button
									size="sm"
									loading={session.termsBusy}
									onclick={() => saveValuesToTerms(typed)}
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
											if (path) session.termsOffer = { path, values: [...typed] };
											if (await pickTermsFile()) showTermList();
										}}
									>
										{m.termsOpen()}
									</Button>
									<Button
										size="sm"
										variant="secondary"
										icon="plus"
										onclick={async () => {
											if (path) session.termsOffer = { path, values: [...typed] };
											if (await pickNewTermsFile()) showTermList();
										}}
									>
										{m.termsNew()}
									</Button>
								</div>
								{#if session.termsPath}
									<Button variant="link" onclick={showTermList}>{m.termsInviteOpen()}</Button>
								{/if}
							{/if}
						</div>
					{/if}
				{/if}
				{#if (session.keptSpans[path] ?? []).length > 0}
					<p class="hint">
						{m.keptOnPurpose({ count: (session.keptSpans[path] ?? []).length })}
						<Button variant="link" onclick={() => clearSpans(path)}>{m.undoAll()}</Button>
					</p>
				{/if}
				{#if inspection.terms}
					<!-- Counts only: a client register is mostly absent from any one
					     document, so which entries did not match is named nowhere. -->
					<p class="hint">{m.termsMatched(inspection.terms)}</p>
				{/if}
			</div>

			<!-- The keys, said where they are used. They were in a hidden element
			     only a screen reader could find. -->
			<p class="hint keys">{m.keyboardHelp()}</p>
		</aside>
	{/if}
</div>

<style>
	.review {
		position: relative;
		display: grid;
		grid-template-columns: 15rem minmax(0, 1fr) 20rem;
		height: 100%;
	}

	/* ---- the values found ----------------------------------------------- */
	.groups {
		overflow: auto;
		padding: var(--space-4) var(--space-3);
		border-right: 1px solid var(--border);
	}
	.groups h3 {
		margin: 0 var(--space-2) var(--space-2);
		font-size: var(--text-sm);
		font-weight: var(--weight-semibold);
		color: var(--text-2);
	}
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

	.chiprow {
		display: none;
		padding: 0 var(--space-5) var(--space-2);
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

	/* ---- the page ------------------------------------------------------- */
	.center {
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
	}
	.head {
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: var(--space-3);
		flex-wrap: wrap;
		padding: var(--space-4) var(--space-5) var(--space-3);
	}
	h2 {
		font-size: var(--text-lg);
		line-height: var(--lh-lg);
		font-weight: var(--weight-semibold);
		overflow-wrap: anywhere;
	}
	.counts {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		flex-wrap: wrap;
		margin-top: 2px;
		font-size: var(--text-sm);
		color: var(--text-2);
	}
	.tools {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		flex-wrap: wrap;
	}
	.fold {
		min-height: 1.75rem;
		padding: 4px 10px;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-2);
		background: none;
		color: var(--text-2);
		font: inherit;
		font-size: var(--text-xs);
		cursor: pointer;
	}
	.fold[aria-pressed='true'] {
		background: var(--accent-soft);
		border-color: var(--accent-line);
		color: var(--accent-text);
	}

	.scroller {
		flex: 1;
		min-height: 0;
		overflow: auto;
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding: var(--space-2) var(--space-5) var(--space-6);
	}
	.page {
		width: 100%;
		max-width: 46rem;
		margin: 0 auto;
		padding: 3.25rem 4rem;
		border-radius: 2px;
		box-shadow: var(--page-shadow);
	}
	.hidden-note {
		max-width: 46rem;
		width: 100%;
		margin: 0 auto;
		padding: var(--space-3) var(--space-4);
		border-radius: var(--radius-3);
		background: var(--surface);
		border: 1px solid var(--border);
	}
	.hidden-note h4 {
		font-size: var(--text-sm);
		margin-bottom: var(--space-1);
	}

	/* ---- the detail ----------------------------------------------------- */
	.detail {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		overflow: auto;
		padding: var(--space-4);
		border-left: 1px solid var(--border);
		background: var(--surface-2);
	}
	.close {
		display: none;
		justify-content: flex-end;
	}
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
	.keys {
		margin-top: auto;
		font-size: var(--text-xs);
	}

	/* ---- widths (docs/plans/ui-redesign.md) ----------------------------- */
	@media (max-width: 73.75rem) {
		.review {
			grid-template-columns: minmax(0, 1fr) 20rem;
		}
		.groups {
			display: none;
		}
		.chiprow {
			display: block;
		}
	}
	@media (max-width: 56.25rem) {
		.review {
			grid-template-columns: minmax(0, 1fr);
		}
		.head,
		.chiprow {
			padding-left: var(--space-4);
			padding-right: var(--space-4);
		}
		.scroller {
			padding: var(--space-2) var(--space-3) var(--space-5);
		}
		.page {
			padding: 2rem 1.75rem;
		}
		/* The detail slides over the page instead of taking a column from it. */
		.detail {
			position: absolute;
			top: 0;
			right: 0;
			bottom: 0;
			z-index: var(--z-panel);
			width: min(22rem, 92%);
			box-shadow: var(--shadow-3);
			transform: translateX(105%);
			visibility: hidden;
			transition:
				transform var(--dur-2) var(--ease-out),
				visibility 0s linear var(--dur-2);
		}
		.open .detail {
			transform: none;
			visibility: visible;
			transition: transform var(--dur-2) var(--ease-out);
		}
		.close {
			display: flex;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.detail,
		.open .detail {
			transition: none;
		}
	}
	.reading {
		display: flex;
		justify-content: center;
		margin-bottom: var(--space-3);
	}
	.parts summary {
		cursor: pointer;
		font-size: var(--text-sm);
	}
	.parts ul {
		max-height: 12rem;
		overflow: auto;
		margin: var(--space-1) 0 0;
		padding-left: var(--space-4);
		font-size: var(--text-xs);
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
	.badge {
		margin-right: var(--space-1);
		padding: 0 var(--space-1);
		border-radius: var(--radius-1);
		background: var(--accent-soft);
		color: var(--accent-text, var(--text));
		font-weight: var(--weight-semibold);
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
	.invite-actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.invite p {
		margin: 0 0 var(--space-2);
	}
</style>
