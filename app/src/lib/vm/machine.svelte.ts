import {
	capabilities,
	countries as fetchCoverage,
	doctor as fetchDoctor,
	engineStatus,
	entities,
	installTesseract,
	useTesseract,
	type Capabilities,
	type CountryCoverage,
	type Doctor,
	type EngineIdentity,
	type EntityInfo,
	type TesseractRefusal
} from '../engine';
import { announce } from '../announce.svelte';
import { i18n } from '../i18n/index.svelte';
import { platform } from '../platform';
import * as storage from '../storage';

/**
 * What this machine can do, as the engine reports it, and the controls that
 * repair it: Re-check, Locate Tesseract, Install OCR.
 *
 * Step 5 of docs/plans/frontend-mvvm.md (named `machine`, not `engine-status`,
 * because `engineStatus` is already the gateway call it starts with). Every
 * answer here is the engine's: `caps` is `capabilities`, `diagnostics` is
 * `doctor`, `coverage` is `countries`, and the window repeats none of their
 * rules. The four decisions app/CLAUDE.md calls load-bearing hold here: a
 * refusal is a field of the `use_tesseract` answer, not an error; it is an enum,
 * so it is translated; Locate is offered on `caps.ocr_available`, never on a
 * check's name; and a remembered Tesseract is re-validated every launch.
 */

/** What the session provides; connected once at startup (`attach`). */
export interface MachineHost {
	/** The countries switched on, or undefined for every one. */
	countries(): string[] | undefined;
	minConfidence(): number;
	/** The Ollama address the doctor checks, when one was typed. */
	reviewHost(): string;
	/** Seed the session's own fields from the report; `first` on the startup one. */
	adopted(caps: Capabilities, first: boolean): void;
	fail(error: unknown): void;
	describe(error: unknown): string;
	/** A refused scan from before OCR became available is stale now. */
	ocrArrived(): void;
}

const unattached: MachineHost = {
	countries: () => undefined,
	minConfidence: () => 0.5,
	reviewHost: () => '',
	adopted: () => {},
	fail: () => {},
	describe: (error) => String(error),
	ocrArrived: () => {}
};

/**
 * Where a chosen Tesseract is remembered, and why here.
 *
 * `localStorage`, like the theme and the locale, with the same limit: it lives
 * in the webview profile, so it is not portable. Not in `Launch.env` on the Rust
 * side, which is resolved once at startup on purpose; a store there would be a
 * second place deciding where Tesseract is, holding the choice before anything
 * validated it. What is remembered is the person's choice, never the engine's
 * verdict: it goes back through `use_tesseract` on the next launch.
 */
const TESSERACT_KEY = 'freedocs.tesseract';

/** The two capability fields `use_tesseract` answers with, and only those. */
function ocrFields(choice: {
	ocr_available: boolean;
	ocr_unavailable_reason: string | null;
}): Pick<Capabilities, 'ocr_available' | 'ocr_unavailable_reason'> {
	return {
		ocr_available: choice.ocr_available,
		ocr_unavailable_reason: choice.ocr_unavailable_reason
	};
}

export class MachineViewModel {
	#host: MachineHost = unattached;

	/** Why the engine did not start. Null when it did. */
	problem = $state<string | null>(null);
	identity = $state<EngineIdentity | null>(null);
	caps = $state<Capabilities | null>(null);
	entityList = $state<EntityInfo[]>([]);
	coverage = $state<CountryCoverage | null>(null);
	/** What this machine can do, and how to repair what it cannot. */
	diagnostics = $state<Doctor | null>(null);
	/** A re-check in flight, so the button can say so without leaving the tab order. */
	rechecking = $state(false);
	/** Why the engine refused a chosen Tesseract. An enum, so it is translated. */
	tesseractRefusal = $state<TesseractRefusal | null>(null);
	/** An `install_tesseract` in flight: minutes, with the engine busy throughout. */
	installing = $state(false);
	/** The installer's own English when it failed, quoted and never translated. */
	installFailure = $state<string | null>(null);

	attach(host: MachineHost): void {
		this.#host = host;
	}

	/** Whether the engine process started at all. False stops the startup. */
	async connect(): Promise<boolean> {
		const status = await engineStatus();
		this.problem = status.problem;
		this.identity = status.identity;
		return !this.problem;
	}

	/** Take the engine's report; also the handler for its `ready` notification. */
	adopt(value: Capabilities): void {
		const first = this.caps === null;
		this.caps = value;
		this.#host.adopted(value, first);
	}

	async loadCapabilities(): Promise<void> {
		this.adopt(await capabilities());
	}

	/** The entity types and their placeholder stems, in the language they are written in. */
	async loadEntities(locale: string): Promise<void> {
		this.entityList = (await entities(locale)).entities;
	}

