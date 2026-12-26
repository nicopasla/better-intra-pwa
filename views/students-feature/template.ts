import { html, TemplateResult } from "lit-html";
import { unsafeHTML } from "lit-html/directives/unsafe-html.js";
import SKULL_SVG from "../../assets/skull.svg?raw";
import GRADUATION_CAP_SVG from "../../assets/graduation-cap.svg?raw";
import POOL_SVG from "../../assets/pool.svg?raw";
import ENTRY_DATE_SVG from "../../assets/entry-date.svg?raw";
import FREEZE_SVG from "../../assets/freeze.svg?raw";
import SORT_AZ_SVG from "../../assets/sort-az.svg?raw";
import SORT_ZA_SVG from "../../assets/sort-za.svg?raw";
import CAL_DOWN_SVG from "../../assets/calendar-arrow-down.svg?raw";
import CAL_UP_SVG from "../../assets/calendar-arrow-up.svg?raw";
import FILTER_SVG from "../../assets/filter.svg?raw";
import USER_SVG from "../../assets/user.svg?raw";
import STAR_SVG from "../../assets/star-lucide.svg?raw";
import CHECK_SVG from "../../assets/check.svg?raw";
import USER_CHECK_FILL_SVG from "../../assets/user-check-fill.svg?raw";
import FORTY_TWO_SVG from "../../assets/42_Logo.svg?raw";
import { nameTip } from "../../lib/names.ts";
import { rowSkeleton } from "../../lib/skeletons.ts";
import {
  avatarErrorFallback,
  avatarLoaded,
  customAvatarUrl,
  initialsAvatar,
} from "../../lib/avatar.ts";
import { mockMode } from "../../mock.ts";
import {
  formatAlumniDate,
  formatBlackholeDate,
  formatMonthYear,
  formatPool,
  formatPoolFull,
  formatShortDate,
  formatTimeAgo,
  isBlackholed,
  isFrozen,
  formatLevel,
  groupFutureIntakes,
  isFutureStudent,
  piscineMonthName,
  poolIntakes,
  poolMonthName,
  poolYearOptions,
} from "./data.ts";
import type {
  FilterKey,
  SortField,
  SortDir,
  StudentEntry,
  StudentsFilter,
  StudentsFilterOptions,
  StudentsTab,
  StudentsView,
} from "./data.ts";

export interface StudentsTemplateState {
  currentTheme: string;
  tab: StudentsTab;
  view: StudentsView;
  sortField: SortField;
  nameDir: SortDir;
  dateDir: SortDir;
  filter: StudentsFilter;
  poolIntake: { month: number; year: number } | null;
  poolYear: number | null;
  entries: StudentEntry[];
  loading: boolean;
  loadingMore: boolean;
  lastFetched: number;
  query: string;
  authError: boolean;
  visibleCount: number;
  baseTotal: number;
  filteredTotal: number;
  activeCount: number;
  filterOptions: StudentsFilterOptions | null;
  currentYear: number;
  isMaximized: boolean;
  stale: boolean;
  refreshing: boolean;
  refreshError: boolean;
  loadMoreError: boolean;
  partial: boolean;
  loadingMinHeight: number;
}

export interface StudentsTemplateHandlers {
  onSetSort: (field: SortField) => void;
  onToggleFilter: (key: FilterKey) => void;
  onClose: () => void;
  onSearchInput: (value: string) => void;
  onPoolIntake: (value: number) => void;
  onPoolYear: (value: number) => void;
  onClearFilters: () => void;
  onLoadMore: () => void;
  onRetryLoadMore: () => void;
  onRetry: () => void;
  onRowClick: (login: string) => void;
  onConnect: () => void;
  onToggleMaximize: () => void;
}

const STATUS_FILTERS: Array<{
  key: FilterKey;
  label: string;
  icon: string;
  color: string;
}> = [
  {
    key: "blackhole",
    label: "Blackholed",
    icon: SKULL_SVG,
    color: "btn-error",
  },
  {
    key: "alumni",
    label: "Alumni",
    icon: GRADUATION_CAP_SVG,
    color: "btn-secondary",
  },
  {
    key: "freeze",
    label: "Frozen",
    icon: FREEZE_SVG,
    color: "btn-info",
  },
];

