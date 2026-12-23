import {
	forgetTextMaps,
	restoreText,
	scrubText,
	type ScrubOptions,
	type TextRestoreResult,
	type TextScrubResult
} from '../engine';
import { announce } from '../announce.svelte';
import { i18n } from '../i18n/index.svelte';

/**
 * Text mode: the paste, what became of it, and the reply.
 *
 * Step 4 of docs/plans/frontend-mvvm.md, second half. Text mode borrows the
 * review screen rather than copying it: the paste becomes the one "file"
 * `pasted.txt`, so `ReviewStep`, `DocumentText` and every decision control are
 * the scrub's own. That borrowing stays in the session (`startReview` in the
 * host); what moved here is what only text mode has.
 *
 * None of it touches `localStorage`, and all of it goes on "New text", a mode
 * change and the end of the session. `keep` is chosen per text and not
 * remembered: a remembered "keep" is a default nobody chose, and the engine's
 * own default is irreversible.
 *
 * The key file a text can be sealed into decides from `keep`, never from the
 * session's `keyWanted`: a key file asked for in scrub mode must not reach a
 * text scrub that chose to keep the mapping in memory. `session.test.ts` pins
 * that request body.
 */

/** What the session provides; connected once at startup (`attach`). */
export interface TextHost {
	/** `capabilities.text_max_characters`. */
	maxCharacters(): number | undefined;
	/** Drop the decisions about the last paste and open this one for review. */
	startReview(): Promise<void>;
	/** The run options and this paste's decisions, without a key file. */
	options(): ScrubOptions;
	/** The scrub's own key-file fields, which a text sealed into a file uses. */
	keyFile(): { dir: string | null; passphrase: string };
	keyFileBlocker(): 'directory' | 'passphrase' | 'mismatch' | null;
	/** The scrub's key-file switch follows the text's choice. */
	wantKeyFile(wanted: boolean): void;
	begin(kind: 'scrub' | 'restore'): void;
	end(): void;
	fail(error: unknown): void;
	showResult(): void;
	forgetSecrets(): void;
}

const unattached: TextHost = {
	maxCharacters: () => undefined,
	startReview: async () => {},
	options: () => ({}),
	keyFile: () => ({ dir: null, passphrase: '' }),
	keyFileBlocker: () => null,
	wantKeyFile: () => {},
	begin: () => {},
	end: () => {},
	fail: () => {},
	showResult: () => {},
	forgetSecrets: () => {}
};

export type TextKeep = 'none' | 'memory' | 'file';

export class TextViewModel {
	#host: TextHost = unattached;

	pasted = $state('');
	keep = $state<TextKeep>('none');
	result = $state<TextScrubResult | null>(null);
	reply = $state('');
	restored = $state<TextRestoreResult | null>(null);
	/** Only to open a key file this text was sealed into; cleared after each try. */
	#restorePassphrase = $state('');

	attach(host: TextHost): void {
		this.#host = host;
	}

	get restorePassphrase(): string {
		return this.#restorePassphrase;
	}

	typeRestorePassphrase(value: string): void {
		this.#restorePassphrase = value;
	}

	setPasted(value: string): void {
		this.pasted = value;
	}

	setReply(value: string): void {
		this.reply = value;
	}

	/** How long the paste is as the engine counts it: code points, not UTF-16 units. */
	get length(): number {
		let count = 0;
		for (const _ of this.pasted) count++;
		return count;
	}

	/** Past the engine's ceiling, read from capabilities. The engine refuses anyway. */
	get tooLong(): boolean {
		const max = this.#host.maxCharacters();
		return max !== undefined && this.length > max;
	}

	/** What stops the text scrub: only a key file needs more than the paste. */
	get keepBlocker(): 'directory' | 'passphrase' | 'mismatch' | null {
		if (this.keep !== 'file') return null;
		return this.#host.keyFileBlocker();
	}

	/** Whether the reply can be restored, and from what. */
	get restoreSource(): 'handle' | 'file' | null {
		if (this.result?.handle) return 'handle';
		if (this.result?.key_file) return 'file';
		return null;
	}

	/** Choose where the mapping goes. The key-file fields are the scrub's own. */
	setKeep(choice: TextKeep): void {
		this.keep = choice;
		this.#host.wantKeyFile(choice === 'file');
	}

	/** Read the paste, and land on the review screen with it as the one "file". */
	async inspect(): Promise<void> {
		if (!this.pasted.trim() || this.tooLong) return;
		// A new reading is a new text: what was decided about the old one's
		// offsets does not describe this one, and a result for it is a result for
		// other words.
		this.#releaseHandle();
		this.result = null;
		this.restored = null;
		await this.#host.startReview();
	}

	async scrub(): Promise<void> {
		if (this.keepBlocker) return;
		this.#host.begin('scrub');
		// Whatever this text held before is replaced, so it is released first.
		this.#releaseHandle();
		this.result = null;
		this.restored = null;
		try {
			const key = this.#host.keyFile();
			const result = await scrubText(this.pasted, {
				...this.#host.options(),
				keepMap: this.keep === 'memory',
				map: this.keep === 'file' ? key.dir : null,
				mapPassphrase: this.keep === 'file' ? key.passphrase : null
			});
			this.result = result;
			this.#host.showResult();
			announce(
				result.ok
					? i18n.m.announceTextScrubbed({ count: result.removed ?? 0 })
					: i18n.m.textNothingProduced(),
				{ assertive: !result.ok }
			);
		} catch (error) {
			this.#host.fail(error);
		} finally {
			this.#host.end();
			this.#host.forgetSecrets();
		}
	}

	/**
	 * Put the values back into the pasted reply.
	 *
	 * `ok: false` is not a failure of this call: the restored text is shown
	 * either way with every placeholder that did not come back, as the file
	 * restore does.
	 */
	async restore(): Promise<void> {
		const source = this.restoreSource;
		const result = this.result;
		if (!source || !result || !this.reply.trim()) return;
		if (source === 'file' && !this.#restorePassphrase) return;
		this.#host.begin('restore');
		this.restored = null;
		try {
			const restored = await restoreText(
				this.reply,
				source === 'handle'
					? { handle: result.handle as string }
					: { map: result.key_file as string, passphrase: this.#restorePassphrase }
			);
			this.restored = restored;
			announce(
				restored.ok
					? i18n.m.announceRestored({
							count: restored.restored.reduce((sum, entry) => sum + entry.occurrences, 0)
						})
					: i18n.m.announceRestoredWithProblems({ count: restored.problems.length }),
				{ assertive: !restored.ok }
			);
		} catch (error) {
			this.#host.fail(error);
		} finally {
			this.#host.end();
			this.#restorePassphrase = '';
		}
	}

	/** Everything text mode held, gone: in the engine and in the window. */
	end(): void {
		this.#releaseHandle();
		this.pasted = '';
		this.reply = '';
		this.result = null;
		this.restored = null;
		this.#restorePassphrase = '';
		this.keep = 'none';
		this.#host.wantKeyFile(false);
	}

	/** Tell the engine to drop this text's mapping. Fire and forget. */
	#releaseHandle(): void {
		const handle = this.result?.handle;
		if (handle) forgetTextMaps([handle]);
	}
}

export const text = new TextViewModel();
