<script lang="ts">
	import SelectionMenu from '$lib/components/SelectionMenu.svelte';
	/**
	 * A PDF shown as its pages, each finding outlined where it sits.
	 *
	 * The window draws nothing it worked out itself: the engine sends each page
	 * as a picture and, for the findings' own engine offsets, the rectangles the
	 * scrub will redact (`render_page`). So an outline is where the value will
	 * be blanked, not where a second geometry guessed it is.
	 *
	 * Pages are drawn as they come into view. A page's picture is the
	 * unredacted page, so it lives in memory as a blob URL, is revoked when this
	 * pane goes away, and is never written anywhere.
	 */
	import { onDestroy } from 'svelte';
	import type { Inspection } from '$lib/engine';
	import { stepWithin } from '$lib/highlight';
	import { reviewKey } from '$lib/keys';
	import { documents } from '$lib/vm/documents.svelte';
	import { decisions } from '$lib/vm/decisions.svelte';
	import { isMine } from '$lib/findings';
	import { review, visibleFindings } from '$lib/vm/review.svelte';
	import { i18n } from '$lib/i18n/index.svelte';
	import { basename } from '$lib/format';
	import { categoryOf } from '$lib/entities';
	import Skeleton from '$lib/components/Skeleton.svelte';

	interface Props {
		path: string;
		inspection: Inspection;
		pages: number;
		focusAddValue: () => void;
		placeholders?: (string | null)[] | null;
		/** No page could be drawn: the parent shows the extracted text instead. */
		onfail: () => void;
	}

	let { path, inspection, pages, focusAddValue, placeholders = null, onfail }: Props = $props();

	const m = $derived(i18n.m);

	type Rect = [number, number, number, number];
	interface Drawn {
		url: string;
		width: number;
		height: number;
		/** Finding index -> its rectangles on this page. */
		rects: Map<number, Rect[]>;
		/** The page's text runs, for the selectable layer over the picture. */
		text: [number, number, number, number, string][];
		/** The inspection the rectangles were asked for. */
		for: Inspection;
	}

	let drawn = $state<Record<number, Drawn>>({});
	let loading = new Set<number>();
	let visible = $state<Set<number>>(new Set());
	/** The page size before any page is drawn: A4, the commonest guess. */
	let ratio = $state(842 / 595);
	let container: HTMLElement | undefined = $state();

	/** Findings by the page the engine says they are on (`page:N`). */
	const byPage = $derived.by(() => {
		const out = new Map<number, number[]>();
		inspection.findings.forEach((finding, index) => {
			const match = /^page:(\d+)$/.exec(finding.part);
			if (!match) return;
			const page = Number(match[1]);
			out.set(page, [...(out.get(page) ?? []), index]);
		});
		return out;
	});

	/** Found outside any page (document properties, an attachment): not drawable. */
	const offPage = $derived(
		inspection.findings.filter((finding) => !/^page:\d+$/.test(finding.part)).length
	);

	function scale(): number {
		const width = container?.clientWidth || 800;
		return Math.min(3, Math.max(1, ((window.devicePixelRatio || 1) * width) / 595));
	}

	function decode(png: string): string {
		const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
		return URL.createObjectURL(new Blob([bytes], { type: 'image/png' }));
	}

	async function draw(page: number) {
		const current = inspection;
		const have = drawn[page];
		if (loading.has(page) || (have && have.for === current)) return;
		loading.add(page);
		const ids = byPage.get(page) ?? [];
		try {
			const answer = await documents.loadPage(
				path,
				page,
				ids.map((index) => [current.findings[index].start, current.findings[index].end]),
				scale()
			);
			const rects = new Map<number, Rect[]>();
			ids.forEach((index, at) => rects.set(index, answer.rects[at] ?? []));
			if (have) URL.revokeObjectURL(have.url);
			drawn[page] = {
				url: decode(answer.png),
				width: answer.width,
				height: answer.height,
				rects,
				text: answer.text ?? [],
				for: current
			};
			if (page === 1) ratio = answer.height / answer.width;
		} catch {
			if (page === 1 && !have) onfail();
		} finally {
			loading.delete(page);
		}
	}

	// A re-inspection moves findings, so every page on screen is asked again.
	// Pages off screen are redrawn when they come back into view.
	$effect(() => {
		void inspection;
		for (const page of visible) void draw(page);
	});

	function watch(node: HTMLElement, page: number) {
		const observer = new IntersectionObserver(
			(entries) => {
				const next = new Set(reviewable);
				for (const entry of entries) {
					if (entry.isIntersecting) next.add(page);
					else next.delete(page);
				}
				visible = next;
			},
			{ rootMargin: '800px 0px' }
		);
		observer.observe(node);
		return { destroy: () => observer.disconnect() };
	}

	onDestroy(() => {
		for (const page of Object.values(drawn)) URL.revokeObjectURL(page.url);
	});

	/** The sidebar's type filter, as in DocumentText: others dimmed, arrows skip them. */
	const reviewable = $derived(visibleFindings(inspection));
	const filtering = $derived(reviewable.length !== inspection.findings.length);
	const shown = $derived(new Set(reviewable));

	const tabbable = $derived(review.selected ?? reviewable[0] ?? null);

	function pageOf(index: number): number | null {
		const match = /^page:(\d+)$/.exec(inspection.findings[index]?.part ?? '');
		return match ? Number(match[1]) : null;
	}

	function choose(index: number | null, scroll = true) {
		review.selected = index;
		if (index === null || !scroll) return;
		const page = pageOf(index);
		if (page === null) return;
		const focus = () => {
			const box = container?.querySelector<HTMLElement>(`[data-f="${index}"]`);
			if (box) {
				box.scrollIntoView({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' });
				box.focus({ preventScroll: true });
				return true;
			}
			return false;
		};
		if (!focus()) {
			container
				?.querySelector<HTMLElement>(`[data-page="${page}"]`)
				?.scrollIntoView({ block: 'start' });
			void draw(page).then(() => requestAnimationFrame(focus));
		}
	}

	function reduced(): boolean {
		return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	}

	function keptSpan(index: number): boolean {
		const finding = inspection.findings[index];
		return (decisions.keptSpans[path] ?? []).some(
			(span) => span.start === finding.start && span.end === finding.end
		);
	}

	function onKeydown(event: KeyboardEvent) {
		const action = reviewKey(event);
		if (action === null || action === 'fold') return;
		if (action !== 'clear') event.preventDefault();
		switch (action) {
			case 'next':
				choose(stepWithin(review.selected, reviewable, 1));
				break;
			case 'previous':
				choose(stepWithin(review.selected, reviewable, -1));
				break;
			case 'first':
				choose(reviewable[0] ?? null);
				break;
			case 'last':
				choose(reviewable[reviewable.length - 1] ?? null);
				break;
			case 'toggle':
				// Built from `inspection.findings`: the engine's offsets.
				if (review.selected !== null) decisions.toggleDecision(path, inspection.findings[review.selected]);
				break;
			case 'add':
				focusAddValue();
				break;
			case 'clear':
				choose(null, false);
				break;
		}
	}

	const pct = (value: number) => `${(value * 100).toFixed(3)}%`;
	// "Show me" from the list of typed values, or anywhere outside this pane.
	$effect(() => {
		const target = review.jump;
		if (target === null) return;
		review.jump = null;
		choose(target);
	});

	const keysId = $props.id();

	/**
	 * Size each run of the text layer to the characters under it: the font from
	 * the run's height, then stretched to its width, so a selection covers what
	 * the picture shows. Measured against the page as drawn, and again when the
	 * page is resized; one observer per page, not one per run.
	 */
	function fitText(node: HTMLElement, _runs: unknown) {
		const fit = () => {
			const width = node.clientWidth;
			if (!width) return;
			for (const span of node.querySelectorAll<HTMLElement>('span')) {
				const height = Number(span.dataset.h) * width;
				span.style.fontSize = `${height * 0.9}px`;
				span.style.transform = '';
				const natural = span.offsetWidth;
				const target = Number(span.dataset.w) * width;
				if (natural > 0) span.style.transform = `scaleX(${target / natural})`;
			}
		};
		fit();
		const observer = new ResizeObserver(fit);
		observer.observe(node);
		// A redraw replaces the runs: fit again once they are in the page.
		return { update: () => requestAnimationFrame(fit), destroy: () => observer.disconnect() };
	}
</script>

{#if offPage}
	<p class="off">{m.offPage({ count: offPage })}</p>
{/if}

<!--
	svelte-ignore a11y_no_noninteractive_element_interactions
	A composite widget, as in DocumentText: the keys arrive by bubbling from
	whichever outline inside it has focus.
-->
<div
	class="pages"
	bind:this={container}
	role="group"
	aria-label={m.documentLabel({ file: basename(path) })}
	aria-describedby={keysId}
	onkeydown={onKeydown}
>
	{#each { length: pages } as _, at (at)}
		{@const page = at + 1}
		{@const sheet = drawn[page]}
		<figure
			class="page on-page"
			data-page={page}
			style:aspect-ratio={sheet ? `${sheet.width} / ${sheet.height}` : `1 / ${ratio}`}
			use:watch={page}
		>
			{#if sheet}
				<img src={sheet.url} alt={m.pageImage({ page, pages })} draggable="false" />
				<!-- The page's text, invisible over the picture where each run is
				     drawn, so a value no layer found can be selected where it is
				     seen. Hidden from assistive technology: the extracted text view
				     is the readable form, and this would read every page twice. -->
				<div class="textlayer" aria-hidden="true" use:fitText={sheet.text}>
					{#each sheet.text as run, r (r)}<span
							style:left={pct(run[0] / sheet.width)}
							style:top={pct(run[1] / sheet.height)}
							data-w={(run[2] - run[0]) / sheet.width}
							data-h={(run[3] - run[1]) / sheet.width}>{run[4]}</span
						>{' '}{/each}
				</div>
				{#each byPage.get(page) ?? [] as index (index)}
					{@const finding = inspection.findings[index]}
					{@const kept = keptSpan(index)}
					{#each sheet.rects.get(index) ?? [] as rect, k (k)}
						<button
							type="button"
							class="box"
							data-f={k === 0 ? index : undefined}
							data-action={finding.action}
							data-kept={kept ? 'true' : undefined}
							data-mine={isMine(finding) ? 'true' : undefined}
							data-ph={placeholders?.[index] ? 'true' : undefined}
							data-dim={filtering && !shown.has(index) ? 'true' : undefined}
							style:left={pct(rect[0] / sheet.width)}
							style:top={pct(rect[1] / sheet.height)}
							style:width={pct((rect[2] - rect[0]) / sheet.width)}
							style:height={pct((rect[3] - rect[1]) / sheet.height)}
							style:--e-line={`var(--e-${categoryOf(finding.entity)}-line)`}
							style:--e-tint={`var(--e-${categoryOf(finding.entity)}-tint)`}
							tabindex={k === 0 && index === tabbable ? 0 : -1}
							aria-current={index === review.selected ? 'true' : undefined}
							aria-hidden={k > 0 ? 'true' : undefined}
							onclick={() => choose(index, false)}
						>
							{#if k === 0}
								<span class="sr-only">
									{m.markName({
										entity: m.entity[finding.entity]?.() ?? finding.entity,
										action: m.action[finding.action]?.() ?? finding.action,
										kept
									})} — {placeholders?.[index] ?? finding.text}
								</span>
							{/if}
							{#if placeholders?.[index] && k === 0}
								<!-- Sized from the outline's own height, in container
								     width units the webview has: the page scales, the
								     label scales with it. -->
								<span class="ph" aria-hidden="true">{placeholders[index]}</span>
							{/if}
						</button>
					{/each}
				{/each}
			{:else}
				<div class="loading"><Skeleton label={m.reading()} lines={6} /></div>
			{/if}
			<figcaption class="number">{m.pageOf({ page, pages })}</figcaption>
		</figure>
	{/each}
</div>

<p class="sr-only" id={keysId}>{m.keyboardHelp()}</p>

<SelectionMenu within={container} {path} {inspection} enabled={!placeholders} />

<style>
	.off {
		margin: 0 auto var(--space-3);
		max-width: 52rem;
		font-size: var(--text-sm);
		color: var(--text-2);
	}
	.pages {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-5);
	}
	.page {
		position: relative;
		width: 100%;
		max-width: 52rem;
		margin: 0;
		background: var(--page);
		box-shadow: var(--page-shadow);
	}
	img {
		display: block;
		width: 100%;
		height: 100%;
		user-select: none;
	}
	.textlayer {
		position: absolute;
		inset: 0;
		overflow: hidden;
		line-height: 1;
		color: transparent;
		font-family: sans-serif;
	}
	.textlayer span {
		position: absolute;
		white-space: pre;
		transform-origin: 0 0;
		cursor: text;
	}
	.textlayer ::selection {
		/* The page is white in both themes, so --accent here is the petrol. */
		background: color-mix(in srgb, var(--accent) 35%, transparent);
		color: transparent;
	}
	.loading {
		padding: var(--space-6);
	}
	.number {
		position: absolute;
		right: 0;
		bottom: calc(-1 * var(--space-5));
		font-size: var(--text-xs);
		color: var(--text-2);
	}

	.box {
		position: absolute;
		padding: 0;
		border: 0;
		border-radius: 2px;
		background: var(--e-tint);
		box-shadow: inset 0 -2px 0 var(--e-line);
		mix-blend-mode: multiply;
		cursor: pointer;
	}
	.box:hover {
		box-shadow:
			inset 0 -2px 0 var(--e-line),
			0 0 0 1px var(--e-line);
	}
	.box[data-action='report'] {
		background: none;
		box-shadow: inset 0 -1px 0 var(--e-line);
		border-bottom: 1px dotted var(--e-line);
	}
	.box[data-kept] {
		background: none;
		box-shadow: none;
		outline: 1px dashed var(--page-ink-2);
	}
	.box[data-mine] {
		box-shadow: inset 0 -2px 0 var(--accent);
	}
	/* Another type than the one chosen: see DocumentText. */
	.box[data-dim] {
		background: none;
		box-shadow: inset 0 -1px 0 var(--border-strong);
	}
	.box[aria-current='true'] {
		mix-blend-mode: normal;
		background: transparent;
		outline: 2px solid var(--accent);
		outline-offset: 1px;
	}
	.box:focus-visible {
		outline: 2px solid var(--ring-color);
		outline-offset: 2px;
	}

	/* As the model will read it: the value covered by its placeholder, in the
	   page's ink, the way the scrub will write it in place. */
	.box[data-ph] {
		mix-blend-mode: normal;
		background: var(--page);
		box-shadow: none;
		overflow: hidden;
	}
	.ph {
		display: flex;
		align-items: center;
		height: 100%;
		padding: 0 2px;
		background: var(--page-ink);
		color: #ffffff;
		font-family: var(--font-mono);
		font-size: 0.7rem;
		line-height: 1;
		white-space: nowrap;
	}
</style>
