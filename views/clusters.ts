import { html } from "lit-html";
import { repeat } from "lit-html/directives/repeat.js";
import { unsafeHTML } from "lit-html/directives/unsafe-html.js";
import USER_GROUP_SVG from "../assets/user-round-group.svg?raw";
import USER_SEARCH_SVG from "../assets/user-search.svg?raw";
import USER_CHECK_SVG from "../assets/user-check.svg?raw";
import MAXIMIZE_SVG from "../assets/maximize.svg?raw";
import MINIMIZE_SVG from "../assets/minimize.svg?raw";
import BUG_SVG from "../assets/bug.svg?raw";
import USBC_SVG from "../assets/usbc.svg?raw";
import WARNING_SVG from "../assets/triangle-exclamation.svg?raw";
import MAP_SVG from "../assets/map.svg?raw";
import CIRCLE_QUESTION_SVG from "../assets/circle-question-mark.svg?raw";
import { currentTab, navigate, navigateToSeat } from "../shell.ts";
import { getSession } from "../api.ts";
import { getBlob } from "../data.ts";
import { refresh } from "../refresh.ts";
import {
  getClusterFullscreen,
  getClustersDefaultTab,
  getOpenDefaultCluster,
  setClustersDefaultTab,
} from "../lib/prefs.ts";
import {
  avatarLoaded,
  customAvatarUrl,
  initialAvatarDataUrl,
  showCustomAvatars,
} from "../lib/avatar.ts";
import { mockMode } from "../mock.ts";
import { rowSkeleton } from "../lib/skeletons.ts";
import { getFriendsList } from "./friends-feature/friends.ts";
import { fetchOccupancy } from "./clusters-feature/data.ts";
import {
  attachMapGestures,
  focusMapSeat,
  highlightMapSeat,
  mapSeatIndex,
  resetMapZoom,
} from "./clusters-feature/map-gestures.ts";
import {
  CLUSTER_MAPS,
  CLUSTER_PLAN,
  findClusterMap,
  findDefaultClusterMap,
  isMapStale,
  loadClusterMap,
  preloadClusterMaps,
} from "./clusters-feature/maps.ts";
import { formatTimeAgo, sortActiveUsers } from "./clusters-feature/render.ts";
import {
  getComponentStatus,
  getMinorSeatIssues,
  getSeatSeverity,
  loadSeatReports,
} from "./clusters-feature/reports.ts";
import { seatIssueTooltipHtml } from "./clusters-feature/seat-icons.ts";
import { openSeatReportDialog } from "./seat-report-dialog.ts";
import {
  activeSortIcon,
  activeSortLabel,
  cycleActiveSort,
  loadActiveSort,
} from "./clusters-feature/sort.ts";
import type { ClusterMapDef } from "./clusters-feature/maps.ts";
import type { OccupancyEntry } from "./clusters-feature/types.ts";

const POLL_INTERVAL = 60_000;

/** Trusts the cached default tab only while it still maps to a real view. */
function cachedDefaultTab(): string {
  const tab = getClustersDefaultTab();
  if (tab === "plan" || tab === "active") return tab;
  return tab && findClusterMap(tab) ? tab : "plan";
}

let entries: OccupancyEntry[] = [];
let loading = true;
let error = "";
let started = false;
let pollTimer: ReturnType<typeof setInterval> | null = null;

/**
 * The selected bottom tab: "plan" for the campus floor plan, a cluster map id,
 * or "active" for the online list. Seeded from the last resolved default so a
 * cold start paints the right tab before the cloud setting arrives.
 */
let activeTab = cachedDefaultTab();
/** The tab shown before the cloud default resolved; detects a manual switch. */
const seedTab = activeTab;
/** Cluster picked as default in the extension, applied on first open. */
let initialTabResolved = false;
/** Last seat focused from a location link; kept while the map is shown. */
let focusSeat: string | null = null;
/** The bug button arms the next seat tap for a report. */
let reportMode = false;
/** Legend popover over the map. */
let legendOpen = false;
/** Logins of the user's friends, used to highlight their seats. */
let friends: Set<string> = new Set();

const sortState = loadActiveSort();

