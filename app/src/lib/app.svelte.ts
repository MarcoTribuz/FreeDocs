import {
	type Capabilities,
	type Inspection,
	type RenderedPage,
	renderPage,
	type Progress,
	type Stage,
	type ScrubOptions,
	type ScrubResult,
	type Term,
	MISSING_DEPENDENCY,
	NEEDS_OCR,
	UNSUPPORTED_FORMAT,
	forget as forgetExtractions,
	inspect,
	onNotify,
	reviewModels,
	scrub,
	inspectText,
	preview,
	previewText
} from './engine';
import { announce } from './announce.svelte';
import { basename } from './format';
import { i18n } from './i18n/index.svelte';
import { resetReview } from './review.svelte';
import { placeholdersByFinding } from './placeholders';
import type { Mode, Step } from './steps';
import { checkModel, detectorSpec, onDownload, setupSeen } from './model.svelte';
import { offerSetup } from './setup';
import { platform } from './platform';
import { terms } from './vm/terms.svelte';
import { restore } from './vm/restore.svelte';
import { text } from './vm/text.svelte';
import { machine } from './vm/machine.svelte';
import { decisions, type DecisionsSnapshot } from './vm/decisions.svelte';

/**
 * The window's session: what the engine said, what the user picked, and the
 * actions that move between the two.
 *
 * Extracted from `+page.svelte`, which was doing this as well as layout,
 * presentation and copywriting in one 936-line file. Nothing here decides
 * anything about confidentiality — it collects spans and strings and sends
 * them, and the engine decides what happens to them. That constraint is the
 * reason this module can exist at all: there is no rule in it to duplicate.
 *
 * One `$state` object rather than a dozen exported variables, because a module
 * cannot export reassignable state — an importer would see the value as it was
 * at import time. Fields of a reactive object stay live, and they stay
 * bindable, which is what `bind:value={session.reviewHost}` needs.
 */
export { ORDER, type Mode, type Step } from './steps';

/**
 * What a paste goes by in the window: the engine's own name for it, used as the
 * one "file" of text mode so the review screen needs no second code path.
 * Every inspection, kept span and added value for the paste is keyed on it.
 */
export const PASTED = 'pasted.txt';

