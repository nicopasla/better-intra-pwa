import { html } from "lit-html";
import { unsafeHTML } from "lit-html/directives/unsafe-html.js";
import {
  projectScaleTeams,
  userLookup,
  type ProjectAttempt,
  type ProjectScaleTeam,
  type ProjectScaleTeamsResponse,
  type ScaleTeamPerson,
} from "../data.ts";
import { refresh } from "../refresh.ts";
import { navigateToUser } from "../shell.ts";
import { isRetryableError, friendlyError, Retrier } from "../lib/retry.ts";
import { dateTime } from "../lib/format.ts";
import { flagIcon, flagTitle, flagTone } from "../lib/project-flags.ts";
import CHEVRON_DOWN_SVG from "../assets/chevron-down.svg?raw";
import ARROW_SHARE_SVG from "../assets/arrow_share.svg?raw";

const CACHE_TTL = 5 * 60_000;

interface ProjectState {
  login: string;
  slug: string;
  data: ProjectScaleTeamsResponse | null;
  loading: boolean;
  error: string;
  expanded: Set<string>;
}

let state: ProjectState | null = null;
const cache = new Map<
  string,
  { at: number; data: ProjectScaleTeamsResponse }
>();

const routeKey = (login: string, slug: string) => `${login}/${slug}`;

/** Signed avatar URLs fetched on demand for evaluation participants. */
const avatarCache = new Map<string, string>();
const avatarPending = new Set<string>();
const avatarFailed = new Set<string>();

function collectPersons(data: ProjectScaleTeamsResponse): ScaleTeamPerson[] {
  const out: ScaleTeamPerson[] = [];
  for (const attempt of data.attempts) {
    for (const team of attempt.scaleTeams) {
      if (team.corrector) out.push(team.corrector);
      out.push(...team.correcteds);
      if (team.team) out.push(...team.team.users);
    }
  }
  return out;
}

function loadMissingAvatars(
  login: string,
  slug: string,
  data: ProjectScaleTeamsResponse,
): void {
  const missing = new Set<string>();
  for (const person of collectPersons(data)) {
    if (person.avatarUrl || avatarCache.has(person.login)) continue;
    if (avatarFailed.has(person.login) || avatarPending.has(person.login)) {
      continue;
    }
    missing.add(person.login);
  }
  for (const target of missing) {
    avatarPending.add(target);
    void userLookup(target)
      .then((u) => {
        if (u.avatarUrl) avatarCache.set(target, u.avatarUrl);
        else avatarFailed.add(target);
      })
      .catch(() => {
        avatarFailed.add(target);
      })
      .finally(() => {
        avatarPending.delete(target);
        if (state?.login === login && state.slug === slug) refresh();
      });
  }
}

const retrier = new Retrier(
  () => {
    if (!state) return;
    void loadProject(state.login, state.slug, true);
  },
  () => Boolean(state) && document.visibilityState === "visible",
);

const icon = (raw: string, size = 16) =>
  unsafeHTML(raw.replace("<svg", `<svg width="${size}" height="${size}"`));

export function projectView(login: string, slug: string): unknown {
  const targetLogin = login.trim().toLowerCase();
  const targetSlug = slug.trim().toLowerCase();
  if (
    !state ||
    state.login !== targetLogin ||
    state.slug !== targetSlug
  ) {
    const hit = cache.get(routeKey(targetLogin, targetSlug));
    const fresh = Boolean(hit && Date.now() - hit.at < CACHE_TTL);
    state = {
      login: targetLogin,
      slug: targetSlug,
      data: hit?.data ?? null,
      loading: !hit,
      error: "",
      expanded: new Set(),
    };
    if (!fresh) void loadProject(targetLogin, targetSlug, Boolean(hit));
    if (hit) loadMissingAvatars(targetLogin, targetSlug, hit.data);
  }
  return projectPage();
}

