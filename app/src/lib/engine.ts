/**
 * The frontend's view of the engine.
 *
 * Every judgement about what is confidential, what gets removed and what the user
 * is warned about lives in the Python engine. This file only carries messages, and
 * deliberately holds no rules of its own: two places deciding what an IBAN looks
 * like is two answers that can disagree.
 */

import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';

/** Error codes the engine uses for "this file cannot be processed". */
export const UNSUPPORTED_FORMAT = 1;
export const NEEDS_OCR = 2;
export const LEAK_DETECTED = 3;
export const MISSING_DEPENDENCY = 4;
/**
 * A restore that wrote its file and did not finish. Deliberately not a leak:
 * the output *is* there, with a placeholder still visible in it, which is the
 * opposite handling from a scrub that failed verification and wrote nothing.
 */
export const INCOMPLETE_RESTORE = 5;
/** The model download did not finish. The window offers "try again" on this one. */
export const MODEL_DOWNLOAD_FAILED = 9;

export interface Capabilities {
	version: string;
	formats: string[];
	detector_specs: string[];
	layers: string[];
	/** What this build cannot do. Rendered, never hidden. */
	limitations: string[];
	ocr_available: boolean;
	/**
	 * Why OCR is unavailable, naming which half is missing — the Tesseract binary
	 * or its language data. The engine has always sent this; the interface never
	 * declared it, so the window showed "not installed" and dropped the answer to
	 * the only question that follows.
	 */
	ocr_unavailable_reason: string | null;
	/**
	 * The exact line that would install Tesseract here, null while OCR works or
	 * when no package manager was found. Shown before anything runs, so nobody
	 * presses a button that executes something they could not read. Optional
	 * because a sidecar older than this field does not send it.
	 */
	ocr_install_command?: string | null;
	/**
	 * Whether `install_tesseract` would run that line. The engine's answer - true
	 * only for a package manager that needs no elevation (Homebrew) - so the
	 * window offers Install or Copy without knowing why.
	 */
	ocr_installable?: boolean;
	/**
	 * Whether the NER weights travel with this build or are fetched on first use.
	 * An enum, so it is translated rather than quoted, and never a path: a local
	 * filesystem path tells the window nothing it can act on. The window cannot
	 * work this out — it is a property of how the app was packaged.
	 */
	model_source: 'bundled' | 'hub';
	/** Countries whose identifiers this build knows. The engine's list, not ours. */
	countries: string[];
	/** Languages the placeholder stems come in, and the one used by default. */
	placeholder_languages: string[];
	placeholder_language: string;
	/** Local Ollama models available for the optional review. Empty when Ollama is absent. */
	review_models: string[];
	/** Where the engine looks for Ollama. Prefilled from here, never hardcoded here. */
	review_host: string;
	/**
	 * How much of a document the reviewer reads. The only thing that makes
	 * `Review.partial` explicable: without it the window can say "first part
	 * only" and not say what part.
	 */
	review_max_characters: number;
	/** How much extracted text `inspect` will send when asked for a preview. */
	preview_max_characters: number;
	/** What each detector spec covers, so a menu of them is not three opaque strings. */
	detector_spec_notes: Record<string, string>;
	caveats: string[];
	/**
	 * Whether this build can write and read a key file.
	 *
	 * Asked rather than assumed, and the control is disabled when it is false. The
	 * cipher is an optional extra, and a window that offered the option and then
	 * failed on the first attempt is the bug `ocr_unavailable_reason` exists to
	 * prevent, one feature over.
	 */
	mapping_available: boolean;
	mapping_unavailable_reason: string | null;
	/**
	 * The shortest passphrase the engine will accept for a key file.
	 *
	 * Read from here rather than declared in the window. It was a `const` in
	 * `app.svelte.ts`, which is the one rule this window held: raise the floor in
	 * `core/mapping.py` and the window went on accepting eight characters, the
	 * engine refused inside the `scrub` request, and the failure arrived after the
	 * scrubbed copies were on disk.
	 */
	passphrase_min_characters: number;
	/**
	 * What a *restore* does not do. A separate list from `caveats`: a restore's
	 * limits are not a scrub's, and one merged list would show a reader of either
	 * screen sentences that do not apply to what they are looking at.
	 */
	restore_caveats: string[];
	/**
	 * Whether this build can open a term list. The same cipher as the key file,
	 * published under its own name so the window need not know they share it.
	 */
	terms_available: boolean;
	terms_unavailable_reason: string | null;
	/** The engine's limits on a list and on one entry, so a refusal is not the first word. */
	terms_max_entries: number;
	term_min_characters: number;
	term_max_characters: number;
	/** The longest paste the engine accepts, in code points. Asked, never restated. */
	text_max_characters: number;
}

