import { describe, expect, it } from 'vitest';
import { alreadyRemoved, selectedValue } from './selection';

describe('selectedValue', () => {
	it('collapses a selection across a line break into one value', () => {
		expect(selectedValue('  Mario\n  Rossi \t')).toBe('Mario Rossi');
	});
	it('refuses an empty selection', () => {
		expect(selectedValue(' \n ')).toBeNull();
	});
	it('refuses a selection longer than a value can be, counting code points', () => {
		expect(selectedValue('😀'.repeat(5), 5)).toBe('😀😀😀😀😀');
		expect(selectedValue('😀'.repeat(6), 5)).toBeNull();
	});
});

describe('alreadyRemoved', () => {
	const findings = [
		{ text: 'Mario Rossi', action: 'surrogate' },
		{ text: 'Software Engineer', action: 'report' }
	];
	it('knows a value that is already going, whatever its case', () => {
		expect(alreadyRemoved('MARIO ROSSI', findings)).toBe(true);
	});
	it('still offers a flagged value, which is not removed', () => {
		expect(alreadyRemoved('Software Engineer', findings)).toBe(false);
	});
	it('offers a value nothing found', () => {
		expect(alreadyRemoved('Acme', findings)).toBe(false);
	});
});
