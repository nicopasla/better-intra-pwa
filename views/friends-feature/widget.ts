import { html, render } from "lit-html";
import type { TemplateResult } from "lit-html";
import { unsafeHTML } from "lit-html/directives/unsafe-html.js";
import {
  AUTO_REFRESH_MS,
  STALE_ONLINE_MS,
  FriendData,
  fetchFriendsData,
  getFriendsList,
  readFriendsCache,
  removeFriend,
} from "./friends.ts";
import { loginUrl, getSession } from "../../api.ts";
import { saveData } from "../../lib/network.ts";
import { relativeTimeCompact } from "../../lib/format.ts";
import { nameTip } from "../../lib/names.ts";
import {
  clearLongPress,
  consumeLongPressClick,
  moveLongPress,
  startLongPress,
} from "../../lib/long-press.ts";
import { refresh } from "../../refresh.ts";
import { navigateToSeat } from "../../shell.ts";
import {
  AVATARS_ENABLED,
  avatarImageStyle,
  avatarLoaded,
  customAvatarUrl,
} from "../../lib/avatar.ts";
import { rowSkeleton } from "../../lib/skeletons.ts";
import FRIENDS_SVG from "../../assets/friends.svg?raw";
import GHOST_SVG from "../../assets/ghost.svg?raw";
import WARNING_SVG from "../../assets/triangle-exclamation.svg?raw";
import FORTY_TWO_SVG from "../../assets/42_Logo.svg?raw";
import GLOBE_SVG from "../../assets/globe-lucide.svg?raw";
import SORT_AZ_SVG from "../../assets/sort-az.svg?raw";
import SORT_ZA_SVG from "../../assets/sort-za.svg?raw";
import CLOCK_ARROW_UP_SVG from "../../assets/clock-arrow-up.svg?raw";
import CLOCK_ARROW_DOWN_SVG from "../../assets/clock-arrow-down.svg?raw";
import RANKING_SVG from "../../assets/ranking.svg?raw";
import WALLET_SVG from "../../assets/wallet.svg?raw";
import EVAL_SVG from "../../assets/eval.svg?raw";
import ARROW_SHARE_SVG from "../../assets/arrow_share.svg?raw";
import PLUS_SVG from "../../assets/plus.svg?raw";
import HISTORY_SVG from "../../assets/rotate-ccw-clock.svg?raw";
import { openAddFriendDialog } from "./add-friend-dialog.ts";

const MEDALS = ["medal-glow-gold", "medal-glow-silver", "medal-glow-bronze"];

const showingOriginalAvatars = new Map<string, boolean>();

const TAP_MOVE_TOLERANCE = 12;
const TAP_SCROLL_TOLERANCE = 6;
let tapStart: { x: number; y: number; scrollY: number } | null = null;
let tapMoved = false;

function startFriendTap(ev: PointerEvent): void {
  tapStart = { x: ev.clientX, y: ev.clientY, scrollY: window.scrollY };
  tapMoved = false;
}

function moveFriendTap(ev: PointerEvent): void {
  if (!tapStart) return;
  if (
    Math.hypot(ev.clientX - tapStart.x, ev.clientY - tapStart.y) >
    TAP_MOVE_TOLERANCE
  ) {
    tapMoved = true;
  }
}

function endFriendTap(): void {
  if (
    tapStart &&
    Math.abs(window.scrollY - tapStart.scrollY) > TAP_SCROLL_TOLERANCE
  ) {
    tapMoved = true;
  }
  tapStart = null;
}

function cancelFriendTap(): void {
  if (tapStart) tapMoved = true;
  tapStart = null;
}

function shouldBlockFriendClick(): boolean {
  const moved = tapMoved;
  tapMoved = false;
  return moved;
}

