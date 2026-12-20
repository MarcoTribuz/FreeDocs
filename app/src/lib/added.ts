import type { Inspection, RemovalUse } from './engine';

/**
 * What the review's "add a value" pane works out, kept out of the component so
 * it can be tested in Node (app/CLAUDE.md: push logic out of components until
 * they are too dumb to be worth testing). Step 8 of docs/plans/frontend-mvvm.md.
 *
 * Every offset here is the engine's own, compared and never sliced: a typed
 * value's first occurrence and a term's first match are code points from the
 * same extraction the findings index into, so the UTF-16 trap does not arise.
 */

/** The finding that starts at this engine offset, as an index into `findings`. */
export function findingAt(inspection: Inspection | null, start: number | null): number | null {
	if (start === null || !inspection) return null;
	const index = inspection.findings.findIndex((finding) => finding.start === start);
	return index === -1 ? null : index;
}

/** What the engine did with each typed value, by the value. */
export function usageByValue(inspection: Inspection | null): Map<string, RemovalUse> {
	return new Map((inspection?.removals ?? []).map((use) => [use.value, use]));
}

/** The finding at a typed value's first occurrence, when it has one. */
export function firstOccurrence(
	inspection: Inspection | null,
	use: RemovalUse | undefined
): number | null {
	return use ? findingAt(inspection, use.first) : null;
}

/**
 * Whether typing has started to look like a register: five values in one
 * document, or one value typed into two. That is when the encrypted term list
 * is offered, because a list typed again for every document belongs in it.
 */
export function looksLikeRegister(values: string[], spread: (value: string) => number): boolean {
	return values.length >= 5 || values.some((value) => spread(value) >= 2);
}

/** The set with this value switched: added when absent, removed when present. */
export function toggled(set: Set<string>, value: string): Set<string> {
	const next = new Set(set);
	if (next.has(value)) next.delete(value);
	else next.add(value);
	return next;
}

/** Types by how often they were found, most first; ties alphabetical. */
export function byFrequency(groups: [string, number, string][]): [string, number, string][] {
	return [...groups].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