export const session = $state({
	mode: 'scrub' as Mode,
	/**
	 * Which of the three steps is showing.
	 *
	 * Reachability is *not* stored beside it: a step the user cannot be on cannot
	 * be the current one, and two sources for that fact is a window showing the
	 * review screen with nothing to review. The page derives it.
	 */
	step: 'file' as Step,
	/** Which document the review screen is looking at. */
	activePath: null as string | null,

	/**
	 * The engine's code for `problem`, when it had one.
	 *
	 * Held so the failure callout can offer the repair for a refused scan. It
	 * decides which controls appear, never what the message says.
	 */
	problemCode: null as number | null,

	files: [] as string[],
	inspections: {} as Record<string, Inspection>,
	/**
	 * What each finding of a document will become, for the "as the model will
	 * read it" view. Tied to the inspection object it was asked for: a decision
	 * re-inspects, which hands back a new object, and that is exactly when these
	 * are stale. Fetched only while that view is open.
	 */
	placeholders: {} as Record<string, { inspection: Inspection; byFinding: (string | null)[] }>,
	/** "Undo" after clearing the documents, while it is still offered. */
	undo: null as null | { count: number; files: string[]; restore: () => void },
	/** The path being read, or 'scrub' during a run, or null. */
	busy: null as string | null,
	progress: null as Progress | null,
	/**
	 * Which stage of one file is running. Cleared when the run ends, because a
	 * stale stage on screen is a claim that something is still happening.
	 */
	stage: null as Stage | null,
	results: [] as ScrubResult[],
	/**
	 * Where the last scrub wrote, so "write this file anyway" lands beside the
	 * copies the same run already produced rather than asking again.
	 */
	outputDir: null as string | null,
	problem: null as string | null,

	/**
	 * Countries switched *off*. Empty means every supported one, which is why
	 * this is a set of exclusions rather than inclusions: nothing selected has to
	 * mean "all", never "none".
	 */
	dropped: new Set<string>(),
	/** Prefilled from capabilities, because the default is the engine's to pick. */
	placeholderLanguage: '',
	minConfidence: 0.5,
	/** Empty means no review. Off by default: it is slow and changes nothing. */
	reviewModel: '',
	/**
	 * Where to look for Ollama, and what was found there.
	 *
	 * `models` is kept separate from `caps.review_models` rather than editing
	 * that in place: the capabilities are what the engine reported at startup,
	 * and overwriting them would lose the ability to tell "the default host has
	 * nothing" from "the host I typed has nothing".
	 */
	reviewHost: '',
	models: null as string[] | null,
	modelsProblem: null as string | null,
	modelsBusy: false,
	settingsOpen: false,

	/**
	 * Whether to also write an encrypted key file, and what opens it.
	 *
	 * Collected before the run, not after, because the engine writes the key file
	 * inside the `scrub` request — which is what keeps the mapping from ever
	 * crossing the pipe into this window.
	 *
	 * `keyPassphrase` and `keyConfirm` are cleared in a `finally` after every run.
	 * A secret that stays in memory because the run finished is a secret nobody
	 * decided to keep, and there is nowhere for it to be persisted to: no
	 * `localStorage`, unlike the theme and the locale.
	 */
	keyWanted: false,
	keyDir: null as string | null,
	keyPassphrase: '',
	keyConfirm: '',
	/** Where the engine put each key file, by document. Shown on the result step. */
	keyFiles: {} as Record<string, string>,

});

/** What the model dropdown offers: the typed host's answer, else the startup one. */
export function offeredModels(): string[] {
	return session.models ?? machine.caps?.review_models ?? [];
}

export function totalFindings(): number {
	return session.files.reduce(
		(sum, path) => sum + (session.inspections[path]?.findings.length ?? 0),
		0
	);
}

/** Counts per entity type, which is what a preview is actually for. */
export function summary(inspection: Inspection): [string, number, string][] {
	const counts = new Map<string, [number, string]>();
	for (const finding of inspection.findings) {
		const [count] = counts.get(finding.entity) ?? [0, finding.action];
		counts.set(finding.entity, [count + 1, finding.action]);
	}
	return [...counts.entries()]
		.map(([entity, [count, action]]) => [entity, count, action] as [string, number, string])
		.sort((a, b) => a[0].localeCompare(b[0]));
}

/**
 * The engine's message, with the window's sentence in front of it where one
 * helps.
 *
 * NEEDS_OCR is passed through untouched: that message already names the pages
 * and what to install, and a preamble in front of it would be the window
 * competing with an answer that is complete.
 */
export function describe(error: unknown): string {
	const code = (error as { code?: number | null })?.code ?? null;
	const message = error instanceof Error ? error.message : String(error);
	if (code === NEEDS_OCR) return message;
	if (code === UNSUPPORTED_FORMAT) return i18n.m.errorUnsupportedFormat({ message });
	if (code === MISSING_DEPENDENCY) return i18n.m.errorMissingComponent({ message });
	return message;
}

/**
 * A failure the user must not miss: said once, shown until it is replaced.
 *
 * The code is kept beside the message because one failure has a repair the window
 * can offer. A refused scan is the moment the user cares about OCR, and until now
 * that message was a dead end with the fix behind a disclosure on another screen.
 * `describe` still returns the engine's sentence untouched — the code decides
 * which controls appear beneath it, never what it says.
 */
function fail(message: string, code: number | null = null): void {
	session.problem = message;
	session.problemCode = code;
	announce(message, { assertive: true });
}