const STATUS_BADGE: Record<
  FilterKey,
  { label: string; badgeClass: string; tip: string }
> = {
  blackhole: {
    label: "blackholed",
    badgeClass: "badge-error",
    tip: "Blackholed students",
  },
  alumni: {
    label: "alumni",
    badgeClass: "badge-secondary",
    tip: "Alumni students",
  },
  freeze: {
    label: "frozen",
    badgeClass: "badge-info",
    tip: "Frozen students",
  },
};

function renderFilterMenu(
  state: StudentsTemplateState,
  handlers: StudentsTemplateHandlers,
  poolEntries: StudentEntry[],
): TemplateResult {
  const { filter, poolIntake, poolYear, tab } = state;
  const useServerOptions = tab === "students" && state.filterOptions != null;
  const poolYears = useServerOptions
    ? state.filterOptions!.poolYears
    : poolYearOptions(poolEntries, state.currentYear);
  const intakes = useServerOptions
    ? state.filterOptions!.intakes
    : poolIntakes(poolEntries, state.currentYear);

  return html`
    <div
      class="dropdown-content students-filter-menu z-40 flex w-64 max-w-[calc(100vw-2rem)] flex-col gap-1 rounded-box bg-base-100 p-2 shadow-2xl"
    >
      <span class="students-filter-menu__label">Piscine</span>
      <select
        class="select select-sm w-full"
        @change="${(e: Event) =>
          handlers.onPoolIntake(Number((e.target as HTMLSelectElement).value))}"
      >
        <option value="0" ?selected="${poolIntake === null}">
          All piscines
        </option>
        ${intakes.map(
          (i, idx) =>
            html`<option
              value="${idx + 1}"
              ?selected="${poolIntake?.month === i.month &&
              poolIntake?.year === i.year}"
            >
              ${i.label}
            </option>`,
        )}
      </select>
      <span class="students-filter-menu__label">Year</span>
      <select
        class="select select-sm w-full"
        @change="${(e: Event) =>
          handlers.onPoolYear(Number((e.target as HTMLSelectElement).value))}"
      >
        <option value="0" ?selected="${poolYear === null}">All years</option>
        ${poolYears.map(
          (y) =>
            html`<option value="${y}" ?selected="${poolYear === y}">
              ${y}
            </option>`,
        )}
      </select>
      <div class="divider my-1"></div>
      ${tab === "students"
        ? html`<span class="students-filter-menu__label">Status</span>
            ${STATUS_FILTERS.map(
              (f) => html`
                <button
                  class="btn btn-md justify-start ${f.color} ${filter !==
                    "none" && filter !== f.key
                    ? "opacity-40"
                    : ""}"
                  @click="${() => handlers.onToggleFilter(f.key)}"
                >
                  ${unsafeHTML(
                    f.icon.replace("<svg", '<svg width="16" height="16"'),
                  )}
                  ${f.label}
                  ${filter === f.key
                    ? html`<span class="ml-auto"
                        >${unsafeHTML(
                          CHECK_SVG.replace(
                            "<svg",
                            '<svg width="14" height="14"',
                          ),
                        )}</span
                      >`
                    : ""}
                </button>
              `,
            )}`
        : ""}
    </div>
  `;
}

function renderConnectBanner(onConnect: () => void): TemplateResult {
  return html`
    <div class="flex flex-col items-center gap-4 py-12 px-6 text-center">
      <p class="text-base-content/60">
        Students data requires a connected 42 account
      </p>
      <button
        type="button"
        class="btn bg-[#00babc] text-white border-none hover:bg-[#1fd2d4] flex items-center justify-center gap-3"
        style="height:3rem; min-width:15rem; font-size:1rem;"
        @click="${onConnect}"
      >
        <span class="font-bold tracking-wide">Connect with</span>
        <span
          class="size-8 flex items-center justify-center [&_polygon]:fill-current"
        >
          ${unsafeHTML(FORTY_TWO_SVG)}
        </span>
      </button>
    </div>
  `;
}

