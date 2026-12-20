<script lang="ts">
	import type { Inspection } from '$lib/engine';
	import type { Block } from '$lib/highlight';
	import { stepWithin, tidy } from '$lib/highlight';
	import { reviewKey } from '$lib/keys';
	import { decisions } from '$lib/vm/decisions.svelte';
	import { isMine } from '$lib/findings';
	import SelectionMenu from '$lib/components/SelectionMenu.svelte';
	import { folding, review, segmentsOf, viewFor, visibleFindings } from '$lib/vm/review.svelte';
	import { i18n } from '$lib/i18n/index.svelte';
	import { basename } from '$lib/format';
	import { categoryOf } from '$lib/entities';
	import { regionLabel } from '$lib/readable';
	import EmptyState from '$lib/components/EmptyState.svelte';

	interface Props {
		path: string;
		inspection: Inspection;
		/** Focus the "also remove" field. Owned by the parent, which renders it. */
		focusAddValue: () => void;
		/**
		 * The engine's planned placeholder per finding, by index, for the "as the
		 * model will read it" view; null shows the values themselves. A finding
		 * with no placeholder (kept, excused) is shown as it stands either way.
		 */
		placeholders?: (string | null)[] | null;
	}

	let { path, inspection, focusAddValue, placeholders = null }: Props = $props();

	const m = $derived(i18n.m);
	const view = $derived(viewFor(path, inspection));
	/** Each part's name in the reader's words; an older engine sends none. */
	const regions = $derived(new Map((inspection.parts ?? []).map((part) => [part.part, part.region])));

	/**
	 * The rows to render: a block, or a run of blocks with nothing in them.
	 *
	 * Folding the empty runs bounds the DOM by the number of findings rather than
	 * by the size of the document, and it matches the task — the person is
	 * reviewing decisions, not proofreading. The runs stay reachable, because a
	 * preview that silently hides text is not a preview.
	 */
	type Row =
		| { kind: 'block'; block: Block; heading: string | null }
		| { kind: 'gap'; key: number; blocks: Block[] };

	const rows = $derived.by<Row[]>(() => {
		const out: Row[] = [];
		let gap: Block[] = [];
		// The part heading is decided while the rows are built, not while they are
		// rendered: a heading is "the part changed since the previous row", which is
		// a fact about the list and not about any one row.
		let previous = '';
		const fold = folding(view);

		const emit = (block: Block) => {
			const heading = block.part && block.part !== previous ? block.part : null;
			if (block.part) previous = block.part;
			out.push({ kind: 'block', block, heading });
		};
		const flush = () => {
			if (!gap.length) return;
			if (gap.length === 1 || review.expanded.has(gap[0].index)) gap.forEach(emit);
			else out.push({ kind: 'gap', key: gap[0].index, blocks: gap });
			gap = [];
		};

		for (const block of view.blocks) {
			if (!fold || block.findings.length) {
				flush();
				emit(block);
			} else {
				gap.push(block);
			}
		}
		flush();
		return out;
	});

	/**
	 * What the sidebar's type filter (and the list's search) leave in view.
	 *
	 * Every mark is still drawn, because the text around a value is how a person
	 * judges it; the others are dimmed rather than hidden, and the arrows, Home
	 * and End move among these only.
	 */
	const reviewable = $derived(visibleFindings(inspection));
	const filtering = $derived(reviewable.length !== inspection.findings.length);
	const shown = $derived(new Set(reviewable));

	/**
	 * The one mark that is in the tab order.
	 *
	 * Roving tabindex: hundreds of buttons in the tab order makes Tab useless, so
	 * the group is one stop and the arrows move inside it. When nothing is
	 * selected that stop has to be the first mark — otherwise every mark is
	 * `tabindex="-1"` and the document cannot be entered from the keyboard at all,
	 * which is what the first version of this did.
	 */
	const tabbable = $derived(review.selected ?? reviewable[0] ?? null);

	/** Which blocks must be laid out for real, so scrolling lands where it aimed. */
	let pinned = $state<Set<number>>(new Set());

	let container: HTMLElement | undefined = $state();

	function blockOf(index: number): Block | undefined {
		return view.blocks.find((block) => block.findings.includes(index));
	}

	/**
	 * Select a finding, and bring it into view.
	 *
	 * `content-visibility: auto` reserves an *estimated* box for a block that has
	 * never been laid out, so scrolling straight to a distant one lands in the
	 * wrong place once the real box arrives. Pinning the target and its
	 * neighbours forces them to be laid out first, and the scroll happens a frame
	 * later.
	 */
	function choose(index: number | null, scroll = true) {
		review.selected = index;
		if (index === null || !scroll) return;
		const block = blockOf(index);
		if (!block) return;
		pinned = new Set([block.index - 1, block.index, block.index + 1]);
		requestAnimationFrame(() => {
			const mark = container?.querySelector<HTMLElement>(`[data-f="${index}"]`);
			mark?.scrollIntoView({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' });
			mark?.focus();
		});
	}

	function reduced(): boolean {
		return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	}

	function move(delta: number) {
		choose(stepWithin(review.selected, reviewable, delta));
	}

	function keptSpan(index: number): boolean {
		const finding = inspection.findings[index];
		return (decisions.keptSpans[path] ?? []).some(
			(span) => span.start === finding.start && span.end === finding.end
		);
	}

	/**
	 * Toggle the selected occurrence.
	 *
	 * The span is built from `inspection.findings`, never from `view.marks`: the
	 * marks carry UTF-16 offsets so this string can be sliced, and the engine
	 * counts code points. Sending a rendering offset back is the one mistake in
	 * this screen that would look like nothing at all.
	 */
	function toggleSelected() {
		if (review.selected === null) return;
		decisions.toggleDecision(path, inspection.findings[review.selected]);
	}

	function onKeydown(event: KeyboardEvent) {
		const action = reviewKey(event);
		if (action === null) return;
		if (action !== 'clear') event.preventDefault();
		switch (action) {
			case 'next':
				move(1);
				break;
			case 'previous':
				move(-1);
				break;
			case 'first':
				choose(reviewable[0] ?? null);
				break;
			case 'last':
				choose(reviewable[reviewable.length - 1] ?? null);
				break;
			case 'toggle':
				toggleSelected();
				break;
			case 'add':
				focusAddValue();
				break;
			case 'fold':
				review.onlyFindings = !folding(view);
				break;
			case 'clear':
				choose(null, false);
				break;
		}
	}

	// "Show me" from the list of typed values, or anywhere outside this pane.
	$effect(() => {
		const target = review.jump;
		if (target === null) return;
		review.jump = null;
		choose(target);
	});

	const keysId = $props.id();

</script>

{#if !view.text}
	<EmptyState icon="file-text" title={m.noPreview()} />
{:else}
	{#if view.truncated}
		<p class="truncated">
			{m.previewTruncated({ shown: view.shown, total: inspection.characters })}
		</p>
	{/if}

	<!--
		One tab stop, not one per mark. A document with four hundred highlights in
		the tab order makes Tab useless; the group is entered once and the arrow
		keys move inside it. The key list is a real element the group points at, so
		the contract is discoverable instead of folklore.
	-->
	<!--
		svelte-ignore a11y_no_noninteractive_element_interactions
		The handler is on the group, not on a control, because this is a composite
		widget: the keys arrive by bubbling from whichever mark inside it has focus,
		and putting the same handler on every one of several hundred buttons would
		be several hundred copies of one behaviour.
	-->
	<div
		class="doc"
		bind:this={container}
		role="group"
		aria-label={m.documentLabel({ file: basename(path) })}
		aria-describedby={keysId}
		onkeydown={onKeydown}
	>
		{#each rows as row (row.kind === 'gap' ? `gap-${row.key}` : `block-${row.block.index}`)}
			{#if row.kind === 'gap'}
				<button
					type="button"
					class="gap"
					onclick={() => (review.expanded = new Set([...review.expanded, row.key]))}
				>
					{m.skippedParagraphs({ count: row.blocks.length })}
				</button>
			{:else}
				{@const block = row.block}
				{#if row.heading}
					<!-- The reader's name for the part, the engine's in a tooltip for
					     anyone who needs to find it in the package. -->
					<h3 class="part" title={row.heading}>
						{regions.get(row.heading) ? regionLabel(m, regions.get(row.heading)) : row.heading}
					</h3>
				{/if}
				<p
					class="block"
					class:role={!!block.role}
					data-pinned={pinned.has(block.index) ? 'true' : undefined}
					style:contain-intrinsic-size={`auto ${Math.max(
						26,
						Math.ceil((block.end - block.start) / 90) * 26
					)}px`}
				>
					{#if block.role}
						<!-- Said in words, because it reads as a line of the page otherwise:
						     a slide showed "Object 3" between its paragraphs, which was the
						     shape's name and nowhere on the slide. -->
						<span class="role-label">{m.role[block.role]?.() ?? block.role}</span>
					{/if}
					{#each segmentsOf(view, block) as piece}
						{#if piece.finding === -1}{block.role ? piece.text : tidy(piece.text)}{:else}
							{@const finding = inspection.findings[piece.finding]}
							{@const kept = keptSpan(piece.finding)}
							<button
								type="button"
								class="mark"
								data-f={piece.finding}
								data-action={finding.action}
								data-kept={kept ? 'true' : undefined}
								data-mine={isMine(finding) ? 'true' : undefined}
								data-ph={placeholders?.[piece.finding] ? 'true' : undefined}
								data-dim={filtering && !shown.has(piece.finding) ? 'true' : undefined}
								style:--e-line={`var(--e-${categoryOf(finding.entity)}-line)`}
								style:--e-tint={`var(--e-${categoryOf(finding.entity)}-tint)`}
								tabindex={piece.finding === tabbable ? 0 : -1}
								aria-current={piece.finding === review.selected ? 'true' : undefined}
								onclick={() => choose(piece.finding, false)}
							>
								<!--
									A hidden prefix rather than aria-label: a label on a button that
									contains text *replaces* that text, so the value itself would
									stop being announced. This adds the state and keeps the value.
								-->
								<span class="sr-only">
									{m.markName({
										entity: m.entity[finding.entity]?.() ?? finding.entity,
										action: m.action[finding.action]?.() ?? finding.action,
										kept
									})} —
								</span>{#if placeholders?.[piece.finding]}<mark class="ph"
										>{placeholders[piece.finding]}</mark
									>{:else}<mark>{piece.text}</mark>{/if}
							</button>
						{/if}
					{/each}
				</p>
			{/if}
		{/each}
	</div>

	<p class="sr-only" id={keysId}>{m.keyboardHelp()}</p>
{/if}

<SelectionMenu within={container} {path} {inspection} enabled={!placeholders} />

<style>
	.truncated {
		margin-bottom: var(--space-3);
		font-size: var(--text-sm);
		color: var(--warn-text);
	}

	.doc {
		/* The serif is the page's: it is what tells the document from the
		   controls around it. */
		font-family: var(--font-serif);
		font-size: var(--text-doc);
		line-height: var(--lh-doc);
		white-space: pre-wrap;
		overflow-wrap: break-word;
	}

	.part {
		margin: var(--space-4) 0 var(--space-1);
		font-size: var(--text-xs);
		color: var(--text-3);
		white-space: normal;
	}
	.part:first-child {
		margin-top: 0;
	}

	/* Not the page's words: set apart, quieter, labelled. */
	.block.role {
		margin: var(--space-1) 0;
		padding: 2px var(--space-2);
		border-left: 2px solid var(--border);
		color: var(--page-ink-2);
		font-family: var(--font-sans);
		font-size: var(--text-sm);
		white-space: normal;
	}
	.role-label {
		display: block;
		font-size: var(--text-xs);
		color: var(--page-ink-2);
		text-transform: none;
	}
	.block {
		/* Skips layout and paint for what is off screen. Ignored by an older
		   webview, which then renders correctly and more slowly — never wrongly. */
		content-visibility: auto;
	}
	.block[data-pinned] {
		content-visibility: visible;
	}

	.gap {
		display: block;
		width: 100%;
		margin: var(--space-2) 0;
		padding: var(--space-1) var(--space-3);
		border: 1px dashed var(--border-strong);
		border-radius: var(--radius-2);
		background: var(--bg-subtle);
		color: var(--text-3);
		font: inherit;
		font-size: var(--text-xs);
		text-align: left;
		cursor: pointer;
	}
	.gap:hover {
		color: var(--text);
		border-color: var(--accent-line);
	}

	/*
	 * Every state has a channel that is not colour. redact fills and underlines;
	 * report only underlines, dotted — flagged and not removed, which is the
	 * semantic difference; kept is struck through with a dashed outline; a value
	 * the user added is bracketed by thin spaces. The tint alone would be
	 * unreadable for anyone colour-blind, which was the previous window's defect.
	 */
	.mark {
		/* A button's text is not selectable in WebKit by default, and a
		   selection that skips the highlighted words cannot be removed whole. */
		-webkit-user-select: text;
		user-select: text;
		display: inline;
		padding: 0 1px;
		border: 0;
		border-radius: var(--radius-1);
		background: var(--e-tint);
		box-shadow: inset 0 -2px 0 var(--e-line);
		color: inherit;
		font: inherit;
		cursor: pointer;
		transition: background var(--dur-1) var(--ease-out);
	}
	.mark mark {
		background: none;
		color: inherit;
	}
	.mark:hover {
		background: var(--surface-active);
	}
	.mark[data-action='report'] {
		background: none;
		border-bottom: 1px dotted var(--e-line);
		box-shadow: none;
	}
	.mark[data-kept] {
		background: none;
		box-shadow: none;
		outline: 1px dashed var(--border-strong);
		text-decoration: line-through;
		text-decoration-color: var(--text-3);
	}
	/* The dashed outline that marks a kept value must not replace the focus ring:
	   it did, so a kept mark reached by the arrows showed no focus at all. */
	.mark[data-kept]:focus-visible {
		outline: 2px solid var(--ring-color);
		outline-offset: 2px;
	}
	.mark[data-mine] {
		box-shadow: inset 0 -2px 0 var(--accent);
	}
	.mark[data-mine] mark::before,
	.mark[data-mine] mark::after {
		content: '\2009';
	}
	/* Another type than the one chosen in the sidebar: still a value, still
	   clickable, but no longer competing with the ones being reviewed. A thin
	   neutral line rather than nothing, so it does not read as undetected. */
	.mark[data-dim] {
		background: none;
		box-shadow: inset 0 -1px 0 var(--border-strong);
	}
	.mark[aria-current='true'] {
		box-shadow:
			inset 0 -2px 0 var(--e-line),
			0 0 0 2px var(--accent);
	}

	/* A placeholder is drawn as what it is — a label standing where a value was —
	   in the page's ink with the entity's colour underneath, never as a black
	   censor bar (assets/brand/README.md says why). White on #14161a is 18:1. */
	/* The chip is the mark; the tint around it would draw it twice. An attribute
	   rather than :has(), which the oldest webview this app claims lacks. */
	.mark[data-ph] {
		padding: 0;
		background: none;
		box-shadow: none;
	}
	.mark[data-ph][aria-current='true'] {
		box-shadow: 0 0 0 2px var(--accent);
	}
	mark.ph {
		padding: 0 0.3em;
		border-radius: 3px;
		background: var(--page-ink);
		color: #ffffff;
		box-shadow: inset 0 -2px 0 var(--e-line);
		font-family: var(--font-mono);
		font-size: 0.82em;
	}
</style>
