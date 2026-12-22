import type { Finding, KeptSpan, RemovedSpan, RemovedValue, ScrubOptions } from '../engine';
import { isLeftInPlace, isMine } from '../findings';
import { keptSpanFor, removedSpanFor, type Mode } from '../steps';
import * as storage from '../storage';
import { terms } from './terms.svelte';

/**
 * What the person decided about the findings: types left alone, single
 * occurrences kept or removed, values named that no detector found, and where a
 * typed value goes.
 *
 * Step 6 of docs/plans/frontend-mvvm.md. This is the half of the window the
 * offset rule lives in, so it is stated where it is enforced: **every span here
 * is built from `inspection.findings`, the engine's code-point offsets**,
 * through `keptSpanFor` and `removedSpanFor`, never from the review's UTF-16
 * rendering copy. `session.test.ts` pins it with an emoji before the value.
 *
 * The two `keep` controls stay separate: `kept` names entity types to leave
 * alone everywhere, `keptSpans` single occurrences, and one control for both
 * would make "this Zurich is fine" mean "no location is confidential".
 *
 * Every change re-inspects at once, so the preview the person looks at is
 * always what the next scrub will do. The window decides nothing about what a
 * decision means; the engine does, in `core/overrides.py`.
 */

/** What the session provides; connected once at startup (`attach`). */
export interface DecisionsHost {
	/** Re-read one document with the decisions as they now stand. */
	reload(path: string): Promise<void>;
	reinspectAll(): Promise<void>;
	files(): string[];
	mode(): Mode;
}

const unattached: DecisionsHost = {
	reload: async () => {},
	reinspectAll: async () => {},
	files: () => [],
	mode: () => 'scrub'
};

export interface DecisionsSnapshot {
	keptSpans: Record<string, KeptSpan[]>;
	removedSpans: Record<string, RemovedSpan[]>;
	extraValues: Record<string, RemovedValue[]>;
	pending: Record<string, string>;
}

/** Where a typed value goes while a term list is in use. Remembered. */
const SCOPE_KEY = 'freedocs.add-scope';

const same = (span: { start: number; end: number }, finding: Finding) =>
	span.start === finding.start && span.end === finding.end;

export class DecisionsViewModel {
	#host: DecisionsHost = unattached;

	/** Entity types the person has chosen to leave alone, everywhere. */
	kept = $state(new Set<string>());
	/** Single occurrences kept, per file. Engine offsets. */
	keptSpans = $state<Record<string, KeptSpan[]>>({});
	/** Single occurrences removed that the policy left in place, per file. Engine offsets. */
	removedSpans = $state<Record<string, RemovedSpan[]>>({});
	/** Values the person says to remove that no detector found, per file. */
	extraValues = $state<Record<string, RemovedValue[]>>({});
	/**
	 * Where a typed value goes while a term list is in use: this document, or
	 * the list. Remembered, because a person who keeps a register tends to keep
	 * adding to it, and one who does not tends not to.
	 */
	addScope = $state<'document' | 'list'>('document');
	/** What is typed in the "also remove" box, per file, before it is added. */
	pending = $state<Record<string, string>>({});

	attach(host: DecisionsHost): void {
		this.#host = host;
	}

	/** The remembered scope, at startup. */
	remember(): void {
		if (storage.available() && storage.read(SCOPE_KEY) === 'list') this.addScope = 'list';
	}

	/** Forget every decision about the open documents. Types left alone stay. */
	reset(): void {
		this.keptSpans = {};
		this.removedSpans = {};
		this.extraValues = {};
	}

	/** `reset`, and what was typed but not added. */
	clear(): void {
		this.reset();
		this.pending = {};
	}

	/**
	 * The decisions went with the file. Keeping them would apply a span from a
	 * document nobody is looking at to whatever is opened next.
	 */
	forget(path: string): void {
		const { [path]: _kept, ...kept } = this.keptSpans;
		const { [path]: _values, ...values } = this.extraValues;
		const { [path]: _removed, ...removed } = this.removedSpans;
		this.keptSpans = kept;
		this.extraValues = values;
		this.removedSpans = removed;
	}

	/** What Undo and text mode's stash put back. The records are replaced, never mutated. */
	snapshot(): DecisionsSnapshot {
		return {
			keptSpans: this.keptSpans,
			removedSpans: this.removedSpans,
			extraValues: this.extraValues,
			pending: this.pending
		};
	}

	restore(snapshot: DecisionsSnapshot): void {
		this.keptSpans = snapshot.keptSpans;
		this.removedSpans = snapshot.removedSpans;
		this.extraValues = snapshot.extraValues;
		this.pending = snapshot.pending;
	}