/** The engine's code for a failure, when it carried one. */
function codeOf(error: unknown): number | null {
	return (error as { code?: number | null })?.code ?? null;
}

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
				if (value.file !== session.progress?.file) {
					announce(
						i18n.m.progressFile({
							file: basename(value.file),
							index: value.index + 1,
							total: value.total
						})
					);
				}
				session.progress = value;
			},
			// Subscribed, and it had not been: the notification was emitted,
			// forwarded, typed, translated in four catalogues and rendered by the
			// page, with nothing on this line to receive it. `session.stage` was
			// written null twice and never anything else, so the inner bar had
			// never drawn. Nothing in the toolchain could see it - the field is
			// declared, written and read, and the catalogue check proves the keys
			// exist, not that anyone consumes them.
			stage: (value) => {
				session.stage = value;
			},
			ready: (value) => machine.adopt(value),
			download: onDownload
		})
	);

	try {
		await machine.loadCapabilities();
		// Before `refreshDiagnostics`, so the doctor is asked once and after the
		// adoption. The badge may paint "OCR missing" for a few milliseconds first;
		// that is honest — it is what the engine said at that moment.
		await machine.applyRememberedTesseract();
		applyRememberedTerms();
		await machine.loadEntities(session.placeholderLanguage);
		// After the entity list, which the first-run screen's example is drawn from.
		await checkModel(offerSetup(machine.caps, setupSeen()));
		await Promise.all([machine.refreshCoverage(), machine.refreshDiagnostics()]);
	} catch (error) {
		fail(describe(error), codeOf(error));
	}

	unsubscribes.push(
		await platform.onFilesDropped(addFiles)
	);

	return () => {
		for (const unsubscribe of unsubscribes) unsubscribe();
	};
}

/**
 * Take the engine's report, and seed the review host from it the first time.
 *
 * Seeded rather than defaulted here: the address Ollama listens on is the
 * engine's business, and a second copy in the window is a second thing to be
 * wrong. Only when the field is untouched, so a re-announced `ready` cannot
 * discard what the user typed.
 */
function adoptedCaps(value: Capabilities, first: boolean): void {
	if (!session.reviewHost) session.reviewHost = value.review_host;
	if (!session.placeholderLanguage) session.placeholderLanguage = value.placeholder_language;
	/*
	 * Open when there is a choice to make.
	 *
	 * Seeded once from the startup report rather than bound to it: expanding a
	 * panel the user has just collapsed is worse than the click it saves. Closed
	 * when Ollama has nothing, because an empty control is a distraction, and the
	 * label stays visible either way — being invisible was the original
	 * complaint.
	 */
	if (first) session.settingsOpen = value.review_models.length > 0;
}

/**
 * Change the placeholder language, and re-ask what it writes.
 *
 * The example placeholders come from the engine, composed by the allocator that
 * writes the document. Deriving them here from the locale code would be the
 * window inventing the wording, which is the one thing the placeholder table is
 * for.
 */
export async function setPlaceholderLanguage(locale: string): Promise<void> {
	session.placeholderLanguage = locale;
	try {
		await machine.loadEntities(locale);
	} catch (error) {
		fail(describe(error), codeOf(error));
	}
}

/** Ask a specific Ollama what it has, and say so where the host was typed. */
export async function refreshModels(): Promise<void> {
	session.modelsBusy = true;
	session.modelsProblem = null;
	try {
		const found = (await reviewModels(session.reviewHost)).models;
		session.models = found;
		// A model the new host does not have would otherwise stay selected and
		// fail at scrub time, pointing at the wrong thing entirely.
		if (session.reviewModel && !found.includes(session.reviewModel)) session.reviewModel = '';
	} catch (error) {
		session.models = [];
		session.modelsProblem = describe(error);
	} finally {
		session.modelsBusy = false;
	}
}

/** The typed host's answer is about that host, so a new host invalidates it. */
export function forgetModels(): void {
	session.models = null;
	session.modelsProblem = null;
}

