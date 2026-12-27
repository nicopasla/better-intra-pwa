import { html } from "lit-html";
import { unsafeHTML } from "lit-html/directives/unsafe-html.js";
import {
  logtimeWeek,
  profileStatsFor,
  userProfile,
  type LogtimeWeek,
  type ProfileStats,
  type UserProfile,
  type UserRecentProject,
} from "../data.ts";
import { refresh } from "../refresh.ts";
import { getSession } from "../api.ts";
import { userLoginFromHash } from "../shell.ts";
import { isRetryableError, friendlyError, Retrier } from "../lib/retry.ts";
import { dateTime } from "../lib/format.ts";
import {
  addFriend,
  clearFriendsCache,
  isFriend,
  removeFriend,
} from "./friends-feature/friends.ts";
import { accentFor, profileHero } from "./profile-hero.ts";
import { weekCard as weekCardView, weekKey } from "./week-card.ts";
import RETRY_SVG from "../assets/retry.svg?raw";

const CACHE_TTL = 5 * 60_000;
interface ProfileState {
  login: string;
  profile: UserProfile | null;
  stats: ProfileStats | null;
  loading: boolean;
  error: string;
  stale: boolean;
  showOriginalAvatar: boolean;
  avatarFailed: boolean;
  friend: boolean | null;
  friendBusy: boolean;
}

let state: ProfileState | null = null;

/** Drops a cached profile so its next render refetches the visuals. */
export function invalidateUserProfile(login: string): void {
  const target = login.trim().toLowerCase();
  if (!target) return;
  cache.delete(target);
  if (state?.login === target) state = null;
}

/** This week of the profile currently shown (loaded with the profile). */
let week: (LogtimeWeek & { login: string }) | null = null;
/** Login whose week fetch failed and has no cached copy to fall back to. */
let weekFailedFor: string | null = null;
/** Last fetch attempt, so reopening the same profile does not refetch. */
let weekAttempt: { login: string; at: number } | null = null;

/** Loads "This week" for the profile being viewed (cached for a minute). */
async function loadWeekFor(login: string, force = false): Promise<void> {
  if (
    !force &&
    weekAttempt?.login === login &&
    Date.now() - weekAttempt.at < 60_000
  ) {
    return;
  }
  weekAttempt = { login, at: Date.now() };
  const data = await logtimeWeek(weekKey(), login).catch(() => null);
  if (!state || state.login !== login) return;
  if (data) {
    week = { ...data, login };
    weekFailedFor = null;
  } else if (week?.login !== login) {
    weekFailedFor = login;
  }
  refresh();
}

const cache = new Map<
  string,
  { at: number; profile: UserProfile; stats: ProfileStats | null }
>();

const retrier = new Retrier(
  () => {
    const login = state?.login;
    if (login) void loadUserProfile(login, true);
  },
  () => userLoginFromHash() !== null && document.visibilityState === "visible",
);

/** Renders the profile route; kicks a load when the login changes. */
export function userProfileView(login: string): unknown {
  const target = login.trim().toLowerCase();
  if (!state || state.login !== target) {
    const hit = cache.get(target);
    const fresh = Boolean(hit && Date.now() - hit.at < CACHE_TTL);
    state = {
      login: target,
      profile: hit?.profile ?? null,
      stats: hit?.stats ?? null,
      loading: !hit,
      error: "",
      stale: false,
      showOriginalAvatar: false,
      avatarFailed: false,
      friend: null,
      friendBusy: false,
    };
    void syncFriendState(target);
    void loadWeekFor(target);
    if (!fresh) void loadUserProfile(target, true);
  }
  const s = state;
  const isSelf = getSession()?.login?.trim().toLowerCase() === s.login;
  return html`
    <div class="ft-user-profile flex flex-col">
      ${s.profile
        ? html`
            ${s.stale ? staleBanner() : ""}
            ${profileHero(s.profile, {
              showOriginalAvatar: s.showOriginalAvatar,
              avatarFailed: s.avatarFailed,
              friendState: s.friend ? "friend" : "none",
              friendBusy: s.friend === null || s.friendBusy,
              onToggleFriend: isSelf ? undefined : () => void toggleFriend(),
              onToggleAvatar: () => {
                if (!state) return;
                state.showOriginalAvatar = !state.showOriginalAvatar;
                refresh();
              },
              onAvatarError: () => {
                if (!state || state.avatarFailed) return;
                state.avatarFailed = true;
                refresh();
              },
            })}
            ${weekCardView({
              start: week?.login === s.login ? week.start : weekKey(),
              days: week?.login === s.login ? week.days : null,
              total: week?.login === s.login ? week.total : 0,
              color: accentFor(s.profile),
              error:
                week?.login === s.login || weekFailedFor !== s.login
                  ? ""
                  : "failed",
              stale: week?.login === s.login ? Boolean(week.stale) : false,
              onRetry: () => void loadWeekFor(s.login, true),
            })}
            ${projectsSection(s.profile)}
            ${evaluationsSection(s.stats)}
          `
        : s.loading
          ? html`<div
              class="flex min-h-[calc(100dvh-5rem)] items-center justify-center"
            >
              <span class="loading loading-spinner loading-lg"></span>
            </div>`
          : errorCard(s.error)}
    </div>
  `;
}

