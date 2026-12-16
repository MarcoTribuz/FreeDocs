import { describe, expect, it } from 'vitest';
import { selectedValue } from './selection';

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
