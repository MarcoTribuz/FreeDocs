/**
 * Requests from one part of the window to open a panel another part owns.
 *
 * The run options live in a popover the top bar owns; the review's invite to
 * save typed values needs to open it on the term list. A counter rather than a
 * flag, so asking twice opens it twice.
 */
export const ui = $state({
	/** Bumped to open the run options on the term list. */
	termList: 0
});

/** Open the run options on the term list, wherever the bar keeps them. */
export function showTermList(): void {
	ui.termList += 1;
}
