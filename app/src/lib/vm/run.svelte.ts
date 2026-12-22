import { scrub, type ScrubOptions, type ScrubResult } from '../engine';
import { announce } from '../announce.svelte';
import { i18n } from '../i18n/index.svelte';
import { platform } from '../platform';
import { decisions } from './decisions.svelte';
import { documents } from './documents.svelte';
import { machine } from './machine.svelte';
import { options } from './options.svelte';
import { terms } from './terms.svelte';
import { wizard } from './wizard.svelte';

/**
 * The scrub: the key file it may write, the run, what came back, and the two
 * ways forward from a refused file.
 *
 * Step 7 of docs/plans/frontend-mvvm.md. It reads `documents`, `decisions` and
 * `options`, and nothing reads it but the screens, which is the direction the
 * plan asks for.
 *
 * The key-file passphrase and its confirmation are private: a field typed into
 * through a method, never a binding, and cleared in a `finally` after every
 * request whatever the engine answered. A secret that stays in memory because
 * the run finished is a secret nobody decided to keep, and there is nowhere for
 * it to be persisted to: no `localStorage`, unlike the theme and the locale.
 */

/** What the session provides; connected once at startup (`attach`). */
export interface RunHost {
	/** Every single-call passphrase in the window, this one and restore's. */
	forgetSecrets(): void;
}

const unattached: RunHost = { forgetSecrets: () => {} };

export interface RunSnapshot {
	results: ScrubResult[];
	outputDir: string | null;
	keyFiles: Record<string, string>;
}

export class RunViewModel {
	#host: RunHost = unattached;

	/**
	 * Whether to also write an encrypted key file, and where. Collected before
	 * the run, not after, because the engine writes the key file inside the
	 * `scrub` request, which is what keeps the mapping from ever crossing the
	 * pipe into this window.
	 */
	keyWanted = $state(false);
	keyDir = $state<string | null>(null);
	#keyPassphrase = $state('');
	#keyConfirm = $state('');
	/** Where the engine put each key file, by document. Shown on the result step. */
	keyFiles = $state<Record<string, string>>({});
	results = $state<ScrubResult[]>([]);
	/**
	 * Where the last scrub wrote, so "write this file anyway" lands beside the
	 * copies the same run already produced rather than asking again.
	 */
	outputDir = $state<string | null>(null);

	attach(host: RunHost): void {
		this.#host = host;
	}

	get keyPassphrase(): string {
		return this.#keyPassphrase;
	}

	get keyConfirm(): string {
		return this.#keyConfirm;
	}

	setKeyWanted(wanted: boolean): void {
		this.keyWanted = wanted;
	}

	typeKeyPassphrase(value: string): void {
		this.#keyPassphrase = value;
	}

	typeKeyConfirm(value: string): void {
		this.#keyConfirm = value;
	}

	/** This view model's half of `forgetSecrets`. */
	forget(): void {
		this.#keyPassphrase = '';
		this.#keyConfirm = '';
	}

	/** Whether the key-file controls can do anything, which is the engine's answer. */
	get keyFileAvailable(): boolean {
		return machine.caps?.mapping_available ?? false;
	}

