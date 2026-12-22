import { forget as forgetExtractions, onNotify } from './engine';
import { announce } from './announce.svelte';
import { describe } from './errors';
import { basename } from './format';
import { i18n } from './i18n/index.svelte';
import { checkModel, onDownload, setupSeen } from './model.svelte';
import { offerSetup } from './setup';
import { platform } from './platform';
import type { Mode } from './steps';
import { decisions, type DecisionsSnapshot } from './vm/decisions.svelte';
import { documents, PASTED } from './vm/documents.svelte';
import { machine } from './vm/machine.svelte';
import { options } from './vm/options.svelte';
import { restore } from './vm/restore.svelte';
import { run } from './vm/run.svelte';
import { terms } from './vm/terms.svelte';
import { text } from './vm/text.svelte';
import { wizard } from './vm/wizard.svelte';

/**
 * What is left of the session: starting the engine conversation, the actions
 * that cross view models, and the wiring between them.
 *
 * The state lives in `lib/vm/` (docs/plans/frontend-mvvm.md). What stays here
 * is what no one view model owns: clearing the documents with Undo touches the
 * batch, the decisions, the run and the step; changing mode touches the paste,
 * the stashed batch, the secrets and the term list. Nothing here decides
 * anything about confidentiality - it collects spans and strings and sends
 * them, and the engine decides what happens to them.
 */
export { ORDER, type Mode, type Step } from './steps';

/**
 * Start the engine conversation and the drag-and-drop subscription.
 *
 * Returns the teardown rather than registering it, because an async function
 * cannot hand Svelte a cleanup callback: both subscriptions are set up after an
 * await, so `onMount` has already returned by the time they exist.
 */
export async function start(): Promise<() => void> {
	const unsubscribes: (() => void)[] = [];

	if (!(await machine.connect())) return () => {};

	unsubscribes.push(
		await onNotify({
			progress: (value) => {
				// Announced per file, which is what the engine reports. Announcing
				// anything finer would be inventing a number it does not have.
				if (value.file !== wizard.progress?.file) {
					announce(
						i18n.m.progressFile({
							file: basename(value.file),
							index: value.index + 1,
							total: value.total
						})
					);
				}
				wizard.progress = value;
			},
			// Subscribed, and it had not been: the notification was emitted,
			// forwarded, typed, translated in four catalogues and rendered by the
			// page, with nothing on this line to receive it, so the inner bar had
			// never drawn. Nothing in the toolchain could see it - the field is
			// declared, written and read, and the catalogue check proves the keys
			// exist, not that anyone consumes them.
			stage: (value) => {
				wizard.stage = value;
			},
			ready: (value) => machine.adopt(value),
			download: onDownload
		})
	);

	try {
		await machine.loadCapabilities();
		// Before `refreshDiagnostics`, so the doctor is asked once and after the
		// adoption. The badge may paint "OCR missing" for a few milliseconds first;
		// that is honest - it is what the engine said at that moment.
		await machine.applyRememberedTesseract();
		// The scope switch is the decisions'; the remembered list path is the term
		// list's, which validates nothing here either.
		decisions.remember();
		terms.remember();
		await machine.loadEntities(options.placeholderLanguage);
		// After the entity list, which the first-run screen's example is drawn from.
		await checkModel(offerSetup(machine.caps, setupSeen()));
		await Promise.all([machine.refreshCoverage(), machine.refreshDiagnostics()]);
	} catch (error) {
		wizard.failWith(error);
	}

	unsubscribes.push(await platform.onFilesDropped(addFiles));

	return () => {
		for (const unsubscribe of unsubscribes) unsubscribe();
	};
}

// ---- the documents ------------------------------------------------------------

export function addFiles(paths: string[]): void {
	// New documents close the undo window: restoring the old list over them
	// would drop what was just added.
	finishUndo();
	// Text mode borrows `files` for its one paste; a file dropped on the window
	// there would join a list that is not a batch. Ignored rather than switching
	// mode under the person's hands.
	if (wizard.mode === 'text') return;
	// Reviewing is the default, not a gate: the person lands on the preview and
	// can scrub straight from it. Nobody is made to read anything.
	documents.add(paths);
	if (paths.length) wizard.goTo('review');
}