	/** One document's decisions, as an inspection of it is asked with. */
	optionsFor(path: string): Pick<ScrubOptions, 'keep' | 'keepSpans' | 'removeSpans' | 'remove'> {
		return {
			keep: [...this.kept],
			keepSpans: this.keptSpans[path] ?? [],
			removeSpans: this.removedSpans[path] ?? [],
			remove: this.extraValues[path] ?? []
		};
	}

	/**
	 * Every file's decisions in one request, each carrying its own path. The
	 * engine scopes them per document, because a span is an offset into one
	 * extraction and would be stale anywhere else (`Override.for_path`).
	 */
	optionsForAll(paths: string[]): Pick<ScrubOptions, 'keep' | 'keepSpans' | 'removeSpans' | 'remove'> {
		return {
			keep: [...this.kept],
			keepSpans: paths.flatMap((path) => this.keptSpans[path] ?? []),
			removeSpans: paths.flatMap((path) => this.removedSpans[path] ?? []),
			remove: paths.flatMap((path) => this.extraValues[path] ?? [])
		};
	}

	setPending(path: string, value: string): void {
		this.pending = { ...this.pending, [path]: value };
	}

	// ---- single occurrences ------------------------------------------------------

	toggleSpan(path: string, finding: Finding): void {
		const current = this.keptSpans[path] ?? [];
		const already = current.some((span) => same(span, finding));
		this.keptSpans = {
			...this.keptSpans,
			[path]: already
				? current.filter((span) => !same(span, finding))
				: [...current, keptSpanFor(path, finding)]
		};
		void this.#host.reload(path);
	}

	/** Whether this finding is there because the person removed that one occurrence. */
	isRemovedSpan(path: string, finding: Finding): boolean {
		return (this.removedSpans[path] ?? []).some((span) => same(span, finding));
	}

	/**
	 * Remove one listed occurrence, or stop removing it. The engine grants stage
	 * 6 an allowance for the listed siblings left in place, so removing one of
	 * three does not fail the scrub.
	 */
	toggleRemoveSpan(path: string, finding: Finding): void {
		const current = this.removedSpans[path] ?? [];
		this.removedSpans = {
			...this.removedSpans,
			[path]: this.isRemovedSpan(path, finding)
				? current.filter((span) => !same(span, finding))
				: [...current, removedSpanFor(path, finding)]
		};
		void this.#host.reload(path);
	}

	clearSpans(path: string): void {
		this.keptSpans = { ...this.keptSpans, [path]: [] };
		void this.#host.reload(path);
	}

	/**
	 * The one decision a keypress makes on the selected finding. Mirrors the
	 * panel's primary button: undo a removal of the person's, remove a value left
	 * in place, keep one that is being removed. Typed text in the "also remove"
	 * box is added when the selection is the person's own.
	 */
	toggleDecision(path: string, finding: Finding): void {
		if (this.isRemovedSpan(path, finding)) this.toggleRemoveSpan(path, finding);
		else if (isMine(finding)) this.addValue(path);
		else if (isLeftInPlace(finding)) this.toggleRemoveSpan(path, finding);
		else this.toggleSpan(path, finding);
	}

	/**
	 * Undo whatever made this a finding of the person's: one occurrence or a
	 * value. A span removal is checked first, because a value removal of the same
	 * text would otherwise be dropped while the span went on removing it.
	 */
	stopRemoving(path: string, finding: Finding): void {
		if (this.isRemovedSpan(path, finding)) this.toggleRemoveSpan(path, finding);
		else this.dropValue(path, finding.text);
	}

	/** Remove every occurrence of a listed value, under the type it was listed as. */
	removeEverywhere(path: string, finding: Finding): void {
		this.removeSurvivor(path, finding.text, finding.entity);
	}

	// ---- values the person names -------------------------------------------------