export function renderStudentsDialogTemplate(
  state: StudentsTemplateState,
  handlers: StudentsTemplateHandlers,
): TemplateResult {
  const { currentTheme, tab, view, sortField, nameDir, dateDir, filter } =
    state;
  const {
    poolIntake,
    poolYear,
    entries,
    loading,
    loadingMore,
    lastFetched,
    query,
    authError,
    visibleCount,
    baseTotal,
    filteredTotal,
    activeCount,
    currentYear,
    isMaximized,
    stale,
    refreshing,
    refreshError,
    loadMoreError,
    partial,
    loadingMinHeight,
  } = state;
  const isPaged = tab === "students";

  const hasActiveFilters =
    filter !== "none" || poolIntake != null || poolYear != null;
  const showPoolFilter = tab === "students" || tab === "new";
  const showRosterControls = true;
  const ago = lastFetched ? formatTimeAgo(lastFetched) : "";
  const normalize = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  const q = normalize(query.trim());
  const futureGroups = tab === "new" ? groupFutureIntakes(entries) : [];
  const intakeFiltered =
    tab === "new"
      ? entries.filter(isFutureStudent)
      : tab === "students"
        ? entries.filter((e) => !isFutureStudent(e))
        : entries;
  const localActiveCount = intakeFiltered.filter(
    (e) => e.active !== false,
  ).length;
  const filtered = isPaged
    ? entries
    : intakeFiltered.filter((e) => {
        if (filter === "blackhole" && !isBlackholed(e)) return false;
        if (filter === "alumni" && !e.alumni) return false;
        if (filter === "freeze" && !isFrozen(e)) return false;
        if (poolIntake != null) {
          if (
            e.pool_year !== String(poolIntake.year) ||
            e.pool_month?.toLowerCase() !== poolMonthName(poolIntake.month)
          )
            return false;
        } else if (poolYear != null && e.pool_year !== String(poolYear)) {
          return false;
        }
        return !q || normalize(`${e.login} ${e.displayname}`).includes(q);
      });
  const display = isPaged
    ? entries
    : filter === "blackhole"
      ? [...filtered].sort(
          (a, b) =>
            new Date(b.blackholed_at!).getTime() -
            new Date(a.blackholed_at!).getTime(),
        )
      : filter === "alumni"
        ? [...filtered].sort((a, b) => {
            const ta = a.alumnized_at ? new Date(a.alumnized_at).getTime() : 0;
            const tb = b.alumnized_at ? new Date(b.alumnized_at).getTime() : 0;
            return tb - ta;
          })
        : filtered;
  const windowed = isPaged ? entries : display.slice(0, visibleCount);
  const hasMore = isPaged
    ? entries.length < filteredTotal
    : display.length > windowed.length;
  const activeBadge = isPaged ? activeCount : localActiveCount;
  const statusBadge = filter !== "none" ? STATUS_BADGE[filter] : null;
  const activeBadgeValue = statusBadge ? filteredTotal : activeBadge;
  const activeBadgeLabel = statusBadge ? statusBadge.label : "actives";
  const activeBadgeClass = statusBadge
    ? statusBadge.badgeClass
    : "badge-success";
  const activeBadgeTip = statusBadge ? statusBadge.tip : "Active students";
  const cursusLabel = tab === "new" ? "Future students" : "42 Cursus";
  const countValue = isPaged
    ? `${baseTotal} ${baseTotal === 1 ? "student" : "students"}`
    : `${intakeFiltered.length} ${
        intakeFiltered.length === 1 ? "student" : "students"
      }`;
  const emptyBase = isPaged ? baseTotal === 0 : entries.length === 0;
  const dateLabel =
    tab === "new"
      ? futureGroups.length > 0
        ? futureGroups.map((i) => i.label).join(", ")
        : "future students"
      : "all students";
  const renderAvatar = (r: StudentEntry) => {
    const src =
      customAvatarUrl(r.custom_avatar) ?? (mockMode ? r.image_url : null);
    return src
      ? html`<img
          class="avatar skeleton"
          src="${src}"
          alt="${r.login}"
          loading="lazy"
          referrerpolicy="no-referrer"
          @load=${avatarLoaded}
          @error=${avatarErrorFallback}
        />`
      : initialsAvatar(r.login, "avatar");
  };

  const renderStatusBadges = (r: StudentEntry) =>
    html`${isBlackholed(r)
      ? html`<span
          class="blackhole-badge${view === "list" ? " with-text" : ""}"
          data-tip="${formatBlackholeDate(r.blackholed_at)}"
        >
          ${unsafeHTML(
            SKULL_SVG.replace("<svg", '<svg width="16" height="16"'),
          )}
          ${view === "list" ? formatShortDate(r.blackholed_at) : ""}
        </span>`
      : ""}${isFrozen(r) && tab !== "new"
      ? html`<span
          class="freeze-badge${view === "list" ? " with-text" : ""}"
          data-tip="Frozen"
        >
          ${unsafeHTML(
            FREEZE_SVG.replace("<svg", '<svg width="16" height="16"'),
          )}
          ${view === "list" ? "Frozen" : ""}
        </span>`
      : ""}${r.alumni
      ? html`<span
          class="alumni-badge${view === "list" ? " with-text" : ""}"
          data-tip="${formatAlumniDate(r.alumnized_at)}"
        >
          ${unsafeHTML(
            GRADUATION_CAP_SVG.replace("<svg", '<svg width="16" height="16"'),
          )}
          ${view === "list" ? formatShortDate(r.alumnized_at) : ""}
        </span>`
      : ""}`;

  const renderLogin = (r: StudentEntry) => html`
    <span class="login">${r.login}</span>
  `;

  const renderInfo = (r: StudentEntry) => html`
    <div class="info">
      <div class="displayname">
        <span
          class="displayname-name"
          data-tip=${nameTip(r.displayname || r.login)}
          >${r.displayname || r.login}</span
        >
        ${renderStatusBadges(r)}
      </div>
      ${renderLogin(r)}
    </div>
  `;

  const renderLevelBadge = (r: StudentEntry) =>
    tab !== "new" && typeof r.level === "number"
      ? html`<span class="level-badge" data-tip="Level in 42 cursus">
          ${unsafeHTML(STAR_SVG.replace("<svg", '<svg width="12" height="12"'))}
          ${r.level.toFixed(2)}
        </span>`
      : "";

  const renderPoolBadge = (r: StudentEntry) =>
    formatPool(r)
      ? html`<span class="pool-badge" data-tip="Pool in ${formatPoolFull(r)}">
          ${unsafeHTML(POOL_SVG.replace("<svg", '<svg width="14" height="14"'))}
          ${view === "list" ? formatPoolFull(r) : formatPool(r)}
        </span>`
      : "";

  const renderDateBadge = (r: StudentEntry) =>
    formatMonthYear(r.begin_at)
      ? html`<span
          class="date-badge"
          data-tip="Entry on ${formatShortDate(r.begin_at)}"
        >
          ${unsafeHTML(
            ENTRY_DATE_SVG.replace("<svg", '<svg width="14" height="14"'),
          )}
          ${view === "list"
            ? formatShortDate(r.begin_at)
            : formatMonthYear(r.begin_at)}
        </span>`
      : "";

  const renderStackedRow = (r: StudentEntry) => {
    const pool = renderPoolBadge(r);
    const date = renderDateBadge(r);
    const level = renderLevelBadge(r);
    return html`
      <div
        class="row ${isPaged && r.active === false ? "inactive" : ""}"
        @click="${() => handlers.onRowClick(r.login)}"
      >
        <div class="row-head">${renderAvatar(r)} ${renderLogin(r)}</div>
        <div class="fullname">
          <span
            class="fullname-text"
            data-tip=${nameTip(r.displayname || r.login)}
            >${r.displayname || r.login}</span
          >
          ${renderStatusBadges(r)}
        </div>
        ${pool || date ? html`<div class="row-line">${pool}${date}</div>` : ""}
        ${level ? html`<div class="row-line">${level}</div>` : ""}
      </div>
    `;
  };

  const renderDefaultRow = (r: StudentEntry) => html`
    <div
      class="row ${tab === "students" && r.active === false ? "inactive" : ""}"
      @click="${() => handlers.onRowClick(r.login)}"
    >
      ${renderAvatar(r)} ${renderInfo(r)}
      <div class="row-meta">
        ${renderPoolBadge(r)}${renderDateBadge(r)}${renderLevelBadge(r)}
      </div>
    </div>
  `;

  const renderRows = (rows: StudentEntry[]) => html`
    <div class="grid roster-students">
      ${rows.map((r) => renderStackedRow(r))}
    </div>
  `;
  return html`
    <style>
      .students-feature {
        display: block;
      }
      .row {
        border-radius: 0.5rem;
        cursor: pointer;
        min-width: 0;
      }
      .row:hover {
        background: var(--color-base-200);
      }
      .grid .row {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 0.25rem;
        padding: 0.6rem;
        border: 1px solid var(--color-base-300);
        border-radius: 0.75rem;
      }
      .grid .row:hover {
        border-color: var(--color-primary);
      }
      .list .row {
        display: flex;
        align-items: center;
        gap: 0.75rem;
        padding: 0.5rem 1rem;
      }
      .avatar {
        width: 2.75rem;
        height: 2.75rem;
        border-radius: 50%;
        object-fit: cover;
        flex-shrink: 0;
      }
      .info {
        min-width: 0;
      }
      .grid .info {
        width: 100%;
        text-align: center;
      }
      .list .info {
        flex: 1;
        text-align: left;
      }
      .displayname {
        display: flex;
        align-items: center;
        gap: 0.45rem;
        font-weight: 600;
        font-size: 0.9rem;
        color: var(--color-base-content);
      }
      .displayname-name {
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
        overflow-wrap: anywhere;
        min-width: 0;
      }
      .grid .displayname {
        justify-content: center;
      }
      .row.inactive {
        opacity: 0.45;
      }
      .login {
        font-size: 0.8rem;
        opacity: 0.5;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        border-radius: 0.25rem;
        display: inline-block;
        max-width: 100%;
        vertical-align: bottom;
      }
      .row-meta {
        display: flex;
        align-items: center;
        gap: 0.4rem;
        flex-shrink: 0;
      }
      .grid .row-meta {
        flex-direction: row;
        flex-wrap: wrap;
        justify-content: center;
        text-align: center;
        width: 100%;
      }
      .grid .row-meta .pool-badge,
      .grid .row-meta .date-badge,
      .grid .row-meta .level-badge {
        font-size: 0.7rem;
        height: 1.5rem;
        padding: 0 0.4rem;
      }
      .list .row-meta {
        margin-left: auto;
      }
      .grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
        gap: 0.5rem;
      }
      .grid.roster-students {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        align-items: start;
      }
      @media (min-width: 30rem) {
        .grid.roster-students {
          grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
        }
      }
      .grid.roster-students .row {
        align-items: stretch;
        gap: 0.2rem;
        text-align: center;
        padding: 0.35rem 0.2rem;
      }
      .grid.roster-students .avatar {
        width: 2.25rem;
        height: 2.25rem;
      }
      .grid.roster-students .row-head {
        gap: 0.35rem;
      }
      .grid.roster-students .login {
        font-size: 1.05rem;
        font-weight: 600;
        opacity: 1;
      }
      .grid.roster-students .fullname {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 0.35rem;
        width: 100%;
        min-width: 0;
        font-size: 0.95rem;
        font-weight: 500;
        opacity: 0.6;
      }
      .grid.roster-students .fullname-text {
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
        overflow-wrap: anywhere;
        min-width: 0;
      }
      .row-head {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 0.5rem;
        width: 100%;
      }
      .row-line {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 0.3rem;
        flex-wrap: wrap;
        width: 100%;
      }

      .grid .piscine-card {
        padding: 0.9rem 0.5rem;
        gap: 0.15rem;
      }
      .piscine-cal-head .badge {
        border-radius: var(--badge-radius);
      }
      .piscine-card__month {
        font-size: 0.9rem;
        font-weight: 700;
      }
      .piscine-card__year {
        font-size: 0.8rem;
        font-family: var(--font-sans);
      }
      .list {
        display: flex;
        flex-direction: column;
        gap: 1px;
      }
      .updated-badge {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-size: 0.85rem;
        font-weight: 700;
        font-family: var(--font-sans);
        padding: 0.4rem 0.75rem;
        border-radius: var(--badge-radius);
        background: var(--color-accent);
        color: var(--color-accent-content);
        white-space: nowrap;
        flex-shrink: 0;
        cursor: default;
      }
      .students-filter-menu {
        border: 1px solid
          color-mix(in oklch, var(--color-base-content) 30%, transparent);
      }
      .students-filter-menu__label {
        padding: 0.25rem 0.5rem 0;
        font-size: 0.7rem;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        opacity: 0.6;
      }
    </style>
    <div
      class="students-feature flex flex-col bg-base-100 rounded-2xl overflow-hidden mb-4"
    >
      <div
        class="scroll-area flex-1 min-h-0 overflow-y-auto p-3"
        style="${loadingMinHeight
          ? `min-height:${loadingMinHeight}px`
          : ""}"
        aria-busy="${loading || refreshing ? "true" : "false"}"
      >
        ${loading
          ? html`<div
                class="flex items-center justify-center gap-2 py-2 text-sm opacity-70"
                role="status"
                aria-live="polite"
              >
                <span class="loading loading-spinner loading-sm"></span>
                <span>Loading students…</span>
              </div>
              ${rowSkeleton(8)}`
          : authError
            ? renderConnectBanner(handlers.onConnect)
            : entries.length === 0 && refreshing
              ? html`<div
                  class="flex flex-col items-center justify-center gap-3 py-12 text-center"
                  role="status"
                  aria-live="polite"
                >
                  <span class="loading loading-spinner loading-lg"></span>
                  <p class="text-sm font-semibold">
                    Downloading student directory…
                  </p>
                  <p class="text-xs opacity-60">
                    This can take a moment the first time.
                  </p>
                </div>`
              : entries.length === 0 && refreshError
                ? html`<div
                    class="flex flex-col items-center justify-center gap-3 py-12 text-center"
                    role="status"
                    aria-live="polite"
                  >
                    <p class="text-sm opacity-70">
                      Couldn't load the students directory.
                    </p>
                    <button
                      class="btn btn-sm btn-outline"
                      @click=${handlers.onRetry}
                    >
                      Retry
                    </button>
                  </div>`
                : filtered.length === 0
                  ? html`<div
                      class="flex flex-col items-center justify-center gap-2 p-8 text-center opacity-60"
                    >
                      <span class="w-12 h-12"
                        >${unsafeHTML(
                          USER_SVG.replace(
                            "<svg",
                            '<svg width="48" height="48"',
                          ),
                        )}</span
                      >
                      <p class="text-sm font-semibold">
                        ${emptyBase ? "No data" : "No results"}
                      </p>
                      ${!emptyBase && (hasActiveFilters || query.trim())
                        ? html`<button
                            class="btn btn-sm btn-outline mt-1"
                            @click="${handlers.onClearFilters}"
                          >
                            Clear filters
                          </button>`
                        : ""}
                    </div>`
                  : html`${stale
                      ? html`<div
                          class="alert ${refreshError
                            ? "alert-warning"
                            : "alert-info"} alert-soft mb-3 py-2 text-sm"
                          role="status"
                          aria-live="polite"
                        >
                          <span class="flex-1"
                            >${refreshError
                              ? "Showing saved data. Couldn't refresh."
                              : "Showing saved data. Updating…"}</span
                          >
                          ${refreshError
                            ? html`<button
                                class="btn btn-xs btn-outline"
                                @click=${handlers.onRetry}
                              >
                                Retry
                              </button>`
                            : html`<span
                                class="loading loading-spinner loading-xs"
                              ></span>`}
                        </div>`
                      : ""}
                    ${partial && !stale
                      ? html`<div
                          class="alert ${refreshError
                            ? "alert-warning"
                            : "alert-info"} alert-soft mb-3 py-2 text-sm"
                          role="status"
                          aria-live="polite"
                        >
                          <span class="flex-1"
                            >${refreshError
                              ? "Couldn't load the full directory. Showing the students loaded so far."
                              : "Loading the rest of the directory…"}</span
                          >
                          ${refreshError
                            ? html`<button
                                class="btn btn-xs btn-outline"
                                @click=${handlers.onRetry}
                              >
                                Retry
                              </button>`
                            : html`<span
                                class="loading loading-spinner loading-xs"
                              ></span>`}
                        </div>`
                      : ""}
                    ${tab === "new"
                      ? html`<div class="flex flex-col gap-5">
                          ${futureGroups.map((i) => {
                            const inGroup = (e: StudentEntry) => {
                              if (!isFutureStudent(e) || !e.begin_at)
                                return false;
                              const d = new Date(e.begin_at);
                              return (
                                d.getMonth() + 1 === i.month &&
                                d.getFullYear() === i.year
                              );
                            };
                            const groupCount = display.filter(inGroup).length;
                            const rows = windowed.filter(inGroup);
                            if (rows.length === 0) return html``;
                            return html`<div>
                              <div class="flex items-center gap-2 mb-2 px-1">
                                <span
                                  class="badge badge-lg badge-primary tabular-nums font-bold"
                                >
                                  ${piscineMonthName(i.month)} ${i.year}
                                </span>
                                <span
                                  class="badge badge-lg badge-accent tabular-nums"
                                  >${groupCount}
                                  ${groupCount === 1 ? "student" : "students"}
                                </span>
                              </div>
                              ${renderRows(rows)}
                            </div>`;
                          })}
                        </div>`
                      : renderRows(windowed)}
                    ${hasMore && !loadMoreError
                      ? html`<div class="sentinel" aria-hidden="true"></div>`
                      : ""}
                    ${loadingMore
                      ? html`<div
                          class="flex items-center justify-center gap-2 p-4 text-xs opacity-60"
                          role="status"
                          aria-live="polite"
                        >
                          <span
                            class="loading loading-spinner loading-sm"
                          ></span>
                          <span>Loading more students…</span>
                        </div>`
                      : ""}
                    ${loadMoreError
                      ? html`<div
                          class="flex flex-col items-center gap-2 p-4 text-center text-sm"
                          role="status"
                          aria-live="polite"
                        >
                          <p class="opacity-70">
                            Couldn't load more students.
                          </p>
                          <button
                            class="btn btn-sm btn-outline"
                            @click=${handlers.onRetryLoadMore}
                          >
                            Retry
                          </button>
                        </div>`
                      : ""}`}
      </div>
    </div>
  `;
}

