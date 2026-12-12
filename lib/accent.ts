import { getSession } from "../api.ts";
import { getBlob } from "../data.ts";
import { contrastText } from "../views/logtime-feature/color.ts";

/**
 * App-wide accent colour.
 *
 * The accent is the user's logtime calendar colour (the same one the extension
 * uses for its calendar and profile card). It replaces daisyUI's `primary` and
 * `accent` tokens on <html>, so every button, tab, dock item, badge and focus
 * ring follows it. Base/semantic colours (info, success, warning, error) and
 * the selected theme preset are untouched.
 */

export const ACCENT_DEFAULT = "#00BABC";

const STORAGE_KEY = "ft_accent";
const HEX3 = /^#([0-9a-f]{3})$/i;
const HEX6 = /^#([0-9a-f]{6})$/i;

/** Normalizes #rgb / #rrggbb; anything else falls back to the 42 teal. */
export function normalizeAccent(value: unknown): string {
  if (typeof value !== "string") return ACCENT_DEFAULT;
  const raw = value.trim();
  if (HEX6.test(raw)) return raw;
  const short = HEX3.exec(raw);
  if (short) return "#" + short[1].split("").map((c) => c + c).join("");
  return ACCENT_DEFAULT;
}

/** The accent stored in the shared cloud settings blob. */
export function accentFromSettings(
  settings: Record<string, unknown> | null | undefined,
): string {
  return normalizeAccent(settings?.LOGTIME_CALENDAR_COLOR);
}

let current = ACCENT_DEFAULT;

/** The accent currently applied to the document. */
export function currentAccent(): string {
  return current;
}

/** Applies the accent to the daisyUI tokens and caches it for the next paint. */
export function applyAccent(color: string, persist = true): void {
  const accent = normalizeAccent(color);
  current = accent;
  const content = contrastText(accent);
  const root = document.documentElement;
  root.style.setProperty("--color-primary", accent);
  root.style.setProperty("--color-primary-content", content);
  root.style.setProperty("--color-accent", accent);
  root.style.setProperty("--color-accent-content", content);
  if (!persist) return;
  try {
    localStorage.setItem(STORAGE_KEY, accent);
  } catch {
    /* quota / private mode */
  }
}

export function applyAccentFromSettings(
  settings: Record<string, unknown> | null | undefined,
): void {
  applyAccent(accentFromSettings(settings));
}

let sync: Promise<void> | null = null;

/**
 * Pulls the shared settings blob once so tabs other than Home still get the
 * latest accent. Failures keep the cached colour.
 */
export function syncAccentFromCloud(): Promise<void> {
  if (!getSession()) return Promise.resolve();
  if (sync) return sync;
  sync = (async () => {
    try {
      const blob = await getBlob();
      applyAccentFromSettings(blob.settings as Record<string, unknown>);
    } catch {
      /* keep the cached accent */
    } finally {
      sync = null;
    }
  })();
  return sync;
}

/** Applies the cached accent (or the default) and refreshes it from the cloud. */
export function initAccent(): void {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(STORAGE_KEY);
  } catch {
    /* quota / private mode */
  }
  applyAccent(stored ?? ACCENT_DEFAULT, false);
  void syncAccentFromCloud();
}