function renderFriendRow(
  friend: FriendData,
  rank = -1,
  showCustomAvatars = true,
  deleteMode = false,
  selected = false,
  onToggleSelect?: (login: string) => void,
  staleOnline = false,
) {
  const medalClass = rank >= 0 && rank < MEDALS.length ? MEDALS[rank] : "";
  const customSrc = saveData ? null : customAvatarUrl(friend.customAvatar);
  const hasCustom = !!(
    showCustomAvatars &&
    customSrc &&
    customSrc !== friend.avatar
  );
  const showingOriginal = showingOriginalAvatars.get(friend.login) ?? false;
  const showCustom = hasCustom && !showingOriginal;
  const currentSrc = saveData
    ? null
    : showCustom
      ? customSrc
      : (friend.avatarUrl ?? (AVATARS_ENABLED ? friend.avatar : null));
  const toggleTitle = hasCustom
    ? showingOriginal
      ? "Click to view custom avatar"
      : "Click to view original avatar"
    : "";

  const toggleCustom = hasCustom
    ? (e: Event) => {
        e.stopPropagation();
        e.preventDefault();
        const isOrig = showingOriginalAvatars.get(friend.login) ?? false;
        showingOriginalAvatars.set(friend.login, !isOrig);
        renderWidgetUI();
        refresh();
      }
    : undefined;

  return html`
    <!-- Avatar -->
    <div class="shrink-0 flex items-center" data-ft-avatar-col>
      <div class="flex">
        ${currentSrc
          ? html`<div class="avatar ${friend.isOnline ? "avatar-online" : ""}">
              ${showCustom
                ? html`<div
                    class="w-16 h-16 rounded-full cursor-pointer ${medalClass}"
                    style="${avatarImageStyle(currentSrc, friend)}"
                    data-tip="${toggleTitle}"
                    @click="${toggleCustom}"
                  ></div>`
                : html`<div class="w-16 h-16 rounded-full ${medalClass}">
                    <img
                      class="skeleton"
                      src="${currentSrc}"
                      alt="${friend.login}"
                      loading="lazy"
                      referrerpolicy="no-referrer"
                      @load="${avatarLoaded}"
                      data-tip="${toggleTitle}"
                      @click="${toggleCustom}"
                      @error="${(e: Event) => {
                        const img = e.target as HTMLImageElement;
                        if (img.dataset.fallback === "letter") return;
                        if (
                          hasCustom &&
                          !img.dataset.fallback &&
                          (friend.avatarUrl || friend.avatar)
                        ) {
                          img.dataset.fallback = "42";
                          img.src = friend.avatarUrl || friend.avatar || "";
                          return;
                        }
                        img.dataset.fallback = "letter";
                        const container = img.closest(".avatar");
                        if (!container) return;
                        const wrapper =
                          container.querySelector<HTMLElement>(".w-16");
                        if (!wrapper) return;
                        render(
                          html`<span class="text-base font-bold"
                            >${friend.login[0].toUpperCase()}</span
                          >`,
                          wrapper,
                        );
                        container.classList.add("avatar-placeholder");
                        container.classList.remove("avatar-online");
                        img.remove();
                      }}"
                    />
                  </div>`}
            </div>`
          : html`<div
              class="avatar avatar-placeholder ${friend.isOnline
                ? "avatar-online"
                : ""}"
            >
              <div class="w-16 h-16 rounded-full ${medalClass}">
                <span class="text-base font-bold"
                  >${friend.login[0].toUpperCase()}</span
                >
              </div>
            </div>`}
      </div>
    </div>

    <!-- Main info -->
    <div class="text-base-content" data-ft-info>
      <!-- Login + display name -->
      <div
        class="flex items-center gap-1.5 flex-wrap min-w-0"
        data-ft-row="name"
      >
        <span class="font-bold text-lg text-primary">${friend.login}</span>
        ${friend.displayName && friend.displayName !== friend.login
          ? html`<span
              class="text-sm opacity-80 line-clamp-2 break-words"
              data-tip=${nameTip(friend.displayName)}
              >${friend.displayName}</span
            >`
          : ""}
      </div>

      <!-- Grade + pool + location -->
      ${friend.grade ||
      friend.poolLabel ||
      (friend.isOnline && friend.lastSeen) ||
      (!friend.isOnline && friend.lastOnlineTimestamp)
        ? html` <div
            class="flex items-center gap-1 flex-wrap min-w-0"
            data-ft-row="meta"
          >
            ${[
              friend.grade
                ? html`<span
                    class="badge badge-md gap-1 px-2"
                    style="color:color-mix(in oklab, var(--color-accent) 75%, var(--color-base-content));border:3px solid color-mix(in oklab, var(--color-accent) 40%, transparent);background-color:color-mix(in oklab, var(--color-accent) 10%, transparent);border-radius:0.75rem;height:auto;padding-block:0.15rem;"
                    >${friend.grade}</span
                  >`
                : "",
              friend.poolLabel
                ? html`<span
                    class="badge badge-md gap-1 px-2"
                    style="color:color-mix(in oklab, var(--color-accent) 75%, var(--color-base-content));border:3px solid color-mix(in oklab, var(--color-accent) 40%, transparent);background-color:color-mix(in oklab, var(--color-accent) 10%, transparent);border-radius:0.75rem;height:auto;padding-block:0.15rem;"
                    >${friend.poolLabel}</span
                  >`
                : "",
              friend.isOnline && friend.lastSeen
                ? html`<a
                    href="#/clusters?seat=${encodeURIComponent(friend.lastSeen)}"
                    class="badge badge-success badge-md gap-1 px-2 hover:brightness-110 transition-all cursor-pointer no-underline ${staleOnline
                      ? "opacity-50"
                      : ""}"
                    style="color:color-mix(in oklab, var(--color-success) 75%, var(--color-base-content));background-color:color-mix(in oklab, var(--color-success) 10%, transparent);border:3px solid color-mix(in oklab, var(--color-success) 55%, transparent);border-radius:0.75rem;height:auto;padding-block:0.15rem;font-weight:600;"
                    data-tip="${staleOnline
                      ? `Last known seat ${friend.lastSeen} — online status may be stale`
                      : `Show ${friend.lastSeen} on the cluster map`}"
                    @click=${(event: Event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      navigateToSeat(friend.lastSeen!);
                    }}
                  >
                    <span class="font-semibold">${friend.lastSeen}</span>
                    <span
                      class="size-2.5 flex items-center justify-center [&>svg]:w-full [&>svg]:h-full"
                      >${unsafeHTML(ARROW_SHARE_SVG)}</span
                    >
                  </a>`
                : !friend.isOnline && friend.lastOnlineTimestamp
                  ? html`<span
                      class="badge badge-md gap-1 px-2 font-mono"
                      data-tip="Last connected"
                      style="color:color-mix(in oklab, var(--color-accent) 75%, var(--color-base-content));border:3px solid color-mix(in oklab, var(--color-accent) 40%, transparent);background-color:color-mix(in oklab, var(--color-accent) 10%, transparent);border-radius:0.75rem;height:auto;padding-block:0.15rem;"
                      ><span
                        class="w-4 h-4 shrink-0 flex items-center justify-center [&>svg]:w-full [&>svg]:h-full"
                        >${unsafeHTML(svgIcon(HISTORY_SVG))}</span
                      >${relativeTimeCompact(
                        friend.lastOnlineTimestamp,
                      )}</span
                    >`
                  : "",
            ].filter((part) => part)}
          </div>`
        : ""}

      <!-- Level + wallet + evaluation badges (full-width row) -->
      <div
        class="flex items-center gap-1.5 flex-wrap min-w-0"
        data-ft-badges
      >
        <span
          class="badge badge-md badge-primary gap-1.5 px-2 ${medalClass}"
          data-ft-level-badge
          style="color:color-mix(in oklab, var(--color-primary) 75%, var(--color-base-content));background-color:color-mix(in oklab, var(--color-primary) 10%, transparent);border-radius:0.75rem;height:auto;padding-block:0.15rem;font-weight:600;"
        >
          <span
            class="w-4 h-4 shrink-0 flex items-center justify-center [&>svg]:w-full [&>svg]:h-full"
            >${unsafeHTML(svgIcon(RANKING_SVG))}</span
          >
          <span class="ft-badge-label font-semibold opacity-70">Level</span>
          <span class="font-bold font-mono">${friend.level.toFixed(2)}</span>
        </span>
        <span class="flex items-center gap-1.5 flex-wrap" data-ft-points>
          <span
            class="badge badge-md gap-1.5 px-2"
            data-tip="Wallet"
            style="color:color-mix(in oklab, var(--color-warning) 75%, var(--color-base-content));border:3px solid color-mix(in oklab, var(--color-warning) 45%, transparent);background-color:color-mix(in oklab, var(--color-warning) 10%, transparent);border-radius:0.75rem;height:auto;padding-block:0.15rem;font-weight:600;"
          >
            <span
              class="w-4 h-4 shrink-0 flex items-center justify-center [&>svg]:w-full [&>svg]:h-full"
              >${unsafeHTML(svgIcon(WALLET_SVG))}</span
            >
            <span class="ft-badge-label font-semibold opacity-70">Wallet</span>
            <span class="font-bold font-mono">${friend.wallet}</span>
          </span>
          <span
            class="badge badge-md gap-1.5 px-2"
            data-tip="Evaluation points"
            style="color:color-mix(in oklab, var(--color-info) 75%, var(--color-base-content));border:3px solid color-mix(in oklab, var(--color-info) 45%, transparent);background-color:color-mix(in oklab, var(--color-info) 10%, transparent);border-radius:0.75rem;height:auto;padding-block:0.15rem;font-weight:600;"
          >
            <span
              class="w-4 h-4 shrink-0 flex items-center justify-center [&>svg]:w-full [&>svg]:h-full"
              >${unsafeHTML(svgIcon(EVAL_SVG))}</span
            >
            <span class="ft-badge-label font-semibold opacity-70">Ev.P</span>
            <span class="font-bold font-mono">${friend.correctionPoints}</span>
          </span>
        </span>
      </div>
    </div>

    ${deleteMode
      ? html`<label
          class="shrink-0 self-center flex items-center cursor-pointer"
          data-ft-delete-col
          @click="${(e: Event) => e.stopPropagation()}"
        >
          <input
            type="checkbox"
            class="checkbox checkbox-error checkbox-sm"
            .checked="${selected}"
            @change="${() => onToggleSelect?.(friend.login)}"
            aria-label="Select ${friend.login} for deletion"
          />
        </label>`
      : ""}
  `;
}

