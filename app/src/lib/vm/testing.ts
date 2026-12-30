/**
 * A fake engine and a fake platform for view-model tests.
 *
 * The fake sits where the real pipe starts: Tauri's `invoke('engine_request',
 * { method, params })`, which every function in `engine.ts` ends in. So a test
 * drives the real `engine.ts` (its parameter mapping, its error parsing) and
 * pins the request body that would have crossed to Python. That is the check the
 * MVVM refactor needs most: every step must leave the wire unchanged, and a
 * recorded body is a byte-for-byte statement of what was sent.
 *
 * Wire it in a test file with a hoisted mock, since `vi.mock` runs before
 * imports:
 *
 *     const engine = vi.hoisted(() => ({ fake: null as FakeEngine | null }));
 *     vi.mock('@tauri-apps/api/core', () => ({
 *         invoke: (command: string, args: unknown) => engine.fake!.invoke(command, args)
 *     }));
 *
 * A request with no answer configured fails the test loudly rather than
 * resolving to `undefined`: a view model that sent something unexpected should
 * be seen, not absorbed.
 */
import type { OpenDialogOptions, Platform, SaveDialogOptions, UpdaterStatus } from '../platform';

export interface Request {
	method: string;
	params: Record<string, unknown>;
}

type Answer = unknown | ((params: Record<string, unknown>) => unknown);

/** What the engine answers with an error: the shape the Rust layer serialises. */
export function refusal(message: string, code: number | null = null): never {
	throw JSON.stringify({ message, code });
}

export class FakeEngine {
	readonly requests: Request[] = [];
	#answers = new Map<string, Answer>();

	/** Answer `method` with a value, or with a function of the params; it may throw. */
	answer(method: string, answer: Answer): this {
		this.#answers.set(method, answer);
		return this;
	}

	/** Every request for one method, in order. */
	sent(method: string): Record<string, unknown>[] {
		return this.requests.filter((request) => request.method === method).map((r) => r.params);
	}

	async invoke(command: string, args: unknown): Promise<unknown> {
		if (command !== 'engine_request') throw new Error(`fake engine: unexpected command ${command}`);
		const { method, params } = args as Request;
		this.requests.push({ method, params: structuredClone(params) });
		if (!this.#answers.has(method)) throw new Error(`fake engine: no answer for ${method}`);
		const answer = this.#answers.get(method);
		return typeof answer === 'function' ? answer(params) : structuredClone(answer);
	}
}

/** A platform whose dialogs return what the test queued, in order. */
export class FakePlatform implements Platform {
	readonly revealed: string[] = [];
	readonly painted: string[] = [];
	readonly dialogs: (OpenDialogOptions | SaveDialogOptions)[] = [];
	#picks: (string | string[] | null)[] = [];

	/** The next dialog's result; null is the person dismissing it. */
	pick(...results: (string | string[] | null)[]): this {
		this.#picks.push(...results);
		return this;
	}

	#next(options: OpenDialogOptions | SaveDialogOptions): Promise<never> {
		this.dialogs.push(options);
		if (this.#picks.length === 0) throw new Error('fake platform: a dialog opened with no result queued');
		return Promise.resolve(this.#picks.shift() as never);
	}

	choose = ((options: OpenDialogOptions) => this.#next(options)) as Platform['choose'];
	chooseTarget = (options: SaveDialogOptions) => this.#next(options);
	revealInFolder = async (path: string) => {
		this.revealed.push(path);
	};
	onFilesDropped = async () => () => {};
	paintWindow = async (colour: string) => {
		this.painted.push(colour);
	};

	/** Null, as in every build but the macOS release, until a test sets it. */
	updater: UpdaterStatus | null = null;
	updaterStatus = async () => this.updater;
	setAutomaticUpdates = async (on: boolean) => {
		if (this.updater) this.updater = { automatic: on };
		return this.updater;
	};
	checkForUpdates = async () => {};
}
