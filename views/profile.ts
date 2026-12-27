import { html } from "lit-html";
import { unsafeHTML } from "lit-html/directives/unsafe-html.js";
import { Me, ProfileStats, me, outstandingIds, profileStats } from "../data.ts";
import { refresh } from "../refresh.ts";
import { currentTab, projectHref } from "../shell.ts";
import { getSession } from "../api.ts";
import { readScopedCache, writeCache } from "../lib/cache.ts";
import { isRetryableError, friendlyError, Retrier } from "../lib/retry.ts";
import { observeTabsOverflow, segmentedTabs } from "../lib/segmented-tabs.ts";
import { dateTime } from "../lib/format.ts";
import { profileTabSkeleton } from "../lib/skeletons.ts";
import {
  earnedSchoolBadges,
  SCHOOL_BADGES_REPO_URL,
  type SchoolBadge,
  type SchoolBadgeTier,
} from "../lib/school-badges.ts";
import TROPHY_SVG from "../assets/trophy.svg?raw";
import RETRY_SVG from "../assets/retry.svg?raw";

type SubTab = "evaluations" | "projects" | "achievements";

const SUB_TABS: { id: SubTab; label: string }[] = [
  { id: "evaluations", label: "Evaluations" },
  { id: "projects", label: "Projects" },
  { id: "achievements", label: "Achievements" },
];

let meData: Me | null = null;
let stats: ProfileStats | null = null;
let loading = true;
let error = "";
let stale = false;
let started = false;
let tabsOverflowing = false;
let tabsObserver: ResizeObserver | null = null;

const storedSub = (): SubTab => {
  const v = localStorage.getItem(PROFILE_SUB_TAB_KEY);
  return SUB_TABS.some((t) => t.id === v) ? (v as SubTab) : "evaluations";
};
const PROFILE_SUB_TAB_KEY = "PROFILE_SUB_TAB";
const isSubTab = (value: string | null): value is SubTab =>
  SUB_TABS.some((t) => t.id === value);

let appliedTabQuery = "";

/** Deep link from a push: `#/profile?tab=projects`. */
function applyTabFromHash(): boolean {
  const query = location.hash.split("?")[1] ?? "";
  if (!query) {
    appliedTabQuery = "";
    return false;
  }
  if (query === appliedTabQuery) return false;
  appliedTabQuery = query;

  const tab = new URLSearchParams(query).get("tab");
  if (!isSubTab(tab) || tab === subTab) return false;

  subTab = tab;
  localStorage.setItem(PROFILE_SUB_TAB_KEY, tab);
  return true;
}

let subTab: SubTab = storedSub();
applyTabFromHash();
window.addEventListener("hashchange", () => {
  if (applyTabFromHash()) refresh();
});

export function switchSubTab(tab: SubTab): void {
  subTab = tab;
  localStorage.setItem(PROFILE_SUB_TAB_KEY, tab);
  refresh();
}

export function profileView(): unknown {
  applyTabFromHash();
  if (loading && !meData) return profileTabSkeleton("Loading your profile");
  if (!meData) {
    return html`<div class="card bg-base-100 shadow-xl">
      <div class="card-body ft-card-tight items-center gap-3">
        <p class="text-sm opacity-70">Couldn't load your profile.</p>
        <p class="text-xs text-error">${error}</p>
        <button
          class="btn btn-sm btn-outline"
          @click=${() => loadProfile(true)}
        >
          Retry
        </button>
      </div>
    </div>`;
  }
  const m = meData;
  return html`
    <div class="profile-feature flex flex-col">
      ${subTab === "evaluations"
        ? evaluationsTab()
        : subTab === "projects"
          ? projectsTab(m, stale)
          : achievementsTab(m, stale)}
    </div>
  `;
}

