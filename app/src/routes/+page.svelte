<script lang="ts">
	import { machine } from '$lib/vm/machine.svelte';
	import { onDestroy, onMount } from 'svelte';
	import { fly } from 'svelte/transition';
	import { ORDER, runScrub, start, type Step, openFolder } from '$lib/app.svelte';
	import { documents } from '$lib/vm/documents.svelte';
	import { run } from '$lib/vm/run.svelte';
	import { wizard } from '$lib/vm/wizard.svelte';
	import { text } from '$lib/vm/text.svelte';
	import RunOptions from '$lib/screens/RunOptions.svelte';
	import { restore } from '$lib/vm/restore.svelte';
	import { reachable as reachableIn } from '$lib/steps';
	import { NEEDS_OCR } from '$lib/engine';
	import Button from '$lib/components/Button.svelte';
	import { announce } from '$lib/announce.svelte';
	import { i18n } from '$lib/i18n/index.svelte';
	import { basename } from '$lib/format';
	import { DUR, duration } from '$lib/motion';
	import Callout from '$lib/components/Callout.svelte';
	import ProgressBar from '$lib/components/Progress.svelte';
	import TopBar from '$lib/components/TopBar.svelte';
	import FileStep from '$lib/screens/FileStep.svelte';
	import ResultStep from '$lib/screens/ResultStep.svelte';
	import RestoreResult from '$lib/screens/RestoreResult.svelte';
	import RestoreStep from '$lib/screens/RestoreStep.svelte';
	import ReviewStep from '$lib/screens/ReviewStep.svelte';
	import TextResult from '$lib/screens/TextResult.svelte';
	import TextStep from '$lib/screens/TextStep.svelte';
	import FirstRun from '$lib/screens/FirstRun.svelte';
	import { model } from '$lib/model.svelte';

	/**
	 * The orchestrator: which step is showing, what may be reached, and the
	 * terminal failure. Everything else belongs to a screen or to the session.
	 *
	 * No route per step. The wizard state is not addressable — there is no
	 * document to deep-link to — and a route change would drop the in-memory
	 * Inspection, which cost a PDF extraction to obtain.
	 */

	const m = $derived(i18n.m);

	let teardown: (() => void) | null = null;
	let main: HTMLElement | undefined = $state();

	onMount(() => {
		void start().then((stop) => (teardown = stop));
	});

	onDestroy(() => {
		teardown?.();
		teardown = null;
	});

	/**
	 * Reachability is derived, never stored.
	 *
	 * A step the user cannot be on cannot be the current one, and two sources for
	 * that fact is a window showing the review screen with nothing to review.
	 */
	const reachable = $derived<Record<Step, boolean>>(
		// In `steps.ts`, pure, so the rule is tested rather than restated here.
		reachableIn(wizard.mode, {
			files: documents.files.length,
			results: run.results.length,
			restored: restore.result !== null,
			textScrubbed: text.result !== null
		})
	);

	const step = $derived<Step>(reachable[wizard.step] ? wizard.step : 'file');

	/* A file being read for the first time on the review step shows its stages
	   on the page it will appear on (ReadingSheet); a bar above it would say
	   the same thing twice. Every other run keeps the bar. */
	const firstRead = $derived.by(() => {
		const path = documents.activePath ?? documents.files[0];
		return (
			step === 'review' && !!path && wizard.busy === path && !documents.inspections[path]
		);
	});

	/** The first file the run wrote: revealing it opens the folder it is in. */
	const firstWritten = $derived(run.results.find((result) => result.ok)?.output ?? null);

	const labels = $derived<Record<Step, string>>({
		file:
			wizard.mode === 'restore'
				? m.stepRestoreFile()
				: wizard.mode === 'text'
					? m.stepText()
					: m.stepFile(),
		review: m.stepReview(),
		result: m.stepResult()
	});

	/**
	 * The steps of the mode showing. Per mode, so the position announced is the
	 * position in *this* task — "step 2 of 2" when restoring, not "2 of 3" with one
	 * step that does not exist.
	 */
	const order = $derived<Step[]>(ORDER[wizard.mode]);

	/*
	 * A step change is the SPA equivalent of a page load, and neither of the two
	 * things a page load does happens by itself: focus does not move, and nothing
	 * is announced. Both are done here, and the heading is found by query rather
	 * than by a ref threaded through three components — each screen owns its own
	 * <h2 tabindex="-1"> for exactly this.
	 */
	let announced: string | null = null;
	$effect(() => {
		// Keyed on the mode too: switching direction lands on `file` in both, so a
		// key of the step alone would announce nothing at the moment the whole task
		// changed.
		const now = `${wizard.mode}/${step}`;
		if (announced === now) return;
		announced = now;
		announce(
			m.stepAnnounce({
				position: order.indexOf(step) + 1,
				total: order.length,
				name: labels[step]
			})
		);
		requestAnimationFrame(() => main?.querySelector<HTMLElement>('h2[tabindex="-1"]')?.focus());
	});

	/** 1, 2, 3 jump between steps. Ignored inside a field, and with a modifier. */
	function onKeydown(event: KeyboardEvent) {
		if (event.metaKey || event.ctrlKey || event.altKey) return;
		const target = event.target as HTMLElement | null;
		if (
			target &&
			(target.tagName === 'INPUT' ||
				target.tagName === 'TEXTAREA' ||
				target.tagName === 'SELECT' ||
				target.isContentEditable)
		) {
			return;
		}
		const at = ['1', '2', '3'].indexOf(event.key);
		if (at === -1) return;
		const wanted = order[at];
		// `order` is shorter when restoring, so 3 addresses nothing there rather
		// than falling through to a step this mode does not have.
		if (!wanted || !reachable[wanted]) return;
		event.preventDefault();
		wizard.goTo(wanted);
	}
