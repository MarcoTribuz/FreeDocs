import { reviewModels, type Capabilities } from '../engine';
import { detectorSpec } from '../model.svelte';
import { machine } from './machine.svelte';

/**
 * How a document is read: countries, threshold, placeholder language, the
 * optional local review.
 *
 * Step 7 of docs/plans/frontend-mvvm.md. The plan put these in `run`, but an
 * inspection is asked with them too, and `documents` reading `run` would be
 * the cycle the plan says marks a wrong split. So they are their own view
 * model, read by `documents`, `run` and `text`, reading nothing but `machine`.
 *
 * Seeded from the engine's report (`adopt`), never defaulted here: the address
 * Ollama listens on and the placeholder language are the engine's to pick, and
 * a second copy in the window is a second thing to be wrong.
 */

/** What the session provides; connected once at startup (`attach`). */
export interface OptionsHost {
	/** Re-read every open document with the options as they now stand. */
	reinspectAll(): Promise<void>;
	fail(error: unknown): void;
	describe(error: unknown): string;
}

const unattached: OptionsHost = {
	reinspectAll: async () => {},
	fail: () => {},
	describe: (error) => String(error)
};

export class OptionsViewModel {
	#host: OptionsHost = unattached;

	/**
	 * Countries switched *off*. Empty means every supported one, which is why
	 * this is a set of exclusions rather than inclusions: nothing selected has
	 * to mean "all", never "none".
	 */
	dropped = $state(new Set<string>());
	/** Prefilled from capabilities, because the default is the engine's to pick. */
	placeholderLanguage = $state('');
	minConfidence = $state(0.5);
	/** Empty means no review. Off by default: it is slow and changes nothing. */
	reviewModel = $state('');
	/**
	 * Where to look for Ollama, and what was found there.
	 *
	 * `models` is kept apart from `caps.review_models` rather than editing that
	 * in place: the capabilities are what the engine reported at startup, and
	 * overwriting them would lose the ability to tell "the default host has
	 * nothing" from "the host I typed has nothing".
	 */
	reviewHost = $state('');
	models = $state<string[] | null>(null);
	modelsProblem = $state<string | null>(null);
	modelsBusy = $state(false);
	settingsOpen = $state(false);

	attach(host: OptionsHost): void {
		this.#host = host;
	}

	/**
	 * Seed from the engine's report. Only fields still untouched, so a
	 * re-announced `ready` cannot discard what the person typed.
	 */
	adopt(value: Capabilities, first: boolean): void {
		if (!this.reviewHost) this.reviewHost = value.review_host;
		if (!this.placeholderLanguage) this.placeholderLanguage = value.placeholder_language;
		// Open when there is a choice to make. Seeded once rather than bound to
		// the report: expanding a panel the person has just collapsed is worse
		// than the click it saves. Closed when Ollama has nothing, because an
		// empty control is a distraction; the label stays visible either way.
		if (first) this.settingsOpen = value.review_models.length > 0;
	}

	/** What the model dropdown offers: the typed host's answer, else the startup one. */
	get offeredModels(): string[] {
		return this.models ?? machine.caps?.review_models ?? [];
	}

	/**
	 * Undefined when nothing is switched off, so the engine hears no opinion and
	 * uses every country. Sending the full list would mean the same thing, but
	 * it would also make the request claim a choice nobody made.
	 */
	get countries(): string[] | undefined {
		if (!machine.caps || this.dropped.size === 0) return undefined;
		return machine.caps.countries.filter((code) => !this.dropped.has(code));
	}

	/** What every inspect, scrub and text scrub is asked with, besides decisions. */
	get detection() {
		return {
			minConfidence: this.minConfidence,
			countries: this.countries,
			// Checksums only while the model is missing; see `detectorSpec`.
			detectors: detectorSpec(),
			placeholderLanguage: this.placeholderLanguage
		};
	}

	/** The local review a scrub asks for, or none. */
	get review() {
		return { review: this.reviewModel || null, reviewHost: this.reviewHost };
	}

	setMinConfidence(value: number): void {
		this.minConfidence = value;
	}

	setReviewHost(value: string): void {
		this.reviewHost = value;
	}

	setReviewModel(value: string): void {
		this.reviewModel = value;
	}

	setSettingsOpen(open: boolean): void {
		this.settingsOpen = open;
	}

	toggleCountry(code: string): void {
		const next = new Set(this.dropped);
		if (next.has(code)) next.delete(code);
		else next.add(code);
		// Never all of them: an empty selection is refused by the engine, and it
		// would mean scrubbing with the whole checksum layer switched off.
		if (machine.caps && next.size === machine.caps.countries.length) return;
		this.dropped = next;
		void machine.refreshCoverage();
		void this.#host.reinspectAll();
	}

	/** The threshold changed: re-inspect, and re-ask what it silenced. */
	applyConfidence(): void {
		void machine.refreshCoverage();
		void this.#host.reinspectAll();
	}

	/**
	 * Change the placeholder language, and re-ask what it writes. The example
	 * placeholders come from the engine's allocator; deriving them here from the
	 * locale code would be the window inventing the wording.
	 */
	async setPlaceholderLanguage(locale: string): Promise<void> {
		this.placeholderLanguage = locale;
		try {
			await machine.loadEntities(locale);
		} catch (error) {
			this.#host.fail(error);
		}
	}

	/** Ask a specific Ollama what it has, and say so where the host was typed. */
	async refreshModels(): Promise<void> {
		this.modelsBusy = true;
		this.modelsProblem = null;
		try {
			const found = (await reviewModels(this.reviewHost)).models;
			this.models = found;
			// A model the new host does not have would otherwise stay selected and
			// fail at scrub time, pointing at the wrong thing entirely.
			if (this.reviewModel && !found.includes(this.reviewModel)) this.reviewModel = '';
		} catch (error) {
			this.models = [];
			this.modelsProblem = this.#host.describe(error);
		} finally {
			this.modelsBusy = false;
		}
	}

	/** The typed host's answer is about that host, so a new host invalidates it. */
	forgetModels(): void {
		this.models = null;
		this.modelsProblem = null;
	}
}

export const options = new OptionsViewModel();