function staleBanner() {
  if (!navigator.onLine) return "";
  return html`<div class="alert alert-warning alert-soft mb-3 py-2 text-sm">
    <span class="flex-1">Couldn't refresh. Showing saved data.</span>
    <button class="btn btn-xs btn-outline" @click=${() => loadProfile(true)}>
      Retry
    </button>
  </div>`;
}

/** The profile sub-tab bar, rendered by the shell above the dock. */
export function profileBottomBar(): unknown {
  if (!meData) return "";
  return html`
    <div class="ft-subtabs px-4 pb-2">
      ${segmentedTabs({
        tabs: SUB_TABS,
        active: subTab,
        overflowing: tabsOverflowing,
        onSwitch: switchSubTab,
      })}
    </div>
  `;
}

/** Re-attach the tab-overflow observer after each render. */
export function profileAttachObservers(): void {
  if (tabsObserver) {
    tabsObserver.disconnect();
    tabsObserver = null;
  }
  tabsObserver = observeTabsOverflow(
    ".ft-subtabs .segmented-tabs-host",
    SUB_TABS.map((t) => t.label),
    (overflowing) => {
      if (overflowing === tabsOverflowing) return;
      tabsOverflowing = overflowing;
      refresh();
    },
  );
}

const PROFILE_CACHE = "profile";
const CACHE_VERSION = 1;

interface ProfileCache {
  v: number;
  login: string;
  me: Me;
  stats: ProfileStats | null;
}

export function hydrateProfileCache(): void {
  const cached = readScopedCache<ProfileCache>(PROFILE_CACHE);
  if (!cached || cached.v !== CACHE_VERSION) return;
  meData = cached.me;
  if (cached.stats) stats = cached.stats;
  loading = false;
}

function writeProfileCache(): void {
  const session = getSession();
  if (!session || !meData) return;
  writeCache(PROFILE_CACHE, {
    v: CACHE_VERSION,
    login: session.login,
    me: {
      ...meData,
      avatarUrl: undefined,
    },
    stats,
  } satisfies ProfileCache);
}

const retrier = new Retrier(
  () => void loadProfile(true),
  () => currentTab() === "profile" && document.visibilityState === "visible",
);

export async function loadProfile(force = false): Promise<void> {
  if (started && !force && meData) return;
  started = true;
  if (!meData) {
    loading = true;
    refresh();
  }
  let failure: unknown = null;
  try {
    const [m, s] = await Promise.all([me(), profileStats().catch(() => null)]);
    const outstanding = await outstandingIds(
      m.projects?.recent?.length ?? 0,
    ).catch(() => ({}) as Record<number, number>);
    meData = {
      ...m,
      groups: m.groups ?? [],
      projects: m.projects
        ? {
            ...m.projects,
            active: (m.projects.active ?? []).map((p) => ({
              ...p,
              id: p.id ?? null,
              occurrence: p.occurrence ?? 0,
            })),
            recent: (m.projects.recent ?? []).map((p) => ({
              ...p,
              id: p.id ?? null,
              occurrence: p.occurrence ?? 0,
              outstanding: outstanding[p.id ?? -1] ?? 0,
            })),
          }
        : {
            total: 0,
            validated: 0,
            failed: 0,
            inProgress: 0,
            active: [],
            recent: [],
          },
      achievements: (m.achievements ?? []).map((a) => ({
        ...a,
        image: a.image ?? null,
      })),
      achievementsCount: m.achievementsCount ?? m.achievements?.length ?? 0,
    };
    if (s) stats = s;
    error = "";
  } catch (e) {
    failure = e;
  }
  loading = false;

  if (failure) {
    if (meData) {
      error = "";
      stale = true;
    } else {
      error = friendlyError(failure);
    }
    if (isRetryableError(failure)) retrier.schedule();
  } else {
    stale = false;
    writeProfileCache();
    retrier.reset();
  }
  refresh();
}

// ---------------------------------------------------------------------------
// Shared bits
// ---------------------------------------------------------------------------

