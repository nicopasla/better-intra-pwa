import { html, render } from "lit-html";
import { unsafeHTML } from "lit-html/directives/unsafe-html.js";
import type { UserProfile } from "../data.ts";
import { getBlob, updateBlob, uploadProfileImage } from "../data.ts";
import { ACCENT_DEFAULT } from "../lib/accent.ts";
import { lockScroll, unlockScroll } from "../lib/scroll-lock.ts";
import { mockMode } from "../mock.ts";
import X_SVG from "../assets/x.svg?raw";

export type ProfileEditTarget = "avatar" | "background";

/** Cloud settings keys for the profile visuals; the worker merges the patch. */
export interface ProfileVisualPatch {
  [key: string]: unknown;
  PROFILE_IMAGE_URL?: string;
  PROFILE_IMAGE_HISTORY?: string[];
  PROFILE_AVATAR_POSITION_X?: number;
  PROFILE_AVATAR_POSITION_Y?: number;
  PROFILE_AVATAR_SCALE?: number;
  PROFILE_BACKGROUND_URL?: string;
  PROFILE_BACKGROUND_MODE?: string;
  PROFILE_BACKGROUND_COLOR?: string;
  PROFILE_BACKGROUND_HISTORY?: string[];
  LOGTIME_CALENDAR_COLOR?: string;
  PROFILE_USE_CUSTOM_COLOR?: boolean;
}

export interface ProfileEditorOptions {
  profile: UserProfile;
  /** Which part of the hero the pencil edits. */
  target: ProfileEditTarget;
  /** Called after the cloud write succeeds, so the caller can repaint. */
  onSaved: (patch: ProfileVisualPatch) => void;
}

const DIALOG_ID = "ft-profile-editor";

const BACKGROUND_MODES = [
  ["fill", "Fill"],
  ["fit", "Fit"],
  ["stretch", "Stretch"],
  ["center", "Center"],
  ["tile", "Tile"],
] as const;

const IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
];

const MAX_IMAGE_BYTES = 7 * 1024 * 1024;
const HISTORY_LIMIT = 10;
const AVATAR_SCALE_MIN = 50;
const AVATAR_SCALE_MAX = 200;
const AVATAR_SCALE_STEP = 5;

type BackgroundKind = "image" | "color" | "none";

interface EditorState {
  avatar: string;
  avatarPosX: number;
  avatarPosY: number;
  avatarScale: number;
  backgroundKind: BackgroundKind;
  background: string;
  backgroundMode: string;
  backgroundColor: string;
  accent: string;
  /** Previously used URLs for the open target, newest first. */
  history: string[];
  uploading: "" | "avatar" | "background";
  saving: boolean;
  error: string;
}

const isHex6 = (value: string): boolean => /^#[0-9a-f]{6}$/i.test(value.trim());

/** Normalizes #rgb / #rrggbb and falls back to `fallback` for anything else. */
function hex6(value: string | null | undefined, fallback: string): string {
  const raw = (value ?? "").trim();
  if (isHex6(raw)) return raw;
  if (/^#[0-9a-f]{3}$/i.test(raw)) {
    return "#" + Array.from(raw.slice(1), (c) => c + c).join("");
  }
  return fallback;
}

function safeHttpUrl(value: string | null | undefined): string | null {
  const raw = (value ?? "").trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "http:" || url.protocol === "https:"
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

/** Valid, unique http(s) URLs from a cloud history array. */
function parseHistory(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    const url = safeHttpUrl(typeof item === "string" ? item : null);
    if (url && !out.includes(url)) out.push(url);
    if (out.length >= HISTORY_LIMIT) break;
  }
  return out;
}

/** Puts `url` first in the history (deduped, capped). */
function withUrl(history: string[], url: string | null): string[] {
  if (!url) return history;
  return [url, ...history.filter((item) => item !== url)].slice(
    0,
    HISTORY_LIMIT,
  );
}

const clampPercent = (value: number): number =>
  Math.round(Math.max(0, Math.min(100, value)));

function accentGradient(accent: string): string {
  return `background-color:color-mix(in oklab, ${accent} 18%, var(--color-base-200));background-image:linear-gradient(135deg, color-mix(in oklab, ${accent} 45%, transparent), transparent);`;
}

