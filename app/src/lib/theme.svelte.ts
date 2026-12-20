import { browser } from '$app/environment';
import { getCurrentWindow } from '@tauri-apps/api/window';

/**
 * Which theme the window uses, and where that choice is kept.
 *
 * `system` is a real third state rather than "no preference": the media query is
 * listened to, so changing the OS theme while the window is open follows it.
 * Because a resolved value is always written to `data-theme`, the stylesheet
 * needs exactly two blocks and a manual choice wins in both directions by
 * construction — forcing light on a dark OS is the same code path as the
 * reverse, which a `prefers-color-scheme` block cannot do without a second copy
 * of the palette.
 *
 * The preference lives in `localStorage`, not in `@tauri-apps/plugin-store`:
 * that would add a Rust dependency, a capability entry, and an *async* read at
 * boot — which reintroduces the flash of the wrong theme that stamping the
 * attribute before the first render exists to avoid. Two enum values do not
 * need a file format.
 */

export type ThemePreference = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

const KEY = 'freedocs.theme';

const query = browser ? window.matchMedia('(prefers-color-scheme: dark)') : null;

function read(): ThemePreference {
	if (!browser) return 'system';
	const raw = localStorage.getItem(KEY);
	return raw === 'light' || raw === 'dark' || raw === 'system' ? raw : 'system';
}

let preference = $state<ThemePreference>(read());
let systemDark = $state(query?.matches ?? false);

const resolved = $derived<ResolvedTheme>(
	preference === 'system' ? (systemDark ? 'dark' : 'light') : preference
);

/**
 * Written from an explicit call rather than from an `$effect`.
 *
 * The attribute has to be correct before the first component renders, and an
 * effect only runs after one. So this is called once at module load — which is
 * during `+layout.svelte`'s import, before any markup exists — and again
 * whenever the preference or the OS answer changes.
 */
function apply(): void {
	if (!browser) return;
	document.documentElement.dataset.theme =
		preference === 'system' ? (query?.matches ? 'dark' : 'light') : preference;
	// A frame later, not now: +layout.svelte imports this module before
	// app.css, so at the first call --bar-bg does not exist yet.
	requestAnimationFrame(paintTitleBar);
}

/**
 * The macOS title bar is transparent (`titleBarStyle` in tauri.conf.json), so
 * what shows through it is the native window's background colour, which the
 * config can only fix once. The top bar under it is not one colour: dark mode
 * takes it a step darker so it still separates from a page that is itself
 * petrol. A fixed colour left a visible seam in one theme or the other, so the
 * window takes whatever `--bar-bg` resolved to, read from the stylesheet rather
 * than repeated here, which keeps app.css the only place the colour lives.
 *
 * Outside Tauri (vitest, a plain browser on the dev server) there is no native
 * window, and a title bar that keeps its config colour is harmless, so a
 * failure is ignored rather than reported. An empty --bar-bg is the same case.
 */
function paintTitleBar(): void {
	if (!('__TAURI_INTERNALS__' in window)) return;
	const colour = getComputedStyle(document.documentElement)
		.getPropertyValue('--bar-bg')
		.trim();
	if (!colour) return;
	getCurrentWindow()
		.setBackgroundColor(colour)
		.catch(() => {});
}

if (query) {
	query.addEventListener('change', (event) => {
		systemDark = event.matches;
		apply();
	});
}

apply();

export const theme = {
	get preference(): ThemePreference {
		return preference;
	},
	/** What is actually on screen, which is what a toggle's label should read. */
	get resolved(): ResolvedTheme {
		return resolved;
	},
	set(next: ThemePreference): void {
		preference = next;
		if (browser) localStorage.setItem(KEY, next);
		apply();
	}
};