export async function pickFiles(): Promise<void> {
	const chosen = await platform.choose({ multiple: true, directory: false });
	if (!chosen) return;
	addFiles(Array.isArray(chosen) ? chosen : [chosen]);
}

export function removeFile(path: string): void {
	documents.remove(path);
	if (!documents.files.length) wizard.goTo('file');
}

/** How long "Undo" is offered after the documents are cleared. */
const UNDO_MS = 8000;
let undoTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * Drop every document and every decision about them, with a moment to take it
 * back.
 *
 * One click used to throw away a whole review - every kept occurrence, every
 * value added by hand - with no confirmation and no way back. Now the window
 * clears at once and offers Undo for a few seconds; the engine is told to
 * forget the extracted text when that time is up rather than immediately,
 * because Undo has to have something to come back to without re-reading
 * (and, for a scan, re-OCRing) every file. Secrets are not part of the undo:
 * they are forgotten now, as before.
 */
export function clearFiles(): void {
	finishUndo();
	const snapshot = {
		files: documents.files,
		inspections: documents.inspections,
		placeholders: documents.placeholders,
		activePath: documents.activePath,
		step: wizard.step,
		decided: decisions.snapshot(),
		ran: run.snapshot()
	};
	documents.files = [];
	documents.inspections = {};
	documents.placeholders = {};
	decisions.reset();
	run.clear();
	documents.select(null);
	wizard.goTo('file');
	forgetSecrets();
	if (!snapshot.files.length) return;
	documents.undo = {
		count: snapshot.files.length,
		restore: () => {
			documents.files = snapshot.files;
			documents.inspections = snapshot.inspections;
			documents.placeholders = snapshot.placeholders;
			documents.activePath = snapshot.activePath;
			wizard.step = snapshot.step;
			decisions.restore(snapshot.decided);
			run.restore(snapshot.ran);
			documents.undo = null;
			clearTimeout(undoTimer);
		},
		files: snapshot.files
	};
	undoTimer = setTimeout(finishUndo, UNDO_MS);
}

/** The undo window closed: now the engine may let go of the extractions. */
function finishUndo(): void {
	clearTimeout(undoTimer);
	if (documents.undo) forgetExtractions(documents.undo.files);
	documents.undo = null;
}

/**
 * Show a written file in its folder. An action rather than a platform call from
 * the screen, so the screens reach the operating system only through here
 * (frontend-mvvm.md, step 1).
 */
export function openFolder(path: string): void {
	void platform.revealInFolder(path);
}

// ---- modes ------------------------------------------------------------------

/**
 * Change direction, and land on the first step of the new mode.
 *
 * Not `goTo('file')` plus a flag: `step` is shared between the modes, and
 * arriving in restore mode on a step that mode has never had is exactly the
 * "showing Review with nothing to review" failure the derived reachability rule
 * exists to prevent.
 */
export function setMode(mode: Mode): void {
	if (wizard.mode === mode) return;
	finishUndo();
	if (wizard.mode === 'text') {
		text.end();
		unstashFiles();
	}
	if (mode === 'text') stashFiles();
	wizard.mode = mode;
	wizard.step = 'file';
	wizard.problem = null;
	// Nothing from the scrub direction is reachable from the restore one, so
	// whatever the engine is still holding for it is being held for nobody.
	forgetExtractions();
	// The two directions do not share a secret. Leaving one mode's passphrase in
	// memory while the other is on screen is a secret nobody decided to keep.
	forgetSecrets();
	// Restoring uses no term list, so the list is locked on the way in rather
	// than merely forgotten: an unlocked list with no passphrase in the window is
	// a list that can be read and not saved. Text mode uses it, so it stays.
	if (mode === 'restore') void terms.lock();
}

