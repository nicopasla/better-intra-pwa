import { html, nothing, type TemplateResult } from "lit-html";
import { unsafeHTML } from "lit-html/directives/unsafe-html.js";
import type { UserProfile, UserVisuals } from "../data.ts";
import { mockMode } from "../mock.ts";
import {
  avatarLoaded,
  customAvatarUrl,
  initialsAvatar,
} from "../lib/avatar.ts";
import { saveData } from "../lib/network.ts";
import { nameTip } from "../lib/names.ts";
import {
  clearLongPress,
  consumeLongPressClick,
  moveLongPress,
  startLongPress,
} from "../lib/long-press.ts";
import { openImageViewer, type ViewerImage } from "../lib/image-viewer.ts";
import {
  alumniBadge,
  blackholeBadge,
  customBadgeChip,
  evalBadge,
  frozenBadge,
  isFrozen,
  levelBadge,
  poolBadge,
  walletBadge,
} from "./user-badges.ts";
import { contrastText } from "./logtime-feature/color.ts";
import { badgeUrlFor } from "../lib/campus-badges.ts";
import ARROW_SHARE_SVG from "../assets/arrow_share.svg?raw";
import FRIEND_SVG from "../assets/user-check.svg?raw";
import FOLLOW_SVG from "../assets/person-follow.svg?raw";
import PENCIL_SVG from "../assets/pencil.svg?raw";
import CHECK_SVG from "../assets/check.svg?raw";
import RELOAD_SVG from "../assets/reload.svg?raw";
import CALENDAR_PLUS_SVG from "../assets/calendar-plus.svg?raw";

const DEFAULT_ACCENT = "#00BABC";

const svg18 = (raw: string) =>
  unsafeHTML(raw.replace("<svg", '<svg width="18" height="18"'));

/** Order + visibility of the hero badges (home dashboard editor). */
export interface HeroBadges {
  order?: string[];
  hidden?: string[];
}

export interface ProfileHeroOptions {
  showOriginalAvatar?: boolean;
  avatarFailed?: boolean;
  /** Show the "open on intra" link (disabled on the home dashboard). */
  showShare?: boolean;
  /** Show the pool badge (disabled on the home dashboard). */
  showPool?: boolean;
  /** Show the blackhole date badge. */
  showBlackhole?: boolean;
  /** Custom order / visibility for the identity and status badges. */
  badges?: HeroBadges;
  /**
   * Overrides the accent taken from the profile's visuals (Home uses the
   * app-wide accent, which may be the theme's own colour).
   */
  accent?: string;
  /** Shows the edit button in the card's bottom-right corner. */
  onEdit?: () => void;
  /**
   * Edit mode: pencils over the avatar and the background open the profile
   * editor, pre-scrolled to the matching section.
   */
  onCustomize?: (target: "avatar" | "background") => void;
  /** Edit mode: reset button in the card's bottom-left corner. */
  onReset?: () => void;
  /**
   * Home (Belgium only): link to the campus Slots app in the card's
   * bottom-right corner, opposite the edit button.
   */
  slotsUrl?: string | null;
  /** Edit mode is on: show a check instead of the pencil. */
  editActive?: boolean;
  /** Toggle a badge by tapping it (home edit mode). */
  onBadgeToggle?: (id: string) => void;
  /** Make campus role badges (PHOENIX, PEGASUS, …) open their app. */
  badgeLinks?: boolean;
  /** Friend state for the profile owner (absent = not a user profile). */
  friendState?: "none" | "friend";
  /** Checking the friend list / saving a change: disable + spinner. */
  friendBusy?: boolean;
  /** Add or remove the profile owner from the friends list. */
  onToggleFriend?: () => void;
  onToggleAvatar?: () => void;
  onAvatarError?: () => void;
}

/**
 * The shared profile header: banner, overlapping avatar, name, and badges.
 * Used by both another user's profile and the home dashboard.
 */