export interface Concern {
	kind: 'leftover' | 'quasi_identifier' | 'context' | string;
	/** From the *scrubbed* text, so showing it reveals nothing the output does not. */
	quote: string;
	why: string;
}

export interface Review {
	model: string;
	/** False when the review could not run. Not the same as finding nothing. */
	ran: boolean;
	unavailable: string | null;
	/** The document was longer than the reviewer reads, so this covers its start. */
	partial: boolean;
	summary: string;
	concerns: Concern[];
}

export interface Finding {
	start: number;
	end: number;
	entity: string;
	action: 'redact' | 'surrogate' | 'report' | 'keep';
	confidence: number;
	detector: string;
	/**
	 * Which layer claimed it: `L1` a checksum, `L2` the model, `H` you.
	 *
	 * The engine's own answer. The window used to derive this by string-matching
	 * the detector name, which was the app holding a rule about the engine's
	 * naming.
	 */
	layer: string;
	/** Lowercase ISO code for a country-issued identifier, null otherwise. */
	country: string | null;
	part: string;
	/** The matched value, so the preview can show what is about to go. */
	text: string;
}

/** A stretch of the extracted text that came from one page, sheet or slide. */
/**
 * A place in a document as a reader would name it. `kind` is a closed set the
 * window translates (`lib/readable.ts`); `number` is present only where the
 * format has one the reader can find — a PDF page, a slide, a sheet's tab — and
 * never for Word, which has no pages until Word lays the document out.
 */
export interface Region {
	kind: string;
	number: number | null;
}

/**
 * One typed value's effect on one document. `removed` is how many occurrences
 * it will replace; `present` false means the text does not contain it at all,
 * so 0 with `present` true means a longer value or a kept span covers it.
 * `first` is the engine's own offset (code points) of the first one.
 */
export interface RemovalUse {
	value: string;
	removed: number;
	first: number | null;
	present: boolean;
}

/** A term-list entry that matched here. Absent entries are named nowhere. */
export interface TermFound {
	value: string;
	entity: string;
	removed: number;
	/** Engine offset (code points) of the first occurrence. */
	first: number;
}

/** `ANCHOR_ROLES` in `formats/base.py`: closed, so the window translates it. */
export interface Role {
	role: string;
	start: number;
	end: number;
}

export interface Part {
	/** The engine's own name for it: `page:3`, a sheet's part path, a slide. */
	part: string;
	/** The same part in the reader's words. Absent from an older engine. */
	region?: Region;
	start: number;
	end: number;
}

export interface Inspection {
	path: string;
	format: string;
	/** The whole document's length, even when the preview below is truncated. */
	characters: number;
	warnings: string[];
	/**
	 * What would be dropped that is not text: metadata, a thumbnail, comments,
	 * tracked changes, a hidden sheet.
	 *
	 * The leak users do not expect, and the preview used to be silent about it —
	 * the terminal named it and the window learned of it only after a scrub. Each
	 * `detail` is a description and never a value, which is the engine's own rule
	 * for this type.
	 */
	hidden: HiddenItem[];
	findings: Finding[];
	/**
	 * The extracted text, present only when `includeText` was asked for.
	 *
	 * The same coordinate system as every `Finding.start`, which is what makes a
	 * highlight and a `KeptSpan` describe the same characters — with one caveat
	 * this file cannot fix: these are Python code-point offsets, and JavaScript
	 * string indices are UTF-16 code units. They differ once the document
	 * contains anything outside the BMP. Convert before slicing, and convert back
	 * before sending a span.
	 */
	text?: string;
	/** Where the text stops. A finding beyond it is still reported in full. */
	text_end?: number;
	text_truncated?: boolean;
	parts?: Part[];
	/**
	 * Stretches of the text that are not words on the page: a shape's name, alt
	 * text, a link's address, text read out of a picture. Code points, like
	 * `parts`. Absent from an older engine; body text is never listed.
	 */
	roles?: Role[];
	/**
	 * Aligned with `warnings`: for one that names a list of parts, the same
	 * sentence without the list (written by the engine) and the list. Null for
	 * the rest; absent from an older engine.
	 */
	warning_parts?: ({ brief: string; parts: string[] } | null)[];
	/** What each value the person typed did here. Values: never logged. */
	removals?: RemovalUse[];
	/** Term-list entries that removed something here, by their own spelling. */
	terms_found?: TermFound[];
	/** How many pages `render_page` can draw. Present only for a format that has them. */
	pages?: number;
	/** Present only when the term list was used. See `TermsUse`. */
	terms?: TermsUse;
}

/**
 * How much of the term list one document met. Counts, never values.
 *
 * `matched` counts entries that removed something. The ones that did not are
 * named nowhere, on purpose: a client register is mostly absent from any given
 * document, and listing its misses would write the register into every report.
 */
export interface TermsUse {
	loaded: number;
	matched: number;
}