/**
 * The scrub mode's documents, set aside while text mode borrows the review
 * screen. Borrowing is what lets the paste reuse `ReviewStep` unchanged, and
 * setting aside rather than clearing is what keeps a batch the person loaded
 * from vanishing because they pasted a paragraph in between. Module state:
 * nothing renders it.
 */
interface Stash {
	files: string[];
	inspections: typeof documents.inspections;
	activePath: string | null;
	results: typeof run.results;
	decided: DecisionsSnapshot;
}
let stashed: Stash | null = null;

function clearReview(): void {
	documents.files = [];
	documents.inspections = {};
	decisions.clear();
	run.results = [];
	documents.select(null);
}

function stashFiles(): void {
	stashed = {
		files: documents.files,
		inspections: documents.inspections,
		activePath: documents.activePath,
		results: run.results,
		decided: decisions.snapshot()
	};
	clearReview();
}

function unstashFiles(): void {
	clearReview();
	if (!stashed) return;
	documents.files = stashed.files;
	documents.inspections = stashed.inspections;
	run.results = stashed.results;
	decisions.restore(stashed.decided);
	documents.select(stashed.activePath);
	stashed = null;
}

/**
 * Every single-call passphrase this window is holding, gone. Called on every exit
 * path. The term list's is not one of them: it lives as long as the unlock, and
 * `terms.lock()` is what ends it.
 */
function forgetSecrets(): void {
	run.forget();
	restore.forget();
}

/** Scrub what is open: the batch, or in text mode the paste. */
export async function runScrub(): Promise<void> {
	if (wizard.mode === 'text') return text.scrub();
	await run.scrub();
}

/** "New text": start over on an empty paste, in the same mode. */
export function newText(): void {
	text.end();
	clearReview();
	wizard.goTo('file');
}

// ---- wiring -----------------------------------------------------------------
// Each view model reads the others it may not import through its host, so the
// dependencies point one way: this module imports them, never the reverse.

terms.attach({
	available: () => machine.caps?.terms_available ?? false,
	passphraseMinimum: () => machine.passphraseMinimum,
	hasDocuments: () => documents.files.length > 0,
	reinspectAll: () => documents.reinspectAll(),
	sendValuesToList: () => decisions.setAddScope('list'),
	describe
});

restore.attach({
	begin: () => wizard.begin('restore'),
	end: () => wizard.end(),
	fail: (error) => wizard.failWith(error),
	showResult: () => wizard.goTo('result'),
	backToStart: () => wizard.goTo('file'),
	forgetSecrets
});

text.attach({
	maxCharacters: () => machine.caps?.text_max_characters,
	startReview: async () => {
		documents.openPaste();
		wizard.goTo('review');
		await documents.loadInspection(PASTED);
	},
	// Built here rather than with run.optionsFor(): that one adds the scrub's key
	// file from `keyWanted`, and a text decides its key file from its own choice.
	options: () => ({
		...decisions.optionsFor(PASTED),
		...options.detection,
		...options.review,
		useTerms: terms.inUse
	}),
	keyFile: () => ({ dir: run.keyDir, passphrase: run.keyPassphrase }),
	keyFileBlocker: () => run.keyFileBlocker,
	wantKeyFile: (wanted) => run.setKeyWanted(wanted),
	begin: (kind) => wizard.begin(kind),
	end: () => wizard.end(),
	fail: (error) => wizard.failWith(error),
	showResult: () => wizard.goTo('result'),
	forgetSecrets
});

machine.attach({
	countries: () => options.countries,
	minConfidence: () => options.minConfidence,
	reviewHost: () => options.reviewHost,
	adopted: (caps, first) => options.adopt(caps, first),
	fail: (error) => wizard.failWith(error),
	describe,
	ocrArrived: () => wizard.clearStaleOcr()
});

options.attach({
	reinspectAll: () => documents.reinspectAll(),
	fail: (error) => wizard.failWith(error),
	describe
});

decisions.attach({
	reload: (path) => documents.loadInspection(path),
	reinspectAll: () => documents.reinspectAll(),
	files: () => documents.files,
	mode: () => wizard.mode
});

run.attach({ forgetSecrets });