export function profileHero(
  p: UserProfile,
  opts: ProfileHeroOptions = {},
): TemplateResult {
  const v = p.visuals;
  const accent = opts.accent ?? accentFor(p);
  const poolFull =
    p.poolMonth && p.poolYear
      ? `${p.poolMonth.charAt(0).toUpperCase()}${p.poolMonth.slice(1)} ${p.poolYear}`
      : null;
  const poolLabel = poolFull ?? p.poolLabel ?? "";
  const groups = (p.groups ?? []).map((g) => {
    const name = typeof g === "string" ? g : g.name;
    const color =
      (typeof g === "string" ? null : g.color) ?? v.groupColors?.[name] ?? null;
    return {
      name,
      color,
      url: opts.badgeLinks && !opts.editActive ? badgeUrlFor(name) : null,
    };
  });
  /** Admin-granted badges from D1, rendered with the role badges. */
  const customBadges = (p.customBadges ?? []).filter((b) => b.label.trim());

  const hidden = new Set(opts.badges?.hidden ?? []);
  if (opts.showPool === false) hidden.add("pool");
  if (opts.showBlackhole === false) hidden.add("blackhole");
  const order = opts.badges?.order ?? [];
  /** Saved order first, then any id it doesn't mention. */
  const orderedIds = (all: string[]): string[] => {
    const out: string[] = [];
    for (const id of order)
      if (all.includes(id) && !out.includes(id)) out.push(id);
    for (const id of all) if (!out.includes(id)) out.push(id);
    return out;
  };

  /** In edit mode every badge is tappable; hidden ones stay visible but greyed. */
  const badgeToggle = opts.onBadgeToggle;
  const BADGE_TITLES: Record<string, string> = {
    level: "level",
    wallet: "wallet",
    eval: "eval points",
    pool: "pool",
    blackhole: "blackhole date",
    frozen: "frozen",
    alumni: "alumni",
  };
  const badge = (id: string, node: TemplateResult | "") => {
    const content = node;
    if (content === "") return "";
    if (!badgeToggle) return content;
    const off = hidden.has(id);
    return html`<button
      type="button"
      class="ft-badge-toggle ${off ? "opacity-40 grayscale" : ""}"
      data-badge-id="${id}"
      aria-pressed=${!off}
      title="${off ? "Show" : "Hide"} ${BADGE_TITLES[id] ?? id}"
      @click=${() => badgeToggle(id)}
    >
      ${content}
    </button>`;
  };

  const statParts: Record<string, TemplateResult> = {
    level: levelBadge(p.level),
    wallet: walletBadge(p.wallet),
    eval: evalBadge(p.correctionPoints),
  };
  const stats = orderedIds(["level", "wallet", "eval"])
    .filter((id) => badgeToggle || !hidden.has(id))
    .map((id) => badge(id, statParts[id]))
    .filter((part) => part !== "");
  const statusParts: Record<string, TemplateResult | ""> = {
    pool: poolBadge(poolLabel, poolFull),
    blackhole: blackholeBadge(p.blackholedAt),
    frozen: isFrozen(p) ? frozenBadge() : "",
    alumni: p.alumni ? alumniBadge(p.alumnizedAt) : "",
  };
  const status = orderedIds(["pool", "blackhole", "frozen", "alumni"])
    .filter((id) => badgeToggle || !hidden.has(id))
    .map((id) => badge(id, statusParts[id]))
    .filter((part) => part !== "");
  return html`
    <div
      class="profile-hero card bg-base-100 shadow-xl mb-4 overflow-hidden relative"
    >
      <div class="relative h-28 w-full" style="${heroStyle(v, accent)}">
        ${opts.onCustomize
          ? html`<button
              type="button"
              class="btn btn-circle btn-sm absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 border-none bg-base-100/90 p-0 shadow-md hover:bg-base-100"
              aria-label="Edit background"
              title="Edit background"
              @click=${() => opts.onCustomize?.("background")}
            >
              ${unsafeHTML(
                PENCIL_SVG.replace("<svg", '<svg width="20" height="20"'),
              )}
            </button>`
          : ""}
      </div>
      ${opts.onToggleFriend
        ? html`<button
            type="button"
            class="btn btn-circle absolute top-2 left-2 size-11 border-none shadow-md bg-base-100/90 hover:bg-base-100"
            aria-label=${opts.friendState === "friend"
              ? "Remove from friends"
              : "Add to friends"}
            aria-pressed=${opts.friendState === "friend"}
            title=${opts.friendState === "friend"
              ? "Remove from friends"
              : "Add to friends"}
            ?disabled=${opts.friendBusy}
            @click=${opts.onToggleFriend}
          >
            ${opts.friendBusy
              ? html`<span class="loading loading-spinner loading-xs"></span>`
              : svg18(opts.friendState === "friend" ? FRIEND_SVG : FOLLOW_SVG)}
          </button>`
        : ""}
      ${opts.onReset
        ? html`<div class="absolute bottom-0 right-0 z-10">
            <button
              class="btn btn-sm size-10 ft-hero-corner-right bg-error p-0 text-white shadow-sm backdrop-blur-sm"
              type="button"
              aria-label="Reset home layout"
              title="Reset home layout"
              @click=${opts.onReset}
            >
              ${unsafeHTML(
                RELOAD_SVG.replace("<svg", '<svg width="20" height="20"'),
              )}
            </button>
          </div>`
        : ""}
      ${opts.slotsUrl && !opts.editActive
        ? html`<div class="absolute bottom-0 right-0 z-10">
            <a
              class="btn btn-sm size-10 ft-hero-corner-right bg-base-100/70 p-0 text-base-content shadow-sm backdrop-blur-sm hover:bg-base-100"
              href=${opts.slotsUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open Slots"
              title="Open Slots"
            >
              ${unsafeHTML(
                CALENDAR_PLUS_SVG.replace(
                  "<svg",
                  '<svg width="26" height="26"',
                ),
              )}
            </a>
          </div>`
        : ""}
      ${opts.onEdit
        ? html`<div class="absolute bottom-0 left-0 z-10">
            <button
              class="btn btn-sm size-10 ft-hero-corner-left p-0 shadow-sm backdrop-blur-sm ${opts.editActive
                ? "bg-success text-white"
                : "bg-base-100/70 text-base-content hover:bg-base-100"}"
              type="button"
              aria-label=${opts.editActive ? "Done editing" : "Edit home"}
              title=${opts.editActive ? "Done editing" : "Edit home"}
              @click=${opts.onEdit}
            >
              ${unsafeHTML(
                (opts.editActive ? CHECK_SVG : PENCIL_SVG).replace(
                  "<svg",
                  '<svg width="20" height="20"',
                ),
              )}
            </button>
          </div>`
        : ""}
      ${opts.showShare === false
        ? ""
        : html`<a
            class="btn btn-circle absolute top-2 right-2 size-11 bg-base-100/90 hover:bg-base-100 border-none shadow-md"
            href="https://profile-v3.intra.42.fr/users/${p.login}"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open ${p.login} on intra"
            title="Open on intra"
            >${svg18(ARROW_SHARE_SVG)}</a
          >`}
      <div class="card-body pt-0 gap-3 ${opts.onEdit ? "pb-11" : ""}">
        <div class="flex items-start gap-3">
          <div class="-mt-8 shrink-0">${avatarBlock(p, opts)}</div>
          <div class="min-w-0 flex-1 pt-1">
            <div class="flex items-center gap-2 min-w-0">
              <span
                class="font-bold text-2xl leading-tight line-clamp-2 break-words"
                data-tip=${nameTip(p.displayName)}
                >${p.displayName}</span
              >
              <span
                class="status ${p.location
                  ? "status-success"
                  : "status-error"} shrink-0"
                title="${p.location ? `Online · ${p.location}` : "Offline"}"
              ></span>
            </div>
            <div
              class="text-lg leading-tight opacity-60 truncate"
              title=${p.login}
            >
              ${p.login}
            </div>
          </div>
        </div>

        ${stats.length
          ? html`<div class="hero-stats" data-badge-row="stats">${stats}</div>`
          : ""}
        ${status.length
          ? html`<div
              class="flex items-center justify-center gap-1.5 flex-wrap"
              data-badge-row="status"
            >
              ${status}
            </div>`
          : ""}
        ${groups.length || customBadges.length
          ? html`<div
              class="flex flex-wrap justify-center gap-2 pb-1"
              data-no-swipe
            >
              ${groups.map((g) => {
                const style = g.color
                  ? `background-color:${g.color};border-color:${g.color};color:${contrastText(
                      g.color,
                    )};`
                  : "";
                const cls = `badge badge-lg${
                  g.color ? "" : " badge-primary"
                } font-semibold flex-none whitespace-nowrap${
                  g.url
                    ? " no-underline cursor-pointer hover:brightness-110"
                    : ""
                }`;
                return g.url
                  ? html`<a
                      class="${cls}"
                      style="${style}"
                      href="${g.url}"
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Open ${g.url}"
                      >${g.name}</a
                    >`
                  : html`<span class="${cls}" style="${style}"
                      >${g.name}</span
                    >`;
              })}
              ${customBadges.map((badge) => customBadgeChip(badge))}
            </div>`
          : ""}
      </div>
    </div>
  `;
}