export interface HiddenItem {
	part: string;
	kind: string;
	detail: string;
}

/**
 * Stage six, as a count.
 *
 * The output is re-opened, re-extracted with hidden parts included, and searched
 * for every value that was supposed to be gone. `passed` false means nothing was
 * written at all, so this is the one fact on the result screen worth its own
 * line: a nearly-clean file is more dangerous than an obviously dirty one,
 * because it gets sent.
 */
export interface Verification {
	passed: boolean;
	values_checked: number;
	/** Too short to search for without matching ordinary text. */
	values_too_short_to_check: number;
	/**
	 * `start`/`end` locate one occurrence in the source extraction, in code
	 * points: a position, never the value. `lib/leaks.ts` names the value from
	 * the preview's own findings.
	 */
	leaks: { entity: string; detector: string; occurrences: number; start?: number; end?: number }[];
	/** One-word prose values left inside longer words: reported, not a failure. */
	inside_longer_words?: { entity: string; detector: string; occurrences: number }[];
}

/** The machine-readable summary. Counts and positions, never values. */
export interface Report {
	source: string;
	format: string;
	source_characters: number;
	entities: Record<
		string,
		{ removed: number; reported: number; kept: number; countries?: string[] }
	>;
	totals: { removed: number; reported_only: number };
	hidden_content_removed: HiddenItem[];
	warnings: string[];
	/**
	 * How many requested removals matched nothing. A count, because each one is a
	 * value somebody named; the response's own `warnings` is where they are named.
	 */
	requested_values_not_found: number;
	verification: Verification;
	/**
	 * Whether a key file was written for this document. A boolean and not a path:
	 * this report may be attached to a ticket, and where the key lives is the one
	 * thing about it worth not writing down.
	 */
	key_file_written: boolean;
	/** Absent when no term list was used, so "not used" cannot read as "matched nothing". */
	terms?: TermsUse;
	caveats: string[];
}

/**
 * A removed one-word value still present inside longer words: `Acteurs` taken
 * out wherever it stood alone and left inside `facteurs`. Not a failure; said so
 * the reader can check the words.
 *
 * **Carries document text** — the value and the words — which is why it is on
 * the response and not in `report`: the report counts these and names nothing.
 */
export interface InsideWords {
	entity: string;
	value: string;
	detector: string;
	occurrences: number;
	words: { word: string; region: Region; occurrences: number }[];
}

export interface ScrubResult {
	path: string;
	ok: boolean;
	output?: string;
	removed?: number;
	flagged?: number;
	/** Engine prose, quoted. The inside-a-word facts are in `inside_words` instead. */
	warnings?: string[];
	inside_words?: InsideWords[];
	/**
	 * Placeholders in the key file that stood for a value written more than one
	 * way; a restore writes the first spelling. Zero without a key file.
	 */
	key_respelled?: number;
	hidden_removed?: HiddenItem[];
	/** Null when no review was requested. */
	review?: Review | null;
	/**
	 * Where the key file went, or null when none was asked for.
	 *
	 * The path is here and deliberately not in `report`: this response comes down a
	 * local pipe to the process that chose the location, while the report is a file
	 * that may travel.
	 */
	key_file?: string | null;
	report?: Report;
	error?: { code: number; message: string; data?: unknown };
}

/**
 * What `scrub_text` answers. `text` is absent on a failure - a leak above all -
 * because a nearly-clean paste gets sent exactly as a nearly-clean file does.
 */
export interface TextScrubResult {
	path: string;
	ok: boolean;
	text?: string;
	removed?: number;
	flagged?: number;
	warnings?: string[];
	inside_words?: InsideWords[];
	key_respelled?: number;
	review?: Review | null;
	/** The engine's name for the held mapping, or null when none was kept. */
	handle?: string | null;
	key_file?: string | null;
	report?: Report;
	error?: { code: number; message: string; data?: unknown };
}

/** One placeholder that was found in the returned document and replaced. */
export interface Restored {
	placeholder: string;
	entity: string;
	/** How many times it was found in the returned document. */
	occurrences: number;
	/**
	 * How many times the scrub replaced it in the original. A shortfall is not a
	 * failure — a model that summarised the document legitimately kept fewer — but
	 * it is what explains a surprising count.
	 */
	expected: number;
}

/**
 * What a restore did, and what it could not do.
 *
 * `ok: false` does *not* mean nothing was written. A scrub that fails
 * verification writes nothing, because a nearly-clean document gets sent; a
 * half-restored one is still the user's best artifact and its defect is visible
 * in it. So `output` is always a path.
 */