export function addFiles(paths: string[]): void {
	// New documents close the undo window: restoring the old list over them
	// would drop what was just added.
	finishUndo();
	// Text mode borrows `files` for its one paste; a file dropped on the window
	// there would join a list that is not a batch. Ignored rather than switching
	// mode under the person's hands.
	if (session.mode === 'text') return;
	session.files = [...new Set([...session.files, ...paths])];
	// Reviewing is the default, not a gate: the user lands on the preview and can
	// scrub straight from it. Nobody is made to read anything.
	if (!session.activePath) select(paths[0] ?? null);
	if (paths.length) session.step = 'review';
	for (const path of paths) void loadInspection(path);
}

/** Show one document in the review pane, dropping the previous selection. */
export function select(path: string | null): void {
	session.activePath = path;
	resetReview();
}

export function removeFile(path: string): void {
	session.files = session.files.filter((item) => item !== path);
	delete session.inspections[path];
	delete session.placeholders[path];
	// And in the engine, which is holding the extracted text — a superset of the
	// findings, since it contains whatever no layer detected. The window dropping
	// its copy while the sidecar keeps one is half a tidy-up.
	forgetExtractions([path]);
	decisions.forget(path);
	if (session.activePath === path) select(session.files[0] ?? null);
	if (!session.files.length) session.step = 'file';
}

/** How long "Undo" is offered after the documents are cleared. */
const UNDO_MS = 8000;
let undoTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * Drop every document and every decision about them, with a moment to take it
 * back.
 *
 * One click used to throw away a whole review — every kept occurrence, every
 * value added by hand — with no confirmation and no way back. Now the window
 * clears at once and offers Undo for a few seconds; the engine is told to
 * forget the extracted text when that time is up rather than immediately,
 * because Undo has to have something to come back to without re-reading
 * (and, for a scan, re-OCRing) every file. Secrets are not part of the undo:
 * they are forgotten now, as before.
 */
export function clearFiles(): void {
	finishUndo();
	const snapshot = {
		files: session.files,
		inspections: session.inspections,
		placeholders: session.placeholders,
		results: session.results,
		outputDir: session.outputDir,
		keyFiles: session.keyFiles,
		activePath: session.activePath,
		step: session.step
	};
	session.files = [];
	session.inspections = {};
	const decided = decisions.snapshot();
	session.placeholders = {};
	decisions.reset();
	session.results = [];
	session.outputDir = null;
	session.keyFiles = {};
	select(null);
	session.step = 'file';
	forgetSecrets();
	if (!snapshot.files.length) return;
	session.undo = {
		count: snapshot.files.length,
		restore: () => {
			Object.assign(session, snapshot);
			decisions.restore(decided);
			session.undo = null;
			clearTimeout(undoTimer);
		},
		files: snapshot.files
	};
	undoTimer = setTimeout(finishUndo, UNDO_MS);
}

/** The undo window closed: now the engine may let go of the extractions. */
function finishUndo(): void {
	clearTimeout(undoTimer);
	if (session.undo) forgetExtractions(session.undo.files);
	session.undo = null;
}

export function goTo(step: Step): void {
	session.step = step;
}

/**
 * Change direction, and land on the first step of the new mode.
 *
 * Not `goTo('file')` plus a flag: `step` is shared between the modes, and
 * arriving in restore mode on a step that mode has never had is exactly the
 * "showing Review with nothing to review" failure the derived reachability rule
 * exists to prevent.
 */