/** Centred, fixed empty state: out of flow so the page can't scroll. */
function renderEmptyState(title: string, hint: string) {
  return html`
    <div
      class="fixed left-0 right-0 z-10 flex items-center justify-center px-6"
      style="top: calc(env(safe-area-inset-top) + 1rem); bottom: calc(var(--ft-bottom-h, 7.25rem) + 0.75rem);"
    >
      <div class="flex flex-col items-center justify-center gap-2 text-center opacity-40">
        <span
          class="w-16 h-16 [&>svg]:w-full [&>svg]:h-full [&>svg]:stroke-current"
          >${unsafeHTML(GHOST_SVG)}</span
        >
        <p class="text-sm font-bold">${title}</p>
        <p class="text-xs">${hint}</p>
      </div>
    </div>
  `;
}

function renderEmpty() {
  return renderEmptyState("No friends yet", "Add friends from their profile");
}

function renderLoadError(onRefresh: () => void) {
  return html`
    <div
      class="flex flex-1 flex-col items-center justify-center gap-2 py-16 px-6 text-center"
    >
      <span
        class="w-16 h-16 opacity-40 [&>svg]:w-full [&>svg]:h-full [&>svg]:fill-current"
        >${unsafeHTML(FRIENDS_SVG)}</span
      >
      <p class="text-sm font-bold">Couldn't load your friends</p>
      <p class="text-xs opacity-60">
        Your list is saved — the server didn't answer.
      </p>
      <button
        type="button"
        class="btn btn-primary btn-sm font-bold mt-2"
        @click="${onRefresh}"
      >
        Retry
      </button>
    </div>
  `;
}

type SortMode = "name" | "level" | "wallet" | "correction" | "recent";
type SortDir = "asc" | "desc";

const SORT_DEFAULTS: Record<SortMode, SortDir> = {
  name: "asc",
  level: "desc",
  wallet: "desc",
  correction: "desc",
  recent: "desc",
};

const SORT_ICONS: Record<Exclude<SortMode, "name" | "recent">, string> = {
  level: RANKING_SVG,
  wallet: WALLET_SVG,
  correction: EVAL_SVG,
};

function sortModeIcon(mode: SortMode, dir: SortDir): string {
  if (mode === "name") {
    return dir === "asc" ? SORT_AZ_SVG : SORT_ZA_SVG;
  }
  if (mode === "recent") {
    return dir === "asc" ? CLOCK_ARROW_UP_SVG : CLOCK_ARROW_DOWN_SVG;
  }
  return SORT_ICONS[mode];
}

function sortFriends(
  friends: FriendData[],
  mode: SortMode,
  dir: SortDir = "desc",
): FriendData[] {
  const sorted = [...friends];
  const dirMul = dir === "desc" ? 1 : -1;
  switch (mode) {
    case "name":
      sorted.sort(
        (a, b) => a.login.localeCompare(b.login) * (dir === "desc" ? -1 : 1),
      );
      break;
    case "level":
      sorted.sort((a, b) => (b.level - a.level) * dirMul);
      break;
    case "wallet":
      sorted.sort((a, b) => (b.wallet - a.wallet) * dirMul);
      break;
    case "correction":
      sorted.sort((a, b) => (b.correctionPoints - a.correctionPoints) * dirMul);
      break;
    case "recent":
      sorted.sort((a, b) => {
        const at = a.lastOnlineTimestamp;
        const bt = b.lastOnlineTimestamp;
        if (at == null && bt == null) return 0;
        if (at == null) return 1;
        if (bt == null) return -1;
        return (bt - at) * dirMul;
      });
      break;
  }
  return sorted;
}

