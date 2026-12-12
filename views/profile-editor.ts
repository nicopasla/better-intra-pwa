import { html, render } from "lit-html";
import { unsafeHTML } from "lit-html/directives/unsafe-html.js";
import type { UserProfile } from "../data.ts";
import { updateBlob, uploadProfileImage } from "../data.ts";
import { lockScroll, unlockScroll } from "../lib/scroll-lock.ts";
import { mockMode } from "../mock.ts";
import X_SVG from "../assets/x.svg?raw";

/** Default accent, matching the extension's 42 blue-green. */
export const PROFILE_ACCENT_DEFAULT = "#00BABC";

export type ProfileEditTarget = "avatar" | "background";

/** Cloud settings keys for the profile visuals; the worker merges the patch. */
export interface ProfileVisualPatch {
  [key: string]: unknown;
  PROFILE_IMAGE_URL?: string;
  PROFILE_BACKGROUND_URL?: string;
  PROFILE_BACKGROUND_MODE?: string;
  PROFILE_BACKGROUND_COLOR?: string;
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

export const PROFILE_ACCENT_PRESETS = [
  PROFILE_ACCENT_DEFAULT,
  "#4352FF",
  "#A855F7",
  "#EC4899",
  "#F59E0B",
  "#22C55E",
];

const IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
];

const MAX_IMAGE_BYTES = 7 * 1024 * 1024;

type BackgroundKind = "image" | "color" | "none";

interface EditorState {
  avatar: string;
  backgroundKind: BackgroundKind;
  background: string;
  backgroundMode: string;
  backgroundColor: string;
  accent: string;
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
  const accent = hex6(v.profileColor, PROFILE_ACCENT_DEFAULT);
  const state: EditorState = {
    avatar: v.customAvatar ?? "",
    backgroundKind: v.background
      ? "image"
      : v.backgroundColor
        ? "color"
        : "none",
    background: v.background ?? "",
    backgroundMode: v.backgroundMode || "fill",
    backgroundColor: hex6(v.backgroundColor, accent),
    accent,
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
      return { PROFILE_IMAGE_URL: state.avatar.trim() };
    }
    return {
      PROFILE_BACKGROUND_URL:
        state.backgroundKind === "image" ? state.background.trim() : "",
      PROFILE_BACKGROUND_MODE: state.backgroundMode,
      PROFILE_BACKGROUND_COLOR:
        state.backgroundKind === "color"
          ? hex6(state.backgroundColor, state.accent)
          : "",
    };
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

  const pictureSection = () => html`
    <section class="rounded-box border border-base-300 p-3">
      <div class="mb-2 flex items-center justify-between gap-2">
        <span class="text-sm font-semibold uppercase tracking-wide opacity-60"
          >Profile picture</span
        >
        <button
          type="button"
          class="btn btn-ghost btn-xs shrink-0"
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
    </section>
  `;

  const backgroundSection = () => html`
    <section class="rounded-box border border-base-300 p-3">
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
            <div class="join mt-3 w-full">
              ${BACKGROUND_MODES.map(
                ([value, label]) => html`<input
                  type="radio"
                  name="ft-profile-bg-mode"
                  class="btn join-item flex-1"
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
    </section>
  `;

  const draw = () => {
    const busy = state.saving || Boolean(state.uploading);
    const avatarPreview =
      safeHttpUrl(state.avatar) ??
      safeHttpUrl(profile.avatarUrl) ??
      (mockMode ? safeHttpUrl(profile.avatar) : null);
    render(
      html`
        <div
          class="bg-base-100 text-base-content flex max-h-[88vh] flex-col overflow-hidden rounded-2xl shadow-2xl"
        >
          <div
            class="flex items-center justify-between gap-3 border-b border-base-300 px-4 py-3"
          >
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
                  class="-mt-8 size-16 shrink-0 overflow-hidden rounded-full ring-4 ring-base-100 ${avatarPreview
                    ? ""
                    : "bg-base-300 flex items-center justify-center text-xl font-bold"}"
                  style="${avatarPreview
                    ? `background-image:url('${avatarPreview}');background-size:cover;background-position:center;`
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
}