	/** `capabilities.passphrase_min_characters`, or Infinity before it arrives. */
	get passphraseMinimum(): number {
		return this.caps?.passphrase_min_characters ?? Infinity;
	}

	/**
	 * Re-ask what the current country selection and threshold add up to.
	 *
	 * Cheap (it reads the rule table, loads no model) and worth re-asking on
	 * every change, because the answer is what makes the threshold slider
	 * legible: it names the rules that just went silent.
	 */
	async refreshCoverage(): Promise<void> {
		try {
			this.coverage = await fetchCoverage({
				countries: this.#host.countries(),
				minConfidence: this.#host.minConfidence()
			});
		} catch {
			// A missing explanation must not break the panel it explains.
			this.coverage = null;
		}
	}

	async refreshDiagnostics(): Promise<void> {
		try {
			this.diagnostics = await fetchDoctor(this.#host.reviewHost() || undefined);
		} catch {
			this.diagnostics = null;
		}
	}

	/**
	 * Re-apply the remembered Tesseract, but only where the engine says it is
	 * needed.
	 *
	 * The guard is `caps.ocr_available`, the engine's own answer, and it
	 * preserves the precedence `portable_env`'s `set()` establishes: a
	 * `FREEDOCS_TESSERACT` from the launcher, a binary on `PATH`, or a usual
	 * install location all resolve first, and a path remembered from a previous
	 * session must not overrule them. Startup only: `recheck()` does not call
	 * this, so a person who has just installed Tesseract does not get last
	 * month's choice reasserted over it.
	 */
	async applyRememberedTesseract(): Promise<void> {
		if (!storage.available()) return;
		if (this.caps?.ocr_available !== false) return;
		const remembered = storage.read(TESSERACT_KEY);
		if (!remembered) return;
		try {
			const choice = await useTesseract(remembered);
			if (choice.accepted) {
				this.caps = { ...this.caps, ...ocrFields(choice) };
				return;
			}
		} catch {
			// Fall through: a remembered path that cannot be applied is not an
			// error the person needs at startup.
		}
		// Refused, so forget it and say nothing: `ocr_unavailable_reason` already
		// reports that nothing was found, which is true.
		storage.remove(TESSERACT_KEY);
	}

	/**
	 * Ask the engine again what this machine can do: `capabilities` for the OCR
	 * badge and the reason, `doctor` for the pane. Neither loads the model.
	 */
	async recheck(): Promise<void> {
		this.rechecking = true;
		try {
			await this.loadCapabilities();
			await this.refreshDiagnostics();
		} catch (error) {
			this.#host.fail(error);
		} finally {
			this.rechecking = false;
		}
	}

	/**
	 * Let the person point the window at a Tesseract, and let the engine judge it.
	 *
	 * No filters on the dialog: what counts as runnable differs by platform, and
	 * the engine owns that question. The window re-asks afterwards rather than
	 * merging the answer into `caps`, so there is one code path with Re-check.
	 */
	async locateTesseract(): Promise<void> {
		const picked = await platform.choose({
			multiple: false,
			directory: false,
			title: i18n.m.chooseTesseract()
		});
		if (typeof picked !== 'string') return;
		this.rechecking = true;
		try {
			const choice = await useTesseract(picked);
			this.tesseractRefusal = choice.refused;
			if (!choice.accepted) return;
			if (storage.available()) storage.write(TESSERACT_KEY, picked);
			this.#host.ocrArrived();
			announce(i18n.m.tesseractAccepted());
		} catch (error) {
			this.#host.fail(error);
		} finally {
			this.rechecking = false;
			await this.recheck();
		}
	}

	/**
	 * Ask the engine to install Tesseract, then re-ask what is true.
	 *
	 * Offered only where `caps.ocr_installable` said yes; nothing here knows the
	 * installer is Homebrew. The engine serves one request at a time, so for the
	 * minutes this takes every other request waits behind it.
	 */
	async installOcr(): Promise<void> {
		if (this.installing) return;
		this.installing = true;
		this.installFailure = null;
		announce(i18n.m.ocrInstalling());
		try {
			const outcome = await installTesseract();
			this.installFailure = outcome.failure;
			if (this.caps) this.caps = { ...this.caps, ...ocrFields(outcome) };
			if (outcome.installed) {
				this.#host.ocrArrived();
				announce(i18n.m.ocrInstalled());
			} else {
				announce(i18n.m.ocrInstallFailedTitle(), { assertive: true });
			}
		} catch (error) {
			this.installFailure = this.#host.describe(error);
			announce(i18n.m.ocrInstallFailedTitle(), { assertive: true });
		} finally {
			this.installing = false;
			await this.recheck();
		}
	}
}

export const machine = new MachineViewModel();
