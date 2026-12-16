import { describe, expect, it } from 'vitest';
import { placeholdersByFinding } from './placeholders';

describe('placeholdersByFinding', () => {
	it('pins each placeholder on the finding with the same span', () => {
		const findings = [
			{ start: 0, end: 5 },
			{ start: 10, end: 20 },
			{ start: 30, end: 34 }
		];
		const planned = [
			{ start: 30, end: 34, placeholder: '[PERSON_1]' },
			{ start: 0, end: 5, placeholder: '[IBAN_1]' }
		];
		expect(placeholdersByFinding(findings, planned)).toEqual(['[IBAN_1]', null, '[PERSON_1]']);
	});

	it('matches nothing for a span that only overlaps', () => {
		// A reply for an inspection already replaced: the offsets moved by one.
		const findings = [{ start: 11, end: 20 }];
		const planned = [{ start: 10, end: 20, placeholder: '[EMAIL_1]' }];
		expect(placeholdersByFinding(findings, planned)).toEqual([null]);
	});
});