export interface RestoreResult {
	path: string;
	ok: boolean;
	output: string;
	format: string;
	restored: Restored[];
	/** In the key file, absent from the returned document. Usually text the model dropped. */
	not_present: string[];
	/**
	 * Placeholder-shaped tokens the key file does not know: a stem the model
	 * translated, a number it invented. Reported and left alone — matching them
	 * loosely is how somebody else's value lands in the document.
	 */
	unknown_placeholders: string[];
	/**
	 * The handler's own prose about compromises it had to make — and in *this*
	 * direction it can quote an original value: PyMuPDF's "does not fit the space
	 * its original occupied" names the text it dropped, which is the real value
	 * rather than a placeholder. Safe to render, for the same reason the review
	 * pane renders every value; **never log these, and never write them to a
	 * file.** The engine's own restore report deliberately carries a count instead.
	 */
	warnings: string[];
	/** Placeholders whose value was written more than one way in the source. */
	respelled?: number;
	problems: { placeholder: string; entity: string; kind: string }[];
	report?: Record<string, unknown>;
}

/** What `restore_text` answers: a restore without a file, carrying the text. */
export type TextRestoreResult = Omit<RestoreResult, 'output' | 'format'> & { text: string };

export interface EntityInfo {
	name: string;
	default_action: string;
	report_only: boolean;
	/**
	 * What would be written in place of a value of this type.
	 *
	 * Composed by the same allocator that writes the document, so a preview
	 * cannot promise `[PERSONA_1]` and produce `[PERSON_1]`.
	 */
	placeholder: string;
}

/** One question about this machine, its answer, and what to do about it. */
export interface Check {
	name: string;
	ok: boolean;
	detail: string;
	/** Something to run, when there is something to run. */
	fix: string | null;
	required: boolean;
	/** Not ok, but not fatal: this build can do less, not nothing. */
	degraded: boolean;
}

export interface Doctor {
	version: string;
	ok: boolean;
	checks: Check[];
}

export interface CountryRule {
	name: string;
	entity: string;
	confidence_without_context: number;
	needs_context: boolean;
	/** Below the current threshold, so it finds nothing without a keyword nearby. */
	inert_without_context: boolean;
}

export interface CountryDetail {
	code: string;
	selected: boolean;
	/**
	 * Whether any identifier of this country is confirmed by a checksum.
	 *
	 * False for the United States, and its own field for that reason: neither of
	 * its numbers has a check digit, so an undifferentiated list of chips would
	 * let a reader believe a social security number was confirmed.
	 */
	checksum_confirmed: boolean;
	phone_plan: boolean;
	entities: string[];
	rules: CountryRule[];
	detail: string | null;
}

export interface CountryCoverage {
	default_min_confidence: number;
	min_confidence: number;
	selected: string[] | null;
	excluded: string[];
	/** What a narrowed selection costs, in the engine's words. */
	note: string | null;
	confidence_levels: { name: string; value: number; accepts: string; meaning: string }[];
	countries: CountryDetail[];
}

/** One occurrence the user decided is not confidential after all. */
export interface KeptSpan {
	start: number;
	end: number;
	/**
	 * The text the span covered when the user saw it. Sent back so the engine can
	 * refuse a decision that has gone stale: if the file changed since the
	 * preview, these offsets point at something else, and honouring them would
	 * keep whatever moved into that range.
	 */
	text: string;
	/**
	 * Which document the decision is about. A batch is one request but these
	 * offsets belong to one extraction, so an unscoped span would be checked
	 * against every file and refused as stale on all but the first.
	 */
	path?: string;
}

/**
 * One listed occurrence the user wants gone, and only that one: the mirror of
 * `KeptSpan`, for a finding the policy flagged or kept. Built from the engine's
 * own offsets (`removedSpanFor`), never the highlighter's, and it carries its
 * text so a changed file is refused rather than the wrong characters removed.
 */
export interface RemovedSpan {
	start: number;
	end: number;
	text: string;
	/** The finding's own type, so the placeholder says what it was. */
	entity: string;
	path: string;
}

/** A value the user wants gone that no detector nominated. */
export interface RemovedValue {
	value: string;
	/** Omitted means OTHER: the user said remove it without saying what it is. */
	entity?: string;
	/** Omitted means every file in the request, which for a value is meaningful. */
	path?: string;
}

