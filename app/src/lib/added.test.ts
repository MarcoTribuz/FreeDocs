import { describe, expect, it } from 'vitest';
import type { Inspection } from './engine';
import {
	byFrequency,
	findingAt,
	firstOccurrence,
	looksLikeRegister,
	toggled,
	usageByValue
} from './added';

const finding = (start: number, end: number) => ({
	start,
	end,
	text: 'x',
	entity: 'PERSON',
	action: 'surrogate' as const,
	confidence: 1,
	detector: 'human',
	layer: 'H'
});

const inspection = {
	findings: [finding(2, 13), finding(20, 25)],
	removals: [
		{ value: 'Mario Rossi', first: 2, present: true, removed: 1 },
		{ value: 'Nowhere', first: null, present: false, removed: 0 }
	]
} as unknown as Inspection;

describe('the add-a-value pane', () => {
	it('finds a finding by the engine offset it starts at, past an emoji', () => {
		// The paste is "😀 Mario Rossi": the engine says 2, UTF-16 would say 3.
		expect(findingAt(inspection, 2)).toBe(0);
		expect(findingAt(inspection, 3)).toBeNull();
		expect(findingAt(inspection, null)).toBeNull();
		expect(findingAt(null, 2)).toBeNull();
	});

	it('jumps to a typed value only when it occurs', () => {
		const usage = usageByValue(inspection);
		expect(firstOccurrence(inspection, usage.get('Mario Rossi'))).toBe(0);
		expect(firstOccurrence(inspection, usage.get('Nowhere'))).toBeNull();
		expect(firstOccurrence(inspection, undefined)).toBeNull();
	});

	it('offers the term list at five values, or one typed into two documents', () => {
		const once = () => 1;
		expect(looksLikeRegister(['a', 'b', 'c', 'd'], once)).toBe(false);
		expect(looksLikeRegister(['a', 'b', 'c', 'd', 'e'], once)).toBe(true);
		expect(looksLikeRegister(['a'], (value) => (value === 'a' ? 2 : 1))).toBe(true);
	});

	it('switches one value in a set without changing the original', () => {
		const start = new Set(['a']);
		expect([...toggled(start, 'b')]).toEqual(['a', 'b']);
		expect([...toggled(start, 'a')]).toEqual([]);
		expect([...start]).toEqual(['a']);
	});

	it('lists the most frequent type first, ties alphabetical', () => {
		expect(
			byFrequency([
				['PERSON', 2, 'surrogate'],
				['IBAN', 5, 'redact'],
				['EMAIL', 2, 'redact']
			]).map(([entity]) => entity)
		).toEqual(['IBAN', 'EMAIL', 'PERSON']);
	});
});
