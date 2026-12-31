import { html, render } from "lit-html";
import { unsafeHTML } from "lit-html/directives/unsafe-html.js";
import X_SVG from "../../assets/x.svg?raw";
import { lockScroll, unlockScroll } from "../../lib/scroll-lock.ts";
import {
  addFriend,
  clearFriendsCache,
  fetchFriendsData,
  isFriend,
  removeFriend,
  type FriendData,
} from "./friends.ts";

const DIALOG_ID = "ft-add-friend-dialog";

/** Opens the add-friend dialog and calls `onAdded` once the login is verified. */
export function openAddFriendDialog(
  onAdded: (friend: FriendData) => void,
): void {
  const previous = document.getElementById(DIALOG_ID);
  if (previous instanceof HTMLDialogElement) {
    if (previous.open) previous.close();
    previous.remove();
  }

  const dialog = document.createElement("dialog");
  dialog.id = DIALOG_ID;
  dialog.className = "bg-transparent backdrop:bg-black/50";
  dialog.style.cssText =
    "margin:auto;padding:0;border:none;outline:none;max-width:24rem;width:calc(100dvw - 2rem);";

  let input = "";
  let loading = false;
  let error = "";

  const close = () => {
    dialog.close();
    dialog.remove();
  };

  const submit = async () => {
    if (loading) return;
    const login = input.trim().toLowerCase();
    if (!login) {
      error = "Enter a login.";
      draw();
      return;
    }

    loading = true;
    error = "";
    draw();

    try {
      if (await isFriend(login)) {
        loading = false;
        error = "Already in your list.";
        draw();
        return;
      }

      await addFriend(login);
      const fresh = await fetchFriendsData([login]);
      if (fresh.length === 0) {
        await removeFriend(login);
        loading = false;
        error = "User not found.";
        draw();
        return;
      }

      await clearFriendsCache();
      onAdded(fresh[0]);
      close();
    } catch {
      loading = false;
      error = "Couldn't add this friend. Check your connection.";
      draw();
    }
  };

  const draw = () => {
    render(
      html`
        <div
          class="bg-base-100 text-base-content overflow-hidden rounded-2xl shadow-2xl"
        >
          <div
            class="flex items-center justify-between gap-3 border-b border-base-300 px-4 py-3"
          >
            <div class="font-bold leading-snug">Add friend</div>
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
          <form
            class="flex flex-col gap-3 px-4 py-4"
            @submit=${(ev: Event) => {
              ev.preventDefault();
              void submit();
            }}
          >
            <label class="flex flex-col gap-1 text-sm font-semibold">
              Login
              <input
                type="text"
                class="input input-bordered w-full"
                placeholder="Login"
                .value=${input}
                autocomplete="off"
                autocapitalize="none"
                autocorrect="off"
                spellcheck="false"
                ?disabled=${loading}
                @input=${(ev: Event) => {
                  input = (ev.target as HTMLInputElement).value;
                  if (error) {
                    error = "";
                    draw();
                  }
                }}
              />
            </label>
            ${error
              ? html`<p class="text-error text-sm">${error}</p>`
              : ""}
            <div class="flex justify-end gap-2">
              <button
                type="button"
                class="btn btn-ghost btn-sm"
                ?disabled=${loading}
                @click=${close}
              >
                Cancel
              </button>
              <button
                type="submit"
                class="btn btn-primary btn-sm font-bold ${loading
                  ? "loading"
                  : ""}"
                ?disabled=${loading || !input.trim()}
              >
                ${loading ? "" : "Add"}
              </button>
            </div>
          </form>
        </div>
      `,
      dialog,
    );
    if (!loading) {
      dialog.querySelector<HTMLInputElement>("input")?.focus();
    }
  };

  dialog.addEventListener("click", (ev) => {
    if (ev.target === dialog) close();
  });
  dialog.addEventListener("close", () => {
    unlockScroll();
    dialog.remove();
  });

  document.body.appendChild(dialog);
  lockScroll();
  dialog.showModal();
  draw();
}
