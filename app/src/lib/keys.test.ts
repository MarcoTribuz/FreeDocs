import { describe, expect, it } from 'vitest';
import { reviewKey } from './keys';

const press = (key: string, extra: Partial<Parameters<typeof reviewKey>[0]> = {}) =>
	reviewKey({ key, metaKey: false, ctrlKey: false, altKey: false, target: null, ...extra });

describe('reviewKey', () => {
	it('moves with arrows and j/k', () => {
		expect(press('j')).toBe('next');
		expect(press('ArrowUp')).toBe('previous');
	});
	it('ignores a chord, so the platform shortcuts still work', () => {
		expect(press('x', { metaKey: true })).toBeNull();
	});
	it('ignores keys typed into a field', () => {
		expect(press('x', { target: { tagName: 'INPUT' } as unknown as EventTarget })).toBeNull();
	});
	it('toggles with x and clears with Escape', () => {
		expect(press('x')).toBe('toggle');
		expect(press('Escape')).toBe('clear');
	});
});
