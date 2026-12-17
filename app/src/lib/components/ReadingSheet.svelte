<script lang="ts">
	import type { Stage } from '$lib/engine';
	import { i18n } from '$lib/i18n/index.svelte';
	import { duration } from '$lib/motion';

	interface Props {
		/** Where the engine is inside this file, or null before it has said. */
		stage: Stage | null;
		/** The file's extension, shown on the page once a reader is chosen. */
		format?: string | null;
	}

	let { stage, format = null }: Props = $props();
	const m = $derived(i18n.m);

	/*
		The engine names one stage at a time and publishes no list of them (a list
		would be wrong for an inspection, a scrub and a scrub with a reviewer
		alike), so the names of the steps already passed are the ones it has said.
		A step not reached yet is drawn without a name rather than guessed.
	*/
	let seen = $state<string[]>([]);
	$effect(() => {
		if (!stage) return;
		const at = stage.index - 1;
		if (seen[at] !== stage.stage) {
			const next = [...seen];
			next[at] = stage.stage;
			seen = next;
		}
	});

	const steps = $derived(
		stage
			? Array.from({ length: stage.count }, (_, at) => ({
					name: seen[at] ? (m.stage[seen[at]]?.() ?? seen[at]) : null,
					state: at + 1 < stage.index ? 'done' : at + 1 === stage.index ? 'now' : 'next'
				}))
			: []
	);

	/*
		One gesture per stage, keyed by the stage's name, which is a closed
		vocabulary the engine pins: the page's edge is drawn while a reader is
		chosen, its lines are written while it is read, and marks appear while
		values are looked for. The marks are illustration, not findings — nothing
		of the document is on this page until the engine answers.
	*/
	const gesture = $derived(
		!stage || stage.stage === 'router'
			? 'frame'
			: stage.stage === 'extract'
				? 'read'
				: 'find'
	);

	/* Pages, where the stage has them: one sheet per page, turned as each is done. */
	const paged = $derived(stage?.done !== undefined && stage?.of !== undefined);
	const page = $derived(stage?.done ?? 0);

	/*
		A page's layout: word widths per line, 0 for a paragraph break. Fixed, so
		every sheet reads like the same document rather than noise.
	*/
	const LINES = [
		[34],
		[],
		[12, 9, 15, 7, 11, 13, 10],
		[14, 8, 12, 10, 9, 15],
		[11, 13, 8, 14, 10, 12],
		[9, 12, 10, 7],
		[],
		[13, 10, 12, 9, 14, 11],
		[10, 14, 9, 12, 13],
		[12, 8, 15, 10, 11, 9],
		[14, 11, 9],
		[],
		[11, 9, 13, 10, 12, 14],
		[10, 13, 12, 8, 11],
		[13, 9, 14, 10]
	];
	const KINDS = ['person', 'org', 'place', 'financial', 'contact'];
	const MARKED = new Map([
		['2-3', 0],
		['3-1', 1],
		['4-4', 2],
		['7-2', 3],
		['8-0', 4],
		['9-3', 0],
		['10-1', 1],
		['12-1', 2],
		['13-4', 3]
	]);
	const rows = LINES.map((words, row) =>
		words.map((width, column) => {
			const kind = MARKED.get(`${row}-${column}`);
			return { width: row === 0 ? width : width * 1.02, kind: kind === undefined ? null : KINDS[kind] };
		})
	);
	let order = 0;
	const markOrder = new Map<string, number>();
	for (const [key] of MARKED) markOrder.set(key, order++);

	/* The finished page leaves up and to the left, over the one beneath it. */
	function turn(_node: Element) {
		return {
			duration: duration(700),
			css: (t: number) => {
				const u = 1 - t;
				return `z-index: 4; opacity: ${t}; transform: translate(${-48 * u}px, ${-28 * u}px) rotate(${-5 * u}deg);`;
			}
		};
	}
</script>

<!--
	The page the document will be shown on, before it is: full size and in its
	place, so nothing moves when the text arrives. Each stage the engine reports
	has its own gesture on the page, so what moves is what is happening — and
	no position anywhere stands for a share of the work, because the engine has
	no such number.