	#addExtra(path: string, item: RemovedValue): boolean {
		const current = this.extraValues[path] ?? [];
		if (current.some((existing) => existing.value === item.value)) return false;
		this.extraValues = { ...this.extraValues, [path]: [...current, item] };
		return true;
	}

	/** The "also remove" box: to the list or to this document, as the switch says. */
	addValue(path: string): void {
		const value = (this.pending[path] ?? '').trim();
		if (!value) return;
		if (this.addScope === 'list' && terms.inUse) {
			this.pending = { ...this.pending, [path]: '' };
			void terms.addValues([{ value, entity: 'OTHER' }]);
			return;
		}
		this.#addExtra(path, { value, path });
		this.pending = { ...this.pending, [path]: '' };
		void this.#host.reload(path);
	}

	/**
	 * The term list's own add field, in the review's sidebar: to the list, or to
	 * this document only. The type chosen goes with it either way, so a value
	 * kept to one document gets its placeholder too.
	 */
	async addFromSidebar(path: string): Promise<void> {
		const value = terms.newValue.trim();
		if (!value) return;
		if (this.addScope === 'list' && terms.unlocked) {
			await terms.add();
			return;
		}
		this.#addExtra(path, { value, path, entity: terms.newEntity });
		terms.setNewValue('');
		void this.#host.reload(path);
	}

	/** A value selected in the preview, removed from this document only. */
	removeSelected(path: string, value: string): void {
		this.#addExtra(path, { value, path });
		void this.#host.reload(path);
	}

	/** A value selected in the preview, sent where the sidebar's switch says. */
	async addSelected(path: string, value: string): Promise<void> {
		if (this.addScope === 'list' && terms.unlocked && this.#host.mode() !== 'text') {
			await this.addSelectedToTerms(value);
		} else {
			this.removeSelected(path, value);
		}
	}

	/** A value selected in the preview, saved to the unlocked term list. */
	async addSelectedToTerms(value: string): Promise<void> {
		if (!terms.unlocked) return;
		await terms.addValues([{ value, entity: 'OTHER' }]);
	}

	/** The same typed value, added to every other open document that lacks it. */
	addValueElsewhere(path: string, value: string): void {
		const others = this.#host
			.files()
			.filter(
				(other) =>
					other !== path && !(this.extraValues[other] ?? []).some((v) => v.value === value)
			);
		if (!others.length) return;
		const next = { ...this.extraValues };
		for (const other of others) next[other] = [...(next[other] ?? []), { value, path: other }];
		this.extraValues = next;
		for (const other of others) void this.#host.reload(other);
	}

	/** How many open documents a typed value was added to. */
	valueSpread(value: string): number {
		return Object.values(this.extraValues).filter((values) =>
			values.some((item) => item.value === value)
		).length;
	}

	/**
	 * Put typed values into the open term list, so the next document has them
	 * too. Needs the list unlocked: the passphrase is what saves it.
	 */
	async saveValuesToTerms(values: RemovedValue[]): Promise<void> {
		if (!terms.unlocked || !values.length) return;
		await terms.addValues(
			values.map((item) => ({ value: item.value, entity: item.entity ?? 'OTHER' }))
		);
		if (terms.problem || !terms.inUse) return;
		// Moved, not copied: the list removes them now, and a typed copy beside it
		// read "already inside a longer value", which was false. Only while the
		// list is in use - otherwise dropping them would stop them being removed.
		const saved = new Set(values.map((item) => item.value));
		const next: Record<string, RemovedValue[]> = {};
		for (const [file, items] of Object.entries(this.extraValues)) {
			next[file] = items.filter((item) => !saved.has(item.value));
		}
		this.extraValues = next;
		await this.#host.reinspectAll();
	}

	setAddScope(scope: 'document' | 'list'): void {
		this.addScope = scope;
		if (storage.available()) storage.write(SCOPE_KEY, scope);
	}

	dropValue(path: string, value: string): void {
		this.extraValues = {
			...this.extraValues,
			[path]: (this.extraValues[path] ?? []).filter((item) => item.value !== value)
		};
		void this.#host.reload(path);
	}

	/**
	 * Add a value verification found still in the output to this file's
	 * removals: the same list the "also remove" box feeds, re-inspected at once,
	 * so the preview the person goes back to already shows the next scrub.
	 */
	removeSurvivor(path: string, value: string, entity: string): void {
		if (!this.#addExtra(path, { value, entity, path })) return;
		void this.#host.reload(path);
	}

	/** Several survivors at once, without a reload: the caller re-reads and re-runs. */
	queueSurvivors(path: string, items: { value: string; entity: string }[]): void {
		for (const item of items) this.#addExtra(path, { value: item.value, entity: item.entity, path });
	}

	survivorQueued(path: string, value: string): boolean {
		return (this.extraValues[path] ?? []).some((item) => item.value === value);
	}

	// ---- types left alone ----------------------------------------------------------

	toggleKeep(name: string): void {
		const next = new Set(this.kept);
		if (next.has(name)) next.delete(name);
		else next.add(name);
		this.kept = next;
		void this.#host.reinspectAll();
	}
}

export const decisions = new DecisionsViewModel();
