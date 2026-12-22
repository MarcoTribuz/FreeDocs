import type { Finding } from './engine';

/**
 * What a finding is, read from the engine's own answer. Pure, so both the view
 * models and the screens can ask without importing the session.
 */

/** A value the person named, through the "also remove" box or a selection. */
export function isMine(finding: Finding): boolean {
	return finding.detector === 'human';
}

/**
 * A finding the term list put there. Layer `H` like the person's own (both are
 * instructions) but told apart by the engine's detector name, which is its
 * answer to "who claimed this" and not a rule about its naming.
 */
export function isFromTerms(finding: Finding): boolean {
	return finding.detector === 'terms';
}

/**
 * Whether the engine's answer for this finding leaves it in the document.
 *
 * Read from `finding.action`, the policy's own verdict, so the window decides
 * nothing: it only offers the control that changes that verdict. A flagged
 * value gets "remove", a removed one gets "keep".
 */
export function isLeftInPlace(finding: Finding): boolean {
	return finding.action !== 'redact' && finding.action !== 'surrogate';
}
