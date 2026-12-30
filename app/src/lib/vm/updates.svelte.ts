import { platform, type UpdaterStatus } from '../platform';

/**
 * Whether this copy can update itself, and whether it looks on its own.
 *
 * Sparkle holds the answer and shows every window about it, in the system's
 * language; this only mirrors it. Asked again each time the settings open,
 * because Sparkle's own question on the second launch changes it from outside.
 */
class Updates {
	/** Null where there is no updater, which is every build but the macOS release. */
	status = $state<UpdaterStatus | null>(null);

	async refresh(): Promise<void> {
		this.status = await platform.updaterStatus();
	}

	async setAutomatic(on: boolean): Promise<void> {
		this.status = await platform.setAutomaticUpdates(on);
	}

	async check(): Promise<void> {
		await platform.checkForUpdates();
	}
}

export const updates = new Updates();