</script>

<svelte:window onkeydown={onKeydown} />

{#snippet runOptions()}<RunOptions />{/snippet}

{#if machine.problem}
	<!-- Terminal, and deliberately alone on the screen: every control below it
	     would be a control that cannot work. -->
	<div class="frame">
		<TopBar minimal />
		<div class="terminal">
			<Callout tone="danger" title={m.engineNotStarted()} live verbatim>
				<p>{machine.problem}</p>
			</Callout>
		</div>
	</div>
{:else if model.phase}
	<!-- Alone on the screen, like the terminal failure: until the user has
	     chosen, every step behind it would run without the layer that finds
	     names, or would start the download with nobody watching. -->
	<div class="frame">
		<TopBar minimal />
		<div class="scroll"><FirstRun /></div>
	</div>
{:else}
	<div class="frame">
		<TopBar
			{reachable}
			current={step}
			{order}
			{labels}
			options={wizard.mode !== 'restore' && step !== 'result' ? runOptions : undefined}
		>
			{#snippet action()}
				{#if step === 'result' && wizard.mode === 'scrub' && firstWritten}
					<!-- The result's one next step, on the bar where the scrub was. -->
					<Button
						variant="primary"
						icon="folder-open"
						onclick={() => openFolder(firstWritten)}
					>
						{m.openFolder()}
					</Button>
				{/if}
				{#if step === 'review'}
					<!--
						In the bar, so it is on screen at every scroll position and every
						window size: it used to sit at the top of the review and scroll
						away with it. Disabled with its reason as the button's title, since
						a greyed button that does not say why is a dead end.
					-->
					<Button
						variant="primary"
						onclick={runScrub}
						loading={wizard.busy === 'scrub'}
						disabled={wizard.busy !== null ||
							documents.total === 0 ||
							(wizard.mode === 'text' && text.keepBlocker !== null)}
						title={documents.total === 0 ? m.nothingMatched() : undefined}
					>
						{wizard.busy === 'scrub'
							? m.scrubbing()
							: wizard.mode === 'text'
								? m.textScrub()
								: m.scrub({ files: documents.files.length })}
					</Button>
				{/if}
			{/snippet}
		</TopBar>

		<main id="main" class="scroll" class:fill={step === 'review'} bind:this={main}>
			{#if wizard.problem}
				<Callout tone="danger" live verbatim>
					<p>{wizard.problem}</p>
					{#if wizard.problemCode === NEEDS_OCR}
						<!--
							The repair, offered where the failure happened. A refused scan is
							the moment the user cares about OCR, and until now this message
							was a dead end with the fix behind a disclosure on another
							screen.

							The code decides that the controls appear; it never touches what
							the message says. `describe()` still passes the engine's sentence
							through untouched, because that sentence already names the pages
							and what to install — a preamble in front of it would be the
							window competing with a complete answer.
						-->
						<div class="repair">
							<Button
								variant="secondary"
								size="sm"
								loading={machine.rechecking}
								onclick={() => machine.locateTesseract()}
							>
								{i18n.m.locateTesseract()}
							</Button>
						</div>
					{/if}
				</Callout>
			{/if}

			{#if (wizard.progress || wizard.stage) && !firstRead}
				<!--
					Two bars, because the engine counts two different things and
					conflating them would mean inventing a number. The outer one counts
					files, which is what `progress` reports. The inner one counts stages
					inside one file, or pages inside the stage that has them — and it is
					`indeterminate` where the stage has no unit, rather than showing a
					fraction nobody measured.

					With one file the outer bar would sit empty for the whole run (file 0
					of 1) next to a moving one, which reads as two things going on. So a
					single file gets its name, not a bar.

					No percentage in either: how long detection takes next to extraction
					on an unseen document is not a fact anyone here has.
				-->
				<div class="progress">
					{#if wizard.progress && wizard.progress.total > 1}
						<ProgressBar
							label={m.progressLabel()}
							value={wizard.progress.index}
							max={wizard.progress.total}
							valueText={m.progressFile({
								file: basename(wizard.progress.file),
								index: wizard.progress.index + 1,
								total: wizard.progress.total
							})}
						/>
					{:else if wizard.progress}
						<p class="file">{basename(wizard.progress.file)}</p>
					{/if}
					{#if wizard.stage}
						{@const stage = wizard.stage}
						{@const named = m.stage[stage.stage]?.() ?? stage.stage}
						<ProgressBar
							label={named}
							value={stage.done ?? stage.index}
							max={stage.of ?? stage.count}
							indeterminate={stage.done === undefined && stage.of === undefined}
							valueText={stage.of !== undefined && stage.done !== undefined
								? `${named} — ${m.stagePages({ done: stage.done, of: stage.of })}`
								: m.stageOf({ name: named, index: stage.index, count: stage.count })}
						/>
					{/if}
				</div>
			{/if}

			<!--
				One transition, on the thing that changed. `duration()` returns zero for
				a reader who asked for less motion — a Svelte transition animates in
				JavaScript, so the media query the stylesheet honours in one rule has to
				be asked explicitly here.

				Keyed on the step so the old screen leaves and the new one arrives,
				rather than the contents cross-fading in place.
			-->
			{#key `${wizard.mode}/${step}`}
				<div class="screen" in:fly={{ y: 8, duration: duration(DUR.slow) }}>
					{#if wizard.mode === 'restore'}
						{#if step === 'result'}
							<RestoreResult />
						{:else}
							<RestoreStep />
						{/if}
					{:else if wizard.mode === 'text' && step === 'file'}
						<TextStep />
					{:else if wizard.mode === 'text' && step === 'result'}
						<TextResult />
					{:else if step === 'file'}
						<FileStep />
					{:else if step === 'review'}
						<ReviewStep />
					{:else}
						<ResultStep />
					{/if}
				</div>
			{/key}
		</main>

		{#if documents.undo}
			<!-- role=status, so the offer is announced without taking focus away
			     from wherever the person was. -->
			<div class="toast" role="status">
				<span>{m.filesCleared({ count: documents.undo.count })}</span>
				<Button variant="secondary" size="sm" onclick={() => documents.undo?.restore()}>
					{m.undo()}
				</Button>
			</div>
		{/if}
	</div>
{/if}

<style>
	/* The repair sits under the engine's sentence, which is quoted English; the
	   button's own label is in the reader's language and is outside that region. */
	.repair {
		margin-top: var(--space-2);
	}

	/*
	 * The bar, then everything else, in exactly the window's height. The page
	 * itself never scrolls: the region under the bar does, so the bar — and the
	 * action that moves the task on — is on screen at every scroll position and
	 * every window size. A screen with panes of its own (the review) gives them
	 * their own scrolling inside this.
	 */
	.frame {
		display: flex;
		flex-direction: column;
		height: 100vh;
	}
	.scroll {
		/* Positioned, so absolutely placed things inside (the sr-only text, a
		   panel) are contained by the scroller rather than stretching the page
		   underneath it, which the first run of this layout measured at 6000px. */
		position: relative;
		flex: 1;
		min-height: 0;
		overflow: auto;
	}

	main {
		display: flex;
		flex-direction: column;
		padding: var(--space-5) var(--space-6) var(--space-8);
	}
	/* The review has panes that scroll themselves, so it takes exactly the room
	   under the bar and the page does not scroll around it. */
	main.fill {
		padding: 0;
		overflow: hidden;
	}
	main.fill .screen {
		flex: 1;
		min-height: 0;
	}
	main.fill .progress,
	main.fill > :global(.callout) {
		margin: var(--space-3) var(--space-4) 0;
	}

	@media (max-width: 56.25rem) {
		main:not(.fill) {
			padding: var(--space-4) var(--space-4) var(--space-6);
		}
	}

	.toast {
		position: fixed;
		left: 50%;
		bottom: var(--space-5);
		z-index: var(--z-tooltip);
		display: flex;
		align-items: center;
		gap: var(--space-3);
		padding: var(--space-2) var(--space-2) var(--space-2) var(--space-4);
		border-radius: var(--radius-3);
		background: var(--surface);
		border: 1px solid var(--border);
		box-shadow: var(--shadow-3);
		font-size: var(--text-sm);
		transform: translateX(-50%);
	}

	.terminal {
		max-width: 42rem;
		margin: var(--space-8) auto;
		padding: 0 var(--space-4);
	}

	.progress {
		margin-bottom: var(--space-4);
	}

	.progress .file {
		margin-bottom: var(--space-2);
		font-size: var(--text-sm);
		color: var(--text);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