/** Reads the local/cloud friends list for the profile owner. */
async function syncFriendState(login: string): Promise<void> {
  try {
    const friend = await isFriend(login);
    if (state?.login !== login) return;
    state.friend = friend;
    refresh();
  } catch {
    if (state?.login === login) {
      state.friend = false;
      refresh();
    }
  }
}

/** Adds or removes the profile owner, with an optimistic flip. */
async function toggleFriend(): Promise<void> {
  const s = state;
  if (!s || s.friend === null || s.friendBusy) return;
  const next = !s.friend;
  s.friend = next;
  s.friendBusy = true;
  refresh();
  try {
    if (next) await addFriend(s.login);
    else await removeFriend(s.login);
    await clearFriendsCache();
  } catch {
    s.friend = !next;
  } finally {
    s.friendBusy = false;
    refresh();
  }
}

export async function loadUserProfile(
  login: string,
  force = false,
): Promise<void> {
  const target = login.trim().toLowerCase();
  if (!force && state?.login === target && state.profile) return;

  if (state?.login === target) {
    if (!state.profile) state.loading = true;
    state.error = "";
    refresh();
  }
  void loadWeekFor(target);

  try {
    const [profile, stats] = await Promise.all([
      userProfile(target),
      profileStatsFor(target).catch(() => null),
    ]);
    if (!state || state.login !== target) return;
    state.profile = profile;
    state.stats = stats;
    state.stale = false;
    retrier.reset();
    cache.set(target, { at: Date.now(), profile, stats });
    writeCache();
  } catch (e) {
    if (!state || state.login !== target) return;
    if (state.profile) {
      state.stale = true;
      state.error = "";
    } else {
      state.error = friendlyError(e);
    }
    if (isRetryableError(e)) retrier.schedule();
  } finally {
    if (state && state.login === target) {
      state.loading = false;
      refresh();
    }
  }
}

/** Kept in the session cache so the profile can be restored instantly. */
const SESSION_KEY = "ft_pwa_user_profile";

function writeCache(): void {
  if (!state?.profile) return;
  try {
    sessionStorage.setItem(
      SESSION_KEY,
      JSON.stringify({
        login: state.login,
        profile: state.profile
          ? { ...state.profile, avatarUrl: undefined }
          : null,
        stats: state.stats,
      }),
    );
  } catch {
    /* quota / private mode */
  }
}

/** Restores the last viewed profile before the first paint. */
export function hydrateUserProfileCache(): void {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as {
      login?: string;
      profile?: UserProfile;
      stats?: ProfileStats | null;
    };
    if (!parsed.login || !parsed.profile) return;
    cache.set(parsed.login.toLowerCase(), {
      at: 0,
      profile: parsed.profile,
      stats: parsed.stats ?? null,
    });
  } catch {
    /* ignore */
  }
}

// ---------------------------------------------------------------------------
// Header / hero
// ---------------------------------------------------------------------------

function staleBanner() {
  if (!navigator.onLine) return "";
  return html`<div class="alert alert-warning alert-soft mb-3 py-2 text-sm">
    <span class="flex-1">Couldn't refresh. Showing saved data.</span>
    <button
      class="btn btn-xs btn-outline"
      @click=${() => void loadUserProfile(state!.login, true)}
    >
      Retry
    </button>
  </div>`;
}

function errorCard(message: string) {
  return html`<div class="card bg-base-100 shadow-xl">
    <div class="card-body ft-card-tight items-center gap-3">
      <p class="text-sm opacity-70">Couldn't load this profile.</p>
      ${message ? html`<p class="text-xs text-error">${message}</p>` : ""}
      <button
        class="btn btn-sm btn-outline"
        @click=${() => void loadUserProfile(state!.login, true)}
      >
        Retry
      </button>
    </div>
  </div>`;
}