function card(content: unknown, title?: string) {
  return html`
    <div class="card bg-base-100 shadow-xl">
      <div class="card-body ft-card-tight">
        ${title ? html`<h2 class="card-title text-base">${title}</h2>` : ""}
        ${content}
      </div>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------



const occurrenceBadge = (n: number) =>
  n > 0
    ? html`<span
        class="badge badge-sm badge-ghost gap-1 px-1.5 tabular-nums"
        title="${n} ${n === 1 ? "retry" : "retries"}"
        >${n}${unsafeHTML(
          RETRY_SVG.replace(
            "<svg",
            '<svg width="12" height="12" aria-hidden="true"',
          ),
        )}</span
      >`
    : "";

const outstandingBadge = (n: number) =>
  n > 0
    ? html`<span
        class="badge badge-lg badge-outline badge-warning gap-1 tabular-nums"
        title="Outstanding corrector"
        >${n} ⭐</span
      >`
    : "";

const FIXED_PANEL_STYLE =
  "top: calc(env(safe-area-inset-top) + 1rem); bottom: calc(var(--ft-bottom-h, 7.25rem) + 0.75rem);";

function projectsTab(m: Me, showStale = false) {
  const p = m.projects;
  return html`
    <div class="ft-panel-fixed ft-projects-panel px-4" data-no-swipe>
      ${showStale ? staleBanner() : ""}
      ${p.active.length
        ? html`<div class="ft-ongoing-wrap shrink-0">
            ${card(
              html`<div class="ft-ongoing-body">
                  <ul
                    class="flex min-h-0 flex-col divide-y divide-base-300 overflow-hidden"
                  >
                    ${p.active.map((proj) => {
                  const href = proj.slug
                    ? projectHref(m.login, proj.slug)
                    : undefined;
                  const row = html`<span class="font-medium truncate"
                      >${proj.name}</span
                    >
                    <span class="flex items-center gap-1.5 shrink-0">
                      ${occurrenceBadge(proj.occurrence)}
                      <span class="badge badge-warning badge-lg"
                        >in progress</span
                      >
                    </span>`;
                  return html`<li class="py-2">
                    ${href
                      ? html`<a
                          href="${href}"
                          class="flex items-center justify-between gap-2 no-underline text-base-content"
                          >${row}</a
                        >`
                      : html`<div
                          class="flex items-center justify-between gap-2"
                        >
                          ${row}
                        </div>`}
                  </li>`;
                    })}
                  </ul>
                </div>`,
              `Ongoing (${p.active.length})`,
            )}
          </div>`
        : ""}
      ${p.recent.length
        ? html`<div
            class="card flex min-h-0 flex-col overflow-hidden bg-base-100 shadow-xl"
          >
            <div class="card-body ft-card-tight min-h-0 flex flex-col">
              <h2 class="card-title text-base">
                Completed (${p.recent.length})
              </h2>
              <ul
                class="ft-completed-scroll ft-panel-scroll flex min-h-0 flex-1 flex-col divide-y divide-base-300"
                @scroll=${(e: Event) => {
                  const el = e.currentTarget as HTMLElement;
                  el.closest(".ft-projects-panel")?.classList.toggle(
                    "ft-projects-scrolled",
                    el.scrollTop > 0,
                  );
                }}
              >
                ${p.recent.map((proj) => {
                  const href = proj.slug
                    ? projectHref(m.login, proj.slug)
                    : undefined;
                  const row = html`<div class="min-w-0">
                      <div class="font-medium truncate">${proj.name}</div>
                      <div
                        class="flex items-center gap-1.5 text-xs opacity-60"
                      >
                        <span
                          >${proj.markedAt ? dateTime(proj.markedAt) : ""}</span
                        >
                        ${occurrenceBadge(proj.occurrence)}
                      </div>
                    </div>
                    <span class="flex items-center gap-1.5 shrink-0">
                      ${outstandingBadge(proj.outstanding)}
                      <span
                        class="badge badge-lg font-bold ${proj.validated
                          ? "badge-success"
                          : "badge-error"}"
                        >${proj.finalMark ?? "—"}</span
                      >
                    </span>`;
                  return html`<li class="py-2">
                    ${href
                      ? html`<a
                          href="${href}"
                          class="flex items-center justify-between gap-3 no-underline text-base-content"
                          >${row}</a
                        >`
                      : html`<div
                          class="flex items-center justify-between gap-3"
                        >
                          ${row}
                        </div>`}
                  </li>`;
                })}
              </ul>
            </div>
          </div>`
        : ""}
    </div>
  `;
}

function pill(label: string, value: string, color: string, extra = "") {
  return html`<span
    class="inline-flex items-center justify-center gap-1.5 px-3 py-1 rounded-xl ${extra}"
    style="color:${color};background:${color
      .replace(/^rgb\(/, "rgba(")
      .replace(/\)$/, ",0.1)")};"
  >
    <span class="text-sm font-semibold opacity-70 uppercase tracking-wide"
      >${label}</span
    >
    <span class="text-xl font-bold">${value}</span>
  </span>`;
}

// ---------------------------------------------------------------------------
// Achievements
// ---------------------------------------------------------------------------

/** Signed icon links expire; ignore a stale one so the cached first paint never
 *  requests a URL the worker will reject (the fresh `/me` re-mints it). */
function usableIcon(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const exp = Number(new URL(url).searchParams.get("exp"));
    if (Number.isFinite(exp) && exp > 0 && exp * 1000 <= Date.now()) {
      return null;
    }
  } catch {
    return null;
  }
  return url;
}

const brokenAchievementIcons = new Set<string>();

function achievementFallbackIcon() {
  return html`<span
    class="size-10 rounded-box grid place-items-center bg-base-200/60 text-base-content/40"
    aria-hidden="true"
    >${unsafeHTML(
      TROPHY_SVG.replace("<svg", '<svg width="24" height="24"'),
    )}</span
  >`;
}

const SCHOOL_BADGE_TIER_COLORS: Record<SchoolBadgeTier, string> = {
  project: "#a855f7",
  bonus: "#eab308",
  exam: "#06b6d4",
};

function schoolBadgeCard(badge: SchoolBadge) {
  return html`<a
    href="${SCHOOL_BADGES_REPO_URL}"
    target="_blank"
    rel="noopener noreferrer"
    class="flex min-w-0 flex-col items-center gap-1.5 rounded-xl border-2 border-base-300 bg-base-200/30 p-2 no-underline text-base-content transition-colors hover:bg-base-200/70"
    style="border-color:${SCHOOL_BADGE_TIER_COLORS[badge.tier]};"
    title="${badge.label}"
  >
    <img
      src="${badge.url}"
      alt="${badge.label}"
      class="aspect-square w-full object-contain"
      loading="lazy"
      decoding="async"
      referrerpolicy="no-referrer"
    />
    <span
      class="line-clamp-2 text-center text-[0.7rem] font-semibold leading-tight"
      >${badge.label}</span
    >
  </a>`;
}

function achievementsTab(m: Me, showStale = false) {
  const schoolBadges = earnedSchoolBadges(m.projects);
  const title = `Achievements (${m.achievementsCount + schoolBadges.length})`;
  return html`
    <div class="ft-panel-fixed px-4" data-no-swipe>
      ${showStale ? staleBanner() : ""}
      <div
        class="card flex min-h-0 flex-col overflow-hidden bg-base-100 shadow-xl"
      >
        <div class="card-body ft-card-tight min-h-0 flex flex-col">
          <h2 class="card-title text-base">${title}</h2>
          <div class="ft-achievements-scroll ft-panel-scroll min-h-0">
            <section class="pb-3">
              <h3
                class="mb-2 text-xs font-bold uppercase tracking-wide opacity-60"
              >
                42 School Badges (${schoolBadges.length})
              </h3>
              ${schoolBadges.length === 0
                ? html`<p class="text-sm opacity-60">
                    No school badges yet.
                  </p>`
                : html`<div class="grid grid-cols-3 gap-2 sm:grid-cols-4">
                    ${schoolBadges.map(schoolBadgeCard)}
                  </div>`}
              <p class="mt-2 text-[0.7rem] opacity-50">
                Badges from
                <a
                  class="link"
                  href="${SCHOOL_BADGES_REPO_URL}"
                  target="_blank"
                  rel="noopener noreferrer"
                  >SaraFreitas-dev/42_School_Badges</a
                >
              </p>
            </section>
            <section class="mt-2 border-t border-base-300 pt-3">
              <h3
                class="mb-1 text-xs font-bold uppercase tracking-wide opacity-60"
              >
                42 Achievements (${m.achievementsCount})
              </h3>
              ${m.achievements.length === 0
                ? html`<p class="text-sm opacity-60">No achievements yet.</p>`
                : html`<ul class="list">
                    ${m.achievements.map((a) => {
                      // Only the signed proxy can serve these cross-origin; the
                      // raw CDN path always 403s in the PWA.
                      const icon = usableIcon(a.imageUrl);
                      const broken =
                        !!icon && brokenAchievementIcons.has(icon);
                      return html`
                        <li class="list-row items-center">
                          ${icon && !broken
                            ? html`<img
                                class="size-10 rounded-box skeleton"
                                src="${icon}"
                                alt=""
                                loading="lazy"
                                decoding="async"
                                referrerpolicy="no-referrer"
                                @error=${() => {
                                  brokenAchievementIcons.add(icon);
                                  refresh();
                                }}
                                @load=${(e: Event) => {
                                  const img =
                                    e.currentTarget as HTMLImageElement;
                                  img.classList.remove("skeleton");
                                }}
                              />`
                            : achievementFallbackIcon()}
                          <div class="list-col-grow min-w-0">
                            <div class="font-semibold">${a.name}</div>
                            ${a.description
                              ? html`<div
                                  class="text-xs opacity-60 line-clamp-2"
                                >
                                  ${a.description}
                                </div>`
                              : ""}
                          </div>
                        </li>
                      `;
                    })}
                  </ul>`}
            </section>
          </div>
        </div>
      </div>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// Evaluations