export function setMode(mode: Mode): void {
	if (session.mode === mode) return;
	finishUndo();
	if (session.mode === 'text') {
		text.end();
		unstashFiles();
	}
	if (mode === 'text') stashFiles();
	session.mode = mode;
	session.step = 'file';
	session.problem = null;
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
 * screen. Borrowing is what lets the paste reuse `ReviewStep` unchanged - it
 * reads `files`, `activePath` and `inspections` - and setting aside rather than
 * clearing is what keeps a batch the person loaded from vanishing because they
 * pasted a paragraph in between. Module state, not `session`: nothing renders it.
 */
type Stash = Pick<typeof session, 'files' | 'inspections' | 'activePath' | 'results'> & {
	decided: DecisionsSnapshot;
};
let stashed: Stash | null = null;

function clearReview(): void {
	session.files = [];
	session.inspections = {};
	decisions.clear();
	session.results = [];
	select(null);
}

function stashFiles(): void {
	stashed = {
		files: session.files,
		inspections: session.inspections,
		decided: decisions.snapshot(),
		activePath: session.activePath,
		results: session.results
	};
	clearReview();
}

function unstashFiles(): void {
	clearReview();
	if (!stashed) return;
	const { activePath, decided, ...rest } = stashed;
	Object.assign(session, rest);
	decisions.restore(decided);
	select(activePath);
	stashed = null;
}

/**
 * Every single-call passphrase this window is holding, gone. Called on every exit
 * path. The term list's is not one of them: it lives as long as the unlock, and
 * `terms.lock()` is what ends it.
 */
function forgetSecrets(): void {
	session.keyPassphrase = '';
	session.keyConfirm = '';
	restore.forget();
}

/** Whether the key-file controls can do anything, which is the engine's answer. */
export function keyFileAvailable(): boolean {
	return machine.caps?.mapping_available ?? false;
}

/**
 * What is still missing before a key file can be written.
 *
 * Returned as a key rather than a sentence so the screen translates it: these are
 * the window's own preconditions, not the engine's prose. Null means ready.
 */
export function keyFileBlocker(): 'directory' | 'passphrase' | 'mismatch' | null {
	if (!session.keyWanted) return null;
	if (!session.keyDir) return 'directory';
	if (session.keyPassphrase.length < passphraseMinimum()) return 'passphrase';
	if (session.keyPassphrase !== session.keyConfirm) return 'mismatch';
	return null;
}

/**
 * The engine's floor, asked for rather than restated.
 *
 * This was `const MIN_PASSPHRASE = 8`, and it was the one rule this window held.
 * Raising the floor in `core/mapping.py` left the window still accepting eight
 * characters: the engine refused inside the `scrub` request and the failure
 * arrived after the scrubbed copies were written. Published by `capabilities` the
 * way `preview_max_characters` is, for the same reason.
 *
 * `Infinity` with no answer yet is deliberate, and it is not a second copy of the
 * rule: it leaves the button disabled rather than promising a run the engine
 * would refuse. It is unreachable in practice - the passphrase field lives behind
 * `keyFileAvailable()`, which is false until capabilities arrive.
 */
export function passphraseMinimum(): number {
	return machine.passphraseMinimum;
}

export async function pickKeyDirectory(): Promise<void> {
	const chosen = await platform.choose({
		directory: true,
		multiple: false,
		title: i18n.m.chooseKeyDirectory()
	});
	if (!chosen || Array.isArray(chosen)) return;
	session.keyDir = chosen;
}

/**
 * Show a written file in its folder.
 *
 * An action rather than a platform call from the screen, so the screens reach
 * the operating system only through the session (frontend-mvvm.md, step 1).
 */
export function openFolder(path: string): void {
	void platform.revealInFolder(path);
}

export async function pickFiles(): Promise<void> {
	const chosen = await platform.choose({ multiple: true, directory: false });
	if (!chosen) return;
	addFiles(Array.isArray(chosen) ? chosen : [chosen]);
}

export async function loadInspection(path: string): Promise<void> {
	session.busy = path;
	session.problem = null;
	try {
		const options = {
			...inspectionOptions(path),
			// The review pane renders the document, so it asks for it. Opt-in on the
			// wire because this text contains the confidential values no layer
			// detected, which is more than the findings alone.
			includeText: true
		};
		// A paste is the one "file" of text mode, and it has no path on disk.
		const inspection =
			session.mode === 'text' && path === PASTED
				? await inspectText(text.pasted, options)
				: await inspect(path, options);
		session.inspections[path] = inspection;
		// Nothing here moves focus, so without this the result of a decision is
		// silent: the table simply has a different number of rows.
		announce(
			i18n.m.announceValuesFound({
				file: basename(path),
				count: inspection.findings.length
			})
		);
	} catch (error) {
		fail(i18n.m.errorInFile({ file: basename(path), message: describe(error) }), codeOf(error));
	} finally {
		session.busy = null;
		session.stage = null;
	}
}

/**
 * The options an inspection of one document is asked with, shared by `inspect`
 * and `preview` so the placeholders shown belong to the findings shown.
 */
function inspectionOptions(path: string): ScrubOptions {
	return {
		...decisions.optionsFor(path),
		minConfidence: session.minConfidence,
		countries: activeCountries(),
		// Checksums only while the model is missing; see `detectorSpec`.
		detectors: detectorSpec(),
		useTerms: terms.inUse,
		placeholderLanguage: session.placeholderLanguage
	};
}

/**
 * Ask the engine what each finding of the document showing will become.
 *
 * Quiet on failure: the view falls back to the values as they stand, which is
 * what it shows while waiting anyway, and an error box over a view that is a
 * convenience would be louder than the problem.
 */
/**
 * One drawn page of a PDF with its findings outlined. The spans are the
 * engine's own offsets from `inspection.findings`, never a rendering copy.
 */
export async function loadPage(
	path: string,
	page: number,
	spans: [number, number][],
	scale: number
): Promise<RenderedPage> {
	try {
		return await renderPage(path, page, spans, scale, inspectionOptions(path));
	} finally {
		// A page drawn from a file the cache no longer holds is read again, and
		// that reading reports its stages; see `loadPlaceholders`.
		session.stage = null;
	}
}

export async function loadPlaceholders(path: string): Promise<void> {
	const inspection = session.inspections[path];
	if (!inspection || session.placeholders[path]?.inspection === inspection) return;
	try {
		const options = inspectionOptions(path);
		const answer =
			session.mode === 'text' && path === PASTED
				? await previewText(text.pasted, options)
				: await preview(path, options);
		// Another decision may have re-inspected while this was in flight.
		if (session.inspections[path] !== inspection) return;
		session.placeholders[path] = {
			inspection,
			byFinding: placeholdersByFinding(inspection.findings, answer.placeholders)
		};
	} catch {
		// See above: the values stay as they stand.
	} finally {
		// The preview re-reads the file, and the engine reports its stages like
		// any other run; nothing cleared them here, so the bar stayed on screen
		// at "step 3 of 3" long after the answer arrived.
		session.stage = null;
	}
}

export async function reinspectAll(): Promise<void> {
	for (const path of session.files) await loadInspection(path);
}


/** The threshold changed: re-inspect, and re-ask what it silenced. */
export function applyConfidence(): void {
	void machine.refreshCoverage();
	void reinspectAll();
}

/**
 * Undefined when nothing is switched off, so the engine hears no opinion and
 * uses every country. Sending the full list would mean the same thing, but it
 * would also make the request claim a choice nobody made.
 */
export function activeCountries(): string[] | undefined {
	if (!machine.caps || session.dropped.size === 0) return undefined;
	return machine.caps.countries.filter((code) => !session.dropped.has(code));
}

export function toggleCountry(code: string): void {
	const next = new Set(session.dropped);
	if (next.has(code)) next.delete(code);
	else next.add(code);
	// Never all of them: an empty selection is refused by the engine, and it
	// would mean scrubbing with the whole checksum layer switched off.
	if (machine.caps && next.size === machine.caps.countries.length) return;
	session.dropped = next;
	void machine.refreshCoverage();
	void reinspectAll();
}

/**
 * Everything a scrub request carries besides the paths and the folder, in one
 * place so that "write this file anyway" asks for exactly what the run it
 * follows asked for - one option differing would make the two copies disagree.
 */
function scrubOptions(paths: string[], allowLeaks = false): ScrubOptions {
	return {
		// Every file's decisions in one request, each carrying its own path.
		...decisions.optionsForAll(paths),
		minConfidence: session.minConfidence,
		countries: activeCountries(),
		detectors: detectorSpec(),
		placeholderLanguage: session.placeholderLanguage,
		review: session.reviewModel || null,
		reviewHost: session.reviewHost,
		// Both or neither, which `toParams` enforces: the engine refuses a key
		// file with no passphrase rather than quietly writing nothing.
		map: session.keyWanted ? session.keyDir : null,
		mapPassphrase: session.keyWanted ? session.keyPassphrase : null,
		useTerms: terms.inUse,
		allowLeaks
	};
}


/**
 * Why "write this file anyway" cannot run, or null. The key-file passphrase is
 * forgotten when a scrub ends, deliberately, and writing without the key file
 * the run asked for would be a different run than the one the user chose.
 */
export function writeAnywayBlocker(): 'passphrase' | null {
	if (session.keyWanted && !session.keyPassphrase) return 'passphrase';
	return null;
}

/**
 * Re-run one refused file with `allow_leaks`, into the folder the run used.
 *
 * Only that file, and only on request: the engine still verifies, the result
 * says what is left, and the window marks it "Not verified". Nothing about the
 * default changes - a scrub that finds a survivor still writes nothing.
 */
export async function writeAnyway(path: string): Promise<void> {
	await rerunOne(path, true);
}

/**
 * The refused screen's way forward: remove every value verification found left,
 * everywhere in that document, and scrub that one file again into the same
 * folder. The same two actions the screen already offered one value at a time
 * ("Remove everywhere", then a new run), done together because a refusal with
 * two survivors meant three clicks and a folder dialog to reach the obvious
 * next state. The engine decides what the values match and verifies the new
 * output; a survivor still writes nothing.
 */
export async function removeSurvivorsAndRerun(
	path: string,
	items: { value: string; entity: string }[]
): Promise<void> {
	if (!session.outputDir || writeAnywayBlocker()) return;
	decisions.queueSurvivors(path, items);
	// The preview has to agree with the run, so the review shows the new values
	// if the person goes back to it.
	await loadInspection(path);
	await rerunOne(path, false);
}

/** Scrub one file of the last run again, into the folder that run used. */
async function rerunOne(path: string, allowLeaks: boolean): Promise<void> {
	if (!session.outputDir || writeAnywayBlocker()) return;
	session.busy = 'scrub';
	try {
		const [result] = (
			await scrub([path], session.outputDir, scrubOptions([path], allowLeaks))
		).results;
		session.results = session.results.map((existing) =>
			existing.path === path ? result : existing
		);
		if (result.key_file) session.keyFiles = { ...session.keyFiles, [path]: result.key_file };
	} catch (error) {
		fail(describe(error), codeOf(error));
	} finally {
		session.busy = null;
		session.progress = null;
		session.stage = null;
		forgetSecrets();
	}
}

export async function runScrub(): Promise<void> {
	if (session.mode === 'text') return text.scrub();
	const target = await platform.choose({
		directory: true,
		multiple: false,
		title: i18n.m.chooseOutputDirectory()
	});
	if (!target || Array.isArray(target)) return;

	session.busy = 'scrub';
	session.problem = null;
	session.results = [];
	session.outputDir = target;
	try {
		session.results = (await scrub(session.files, target, scrubOptions(session.files))).results;

		// Where each key went, collected here so the result screen has one place to
		// read it from rather than reaching into each result.
		session.keyFiles = Object.fromEntries(
			session.results
				.filter((result) => result.key_file)
				.map((result) => [result.path, result.key_file as string])
		);
		session.step = 'result';
		const failed = session.results.filter((result) => !result.ok).length;
		announce(
			failed === 0
				? i18n.m.announceFinished({ files: session.results.length })
				: i18n.m.announceFinishedWithFailures({
						failed,
						files: session.results.length
					}),
			{ assertive: failed > 0 }
		);
	} catch (error) {
		fail(describe(error), codeOf(error));
	} finally {
		session.busy = null;
		session.progress = null;
		session.stage = null;
		// The passphrase existed for this request. Emptying the fields after a
		// successful scrub is deliberate: the next run is a new decision.
		forgetSecrets();
	}
}

// ---- the term list ----------------------------------------------------------

/**
 * The scope switch is the session's; the remembered list path is the term list
 * view model's (`vm/terms.svelte.ts`), which validates nothing here either.
 */
function applyRememberedTerms(): void {
	decisions.remember();
	terms.remember();
}

// ---- pasted text ------------------------------------------------------------

/** "New text": start over on an empty paste, in the same mode. */
export function newText(): void {
	text.end();
	clearReview();
	session.step = 'file';
}

// The term list's view model reads the session through this, and only this:
// the dependency points one way, so the session can import the view model.
terms.attach({
	available: () => machine.caps?.terms_available ?? false,
	passphraseMinimum,
	hasDocuments: () => session.files.length > 0,
	reinspectAll,
	sendValuesToList: () => decisions.setAddScope('list'),
	describe
});

restore.attach({
	begin: () => {
		session.busy = 'restore';
		session.problem = null;
	},
	end: () => {
		session.busy = null;
		session.stage = null;
	},
	fail: (error) => fail(describe(error), codeOf(error)),
	showResult: () => {
		session.step = 'result';
	},
	backToStart: () => {
		session.step = 'file';
	},
	forgetSecrets
});

text.attach({
	maxCharacters: () => machine.caps?.text_max_characters,
	startReview: async () => {
		decisions.reset();
		session.files = [PASTED];
		select(PASTED);
		session.step = 'review';
		await loadInspection(PASTED);
	},
	// Built here rather than with scrubOptions(): that one adds the scrub's key
	// file from `keyWanted`, and a text decides its key file from its own choice.
	options: () => ({
		...decisions.optionsFor(PASTED),
		minConfidence: session.minConfidence,
		countries: activeCountries(),
		detectors: detectorSpec(),
		placeholderLanguage: session.placeholderLanguage,
		review: session.reviewModel || null,
		reviewHost: session.reviewHost,
		useTerms: terms.inUse
	}),
	keyFile: () => ({ dir: session.keyDir, passphrase: session.keyPassphrase }),
	keyFileBlocker,
	wantKeyFile: (wanted) => {
		session.keyWanted = wanted;
	},
	begin: (kind) => {
		session.busy = kind;
		session.problem = null;
	},
	end: () => {
		session.busy = null;
		session.stage = null;
	},
	fail: (error) => fail(describe(error), codeOf(error)),
	showResult: () => {
		session.step = 'result';
	},
	forgetSecrets
});

machine.attach({
	countries: activeCountries,
	minConfidence: () => session.minConfidence,
	reviewHost: () => session.reviewHost,
	adopted: adoptedCaps,
	fail: (error) => fail(describe(error), codeOf(error)),
	describe,
	// A NEEDS_OCR failure from before OCR arrived is stale. That staleness is
	// window state, not an engine judgement, so clearing it is a control and
	// not a rule.
	ocrArrived: () => {
		if (session.problemCode === NEEDS_OCR) {
			session.problem = null;
			session.problemCode = null;
		}
	}
});

decisions.attach({
	reload: loadInspection,
	reinspectAll,
	files: () => session.files,
	mode: () => session.mode
});