function card(content: unknown, title?: string) {
  return html`<div class="card bg-base-100 shadow-xl mb-4">
    <div class="card-body ft-card-tight">
      ${title ? html`<h2 class="card-title text-base">${title}</h2>` : ""}
      ${content}
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------

/** A user's occurrence page: 42 resolves the bare slug against whoever is
 *  logged in, so the `projects_users` id is needed to show the right owner. */
const projectUrl = (p: { slug: string | null; id?: number | null }) =>
  p.slug
    ? p.id
      ? `https://projects.intra.42.fr/projects/${p.slug}/projects_users/${p.id}`
      : `https://projects.intra.42.fr/projects/${p.slug}`
    : undefined;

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

function projectsSection(p: UserProfile) {
  const projects = p.projects;
  const accent = accentFor(p);
  return html`
    ${card(
      html`<h2 class="card-title text-base">Projects</h2>
        <div class="flex gap-2">
          ${projectStat("Completed", projects.validated, accent)}
          ${projectStat("Ongoing", projects.inProgress, accent)}
          ${projectStat("Total", projects.total, accent)}
        </div>`,
    )}
    ${projects.active.length
      ? card(
          html`<ul class="flex flex-col divide-y divide-base-300">
            ${projects.active.map((proj) => {
              const href = projectUrl(proj);
              const row = html`<span class="font-medium truncate"
                  >${proj.name}</span
                >
                <span class="flex items-center gap-1.5 shrink-0">
                  ${occurrenceBadge(proj.occurrence)}
                  <span class="badge badge-warning badge-lg">in progress</span>
                </span>`;
              return html`<li class="py-2">
                ${href
                  ? html`<a
                      href="${href}"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="flex items-center justify-between gap-2 no-underline text-base-content"
                      >${row}</a
                    >`
                  : html`<div class="flex items-center justify-between gap-2">
                      ${row}
                    </div>`}
              </li>`;
            })}
          </ul>`,
          `Ongoing (${projects.active.length})`,
        )
      : ""}
    ${projects.recent.length
      ? card(
          html`<ul class="flex flex-col divide-y divide-base-300">
            ${projects.recent.map((proj) => recentProjectRow(proj))}
          </ul>`,
          `Completed (${projects.recent.length})`,
        )
      : ""}
  `;
}

function recentProjectRow(proj: UserRecentProject) {
  const href = projectUrl(proj);
  const row = html`<div class="min-w-0">
      <div class="font-medium truncate">${proj.name}</div>
      <div class="flex items-center gap-1.5 text-xs opacity-60">
        <span>${proj.markedAt ? dateTime(proj.markedAt) : ""}</span>
        ${occurrenceBadge(proj.occurrence)}
      </div>
    </div>
    <span
      class="badge badge-lg font-bold shrink-0 ${proj.validated
        ? "badge-success"
        : "badge-error"}"
      >${proj.finalMark ?? "—"}</span
    >`;
  return html`<li class="py-2">
    ${href
      ? html`<a
          href="${href}"
          target="_blank"
          rel="noopener noreferrer"
          class="flex items-center justify-between gap-3 no-underline text-base-content"
          >${row}</a
        >`
      : html`<div class="flex items-center justify-between gap-3">${row}</div>`}
  </li>`;
}

function projectStat(label: string, value: number, accent: string) {
  return html`<div
    class="flex-1 flex flex-col items-center justify-center gap-0.5 rounded-lg py-2"
    style="border:2px solid ${accent};background:color-mix(in oklab, ${accent} 12%, transparent);"
  >
    <span class="text-xs font-medium opacity-70">${label}</span>
    <span class="text-lg font-bold leading-none">${value}</span>
  </div>`;
}

// ---------------------------------------------------------------------------
// Evaluations
// ---------------------------------------------------------------------------

function formatMonth(key: string): string {
  const [year, month] = key.split("-");
  if (!year || !month) return key;
  return `${month}/${year.slice(2)}`;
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

function evaluationsSection(stats: ProfileStats | null) {
  const g = stats?.evalStats.global;
  const months = Object.entries(stats?.evalStats.byMonth ?? {}).sort((a, b) =>
    b[0].localeCompare(a[0]),
  );
  const ok = g?.successPercentage != null && g.successPercentage >= 67;
  const successColor = ok ? "rgb(34,197,94)" : "rgb(239,68,68)";

  if (!g || g.total === 0) {
    return card(
      html`<p class="text-sm opacity-60">No evaluations recorded yet.</p>`,
      "Evaluations",
    );
  }

  return card(
    html`
      <div class="flex items-stretch justify-center gap-2">
        ${g.successPercentage != null
          ? html`<span
              class="inline-flex items-center text-xl font-bold px-3 py-1 rounded-xl"
              style="color:${successColor};background:${successColor
                .replace(/^rgb\(/, "rgba(")
                .replace(/\)$/, ",0.1)")};"
              >${g.successPercentage}%</span
            >`
          : ""}
        ${pill("total", String(g.total), "rgb(59,130,246)", "flex-1")}
        ${pill("failed", String(g.failed), "rgb(239,68,68)", "flex-1")}
      </div>
      <div class="overflow-auto max-h-[55vh] mt-2 pr-1">
        <table class="w-full text-sm">
          <thead>
            <tr class="text-left">
              <th class="py-1 font-semibold text-base-content/60">Month</th>
              <th class="py-1 text-right font-semibold text-base-content/60">
                Total
              </th>
              <th class="py-1 text-right font-semibold text-base-content/60">
                Failed
              </th>
              <th class="py-1 text-right font-semibold text-base-content/60">
                Success
              </th>
            </tr>
          </thead>
          <tbody>
            ${months.map(
              ([month, s]) =>
                html`<tr class="border-t border-base-300">
                  <td class="py-1.5">${formatMonth(month)}</td>
                  <td class="py-1.5 text-right tabular-nums">${s.total}</td>
                  <td class="py-1.5 text-right tabular-nums">${s.failed}</td>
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
        </table>
      </div>
    `,
    "Evaluations",
  );
}

// ---------------------------------------------------------------------------
// Icons
// ---------------------------------------------------------------------------