interface WidgetState {
  open: boolean;
  loading: boolean;
  loadError: boolean;
  friends: FriendData[];
  sortBy: SortMode;
  sortDir: SortDir;
  onlineOnly: boolean;
  lastFetch: number | null;
  theme: string;
  needsReconnect: boolean;
  notConnected: boolean;
  onToggle: () => void;
  onRefresh: () => void;
  onSortChange: (mode: SortMode, dir: SortDir) => void;
  onToggleOnline: () => void;
  deleteMode: boolean;
  selected: string[];
  onLongPressDelete: (login: string) => void;
  onToggleSelect: (login: string) => void;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
  onOpenAddFriend: () => void;
  onConnect: () => void;
}

const SORT_LABELS: Record<SortMode, string> = {
  name: "Name",
  level: "Level",
  wallet: "Wallet",
  correction: "Evaluation",
  recent: "Last connected",
};

const SORT_MODES: SortMode[] = [
  "name",
  "level",
  "wallet",
  "correction",
  "recent",
];

const svgIcon = (raw: string, size = 16) =>
  raw.replace("<svg", `<svg width="${size}" height="${size}"`);

function renderSortControl(
  current: SortMode,
  dir: SortDir,
  primaryColor: string,
  primaryContent: string,
  onChange: (mode: SortMode, dir: SortDir) => void,
  trailing?: unknown,
) {
  return html`
    <div class="join join-horizontal w-full" data-tip="Sort by">
      ${SORT_MODES.map(
        (m) => html`
          <button
            type="button"
            class="btn btn-sm join-item flex-1 px-0 min-w-7"
            style="height:2rem;${current === m
              ? `background-color:${primaryColor};border-color:${primaryColor};color:${primaryContent};`
              : ""}"
            data-tip="${SORT_LABELS[m]}${current === m
              ? ` (${dir === "asc" ? "ascending" : "descending"})`
              : ""}"
            @click="${() =>
              onChange(
                m,
                current === m
                  ? dir === "asc"
                    ? "desc"
                    : "asc"
                  : SORT_DEFAULTS[m],
              )}"
          >
            <span
              class="w-5 h-5 flex items-center justify-center [&>svg]:w-full [&>svg]:h-full"
              >${unsafeHTML(
                svgIcon(
                  sortModeIcon(m, current === m ? dir : SORT_DEFAULTS[m]),
                ),
              )}</span
            >
          </button>
        `,
      )}
      ${trailing ?? ""}
    </div>
  `;
}

/** Online filter + sort, rendered as the Friends tab's bottom sub-tabs. */
function renderCacheChip(state: WidgetState): unknown {
  if (state.loading) {
    return html`<span
      class="badge badge-ghost badge-sm opacity-70"
      aria-live="polite"
      >Refreshing…</span
    >`;
  }
  if (!state.lastFetch) return "";
  const age = Date.now() - state.lastFetch;
  if (age < 60_000) {
    return html`<span
      class="badge badge-success badge-sm"
      aria-live="polite"
      data-tip="Live data"
      >Live</span
    >`;
  }
  const stale = age >= STALE_ONLINE_MS;
  const ago = relativeTimeCompact(state.lastFetch);
  return html`<button
    type="button"
    class="badge badge-warning badge-sm"
    aria-live="polite"
    data-tip="${stale
      ? "Showing cached friends — tap to refresh for live status"
      : `Updated ${ago}`}"
    @click="${state.onRefresh}"
    >${stale ? "Cached · " : "Updated "}${ago}</button
  >`;
}