export interface ScrubOptions {
	/**
	 * Entity *types* to leave alone everywhere. Not the same control as
	 * `keepSpans` below, and the difference matters: this one says "no location
	 * in this document is confidential".
	 */
	keep?: string[];
	/**
	 * Single occurrences to leave alone. The per-occurrence control, because the
	 * same city is confidential in a party's address and not in a jurisdiction
	 * clause.
	 */
	keepSpans?: KeptSpan[];
	/** Values to remove that the detectors missed, at every occurrence. */
	remove?: RemovedValue[];
	/** Single listed occurrences to remove; `keepSpans` the other way round. */
	removeSpans?: RemovedSpan[];
	minConfidence?: number;
	detectors?: string | null;
	allowLeaks?: boolean;
	/**
	 * Countries to look for identifiers and national phone numbers from.
	 * Omitted means every supported one, which is the safe default: a wrong
	 * selection produces a file the user believes is clean.
	 */
	countries?: string[];
	/** Language of the placeholder stems written into the output. */
	placeholderLanguage?: string;
	/** Ollama model to review the scrubbed text with. Advisory; changes no output. */
	review?: string | null;
	/** Which Ollama to ask. Omitted means the engine's own default. */
	reviewHost?: string | null;
	/**
	 * Ask `inspect` for the extracted text as well as the findings.
	 *
	 * Opt-in because that text is a superset of the matched values: it contains
	 * the confidential text no layer detected. Only a caller that renders a
	 * preview should receive a document, and it must go no further — not to a
	 * report, not to a log.
	 */
	includeText?: boolean;
	/**
	 * Where to write the encrypted key file, so the scrub can be undone later.
	 *
	 * Omitted means no key file, which is the default and leaves the run
	 * irreversible by anyone. A directory gets one file per document; the engine
	 * names them.
	 */
	map?: string | null;
	/**
	 * What opens the key file. Required alongside `map` — there is no unencrypted
	 * form of it, and the engine refuses the pair rather than quietly writing
	 * nothing. Held only for the duration of the call and never stored.
	 */
	mapPassphrase?: string | null;
	/**
	 * Permit the key file inside the output directory. The engine refuses that by
	 * default, because the realistic accident is zipping the output folder and
	 * sending the scrubbed document along with the key to undo it.
	 */
	mapInOutputDir?: boolean;
	/**
	 * Merge the unlocked term list into this request's removals. The terms stay in
	 * the engine: this is a flag, never the list. A locked list with this set is
	 * refused rather than skipped — a scrub that quietly left the firm's names in
	 * is the failure the list exists to prevent.
	 */
	useTerms?: boolean;
}

/**
 * A failure the engine explained, as opposed to a bug.
 *
 * The Rust layer hands back the engine's error object serialised as a string.
 * Parsing it here keeps the code available, which is what lets the window say
 * "install OCR" instead of "something went wrong".
 */
export class EngineError extends Error {
	code: number | null;
	constructor(message: string, code: number | null) {
		super(message);
		this.code = code;
	}
}

function parseError(raw: unknown): EngineError {
	const text = String(raw);
	try {
		const parsed = JSON.parse(text);
		if (parsed && typeof parsed === 'object' && 'message' in parsed) {
			return new EngineError(String(parsed.message), Number(parsed.code ?? NaN) || null);
		}
	} catch {
		// Not the engine's structured error: a Rust-side failure, spawn included.
	}
	return new EngineError(text, null);
}

async function request<T>(method: string, params: Record<string, unknown> = {}): Promise<T> {
	try {
		return (await invoke('engine_request', { method, params })) as T;
	} catch (raw) {
		throw parseError(raw);
	}
}

/** Whether the engine started at all, and why not if it did not. */
/**
 * Tell the engine it may release what it read.
 *
 * The engine caches an extraction per document so that excusing one occurrence
 * does not re-OCR a scan. That cached text is a *superset* of the findings — it
 * holds the confidential text no layer detected — so it is worth keeping while a
 * document is on screen and worth nothing once it is not.
 *
 * Fire and forget, deliberately. Nothing the user is doing depends on the
 * answer, and a tidy-up that can fail a screen transition is worse than a tidy-up
 * that is occasionally skipped.
 */
export function forget(paths?: string[]): void {
	// Never `terms: true` from here. The window forgets after every batch, and the
	// term list is unlocked once per session - locking it on every tidy-up would
	// ask for the passphrase after every scrub. `termsLock` is the explicit call.
	void request<{ released: number }>('forget', paths ? { paths } : {}).catch(() => {});
}

/**
 * Release held text mappings, named or all. Only these: the file cache and the
 * term list are left alone, because dropping a paste is not dropping the
 * documents on another screen. Fire and forget, like `forget`.
 */
export function forgetTextMaps(handles: string[] | 'all'): void {
	void request('forget', { text_maps: handles }).catch(() => {});
}

/** Which of `locate`'s three routes named the engine executable. */
export type EngineSource = 'override' | 'bundled' | 'checkout';

/**
 * Which engine this session is talking to, as the shell that started it sees it.
 *
 * Not asked of the engine, and it cannot be: in a checkout the shell spawns
 * `freedocs-rpc` while the engine's own `sys.executable` is the interpreter, so a
 * build date from Python would be the mtime of Python.
 *
 * It exists because a sidecar from before a fix reports the missing capability
 * perfectly correctly and therefore reads as a broken machine. Both builds call
 * themselves the same version, so the route and the date are the only facts that
 * tell them apart.
 */