/** Mirrors the hero's background rules so the preview matches Home. */
function backgroundStyle(state: EditorState, banner: string | null): string {
  if (state.backgroundKind === "image") {
    const url = safeHttpUrl(state.background);
    if (url) {
      const size =
        state.backgroundMode === "fit"
          ? "contain"
          : state.backgroundMode === "stretch"
            ? "100% 100%"
            : state.backgroundMode === "center" ||
                state.backgroundMode === "tile"
              ? "auto"
              : "cover";
      const repeat = state.backgroundMode === "tile" ? "repeat" : "no-repeat";
      const position = state.backgroundMode === "tile" ? "top left" : "center";
      return `background-image:url('${url}');background-size:${size};background-repeat:${repeat};background-position:${position};`;
    }
  } else if (state.backgroundKind === "color") {
    return `background-color:${hex6(state.backgroundColor, state.accent)};`;
  }
  // No background image/colour: the extension's banner still fills the strip.
  const fallback = safeHttpUrl(banner);
  if (fallback) {
    return `background-image:url('${fallback}');background-size:cover;background-repeat:no-repeat;background-position:center;`;
  }
  return accentGradient(state.accent);
}

function friendlySaveError(error: unknown): string {
  const message = (error as Error | null)?.message ?? "";
  if (message === "conflict")
    return "Your settings changed elsewhere. Close and reopen to try again.";
  if (message === "not_authenticated")
    return "Sign in again to save your profile.";
  if (message === "HTTP 401") return "Session expired. Sign in again.";
  if (message.includes("too large")) return "Image too large (max 7 MB).";
  return "Couldn't save. Check your connection and try again.";
}

/** Patches the cloud blob, retrying once when another device wrote first. */
export async function saveProfileSettings(
  patch: ProfileVisualPatch,
): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      await updateBlob(patch);
      return;
    } catch (error) {
      if (attempt === 0 && (error as Error | null)?.message === "conflict") {
        continue;
      }
      throw error;
    }
  }
}

/**
 * Generic editor sheet, opened with a target: the avatar pencil edits the
 * profile picture, the background pencil edits the background (the accent
 * colour lives in the Home edit-mode card).
 */