-->
<div class="reading">
	<p class="sr-only" role="status">
		{stage
			? m.stageOf({
					name: m.stage[stage.stage]?.() ?? stage.stage,
					index: stage.index,
					count: stage.count
				})
			: m.reading()}
	</p>

	{#if steps.length}
		<ol class="rail" aria-hidden="true">
			{#each steps as step, index (index)}
				{#if index > 0}<li class="sep" class:filled={step.state !== 'next'}></li>{/if}
				<li class="step {step.state}">
					<span class="dot">
						<svg viewBox="0 0 12 12" width="10" height="10"
							><path
								d="M2.5 6.2 5 8.6l4.5-5"
								fill="none"
								stroke="currentColor"
								stroke-width="1.8"
								stroke-linecap="round"
								stroke-linejoin="round"
							/></svg
						>
					</span>
					<span class="name">{step.name ?? '…'}</span>
				</li>
			{/each}
		</ol>
	{/if}

	<div class="stack {gesture}" class:paged aria-hidden="true">
		{#if paged}
			<div class="sheet on-page behind second"></div>
			<div class="sheet on-page behind first"></div>
		{/if}
		{#key paged ? page : 0}
			<div class="sheet on-page front" out:turn>
				<svg class="edge" viewBox="0 0 100 100" preserveAspectRatio="none">
					<rect
						x="0.5"
						y="0.5"
						width="99"
						height="99"
						pathLength="100"
						vector-effect="non-scaling-stroke"
					/>
				</svg>
				{#if format && gesture !== 'frame'}
					<span class="format">{format}</span>
				{/if}
				<div class="lines">
					{#each rows as words, row (row)}
						<div class="line" class:heading={row === 0} class:gap={!words.length}>
							{#each words as word, column (column)}
								<span
									class="word"
									class:mark={word.kind}
									style:width={`${word.width}%`}
									style:--ink-delay={`${row * 70 + column * 12}ms`}
									style:--mark-line={word.kind ? `var(--e-${word.kind}-line)` : null}
									style:--mark-delay={`${(markOrder.get(`${row}-${column}`) ?? 0) * 220 + 200}ms`}
								></span>
							{/each}
						</div>
					{/each}
				</div>
			</div>
		{/key}
	</div>

	{#if paged && stage?.done !== undefined && stage?.of !== undefined}
		<p class="count" aria-hidden="true">
			{m.stagePages({ done: stage.done, of: stage.of })}
		</p>
	{/if}
</div>

<style>
	.reading {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-4);
		--out-expo: cubic-bezier(0.16, 1, 0.3, 1);
	}

	/* ---- the stages, above the page ------------------------------------- */
	.rail {
		list-style: none;
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		justify-content: center;
		row-gap: var(--space-2);
		font-size: var(--text-sm);
		color: var(--text-3);
	}
	.step {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		white-space: nowrap;
	}
	.dot {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 1.125rem;
		height: 1.125rem;
		border-radius: var(--radius-full);
		border: 1.5px solid var(--border-strong);
		transition:
			background var(--dur-3) var(--out-expo),
			border-color var(--dur-3) var(--out-expo),
			box-shadow var(--dur-3) var(--out-expo);
	}
	.dot svg {
		opacity: 0;
		transform: scale(0.4);
		transition:
			opacity var(--dur-3) var(--out-expo),
			transform var(--dur-3) var(--out-expo);
	}
	.done {
		color: var(--text-2);
	}
	.done .dot {
		border-color: var(--accent);
		background: var(--accent);
		color: var(--on-accent);
	}
	.done .dot svg {
		opacity: 1;
		transform: none;
	}
	.now {
		color: var(--text);
		font-weight: var(--weight-semibold);
	}
	.now .dot {
		border-color: var(--accent);
		box-shadow: 0 0 0 4px var(--accent-soft);
	}
	.sep {
		position: relative;
		width: 2.5rem;
		height: 1.5px;
		margin: 0 var(--space-3);
		background: var(--border);
		overflow: hidden;
	}
	.sep::after {
		content: '';
		position: absolute;
		inset: 0;
		background: var(--accent);
		transform: scaleX(0);
		transform-origin: left;
		transition: transform 600ms var(--out-expo);
	}
	.sep.filled::after {
		transform: none;
	}

	/* ---- the page ------------------------------------------------------- */
	.stack {
		display: grid;
		width: 100%;
		max-width: 46rem;
	}
	.sheet {
		grid-area: 1 / 1;
		position: relative;
		min-height: 34rem;
		padding: 3.25rem 4rem;
		border-radius: 2px;
		box-shadow: var(--page-shadow);
		overflow: hidden;
	}
	.behind {
		opacity: 0.55;
	}
	.behind.first {
		transform: translate(9px, 7px) rotate(0.8deg);
		opacity: 0.8;
	}
	.behind.second {
		transform: translate(18px, 14px) rotate(1.6deg);
	}
	.front {
		z-index: 3;
	}

	/* The page's edge, drawn while a reader is chosen and gone once it reads. */
	.edge {
		position: absolute;
		inset: 0.875rem;
		width: calc(100% - 1.75rem);
		height: calc(100% - 1.75rem);
		pointer-events: none;
		opacity: 0;
		transition: opacity 800ms var(--out-expo);
	}
	.edge rect {
		fill: none;
		stroke: var(--accent);
		stroke-width: 2;
		stroke-dasharray: 100;
		stroke-dashoffset: 100;
	}
	.frame .edge {
		opacity: 1;
	}
	.frame .edge rect {
		animation: draw 1.8s var(--out-expo) forwards;
	}
	@keyframes draw {
		to {
			stroke-dashoffset: 0;
		}
	}

	.format {
		position: absolute;
		top: 1.125rem;
		right: 1.25rem;
		padding: 0.25rem 0.5rem;
		border-radius: var(--radius-1);
		background: var(--accent-soft);
		color: var(--accent-text);
		font-size: var(--text-xs);
		font-weight: var(--weight-semibold);
		letter-spacing: var(--tracking-caps);
		text-transform: uppercase;
		animation: arrive 500ms var(--out-expo);
	}
	@keyframes arrive {
		from {
			opacity: 0;
			transform: translateY(-6px);
		}
	}

	.lines {
		display: flex;
		flex-direction: column;
		gap: 0.8rem;
	}
	.line {
		display: flex;
		gap: 0.375rem;
		height: 0.625rem;
	}
	.line.heading {
		height: 0.95rem;
		margin-bottom: 0.6rem;
	}
	.line.gap {
		height: 0.25rem;
	}
	.word {
		display: block;
		flex: none;
		height: 100%;
		border-radius: 3px;
		background: var(--bg-subtle);
		transform-origin: left;
		transition: background 400ms var(--out-expo);
	}

	/* Read: the lines are written, one after the other, on every page. */
	.frame .word {
		transform: scaleX(0);
	}
	.read .word {
		background: var(--border);
		animation: ink 500ms var(--out-expo) both;
		animation-delay: var(--ink-delay);
	}
	@keyframes ink {
		from {
			transform: scaleX(0);
		}
	}

	/* Find: values take their type's colour, one after another. */
	.find .word {
		background: var(--border);
	}
	.find .mark {
		animation: mark 450ms var(--out-expo) both;
		animation-delay: var(--mark-delay);
	}
	@keyframes mark {
		from {
			background: var(--border);
		}
		to {
			background: var(--mark-line);
		}
	}

	.count {
		font-size: var(--text-lg);
		font-weight: var(--weight-semibold);
		letter-spacing: var(--tracking-tight);
		font-variant-numeric: tabular-nums;
		color: var(--text);
	}

	@media (prefers-reduced-motion: reduce) {
		.frame .edge rect {
			animation: none;
			stroke-dashoffset: 0;
		}
		.frame .word {
			transform: none;
		}
		.read .word,
		.find .mark,
		.format {
			animation: none;
		}
		.find .mark {
			background: var(--mark-line);
		}
		.dot,
		.dot svg,
		.sep::after {
			transition: none;
		}
	}

	@media (max-width: 56.25rem) {
		.sheet {
			padding: 2rem 1.75rem;
		}
	}
</style>
