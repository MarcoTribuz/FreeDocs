<script lang="ts">
	import { documents } from '$lib/vm/documents.svelte';
	import { options } from '$lib/vm/options.svelte';
	import { wizard } from '$lib/vm/wizard.svelte';
	import { folding, review, viewFor } from '$lib/vm/review.svelte';
	import { i18n } from '$lib/i18n/index.svelte';
	import { basename } from '$lib/format';
	import Badge from '$lib/components/Badge.svelte';
	import Button from '$lib/components/Button.svelte';
	import Callout from '$lib/components/Callout.svelte';
	import Card from '$lib/components/Card.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import SegmentedControl from '$lib/components/SegmentedControl.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import ReadingSheet from '$lib/components/ReadingSheet.svelte';
	import TextField from '$lib/components/TextField.svelte';
	import AddValues from './AddValues.svelte';
	import TypeFilters from './TypeFilters.svelte';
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

	const path = $derived(documents.activePath ?? documents.files[0] ?? null);
	const inspection = $derived(path ? (documents.inspections[path] ?? null) : null);
	/* The columns stand in place while a file is read, so the page does not
	   collapse into the first one and jump when the answer arrives. */
	const reading = $derived(!!path && wizard.busy === path && !inspection);

	let heading: HTMLHeadingElement | undefined = $state();
	let addValues: AddValues | undefined = $state();


	const views = $derived([
		{ value: 'document' as const, label: m.viewDocument() },
		{ value: 'list' as const, label: m.viewList() }
	]);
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
		if (review.asModel && path && inspection) void documents.loadPlaceholders(path);
	});
	const placeholders = $derived.by(() => {
		if (!review.asModel || !path || !inspection) return null;
		const planned = documents.placeholders[path];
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
		requestAnimationFrame(() => addValues?.focus());
	}
</script>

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
			<TypeFilters {inspection} kind="list" />
		</aside>
	{:else if inspection}
		<!-- Kept with nothing in it: without the column the grid moves the page
		     into the first one and the window reads as broken. -->
		<aside class="groups">
			<h3>{m.valuesFound()}</h3>
			<p class="none">{m.nothingMatched()}</p>
		</aside>
	{:else if reading}
		<aside class="groups" aria-hidden="true">
			<h3>{m.valuesFound()}</h3>
			<Skeleton label={m.reading()} lines={7} />
		</aside>
	{/if}

	<section class="center">
		<div class="head">
			<div class="title">
				<!-- tabindex so the page can move focus here on a step change: an SPA
				     has no page load, and without it a step change is silent. -->
				<h2 bind:this={heading} tabindex="-1">
					{wizard.mode === 'text'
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
						{#if options.reviewModel}
							<Badge tone="accent">{m.reviewBadge({ model: options.reviewModel })}</Badge>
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
			<div class="chiprow"><TypeFilters {inspection} kind="chips" /></div>
		{/if}

		<div class="scroller">
			{#if !path}
				<EmptyState icon="file-text" title={m.stepReviewLocked()} level={3} />
			{:else if reading}
				<ReadingSheet stage={wizard.stage} format={/\.([a-z0-9]{1,5})$/i.exec(path)?.[1] ?? null} />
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

	{#if reading}
		<aside class="detail placeholder" aria-hidden="true">
			<Skeleton label={m.reading()} lines={4} />
			<Skeleton label={m.reading()} lines={3} />
		</aside>
	{/if}
	{#if path && inspection}
		<aside class="detail">
			<div class="close">
				<Button variant="ghost" size="sm" icon="x" label={m.closeDetail()} onclick={closeDetail} />
			</div>

			<FindingDetail {path} {inspection} />

			<AddValues bind:this={addValues} {path} {inspection} />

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
	.none {
		margin: 0 var(--space-2);
		font-size: var(--text-sm);
		color: var(--text-3);
	}
	.groups h3 {
		margin: 0 var(--space-2) var(--space-2);
		font-size: var(--text-sm);
		font-weight: var(--weight-semibold);
		color: var(--text-2);
	}

	.chiprow {
		display: none;
		padding: 0 var(--space-5) var(--space-2);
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
	.placeholder {
		gap: var(--space-6);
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

</style>
