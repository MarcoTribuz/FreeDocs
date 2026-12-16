/**
 * What a text selection in the document preview becomes when a person removes
 * it from the right-click menu.
 *
 * Pure, so it is tested. Whitespace is collapsed because a selection across a
 * line break carries the break, and a removal is a value, not a layout. Nothing
 * here decides whether the value is confidential: the engine matches it.
 */
export function selectedValue(raw: string, max = 500): string | null {
	const value = raw.replace(/\s+/g, ' ').trim();
	if (!value || [...value].length > max) return null;
	return value;
}
