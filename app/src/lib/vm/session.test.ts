/**
 * The safety net for the MVVM refactor (docs/plans/frontend-mvvm.md, step 2).
 *
 * Each test drives a session action against the fake engine and pins two
 * things: the request body that crossed the pipe, and what the window still
 * holds afterwards. The ones about secrets are the reason this file exists. The
 * rules they check are each argued in app/CLAUDE.md, and until now nothing but
 * reading the code enforced them:
 *
 * - the key and restore passphrases live for one request and are gone after it,
 *   whatever the engine answered;
 * - the term list's passphrase lives until the list is locked, is replaced only
 *   when a change of passphrase succeeds, and is dropped when it was refused.
 *
 * When a step moves an action into a view model, the call in the test changes
 * and the assertions do not. Step 3 moved the term list into `vm/terms.svelte.ts`
 * and did exactly that.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NEEDS_OCR, type Capabilities } from '../engine';
import { FakeEngine, FakePlatform, refusal } from './testing';

const fakes = vi.hoisted(() => ({
	engine: null as unknown as FakeEngine,
	platform: null as unknown as FakePlatform
}));
vi.mock('@tauri-apps/api/core', () => ({
	invoke: (command: string, args: unknown) => fakes.engine.invoke(command, args)
}));
vi.mock('../platform', () => ({
	get platform() {
		return fakes.platform;
	}
}));

const app = await import('../app.svelte');
const { terms } = await import('./terms.svelte');
const { restore } = await import('./restore.svelte');
const { text } = await import('./text.svelte');
const { machine } = await import('./machine.svelte');
const { decisions } = await import('./decisions.svelte');
const { wizard } = await import('./wizard.svelte');
const { documents } = await import('./documents.svelte');
const { run } = await import('./run.svelte');
const { options } = await import('./options.svelte');

const LIST = '/firm/firm.fdterms';
const SECRET = 'correct horse battery';

beforeEach(async () => {
	fakes.engine = new FakeEngine()
		.answer('terms_lock', { locked: true, was_unlocked: true })
		.answer('terms_list', { path: LIST, count: 2, terms: [] });
	fakes.platform = new FakePlatform();
	machine.caps = { terms_available: true, passphrase_min_characters: 8 } as Capabilities;
	documents.files = [];
	await terms.close();
	fakes.engine.requests.length = 0;
});

async function unlocked(): Promise<void> {
	fakes.engine.answer('terms_unlock', { path: LIST, count: 2 });
	terms.path = LIST;
	terms.typePassphrase(SECRET);
	await terms.unlock();
	fakes.engine.requests.length = 0;
}

describe('the term list', () => {
	it('unlocks with the path and passphrase, and holds the passphrase for later saves', async () => {
		fakes.engine.answer('terms_unlock', { path: LIST, count: 2 });
		terms.path = LIST;
		terms.typePassphrase(SECRET);
		await terms.unlock();

		expect(fakes.engine.sent('terms_unlock')).toEqual([{ path: LIST, passphrase: SECRET }]);
		expect(terms.unlocked).toBe(true);
		expect(terms.count).toBe(2);
		expect(terms.passphrase).toBe(SECRET);
	});

	it('drops a refused passphrase and stays locked', async () => {
		fakes.engine.answer('terms_unlock', () => refusal('wrong passphrase'));
		terms.path = LIST;
		terms.typePassphrase('wrong but long');
		await terms.unlock();

		expect(terms.unlocked).toBe(false);
		expect(terms.passphrase).toBe('');
		expect(terms.problem).toBe('wrong passphrase');
	});

	it('does not ask the engine with a passphrase under the floor', async () => {
		terms.path = LIST;
		terms.typePassphrase('short');
		await terms.unlock();

		expect(terms.blocker).toBe('passphrase');
		expect(fakes.engine.requests).toEqual([]);
	});

	it('saves with the held passphrase', async () => {
		await unlocked();
		fakes.engine.answer('terms_update', { path: LIST, count: 3, added: 1, removed: 0 });
		terms.setNewValue('  Acme SA ');
		terms.setNewEntity('ORGANIZATION');
		await terms.add();

		expect(fakes.engine.sent('terms_update')).toEqual([
			{ passphrase: SECRET, add: [{ value: 'Acme SA', entity: 'ORGANIZATION' }], remove: [] }
		]);
		expect(terms.newValue).toBe('');
	});

	it('forgets the passphrase on lock, even when the engine fails to answer', async () => {
		await unlocked();
		fakes.engine.answer('terms_lock', () => refusal('engine gone'));
		await terms.lock();

		expect(fakes.engine.sent('terms_lock')).toEqual([{}]);
		expect(terms.unlocked).toBe(false);
		expect(terms.passphrase).toBe('');
		expect(terms.confirm).toBe('');
	});

	it('replaces the held passphrase only when the change succeeds', async () => {
		await unlocked();
		fakes.engine.answer('terms_rekey', () => refusal('the current passphrase is wrong'));
		terms.startRekey(true);
		terms.typeOld('not the one');
		terms.typeNext('a new passphrase');
		terms.typeNextConfirm('a new passphrase');
		await terms.rekey();

		expect(terms.passphrase).toBe(SECRET);
		expect([terms.old, terms.next, terms.nextConfirm]).toEqual(['', '', '']);

		fakes.engine.answer('terms_rekey', { path: LIST, count: 2 });
		terms.typeOld(SECRET);
		terms.typeNext('a new passphrase');
		terms.typeNextConfirm('a new passphrase');
		await terms.rekey();

		expect(fakes.engine.sent('terms_rekey').at(-1)).toEqual({ old: SECRET, new: 'a new passphrase' });
		expect(terms.passphrase).toBe('a new passphrase');
	});

	it('locks the previous list before another file is chosen', async () => {
		await unlocked();
		fakes.platform.pick('/elsewhere/other.fdterms');
		await terms.pickFile();

		expect(fakes.engine.sent('terms_lock')).toEqual([{}]);
		expect(terms.path).toBe('/elsewhere/other.fdterms');
		expect(terms.passphrase).toBe('');
	});

	it('locks when the window switches to restoring', async () => {
		await unlocked();
		app.setMode('restore');
		await vi.waitFor(() => expect(terms.unlocked).toBe(false));

		expect(terms.passphrase).toBe('');
		app.setMode('scrub');
	});
});

describe('a new term list', () => {
	it('is not created until the passphrase is typed twice the same', async () => {
		fakes.engine.answer('terms_create', { path: LIST, count: 0 });
		fakes.platform.pick(LIST);
		await terms.pickNewFile();
		terms.typePassphrase(SECRET);
		terms.typeConfirm('correct horse batteyr');
		await terms.unlock();

		expect(terms.blocker).toBe('mismatch');
		expect(fakes.engine.sent('terms_create')).toEqual([]);

		terms.typeConfirm(SECRET);
		await terms.unlock();

		expect(fakes.engine.sent('terms_create')).toEqual([{ path: LIST, passphrase: SECRET }]);
		expect(terms.confirm).toBe('');
		expect(decisions.addScope).toBe('list');
	});
});

describe("the review's invite", () => {
	it('sends typed values to the list once one is opened from it', async () => {
		decisions.setAddScope('document');
		terms.offerValues('/docs/offer.docx', [{ value: 'Acme SA', path: '/docs/offer.docx' }]);
		await unlocked();

		expect(decisions.addScope).toBe('list');
		expect(terms.offer?.values.map((item) => item.value)).toEqual(['Acme SA']);
		terms.dismissOffer();
		expect(terms.offer).toBeNull();
	});
});

describe('text mode', () => {
	const PASTED = 'pasted.txt';
	const answer = { ok: true, text: '[PERSON_1]', removed: 1, handle: 'h1' };

	beforeEach(() => {
		app.setMode('text');
		text.setPasted('Mario Rossi');
		decisions.keptSpans = { [PASTED]: [{ start: 0, end: 5, path: PASTED, text: 'Mario' }] };
		decisions.extraValues = { [PASTED]: [{ value: 'Rossi', path: PASTED }] };
		options.minConfidence = 0.5;
		options.reviewModel = '';
	});

	it('keeps the mapping in memory without asking for a key file', async () => {
		// A key file asked for in scrub mode must not leak into a text scrub
		// that chose to keep the mapping in memory instead.
		run.keyWanted = true;
		run.keyDir = '/keys';
		run.typeKeyPassphrase(SECRET);
		text.setKeep('memory');
		fakes.engine.answer('scrub_text', answer);
		await app.runScrub();

		const [sent] = fakes.engine.sent('scrub_text');
		expect(sent).toMatchObject({
			text: 'Mario Rossi',
			keep_spans: [{ start: 0, end: 5, path: PASTED, text: 'Mario' }],
			remove: [{ value: 'Rossi', path: PASTED }],
			min_confidence: 0.5,
			keep_map: true
		});
		expect(sent).not.toHaveProperty('map');
		expect(sent).not.toHaveProperty('map_passphrase');
		expect(wizard.step).toBe('result');
	});

	it('seals into a key file with the passphrase, then forgets it', async () => {
		text.setKeep('file');
		run.keyDir = '/keys';
		run.typeKeyPassphrase(SECRET);
		run.typeKeyConfirm(SECRET);
		fakes.engine.answer('scrub_text', { ...answer, handle: null, key_file: '/keys/t.fdmap' });
		await app.runScrub();

		expect(fakes.engine.sent('scrub_text')[0]).toMatchObject({ map: '/keys', map_passphrase: SECRET });
		expect(fakes.engine.sent('scrub_text')[0]).not.toHaveProperty('keep_map');
		expect(run.keyPassphrase).toBe('');
	});

	it('restores the reply from a held handle, or from the key file with its passphrase', async () => {
		fakes.engine.answer('scrub_text', answer);
		fakes.engine.answer('restore_text', { ok: true, text: 'Mario Rossi', restored: [], problems: [] });
		text.setKeep('memory');
		await app.runScrub();
		text.setReply('Dear [PERSON_1]');
		await text.restore();

		expect(fakes.engine.sent('restore_text')).toEqual([{ text: 'Dear [PERSON_1]', handle: 'h1' }]);
	});
});

describe('what this machine can do', () => {
	const caps = { terms_available: true, passphrase_min_characters: 8, ocr_available: false } as Capabilities;

	beforeEach(() => {
		fakes.engine
			.answer('capabilities', { ...caps, ocr_available: true })
			.answer('doctor', { checks: [] });
	});

	it('keeps a refused Tesseract as an enum and re-asks nothing about it', async () => {
		machine.caps = caps;
		fakes.platform.pick('/usr/local/bin/tesseract-5');
		fakes.engine.answer('use_tesseract', {
			accepted: false,
			refused: 'wrong_name',
			ocr_available: false,
			ocr_unavailable_reason: 'not found'
		});
		await machine.locateTesseract();

		expect(fakes.engine.sent('use_tesseract')).toEqual([{ path: '/usr/local/bin/tesseract-5' }]);
		expect(machine.tesseractRefusal).toBe('wrong_name');
	});

	it('clears a refused scan once a Tesseract is accepted, then re-checks', async () => {
		machine.caps = caps;
		wizard.problem = 'needs OCR';
		wizard.problemCode = NEEDS_OCR;
		fakes.platform.pick('/opt/homebrew/bin/tesseract');
		fakes.engine.answer('use_tesseract', {
			accepted: true,
			refused: null,
			ocr_available: true,
			ocr_unavailable_reason: null
		});
		await machine.locateTesseract();

		expect(wizard.problem).toBeNull();
		expect(fakes.engine.requests.map((r) => r.method)).toEqual(['use_tesseract', 'capabilities', 'doctor']);
		expect(machine.caps?.ocr_available).toBe(true);
		expect(machine.rechecking).toBe(false);
	});
});

describe('decisions about one occurrence', () => {
	// The engine counts code points; the review pane slices UTF-16. With an
	// emoji before the value the two disagree by one, and a decision built from
	// the rendering copy would describe text the person never saw.
	const DOC = '/docs/note.txt';
	const finding = {
		start: 2,
		end: 13,
		text: 'Mario Rossi',
		entity: 'PERSON',
		action: 'surrogate',
		confidence: 0.9,
		detector: 'gliner2:person',
		layer: 'L2'
	};

	beforeEach(() => {
		app.setMode('scrub');
		documents.files = [DOC];
		decisions.keptSpans = {};
		decisions.removedSpans = {};
		decisions.extraValues = {};
		fakes.engine.answer('inspect', { findings: [finding], text: '\u{1F600} Mario Rossi' });
	});

	it('keeps an occurrence by the engine offsets, past an emoji', async () => {
		await documents.loadInspection(DOC);
		const shown = documents.inspections[DOC].findings[0];
		decisions.toggleDecision(DOC, shown);
		await vi.waitFor(() => expect(fakes.engine.sent('inspect')).toHaveLength(2));

		expect(fakes.engine.sent('inspect')[1]).toMatchObject({
			path: DOC,
			keep_spans: [{ start: 2, end: 13, text: 'Mario Rossi', path: DOC }]
		});
	});

	it('puts the decisions back with the documents on Undo, and drops them with one file', async () => {
		await documents.loadInspection(DOC);
		decisions.toggleSpan(DOC, documents.inspections[DOC].findings[0]);
		decisions.removeSurvivor(DOC, 'Rossi', 'PERSON');
		app.clearFiles();
		expect(decisions.keptSpans).toEqual({});

		documents.undo?.restore();
		expect(decisions.keptSpans[DOC]).toHaveLength(1);
		expect(decisions.extraValues[DOC]).toEqual([{ value: 'Rossi', entity: 'PERSON', path: DOC }]);

		app.removeFile(DOC);
		expect(decisions.keptSpans).toEqual({});
		expect(decisions.extraValues).toEqual({});
	});

	it('asks for the text the review renders, and nothing more than that file', async () => {
		await documents.loadInspection(DOC);

		expect(fakes.engine.sent('inspect')[0]).toMatchObject({ path: DOC, include_text: true });
		expect(fakes.engine.sent('inspect')[0]).not.toHaveProperty('keep_spans');
	});
});

describe('the restore passphrase', () => {
	beforeEach(() => {
		restore.file = '/back/reply.docx';
		restore.map = '/keys/offer.fdmap';
		restore.typePassphrase(SECRET);
	});

	it('is sent once and forgotten after a refusal', async () => {
		fakes.platform.pick('/out');
		fakes.engine.answer('restore', () => refusal('wrong passphrase'));
		await restore.run();

		expect(fakes.engine.sent('restore')).toHaveLength(1);
		expect(fakes.engine.sent('restore')[0]).toMatchObject({ passphrase: SECRET });
		expect(restore.passphrase).toBe('');
	});

	it('is kept when the folder dialog is dismissed, since nothing was sent', async () => {
		fakes.platform.pick(null);
		await restore.run();

		expect(fakes.engine.requests).toEqual([]);
		expect(restore.passphrase).toBe(SECRET);
	});
});
