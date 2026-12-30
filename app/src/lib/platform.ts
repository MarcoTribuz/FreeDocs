import { invoke } from '@tauri-apps/api/core';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { open, save, type OpenDialogOptions, type SaveDialogOptions } from '@tauri-apps/plugin-dialog';
import { revealItemInDir } from '@tauri-apps/plugin-opener';

export type { OpenDialogOptions, SaveDialogOptions };

export interface UpdaterStatus {
	/** Whether Sparkle looks for a new version on its own. */
	automatic: boolean;
}

/**
 * Everything the window asks of the operating system, apart from the engine.
 *
 * Before this module the Tauri imports were spread over a view model, the theme
 * and three screens, so a view could call the platform without passing through
 * anything that might want to know (`docs/plans/frontend-mvvm.md`, drift 3),
 * and no view model could be tested without mocking four packages. Now the
 * engine pipe is `engine.ts`, the rest is here, and a check in `npm run check`
 * refuses a `@tauri-apps` import anywhere else.
 *
 * `Platform` is an interface so a view model can be handed a fake one. The
 * clipboard is not here: it is a web API (`clipboard.ts` says why no plugin).
 */
export interface Platform {
	/** One or more existing files or a directory; null when the dialog is dismissed. */
	choose(options: OpenDialogOptions & { multiple: true }): Promise<string[] | null>;
	choose(options: OpenDialogOptions & { multiple?: false }): Promise<string | null>;
	/** A file that may not exist yet; null when the dialog is dismissed. */
	chooseTarget(options: SaveDialogOptions): Promise<string | null>;
	/** Show a written file in Finder or Explorer. */
	revealInFolder(path: string): Promise<void>;
	/** Paths dropped on the window. Resolves to the unsubscribe function. */
	onFilesDropped(handler: (paths: string[]) => void): Promise<() => void>;
	/** The native window's background, which shows through the macOS title bar. */
	paintWindow(colour: string): Promise<void>;
	/** Null when this build cannot update itself. */
	updaterStatus(): Promise<UpdaterStatus | null>;
	setAutomaticUpdates(on: boolean): Promise<UpdaterStatus | null>;
	/** Look now. The answer appears in Sparkle's own window. */
	checkForUpdates(): Promise<void>;
}

export const tauriPlatform: Platform = {
	choose: ((options: OpenDialogOptions) => open(options)) as Platform['choose'],
	chooseTarget: (options) => save(options),
	revealInFolder: (path) => revealItemInDir(path),
	onFilesDropped: (handler) =>
		getCurrentWebview().onDragDropEvent((event) => {
			if (event.payload.type === 'drop') handler(event.payload.paths);
		}),
	paintWindow: (colour) => getCurrentWindow().setBackgroundColor(colour),
	updaterStatus: () => invoke('updater_status'),
	setAutomaticUpdates: (on) => invoke('updater_set_automatic', { on }),
	checkForUpdates: () => invoke('updater_check')
};

/** The platform the running window uses. A test passes its own instead. */
export const platform: Platform = tauriPlatform;