export interface EngineIdentity {
	executable: string;
	source: EngineSource;
	/** Seconds since the epoch. Null when unreadable — never zero, which would
	 *  render as 1 January 1970: a wrong date rather than an absent one. */
	modified: number | null;
}

export async function engineStatus(): Promise<{
	identity: EngineIdentity | null;
	problem: string | null;
}> {
	try {
		return { identity: await invoke<EngineIdentity>('engine_status'), problem: null };
	} catch (raw) {
		return { identity: null, problem: String(raw) };
	}
}

/**
 * The two refusals `use_tesseract` can answer with.
 *
 * An enum rather than a sentence, so the window says it in the reader's language
 * — the engine's rule is that an enum is translated and an f-string is quoted.
 * Two values because the next move differs: pick a different file, versus rename
 * or symlink this one.
 */
export type TesseractRefusal = 'not_executable' | 'wrong_name';

export interface TesseractChoice {
	accepted: boolean;
	/** Null when the choice took. */
	refused: TesseractRefusal | null;
	/**
	 * What the engine will use *now* — which on a refusal is whatever was already
	 * answering, not the path just offered.
	 */
	tesseract: string | null;
	ocr_available: boolean;
	ocr_unavailable_reason: string | null;
}

/**
 * Offer the engine a Tesseract, and take its answer for what is true afterwards.
 *
 * A refusal arrives as a field rather than a thrown error, deliberately: an error
 * would mean the window rendered one message and then separately re-asked
 * capabilities, and those two answers could disagree. One payload carrying both
 * makes that impossible.
 */
export function useTesseract(path: string): Promise<TesseractChoice> {
	return request<TesseractChoice>('use_tesseract', { path });
}

export interface TesseractInstall {
	installed: boolean;
	/** The installer's own English, quoted; null when it succeeded. */
	failure: string | null;
	/** What ran, for the announcement and nothing else. */
	command: string;
	tesseract: string | null;
	ocr_available: boolean;
	ocr_unavailable_reason: string | null;
}

/**
 * Ask the engine to install Tesseract. No parameters, by design: the engine
 * decides what runs from its own table, and refuses where that would need
 * elevation. A failed install is a field, like a refused `use_tesseract`, so
 * the outcome and the state after it arrive in one payload.
 */
export function installTesseract(): Promise<TesseractInstall> {
	return request<TesseractInstall>('install_tesseract');
}

/**
 * Whether the NER weights are on this machine, asked without fetching them.
 *
 * The first-run screen is decided from this, so it is the engine's answer:
 * `source` is how the build gets its model, `ner_available` whether the layer is
 * in the build at all, and `present` whether a document could be read by the
 * model now without a download.
 */
export interface ModelStatus {
	source: 'bundled' | 'hub';
	ner_available: boolean;
	present: boolean;
}

export function modelStatus(): Promise<ModelStatus> {
	return request('model_status');
}

/**
 * Download the weights, then load them. Progress arrives as `download`
 * notifications; the response arriving means the layer works.
 */
export function modelFetch(): Promise<{ present: boolean }> {
	return request('model_fetch');
}

export function capabilities(): Promise<Capabilities> {
	return request<Capabilities>('capabilities');
}

export function entities(
	placeholderLanguage?: string
): Promise<{ placeholder_language: string; entities: EntityInfo[] }> {
	return request('entities', placeholderLanguage ? { placeholder_language: placeholderLanguage } : {});
}

/** What this machine can do, and how to repair what it cannot. */
export function doctor(reviewHost?: string): Promise<Doctor> {
	return request<Doctor>('doctor', reviewHost ? { review_host: reviewHost } : {});
}

/** What each country gets, and what narrowing to some of them costs. */
export function countries(options: {
	countries?: string[];
	minConfidence?: number;
} = {}): Promise<CountryCoverage> {
	const params: Record<string, unknown> = {};
	if (options.countries?.length) params.countries = options.countries;
	if (options.minConfidence !== undefined) params.min_confidence = options.minConfidence;
	return request<CountryCoverage>('countries', params);
}

/**
 * Which models one particular Ollama has.
 *
 * The engine refuses a host that is not this machine, and the refusal explains
 * itself, so the window can show that answer where the host was typed rather than
 * silently reporting no models.
 */
export function reviewModels(host: string): Promise<{ host: string; models: string[] }> {
	return request<{ host: string; models: string[] }>('review_models', { host });
}

export function inspect(path: string, options: ScrubOptions = {}): Promise<Inspection> {
	return request<Inspection>('inspect', toParams({ path }, options));
}

/** One rewritten finding: its span in the engine's code points, and its label. */
export interface PlannedPlaceholder {
	start: number;
	end: number;
	placeholder: string;
}

