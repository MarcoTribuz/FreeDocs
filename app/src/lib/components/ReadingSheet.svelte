<script lang="ts">
	import type { Stage } from '$lib/engine';
	import { i18n } from '$lib/i18n/index.svelte';

	interface Props {
		/** Where the engine is inside this file, or null before it has said. */
		stage: Stage | null;
	}

	let { stage }: Props = $props();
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

	/* Line widths that read like a page: a heading, paragraphs, a short last line. */
	const lines = [62, 0, 96, 91, 94, 58, 0, 93, 97, 89, 95, 71, 0, 90, 96, 44, 0, 94, 92, 97, 66];
</script>

<!--
	The page the document will be shown on, before it is. Full size and in its
	place, so nothing moves when the text arrives, and a band passing down it
	says the reading is under way, which eight grey bars on their own did not.

	The band is decoration and says nothing measured: no position on the page
	stands for a share of the work, because the engine has no such number.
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

	<div class="sheet on-page" aria-hidden="true">
		<div class="lines">
			{#each lines as width, index (index)}
				{#if width}
					<span class="line" class:heading={index === 0} style:width={`${width}%`}></span>
				{:else}
					<span class="gap"></span>
				{/if}
			{/each}
		</div>
		<div class="scan"></div>
	</div>

	{#if steps.length}
		<ol class="steps" aria-hidden="true">
			{#each steps as step, index (index)}
				<li class={step.state}>
					<span class="dot">
						{#if step.state === 'done'}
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
						{/if}
					</span>
					<span class="name">{step.name ?? '…'}</span>
					{#if step.state === 'now' && stage?.done !== undefined && stage?.of !== undefined}
						<span class="pages">{m.stagePages({ done: stage.done, of: stage.of })}</span>
					{/if}
				</li>
			{/each}
		</ol>
	{/if}
</div>

<style>
	.reading {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--space-4);
	}

	.sheet {
		position: relative;
		width: 100%;
		max-width: 46rem;
		min-height: 34rem;
		padding: 3.25rem 4rem;
		border-radius: 2px;
		box-shadow: var(--page-shadow);
		overflow: hidden;
	}

	.lines {
		display: flex;
		flex-direction: column;
		gap: 0.7rem;
	}
	.line {
		display: block;
		height: 0.7rem;
		border-radius: var(--radius-1);
		background: var(--bg-subtle);
		opacity: 0.75;
	}
	.line.heading {
		height: 1.1rem;
		margin-bottom: 0.5rem;
		opacity: 1;
	}
	.gap {
		height: 0.6rem;
	}

	/* A soft accent band, its leading edge a crisp line, travelling down the page. */
	.scan {
		position: absolute;
		left: 0;
		right: 0;
		top: 0;
		height: 7rem;
		background: linear-gradient(
			180deg,
			rgb(34 120 92 / 0) 0%,
			rgb(34 120 92 / 0.1) 85%,
			rgb(34 120 92 / 0.18) 100%
		);
		border-bottom: 2px solid var(--accent);
		animation: scan 2.6s var(--ease-in-out) infinite;
		pointer-events: none;
	}
	@keyframes scan {
		from {
			transform: translateY(-7rem);
		}
		to {
			transform: translateY(36rem);
		}
	}

	.steps {
		list-style: none;
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: var(--space-2) var(--space-5);
		font-size: var(--text-sm);
		color: var(--text-3);
	}
	.steps li {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	.dot {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 1.125rem;
		height: 1.125rem;
		border-radius: var(--radius-full);
		border: 1.5px solid var(--border-strong);
	}
	.done {
		color: var(--text-2);
	}
	.done .dot {
		border-color: var(--accent);
		background: var(--accent);
		color: var(--on-accent);
	}
	.now {
		color: var(--text);
		font-weight: var(--weight-semibold);
	}
	.now .dot {
		border-color: var(--accent);
		box-shadow: 0 0 0 3px var(--accent-soft);
		animation: pulse 1.4s var(--ease-in-out) infinite alternate;
	}
	@keyframes pulse {
		from {
			box-shadow: 0 0 0 1px var(--accent-soft);
		}
		to {
			box-shadow: 0 0 0 4px var(--accent-soft);
		}
	}
	.pages {
		font-weight: var(--weight-normal);
		color: var(--text-2);
		font-variant-numeric: tabular-nums;
	}

	@media (prefers-reduced-motion: reduce) {
		.scan {
			display: none;
		}
		.now .dot {
			animation: none;
		}
	}

	@media (max-width: 56.25rem) {
		.sheet {
			padding: 2rem 1.75rem;
		}
	}
</style>
