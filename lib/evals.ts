import type { UpcomingEval } from "../data.ts";
import { readUserStorage, writeUserStorage } from "../lib/user-storage.ts";

const CACHE_KEY = "ft_pwa_evals";
const DONE_KEY = "ft_pwa_evals_done";
/** Same window the worker returns for the "Past" section. */
const HISTORY_DAYS = 30;
const HISTORY_MS = HISTORY_DAYS * 86_400_000;

/**
 * Evals the user dismissed. Dismissing only removes an eval from the active
 * list: it stays in the cache (and therefore in the "Past" history).
 */
export function getDoneEvals(): number[] {
  const raw = readUserStorage<number[]>(DONE_KEY);
  return Array.isArray(raw)
    ? raw.filter((id): id is number => Number.isFinite(id))
    : [];
}

/**
 * Replaces the persisted eval cache with the freshly-fetched snapshot
 * (upcoming plus the worker's 30-day history). Replacing — rather than merging
 * — keeps cancelled evals from lingering and prevents another account's cache
 * from leaking into this one. Dismissals stay separate and are pruned once
 * their eval ages out of the window.
 */
export function mergeEvals(fresh: UpcomingEval[]): UpcomingEval[] {
  const byId = new Map<number, UpcomingEval>();
  for (const e of fresh) {
    if (e && Number.isFinite(e.id)) byId.set(e.id, e);
  }
  const cutoff = Date.now() - HISTORY_MS;
  const snapshot = [...byId.values()]
    .filter((e) => new Date(e.beginAt).getTime() >= cutoff)
    .sort(
      (a, b) => new Date(a.beginAt).getTime() - new Date(b.beginAt).getTime(),
    );
  writeUserStorage(CACHE_KEY, snapshot);

  // Dismissals whose eval has aged out of the window are pointless.
  const done = getDoneEvals();
  const live = new Set(snapshot.map((e) => e.id));
  const kept = done.filter((id) => live.has(id));
  if (kept.length !== done.length) writeUserStorage(DONE_KEY, kept);

  return snapshot;
}

/** Marks an eval as handled: it leaves the active list, but stays in the history. */
export function markEvalDone(id: number): void {
  const done = getDoneEvals();
  if (done.includes(id)) return;
  writeUserStorage(DONE_KEY, [...done, id]);
}
