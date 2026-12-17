/**
 * The review's keyboard contract, as one pure function.
 *
 * Two surfaces answer it — the extracted text and a PDF's drawn pages — and two
 * copies of a key map are two keyboards that drift apart. Pure so it is tested
 * in Node like the rest of the window's logic.
 */
export type ReviewKey = 'next' | 'previous' | 'first' | 'last' | 'toggle' | 'add' | 'fold' | 'clear';

export function reviewKey(event: {
	key: string;
	metaKey: boolean;
	ctrlKey: boolean;
	altKey: boolean;
	target: EventTarget | null;
}): ReviewKey | null {
	if (event.metaKey || event.ctrlKey || event.altKey) return null;
	const target = event.target as HTMLElement | null;
	if (
		target &&
		(target.tagName === 'INPUT' ||
			target.tagName === 'TEXTAREA' ||
			target.tagName === 'SELECT' ||
			target.isContentEditable)
	) {
		return null;
	}
	switch (event.key) {
		case 'ArrowDown':
		case 'ArrowRight':
		case 'j':
		case 'n':
			return 'next';
		case 'ArrowUp':
		case 'ArrowLeft':
		case 'k':
		case 'p':
			return 'previous';
		case 'Home':
			return 'first';
		case 'End':
			return 'last';
		// Not `k`, despite the mnemonic: anyone who uses vim will press it for
		// "previous", and the two would fight. `x` is "cross this one out".
		case 'x':
			return 'toggle';
		case 'a':
			return 'add';
		case 'f':
			return 'fold';
		case 'Escape':
			return 'clear';
		default:
			return null;
	}
}