export async function loadProject(
  login: string,
  slug: string,
  force = false,
): Promise<void> {
  const targetLogin = login.trim().toLowerCase();
  const targetSlug = slug.trim().toLowerCase();
  if (
    !force &&
    state?.login === targetLogin &&
    state.slug === targetSlug &&
    state.data
  ) {
    return;
  }
  if (state?.login === targetLogin && state.slug === targetSlug) {
    if (!state.data) state.loading = true;
    state.error = "";
    refresh();
  }

  try {
    const data = await projectScaleTeams(targetLogin, targetSlug);
    const target = state;
    if (
      !target ||
      target.login !== targetLogin ||
      target.slug !== targetSlug
    ) {
      return;
    }
    target.data = data;
    target.loading = false;
    target.error = "";
    retrier.reset();
    cache.set(routeKey(targetLogin, targetSlug), {
      at: Date.now(),
      data,
    });
    loadMissingAvatars(targetLogin, targetSlug, data);
  } catch (e) {
    if (!state || state.login !== targetLogin || state.slug !== targetSlug) {
      return;
    }
    if (state.data) {
      state.error = "";
    } else {
      state.error = friendlyError(e);
    }
    state.loading = false;
    if (isRetryableError(e)) retrier.schedule();
  } finally {
    if (state && state.login === targetLogin && state.slug === targetSlug) {
      refresh();
    }
  }
}

/** Re-fetch the currently open project (pull-to-refresh / visibility sync). */
export function refreshProject(): void {
  if (!state) return;
  void loadProject(state.login, state.slug, true);
}

function attemptKey(attempt: ProjectAttempt): string {
  const first = attempt.scaleTeams[0];
  return [
    attempt.attempt,
    attempt.projectsUserId ?? "",
    first?.team?.id ?? first?.id ?? "",
  ].join(":");
}

function toggleAttempt(key: string): void {
  if (!state) return;
  if (state.expanded.has(key)) state.expanded.delete(key);
  else state.expanded.add(key);
  refresh();
}

function goBack(login: string): void {
  if (history.length > 1) history.back();
  else navigateToUser(login);
}

function avatarBox(person: ScaleTeamPerson, sizeClass: string) {
  const src = person.avatarUrl ?? avatarCache.get(person.login) ?? null;
  return html`<span
    class="relative inline-grid ${sizeClass} shrink-0 place-items-center overflow-hidden rounded-box bg-base-300 text-sm font-semibold"
    aria-hidden="true"
    >${person.login.charAt(0).toUpperCase()}
    ${src
      ? html`<img
          src="${src}"
          alt=""
          class="absolute inset-0 size-full object-cover"
          loading="lazy"
          decoding="async"
          referrerpolicy="no-referrer"
          @error=${(e: Event) => {
            (e.currentTarget as HTMLElement).style.display = "none";
          }}
        />`
      : ""}</span
  >`;
}

function memberCard(person: ScaleTeamPerson) {
  const showName =
    person.displayName &&
    person.displayName.trim().toLowerCase() !== person.login.toLowerCase();
  return html`<a
    href="#/u/${encodeURIComponent(person.login)}"
    class="flex min-w-0 items-center gap-2 rounded-xl border border-base-300 bg-base-100 px-2.5 py-2 no-underline text-base-content shadow-sm transition-colors hover:bg-base-200/60"
    title=${person.displayName ?? person.login}
  >
    ${avatarBox(person, "size-10")}
    <span class="flex min-w-0 flex-col leading-tight">
      <span class="truncate text-sm font-semibold">${person.login}</span>
      ${showName
        ? html`<span class="truncate text-xs opacity-60"
            >${person.displayName}</span
          >`
        : ""}
    </span>
  </a>`;
}

function flagIconBadge(flag: ProjectScaleTeam["flag"], size = 18) {
  if (!flag) return "";
  const tone = flagTone(flag);
  const title = flagTitle(flag);
  return html`<span
    class="inline-flex shrink-0 ${tone === "success"
      ? "text-success"
      : "text-error"}"
    title=${title}
    aria-label=${title}
    role="img"
    >${icon(flagIcon(flag), size)}</span
  >`;
}

function gradeBadge(
  team: ProjectScaleTeam,
  size: "sm" | "lg" = "lg",
  markOverride?: number | null,
) {
  const flag = team.flag;
  const mark = markOverride === undefined ? team.finalMark : markOverride;
  const text =
    mark != null
      ? `${mark}%`
      : team.grade
        ? team.grade
        : null;
  if (!text) return "";
  const sizeClass = size === "sm" ? "badge-sm" : "badge-lg";
  if (mark == null && !flag) {
    return html`<span
      class="badge ${sizeClass} badge-ghost font-bold tabular-nums"
      >${text}</span
    >`;
  }
  const tone =
    mark != null
      ? mark >= 75
        ? "success"
        : "error"
      : flagTone(flag);
  return html`<span
    class="badge ${sizeClass} ${tone === "success"
      ? "badge-success"
      : "badge-error"} font-bold tabular-nums"
    >${text}</span
  >`;
}

