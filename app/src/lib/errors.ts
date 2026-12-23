import { MISSING_DEPENDENCY, NEEDS_OCR, UNSUPPORTED_FORMAT } from './engine';
import { i18n } from './i18n/index.svelte';

/**
 * The engine's message, with the window's sentence in front of it where one
 * helps.
 *
 * NEEDS_OCR is passed through untouched: that message already names the pages
 * and what to install, and a preamble in front of it would be the window
 * competing with an answer that is complete.
 */
export function describe(error: unknown): string {
	const code = codeOf(error);
	const message = error instanceof Error ? error.message : String(error);
	if (code === NEEDS_OCR) return message;
	if (code === UNSUPPORTED_FORMAT) return i18n.m.errorUnsupportedFormat({ message });
	if (code === MISSING_DEPENDENCY) return i18n.m.errorMissingComponent({ message });
	return message;
}

/** The engine's code for a failure, when it carried one. */
export function codeOf(error: unknown): number | null {
	return (error as { code?: number | null })?.code ?? null;
}