function avatarBlock(p: UserProfile, opts: ProfileHeroOptions): TemplateResult {
  const v = p.visuals;
  const size = "w-24 h-24 rounded-full shadow-lg flex-none text-3xl";
  const customSrc = customAvatarUrl(v.customAvatar);
  const hasCustom = Boolean(customSrc);
  const showCustom = hasCustom && !opts.showOriginalAvatar;
  // 42 avatars go through the signed worker proxy; custom R2 avatars win.
  const src = p.avatarUrl ?? (mockMode ? p.avatar : null);
  const toggleable = hasCustom && !saveData;
  const toggle = () => opts.onToggleAvatar?.();
  const failAvatar = () => opts.onAvatarError?.();
  const originalSrc = opts.avatarFailed ? null : src;
  /** Pictures for the long-press viewer: the one on screen first, then the other. */
  const viewerImages: ViewerImage[] = [];
  if (!saveData) {
    const custom = customSrc ? { src: customSrc, label: "Custom" } : null;
    const original = originalSrc
      ? { src: originalSrc, label: "Original" }
      : null;
    const current = showCustom ? custom : original;
    const other = showCustom ? original : custom;
    if (current) viewerImages.push(current);
    if (other) viewerImages.push(other);
  }
  const canEnlarge = viewerImages.length > 0;

  const inner = (() => {
    if (saveData)
      return initialsAvatar(p.login, `${size} ring-4 ring-base-100`);
    if (showCustom) {
      return html`<div
        class="${size} ring-4 ring-base-100"
        style="border-radius:${v.avatarShape === "square"
          ? "0"
          : "9999px"};background-image:url('${customSrc ??
        ""}');background-size:${v.avatarScale}%;background-position:${v.avatarPosX}% ${v.avatarPosY}%;background-color:${v.avatarBg};background-repeat:no-repeat;"
      ></div>`;
    }
    if (opts.avatarFailed || !src) {
      return initialsAvatar(p.login, `${size} ring-4 ring-base-100`);
    }
    return html`<img
      class="${size} ring-4 ring-base-100 object-cover skeleton"
      src="${src}"
      alt="${p.login}"
      referrerpolicy="no-referrer"
      @load=${avatarLoaded}
      @error=${failAvatar}
    />`;
  })();

  if (!toggleable && !canEnlarge && !opts.onCustomize) return inner;

  const enlarge = () => {
    if (canEnlarge) openImageViewer({ images: viewerImages, alt: p.login });
  };
  const title = !canEnlarge
    ? opts.showOriginalAvatar
      ? "Show custom avatar"
      : "Show original avatar"
    : toggleable
      ? `Tap to show ${
          opts.showOriginalAvatar ? "the custom" : "the original"
        } avatar, hold to enlarge`
      : "Hold to enlarge";
  const pencil = opts.onCustomize
    ? html`<button
        type="button"
        class="btn btn-circle btn-xs absolute left-1/2 top-1/2 size-7 -translate-x-1/2 -translate-y-1/2 border-none bg-base-100/90 text-base-content shadow-md hover:bg-base-100"
        aria-label="Edit profile picture"
        title="Edit profile picture"
        @pointerdown=${(e: Event) => e.stopPropagation()}
        @click=${(e: Event) => {
          e.stopPropagation();
          opts.onCustomize?.("avatar");
        }}
      >
        ${svg18(PENCIL_SVG)}
      </button>`
    : "";
  return html`<div
    class="relative flex-none ${toggleable ? "cursor-pointer" : ""} ${canEnlarge
      ? "ft-long-press"
      : ""}"
    style="border-radius:${v.avatarShape === "square" ? "0" : "9999px"}"
    role=${toggleable ? "button" : nothing}
    tabindex=${toggleable ? "0" : nothing}
    title="${title}"
    @pointerdown=${(ev: PointerEvent) => {
      if (canEnlarge) startLongPress(ev, enlarge);
    }}
    @pointermove=${moveLongPress}
    @pointerup=${clearLongPress}
    @pointercancel=${clearLongPress}
    @pointerleave=${clearLongPress}
    @contextmenu=${(ev: Event) => {
      if (canEnlarge) ev.preventDefault();
    }}
    @click=${(ev: Event) => {
      if (consumeLongPressClick(ev)) return;
      if (toggleable) toggle();
    }}
    @keydown=${(e: KeyboardEvent) => {
      if (!toggleable || e.target !== e.currentTarget) return;
      if (e.key === "Enter" || e.key === " ") toggle();
    }}
  >
    ${inner} ${pencil}
  </div>`;
}