/**
 * What each finding would become, written nowhere.
 *
 * The "as the model will read it" view asks this rather than composing a
 * placeholder: numbering one is a rule, and the window holds none. Takes
 * `inspect`'s parameters and answers with spans, not row indexes, so a reply
 * for an inspection already replaced matches nothing rather than the wrong row.
 */
export function preview(
	path: string,
	options: ScrubOptions = {}
): Promise<{ path: string; placeholders: PlannedPlaceholder[] }> {
	return request('preview', toParams({ path }, options));
}

/** One PDF page as the engine draws it, and where each asked-for span sits. */
export interface RenderedPage {
	path: string;
	page: number;
	pages: number;
	/** The page's own size, in points: the rectangles are in the same units. */
	width: number;
	height: number;
	/** Base64 PNG of the unredacted page. Memory only: never a file, never a log. */
	png: string;
	/** One list per span sent, in order: one rectangle per line it covers. */
	rects: [number, number, number, number][][];
	/** The page's text, one run per entry with its box, for a selectable layer. */
	text?: [number, number, number, number, string][];
}

/**
 * Draw one page of a PDF, and outline the given spans on it.
 *
 * The spans are the findings' **engine** offsets, sent back as received, so the
 * rectangles are the ones the scrub will redact. Never a rendering offset.
 */
export function renderPage(
	path: string,
	page: number,
	spans: [number, number][],
	scale: number,
	options: ScrubOptions = {}
): Promise<RenderedPage> {
	return request('render_page', toParams({ path, page, spans, scale }, options));
}

/** `preview` over pasted text. */
export function previewText(
	text: string,
	options: ScrubOptions = {}
): Promise<{ path: string; placeholders: PlannedPlaceholder[] }> {
	return request('preview_text', toParams({ text }, options));
}

export function scrub(
	paths: string[],
	outputDir: string,
	options: ScrubOptions = {}
): Promise<{ results: ScrubResult[] }> {
	return request<{ results: ScrubResult[] }>(
		'scrub',
		toParams({ paths, output_dir: outputDir }, options)
	);
}

/**
 * `inspect` over pasted text. The text is always returned: the caller sent it.
 * `includeText` is therefore ignored.
 */
export function inspectText(text: string, options: ScrubOptions = {}): Promise<Inspection> {
	return request<Inspection>('inspect_text', toParams({ text }, options));
}

/**
 * Scrub pasted text. Nothing reaches disk unless a key file was asked for.
 *
 * `keepMap` asks the engine to hold the mapping under a handle until it is
 * forgotten, so a reply can be restored without a passphrase. Off unless the
 * person chose it, per text: the default is irreversible like every scrub.
 */
export function scrubText(
	text: string,
	options: ScrubOptions & { keepMap?: boolean } = {}
): Promise<TextScrubResult> {
	const params = toParams({ text }, options);
	if (options.keepMap) params.keep_map = true;
	return request<TextScrubResult>('scrub_text', params);
}

/** Put the values back into a pasted reply, from a held handle or a key file. */
export function restoreText(
	text: string,
	from: { handle: string } | { map: string; passphrase: string }
): Promise<TextRestoreResult> {
	return request<TextRestoreResult>('restore_text', { text, ...from });
}

/**
 * Put one document's values back from its key file.
 *
 * One path, not a list: a key file describes one document, so a batch would
 * either apply one map to several documents or need a map per path and stop being
 * one request.
 */
export function restore(
	path: string,
	map: string,
	passphrase: string,
	outputDir: string
): Promise<RestoreResult> {
	return request<RestoreResult>('restore', {
		path,
		map,
		passphrase,
		output_dir: outputDir
	});
}

/** One entry of the term list, as the engine names it. */
export interface Term {
	value: string;
	/** An `EntityType` name; `OTHER` when the person did not say what it is. */
	entity: string;
}

/** Where the unlocked list lives and how many entries it holds. Never the entries. */
export interface TermsHeld {
	path: string;
	count: number;
}

/**
 * The term list over the pipe. The unlocked list lives in the engine's session,
 * like the model weights: a passphrase asked per document is how passphrases get
 * weak. Every call below that changes the file carries the passphrase, because the
 * engine re-opens the file with it before saving — a save under a mistyped one
 * would otherwise re-key the list to a passphrase nobody knows, and succeed.
 */
export function termsCreate(path: string, passphrase: string): Promise<TermsHeld> {
	return request<TermsHeld>('terms_create', { path, passphrase });
}

export function termsUnlock(path: string, passphrase: string): Promise<TermsHeld> {
	return request<TermsHeld>('terms_unlock', { path, passphrase });
}

export function termsLock(): Promise<{ locked: boolean; was_unlocked: boolean }> {
	return request('terms_lock');
}

