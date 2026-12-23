import {
	termsCreate,
	termsExport,
	termsImport,
	termsList,
	termsLock,
	termsRekey,
	termsUnlock,
	termsUpdate,
	type RemovedValue,
	type Term
} from '../engine';
import { announce } from '../announce.svelte';
import { i18n } from '../i18n/index.svelte';
import { platform } from '../platform';
import * as storage from '../storage';

/**
 * The firm's term list, as the window holds it: which file, whether the engine
 * has it unlocked, the slice the editor shows, and what opens it.
 *
 * Step 3 of docs/plans/frontend-mvvm.md. It used to be twenty-odd `terms*`
 * fields on the session object, written from three places, two of them screens
 * binding straight into the passphrase. Now every write is a method here, and
 * the rule that matters is visible in one file: **the passphrase is the one
 * secret this window keeps past a single call**, because every save re-opens the
 * file with it (see `termsUpdate`), and it lives exactly as long as the unlock.
 * It is set only by the person typing (`typePassphrase`), replaced only by a
 * change of passphrase that succeeded, and cleared by `lock()`, which choosing
 * another file, closing the list and switching to restore all go through, and
 * after a refused unlock. `forgetSecrets` in the session leaves it alone: a scrub
 * finishing is not the list being closed.
 *
 * The entries live in the engine. This holds only what the editor is showing,
 * and a search asks the engine again rather than filtering a copy. The path is
 * remembered in `localStorage`; the passphrase and the entries never are.
 *
 * Holds no rules: the passphrase floor and whether a list can be opened at all
 * come from `capabilities`, through the host, and the engine re-checks both.
 */

/** What the session provides, connected once at startup (`attach`). */
export interface TermsHost {
	/** `capabilities.terms_available`. */
	available(): boolean;
	/** `capabilities.passphrase_min_characters`, or Infinity before it arrives. */
	passphraseMinimum(): number;
	/** Whether any document is loaded, so a change has a preview to refresh. */
	hasDocuments(): boolean;
	/** Re-read every loaded document, because what the list removes changed. */
	reinspectAll(): Promise<void>;
	/** A list just opened or created means typed values go to it from now on. */
	sendValuesToList(): void;
	/** The engine's refusal as the sentence to show. */
	describe(error: unknown): string;
}

export type TermsBlocker = 'file' | 'passphrase' | 'mismatch' | null;
export type RekeyBlocker = 'current' | 'passphrase' | 'mismatch' | null;

/**
 * Where the list is remembered. The path, never the passphrase and never an
 * entry: the path says where a firm keeps its register, which this machine's
 * own profile already knows, and anything more would be a plaintext copy of the
 * thing the file encrypts.
 */
const TERMS_KEY = 'freedocs.terms';

const unattached: TermsHost = {
	available: () => false,
	passphraseMinimum: () => Infinity,
	hasDocuments: () => false,
	reinspectAll: async () => {},
	sendValuesToList: () => {},
	describe: (error) => String(error)
};

export class TermsViewModel {
	#host: TermsHost = unattached;

	path = $state<string | null>(null);
	unlocked = $state(false);
	count = $state(0);
	/** A new list is being set up, which needs the passphrase twice. */
	creating = $state(false);
	/** Send `use_terms` with every inspect and scrub. On by default once unlocked. */
	use = $state(true);
	query = $state('');
	shown = $state<Term[]>([]);
	newValue = $state('');
	newEntity = $state('OTHER');
	busy = $state(false);
	/** The engine's refusal, quoted. Kept beside the panel rather than in the session's `problem`. */
	problem = $state<string | null>(null);
	/** The last import's counts and the file to delete. Shown until dismissed. */
	imported = $state<{ source: string; added: number; skipped: number } | null>(null);
	/** Where the last export went, with the engine's warning beside it. */
	exported = $state<{ output: string; warning: string } | null>(null);
	/** Export is two clicks on purpose: the first says what it costs. */
	exportArmed = $state(false);
	rekeying = $state(false);
	/**
	 * Values offered to a list just opened from the review's invite, shown for
	 * confirmation once it is unlocked. Never added silently: an ordinary word in
	 * a firm-wide list is removed from every document after.
	 */
	offer = $state<{ path: string; values: RemovedValue[] } | null>(null);