function scaleTeamBlock(team: ProjectScaleTeam, ownerLogin: string) {
  const members =
    team.team?.users?.length
      ? team.team.users
      : team.correcteds.length
        ? team.correcteds
        : [];
  const onlyOwner =
    members.length === 1 &&
    members[0].login.toLowerCase() === ownerLogin.toLowerCase();
  const showTeam = !onlyOwner && (members.length > 0 || team.correctedsHidden);
  const corrector = team.corrector;
  const correctorName = corrector?.login;
  const titleBits: string[] = [];
  if (team.beginAt) titleBits.push(dateTime(team.beginAt));

  return html`<div class="flex flex-col">
    <div class="flex items-start gap-3">
      ${corrector
        ? avatarBox(corrector, "size-12")
        : html`<span
            class="inline-grid size-12 shrink-0 place-items-center rounded-box bg-base-300 text-base font-semibold opacity-60"
            aria-hidden="true"
            >?</span
          >`}
      <div class="min-w-0 flex-1">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="truncate text-sm">
              ${correctorName
                ? html`<a
                    href="#/u/${encodeURIComponent(correctorName)}"
                    class="font-semibold text-primary no-underline hover:underline"
                    title=${corrector?.displayName ?? correctorName}
                    >${correctorName}</a
                  >`
                : team.correctorHidden
                  ? html`<span class="font-semibold opacity-70">Hidden</span>`
                  : html`<span class="font-semibold opacity-70">—</span>`}
            </div>
            <div class="mt-1 flex flex-wrap items-center gap-1.5 text-xs opacity-60">
              ${titleBits.map((bit) => html`<span>${bit}</span>`)}
            </div>
          </div>
          <div class="flex shrink-0 items-center gap-1.5">
            ${flagIconBadge(team.flag, 18)} ${gradeBadge(team)}
          </div>
        </div>
      </div>
    </div>

    ${showTeam
      ? html`<div class="mt-3 border-t border-base-300 pt-3">
          <div class="mb-2 flex items-center gap-2">
            <span
              class="text-xs font-bold uppercase tracking-wide opacity-60"
              >Team</span
            >
            ${team.team?.name
              ? html`<span class="badge badge-ghost badge-sm"
                  >${team.team.name}</span
                >`
              : ""}
          </div>
          ${members.length
            ? html`<div class="flex flex-wrap gap-2">
                ${members.map(memberCard)}
              </div>`
            : html`<p class="text-sm opacity-60">Hidden until reveal</p>`}
        </div>`
      : ""}

    ${team.comment
      ? html`<div class="mt-3 border-t border-base-300 pt-3">
          <div
            class="mb-1.5 text-xs font-bold uppercase tracking-wide opacity-60"
          >
            ${correctorName ? `Comment by ${correctorName}` : "Comment"}
          </div>
          <p
            class="whitespace-pre-wrap break-words rounded-xl border border-base-300 bg-base-100 p-3 text-left text-sm leading-relaxed"
          >${team.comment}</p>
        </div>`
      : ""}
    ${team.feedback && team.feedback !== team.comment
      ? html`<div class="mt-3 border-t border-base-300 pt-3">
          <div
            class="mb-1.5 text-xs font-bold uppercase tracking-wide opacity-60"
          >
            Feedback by ${ownerLogin}
          </div>
          <p
            class="whitespace-pre-wrap break-words rounded-xl border border-base-300 bg-base-100 p-3 text-left text-sm leading-relaxed"
          >${team.feedback}</p>
        </div>`
      : ""}
  </div>`;
}

function attemptBody(attempt: ProjectAttempt, ownerLogin: string) {
  if (!attempt.scaleTeams.length) {
    return html`<p class="text-sm opacity-60">
      No scale team for this attempt yet.
    </p>`;
  }
  return html`<div class="flex flex-col">
    ${attempt.scaleTeams.map(
      (team, index) => html`<div
        class="${index > 0
          ? "mt-5 border-t-2 border-base-content/20 pt-5"
          : ""}"
      >
        ${scaleTeamBlock(team, ownerLogin)}
      </div>`,
    )}
  </div>`;
}