// ---------------------------------------------------------------------------

function formatMonth(key: string): string {
  const [year, month] = key.split("-");
  if (!year || !month) return key;
  return `${month}/${year.slice(2)}`;
}

function evaluationsTab() {
  const g = stats?.evalStats.global;
  const entries = stats?.roulette.entries ?? [];
  const months = Object.entries(stats?.evalStats.byMonth ?? {}).sort((a, b) =>
    b[0].localeCompare(a[0]),
  );
  const ok = g?.successPercentage != null && g.successPercentage >= 67;
  const successColor = ok ? "rgb(34,197,94)" : "rgb(239,68,68)";
  return html`
    <div
      class="fixed left-0 right-0 z-10 flex flex-col gap-3 px-4"
      style="top: calc(env(safe-area-inset-top) + 1rem); bottom: calc(var(--ft-bottom-h, 7.25rem) + 0.75rem);"
    >
      <div
        class="flex-60 min-h-0 flex flex-col card bg-base-100 shadow-xl overflow-hidden"
      >
        <div class="card-body ft-card-tight min-h-0">
          <h2 class="card-title text-base">Evaluations</h2>
          <div class="flex items-stretch justify-center gap-2">
            ${g?.successPercentage != null
              ? html`<span
                  class="inline-flex items-center text-xl font-bold px-3 py-1 rounded-xl"
                  style="color:${successColor};background:${successColor
                    .replace(/^rgb\(/, "rgba(")
                    .replace(/\)$/, ",0.1)")};"
                  >${g.successPercentage}%</span
                >`
              : ""}
            ${pill("total", String(g?.total ?? 0), "rgb(59,130,246)", "flex-1")}
            ${pill(
              "failed",
              String(g?.failed ?? 0),
              "rgb(239,68,68)",
              "flex-1",
            )}
          </div>
          <div
            class="overflow-auto min-h-0 flex-1 -mr-6 pr-6 no-scrollbar"
            style="scrollbar-gutter:stable;"
          >
            ${months.length
              ? html`<table class="w-full text-sm">
                  <thead>
                    <tr class="text-left">
                      <th
                        class="sticky top-0 z-10 bg-base-100 py-1 font-semibold text-base-content/60"
                      >
                        Month
                      </th>
                      <th
                        class="sticky top-0 z-10 bg-base-100 py-1 font-semibold text-right text-base-content/60"
                      >
                        Total
                      </th>
                      <th
                        class="sticky top-0 z-10 bg-base-100 py-1 font-semibold text-right text-base-content/60"
                      >
                        Failed
                      </th>
                      <th
                        class="sticky top-0 z-10 bg-base-100 py-1 font-semibold text-right text-base-content/60"
                      >
                        Success
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    ${months.map(
                      ([month, s]) =>
                        html`<tr class="border-t border-base-300">
                          <td class="py-1.5">${formatMonth(month)}</td>
                          <td class="py-1.5 text-right tabular-nums">
                            ${s.total}
                          </td>
                          <td class="py-1.5 text-right tabular-nums">
                            ${s.failed}
                          </td>
                          <td
                            class="py-1.5 text-right tabular-nums font-semibold"
                            style="color:${(s.successPercentage ?? 0) >= 67
                              ? "rgb(34,197,94)"
                              : "rgb(239,68,68)"}"
                          >
                            ${s.successPercentage ?? 0}%
                          </td>
                        </tr>`,
                    )}
                  </tbody>
                </table>`
              : html`<p class="text-sm opacity-60">No history yet.</p>`}
          </div>
        </div>
      </div>

      <div
        class="flex-40 min-h-0 flex flex-col card bg-base-100 shadow-xl overflow-hidden"
      >
        <div class="card-body ft-card-tight min-h-0">
          <h2 class="card-title text-base">Roulette history</h2>
          <div class="flex items-stretch justify-center gap-2">
            ${pill("wins", String(entries.length), "rgb(59,130,246)", "flex-1")}
            ${pill(
              "points",
              String(entries.reduce((a, e) => a + e.sum, 0)),
              "rgb(34,197,94)",
              "flex-1",
            )}
          </div>
          <div
            class="overflow-auto min-h-0 flex-1 -mr-6 pr-6 no-scrollbar"
            style="scrollbar-gutter:stable;"
          >
            ${entries.length
              ? html`<table class="w-full text-sm">
                  <thead>
                    <tr class="text-left">
                      <th
                        class="sticky top-0 z-10 bg-base-100 py-1 font-semibold text-base-content/60"
                      >
                        Date
                      </th>
                      <th
                        class="sticky top-0 z-10 bg-base-100 py-1 font-semibold text-right text-base-content/60"
                      >
                        Points
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    ${entries.slice(0, 40).map((e) => {
                      const date = new Date(e.created_at).toLocaleDateString(
                        "en-GB",
                        { day: "2-digit", month: "2-digit", year: "2-digit" },
                      );
                      return html`<tr class="border-t border-base-300">
                        <td class="py-1.5">${date}</td>
                        <td class="py-1.5 text-right">
                          <span
                            class="badge badge-lg tabular-nums font-bold"
                            style="border:2px solid rgb(34,197,94);color:rgb(34,197,94);"
                            >+${e.sum}</span
                          >
                        </td>
                      </tr>`;
                    })}
                  </tbody>
                </table>`
              : html`<p class="text-sm opacity-60">
                  No roulette history yet.
                </p>`}
          </div>
        </div>
      </div>
    </div>
  `;
}
