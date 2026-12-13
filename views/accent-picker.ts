import { html, type TemplateResult } from "lit-html";
import { ACCENT_DEFAULT, ACCENT_PRESETS } from "../lib/accent.ts";

export interface AccentPickerOptions {
  /** The custom accent currently applied, or null when following the theme. */
  current: string | null;
  /** CSS colour of the theme's own accent (the "default" swatch). */
  defaultColor: string;
  disabled?: boolean;
  onSelect: (color: string | null) => void;
}

/**
 * The accent swatches, shared by the Home edit-mode card and Settings → Theme.
 * The first swatch is the theme's own accent, captioned "default" (`null`);
 * the last one opens the native colour picker for a custom value.
 */
export function accentPicker({
  current,
  defaultColor,
  disabled = false,
  onSelect,
}: AccentPickerOptions): TemplateResult {
  const value = current?.trim().toLowerCase() ?? null;
  const isPreset =
    value !== null &&
    ACCENT_PRESETS.some((color) => color.toLowerCase() === value);
  return html`<div class="flex flex-wrap items-start justify-center gap-2.5">
    <div class="flex flex-col items-center gap-1.5">
      <button
        type="button"
        class="size-8 rounded-full border ${value === null
          ? "border-primary ring-2 ring-primary ring-offset-2 ring-offset-base-100"
          : "border-base-300"}"
        style="background-color:${defaultColor}"
        aria-label="Default colour (follows the theme)"
        aria-pressed=${value === null}
        title="Default · follows the theme"
        ?disabled=${disabled}
        @click=${() => onSelect(null)}
      ></button>
      <span class="text-[9px] font-semibold uppercase leading-none opacity-50"
        >default</span
      >
    </div>
    ${ACCENT_PRESETS.map((color) => {
      const selected = color.toLowerCase() === value;
      return html`<div class="flex flex-col items-center gap-1">
        <button
          type="button"
          class="size-8 rounded-full border ${selected
            ? "border-primary ring-2 ring-primary ring-offset-2 ring-offset-base-100"
            : "border-base-300"}"
          style="background-color:${color}"
          aria-label="Use ${color}"
          aria-pressed=${selected}
          title=${color}
          ?disabled=${disabled}
          @click=${() => onSelect(color)}
        ></button>
      </div>`;
    })}
    <div class="flex flex-col items-center gap-1.5">
      <label
        class="relative size-8 cursor-pointer rounded-full border ${current !==
          null && !isPreset
          ? "border-primary ring-2 ring-primary ring-offset-2 ring-offset-base-100"
          : "border-base-300"}"
        style="background-color:${current ?? defaultColor}"
        title="Custom colour"
      >
        <input
          type="color"
          class="absolute inset-0 size-full cursor-pointer opacity-0"
          aria-label="Custom accent colour"
          .value=${current ?? ACCENT_DEFAULT}
          ?disabled=${disabled}
          @change=${(e: Event) =>
            onSelect((e.target as HTMLInputElement).value)}
        />
      </label>
      <span class="text-[9px] font-semibold uppercase leading-none opacity-50"
        >custom</span
      >
    </div>
  </div>`;
}