	/**
	 * What is still missing before a key file can be written.
	 *
	 * A key rather than a sentence so the screen translates it: these are the
	 * window's own preconditions, not the engine's prose. The floor is read from
	 * `capabilities` (`machine.passphraseMinimum`), never restated here: it was
	 * once `const MIN_PASSPHRASE = 8`, the one rule this window held, and raising
	 * it in `core/mapping.py` made the engine refuse after the copies were written.
	 */
	get keyFileBlocker(): 'directory' | 'passphrase' | 'mismatch' | null {
		if (!this.keyWanted) return null;
		if (!this.keyDir) return 'directory';
		if (this.#keyPassphrase.length < machine.passphraseMinimum) return 'passphrase';
		if (this.#keyPassphrase !== this.#keyConfirm) return 'mismatch';
		return null;
	}

	/**
	 * Why "write this file anyway" cannot run, or null. The key-file passphrase
	 * is forgotten when a scrub ends, deliberately, and writing without the key
	 * file the run asked for would be a different run than the one chosen.
	 */
	get writeAnywayBlocker(): 'passphrase' | null {
		if (this.keyWanted && !this.#keyPassphrase) return 'passphrase';
		return null;
	}

	async pickKeyDirectory(): Promise<void> {
		const chosen = await platform.choose({
			directory: true,
			multiple: false,
			title: i18n.m.chooseKeyDirectory()
		});
		if (!chosen || Array.isArray(chosen)) return;
		this.keyDir = chosen;
	}

	/**
	 * Everything a scrub request carries besides the paths and the folder, in
	 * one place so that "write this file anyway" asks for exactly what the run
	 * it follows asked for: one option differing would make the copies disagree.
	 */
	optionsFor(paths: string[], allowLeaks = false): ScrubOptions {
		return {
			// Every file's decisions in one request, each carrying its own path.
			...decisions.optionsForAll(paths),
			...options.detection,
			...options.review,
			// Both or neither, which `toParams` enforces: the engine refuses a key
			// file with no passphrase rather than quietly writing nothing.
			map: this.keyWanted ? this.keyDir : null,
			mapPassphrase: this.keyWanted ? this.#keyPassphrase : null,
			useTerms: terms.inUse,
			allowLeaks
		};
	}

	/** For Undo after the documents are cleared. */
	snapshot(): RunSnapshot {
		return { results: this.results, outputDir: this.outputDir, keyFiles: this.keyFiles };
	}

	restore(snapshot: RunSnapshot): void {
		this.results = snapshot.results;
		this.outputDir = snapshot.outputDir;
		this.keyFiles = snapshot.keyFiles;
	}

	clear(): void {
		this.results = [];
		this.outputDir = null;
		this.keyFiles = {};
	}

	/** Ask where, then scrub every open document into it. */
	async scrub(): Promise<void> {
		const target = await platform.choose({
			directory: true,
			multiple: false,
			title: i18n.m.chooseOutputDirectory()
		});
		if (!target || Array.isArray(target)) return;

		wizard.begin('scrub');
		this.results = [];
		this.outputDir = target;
		try {
			const files = documents.files;
			this.results = (await scrub(files, target, this.optionsFor(files))).results;
			// Where each key went, collected here so the result screen has one place
			// to read it from rather than reaching into each result.
			this.keyFiles = Object.fromEntries(
				this.results
					.filter((result) => result.key_file)
					.map((result) => [result.path, result.key_file as string])
			);
			wizard.goTo('result');
			const failed = this.results.filter((result) => !result.ok).length;
			announce(
				failed === 0
					? i18n.m.announceFinished({ files: this.results.length })
					: i18n.m.announceFinishedWithFailures({ failed, files: this.results.length }),
				{ assertive: failed > 0 }
			);
		} catch (error) {
			wizard.failWith(error);
		} finally {
			wizard.endRun();
			// The passphrase existed for this request. Emptying the fields after a
			// successful scrub is deliberate: the next run is a new decision.
			this.#host.forgetSecrets();
		}
	}

	/**
	 * Re-run one refused file with `allow_leaks`, into the folder the run used.
	 * Only that file, and only on request: the engine still verifies, the result
	 * says what is left, and the window marks it "Not verified".
	 */
	async writeAnyway(path: string): Promise<void> {
		await this.#rerunOne(path, true);
	}

	/**
	 * The refused screen's way forward: remove every value verification found
	 * left, everywhere in that document, and scrub that one file again into the
	 * same folder. The engine decides what the values match and verifies the new
	 * output; a survivor still writes nothing.
	 */
	async removeSurvivorsAndRerun(
		path: string,
		items: { value: string; entity: string }[]
	): Promise<void> {
		if (!this.outputDir || this.writeAnywayBlocker) return;
		decisions.queueSurvivors(path, items);
		// The preview has to agree with the run, so the review shows the new
		// values if the person goes back to it.
		await documents.loadInspection(path);
		await this.#rerunOne(path, false);
	}

	/** Scrub one file of the last run again, into the folder that run used. */
	async #rerunOne(path: string, allowLeaks: boolean): Promise<void> {
		if (!this.outputDir || this.writeAnywayBlocker) return;
		wizard.busy = 'scrub';
		try {
			const [result] = (await scrub([path], this.outputDir, this.optionsFor([path], allowLeaks)))
				.results;
			this.results = this.results.map((existing) => (existing.path === path ? result : existing));
			if (result.key_file) this.keyFiles = { ...this.keyFiles, [path]: result.key_file };
		} catch (error) {
			wizard.failWith(error);
		} finally {
			wizard.endRun();
			this.#host.forgetSecrets();
		}
	}
}

export const run = new RunViewModel();
