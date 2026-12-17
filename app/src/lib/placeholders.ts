import type { PlannedPlaceholder } from './engine';

/**
 * Pin each planned placeholder on the finding it was planned for.
 *
 * By span, in the engine's code points on both sides: `preview` answers with the
 * spans of the findings it rewrote, and `inspection.findings` holds the same
 * engine offsets (the rendering copy in `View.marks` is UTF-16 and is never
 * used here). Nothing is sliced, two integers are compared — the same reasoning
 * as `lib/leaks.ts`.
 *
 * A finding with no planned placeholder gets null and is shown as it stands:
 * the policy keeps it, or the person excused it. A planned span that matches no
 * finding is dropped rather than guessed at, which is what a reply for an
 * inspection that has since been replaced looks like.
 */
export function placeholdersByFinding(
	findings: readonly { start: number; end: number }[],
	planned: readonly PlannedPlaceholder[]
): (string | null)[] {
	const bySpan = new Map(planned.map((item) => [`${item.start}:${item.end}`, item.placeholder]));
	return findings.map((finding) => bySpan.get(`${finding.start}:${finding.end}`) ?? null);
}