	#passphrase = $state('');
	/** Only for a new list: a mistyped passphrase on it is unrecoverable. */
	#confirm = $state('');
	/**
	 * Changing the passphrase. The current one is typed again rather than taken
	 * from the held one: an unlocked window left on a desk should not be enough
	 * to lock its owner out of the list.
	 */
	#old = $state('');
	#next = $state('');
	#nextConfirm = $state('');

	attach(host: TermsHost): void {
		this.#host = host;
	}

	// ---- what the screens read -------------------------------------------------

	get passphrase(): string {
		return this.#passphrase;
	}
	get confirm(): string {
		return this.#confirm;
	}
	get old(): string {
		return this.#old;
	}
	get next(): string {
		return this.#next;
	}
	get nextConfirm(): string {
		return this.#nextConfirm;
	}

	get available(): boolean {
		return this.#host.available();
	}

	/** Whether inspect and scrub should ask for the list, which is the person's toggle. */
	get inUse(): boolean {
		return this.unlocked && this.use;
	}

	/** What stops the unlock or create button, as a key the panel translates. */
	get blocker(): TermsBlocker {
		if (!this.path) return 'file';
		if (this.#passphrase.length < this.#host.passphraseMinimum()) return 'passphrase';
		if (this.creating && this.#passphrase !== this.#confirm) return 'mismatch';
		return null;
	}

	/** What stops the change-passphrase button. The floor is the engine's. */
	get rekeyBlocker(): RekeyBlocker {
		if (!this.#old) return 'current';
		if (this.#next.length < this.#host.passphraseMinimum()) return 'passphrase';
		if (this.#next !== this.#nextConfirm) return 'mismatch';
		return null;
	}

	// ---- what the person types ---------------------------------------------------

	typePassphrase(value: string): void {
		this.#passphrase = value;
	}
	typeConfirm(value: string): void {
		this.#confirm = value;
	}
	typeOld(value: string): void {
		this.#old = value;
	}
	typeNext(value: string): void {
		this.#next = value;
	}
	typeNextConfirm(value: string): void {
		this.#nextConfirm = value;
	}
	setQuery(value: string): void {
		this.query = value;
	}
	setNewValue(value: string): void {
		this.newValue = value;
	}
	setNewEntity(value: string): void {
		this.newEntity = value;
	}

	// ---- opening and closing -----------------------------------------------------

	/**
	 * Put the remembered path back, locked. Validated by the unlock, not here:
	 * the engine is the one that can say whether a file is a term list, and a
	 * file that has since moved is refused with its own message when tried.
	 */
	remember(): void {
		if (!storage.available() || !this.available) return;
		const remembered = storage.read(TERMS_KEY);
		if (remembered) this.path = remembered;
	}

	#filter() {
		return [{ name: i18n.m.termsFilter(), extensions: ['fdterms'] }];
	}

	/** Choose an existing list; whatever was unlocked is locked first. Whether one was chosen. */
	async pickFile(): Promise<boolean> {
		const chosen = await platform.choose({
			multiple: false,
			directory: false,
			title: i18n.m.termsChooseFile(),
			filters: this.#filter()
		});
		if (!chosen || Array.isArray(chosen)) return false;
		await this.lock();
		this.path = chosen;
		this.creating = false;
		return true;
	}

	/** Name a new list. Nothing is written until the passphrase is given twice. */
	async pickNewFile(): Promise<boolean> {
		const chosen = await platform.chooseTarget({
			title: i18n.m.termsChooseNew(),
			defaultPath: 'firm.fdterms',
			filters: this.#filter()
		});
		if (!chosen) return false;
		await this.lock();
		this.path = chosen;
		this.creating = true;
		return true;
	}

	/** Leave "new list" without creating it, back to whatever was remembered. */
	cancelNew(): void {
		this.creating = false;
		this.#passphrase = '';
		this.#confirm = '';
		this.problem = null;
		this.path = storage.available() ? storage.read(TERMS_KEY) : null;
	}

	/**
	 * Create or unlock, then re-inspect.
	 *
	 * Re-inspecting is what makes the list visible: the preview on screen was
	 * computed without it, and a toggle that changes nothing until the next file
	 * is loaded reads as a toggle that does nothing.
	 */
	async unlock(): Promise<void> {
		const path = this.path;
		if (!path || this.blocker) return;
		this.busy = true;
		this.problem = null;
		try {
			const created = this.creating;
			const held = created
				? await termsCreate(path, this.#passphrase)
				: await termsUnlock(path, this.#passphrase);
			this.unlocked = true;
			// A list made just now, or opened from the review's invite, is the
			// person deciding that what they add belongs in a register: from here
			// a value goes to the list, not to one document. The switch still
			// turns it back.
			if (created || this.offer) this.#host.sendValuesToList();
			this.creating = false;
			this.#confirm = '';
			this.count = held.count;
			this.use = true;
			if (storage.available()) storage.write(TERMS_KEY, held.path);
			announce(i18n.m.termsUnlocked({ count: held.count }));
			await this.refresh();
			if (this.#host.hasDocuments()) await this.#host.reinspectAll();
		} catch (error) {
			// A wrong passphrase is the ordinary case, so the field is emptied: the
			// person retypes it either way, and a rejected secret has no reason to stay.
			this.#passphrase = '';
			this.#confirm = '';
			this.#failed(error);
		} finally {
			this.busy = false;
		}
	}

	/**
	 * Lock the list in the engine and drop everything the window held for it.
	 *
	 * Safe to call when nothing is unlocked, which is how a mode change and
	 * choosing another file use it. The passphrase goes here, whatever the engine
	 * answers: a lock that failed is still a list this window should stop being
	 * able to save.
	 */
	async lock(): Promise<void> {
		const was = this.unlocked;
		this.#passphrase = '';
		this.#confirm = '';
		this.unlocked = false;
		this.count = 0;
		this.shown = [];
		this.query = '';
		this.newValue = '';
		this.imported = null;
		this.exported = null;
		this.exportArmed = false;
		this.problem = null;
		this.#forgetRekey();
		if (!was) return;
		try {
			await termsLock();
		} catch {
			// The engine's copy ends with the process at worst. Nothing on screen
			// depends on this answer.
		}
		announce(i18n.m.termsLocked());
		if (this.#host.hasDocuments()) await this.#host.reinspectAll();
	}

	/** Stop remembering the file too. The list itself is untouched on disk. */
	async close(): Promise<void> {
		await this.lock();
		this.path = null;
		this.creating = false;
		if (storage.available()) storage.remove(TERMS_KEY);
	}

	// ---- the entries -------------------------------------------------------------

	async refresh(): Promise<void> {
		if (!this.unlocked) return;
		try {
			const listed = await termsList(this.query.trim() || undefined);
			this.shown = listed.terms;
			this.count = listed.count;
		} catch (error) {
			this.#failed(error);
		}
	}

	/** The person's toggle changed what inspect sends, so the preview is stale. */
	setUse(value: boolean): void {
		this.use = value;
		if (this.#host.hasDocuments()) void this.#host.reinspectAll();
	}

	/** The editor's add field. */
	async add(): Promise<void> {
		const value = this.newValue.trim();
		if (!value || !this.unlocked) return;
		await this.addValues([{ value, entity: this.newEntity }]);
		if (!this.problem) this.newValue = '';
	}

	/** Add entries from anywhere in the window: a typed value, a selection. */
	async addValues(add: Term[]): Promise<void> {
		await this.change({ add }, (done) =>
			done.added ? i18n.m.termsAdded({ count: done.added }) : i18n.m.termsAlreadyThere()
		);
	}

	async remove(value: string): Promise<void> {
		await this.change({ remove: [value] }, (done) => i18n.m.termsRemoved({ count: done.removed }));
	}

	/** Change one entry's type: removed and added again in one save. */
	async retype(value: string, entity: string): Promise<void> {
		await this.change({ remove: [value], add: [{ value, entity }] }, () =>
			i18n.m.termsRetyped({ value })
		);
	}

	/** One save, with the held passphrase, then the editor and the previews refreshed. */
	async change(
		change: { add?: Term[]; remove?: string[] },
		said: (done: { added: number; removed: number }) => string
	): Promise<void> {
		this.busy = true;
		this.problem = null;
		try {
			const done = await termsUpdate(this.#passphrase, change);
			this.count = done.count;
			announce(said(done));
			await this.refresh();
			if (this.inUse && this.#host.hasDocuments()) await this.#host.reinspectAll();
		} catch (error) {
			this.#failed(error);
		} finally {
			this.busy = false;
		}
	}

	/** The review's invite: values to confirm once a list is open. */
	offerValues(path: string, values: RemovedValue[]): void {
		this.offer = { path, values };
	}

	dismissOffer(): void {
		this.offer = null;
	}

	// ---- import, export, passphrase -----------------------------------------------

	/**
	 * Read a plaintext or CSV file into the list, and tell the person to delete it.
	 *
	 * The window never deletes the source, and neither does the engine: a
	 * plaintext copy beside the encrypted list undoes the encryption, and
	 * deleting somebody's file is not this tool's decision. The notice stays
	 * until dismissed.
	 */
	async importFile(): Promise<void> {
		const chosen = await platform.choose({
			multiple: false,
			directory: false,
			title: i18n.m.termsChooseImport(),
			filters: [{ name: i18n.m.termsImportFilter(), extensions: ['txt', 'csv'] }]
		});
		if (!chosen || Array.isArray(chosen)) return;
		this.busy = true;
		this.problem = null;
		try {
			const done = await termsImport(chosen, this.#passphrase);
			this.count = done.count;
			this.imported = done.delete_source
				? { source: chosen, added: done.added, skipped: done.skipped }
				: null;
			announce(i18n.m.termsImportedAnnounce({ count: done.added }), { assertive: true });
			await this.refresh();
			if (this.inUse && this.#host.hasDocuments()) await this.#host.reinspectAll();
		} catch (error) {
			this.#failed(error);
		} finally {
			this.busy = false;
		}
	}

	dismissImported(): void {
		this.imported = null;
	}

	/** First click: say what an export costs. Nothing is written. */
	armExport(armed: boolean): void {
		this.exportArmed = armed;
	}

	/** Second click: choose where, and write the list out unencrypted. */
	async exportFile(): Promise<void> {
		if (!this.exportArmed) return;
		const chosen = await platform.chooseTarget({
			title: i18n.m.termsChooseExport(),
			defaultPath: 'terms.txt'
		});
		this.exportArmed = false;
		if (!chosen) return;
		this.busy = true;
		this.problem = null;
		try {
			const done = await termsExport(chosen);
			this.exported = { output: done.output, warning: done.warning };
			announce(i18n.m.termsExportedAnnounce({ count: done.count }), { assertive: true });
		} catch (error) {
			this.#failed(error);
		} finally {
			this.busy = false;
		}
	}

	startRekey(open: boolean): void {
		this.#forgetRekey();
		this.rekeying = open;
	}

	/**
	 * Re-seal the list under a new passphrase, and hold the new one.
	 *
	 * The held passphrase is replaced only on success: every later save re-opens
	 * the file with it, and holding the new one after a refused change would make
	 * the next save fail against a file still under the old one.
	 */
	async rekey(): Promise<void> {
		if (!this.unlocked || this.rekeyBlocker) return;
		this.busy = true;
		this.problem = null;
		try {
			const held = await termsRekey(this.#old, this.#next);
			this.#passphrase = this.#next;
			this.count = held.count;
			announce(i18n.m.termsRekeyed());
			this.#forgetRekey();
		} catch (error) {
			// Every field emptied, including the new passphrase: retyping it is the
			// cost of a secret that was refused, and a wrong current one is the
			// usual cause.
			this.#old = '';
			this.#next = '';
			this.#nextConfirm = '';
			this.#failed(error);
		} finally {
			this.busy = false;
		}
	}

	#forgetRekey(): void {
		this.rekeying = false;
		this.#old = '';
		this.#next = '';
		this.#nextConfirm = '';
	}

	#failed(error: unknown): void {
		const message = this.#host.describe(error);
		this.problem = message;
		announce(message, { assertive: true });
	}
}

/** The window's one term list. Connected to the session in `app.svelte.ts`. */
export const terms = new TermsViewModel();
