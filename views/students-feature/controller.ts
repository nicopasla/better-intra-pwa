import type { TemplateResult } from "lit-html";
import { loginUrl } from "../../api.ts";
import { currentTab, navigateToUser } from "../../shell.ts";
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
  /** The worker served stale data and is refreshing in the background. */
  let stale = false;
  let refreshing = false;
  /** The local reset failed, or the worker's background refresh failed. */
  let refreshError = false;
  let loadMoreError = false;
  /** The worker is still filling the cache; rows are a partial snapshot. */
  let partial = false;
  /** Keep the list height while a reset skeleton is shown (iOS keyboard). */
  let loadingMinHeight = 0;

  let activeController: AbortController | null = null;
  let pollTimer: number | null = null;
  let pollController: AbortController | null = null;
  let pollGeneration = 0;
  let pollDelay = 2000;
  let pollFailures = 0;

  const stopPollTimer = () => {
    if (pollTimer !== null) {
      window.clearTimeout(pollTimer);
      pollTimer = null;
    }
  };

  const cancelPoll = () => {
    stopPollTimer();
    pollController?.abort();
    pollController = null;
  };

  const bumpPollGeneration = () => {
    pollGeneration++;
    pollDelay = 2000;
    pollFailures = 0;
    cancelPoll();
  };

  const measureListHeight = () => {
    const scroll = document.querySelector<HTMLElement>(
      ".students-feature .scroll-area",
    );
    if (scroll && scroll.clientHeight > 0) {
      loadingMinHeight = scroll.clientHeight;
    }
  };

  const scheduleRefreshPoll = (generation = pollGeneration) => {
    if (disposed || pollTimer !== null) return;
    pollTimer = window.setTimeout(() => {
      pollTimer = null;
      void pollBackgroundRefresh(generation);
    }, pollDelay);
  };

  /** Quietly polls while the worker refreshes a stale cache, without flashing
   *  a skeleton or disturbing the rows already on screen. */
  const pollBackgroundRefresh = async (generation: number): Promise<void> => {
    if (disposed || generation !== pollGeneration) return;
    if (document.hidden || currentTab() !== "students") {
      pollDelay = 5000;
      scheduleRefreshPoll(generation);
      return;
    }
    if (loading || resetInFlight || loadingMore) {
      scheduleRefreshPoll(generation);
      return;
    }

    pollController?.abort();
    const controller = new AbortController();
    pollController = controller;
    const limit = Math.min(
      100,
      Math.max(INITIAL_VISIBLE_COUNT, entries.length || INITIAL_VISIBLE_COUNT),
    );
    const res = await fetchStudentsPage(
      {
        offset: 0,
        limit,
        sort: sortField,
        dir: sortField === "name" ? nameDir : dateDir,
        filter,
        poolIntake,
        poolYear,
        query,
      },
      { signal: controller.signal },
    );
    if (disposed || generation !== pollGeneration || controller.signal.aborted)
      return;
    if (pollController === controller) pollController = null;
    if (loading || resetInFlight || loadingMore || entries.length > limit) {
      scheduleRefreshPoll(generation);
      return;
    }

    if (res?.unauthorized) {
      entries = [];
      lastFetched = 0;
      authError = true;
      baseTotal = 0;
      filteredTotal = 0;
      activeCount = 0;
      stale = false;
      refreshing = false;
      refreshError = false;
      partial = false;
      rerender();
      return;
    }
    if (!res?.data) {
      pollFailures++;
      if (pollFailures >= 3) {
        refreshing = false;
        refreshError = true;
        stale = entries.length > 0;
        rerender();
        return;
      }
      pollDelay = Math.min(5000, pollDelay + 1000);
      scheduleRefreshPoll(generation);
      return;
    }

    const page = res.data;
    entries = page.data ?? [];
    baseTotal = page.total ?? entries.length;
    filteredTotal = page.filtered ?? entries.length;
    activeCount = page.active ?? 0;
    if (page.options) filterOptions = page.options;
    lastFetched = page.cached_at || 0;
    stale = Boolean(page.stale);
    refreshing = Boolean(page.refreshing);
    refreshError = Boolean(page.refresh_failed);
    partial = Boolean(page.partial);
    loadMoreError = false;
    pollFailures = 0;
    if (refreshing) {
      pollDelay = Math.min(5000, pollDelay + 1000);
      scheduleRefreshPoll(generation);
    } else {
      pollDelay = 2000;
    }
    rerender();
  };

  const loadStudentsPage = async (
    reset: boolean,
    forceRefresh = false,
  ): Promise<void> => {
    if (!reset) {
      if (
        loadingMore ||
        resetInFlight ||
        loadMoreError ||
        entries.length >= filteredTotal
      )
        return;
    }
    if (reset && searchTimeout !== null) {
      window.clearTimeout(searchTimeout);
      searchTimeout = null;
    }
    const requestId = ++requestSeq;
    let controller: AbortController;

    if (reset) {
      bumpPollGeneration();
      activeController?.abort();
      controller = new AbortController();
      activeController = controller;
      resetInFlight = true;
      authError = false;
      loadMoreError = false;
      refreshError = false;
      stale = false;
      refreshing = false;
      partial = false;
      if (entries.length > 0) measureListHeight();
      loading = true;
      rerender();
    } else {
      loadingMore = true;
      loadMoreError = false;
      activeController?.abort();
      controller = new AbortController();
      activeController = controller;
      rerender();
    }

    const res = await fetchStudentsPage(
      {
        offset: reset ? 0 : entries.length,
        limit: INITIAL_VISIBLE_COUNT,
        sort: sortField,
        dir: sortField === "name" ? nameDir : dateDir,
        filter,
        poolIntake,
        poolYear,
        query,
      },
      { signal: controller.signal, forceRefresh },
    );
    if (disposed || requestId !== requestSeq) return;
    if (activeController === controller) activeController = null;

    loading = false;
    loadingMore = false;
    resetInFlight = false;
    loadingMinHeight = 0;

    if (res?.unauthorized) {
      entries = [];
      lastFetched = 0;
      authError = true;
      baseTotal = 0;
      filteredTotal = 0;
      activeCount = 0;
      stale = false;
      refreshing = false;
      refreshError = false;
      partial = false;
      loadMoreError = false;
    } else if (res?.data) {
      const page = res.data;
      const rows = page.data || [];
      entries = reset ? rows : [...entries, ...rows];
      baseTotal = page.total ?? entries.length;
      filteredTotal = page.filtered ?? entries.length;
      activeCount = page.active ?? 0;
      if (page.options) filterOptions = page.options;
      lastFetched = page.cached_at || 0;
      stale = Boolean(page.stale);
      refreshing = Boolean(page.refreshing);
      refreshError = Boolean(page.refresh_failed);
      partial = Boolean(page.partial);
      loadMoreError = false;
      if (reset) visibleCount = INITIAL_VISIBLE_COUNT;
      if (refreshing) scheduleRefreshPoll();
    } else if (reset) {
      // A failed reset must not look like an empty roster.
      entries = [];
      lastFetched = 0;
      baseTotal = 0;
      filteredTotal = 0;
      activeCount = 0;
      filterOptions = null;
      stale = false;
      refreshing = false;
      refreshError = true;
      partial = false;
      loadMoreError = false;
    } else {
      // Keep the current rows and the total so the footer can offer Retry.
      loadMoreError = true;
    }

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
      // debounced, and show the loading state right away.
      requestSeq++;
      activeController?.abort();
      activeController = null;
      bumpPollGeneration();
      if (tab === "students") {
        if (entries.length > 0) measureListHeight();
        loading = true;
        resetInFlight = true;
        authError = false;
        loadMoreError = false;
        refreshError = false;
        stale = false;
        refreshing = false;
        partial = false;
        rerender();
      }
      searchTimeout = window.setTimeout(() => {
        searchTimeout = null;
        if (tab === "students") {
          void loadStudentsPage(true);
          return;
        }
        rerender();
      }, 150);
    },
    onLoadMore: () => {
      if (tab === "students" && !loadMoreError) void loadStudentsPage(false);
    },
    onRetryLoadMore: () => {
      loadMoreError = false;
      void loadStudentsPage(false);
    },
    onRetry: () => {
      void loadStudentsPage(true, true);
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
    stale,
    refreshing,
    refreshError,
    loadMoreError,
    partial,
    loadingMinHeight,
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
