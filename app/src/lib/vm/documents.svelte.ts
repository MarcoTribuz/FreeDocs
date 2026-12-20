import {
	forget as forgetExtractions,
	inspect,
	inspectText,
	preview,
	previewText,
	renderPage,
	type Inspection,
	type RenderedPage,
	type ScrubOptions
} from '../engine';
import { announce } from '../announce.svelte';
import { describe, codeOf } from '../errors';
import { basename } from '../format';
import { i18n } from '../i18n/index.svelte';
import { placeholdersByFinding } from '../placeholders';
import { resetReview } from '../review.svelte';
import { decisions } from './decisions.svelte';
import { options } from './options.svelte';
import { terms } from './terms.svelte';
import { text } from './text.svelte';
import { wizard } from './wizard.svelte';

/**
 * What a paste goes by in the window: the engine's own name for it, used as the
 * one "file" of text mode so the review screen needs no second code path.
 * Every inspection, kept span and added value for the paste is keyed on it.
 */
export const PASTED = 'pasted.txt';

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
 * The open documents and what the engine said about each one.
 *
 * Step 7 of docs/plans/frontend-mvvm.md (the plan had it in step 6, beside
 * `decisions`; it moved one step later so that step stayed about the offsets).
 * Every inspection is asked with `decisions.optionsFor(path)`, so the preview
 * is always what the next scrub will do, and a PDF page is drawn from the same
 * options so its rectangles belong to the findings listed beside it.
 *
 * In text mode the paste is the one document, `PASTED`, and `loadInspection`
 * and `loadPlaceholders` are the only places that branch on it.
 */
export class DocumentsViewModel {
	files = $state<string[]>([]);
	inspections = $state<Record<string, Inspection>>({});
	/**
	 * What each finding of a document will become, for the "as the model will
	 * read it" view. Tied to the inspection object it was asked for: a decision
	 * re-inspects, which hands back a new object, and that is exactly when these
	 * are stale. Fetched only while that view is open.
	 */
	placeholders = $state<
		Record<string, { inspection: Inspection; byFinding: (string | null)[] }>
	>({});
	/** Which document the review screen is looking at. */
	activePath = $state<string | null>(null);
	/** "Undo" after clearing the documents, while it is still offered. */
	undo = $state<null | { count: number; files: string[]; restore: () => void }>(null);

	get total(): number {
		return this.files.reduce(
			(sum, path) => sum + (this.inspections[path]?.findings.length ?? 0),
			0
		);
	}

	/** Show one document in the review pane, dropping the previous selection. */
	select(path: string | null): void {
		this.activePath = path;
		resetReview();
	}

	/** Add to the batch and read each new one. Which step shows is the caller's. */
	add(paths: string[]): void {
		this.files = [...new Set([...this.files, ...paths])];
		if (!this.activePath) this.select(paths[0] ?? null);
		for (const path of paths) void this.loadInspection(path);
	}

	remove(path: string): void {
		this.files = this.files.filter((item) => item !== path);
		delete this.inspections[path];
		delete this.placeholders[path];
		// And in the engine, which is holding the extracted text - a superset of
		// the findings, since it contains whatever no layer detected. The window
		// dropping its copy while the sidecar keeps one is half a tidy-up.
		forgetExtractions([path]);
		decisions.forget(path);
		if (this.activePath === path) this.select(this.files[0] ?? null);
	}

	/** Text mode's paste, as the one document, with nothing left from before. */
	openPaste(): void {
		decisions.reset();
		this.files = [PASTED];
		this.select(PASTED);
	}

	/**
	 * The options an inspection of one document is asked with, shared by
	 * `inspect`, `preview` and `render_page` so the placeholders and rectangles
	 * shown belong to the findings shown.
	 */
	optionsFor(path: string): ScrubOptions {
		return {
			...decisions.optionsFor(path),
			...options.detection,
			useTerms: terms.inUse
		};
	}

	async loadInspection(path: string): Promise<void> {
		wizard.begin(path);
		try {
			const asked = {
				...this.optionsFor(path),
				// The review pane renders the document, so it asks for it. Opt-in on
				// the wire because this text contains the confidential values no
				// layer detected, which is more than the findings alone.
				includeText: true
			};
			// A paste is the one "file" of text mode, and it has no path on disk.
			const inspection =
				wizard.mode === 'text' && path === PASTED
					? await inspectText(text.pasted, asked)
					: await inspect(path, asked);
			this.inspections[path] = inspection;
			// Nothing here moves focus, so without this the result of a decision is
			// silent: the table simply has a different number of rows.
			announce(
				i18n.m.announceValuesFound({ file: basename(path), count: inspection.findings.length })
			);
		} catch (error) {
			wizard.fail(
				i18n.m.errorInFile({ file: basename(path), message: describe(error) }),
				codeOf(error)
			);
		} finally {
			wizard.end();
		}
	}

	async reinspectAll(): Promise<void> {
		for (const path of this.files) await this.loadInspection(path);
	}

	/**
	 * One drawn page of a PDF with its findings outlined. The spans are the
	 * engine's own offsets from `inspection.findings`, never a rendering copy.
	 */
	async loadPage(
		path: string,
		page: number,
		spans: [number, number][],
		scale: number
	): Promise<RenderedPage> {
		try {
			return await renderPage(path, page, spans, scale, this.optionsFor(path));
		} finally {
			// A page drawn from a file the cache no longer holds is read again, and
			// that reading reports its stages; see `loadPlaceholders`.
			wizard.stage = null;
		}
	}

	/**
	 * Ask the engine what each finding of the document showing will become.
	 *
	 * Quiet on failure: the view falls back to the values as they stand, which
	 * is what it shows while waiting anyway, and an error box over a view that
	 * is a convenience would be louder than the problem.
	 */
	async loadPlaceholders(path: string): Promise<void> {
		const inspection = this.inspections[path];
		if (!inspection || this.placeholders[path]?.inspection === inspection) return;
		try {
			const asked = this.optionsFor(path);
			const answer =
				wizard.mode === 'text' && path === PASTED
					? await previewText(text.pasted, asked)
					: await preview(path, asked);
			// Another decision may have re-inspected while this was in flight.
			if (this.inspections[path] !== inspection) return;
			this.placeholders[path] = {
				inspection,
				byFinding: placeholdersByFinding(inspection.findings, answer.placeholders)
			};
		} catch {
			// See above: the values stay as they stand.
		} finally {
			// The preview re-reads the file, and the engine reports its stages like
			// any other run; nothing cleared them here, so the bar stayed on screen
			// at "step 3 of 3" long after the answer arrived.
			wizard.stage = null;
		}
	}
}

export const documents = new DocumentsViewModel();
