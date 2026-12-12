import { getSession } from "../api.ts";
import { getBlob, updateBlob } from "../data.ts";
import { contrastText } from "../views/logtime-feature/color.ts";

/**
 * App-wide accent colour.
 *
 * A custom accent (the user's logtime calendar colour) replaces daisyUI's
 * `primary` and `accent` tokens on <html>, so every button, tab, dock item,
 * badge and focus ring follows it. When no custom accent is chosen — the
 * "default" swatch — the overrides are removed and the selections fall back to
 * the colours of the theme preset the user picked. Semantic colours (info,
 * success, warning, error) are never touched.
 */

/** 42 teal: the fallback for cached/invalid values. */
export const ACCENT_DEFAULT = "#00BABC";

/** Swatches offered wherever the accent is picked ("default" is the theme). */
export const ACCENT_PRESETS = [
  "#4352FF",
  "#A855F7",
  "#EC4899",
  "#F59E0B",
  "#22C55E",
];

const STORAGE_KEY = "ft_accent";
const HEX3 = /^#([0-9a-f]{3})$/i;
const HEX6 = /^#([0-9a-f]{6})$/i;

/** A valid #rgb / #rrggbb accent, or null. */
function validAccent(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  if (HEX6.test(raw)) return raw;
  const short = HEX3.exec(raw);
  if (short) return "#" + short[1].split("").map((c) => c + c).join("");
  return null;
}

/** Normalizes #rgb / #rrggbb; anything else falls back to the 42 teal. */
export function normalizeAccent(value: unknown): string {
  return validAccent(value) ?? ACCENT_DEFAULT;
}

/**
 * The custom accent stored in the shared cloud settings blob, or null to follow
 * the theme. `PROFILE_USE_CUSTOM_COLOR` is the extension's "use custom colour
 * on card" toggle, so the two apps agree on what "default" means.
 */
export function accentFromSettings(
  settings: Record<string, unknown> | null | undefined,
): string | null {
  const s = settings ?? {};
  if (s.PROFILE_USE_CUSTOM_COLOR === false) return null;
  return validAccent(s.LOGTIME_CALENDAR_COLOR);
}

/** The theme's own primary colour; ignores any accent override on <html>. */
let themeProbe = "";
let themeColor = ACCENT_DEFAULT;

export function themeAccentColor(): string {
  const root = document.documentElement;
  const probe = `${root.dataset.theme ?? ""}|${root.dataset.mode ?? ""}`;
  if (probe === themeProbe) return themeColor;
  const saved = root.style.getPropertyValue("--color-primary");
  if (saved) root.style.removeProperty("--color-primary");
  const value =
    getComputedStyle(root).getPropertyValue("--color-primary").trim() ||
    ACCENT_DEFAULT;
  if (saved) root.style.setProperty("--color-primary", saved);
  themeProbe = probe;
  themeColor = value;
  return value;
}

/** null = follow the theme preset's colours. */
let current: string | null = null;

/** Views that need to repaint when the accent changes. */
type AccentListener = (accent: string | null) => void;
const listeners = new Set<AccentListener>();

/** Subscribes to accent changes; returns an unsubscribe function. */
export function onAccentChange(listener: AccentListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The custom accent currently applied, or null when following the theme. */
export function currentAccent(): string | null {
  return current;
}

/** Applies a custom accent (or clears it with null) and caches the choice. */
export function applyAccent(color: string | null, persist = true): void {
  const accent = color === null ? null : normalizeAccent(color);
  const changed = accent !== current;
  current = accent;
  const root = document.documentElement;
  if (accent) {
    const content = contrastText(accent);
    root.style.setProperty("--color-primary", accent);
    root.style.setProperty("--color-primary-content", content);
    root.style.setProperty("--color-accent", accent);
    root.style.setProperty("--color-accent-content", content);
  } else {
    for (const property of [
      "--color-primary",
      "--color-primary-content",
      "--color-accent",
      "--color-accent-content",
    ]) {
      root.style.removeProperty(property);
    }
  }
  if (persist) {
    try {
      if (accent) localStorage.setItem(STORAGE_KEY, accent);
      else localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* quota / private mode */
    }
  }
  if (!changed) return;
  for (const listener of listeners) listener(accent);
}

export function applyAccentFromSettings(
  settings: Record<string, unknown> | null | undefined,
): void {
  applyAccent(accentFromSettings(settings));
}

/** Saves the accent to the shared cloud blob (retrying a revision conflict). */
export async function writeAccent(color: string | null): Promise<void> {
  const accent = color === null ? null : normalizeAccent(color);
  const patch = accent
    ? { LOGTIME_CALENDAR_COLOR: accent, PROFILE_USE_CUSTOM_COLOR: true }
    : { PROFILE_USE_CUSTOM_COLOR: false };
  for (let attempt = 0; ; attempt++) {
    try {
      await updateBlob(patch);
      break;
    } catch (error) {
      if (attempt === 0 && (error as Error | null)?.message === "conflict") {
        continue;
      }
      throw error;
    }
  }
  applyAccent(accent);
}

let sync: Promise<void> | null = null;

/**
 * Pulls the shared settings blob once so tabs other than Home still get the
 * latest accent. Failures keep the cached choice.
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

/** Applies the cached accent (or the theme default) and refreshes from cloud. */
export function initAccent(): void {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(STORAGE_KEY);
  } catch {
    /* quota / private mode */
  }
  applyAccent(validAccent(stored), false);
  void syncAccentFromCloud();
}