/** The entries matching `query`, ignoring case and accents; all of them without one. */
export function termsList(query?: string): Promise<TermsHeld & { terms: Term[] }> {
	return request('terms_list', query ? { query } : {});
}

export function termsUpdate(
	passphrase: string,
	change: { add?: Term[]; remove?: string[] }
): Promise<TermsHeld & { added: number; removed: number }> {
	return request('terms_update', {
		passphrase,
		add: change.add ?? [],
		remove: change.remove ?? []
	});
}

/**
 * Read a plaintext or CSV file into the list.
 *
 * `delete_source` is always true and is a flag so the window can say it in the
 * reader's language; `notice` is the engine's English sentence. The engine never
 * deletes the file itself, and neither does this window.
 */
export function termsImport(
	source: string,
	passphrase: string
): Promise<
	TermsHeld & { added: number; skipped: number; delete_source: boolean; notice: string }
> {
	return request('terms_import', { source, passphrase });
}

/**
 * Change the passphrase. The old one must open the file; the engine re-seals it
 * atomically, so a failure leaves the list under the passphrase it had.
 */
export function termsRekey(old: string, next: string): Promise<TermsHeld> {
	return request<TermsHeld>('terms_rekey', { old, new: next });
}

/** Write the list out **unencrypted**. The window confirms before it calls this. */
export function termsExport(
	output: string
): Promise<{ output: string; count: number; warning: string }> {
	return request('terms_export', { output });
}

function toParams(base: Record<string, unknown>, options: ScrubOptions): Record<string, unknown> {
	const params: Record<string, unknown> = { ...base };
	if (options.keep?.length) params.keep = options.keep;
	if (options.keepSpans?.length) params.keep_spans = options.keepSpans;
	if (options.remove?.length) params.remove = options.remove;
	if (options.removeSpans?.length) params.remove_spans = options.removeSpans;
	if (options.minConfidence !== undefined) params.min_confidence = options.minConfidence;
	if (options.detectors) params.detectors = options.detectors;
	if (options.allowLeaks) params.allow_leaks = true;
	// Only when it is a real narrowing. Sending every country is the same request
	// as sending none, and the engine refuses an empty list rather than reading it
	// as "no countries" — see _countries_from.
	if (options.countries?.length) params.countries = options.countries;
	if (options.includeText) params.include_text = true;
	if (options.placeholderLanguage) params.placeholder_language = options.placeholderLanguage;
	if (options.review) params.review = options.review;
	// Only alongside a model: a host on its own configures nothing, and sending it
	// anyway would make an unused field look like it had an effect.
	if (options.review && options.reviewHost) params.review_host = options.reviewHost;
	// Both or neither. A `map` without a passphrase is refused by the engine, and
	// sending one alone would make an unused field look like it had an effect — the
	// same rule the review host above follows.
	if (options.useTerms) params.use_terms = true;
	if (options.map && options.mapPassphrase) {
		params.map = options.map;
		params.map_passphrase = options.mapPassphrase;
		if (options.mapInOutputDir) params.map_in_output_dir = true;
	}
	return params;
}

export interface Progress {
	file: string;
	index: number;
	total: number;
}

/**
 * Where inside one file the engine has got to.
 *
 * Separate from `Progress`, which counts files: the two have different
 * cardinality and different lifetimes, and one notification for both would make
 * a consumer that wants the batch counter filter for it.
 *
 * There is no `percent` and there will not be one — the engine cannot know how
 * long detection takes next to extraction on a document nobody has seen.
 * `index`/`count` counts *stages*, and `done`/`of` appear only where a stage has
 * a real unit: pages, so far.
 */
export interface Stage {
	/** The request this belongs to. */
	id: number | string | null;
	file: string;
	stage: string;
	index: number;
	count: number;
	done?: number;
	of?: number;
	detail?: string;
}

/**
 * How far the model download has got, in bytes.
 *
 * Bytes are a real unit, so this is the one bar in the window that may fill in
 * proportion - unlike `Stage`, where no honest fraction exists.
 */
export interface Download {
	id: number | string | null;
	done: number;
	of: number;
}

/**
 * Subscribe to what the engine says unprompted: progress, and the capabilities it
 * announces before anyone asks.
 */
export function onNotify(handlers: {
	progress?: (progress: Progress) => void;
	stage?: (stage: Stage) => void;
	download?: (download: Download) => void;
	ready?: (capabilities: Capabilities) => void;
}) {
	return listen<{ method?: string; params?: unknown }>('engine://notify', (event) => {
		const { method, params } = event.payload ?? {};
		if (method === 'progress' && handlers.progress) handlers.progress(params as Progress);
		if (method === 'stage' && handlers.stage) handlers.stage(params as Stage);
		if (method === 'download' && handlers.download) handlers.download(params as Download);
		if (method === 'ready' && handlers.ready) handlers.ready(params as Capabilities);
	});
}
