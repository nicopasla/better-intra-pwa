/**
 * Per-account localStorage values (friends list/cache, eval cache, dismissals).
 *
 * The key embeds the signed-in login so cached user data can never be read by
 * a different account on the same device. Values are JSON-encoded. Legacy
 * unscoped keys from older versions are removed when this module's cleanup
 * runs.
 */

import { getSession } from "../api.ts";

const PREFIX = "ft_pwa_user_";

const LEGACY_KEYS = [
  "FRIENDS_LIST",
  "FRIENDS_DATA_CACHE",
  "ft_pwa_evals",
  "ft_pwa_evals_done",
];

function keyFor(key: string): string | null {
  const login = getSession()?.login?.trim().toLowerCase();
  return login ? `${PREFIX}${login}:${key}` : null;
}

export function readUserStorage<T>(key: string): T | null {
  const storageKey = keyFor(key);
  if (!storageKey) return null;
  try {
    const raw = localStorage.getItem(storageKey);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function writeUserStorage(key: string, value: unknown): void {
  const storageKey = keyFor(key);
  if (!storageKey) return;
  try {
    localStorage.setItem(storageKey, JSON.stringify(value));
  } catch {
    /* quota / private mode */
  }
}

export function removeUserStorage(key: string): void {
  const storageKey = keyFor(key);
  if (!storageKey) return;
  try {
    localStorage.removeItem(storageKey);
  } catch {
    /* ignore */
  }
}

/** True when a storage event key is the per-account entry for `key`. */
export function isUserStorageKey(eventKey: string, key: string): boolean {
  return (
    eventKey.startsWith(PREFIX) &&
    eventKey.endsWith(`:${key}`) &&
    eventKey.length > PREFIX.length + key.length + 1
  );
}

/** Drops any unscoped caches left behind by older PWA versions. */
export function purgeLegacyUserStorage(): void {
  try {
    for (const key of LEGACY_KEYS) localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

/** Purges all cached user data on this device (called on logout/expiry). */
export function clearUserStorage(): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (
        key &&
        (key.startsWith(PREFIX) || key.startsWith("ft_pwa_cache_"))
      ) {
        keys.push(key);
      }
    }
    for (const key of keys) localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
  purgeLegacyUserStorage();
  try {
    sessionStorage.removeItem("ft_pwa_user_profile");
  } catch {
    /* ignore */
  }
}
