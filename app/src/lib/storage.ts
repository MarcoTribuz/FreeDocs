/**
 * `localStorage`, for the few preferences the window remembers: the theme, the
 * language, the Tesseract path, the term list's path, where a typed value goes.
 *
 * Never a secret and never an entry of the term list: what is written here is a
 * plaintext file in the webview's profile. Every call tolerates a storage that
 * is missing (vitest, a locked-down profile) or refuses (quota), because a
 * preference that cannot be stored is one that does not survive the session,
 * and nothing else depends on it.
 */
export function available(): boolean {
	try {
		return typeof localStorage !== 'undefined';
	} catch {
		return false;
	}
}

export function read(key: string): string | null {
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
}

export function write(key: string, value: string): void {
	try {
		localStorage.setItem(key, value);
	} catch {
		// See above.
	}
}

export function remove(key: string): void {
	try {
		localStorage.removeItem(key);
	} catch {
		// See above.
	}
}