function attemptSummary(attempt: ProjectAttempt) {
  const first = attempt.scaleTeams[0];
  const flag = first?.flag ?? null;
  const mark = attempt.finalMark ?? first?.finalMark ?? null;
  const grade = first ? gradeBadge(first, "sm", mark) : "";
  return html`
    <span class="flex min-w-0 flex-wrap items-center gap-2">
      <span class="font-semibold">Attempt ${attempt.attempt}</span>
      ${first
        ? html`<span class="inline-flex items-center gap-1.5"
            >${flagIconBadge(flag, 16)}${grade}</span
          >`
        : html`<span class="badge badge-sm badge-ghost">Pending</span>`}
      ${first?.beginAt
        ? html`<span class="text-xs opacity-60"
            >${dateTime(first.beginAt)}</span
          >`
        : ""}
    </span>
  `;
}

function projectPage() {
  const s = state!;
  const name = s.data?.project.name ?? s.slug;
  const attempts = s.data?.attempts ?? [];

  return html`
    <div class="ft-project-page flex flex-col gap-4 pb-4">
      <div class="flex items-center gap-2 min-w-0 px-1">

            <button
              type="button"
              class="btn btn-ghost btn-sm btn-circle shrink-0"
              aria-label="Back"
              title="Back"
              @click=${() => goBack(s.login)}
            >
              <span aria-hidden="true" class="text-lg leading-none">←</span>
            </button>
            <div class="min-w-0 flex-1">
              <h1 class="card-title text-base truncate">${name}</h1>
              <p class="truncate text-xs opacity-60">
                <a
                  href="#/u/${encodeURIComponent(s.login)}"
                  class="no-underline hover:underline text-base-content"
                  >${s.login}</a
                >
                ${attempts.length
                  ? `, ${attempts.length} ${attempts.length === 1
                      ? "attempt"
                      : "attempts"}`
                  : ""}
              </p>
            </div>
            <a
              href="https://projects.intra.42.fr/projects/${encodeURIComponent(
                s.slug,
              )}"
              target="_blank"
              rel="noopener noreferrer"
              class="btn btn-ghost btn-sm shrink-0 gap-1"
              title="Open on Intra"
            >
              ${icon(ARROW_SHARE_SVG, 16)}
              <span class="hidden sm:inline">Intra</span>
            </a>
      </div>

      ${s.loading && !s.data
        ? html`<div class="card bg-base-100 shadow-xl">
            <div class="card-body ft-card-tight items-center gap-3 py-8">
              <span class="loading loading-spinner loading-md"></span>
              <p class="text-sm opacity-60">Loading evaluations…</p>
            </div>
          </div>`
        : s.error && !s.data
          ? html`<div class="card bg-base-100 shadow-xl">
              <div class="card-body ft-card-tight items-center gap-3">
                <p class="text-sm opacity-70">
                  Couldn't load this project's evaluations.
                </p>
                <p class="text-xs text-error">${s.error}</p>
                <button
                  class="btn btn-sm btn-outline"
                  @click=${() => void loadProject(s.login, s.slug, true)}
                >
                  Retry
                </button>
              </div>
            </div>`
          : attempts.length === 0
            ? html`<div class="card bg-base-100 shadow-xl">
                <div class="card-body ft-card-tight items-center gap-2 py-6">
                  <p class="text-sm opacity-70">
                    No scale team found for this project yet.
                  </p>
                </div>
              </div>`
            : html`<div class="flex flex-col gap-3">
                ${attempts.map((attempt) => {
                  const key = attemptKey(attempt);
                  const open = s.expanded.has(key);
                  return html`<div
                    class="card overflow-hidden bg-base-100 shadow-xl"
                  >
                    <button
                      type="button"
                      class="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-base-200/40"
                      aria-expanded=${open}
                      @click=${() => toggleAttempt(key)}
                    >
                      ${attemptSummary(attempt)}
                      <span
                        class="inline-flex shrink-0 transition-transform duration-200 ${open
                          ? "rotate-180"
                          : ""}"
                        >${icon(CHEVRON_DOWN_SVG, 16)}</span
                      >
                    </button>
                    ${open
                      ? html`<div class="border-t border-base-300 px-4 py-3">
                          ${attemptBody(attempt, s.login)}
                        </div>`
                      : ""}
                  </div>`;
                })}
              </div>`}
    </div>
  `;
}