/** The students bottom bar: search + filters, then tabs + sort. */
export function renderStudentsBottomBar(
  state: StudentsTemplateState,
  handlers: StudentsTemplateHandlers,
): TemplateResult {
  const { tab, entries, query, filter, poolIntake, poolYear } = state;
  const showPoolFilter = tab === "students" || tab === "new";
  const hasActiveFilters =
    filter !== "none" || poolIntake != null || poolYear != null;
  const { sortField, nameDir, dateDir } = state;
  const isPaged = tab === "students";
  const intakeFiltered =
    tab === "new"
      ? entries.filter(isFutureStudent)
      : tab === "students"
        ? entries.filter((e) => !isFutureStudent(e))
        : entries;
  const localActiveCount = intakeFiltered.filter(
    (e) => e.active !== false,
  ).length;
  const statusBadge = filter !== "none" ? STATUS_BADGE[filter] : null;
  const activeBadgeValue = statusBadge
    ? state.filteredTotal
    : isPaged
      ? state.activeCount
      : localActiveCount;
  const activeBadgeLabel = statusBadge ? statusBadge.label : "";
  const activeBadgeClass = statusBadge
    ? statusBadge.badgeClass
    : "badge-success";
  const activeBadgeTip = statusBadge ? statusBadge.tip : "Active students";
  const countValue = isPaged ? state.baseTotal : intakeFiltered.length;
  const cursusLabel = tab === "new" ? "Future students" : "42 Cursus";
  const dateLabel = tab === "new" ? "future students" : "all students";
  return html`
    <div class="ft-subtabs px-4 pb-2">
      <div class="rounded-2xl bg-base-100 p-2.5 shadow-lg ft-card-frame">
        <div
          class="mb-1.5 flex items-center justify-between gap-2 border-b border-base-300 pb-1.5"
        >
          <div class="flex min-w-0 flex-wrap items-center justify-start gap-2">
            <span
              class="badge badge-info shrink-0 gap-1 font-bold tabular-nums"
              style="white-space:nowrap;border-radius:var(--radius-field);height:2rem;font-size:0.8rem"
              data-tip="${cursusLabel} — ${dateLabel}"
            >
              <span
                class="size-4 flex items-center justify-center [&>svg]:w-full [&>svg]:h-full"
                >${unsafeHTML(USER_SVG)}</span
              >${countValue}</span
            >
            ${tab === "students"
              ? html`<span
                  class="badge ${activeBadgeClass} shrink-0 gap-1 font-bold tabular-nums"
                  style="white-space:nowrap;border-radius:var(--radius-field);height:2rem;font-size:0.8rem"
                  data-tip="${activeBadgeTip}"
                  >${statusBadge
                    ? ""
                    : html`<span
                        class="size-4 flex items-center justify-center [&>svg]:w-full [&>svg]:h-full"
                        >${unsafeHTML(
                          USER_CHECK_FILL_SVG.replace(
                            "<svg",
                            '<svg width="16" height="16"',
                          ),
                        )}</span
                      >`}${activeBadgeValue}${statusBadge
                    ? ` ${activeBadgeLabel}`
                    : ""}</span
                >`
              : ""}
            ${state.loading || state.refreshing || state.stale || state.partial
              ? html`<button
                  type="button"
                  class="badge ${state.loading || state.refreshing
                    ? "badge-info"
                    : "badge-warning"} badge-sm shrink-0 gap-1"
                  aria-live="polite"
                  title="${state.loading || state.refreshing
                    ? "Updating students in the background"
                    : "Refresh students"}"
                  ?disabled=${state.loading}
                  @click=${handlers.onRetry}
                >
                  ${state.loading || state.refreshing
                    ? html`<span
                        class="loading loading-spinner loading-xs"
                      ></span>`
                    : ""}${state.loading || state.refreshing
                    ? "Updating"
                    : state.partial
                      ? state.refreshError
                        ? "Partial data, retry"
                        : "Partial data"
                      : state.refreshError
                        ? "Saved data, retry"
                        : "Saved data"}
                </button>`
              : ""}
          </div>
          ${showPoolFilter
            ? html`<div class="shrink-0">
                <details class="dropdown dropdown-top dropdown-end">
                  <summary
                    class="btn btn-sm list-none gap-1.5 px-2.5 ${hasActiveFilters
                      ? "btn-primary"
                      : "btn-outline border-base-content/20"}"
                    style="height:2rem"
                    data-tip="Filters"
                  >
                    <span class="text-xs font-semibold uppercase tracking-wide"
                      >Filters</span
                    >
                    ${unsafeHTML(
                      FILTER_SVG.replace("<svg", '<svg width="14" height="14"'),
                    )}
                  </summary>
                  ${renderFilterMenu(state, handlers, intakeFiltered)}
                </details>
              </div>`
            : ""}
        </div>
        <div class="flex items-center gap-1">
          <input
            class="input input-sm min-w-0 flex-1"
            style="height:2rem"
            type="search"
            placeholder="Search..."
            .value="${query}"
            @input="${(e: Event) =>
              handlers.onSearchInput((e.target as HTMLInputElement).value)}"
          />
          <div class="flex shrink-0 items-center gap-1">
            <button
              class="btn btn-sm px-0 w-9 ${sortField === "name"
                ? "btn-primary"
                : "btn-outline border-base-content/20"}"
              style="height:2rem"
              data-tip="${nameDir === "asc"
                ? "Name A → Z (click to invert)"
                : "Name Z → A (click to invert)"}"
              aria-pressed="${sortField === "name"}"
              @click="${() => handlers.onSetSort("name")}"
            >
              ${unsafeHTML(
                (nameDir === "asc" ? SORT_AZ_SVG : SORT_ZA_SVG).replace(
                  "<svg",
                  '<svg width="16" height="16"',
                ),
              )}
            </button>
            <button
              class="btn btn-sm px-0 w-9 ${sortField === "date"
                ? "btn-primary"
                : "btn-outline border-base-content/20"}"
              style="height:2rem"
              data-tip="${dateDir === "desc"
                ? "Date (newest first)"
                : "Date (oldest first)"}"
              aria-pressed="${sortField === "date"}"
              @click="${() => handlers.onSetSort("date")}"
            >
              ${unsafeHTML(
                (dateDir === "desc" ? CAL_DOWN_SVG : CAL_UP_SVG).replace(
                  "<svg",
                  '<svg width="16" height="16"',
                ),
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  `;
}