function renderFriendsBottomBar(state: WidgetState) {
  const onlineCount = state.friends.filter((f) => f.isOnline).length;
  const primaryColor = "var(--color-primary)";
  const primaryContent = "var(--color-primary-content)";
  return html`
    <div class="ft-subtabs flex flex-col gap-2 px-4 pb-2">
      ${state.lastFetch || state.loading
        ? html`<div class="flex justify-center">${renderCacheChip(state)}</div>`
        : ""}
      ${state.deleteMode && !state.notConnected && !state.needsReconnect
        ? html`<div
            class="flex items-center gap-2 rounded-xl bg-base-100 p-1.5 shadow-lg ft-card-frame"
          >
            <span
              class="badge badge-error shrink-0 font-bold tabular-nums"
              style="height:2rem;min-width:2rem;padding-inline:0.6rem;font-size:0.85rem;"
              >${state.selected.length} selected</span
            >
            <button
              type="button"
              class="btn btn-sm btn-error flex-1 font-bold"
              @click="${state.onConfirmDelete}"
              ?disabled="${state.selected.length === 0}"
            >
              Delete
            </button>
            <button
              type="button"
              class="btn btn-sm btn-ghost"
              @click="${state.onCancelDelete}"
            >
              Cancel
            </button>
          </div>`
        : ""}
      <div class="flex gap-2">
        <div class="min-w-0 flex-1">
          <div class="segmented-tabs-host">
            <div
              class="flex w-full min-w-0 items-center justify-between gap-2 rounded-xl bg-base-200 p-1.5 ft-card-frame"
            >
              <button
                type="button"
                class="btn btn-sm shrink-0 gap-1.5 border ${state.onlineOnly
                  ? "btn-success"
                  : "btn-ghost border-base-content/20"}"
                data-tip="${onlineCount} of ${state.friends.length} friend${
                  state.friends.length === 1 ? "" : "s"
                } online — ${state.onlineOnly
                  ? "showing online users only (tap to show all)"
                  : "show only online users"}"
                aria-pressed="${state.onlineOnly}"
                aria-label="Show only online friends"
                @click="${state.onToggleOnline}"
              >
                <span class="inline-flex items-center gap-1 tabular-nums">
                  <span class="text-sm font-bold">${onlineCount}</span>
                  <span class="text-xs font-semibold opacity-60">/</span>
                  <span class="text-xs font-semibold opacity-60"
                    >${state.friends.length}</span
                  >
                </span>
                <span class="text-xs font-semibold">online</span>
                <span
                  class="w-4 h-4 flex items-center justify-center [&>svg]:w-full [&>svg]:h-full"
                  >${unsafeHTML(svgIcon(GLOBE_SVG))}</span
                >
              </button>
              <div class="flex min-w-0 flex-1 items-center gap-1">
                <div class="no-scrollbar flex min-w-0 flex-1 overflow-x-auto">
                  ${renderSortControl(
                    state.sortBy,
                    state.sortDir,
                    primaryColor,
                    primaryContent,
                    state.onSortChange,
                    !state.notConnected &&
                      !state.needsReconnect &&
                      !state.deleteMode
                      ? html`<button
                          type="button"
                          class="btn btn-sm join-item flex-1 px-0 min-w-7"
                          style="height:2rem;"
                          data-tip="Add friend"
                          aria-label="Add friend"
                          @click="${state.onOpenAddFriend}"
                        >
                          <span
                            class="w-5 h-5 flex items-center justify-center [&>svg]:w-full [&>svg]:h-full"
                            >${unsafeHTML(svgIcon(PLUS_SVG))}</span
                          >
                        </button>`
                      : "",
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderWidget(state: WidgetState) {
  const onlineCount = state.friends.filter((f) => f.isOnline).length;
  const visible = state.onlineOnly
    ? state.friends.filter((f) => f.isOnline)
    : state.friends;
  const sorted = sortFriends(visible, state.sortBy, state.sortDir);
  const emptyState =
    !state.loading &&
    !state.loadError &&
    !state.notConnected &&
    !state.needsReconnect &&
    (state.friends.length === 0 || sorted.length === 0);
  const primaryColor = "var(--color-primary)";
  const primaryContent = "var(--color-primary-content)";

  return html`
    <style>
      .friends-feature {
        display: block;
        /* Same gap as the Profile tab's evaluations card above the sub-tabs. */
        padding-bottom: 0.75rem;
      }

      @keyframes rainbow-shift {
        from {
          background-position: 200% 0;
        }
        to {
          background-position: 0% 0;
        }
      }

      .badge-rainbow {
        background: linear-gradient(
          90deg,
          #ff0000,
          #ff7f00,
          #ffeb3b,
          #4caf50,
          #00bcd4,
          #2196f3,
          #3f51b5,
          #9c27b0,
          #e91e63,
          #ff0000
        );
        background-size: 200% 100% !important;
        animation: rainbow-shift 5s linear infinite !important;
        border: none !important;
        color: white !important;
        text-shadow: 0px 1px 2px rgba(0, 0, 0, 0.2);
      }

      @media (prefers-reduced-motion: reduce) {
        .badge-rainbow {
          animation: none !important;
        }
      }

      .medal-glow-gold,
      .medal-glow-silver,
      .medal-glow-bronze {
        box-sizing: content-box;
        border-width: 3px;
        border-style: solid;
        border-radius: 9999px;
      }
      .medal-glow-gold {
        --ft-medal-color: #ffd700;
        border-color: #ffd700;
        box-shadow:
          0 0 6px 2px rgba(255, 215, 0, 0.85),
          0 0 22px 8px rgba(255, 215, 0, 0.35);
      }
      .medal-glow-silver {
        --ft-medal-color: #d1d5da;
        border-color: #d1d5da;
        box-shadow:
          0 0 6px 2px rgba(209, 213, 218, 0.85),
          0 0 22px 8px rgba(209, 213, 218, 0.32);
      }
      .medal-glow-bronze {
        --ft-medal-color: #cd7f32;
        border-color: #cd7f32;
        box-shadow:
          0 0 6px 2px rgba(205, 127, 50, 0.85),
          0 0 22px 8px rgba(205, 127, 50, 0.32);
      }

      .friends-list .list-row [data-ft-level-badge] {
        border: 3px solid
          var(
            --ft-medal-color,
            color-mix(in oklab, var(--color-primary) 55%, transparent)
          );
      }

      .no-scrollbar {
        scrollbar-width: none;
      }
      .no-scrollbar::-webkit-scrollbar {
        display: none;
      }

      .friends-fab {
        position: fixed;
        bottom: 24px;
        right: 24px;
        z-index: 9999;
      }

      .friends-fab .btn-circle {
        width: clamp(48px, 6vw, 72px) !important;
        height: clamp(48px, 6vw, 72px) !important;
        min-width: unset !important;
      }

      .friends-fab .swap {
        width: 30px;
        height: 30px;
      }

      .friends-fab .swap > * {
        width: 100%;
        height: 100%;
        display: flex;
        align-items: center;
        justify-content: center;
      }

      .friends-fab .swap-off svg {
        width: 100%;
        height: 100%;
      }

      .friends-dropdown {
        position: fixed;
        bottom: calc(clamp(48px, 6vw, 72px) + 32px);
        right: 24px;
        z-index: 9998;
        width: min(480px, calc(100vw - 48px));
        max-width: calc(100vw - 48px);
        max-height: min(640px, calc(100dvh - (clamp(48px, 6vw, 72px) + 96px)));
        display: flex;
        flex-direction: column;
        transform-origin: bottom right;
        transition:
          opacity 0.15s ease,
          transform 0.15s ease;
      }

      .friends-dropdown.closed {
        opacity: 0;
        pointer-events: none;
        transform: scale(0.95) translateY(8px);
      }

      .friends-list-wrap {
        position: relative;
        flex: 1;
        min-height: 0;
        display: flex;
        flex-direction: column;
      }

      .friends-list {
        overflow-y: auto;
        flex: 1;
        display: flex;
        flex-direction: column;
        scrollbar-width: thin;
        scrollbar-gutter: stable;
        padding-bottom: 1rem;
      }

      .friends-actions {
        position: fixed;
        right: 0.75rem;
        bottom: calc(
          4rem + env(safe-area-inset-bottom) + 0.75rem + var(--kbd-h, 0px)
        );
        z-index: 9999;
        display: flex;
        flex-direction: column;
        align-items: stretch;
        gap: 0.5rem;
        padding: 0.5rem;
        border-radius: 0.75rem;
        background: var(--color-base-100);
        border: 1px solid
          color-mix(in oklab, var(--color-base-content) 10%, transparent);
        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.12);
        pointer-events: none;
        transition: bottom 0.2s ease;
      }

      .friends-actions button,
      .friends-actions input,
      .friends-actions .friends-delete-bar,
      .friends-actions p {
        pointer-events: auto;
      }

      .friends-add-expand {
        display: flex;
        align-items: center;
        gap: 0.5rem;
        transition:
          opacity 0.15s ease,
          transform 0.15s ease;
      }

      .friends-delete-bar {
        display: flex;
        align-items: center;
        gap: 0.5rem;
      }

      .friends-list .list {
        gap: 0.5rem;
        padding: 0.25rem 0 0;
      }

      .friends-list .list-row {
        padding: 0.75rem;
        grid-template-columns: 4rem minmax(0, 1fr);
        grid-template-rows: repeat(3, auto);
        min-width: 0;
        column-gap: 0.75rem;
        row-gap: 0.25rem;
        align-items: stretch;
        border: 1px solid
          color-mix(in oklab, var(--color-base-content) 12%, transparent);
        border-radius: 0.9rem;
        background-color: var(--color-base-100);
      }

      .friends-list .list-row:has([data-ft-delete-col]) {
        grid-template-columns: 4rem minmax(0, 1fr) auto;
      }

      .friends-list .list-row[class*="bg-base-200"] {
        border-color: color-mix(
          in oklab,
          var(--color-primary) 40%,
          transparent
        );
        background-color: color-mix(
          in oklab,
          var(--color-primary) 10%,
          transparent
        );
      }

      .friends-list .list > :not(:last-child).list-row:after {
        display: none;
      }

      .friends-list .list-row [data-ft-avatar-col] {
        grid-column: 1;
        grid-row: 1 / 3;
        align-self: center;
      }

      .friends-list .list-row [data-ft-info] {
        display: contents;
      }

      .friends-list .list-row [data-ft-row="name"] {
        grid-column: 2;
        grid-row: 1;
      }

      .friends-list .list-row [data-ft-row="meta"] {
        grid-column: 2;
        grid-row: 2;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.375rem 0.5rem;
      }

      .friends-list .list-row [data-ft-row="meta"] > .badge {
        flex: 1 0 auto;
        justify-content: center;
        max-width: 100%;
        white-space: nowrap;
      }

      /* The badge row starts in the first column under the avatar; every
         badge grows to fill the available line width. */
      .friends-list .list-row [data-ft-badges] {
        grid-column: 1 / -1;
        grid-row: 3;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: flex-start;
        gap: 0.375rem 0.5rem;
        min-width: 0;
      }

      .friends-list .list-row:has([data-ft-delete-col]) [data-ft-badges] {
        grid-column: 1 / 3;
      }

      .friends-list .list-row [data-ft-points] {
        display: contents;
      }

      .friends-list .list-row .badge {
        font-size: 0.875rem;
      }

      .friends-list .list-row [data-ft-badges] .badge {
        flex: 1 0 auto;
        justify-content: center;
        white-space: nowrap;
      }

      .friends-list .list-row[data-ft-compact-badges] .ft-badge-label {
        display: none;
      }

      .friends-list .list-row [data-ft-level-badge] {
        flex-direction: row;
        gap: 0.25rem;
        line-height: 1.1;
        white-space: nowrap;
        width: max-content;
        padding-inline: 0.5rem;
      }

      .friends-list .list-row [data-ft-delete-col] {
        grid-column: 3;
        grid-row: 1 / 4;
        align-self: center;
      }

      @media (max-width: 520px) {
        .friends-dropdown {
          right: 12px;
          left: 12px;
          width: auto;
          max-width: none;
          bottom: calc(clamp(48px, 6vw, 72px) + 20px);
          max-height: calc(100dvh - (clamp(48px, 6vw, 72px) + 48px));
          border-radius: 1.25rem;
          transform-origin: bottom center;
        }

        .friends-fab {
          right: 16px;
          bottom: 16px;
        }

        .friends-list .list {
          gap: 0.5rem;
        }
      }

      @media (max-width: 380px) {
        .friends-list .list-row .badge {
          padding: 0.125rem 0.5rem;
        }
      }
    </style>

    <div class="friends-feature flex flex-col">
      <div style="display:none">
        <div class="indicator">
          ${onlineCount > 0 && !state.needsReconnect
            ? html`<span
                class="indicator-item badge badge-success badge-sm font-bold tabular-nums min-w-6 px-1.5"
                >${onlineCount}</span
              >`
            : ""}
          <button
            type="button"
            class="btn btn-circle btn-lg ${state.needsReconnect
              ? "btn-error"
              : "btn-primary"} shadow-xl"
            @click="${state.needsReconnect ? state.onConnect : state.onToggle}"
            data-tip="${state.needsReconnect
              ? "Token expired — reconnect"
              : state.open
                ? "Close"
                : "Friends"}"
          >
            ${state.needsReconnect
              ? html`<div class="swap">
                  <span
                    class="swap-on flex items-center justify-center w-8 h-8 [&>svg]:w-full [&>svg]:h-full [&>svg]:fill-current"
                    >${unsafeHTML(WARNING_SVG)}</span
                  >
                  <span
                    class="swap-off flex items-center justify-center w-8 h-8 [&>svg]:w-full [&>svg]:h-full [&>svg]:fill-current"
                    >${unsafeHTML(WARNING_SVG)}</span
                  >
                </div>`
              : html`
                  <div class="swap ${state.open ? "swap-active" : ""}">
                    <span class="swap-on text-3xl">✕</span>
                    <span
                      class="swap-off flex items-center justify-center [&>svg]:w-full [&>svg]:h-full [&>svg]:fill-current"
                      >${unsafeHTML(FRIENDS_SVG)}</span
                    >
                  </div>
                `}
          </button>
        </div>
      </div>

      <!-- Empty state (fixed, out of flow) -->
      ${emptyState
        ? renderEmptyState(
            state.friends.length === 0
              ? "No friends yet"
              : "No friends online",
            state.friends.length === 0
              ? "Add friends from their profile"
              : "Turn off the online filter to see everyone",
          )
        : ""}

      <!-- Dropdown (always open, in-flow, sticky header) -->
      <div
        class="flex-1 flex flex-col ${emptyState ? "hidden" : ""}"
        style="position:static;transform:none;inset:auto;width:100%;max-width:none;margin:0;"
      >
        <!-- Friend list + floating actions -->
        <div class="friends-list-wrap">
          <div class="friends-list">
            ${state.notConnected
              ? html`<div
                  class="flex flex-1 flex-col items-center justify-center gap-4 py-12 px-6 text-center"
                >
                  <span
                    class="w-16 h-16 opacity-40 mb-2 [&>svg]:w-full [&>svg]:h-full [&>svg]:fill-current"
                    >${unsafeHTML(FRIENDS_SVG)}</span
                  >
                  <p class="opacity-50 max-w-88">
                    See who's online, track levels, wallets, and correction
                    points for your 42 friends at a glance.
                  </p>
                  <button
                    type="button"
                    class="btn bg-[#00babc] text-white border-none hover:bg-[#1fd2d4] flex items-center justify-center gap-3 mt-2"
                    style="height:3rem; min-width:15rem; font-size:1rem;"
                    @click="${state.onConnect}"
                  >
                    <span class="font-bold tracking-wide">Connect with</span>
                    <span
                      class="size-8 flex items-center justify-center [&_polygon]:fill-current"
                    >
                      ${unsafeHTML(FORTY_TWO_SVG)}
                    </span>
                  </button>
                </div>`
              : state.needsReconnect
                ? html`<div
                    class="flex flex-1 flex-col items-center justify-center gap-3 py-12 px-6 text-center"
                  >
                    <span class="text-lg font-bold opacity-60"
                      >Session expired</span
                    >
                    <p class="text-sm opacity-50">Please reconnect.</p>
                    <button
                      type="button"
                      class="btn btn-primary btn-sm font-bold mt-2"
                      @click="${state.onConnect}"
                    >
                      Reconnect
                    </button>
                  </div>`
                : state.loading && state.friends.length === 0
                  ? rowSkeleton(6)
                  : state.loadError && state.friends.length === 0
                    ? renderLoadError(state.onRefresh)
                    : state.friends.length === 0
                      ? renderEmpty()
                      : sorted.length === 0
                        ? renderEmptyState(
                            "No friends online",
                            "Turn off the online filter to see everyone",
                          )
                        : html`<ul class="list text-base-content">
                            ${sorted.map(
                              (f, i) =>
                                html`<li
                                  class="list-row group ft-long-press-row ${state.selected.includes(
                                    f.login,
                                  )
                                    ? "bg-base-200/50"
                                    : ""}"
                                  @pointerdown=${(ev: PointerEvent) => {
                                    startFriendTap(ev);
                                    startLongPress(
                                      ev,
                                      () => state.onLongPressDelete(f.login),
                                      1000,
                                    );
                                  }}
                                  @pointermove=${(ev: PointerEvent) => {
                                    moveFriendTap(ev);
                                    moveLongPress(ev);
                                  }}
                                  @pointerup=${() => {
                                    endFriendTap();
                                    clearLongPress();
                                  }}
                                  @pointercancel=${() => {
                                    cancelFriendTap();
                                    clearLongPress();
                                  }}
                                  @pointerleave=${clearLongPress}
                                  @contextmenu=${(ev: Event) =>
                                    ev.preventDefault()}
                                  @click=${(ev: Event) => {
                                    if (shouldBlockFriendClick()) return;
                                    if (consumeLongPressClick(ev)) return;
                                    if (state.deleteMode) {
                                      state.onToggleSelect(f.login);
                                      return;
                                    }
                                    location.hash = `#/u/${f.login}`;
                                  }}
                                >
                                  ${renderFriendRow(
                                    f,
                                    state.sortBy === "level" &&
                                      state.sortDir === "desc"
                                      ? i
                                      : -1,
                                    true,
                                    state.deleteMode,
                                    state.selected.includes(f.login),
                                    state.onToggleSelect,
                                    !!state.lastFetch &&
                                      Date.now() - state.lastFetch >=
                                        STALE_ONLINE_MS,
                                  )}
                                </li>`,
                            )}
                          </ul>`}
          </div>

          <!-- Delete bar (entered by long-pressing a friend) is rendered in the
               bottom sub-tab bar, above the tabs. -->
        </div>
      </div>
    </div>
  `;
}

let _state: WidgetState | null = null;
let pendingView: TemplateResult | null = null;
let pendingBottomBar: TemplateResult | null = null;
let initialized = false;

export function getFriendsView(): TemplateResult | null {
  return pendingView;
}

/** Bottom sub-tabs: online filter + sort. Rendered by the shell. */
export function getFriendsBottomBar(): TemplateResult | null {
  return pendingBottomBar;
}

/** Re-fetch friends (used by pull-to-refresh). */
export function refreshFriends(): void {
  void _state?.onRefresh();
}

/** True when the list shows only the fixed empty state (nothing to scroll). */
export function friendsListEmpty(): boolean {
  if (!_state) return false;
  if (_state.loadError || _state.notConnected || _state.needsReconnect)
    return false;
  if (_state.loading && _state.friends.length === 0) return false;
  const visible = _state.onlineOnly
    ? _state.friends.filter((f) => f.isOnline)
    : _state.friends;
  return visible.length === 0;
}

let badgeFitFrame = 0;

/**
 * Drop the Level / Wallet / Ev.P labels on cards whose badge row would wrap
 * or overflow, so the values stay on one line on narrow screens.
 */
export function fitFriendBadges(): void {
  if (badgeFitFrame) cancelAnimationFrame(badgeFitFrame);
  badgeFitFrame = requestAnimationFrame(() => {
    badgeFitFrame = 0;
    const rows = document.querySelectorAll<HTMLElement>(
      ".friends-feature .friends-list .list-row",
    );
    for (const row of rows) row.removeAttribute("data-ft-compact-badges");
    for (const row of rows) {
      const badges = row.querySelector<HTMLElement>("[data-ft-badges]");
      if (!badges) continue;
      const items = Array.from(badges.querySelectorAll<HTMLElement>(".badge"));
      if (items.length === 0) continue;
      const firstTop = items[0].offsetTop;
      const wrapped = items.some(
        (item) => Math.abs(item.offsetTop - firstTop) > 1,
      );
      const overflows = badges.scrollWidth > badges.clientWidth + 1;
      if (wrapped || overflows) row.dataset.ftCompactBadges = "";
    }
  });
}

function renderWidgetUI(): void {
  if (!_state) return;
  pendingView = renderWidget(_state);
  pendingBottomBar = renderFriendsBottomBar(_state);
  fitFriendBadges();
}

export async function initFriendsFeature(onUpdate: () => void): Promise<void> {
  if (initialized) return;
  initialized = true;

  window.addEventListener("resize", fitFriendBadges);
  void document.fonts?.ready.then(fitFriendBadges);

  const storedSort = localStorage.getItem("FRIENDS_SORT_MODE");
  const sortBy: SortMode = SORT_MODES.includes(storedSort as SortMode)
    ? (storedSort as SortMode)
    : "level";
  const sortDir: SortDir =
    localStorage.getItem("FRIENDS_SORT_DIR") === "asc" ? "asc" : "desc";

  const emit = () => {
    renderWidgetUI();
    onUpdate();
  };

  _state = {
    open: true,
    loading: false,
    loadError: false,
    friends: [],
    sortBy,
    sortDir,
    onlineOnly: localStorage.getItem("FRIENDS_ONLINE_ONLY") === "true",
    lastFetch: null,
    theme: "",
    needsReconnect: false,
    notConnected: !getSession(),
    deleteMode: false,
    selected: [],
    onToggle: () => {
      emit();
    },
    onRefresh: async () => {
      if (!_state || _state.notConnected) return;
      _state.loading = true;
      _state.loadError = false;
      emit();
      const list = await getFriendsList();
      const friends = await fetchFriendsData(list, { force: true });
      if (!_state) return;
      // The cache timestamp only advances on a successful fetch, so a failed
      // refresh keeps the "cached" label instead of pretending to be live.
      const cache = await readFriendsCache();
      _state.friends = friends;
      _state.loadError = list.length > 0 && friends.length === 0;
      _state.lastFetch =
        cache && friends.length > 0 ? cache.timestamp : Date.now();
      _state.loading = false;
      emit();
    },
    onSortChange: (mode, dir) => {
      if (!_state) return;
      _state.sortBy = mode;
      _state.sortDir = dir;
      localStorage.setItem("FRIENDS_SORT_MODE", mode);
      localStorage.setItem("FRIENDS_SORT_DIR", dir);
      emit();
    },
    onToggleOnline: () => {
      if (!_state) return;
      _state.onlineOnly = !_state.onlineOnly;
      localStorage.setItem("FRIENDS_ONLINE_ONLY", String(_state.onlineOnly));
      emit();
    },
    onToggleSelect: (login) => {
      if (!_state) return;
      const idx = _state.selected.indexOf(login);
      if (idx >= 0) _state.selected.splice(idx, 1);
      else _state.selected.push(login);
      emit();
    },
    onConfirmDelete: async () => {
      if (!_state || _state.selected.length === 0) return;
      const n = _state.selected.length;
      if (
        !confirm(
          `Remove ${n} friend${n === 1 ? "" : "s"} from your friends list?`,
        )
      )
        return;
      const failed = new Set<string>();
      for (const login of _state.selected) {
        try {
          await removeFriend(login);
        } catch {
          failed.add(login);
        }
      }
      const removed = new Set(
        _state.selected.filter((login) => !failed.has(login)),
      );
      _state.friends = _state.friends.filter((f) => !removed.has(f.login));
      _state.loadError = false;
      _state.deleteMode = failed.size > 0;
      _state.selected = [...failed];
      if (failed.size > 0) {
        alert(
          `Couldn't remove ${failed.size} friend${
            failed.size === 1 ? "" : "s"
          }. Check your connection and try again.`,
        );
      }
      emit();
    },
    onCancelDelete: () => {
      if (!_state) return;
      _state.deleteMode = false;
      _state.selected = [];
      emit();
    },
    onLongPressDelete: (login) => {
      if (!_state) return;
      if (!_state.deleteMode) {
        _state.deleteMode = true;
        _state.selected = [login];
      } else if (!_state.selected.includes(login)) {
        _state.selected.push(login);
      }
      emit();
    },
    onOpenAddFriend: () => {
      if (!_state || _state.notConnected || _state.needsReconnect) return;
      openAddFriendDialog((friend) => {
        if (!_state) return;
        _state.friends = [
          ..._state.friends.filter((f) => f.login !== friend.login),
          friend,
        ];
        _state.lastFetch = Date.now();
        _state.loadError = false;
        emit();
      });
    },
    onConnect: () => {
      window.location.href = loginUrl();
    },
  };

  emit();

  if (!_state.notConnected && !_state.needsReconnect) {
    // Show whatever is cached first (any age), then revalidate only when the
    // snapshot is older than the auto-refresh window.
    const cached = await readFriendsCache();
    if (cached && cached.data.length > 0) {
      _state.friends = cached.data;
      _state.lastFetch = cached.timestamp;
      emit();
    }
    const staleSnapshot =
      !cached || Date.now() - cached.timestamp >= AUTO_REFRESH_MS;
    if (staleSnapshot) {
      await _state.onRefresh();
    }
  }

  emit();
}
