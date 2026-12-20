import { restore as restoreFile, type RestoreResult } from '../engine';
import { announce } from '../announce.svelte';
import { i18n } from '../i18n/index.svelte';
import { platform } from '../platform';

/**
 * Restore mode: the returned document, its key file, what opens it, and what
 * came back.
 *
 * Step 4 of docs/plans/frontend-mvvm.md. A returned document arrives days after
 * the scrub, so nothing here continues from a scrub; the mode owns its own step
 * order in `steps.ts`. The passphrase lives for one request: `run()` hands it to
 * the engine and the session's `forgetSecrets` clears it in a `finally`, refused
 * or not, the same as the scrub's key-file passphrase. It is private so nothing
 * outside this class can hold it longer.
 */

/** What the session provides; connected once at startup (`attach`). */
export interface RestoreHost {
	/** Mark the window busy with a restore and clear the last problem. */
	begin(): void;
	/** The window is no longer busy. */
	end(): void;
	/** Show a failure the way every other run does. */
	fail(error: unknown): void;
	showResult(): void;
	backToStart(): void;
	/** Every passphrase held for one call, this one included. */
	forgetSecrets(): void;
}

const unattached: RestoreHost = {
	begin: () => {},
	end: () => {},
	fail: () => {},
	showResult: () => {},
	backToStart: () => {},
	forgetSecrets: () => {}
};

export type RestoreBlocker = 'document' | 'key' | 'passphrase' | null;

export class RestoreViewModel {
	#host: RestoreHost = unattached;

	file = $state<string | null>(null);
	map = $state<string | null>(null);
	result = $state<RestoreResult | null>(null);
	#passphrase = $state('');

	attach(host: RestoreHost): void {
		this.#host = host;
	}

	get passphrase(): string {
		return this.#passphrase;
	}

	typePassphrase(value: string): void {
		this.#passphrase = value;
	}

	/** Called by the session's `forgetSecrets`, and only there. */
	forget(): void {
		this.#passphrase = '';
	}

	/** What is still missing before a restore can run. Null means ready. */
	get blocker(): RestoreBlocker {
		if (!this.file) return 'document';
		if (!this.map) return 'key';
		if (!this.#passphrase) return 'passphrase';
		return null;
	}

	async pickFile(): Promise<void> {
		const chosen = await platform.choose({ multiple: false, directory: false });
		if (!chosen || Array.isArray(chosen)) return;
		this.file = chosen;
		this.result = null;
	}

	async pickMap(): Promise<void> {
		const chosen = await platform.choose({
			multiple: false,
			directory: false,
			title: i18n.m.chooseKeyFile(),
			filters: [{ name: i18n.m.keyFileFilter(), extensions: ['fdmap'] }]
		});
		if (!chosen || Array.isArray(chosen)) return;
		this.map = chosen;
		this.result = null;
	}

	clear(): void {
		this.file = null;
		this.map = null;
		this.result = null;
		this.#host.backToStart();
		this.#host.forgetSecrets();
	}

	/**
	 * Put the values back, and show what did not come back.
	 *
	 * `ok: false` is not a failure of this call and does not go through `fail`:
	 * the engine wrote the file either way, and the result screen names every
	 * placeholder that did not make it. A half-restored document is still the
	 * user's best artifact, the opposite of a scrub that leaked, where nothing is
	 * written.
	 */
	async run(): Promise<void> {
		const document = this.file;
		const key = this.map;
		if (!document || !key || !this.#passphrase) return;

		const target = await platform.choose({
			directory: true,
			multiple: false,
			title: i18n.m.chooseOutputDirectory()
		});
		if (!target || Array.isArray(target)) return;

		this.#host.begin();
		this.result = null;
		try {
			const result = await restoreFile(document, key, this.#passphrase, target);
			this.result = result;
			this.#host.showResult();
			announce(
				result.ok
					? i18n.m.announceRestored({
							count: result.restored.reduce((sum, entry) => sum + entry.occurrences, 0)
						})
					: i18n.m.announceRestoredWithProblems({ count: result.problems.length }),
				{ assertive: !result.ok }
			);
		} catch (error) {
			this.#host.fail(error);
		} finally {
			this.#host.end();
			// Held for the call and no longer. Retyping it is the correct cost of a
			// secret this window is not allowed to keep.
			this.#host.forgetSecrets();
		}
	}
}

export const restore = new RestoreViewModel();