export function openProfileEditor(options: ProfileEditorOptions): void {
  const previous = document.getElementById(DIALOG_ID);
  if (previous instanceof HTMLDialogElement) {
    if (previous.open) previous.close();
    previous.remove();
  }

  const { profile, target } = options;
  const v = profile.visuals;
  const accent = hex6(v.profileColor, ACCENT_DEFAULT);
  const state: EditorState = {
    avatar: v.customAvatar ?? "",
    avatarPosX: typeof v.avatarPosX === "number" ? v.avatarPosX : 50,
    avatarPosY: typeof v.avatarPosY === "number" ? v.avatarPosY : 50,
    avatarScale:
      typeof v.avatarScale === "number"
        ? Math.max(
            AVATAR_SCALE_MIN,
            Math.min(AVATAR_SCALE_MAX, v.avatarScale),
          )
        : 100,
    backgroundKind: v.background
      ? "image"
      : v.backgroundColor
        ? "color"
        : "none",
    background: v.background ?? "",
    backgroundMode: v.backgroundMode || "fill",
    backgroundColor: hex6(v.backgroundColor, accent),
    accent,
    history: [],
    uploading: "",
    saving: false,
    error: "",
  };

  const dialog = document.createElement("dialog");
  dialog.id = DIALOG_ID;
  dialog.className = "bg-transparent backdrop:bg-black/50";
  dialog.style.cssText =
    "margin:auto;padding:0;border:none;outline:none;max-width:32rem;width:calc(100dvw - 2rem);";

  let scrollLocked = false;

  const close = () => {
    if (dialog.open) dialog.close();
    else dialog.remove();
  };

  const update = (changes: Partial<EditorState>) => {
    Object.assign(state, changes);
    draw();
  };

  const historyKey =
    target === "avatar"
      ? "PROFILE_IMAGE_HISTORY"
      : "PROFILE_BACKGROUND_HISTORY";

  const currentUrl = (): string | null =>
    safeHttpUrl(target === "avatar" ? state.avatar : state.background);

  let historyLoaded = false;
  const loadHistory = async (): Promise<void> => {
    try {
      const blob = await getBlob();
      const settings = blob.settings as Record<string, unknown>;
      const merged = withUrl(parseHistory(settings[historyKey]), currentUrl());
      if (historyLoaded || !dialog.isConnected) return;
      historyLoaded = true;
      update({ history: merged });
    } catch {
      historyLoaded = true;
    }
  };

  let dragging: {
    x: number;
    y: number;
    posX: number;
    posY: number;
    scale: number;
    size: number;
  } | null = null;

  const startDrag = (event: PointerEvent): void => {
    if (!safeHttpUrl(state.avatar)) return;
    const el = event.currentTarget as HTMLElement;
    event.preventDefault();
    el.setPointerCapture?.(event.pointerId);
    dragging = {
      x: event.clientX,
      y: event.clientY,
      posX: state.avatarPosX,
      posY: state.avatarPosY,
      scale: state.avatarScale,
      size: el.clientWidth || 1,
    };
  };

  const applyAvatarStyle = (): void => {
    const position = `${state.avatarPosX}% ${state.avatarPosY}%`;
    const size = `${state.avatarScale}%`;
    for (const id of ["ft-avatar-editor-preview", "ft-avatar-hero-preview"]) {
      const el = dialog.querySelector<HTMLElement>(`#${id}`);
      if (!el) continue;
      el.style.backgroundPosition = position;
      el.style.backgroundSize = size;
    }
    const value = dialog.querySelector<HTMLElement>("#ft-avatar-scale-value");
    if (value) value.textContent = `${state.avatarScale}%`;
    const zoomOut =
      dialog.querySelector<HTMLButtonElement>("#ft-avatar-zoom-out");
    if (zoomOut) zoomOut.disabled = state.avatarScale <= AVATAR_SCALE_MIN;
    const zoomIn =
      dialog.querySelector<HTMLButtonElement>("#ft-avatar-zoom-in");
    if (zoomIn) zoomIn.disabled = state.avatarScale >= AVATAR_SCALE_MAX;
  };

  let dragFrame = 0;
  const scheduleAvatarPosition = (): void => {
    if (dragFrame) return;
    dragFrame = requestAnimationFrame(() => {
      dragFrame = 0;
      applyAvatarStyle();
    });
  };

  const moveDrag = (event: PointerEvent): void => {
    if (!dragging) return;
    event.preventDefault();
    const sign = dragging.scale < 100 ? 1 : -1;
    const speed = 10000 / dragging.scale;
    const dx = ((event.clientX - dragging.x) / dragging.size) * speed;
    const dy = ((event.clientY - dragging.y) / dragging.size) * speed;
    state.avatarPosX = clampPercent(dragging.posX + sign * dx);
    state.avatarPosY = clampPercent(dragging.posY + sign * dy);
    // Move only the background position: re-rendering the whole sheet on every
    // pointermove makes iOS flash the image.
    scheduleAvatarPosition();
  };

  const endDrag = (event: PointerEvent): void => {
    dragging = null;
    if (dragFrame) {
      cancelAnimationFrame(dragFrame);
      dragFrame = 0;
    }
    applyAvatarStyle();
    const el = event.currentTarget as HTMLElement;
    if (el.hasPointerCapture?.(event.pointerId)) {
      el.releasePointerCapture(event.pointerId);
    }
  };

  const zoomAvatar = (delta: number): void => {
    state.avatarScale = Math.max(
      AVATAR_SCALE_MIN,
      Math.min(AVATAR_SCALE_MAX, state.avatarScale + delta),
    );
    // Update the image in place; a full re-render flashes on iOS.
    applyAvatarStyle();
  };

  const centerAvatar = (): void => {
    state.avatarPosX = 50;
    state.avatarPosY = 50;
    // Position was only updated on the element while dragging, so write it
    // directly; a lit re-render would compare equal to its stale template.
    applyAvatarStyle();
  };

  const pickHistory = (url: string): void => {
    if (target === "avatar") update({ avatar: url });
    else update({ background: url, backgroundKind: "image" });
  };

  const historyRow = () => {
    if (state.history.length === 0) return "";
    return html`<div class="mt-2 flex flex-wrap items-center gap-1.5">
      ${state.history.map(
        (url) => html`<button
          type="button"
          class="size-8 shrink-0 rounded-lg border border-base-300 bg-cover bg-center"
          style="background-image:url('${url}');background-size:cover;background-position:center;"
          title=${url}
          aria-label="Use ${url}"
          @click=${() => pickHistory(url)}
        ></button>`,
      )}
      <button
        type="button"
        class="size-8 shrink-0 rounded-lg border border-base-300 text-xs font-bold opacity-50 hover:opacity-100"
        title="Clear history"
        aria-label="Clear image history"
        @click=${() => {
          if (!confirm("Clear the link history?")) return;
          update({ history: [] });
        }}
      >
        ✕
      </button>
    </div>`;
  };

  const upload = async (
    event: Event,
    kind: "avatar" | "background",
  ): Promise<void> => {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    if (!IMAGE_TYPES.includes(file.type)) {
      update({ error: "Use a JPEG, PNG, WebP, GIF or AVIF image." });
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      update({ error: "Image too large (max 7 MB)." });
      return;
    }
    update({ uploading: kind, error: "" });
    try {
      const url = await uploadProfileImage(file);
      if (kind === "avatar") update({ avatar: url, uploading: "" });
      else
        update({
          background: url,
          backgroundKind: "image",
          uploading: "",
        });
    } catch (error) {
      update({ uploading: "", error: friendlySaveError(error) });
    }
  };

  /** Builds only the patch for the open target. */
  const buildPatch = (): ProfileVisualPatch => {
    if (target === "avatar") {
      const avatar = state.avatar.trim();
      const patch: ProfileVisualPatch = {
        PROFILE_IMAGE_URL: avatar,
        PROFILE_AVATAR_POSITION_X: state.avatarPosX,
        PROFILE_AVATAR_POSITION_Y: state.avatarPosY,
        PROFILE_AVATAR_SCALE: state.avatarScale,
      };
      if (avatar) {
        patch.PROFILE_IMAGE_HISTORY = withUrl(
          state.history,
          safeHttpUrl(avatar),
        );
      }
      return patch;
    }
    const background =
      state.backgroundKind === "image" ? state.background.trim() : "";
    const patch: ProfileVisualPatch = {
      PROFILE_BACKGROUND_URL: background,
      PROFILE_BACKGROUND_MODE: state.backgroundMode,
      PROFILE_BACKGROUND_COLOR:
        state.backgroundKind === "color"
          ? hex6(state.backgroundColor, state.accent)
          : "",
    };
    if (background) {
      patch.PROFILE_BACKGROUND_HISTORY = withUrl(
        state.history,
        safeHttpUrl(background),
      );
    }
    return patch;
  };

  const validate = (): string => {
    if (target === "avatar") {
      const avatar = state.avatar.trim();
      return avatar && !safeHttpUrl(avatar)
        ? "The picture URL must be a valid http(s) link."
        : "";
    }
    const background = state.background.trim();
    return state.backgroundKind === "image" &&
      background &&
      !safeHttpUrl(background)
      ? "The background URL must be a valid http(s) link."
      : "";
  };

  const save = async (): Promise<void> => {
    if (state.saving || state.uploading) return;
    const invalid = validate();
    if (invalid) {
      update({ error: invalid });
      return;
    }
    update({ saving: true, error: "" });
    try {
      await saveProfileSettings(buildPatch());
      options.onSaved(buildPatch());
      close();
    } catch (error) {
      update({ saving: false, error: friendlySaveError(error) });
    }
  };

  const pictureSection = () => {
    const custom = safeHttpUrl(state.avatar);
    const shape =
      profile.visuals.avatarShape === "square" ? "0" : "9999px";
    return html`
      <div class="flex flex-col gap-2">
        <div class="mb-2 flex items-center justify-between gap-2">
          <span class="text-sm font-semibold uppercase tracking-wide opacity-60"
            >Profile picture</span
          >
          <button
            type="button"
            class="btn btn-outline btn-xs shrink-0"
            ?disabled=${state.saving || Boolean(state.uploading) || !state.avatar}
            @click=${() => update({ avatar: "" })}
          >
            Use 42 photo
          </button>
        </div>
        <div class="flex gap-2">
          <input
            type="url"
            class="input input-bordered min-w-0 flex-1"
            placeholder="https://example.com/photo.png"
            .value=${state.avatar}
            @input=${(e: Event) =>
              update({ avatar: (e.target as HTMLInputElement).value })}
          />
          <label
            class="btn btn-outline shrink-0 ${state.saving || state.uploading
              ? "pointer-events-none opacity-50"
              : ""}"
          >
            ${state.uploading === "avatar"
              ? html`<span class="loading loading-spinner loading-xs"></span>`
              : "Upload"}
            <input
              type="file"
              class="hidden"
              accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
              @change=${(e: Event) => void upload(e, "avatar")}
            />
          </label>
        </div>
        ${custom
          ? html`<div class="mt-3 flex flex-col items-center gap-2">
              <div
                id="ft-avatar-editor-preview"
                class="relative size-40 shrink-0 overflow-hidden border-2 border-base-300"
                style="border-radius:${shape};background-image:url('${custom}');background-size:${state.avatarScale}%;background-position:${state.avatarPosX}% ${state.avatarPosY}%;background-repeat:no-repeat;background-color:${profile
                  .visuals.avatarBg || "transparent"};touch-action:none;cursor:grab;"
                @pointerdown=${startDrag}
                @pointermove=${moveDrag}
                @pointerup=${endDrag}
                @pointercancel=${endDrag}
              ></div>
              <div class="flex w-full items-center justify-center gap-2">
                <div class="join w-40">
                  <button
                    id="ft-avatar-zoom-out"
                    type="button"
                    class="btn btn-sm join-item flex-1"
                    aria-label="Zoom out"
                    ?disabled=${state.avatarScale <= AVATAR_SCALE_MIN}
                    @click=${() => zoomAvatar(-AVATAR_SCALE_STEP)}
                  >
                    −
                  </button>
                  <div
                    id="ft-avatar-scale-value"
                    class="btn btn-sm join-item pointer-events-none flex-1 font-mono"
                    aria-live="polite"
                  >
                    ${state.avatarScale}%
                  </div>
                  <button
                    id="ft-avatar-zoom-in"
                    type="button"
                    class="btn btn-sm join-item flex-1"
                    aria-label="Zoom in"
                    ?disabled=${state.avatarScale >= AVATAR_SCALE_MAX}
                    @click=${() => zoomAvatar(AVATAR_SCALE_STEP)}
                  >
                    +
                  </button>
                </div>
                <button
                  type="button"
                  class="btn btn-outline btn-sm shrink-0"
                  @click=${centerAvatar}
                >
                  Center
                </button>
              </div>
              <p class="text-[11px] opacity-50">
                Drag the picture to reposition it.
              </p>
            </div>`
          : ""}
      </div>
    `;
  };

  const backgroundSection = () => html`
    <div class="flex flex-col gap-2">
      <div class="mb-2 text-sm font-semibold uppercase tracking-wide opacity-60">
        Background
      </div>
      <div class="join w-full">
        ${(
          [
            ["image", "Image"],
            ["color", "Color"],
            ["none", "None"],
          ] as const
        ).map(
          ([value, label]) => html`<input
            type="radio"
            name="ft-profile-bg-kind"
            class="btn join-item flex-1"
            aria-label="${label}"
            .checked=${state.backgroundKind === value}
            @change=${() => update({ backgroundKind: value })}
          />`,
        )}
      </div>

      ${state.backgroundKind === "image"
        ? html`
            <div class="mt-3 flex gap-2">
              <input
                type="url"
                class="input input-bordered min-w-0 flex-1"
                placeholder="https://example.com/background.png"
                .value=${state.background}
                @input=${(e: Event) =>
                  update({
                    background: (e.target as HTMLInputElement).value,
                  })}
              />
              <label
                class="btn btn-outline shrink-0 ${state.saving || state.uploading
                  ? "pointer-events-none opacity-50"
                  : ""}"
              >
                ${state.uploading === "background"
                  ? html`<span
                      class="loading loading-spinner loading-xs"
                    ></span>`
                  : "Upload"}
                <input
                  type="file"
                  class="hidden"
                  accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                  @change=${(e: Event) => void upload(e, "background")}
                />
              </label>
            </div>
            <div class="join mt-3 w-full overflow-hidden">
              ${BACKGROUND_MODES.map(
                ([value, label]) => html`<input
                  type="radio"
                  name="ft-profile-bg-mode"
                  class="btn btn-sm join-item min-w-0 flex-1 px-2 text-xs"
                  aria-label="${label}"
                  .checked=${state.backgroundMode === value}
                  @change=${() => update({ backgroundMode: value })}
                />`,
              )}
            </div>
          `
        : state.backgroundKind === "color"
          ? html`
              <div class="mt-3 flex items-center gap-2">
                <input
                  type="color"
                  class="h-10 w-14 shrink-0 rounded-lg border border-base-300 p-1"
                  .value=${hex6(state.backgroundColor, state.accent)}
                  @input=${(e: Event) =>
                    update({
                      backgroundColor: (e.target as HTMLInputElement).value,
                    })}
                />
                <span class="text-sm tabular-nums opacity-70"
                  >${hex6(
                    state.backgroundColor,
                    state.accent,
                  ).toUpperCase()}</span
                >
              </div>
            `
          : html`<p class="mt-3 text-xs opacity-60">
              The accent colour is used when no background is set.
            </p>`}
    </div>
  `;

  const draw = () => {
    const busy = state.saving || Boolean(state.uploading);
    const custom = safeHttpUrl(state.avatar);
    const avatarPreview =
      custom ??
      safeHttpUrl(profile.avatarUrl) ??
      (mockMode ? safeHttpUrl(profile.avatar) : null);
    render(
      html`
        <div
          class="bg-base-100 text-base-content flex max-h-[88vh] flex-col overflow-hidden rounded-2xl shadow-2xl"
        >
          <div class="flex items-center justify-between gap-3 px-4 py-3">
            <div class="min-w-0">
              <div class="truncate font-bold">
                ${target === "avatar" ? "Profile picture" : "Background"}
              </div>
              <div class="truncate text-xs opacity-60">
                ${profile.login} · synced with the extension
              </div>
            </div>
            <button
              type="button"
              class="btn btn-ghost btn-sm shrink-0"
              aria-label="Close"
              @click=${close}
            >
              ${unsafeHTML(
                X_SVG.replace("<svg", '<svg width="18" height="18"'),
              )}
            </button>
          </div>

          <div
            class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4"
          >
            <div class="overflow-hidden rounded-xl border border-base-300">
              <div class="h-24 w-full" style="${backgroundStyle(
                state,
                profile.visuals.banner,
              )}"></div>
              <div class="flex items-end gap-3 px-3 pb-3">
                <div
                  id="ft-avatar-hero-preview"
                  class="-mt-8 size-16 shrink-0 overflow-hidden rounded-full ring-4 ring-base-100 ${avatarPreview
                    ? ""
                    : "bg-base-300 flex items-center justify-center text-xl font-bold"}"
                  style="${avatarPreview
                    ? `background-image:url('${avatarPreview}');background-size:${custom
                        ? `${state.avatarScale}%`
                        : "cover"};background-position:${custom
                        ? `${state.avatarPosX}% ${state.avatarPosY}%`
                        : "center"};`
                    : ""}"
                >
                  ${avatarPreview
                    ? ""
                    : (profile.login || "?").trim().charAt(0).toUpperCase()}
                </div>
                <div class="min-w-0 pb-1">
                  <div class="truncate text-sm font-semibold">
                    ${profile.displayName}
                  </div>
                  <div class="truncate text-xs opacity-60">Preview</div>
                </div>
              </div>
            </div>

            ${target === "avatar" ? pictureSection() : backgroundSection()}

            ${state.error
              ? html`<div class="alert alert-error alert-soft py-2 text-sm">
                  ${state.error}
                </div>`
              : ""}
            ${state.history.length > 0
              ? html`<details
                  class="collapse collapse-arrow rounded-box border border-base-300"
                >
                  <summary class="collapse-title text-sm font-medium">
                    Link history
                  </summary>
                  <div class="collapse-content">${historyRow()}</div>
                </details>`
              : ""}
          </div>

          <div
            class="flex items-center gap-2 border-t border-base-300 px-4 py-3"
          >
            <button
              type="button"
              class="btn btn-ghost flex-1"
              ?disabled=${state.saving}
              @click=${close}
            >
              Cancel
            </button>
            <button
              type="button"
              class="btn btn-primary flex-1 gap-2"
              ?disabled=${busy}
              @click=${() => void save()}
            >
              ${state.saving
                ? html`<span
                    class="loading loading-spinner loading-xs"
                  ></span>`
                : "Save"}
            </button>
          </div>
        </div>
      `,
      dialog,
    );
  };

  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) close();
  });
  dialog.addEventListener("close", () => {
    if (scrollLocked) {
      scrollLocked = false;
      unlockScroll();
    }
    dialog.remove();
  });

  document.body.appendChild(dialog);
  scrollLocked = true;
  lockScroll();
  dialog.showModal();
  draw();
  void loadHistory();
}