function seatFromHash(): string | null {
  const raw = location.hash.replace(/^#\/?/, "");
  const query = raw.indexOf("?");
  if (query === -1) return null;
  const seat = new URLSearchParams(raw.slice(query + 1))
    .get("seat")
    ?.trim()
    .toLowerCase();
  return seat || null;
}

/** Longest available map id that prefixes the seat (`shi-r1-p1` → `shi`). */
function mapIdForSeat(seat: string): string | null {
  const match = CLUSTER_MAPS.filter((m) => seat.startsWith(`${m.id}-`)).sort(
    (a, b) => b.id.length - a.id.length,
  )[0];
  return match?.id ?? null;
}

function switchTab(id: string): void {
  if (id === activeTab) return;
  if (id !== "active" && id !== "plan" && !findClusterMap(id)) return;
  // Switching rooms drops any seat focus and returns the map to the fit view.
  const currentMap = document.getElementById("ft-cluster-map");
  if (currentMap) resetMapZoom(currentMap);
  focusSeat = null;
  reportMode = false;
  // Room to room keeps the full-screen map; leaving the maps closes it.
  const staysOnMap =
    activeTab !== "active" &&
    activeTab !== "plan" &&
    id !== "active" &&
    id !== "plan";
  if (!staysOnMap) {
    mapExpanded = false;
    listExpanded = false;
    fullscreenDismissed = false;
  }
  activeTab = id;
  refresh();
}

/** First tap opens the online list, later taps cycle its sort order. */
function onActiveTab(): void {
  if (activeTab === "active") {
    cycleActiveSort(sortState);
    refresh();
    return;
  }
  switchTab("active");
}

async function loadOccupancy(): Promise<void> {
  try {
    const [occupancy] = await Promise.all([
      fetchOccupancy(),
      loadSeatReports(),
    ]);
    entries = [...occupancy.values()];
    error = "";
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  } finally {
    loading = false;
  }
  refresh();
}

function startTimers(): void {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = setInterval(() => {
    if (document.hidden || currentTab() !== "clusters") return;
    void loadOccupancy();
  }, POLL_INTERVAL);
}

/** True when the fixed cluster-map view (not the Active list) is on screen. */
export function clusterMapVisible(): boolean {
  return activeTab !== "active";
}

export function clustersView(): unknown {
  const seat = seatFromHash();
  if (seat) {
    const mapId = mapIdForSeat(seat);
    activeTab = mapId ?? "active";
  }
  if (activeTab === "plan") return planView();
  if (activeTab !== "active") {
    const map = findClusterMap(activeTab);
    if (map) return mapView(map);
  }
  mapExpanded = false;
  listExpanded = false;
  return html`
    <div class="fixed left-0 right-0 z-10 px-4" style="top: calc(env(safe-area-inset-top) + 1rem); bottom: calc(var(--ft-bottom-h, 7.25rem) + 0.75rem);">
      <div class="card flex h-full min-h-0 flex-col overflow-hidden bg-base-100 shadow-xl">
        <div class="ft-panel-scroll min-h-0 flex-1">
          ${activeList()}
        </div>
      </div>
    </div>
  `;
}

function activeAvatarSrc(entry: OccupancyEntry): string {
  return (
    (showCustomAvatars() ? customAvatarUrl(entry.custom_avatar) : null) ??
    entry.avatar_url ??
    (mockMode ? entry.cdn_uri : null) ??
    initialAvatarDataUrl(entry.login)
  );
}

/** Connected users, sorted as configured. */
function visibleActiveUsers(): OccupancyEntry[] {
  return sortActiveUsers(
    entries,
    sortState.mode,
    sortState.nameDir,
    sortState.sinceDir,
  );
}

function activeList(): unknown {
  if (loading && entries.length === 0) return rowSkeleton(7);
  if (error && entries.length === 0) {
    return html`<div
      class="flex flex-col items-center justify-center gap-3 py-12 px-6 text-center"
    >
      <p class="text-sm opacity-70">Couldn't load the online list.</p>
      <p class="text-xs text-error">${error}</p>
      <button class="btn btn-sm btn-outline" @click=${() => loadClusters(true)}>
        Retry
      </button>
    </div>`;
  }
  if (entries.length === 0) {
    return html`<div class="flex justify-center py-12 px-6 text-sm opacity-60">
      No one is online right now.
    </div>`;
  }
  const sorted = visibleActiveUsers();
  return html`
    <ul class="flex flex-col divide-y divide-base-300">
      ${repeat(
        sorted,
        (entry) =>
          `${entry.login}\n${entry.host}\n${activeAvatarSrc(entry)}`,
        (entry) => row(entry),
      )}
    </ul>
  `;
}

function isWifiHost(host: string): boolean {
  return (host || "").trim().toLowerCase().startsWith("wifi-");
}

function durationLabel(ts: number): string {
  const mins = Math.max(0, Math.round((Date.now() - ts) / 60_000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h${String(m).padStart(2, "0")}` : `${m}m`;
}

function row(e: OccupancyEntry): unknown {
  const since = new Date(e.begin_at);
  const valid = Boolean(e.begin_at) && !Number.isNaN(since.getTime());
  const time = valid
    ? since.toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      })
    : "";
  const sinceTip = valid
    ? `Connected since ${time}, ${durationLabel(since.getTime())}`
    : "";
  const loginKey = e.login.trim().toLowerCase();
  const friend = loginKey !== sessionLogin() && friends.has(loginKey);
  const wifi = isWifiHost(e.host);
  const fallbackAvatar = initialAvatarDataUrl(e.login);
  const avatar = activeAvatarSrc(e);
  const radius = "var(--radius-selector)";
  const locationRadius = valid ? `${radius} ${radius} 0 0` : radius;
  const timeRadius = `0 0 ${radius} ${radius}`;
  return html`
    <li>
      <div
        class="flex items-center gap-3 py-2 px-4 transition-colors hover:bg-base-200/60"
      >
        <a
          href="#/u/${e.login}"
          class="flex items-center gap-3 flex-1 min-w-0 no-underline text-base-content"
          aria-label="Open ${e.name || e.login} (${e.login}) profile${friend
            ? ", friend"
            : ""}"
        >
          <span class="relative shrink-0">
            <img
              class="size-10 rounded-full object-cover shrink-0 bg-base-200 skeleton ${friend
                ? "ring-2 ring-info ring-offset-2 ring-offset-base-100"
                : ""}"
              src="${avatar}"
              alt="${e.login}"
              loading="lazy"
              referrerpolicy="no-referrer"
              @load=${avatarLoaded}
              @error=${(ev: Event) => {
                const img = ev.target as HTMLImageElement;
                if (!img.isConnected) return;
                if (img.dataset.fallbackSet) {
                  img.classList.remove("skeleton");
                  return;
                }
                img.dataset.fallbackSet = "1";
                img.classList.add("skeleton");
                img.src = fallbackAvatar;
              }}
            />
            ${friend
              ? html`<span
                  class="absolute -bottom-1.5 -right-1.5 flex size-4 items-center justify-center rounded-full bg-info text-info-content ring-2 ring-base-100"
                  title="Friend"
                  aria-hidden="true"
                  >${unsafeHTML(
                    USER_CHECK_SVG.replace(
                      "<svg",
                      '<svg width="10" height="10"',
                    ),
                  )}</span
                >`
              : ""}
          </span>
          <div class="flex-1 min-w-0">
            <div class="font-semibold line-clamp-2 break-words">
              ${e.name || e.login}
            </div>
            <div class="text-xs text-base-content/80 truncate">
              ${e.login}
            </div>
          </div>
        </a>
        <div class="join join-vertical shrink-0 [&>*]:w-full">
          ${wifi
            ? html`<span
                class="badge badge-secondary badge-md join-item"
                style="border-radius:${locationRadius}"
                data-tip="${sinceTip || "Connected over Wi-Fi"}"
                title="Connected over Wi-Fi (${e.host})"
                >Wi-Fi</span
              >`
            : html`<button
                type="button"
                class="badge badge-secondary badge-md join-item cursor-pointer transition-all hover:brightness-110 active:scale-95"
                style="border-radius:${locationRadius}"
                title="Show ${e.host} on the cluster map"
                aria-label="Show ${e.host} on the cluster map"
                @click=${() => navigateToSeat(e.host)}
              >
                ${e.host}
              </button>`}
          ${valid
            ? html`<span
                class="badge badge-success badge-md join-item font-medium tabular-nums"
                style="border-radius:${timeRadius}"
                data-tip="${sinceTip}"
                >${durationLabel(since.getTime())}</span
              >`
            : ""}
        </div>
      </div>
    </li>
  `;
}

function seatedEntries(map: ClusterMapDef): OccupancyEntry[] {
  return entries.filter((entry) =>
    map.seatIds.has((entry.host || "").trim().toLowerCase()),
  );
}

function sessionLogin(): string {
  return (getSession()?.login ?? "").trim().toLowerCase();
}

async function loadFriendLogins(): Promise<void> {
  try {
    const list = await getFriendsList();
    friends = new Set(list.map((l) => l.trim().toLowerCase()));
    refresh();
  } catch {
    /* offline: no friend highlights */
  }
}

/** Entries ordered by connection time, newest first. */
function connectionList(seated: OccupancyEntry[]): OccupancyEntry[] {
  return seated.slice().sort((a, b) => {
    const at = Date.parse(a.begin_at || "") || 0;
    const bt = Date.parse(b.begin_at || "") || 0;
    return bt - at || a.login.localeCompare(b.login);
  });
}

function connectionRow(entry: OccupancyEntry): unknown {
  const since = new Date(entry.begin_at);
  const valid = Boolean(entry.begin_at) && !Number.isNaN(since.getTime());
  const time = valid
    ? since.toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      })
    : "—";
  const ago = valid ? formatTimeAgo(since.getTime()) : "—";
  const fallbackAvatar = initialAvatarDataUrl(entry.login);
  const avatar = activeAvatarSrc(entry);
  const loginKey = entry.login.trim().toLowerCase();
  const friend = loginKey !== sessionLogin() && friends.has(loginKey);
  return html`
    <li>
      <a
        href="#/u/${entry.login}"
        class="flex items-center gap-2.5 py-1.5 min-w-0 text-base-content no-underline"
        title="${entry.host}, since ${time}${friend ? ", friend" : ""}"
      >
        <span class="relative shrink-0">
          <img
            class="size-8 rounded-full object-cover shrink-0 bg-base-200 skeleton ${friend
              ? "ring-2 ring-info ring-offset-2 ring-offset-base-100"
              : ""}"
            src="${avatar}"
            alt="${entry.login}"
            loading="lazy"
            referrerpolicy="no-referrer"
            @load=${avatarLoaded}
            @error=${(ev: Event) => {
              const img = ev.target as HTMLImageElement;
              if (!img.isConnected) return;
              if (img.dataset.fallbackSet) {
                img.classList.remove("skeleton");
                return;
              }
              img.dataset.fallbackSet = "1";
              img.classList.add("skeleton");
              img.src = fallbackAvatar;
            }}
          />
          ${friend
            ? html`<span
                class="absolute -bottom-1 -right-1 flex size-3.5 items-center justify-center rounded-full bg-info text-info-content ring-2 ring-base-100"
                title="Friend"
                aria-hidden="true"
                >${unsafeHTML(
                  USER_CHECK_SVG.replace(
                    "<svg",
                    '<svg width="9" height="9"',
                  ),
                )}</span
              >`
            : ""}
        </span>
        <div class="flex-1 min-w-0">
          <div class="text-sm font-semibold line-clamp-2 break-words">
            ${entry.name || entry.login}
          </div>
          <div class="text-xs opacity-60 truncate">${entry.login}</div>
        </div>
        <span
          class="badge badge-success badge-md shrink-0 tabular-nums"
          title="connected at ${time}"
          >${ago}</span
        >
      </a>
    </li>
  `;
}

let mapExpanded = false;
let listExpanded = false;
/** The user closed the full-screen map in this visit; leaving the maps clears
 *  it so the preference applies again on the next cluster. */
let fullscreenDismissed = false;

function toggleMapExpanded(): void {
  mapExpanded = !mapExpanded;
  if (mapExpanded) listExpanded = false;
  fullscreenDismissed = !mapExpanded;
  refresh();
}

function toggleListExpanded(): void {
  listExpanded = !listExpanded;
  if (listExpanded) {
    mapExpanded = false;
    fullscreenDismissed = true;
  }
  refresh();
}

/** Arms the map so the next seat tap (avatar or empty) opens the report sheet. */
function toggleReportMode(): void {
  reportMode = !reportMode;
  refresh();
}

/** Shows/hides the marker legend over the map. */
function toggleLegend(): void {
  legendOpen = !legendOpen;
  refresh();
}

const LEGEND_ROWS = [
  {
    swatch:
      '<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path d="M5 5 19 19 M19 5 5 19" fill="none" stroke="#d9453f" stroke-width="2.4" stroke-linecap="round"/></svg>',
    label: "No computer",
  },
  {
    swatch:
      '<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><rect x="3" y="3" width="18" height="18" rx="3" fill="#d9453f" fill-opacity="0.22" stroke="#d9453f" stroke-width="1.5"/></svg>',
    label: "Broken computer (Power / Network)",
  },
  {
    swatch:
      '<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="#df9539" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>',
    label: "Keyboard or mouse scroll issue",
  },
  {
    swatch:
      '<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><rect x="2" y="7" width="20" height="10" rx="5" fill="none" stroke="#38bdf8" stroke-width="1.6"/><rect x="7" y="11" width="10" height="2" rx="1" fill="#38bdf8"/></svg>',
    label: "USB-C port reported",
  },
  {
    swatch:
      '<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><rect x="3" y="3" width="18" height="18" rx="3" fill="var(--color-success)" fill-opacity="0.3" stroke="var(--color-success)" stroke-width="1.5"/></svg>',
    label: "Newer computer",
  },
] as const;

function legendPanel(): unknown {
  return html`<div
    class="absolute left-3 top-14 z-20 w-64 rounded-xl border border-base-300 bg-base-100 p-3 shadow-xl ft-card-frame"
  >
    <div
      class="mb-1.5 text-[11px] font-semibold uppercase tracking-wide opacity-60"
    >
      Markers
    </div>
    ${LEGEND_ROWS.map(
      (row) =>
        html`<div class="flex items-center gap-2 py-0.5">
          <span
            class="size-3.5 shrink-0 flex items-center justify-center [&>svg]:w-full [&>svg]:h-full"
            >${unsafeHTML(row.swatch)}</span
          >
          <span class="text-[11px] leading-tight">${row.label}</span>
        </div>`,
    )}
  </div>`;
}

const PLAN_CLUSTER_IDS = new Set(CLUSTER_MAPS.map((m) => m.id));

/** Cluster id under a plan tap/keypress, if any. */
function planClusterFrom(target: EventTarget | null): string | null {
  if (!(target instanceof Element)) return null;
  const region = target.closest("[data-cluster]");
  const id = region?.getAttribute("data-cluster") ?? "";
  return PLAN_CLUSTER_IDS.has(id) ? id : null;
}

function onPlanClick(e: Event): void {
  const id = planClusterFrom(e.target);
  if (!id) return;
  e.preventDefault();
  switchTab(id);
}

function onPlanKeydown(e: KeyboardEvent): void {
  if (e.key !== "Enter" && e.key !== " ") return;
  const id = planClusterFrom(e.target);
  if (!id) return;
  e.preventDefault();
  switchTab(id);
}

/** Campus floor plan: a room picker that opens the matching cluster map. */
function planView(): unknown {
  const plan = CLUSTER_PLAN;
  ensureMap(plan);
  return html`
    <div
      class="fixed left-0 right-0 z-10 flex flex-col gap-3 px-4"
      style="top: calc(env(safe-area-inset-top) + 1rem); bottom: calc(var(--ft-bottom-h, 7.25rem) + 0.75rem);"
      data-no-swipe
    >
      <div
        class="relative flex-1 min-h-0 flex flex-col rounded-xl bg-base-100 p-2 shadow-lg ft-card-frame"
        data-no-swipe
      >
        ${plan.svg
          ? html`<div
              id="ft-cluster-map"
              class="cluster-map plan-map flex-1 min-h-0"
              data-no-swipe
              aria-label="Campus floor plan"
              @click=${onPlanClick}
              @keydown=${onPlanKeydown}
            >
              ${unsafeHTML(plan.svg)}
            </div>`
          : plan.failed
            ? mapFailed(plan)
            : mapLoading()}
      </div>
    </div>
  `;
}

function mapView(map: ClusterMapDef): unknown {
  if (getClusterFullscreen() && !fullscreenDismissed) mapExpanded = true;
  ensureMap(map);
  const seated = seatedEntries(map);
  const connections = connectionList(seated);
  const taken = seated.length;
  const svg = map.svg;
  const usable = usableSeats(map);
  const mapButtonClass =
    "btn btn-sm size-10 border-none p-0 shadow-sm backdrop-blur-sm active:scale-95";
  const mapButtonLook = "bg-base-100/70 text-base-content hover:bg-base-100";
  return html`
    <div
      class="fixed left-0 right-0 z-10 flex flex-col gap-3 px-4"
      style="top: calc(env(safe-area-inset-top) + 1rem); bottom: calc(var(--ft-bottom-h, 7.25rem) + 0.75rem);"
      data-no-swipe
    >
      <div
        class="${listExpanded
          ? "hidden"
          : mapExpanded
            ? "absolute inset-x-4 inset-y-0 flex flex-col rounded-box bg-base-100 p-2 shadow-lg ft-card-frame"
            : "relative flex-70 min-h-0 flex flex-col rounded-box bg-base-100 p-2 shadow-lg ft-card-frame"}"
        data-no-swipe
      >
        <button
          type="button"
          class="${mapButtonClass} ft-hero-corner-right ${mapButtonLook} absolute bottom-0 right-0 z-10"
          aria-label=${mapExpanded
            ? "Exit full screen"
            : "Open the map full screen"}
          title=${mapExpanded ? "Exit full screen" : "Full screen"}
          @click=${toggleMapExpanded}
        >
          ${mapExpanded
            ? unsafeHTML(
                MINIMIZE_SVG.replace("<svg", '<svg width="20" height="20"'),
              )
            : unsafeHTML(
                MAXIMIZE_SVG.replace("<svg", '<svg width="20" height="20"'),
              )}
        </button>
        <button
          type="button"
          class="${mapButtonClass} ft-corner-tl ${mapButtonLook} absolute top-0 left-0 z-20"
          aria-label="What the markers mean"
          title=${legendOpen ? "" : "Legend"}
          aria-pressed=${legendOpen}
          @click=${toggleLegend}
        >
          ${unsafeHTML(
            CIRCLE_QUESTION_SVG.replace("<svg", '<svg width="20" height="20"'),
          )}
        </button>
        ${legendOpen ? legendPanel() : ""}
        <button
          type="button"
          class="${mapButtonClass} ft-hero-corner-left absolute bottom-0 left-0 z-10 ${reportMode
            ? "bg-primary text-primary-content"
            : mapButtonLook}"
          aria-label=${reportMode
            ? "Cancel reporting"
            : "Report a computer issue"}
          title=${reportMode
            ? "Tap a seat to report an issue"
            : "Report a computer issue"}
          aria-pressed=${reportMode}
          @click=${toggleReportMode}
        >
          ${unsafeHTML(BUG_SVG.replace("<svg", '<svg width="20" height="20"'))}
        </button>
        ${reportMode
          ? html`<div
              class="absolute bottom-[3.25rem] left-0 z-10 rounded-full bg-base-100/90 px-2.5 py-1 text-[11px] font-medium shadow-md backdrop-blur-md"
            >
              Tap a seat to report
            </div>`
          : ""}
        ${svg
          ? html`<div
              id="ft-cluster-map"
              class="cluster-map flex-1 min-h-0"
              data-no-swipe
              aria-label="${map.label} cluster map"
            >
              ${unsafeHTML(svg)}
            </div>`
          : map.failed
            ? mapFailed(map)
            : mapLoading()}
      </div>

      ${mapExpanded
        ? ""
        : html`<div
            class="${listExpanded
              ? "absolute inset-x-4 inset-y-0 flex flex-col rounded-xl bg-base-100 p-3 shadow-lg ft-card-frame"
              : "flex-30 min-h-0 flex flex-col rounded-xl bg-base-100 p-3 shadow-lg ft-card-frame"}"
          >
            <div class="flex shrink-0 items-center justify-between gap-2 pb-1">
              <h2 class="font-semibold">Connections</h2>
              <div class="flex items-center gap-1.5">
                ${listExpanded
                  ? ""
                  : html`<button
                      type="button"
                      class="btn btn-square btn-xs border border-base-300 bg-base-100 ft-btn-frame"
                      aria-label="Expand the connections list"
                      title="Expand the list"
                      @click=${toggleListExpanded}
                    >
                      ${unsafeHTML(
                        MAXIMIZE_SVG.replace(
                          "<svg",
                          '<svg width="16" height="16"',
                        ),
                      )}
                    </button>`}
                <span class="badge badge-info tabular-nums">
                  ${svg ? `${taken} / ${usable}` : "…"}
                </span>
              </div>
            </div>
            ${svg
              ? connections.length
                ? html`<div
                    class="no-scrollbar min-h-0 flex-1 overflow-y-auto ${listExpanded
                      ? "pb-10"
                      : ""}"
                  >
                    <ul class="flex flex-col divide-y divide-base-300 pl-1">
                      ${repeat(
                        connections,
                        (entry) =>
                          `${entry.login}\n${entry.host}\n${activeAvatarSrc(entry)}`,
                        (entry) => connectionRow(entry),
                      )}
                    </ul>
                  </div>`
                : html`<p class="py-3 text-center text-sm opacity-60">
                    No one is seated in this cluster right now.
                  </p>`
              : map.failed
                ? html`<p class="py-3 text-center text-sm opacity-60">
                    No one is seated in this cluster right now.
                  </p>`
                : rowSkeleton(3, "size-8", "")}
            ${listExpanded
              ? html`<button
                  type="button"
                  class="btn btn-square btn-sm absolute bottom-2 right-2 z-10 border border-base-300 bg-base-100/80 backdrop-blur ft-btn-frame"
                  aria-label="Restore the cluster map"
                  title="Show the map"
                  @click=${toggleListExpanded}
                >
                  ${unsafeHTML(
                    MINIMIZE_SVG.replace("<svg", '<svg width="18" height="18"'),
                  )}
                </button>`
              : ""}
          </div>`}
    </div>
  `;
}

/** Fetches the map when its tab is shown (or finishes a preload already running). */
function ensureMap(map: ClusterMapDef): void {
  if (map.failed || !isMapStale(map)) return;
  void loadClusterMap(map).then(() => refresh());
}

function mapLoading(): unknown {
  return html`<div
    class="flex min-h-0 flex-1 flex-col"
    role="status"
    aria-label="Loading the cluster map"
  >
    <div class="skeleton w-full flex-1 rounded-box"></div>
  </div>`;
}

function mapFailed(map: ClusterMapDef): unknown {
  return html`<div
    class="flex flex-col items-center justify-center gap-2 py-16 text-center"
  >
    <p class="text-sm opacity-60">Could not load the ${map.label} map.</p>
    <button
      class="btn btn-sm"
      @click=${() => {
        map.failed = false;
        void loadClusterMap(map, true).then(() => refresh());
      }}
    >
      Retry
    </button>
  </div>`;
}

/** Seats on the map that have a working computer. */
function usableSeats(map: ClusterMapDef): number {
  let reportedUnusable = 0;
  for (const seat of map.seatIds) {
    if (getComponentStatus(seat, "computer")?.status === "broken") {
      reportedUnusable++;
    }
  }
  return Math.max(0, map.seatIds.size - reportedUnusable);
}

/** The Clusters bottom tab bar, rendered by the shell above the dock. */
export function clustersBottomBar(): unknown {
  const isActive = activeTab === "active";
  const online = entries.length;
  const activeTitle = isActive
    ? `Sorted by ${activeSortLabel(sortState)}${
        online ? `, ${online} online` : ""
      } — tap to change sorting`
    : online
      ? `Active — ${online} online`
      : "Active";
  const activeIcon = isActive ? activeSortIcon(sortState) : USER_GROUP_SVG;
  return html`
    <div class="ft-subtabs flex gap-2 px-4 pb-2">
      <div class="min-w-0 flex-1">
        <div class="segmented-tabs-host">
          <div
            class="count-tabs flex flex-1 gap-1 rounded-xl bg-base-200 p-1.5 ft-card-frame"
            role="tablist"
            aria-label="Campus"
          >
            <button
              role="tab"
              aria-selected=${activeTab === "plan" ? "true" : "false"}
              class="tab-btn ${activeTab === "plan" ? "active" : ""}"
              title="Campus floor plan"
              aria-label="Campus floor plan"
              @click=${() => switchTab("plan")}
            >
              <span class="tab-count tab-count-icon"
                >${unsafeHTML(
                  MAP_SVG.replace("<svg", '<svg width="18" height="18"'),
                )}</span
              >
            </button>
            ${CLUSTER_MAPS.map((m) => {
              const { seated, seats } = clusterCounts(m);
              return html`
                <button
                  role="tab"
                  aria-selected=${activeTab === m.id ? "true" : "false"}
                  class="tab-btn ${activeTab === m.id ? "active" : ""}"
                  title=${seated > 0
                    ? `${m.label} — ${seated} of ${seats} seats taken`
                    : m.label}
                  @click=${() => switchTab(m.id)}
                >
                  ${html`<span class="tab-count">${m.label}</span>`}
                  ${seated > 0
                    ? html`<span class="tab-total">${seated}/${seats}</span>`
                    : ""}
                </button>
              `;
            })}
            <button
              role="tab"
              aria-selected=${isActive ? "true" : "false"}
              class="tab-btn ${isActive ? "active" : ""}"
              title=${activeTitle}
              aria-label=${activeTitle}
              @click=${onActiveTab}
            >
              <span class="tab-count tab-count-icon"
                >${unsafeHTML(
                  activeIcon.replace("<svg", '<svg width="14" height="14"'),
                )}</span
              >
              ${online > 0
                ? html`<span class="tab-total">${online}</span>`
                : ""}
            </button>
          </div>
        </div>
      </div>
      <button
        type="button"
        class="btn h-auto w-14 shrink-0 self-stretch rounded-xl bg-base-100 p-0 shadow-lg ft-card-frame"
        aria-label="Students directory"
        title="Students"
        @click=${() => navigate("students")}
      >
        ${unsafeHTML(
          USER_SEARCH_SVG.replace("<svg", '<svg width="20" height="20"'),
        )}
      </button>
    </div>
  `;
}

export async function loadClusters(force = false): Promise<void> {
  preloadClusterMaps(force && !document.hidden, refresh);
  if (!started) {
    started = true;
    startTimers();
    void loadFriendLogins();
    void applyDefaultCluster();
    await loadOccupancy();
    return;
  }
  if (force && !document.hidden) {
    loading = entries.length === 0;
    await loadOccupancy();
  }
}

/**
 * Opens the cluster the user picked as default in the extension (synced through
 * the cloud settings blob). Seat deep links still win, the choice is applied
 * only once per session so switching tabs afterwards sticks, and a missing or
 * unresolvable setting leaves the campus plan.
 */
async function applyDefaultCluster(): Promise<void> {
  if (initialTabResolved) return;
  initialTabResolved = true;
  if (!getOpenDefaultCluster() || seatFromHash() || activeTab !== seedTab)
    return;

  let id: unknown;
  try {
    id = (await getBlob()).settings?.CLUSTERS_DEFAULT_ID;
  } catch {
    return; // keep the cached tab; offline is not an error here
  }

  let tab = "plan";
  if (typeof id === "string" && id.trim()) {
    if (id.trim().toLowerCase() === "active") {
      tab = "active";
    } else {
      const map = await findDefaultClusterMap(id);
      // Couldn't resolve the id (e.g. campus data offline): keep what we have.
      if (!map) return;
      tab = map.id;
    }
  }

  setClustersDefaultTab(tab);
  // Don't yank the map away if the user switched tabs while we were fetching.
  if (activeTab !== seedTab) return;
  if (activeTab === tab) return;
  activeTab = tab;
  refresh();
}

const XLINK_NS = "http://www.w3.org/1999/xlink";
const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * What is painted in each seat image, per SVG. Re-renders are frequent (poll,
 * tab switch), so unchanged seats are never touched again.
 */
const paintedSeats = new WeakMap<SVGSVGElement, Map<string, string>>();
/** Normalised ids of seats exported with the builder's `seat-newer` class. */
const newerSeats = new WeakMap<SVGSVGElement, Set<string>>();
/** Green rings marking friends' seats, per SVG. */
const friendRings = new WeakMap<SVGSVGElement, Map<string, SVGRectElement>>();
/** Skeleton placeholders shown while seat avatars download, per SVG. */
const seatSkeletons = new WeakMap<
  SVGSVGElement,
  Map<string, SVGRectElement>
>();
/** Red crosses marking seats with any broken component, per SVG. */
const brokenCrosses = new WeakMap<SVGSVGElement, Map<string, SVGPathElement>>();
/** USB-C glyphs on empty seats that reported a port, per SVG. */
const usbcBadges = new WeakMap<SVGSVGElement, Map<string, SVGGElement>>();
/** Warning triangles on seats with non-blocking defects, per SVG. */
const warningBadges = new WeakMap<SVGSVGElement, Map<string, SVGGElement>>();
/** Red rings drawn above the avatar of a seat with no computer, per SVG. */
const noComputerRings = new WeakMap<
  SVGSVGElement,
  Map<string, SVGRectElement>
>();
/** Dashed report-mode targets over every seat, per SVG. */
const reportModeTargets = new WeakMap<
  SVGSVGElement,
  Map<string, SVGRectElement>
>();

function seatBox(img: SVGImageElement): {
  x: number;
  y: number;
  w: number;
  h: number;
} {
  const read = (name: string) => Number(img.getAttribute(name));
  const x = read("x");
  const y = read("y");
  const w = read("width");
  const h = read("height");
  if ([x, y, w, h].every(Number.isFinite) && w > 0 && h > 0) {
    return { x, y, w, h };
  }
  const box = img.getBBox();
  return { x: box.x, y: box.y, w: box.width, h: box.height };
}

/** Cross over seats with no computer at all (presence answer). */
function applyNoComputerCrosses(svg: SVGSVGElement): void {
  let crosses = brokenCrosses.get(svg);
  if (!crosses) {
    crosses = new Map();
    brokenCrosses.set(svg, crosses);
  }
  for (const [id, img] of mapSeatIndex(svg)) {
    // Only a missing computer crosses a seat out; a broken power/network is a
    // red tint instead (rendered by applyBrokenSeat below).
    const broken = getComponentStatus(id, "computer")?.status === "broken";
    const existing = crosses.get(id);
    if (!broken) {
      if (existing) {
        existing.remove();
        crosses.delete(id);
      }
      continue;
    }
    if (existing || !img.parentNode) continue;

    const { x, y, w, h } = seatBox(img);
    // Same inset and stroke as the builder's static `.cross` paths.
    const inset = Math.min(w, h) * 0.18;
    const x1 = x + inset;
    const y1 = y + inset;
    const x2 = x + w - inset;
    const y2 = y + h - inset;

    const cross = document.createElementNS(SVG_NS, "path");
    cross.setAttribute("class", "cross seat-report-cross");
    cross.setAttribute("data-seat", id);
    cross.setAttribute("stroke-width", "2.2");
    cross.setAttribute(
      "d",
      `M ${x1} ${y1} L ${x2} ${y2} M ${x2} ${y1} L ${x1} ${y2}`,
    );
    const transform = img.getAttribute("transform");
    if (transform) cross.setAttribute("transform", transform);

    img.parentNode.appendChild(cross);
    crosses.set(id, cross);
  }
}

let usbcTemplate: Element | null = null;

/** One shared parse of the USB-C asset, cloned per seat. */
function usbcGlyph(size: number): SVGSVGElement {
  usbcTemplate ??= new DOMParser().parseFromString(
    USBC_SVG,
    "image/svg+xml",
  ).documentElement;
  const glyph = document.importNode(
    usbcTemplate,
    true,
  ) as unknown as SVGSVGElement;
  glyph.setAttribute("width", String(size));
  glyph.setAttribute("height", String(size / 2));
  return glyph;
}

/** Little USB-C glyph on empty seats reported to have a port. */
function applyUsbcSeats(
  svg: SVGSVGElement,
  occupied: Map<string, OccupancyEntry>,
): void {
  let badges = usbcBadges.get(svg);
  if (!badges) {
    badges = new Map();
    usbcBadges.set(svg, badges);
  }
  for (const [id, img] of mapSeatIndex(svg)) {
    const show =
      !occupied.has(id) && getComponentStatus(id, "usbc")?.status === "works";
    const existing = badges.get(id);
    if (!show) {
      if (existing) {
        existing.remove();
        badges.delete(id);
      }
      continue;
    }
    if (existing || !img.parentNode) continue;

    const { x, y, w, h } = seatBox(img);
    // Both bottom badges (USB-C and warning) share the seat width: keep each
    // glyph at 35% so 2 × size + 2 × inset stays under the seat.
    const size = Math.max(8, Math.min(16, Math.min(w, h) * 0.35));
    const inset = Math.max(1, Math.min(w, h) * 0.1);

    const badge = document.createElementNS(SVG_NS, "g");
    badge.setAttribute("class", "seat-usbc-badge");
    const imageTransform = img.getAttribute("transform");
    badge.setAttribute(
      "transform",
      `${imageTransform ? `${imageTransform} ` : ""}translate(${
        x + w - size - inset
      } ${y + h - size / 2 - inset})`,
    );
    badge.appendChild(usbcGlyph(size));

    img.parentNode.insertBefore(badge, img.nextSibling);
    badges.set(id, badge);
  }
}

let warningTemplate: Element | null = null;

/** One shared parse of the warning asset, cloned per seat. */ function warningGlyph(
  size: number,
): SVGSVGElement {
  warningTemplate ??= new DOMParser().parseFromString(
    WARNING_SVG,
    "image/svg+xml",
  ).documentElement;
  const glyph = document.importNode(
    warningTemplate,
    true,
  ) as unknown as SVGSVGElement;
  glyph.setAttribute("width", String(size));
  glyph.setAttribute("height", String(size));
  return glyph;
}

/** Red tint (and avatar ring) for a seat whose computer is broken. */
function applyBrokenSeat(
  svg: SVGSVGElement,
  id: string,
  img: SVGImageElement,
): void {
  let rings = noComputerRings.get(svg);
  if (!rings) {
    rings = new Map();
    noComputerRings.set(svg, rings);
  }
  const escaped =
    typeof CSS !== "undefined" && CSS.escape ? CSS.escape(id) : id;
  const rect = svg.querySelector<SVGRectElement>(`rect[id="${escaped}"]`);
  const on = getSeatSeverity(id) === "blocking";
  rect?.classList.toggle("seat-broken", on);

  const ring = rings.get(id);
  const occupied = Boolean(
    img.getAttribute("href") || img.getAttributeNS(XLINK_NS, "href"),
  );
  if (!on || !occupied) {
    if (ring) {
      ring.remove();
      rings.delete(id);
    }
    return;
  }
  if (ring || !rect || !img.parentNode) return;
  // The seat's own stroke sits under its avatar, so the red outline has to be
  // drawn above the <image> to stay visible when someone is seated.
  const created = document.createElementNS(SVG_NS, "rect");
  created.setAttribute("class", "seat-broken-ring");
  for (const name of ["x", "y", "width", "height", "rx", "transform"]) {
    const value = rect.getAttribute(name);
    if (value) created.setAttribute(name, value);
  }
  img.parentNode.insertBefore(created, img.nextSibling);
  rings.set(id, created);
}

/**
 * Warning triangle on seats with a reported non-blocking defect (keyboard,
 * mouse scroll). Crossed seats only show the cross. Also tints seats reported
 * as having no computer, which is a presence answer and never a cross.
 */
function applyWarningSeats(svg: SVGSVGElement): void {
  let badges = warningBadges.get(svg);
  if (!badges) {
    badges = new Map();
    warningBadges.set(svg, badges);
  }
  for (const [id, img] of mapSeatIndex(svg)) {
    applyBrokenSeat(svg, id, img);
    // Crossed (no computer) and broken (red-tinted) seats only show that: the
    // triangle is reserved for seats with non-blocking defects.
    const noComputer = getComponentStatus(id, "computer")?.status === "broken";
    const issues =
      noComputer || getSeatSeverity(id) === "blocking"
        ? []
        : getMinorSeatIssues(id);
    const existing = badges.get(id);
    if (issues.length === 0) {
      if (existing) {
        existing.remove();
        badges.delete(id);
      }
      continue;
    }

    const tip = seatIssueTooltipHtml(issues);
    if (existing) {
      if (existing.getAttribute("data-tip-html") !== tip) {
        existing.removeAttribute("data-tip");
        existing.setAttribute("data-tip-html", tip);
      }
      continue;
    }
    if (!img.parentNode) continue;

    const { x, y, w, h } = seatBox(img);
    // Both bottom badges (USB-C and warning) share the seat width: keep each
    // glyph at 35% so 2 × size + 2 × inset stays under the seat.
    const size = Math.max(8, Math.min(16, Math.min(w, h) * 0.35));
    const inset = Math.max(1, Math.min(w, h) * 0.1);

    const badge = document.createElementNS(SVG_NS, "g");
    badge.setAttribute("class", "seat-warning-badge");
    badge.setAttribute("data-tip-html", tip);
    const imageTransform = img.getAttribute("transform");
    // The triangle asset has ~15% empty space below the glyph; drop it so its
    // visible bottom matches the USB-C badge's bottom.
    const bottom = y + h - size - inset + size * 0.15;
    badge.setAttribute(
      "transform",
      `${imageTransform ? `${imageTransform} ` : ""}translate(${x + inset} ${bottom})`,
    );
    badge.appendChild(warningGlyph(size));

    img.parentNode.insertBefore(badge, img.nextSibling);
    badges.set(id, badge);
  }
}

/** Dashed outline over every seat while the bug button is armed. */
function applyReportModeTargets(svg: SVGSVGElement): void {
  let targets = reportModeTargets.get(svg);
  if (!targets) {
    targets = new Map();
    reportModeTargets.set(svg, targets);
  }
  if (!reportMode) {
    for (const target of targets.values()) target.remove();
    targets.clear();
    return;
  }

  const seats = mapSeatIndex(svg);
  for (const [id, img] of seats) {
    if (targets.has(id) || !img.parentNode) continue;
    const { x, y, w, h } = seatBox(img);
    const target = document.createElementNS(SVG_NS, "rect");
    target.setAttribute("class", "seat-report-target");
    target.setAttribute("data-seat", id);
    target.setAttribute("x", String(x));
    target.setAttribute("y", String(y));
    target.setAttribute("width", String(w));
    target.setAttribute("height", String(h));

    const rx = img.getAttribute("rx");
    if (rx) {
      target.setAttribute("rx", rx);
    } else if ((img.getAttribute("clip-path") || "").includes("circle")) {
      target.setAttribute("rx", String(Math.min(w, h) / 2));
    }
    const transform = img.getAttribute("transform");
    if (transform) target.setAttribute("transform", transform);

    img.parentNode.insertBefore(target, img.nextSibling);
    targets.set(id, target);
  }

  for (const [id, target] of [...targets]) {
    if (seats.has(id)) continue;
    target.remove();
    targets.delete(id);
  }
}

/** Opens the component sheet for a seat long-pressed or armed by the bug button. */
function openSeatReports(seat: string): void {
  const map = findClusterMap(activeTab);
  if (!map) return;
  const entry = entries.find(
    (item) => item.host?.trim().toLowerCase() === seat,
  );
  reportMode = false;
  openSeatReportDialog({
    seat,
    cluster: map.id,
    occupant: entry?.login ?? null,
  });
  refresh();
}

/** Places (or reuses) a skeleton rect under a seat while its avatar loads. */
function showSeatSkeleton(
  id: string,
  img: SVGImageElement,
  skeletons: Map<string, SVGRectElement>,
): void {
  if (!img.parentNode) return;
  let rect = skeletons.get(id);
  if (!rect || !rect.isConnected) {
    rect = document.createElementNS(SVG_NS, "rect");
    rect.setAttribute("class", "seat-avatar-skeleton");
    rect.setAttribute("aria-hidden", "true");
    for (const name of [
      "x",
      "y",
      "width",
      "height",
      "rx",
      "ry",
      "transform",
      "clip-path",
    ]) {
      const value = img.getAttribute(name);
      if (value) rect.setAttribute(name, value);
    }
    skeletons.set(id, rect);
  }
  if (img.previousSibling !== rect) img.parentNode.insertBefore(rect, img);
}

function clearSeatSkeleton(
  id: string,
  img: SVGImageElement,
  skeletons: Map<string, SVGRectElement>,
): void {
  skeletons.get(id)?.remove();
  skeletons.delete(id);
  img.classList.remove("seat-avatar-loading");
}

/** Fills each seat's empty <image> with the avatar of whoever is sitting there. */
function applyMapOccupancy(): void {
  const mapEl = document.getElementById("ft-cluster-map");
  if (!mapEl) return;
  const svg = mapEl.querySelector<SVGSVGElement>("svg");
  if (!svg) return;

  let newer = newerSeats.get(svg);
  if (!newer) {
    newer = new Set<string>();
    const index = mapSeatIndex(svg);
    svg.querySelectorAll<Element>("rect.seat-newer[id]").forEach((rect) => {
      const id = (rect.getAttribute("id") || "").trim().toLowerCase();
      if (!id) return;
      newer!.add(id);
      const img = index.get(id);
      if (!img?.parentNode) return;
      // The seat's own stroke sits under its avatar, so draw the ring above the
      // <image> to keep the newer-seat outline visible when someone is seated.
      const ring = document.createElementNS(SVG_NS, "rect");
      ring.setAttribute("class", "seat-newer-ring");
      for (const name of ["x", "y", "width", "height", "rx", "transform"]) {
        const value = rect.getAttribute(name);
        if (value) ring.setAttribute(name, value);
      }
      img.parentNode.insertBefore(ring, img.nextSibling);
    });
    newerSeats.set(svg, newer);
  }

  const byHost = new Map<string, OccupancyEntry>();
  for (const entry of entries) {
    const host = entry.host?.trim().toLowerCase();
    if (host) byHost.set(host, entry);
  }

  let painted = paintedSeats.get(svg);
  if (!painted) {
    painted = new Map();
    paintedSeats.set(svg, painted);
  }
  let skeletons = seatSkeletons.get(svg);
  if (!skeletons) {
    skeletons = new Map();
    seatSkeletons.set(svg, skeletons);
  }

  for (const [id, img] of mapSeatIndex(svg)) {
    const entry = byHost.get(id);
    if (!entry) {
      if (!painted.has(id)) continue;
      img.removeAttribute("href");
      img.removeAttributeNS(XLINK_NS, "href");
      img.removeAttribute("data-login");
      img.onload = null;
      img.onerror = null;
      clearSeatSkeleton(id, img, skeletons);
      painted.delete(id);
      continue;
    }
    const fallback = initialAvatarDataUrl(entry.login);
    const src =
      (showCustomAvatars() ? customAvatarUrl(entry.custom_avatar) : null) ??
      entry.avatar_url ??
      (mockMode ? entry.cdn_uri : fallback);
    const signature = `${entry.login}\n${src}\n${fallback}`;
    if (painted.get(id) === signature) continue;
    let currentSrc = src;
    // Hide the previous picture and show a skeleton until the new avatar has
    // actually loaded, so an old occupant never lingers on the changed seat.
    img.classList.add("seat-avatar-loading");
    img.removeAttribute("data-login");
    showSeatSkeleton(id, img, skeletons);
    img.onload = () => {
      if (img.getAttribute("href") !== currentSrc) return;
      clearSeatSkeleton(id, img, skeletons);
      img.setAttribute("data-login", entry.login);
    };
    img.onerror = () => {
      if (img.getAttribute("href") !== currentSrc) return;
      if (currentSrc === fallback) {
        img.onerror = null;
        clearSeatSkeleton(id, img, skeletons);
        img.setAttribute("data-login", entry.login);
        return;
      }
      currentSrc = fallback;
      img.setAttribute("href", fallback);
      img.setAttributeNS(XLINK_NS, "xlink:href", fallback);
    };
    img.setAttribute("href", src);
    img.setAttributeNS(XLINK_NS, "xlink:href", src);
    painted.set(id, signature);
  }

  // Green ring around seats where a friend is sitting.
  let rings = friendRings.get(svg);
  if (!rings) {
    rings = new Map();
    friendRings.set(svg, rings);
  }
  const me = sessionLogin();
  for (const [id, img] of mapSeatIndex(svg)) {
    const entry = byHost.get(id);
    const login = entry?.login.trim().toLowerCase() ?? "";
    const isFriend = Boolean(login && login !== me && friends.has(login));
    const ring = rings.get(id);
    if (isFriend && !ring && img.parentNode) {
      const rect = document.createElementNS(SVG_NS, "rect");
      rect.setAttribute("class", "seat-friend-ring");
      rect.setAttribute("data-seat", id);
      for (const name of ["x", "y", "width", "height", "rx", "transform"]) {
        const value = img.getAttribute(name);
        if (value) rect.setAttribute(name, value);
      }
      img.parentNode.insertBefore(rect, img.nextSibling);
      rings.set(id, rect);
    } else if (!isFriend && ring) {
      ring.remove();
      rings.delete(id);
    }
  }

  // USB-C glyph on empty seats that reported a port.
  applyUsbcSeats(svg, byHost);

  // Red rings for seats with a reported broken component.
  applyNoComputerCrosses(svg);

  // Warning triangle for non-blocking issues (keyboard, mouse scroll).
  applyWarningSeats(svg);

  // Dashed targets over every seat while report mode is armed.
  applyReportModeTargets(svg);

  attachMapGestures(mapEl, {
    onSeatTap: openSeatReports,
    interceptSeatTap: () => reportMode,
  });
}

/** Live occupancy of a cluster, shared by the tabs and the floor plan. */
function clusterCounts(map: ClusterMapDef): { seated: number; seats: number } {
  const seats = usableSeats(map);
  return { seats, seated: seats > 0 ? seatedEntries(map).length : 0 };
}

/** Paints the occupied/total count under each cluster label on the floor plan. */
function applyPlanCounts(): void {
  const mapEl = document.getElementById("ft-cluster-map");
  const svg = mapEl?.querySelector<SVGSVGElement>("svg");
  if (!svg) return;

  for (const group of svg.querySelectorAll<SVGGElement>("[data-cluster]")) {
    const id = group.getAttribute("data-cluster") ?? "";
    const map = findClusterMap(id);
    if (!map) continue;

    const label = group.querySelector<SVGTextElement>(".plan-label");
    const centerY = Number(
      label?.getAttribute("data-center-y") ?? label?.getAttribute("y") ?? 0,
    );

    let count = group.querySelector<SVGTextElement>(".plan-count");
    if (!count) {
      count = document.createElementNS(SVG_NS, "text");
      count.setAttribute("class", "plan-count");
      count.setAttribute("x", label?.getAttribute("x") ?? "0");
      group.appendChild(count);
    }
    count.setAttribute("y", String(centerY + 13));

    const { seated, seats } = clusterCounts(map);
    const visible = seated > 0 && seats > 0;
    // Keep the label itself centered when there is no count under it.
    label?.setAttribute("y", String(visible ? centerY - 13 : centerY));
    count.textContent = visible ? `${seated}/${seats}` : "";
    count.style.display = visible ? "" : "none";
  }
}

/** Called by the app after it re-renders the tab. */
export function clustersAttachObservers(): void {
  // The plan has no seats or gesture layer; only its per-cluster counts change.
  if (activeTab === "plan") {
    applyPlanCounts();
    return;
  }
  applyMapOccupancy();
  const seat = seatFromHash();
  const mapEl = document.getElementById("ft-cluster-map");
  if (seat) {
    // The map SVG is rebuilt on every render, so draw the ring again and keep
    // it highlighted until the room changes.
    focusSeat = seat;
    if (activeTab !== "active" && mapEl) focusMapSeat(mapEl, seat);
  } else if (focusSeat && activeTab !== "active" && mapEl) {
    highlightMapSeat(mapEl, focusSeat);
  }
  if (!seat) return;
  // Consume the route once handled, so switching tabs afterwards doesn't snap
  // back to the seat's map on every render.
  const clean = location.hash.replace(/\?.*$/, "");
  if (clean !== location.hash) history.replaceState(null, "", clean);
}