export function accentFor(p: UserProfile | null): string {
  const color = p?.visuals?.profileColor ?? "";
  return /^#[0-9a-f]{6}$/i.test(color) ? color : DEFAULT_ACCENT;
}

function safeUrl(url: string | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  return trimmed.replace(/['"()\\]/g, "");
}

function safeColor(value?: string | null): string | null {
  const raw = (value ?? "").trim();
  if (!raw) return null;
  return /^(#[0-9a-f]{3,8}|(?:rgba?|hsla?)\([\d.%\s,/-]+\))$/i.test(raw)
    ? raw
    : null;
}

function imageStyle(url: string, mode: string, color: string | null): string {
  const size =
    mode === "fit"
      ? "contain"
      : mode === "stretch"
        ? "100% 100%"
        : mode === "center" || mode === "tile"
          ? "auto"
          : "cover";
  const repeat = mode === "tile" ? "repeat" : "no-repeat";
  const position = mode === "tile" ? "top left" : "center";
  return `background-image:url('${url}');background-size:${size};background-repeat:${repeat};background-position:${position};${color ? `background-color:${color};` : ""}`;
}

function heroStyle(v: UserVisuals, accent: string): string {
  const background = safeUrl(v.background);
  const bgColor = safeColor(v.backgroundColor);
  const banner = safeUrl(v.banner);
  if (background) return imageStyle(background, v.backgroundMode, bgColor);
  // A colour picked as the background beats the extension's banner: the PWA
  // hero is one strip, so the banner would otherwise hide it entirely.
  if (bgColor) return `background-color:${bgColor};`;
  if (banner)
    return imageStyle(banner, v.bannerMode, safeColor(v.bannerColor));
  return `background-color:color-mix(in oklab, ${accent} 18%, var(--color-base-200));background-image:linear-gradient(135deg, color-mix(in oklab, ${accent} 45%, transparent), transparent);`;
}
