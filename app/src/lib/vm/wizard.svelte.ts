import { NEEDS_OCR, type Progress, type Stage } from '../engine';
import { announce } from '../announce.svelte';
import { codeOf, describe } from '../errors';
import type { Mode, Step } from '../steps';

/**
 * Where the window is and what it is doing: the mode, the step, what is
 * running, and the one failure the person must not miss.
 *
 * Step 7 of docs/plans/frontend-mvvm.md. A leaf: it imports no other view
 * model, so every other one can report into it without a cycle. Reachability is
 * *not* stored beside `step`: a step the person cannot be on cannot be the
 * current one, and two sources for that fact is a window showing the review
 * screen with nothing to review. `lib/steps.ts` derives it and the page asks.
 *
 * Changing mode is not here, because it touches four view models (the paste,
 * the stashed batch, the secrets, the term list); `setMode` in `app.svelte.ts`
 * does it and writes `mode` last.
 */
export class WizardViewModel {
	mode = $state<Mode>('scrub');
	/** Which of the three steps is showing. */
	step = $state<Step>('file');
	/** The path being read, 'scrub' or 'restore' during a run, or null. */
	busy = $state<string | null>(null);
	progress = $state<Progress | null>(null);
	/**
	 * Which stage of one file is running. Cleared when the run ends, because a
	 * stale stage on screen is a claim that something is still happening.
	 */
	stage = $state<Stage | null>(null);
	problem = $state<string | null>(null);
	/**
	 * The engine's code for `problem`, when it had one. Held so the failure
	 * callout can offer the repair for a refused scan. It decides which controls
	 * appear, never what the message says.
	 */
	problemCode = $state<number | null>(null);

	goTo(step: Step): void {
		this.step = step;
	}

	/**
	 * A failure the person must not miss: said once, shown until it is replaced.
	 * The code is kept beside the message because one failure has a repair the
	 * window can offer; `describe` still returns the engine's sentence untouched.
	 */
	fail(message: string, code: number | null = null): void {
		this.problem = message;
		this.problemCode = code;
		announce(message, { assertive: true });
	}

	/** `fail` with the engine's own error. */
	failWith(error: unknown): void {
		this.fail(describe(error), codeOf(error));
	}

	/** Something started: say what, and drop the failure it may answer. */
	begin(kind: string): void {
		this.busy = kind;
		this.problem = null;
	}

	/** Nothing running any more, so no stage either. */
	end(): void {
		this.busy = null;
		this.stage = null;
	}

	/** A scrub ended: `end`, and its per-file progress with it. */
	endRun(): void {
		this.end();
		this.progress = null;
	}

	/**
	 * A NEEDS_OCR failure from before OCR arrived is stale. That staleness is
	 * window state, not an engine judgement, so clearing it is a control and not
	 * a rule.
	 */
	clearStaleOcr(): void {
		if (this.problemCode === NEEDS_OCR) {
			this.problem = null;
			this.problemCode = null;
		}
	}
}

export const wizard = new WizardViewModel();
