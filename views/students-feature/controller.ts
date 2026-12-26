import type { TemplateResult } from "lit-html";
import { loginUrl } from "../../api.ts";
import { navigateToUser } from "../../shell.ts";
import {
  INITIAL_VISIBLE_COUNT,
  WINDOW_STEP,
  fetchStudentsPage,
  fetchFutureStudents,
  poolIntakes,
  sortEntries,
} from "./data.ts";
import {
  renderStudentsBottomBar,
  renderStudentsDialogTemplate,
  StudentsTemplateHandlers,
  StudentsTemplateState,
} from "./template.ts";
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

let pendingView: TemplateResult | null = null;
let pendingBottomBar: TemplateResult | null = null;
let initialized = false;
let sentinelObserver: IntersectionObserver | null = null;
let syncObserversFn: (() => void) | null = null;

export function getStudentsView(): TemplateResult | null {
  return pendingView;
}

export function getStudentsBottomBar(): TemplateResult | null {
  return pendingBottomBar;
}

/** Re-attach sentinel/tabs observers after the PWA re-renders the tab. */
export function studentsSync(): void {
  const fn = syncObserversFn;
  if (fn) requestAnimationFrame(fn);
}

export function initStudentsFeature(onUpdate: () => void): void {
  if (initialized) return;
  initialized = true;

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentTheme = "";

  let tab: StudentsTab = "students";
  const view: StudentsView = "grid";
  let sortField: SortField = "name";
  let nameDir: SortDir = "asc";
  let dateDir: SortDir = "desc";
  let filter: StudentsFilter = "none";
  let poolIntake: { month: number; year: number } | null = null;
  let poolYear: number | null = null;

  const toggleFilter = (key: FilterKey) => {
    filter = filter === key ? "none" : key;
    visibleCount = INITIAL_VISIBLE_COUNT;
    if (tab === "students") {
      void loadStudentsPage(true);
      return;
    }
    rerender();
  };

  let savedSortData: {
    field?: SortField;
    nameDir?: SortDir;
    dateDir?: SortDir;
  } | null = null;
  try {
    savedSortData = JSON.parse(localStorage.getItem("STUDENTS_SORT") || "null");
  } catch {
    /* ignore */
  }
  if (savedSortData) {
    if (savedSortData.field === "name" || savedSortData.field === "date")
      sortField = savedSortData.field;
    if (savedSortData.nameDir === "asc" || savedSortData.nameDir === "desc")
      nameDir = savedSortData.nameDir;
    if (savedSortData.dateDir === "asc" || savedSortData.dateDir === "desc")
      dateDir = savedSortData.dateDir;
  }

  const persistSort = () => {
    localStorage.setItem(
      "STUDENTS_SORT",
      JSON.stringify({ field: sortField, nameDir, dateDir }),
    );
  };

  const setSort = (field: SortField) => {
    if (sortField === field) {
      if (field === "name") nameDir = nameDir === "asc" ? "desc" : "asc";
      else dateDir = dateDir === "desc" ? "asc" : "desc";
    } else {
      sortField = field;
    }
    persistSort();
    if (tab === "students") {
      void loadStudentsPage(true);
      return;
    }
    entries = sortEntries(entries, tab, sortField, nameDir, dateDir);
    rerender();
  };

  let entries: StudentEntry[] = [];
  let loading = true;
  let loadingMore = false;
  let lastFetched = 0;
  let query = "";
  let authError = false;
  let visibleCount = INITIAL_VISIBLE_COUNT;
  let baseTotal = 0;
  let filteredTotal = 0;
  let activeCount = 0;
  let filterOptions: StudentsFilterOptions | null = null;
  let searchTimeout: number | null = null;
  let isMaximized = false;
  let disposed = false;
  /** Monotonic id so only the latest students request may update state. */
  let requestSeq = 0;
  /** A reset (search/sort/filter/initial) is in flight; block load-more. */
  let resetInFlight = false;

  const loadStudentsPage = async (reset: boolean) => {
    if (!reset) {
      if (loadingMore || resetInFlight || entries.length >= filteredTotal) return;
      loadingMore = true;
      rerender();
    }
    const requestId = ++requestSeq;
    if (reset) {
      resetInFlight = true;
      // Keep the current list while a search/sort/filter request runs: swapping
      // it for the skeleton collapses the scroll area, and on iOS that drops the
      // visual viewport so the focused search input slides behind the keyboard.
      authError = false;
      if (entries.length === 0) {
        loading = true;
        rerender();
      }
    }

    const res = await fetchStudentsPage({
      offset: reset ? 0 : entries.length,
      limit: INITIAL_VISIBLE_COUNT,
      sort: sortField,
      dir: sortField === "name" ? nameDir : dateDir,
      filter,
      poolIntake,
      poolYear,
      query,
    });
    if (disposed || requestId !== requestSeq) return;

    if (res?.unauthorized) {
      entries = [];
      lastFetched = 0;
      authError = true;
      baseTotal = 0;
      filteredTotal = 0;
      activeCount = 0;
    } else if (res?.data) {
      const page = res.data.data || [];
      entries = reset ? page : [...entries, ...page];
      baseTotal = res.data.total ?? entries.length;
      filteredTotal = res.data.filtered ?? entries.length;
      activeCount = res.data.active ?? 0;
      if (res.data.options) filterOptions = res.data.options;
      lastFetched = res.data.cached_at || 0;
      if (reset) visibleCount = INITIAL_VISIBLE_COUNT;
    } else if (reset) {
      // A failed refresh keeps the current results (and list height) instead of
      // blanking the view while the search input is focused.
      if (entries.length === 0) {
        entries = [];
        lastFetched = 0;
        baseTotal = 0;
        filteredTotal = 0;
        activeCount = 0;
        filterOptions = null;
      }
    } else {
      filteredTotal = entries.length;
    }

    loading = false;
    loadingMore = false;
    resetInFlight = false;
    rerender();
  };

  const load = async () => {
    if (tab === "students") {
      await loadStudentsPage(true);
      return;
    }
    const requestId = ++requestSeq;
    resetInFlight = false;
    loading = true;
    authError = false;
    rerender();
    const res = await fetchFutureStudents();
    if (disposed || requestId !== requestSeq) return;
    if (res?.unauthorized) {
      entries = [];
      lastFetched = 0;
      authError = true;
    } else if (res?.data) {
      entries = sortEntries(
        res.data.data || [],
        tab,
        sortField,
        nameDir,
        dateDir,
      );
      lastFetched = res.data.cached_at || 0;
      visibleCount = INITIAL_VISIBLE_COUNT;
    } else {
      entries = [];
      lastFetched = 0;
    }
    loading = false;
    rerender();
  };

  const openRow = (login: string) => {
    navigateToUser(login);
  };

  const handlers: StudentsTemplateHandlers = {
    onSetSort: setSort,
    onToggleFilter: toggleFilter,
    onClose: () => {},
    onToggleMaximize: () => {
      isMaximized = !isMaximized;
      rerender();
    },
    onSearchInput: (value) => {
      query = value;
      visibleCount = INITIAL_VISIBLE_COUNT;
      if (searchTimeout !== null) window.clearTimeout(searchTimeout);
      // Invalidate in-flight responses immediately while the next request is
      // debounced, so a stale search can't flash or append to the new one.
      requestSeq++;
      searchTimeout = window.setTimeout(() => {
        if (tab === "students") {
          void loadStudentsPage(true);
          return;
        }
        rerender();
      }, 150);
    },
    onLoadMore: () => {
      if (tab === "students") void loadStudentsPage(false);
    },
    onPoolIntake: (value) => {
      const intakes =
        tab === "students"
          ? (filterOptions?.intakes ?? [])
          : poolIntakes(entries, currentYear);
      poolIntake = value === 0 ? null : (intakes[value - 1] ?? null);
      poolYear = null;
      visibleCount = INITIAL_VISIBLE_COUNT;
      if (tab === "students") {
        void loadStudentsPage(true);
        return;
      }
      rerender();
    },
    onPoolYear: (value) => {
      poolYear = value === 0 ? null : value;
      poolIntake = null;
      visibleCount = INITIAL_VISIBLE_COUNT;
      if (tab === "students") {
        void loadStudentsPage(true);
        return;
      }
      rerender();
    },
    onClearFilters: () => {
      filter = "none";
      poolIntake = null;
      poolYear = null;
      visibleCount = INITIAL_VISIBLE_COUNT;
      if (tab === "students") {
        void loadStudentsPage(true);
        return;
      }
      rerender();
    },
    onRowClick: openRow,
    onConnect: () => {
      window.location.href = loginUrl();
    },
  };

  const buildState = (): StudentsTemplateState => ({
    currentTheme,
    tab,
    view,
    sortField,
    nameDir,
    dateDir,
    filter,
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
    filterOptions,
    currentYear,
    isMaximized,
  });

  const syncObservers = () => {
    if (disposed) return;
    if (sentinelObserver) {
      sentinelObserver.disconnect();
      sentinelObserver = null;
    }
    const sentinel = document.querySelector<HTMLElement>(
      ".students-feature .sentinel",
    );
    if (sentinel) {
      sentinelObserver = new IntersectionObserver(
        (observerEntries) => {
          if (!observerEntries.some((e) => e.isIntersecting)) return;
          if (tab === "students") {
            void loadStudentsPage(false);
            return;
          }
          visibleCount += WINDOW_STEP;
          rerender();
        },
        { root: null, rootMargin: "400px" },
      );
      sentinelObserver.observe(sentinel);
    }
  };

  const rerender = () => {
    if (disposed) return;
    const state = buildState();
    pendingView = renderStudentsDialogTemplate(state, handlers);
    pendingBottomBar = renderStudentsBottomBar(state, handlers);
    onUpdate();
    requestAnimationFrame(syncObservers);
  };

  syncObserversFn = syncObservers;
  rerender();
  onUpdate();
  void load();
}
