import { html, render } from "lit-html";
import { unsafeHTML } from "lit-html/directives/unsafe-html.js";
import HOME_SVG from "./assets/home.svg?raw";
import USER_SVG from "./assets/user.svg?raw";
import USERS_SVG from "./assets/users.svg?raw";
import GEAR_SVG from "./assets/settings_gear.svg?raw";
import CLUSTERS_SVG from "./assets/clusters.svg?raw";

export type Tab =
  | "dashboard"
  | "profile"
  | "friends"
  | "students"
  | "clusters"
  | "settings";

interface TabDef {
  id: Tab;
  label: string;
  icon: string;
}

const TABS: TabDef[] = [
  { id: "dashboard", label: "Home", icon: HOME_SVG },
  { id: "profile", label: "Profile", icon: USER_SVG },
  { id: "clusters", label: "Campus", icon: CLUSTERS_SVG },
  { id: "friends", label: "Friends", icon: USERS_SVG },
  { id: "settings", label: "Settings", icon: GEAR_SVG },
];

const hidden = new Set<Tab>();

export function setTabHidden(tab: Tab, isHidden: boolean): void {
  if (isHidden) hidden.add(tab);
  else hidden.delete(tab);
}

export function isTabHidden(tab: Tab): boolean {
  return hidden.has(tab);
}

export function currentTab(): Tab {
  const hash = location.hash.replace(/^#\/?/, "").split("?")[0];
  if (
    hash === "dashboard" ||
    hash === "profile" ||
    hash === "friends" ||
    hash === "students" ||
    hash === "clusters" ||
    hash === "settings"
  ) {
    return hash as Tab;
  }
  return "dashboard";
}

const USER_ROUTE = /^\/?u\/([a-z0-9_-]{1,32})$/i;

/** Login of the user profile view (`#/u/<login>`), or null on a tab route. */
export function userLoginFromHash(): string | null {
  const match = USER_ROUTE.exec(location.hash.replace(/^#/, ""));
  return match ? match[1].toLowerCase() : null;
}

const PROJECT_ROUTE =
  /^\/?project\/([a-z0-9_-]{1,32})\/([a-z0-9._-]{1,128})$/i;

export interface ProjectRoute {
  login: string;
  slug: string;
}

/** Project detail route (`#/project/<login>/<slug>`), or null elsewhere. */
export function projectRouteFromHash(): ProjectRoute | null {
  const match = PROJECT_ROUTE.exec(location.hash.replace(/^#/, ""));
  if (!match) return null;
  return {
    login: match[1].toLowerCase(),
    slug: match[2].toLowerCase(),
  };
}

/** Hash href for a user's project detail page. */
export function projectHref(login: string, slug: string): string {
  return `#/project/${encodeURIComponent(login.trim().toLowerCase())}/${encodeURIComponent(
    slug.trim().toLowerCase(),
  )}`;
}

export function navigateToProject(login: string, slug: string): void {
  const normalizedLogin = login.trim().toLowerCase();
  const normalizedSlug = slug.trim().toLowerCase();
  if (!/^[a-z0-9_-]{1,32}$/.test(normalizedLogin)) return;
  if (!/^[a-z0-9._-]{1,128}$/.test(normalizedSlug)) return;
  const target = projectHref(normalizedLogin, normalizedSlug);
  if (location.hash === target) return;
  location.hash = target.slice(1);
  routeRenderer();
}

type RouteRenderer = () => void;
let routeRenderer: RouteRenderer = () => {};

/** main.ts registers its render pipeline so navigate() can trigger a render. */
export function setRouteRenderer(fn: RouteRenderer): void {
  routeRenderer = fn;
}

/** Pushes a user profile route; back/forward are handled by the browser. */
export function navigateToUser(login: string): void {
  const normalized = login.trim().toLowerCase();
  if (!normalized || !/^[a-z0-9_-]{1,32}$/.test(normalized)) return;
  const target = `#/u/${normalized}`;
  if (location.hash === target) return;
  location.hash = target.slice(1);
  routeRenderer();
}

export function navigate(tab: Tab): void {
  if (location.hash === `#/${tab}`) return;
  location.hash = `/${tab}`;
  routeRenderer();
}

/** Opens the Clusters tab focused on a seat (like the extension's map dialog). */
export function navigateToSeat(seat: string): void {
  const normalized = seat.trim().toLowerCase();
  if (!/^[a-z0-9_-]{1,64}$/.test(normalized)) return;
  const target = `/clusters?seat=${encodeURIComponent(normalized)}`;
  if (location.hash === `#${target}`) {
    routeRenderer();
    return;
  }
  location.hash = target;
  routeRenderer();
}

const icon24 = (raw: string) =>
  unsafeHTML(raw.replace("<svg", '<svg width="24" height="24"'));

const app = () => document.getElementById("app")!;

export function renderShell(
  active: Tab | null,
  body: unknown,
  bottomBar?: unknown,
): void {
  const padBottom = bottomBar
    ? "calc(7.75rem + env(safe-area-inset-bottom))"
    : "calc(4rem + env(safe-area-inset-bottom))";
  render(
    html`
      <div class="flex flex-1 flex-col">
        <header
          class="sticky top-0 z-[60] bg-base-100"
          style="padding-top: env(safe-area-inset-top);"
        ></header>
        <main class="flex-1 px-4 pt-4" style="padding-bottom:${padBottom}">
          ${body}
        </main>
        <div id="ft-bottom" class="fixed bottom-0 left-0 right-0 z-20">
          ${bottomBar ?? ""}
          <nav
            class="dock dock-md bg-base-100 border-t border-base-300"
            style="padding-bottom: env(safe-area-inset-bottom);"
          >
            ${TABS.filter((t) => !hidden.has(t.id)).map(
              (t) => html`
                <button
                  class="${active === t.id ? "dock-active" : ""}"
                  @click=${() => navigate(t.id)}
                >
                  ${icon24(t.icon)}
                  <span class="dock-label text-xs font-medium">${t.label}</span>
                </button>
              `,
            )}
          </nav>
        </div>
      </div>
    `,
    app(),
  );

  // Reserve exactly the height of whatever sits at the bottom (dock + optional
  // sub-tab bar / delete bar), so the last card never hides behind it.
  const bottom = document.getElementById("ft-bottom");
  const main = app().querySelector<HTMLElement>("main");
  if (bottom && main) {
    const h = Math.ceil(bottom.getBoundingClientRect().height);
    if (h > 0) {
      main.style.paddingBottom = `${h}px`;
      document.documentElement.style.setProperty("--ft-bottom-h", `${h}px`);
    }
  }
}

export function redirectToDashboard(): void {
  location.hash = "/dashboard";
}

export function renderScreen(content: unknown): void {
  render(content, app());
}
