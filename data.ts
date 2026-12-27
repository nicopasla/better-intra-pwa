import { getSession, workerFetch } from "./api.ts";
import { BELGIUM_CAMPUS } from "./lib/campus.ts";
import { mock, mockMode, mockTransitBoard } from "./mock.ts";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface MeCursus {
  name: string | null;
  slug: string | null;
  kind: string | null;
  beginAt: string | null;
  endAt: string | null;
}

export interface MeProject {
  id: number | null;
  name: string;
  slug: string | null;
  occurrence: number;
}

export interface MeRecentProject extends MeProject {
  finalMark: number | null;
  validated: boolean;
  markedAt: string | null;
  outstanding: number;
}

export interface MeProjects {
  total: number;
  validated: number;
  failed: number;
  inProgress: number;
  active: MeProject[];
  recent: MeRecentProject[];
}

export interface MeAchievement {
  name: string;
  description: string;
  tier: string | null;
  kind: string | null;
  nbrOfSuccess: number | null;
  image: string | null;
  /** Signed proxy URL for the icon; preferred over `image`. */
  imageUrl?: string | null;
}

export interface UserGroup {
  name: string;
  /** 42's own group colour, when it has one. */
  color: string | null;
}

/** Admin-granted badge from D1 (`custom_badges`), shown next to role badges. */
export interface CustomBadge {
  id: string;
  label: string;
  color: string | null;
  icon: string | null;
  tooltip: string | null;
}

export interface Me {
  login: string;
  displayName: string;
  usualFullName: string;
  image: string | null;
  avatarUrl?: string | null;
  kind: string | null;
  staff: boolean;
  alumni: boolean;
  active: boolean;
  memberSince: string | null;
  wallet: number;
  correctionPoints: number;
  level: number;
  grade: string | null;
  location: string | null;
  campusId: number | null;
  campusName: string | null;
  poolMonth: string | null;
  poolYear: string | null;
  poolLabel: string | null;
  groups: UserGroup[];
  cursus: MeCursus | null;
  blackholedAt: string | null;
  projects: MeProjects;
  achievements: MeAchievement[];
  achievementsCount: number;
  customAvatar: string | null;
  avatarBg: string;
  avatarShape?: "round" | "square";
  avatarPosX: number;
  avatarPosY: number;
  avatarScale: number;
}

export interface UpcomingEval {
  id: number;
  beginAt: string;
  state: "booked" | "revealed";
  project: string | null;
  slug: string | null;
  role: "evaluator" | "corrected";
  correcteds?: string[];
  corrector?: string | null;
}

export interface UpcomingResponse {
  items: UpcomingEval[];
  tracked: boolean;
}

export interface EvalStats {
  byMonth: Record<
    string,
    { total: number; failed: number; successPercentage: number | null }
  >;
  global: { total: number; failed: number; successPercentage: number | null };
}

export interface ProfileStats {
  roulette: {
    entries: {
      historic_id: number;
      sum: number;
      total: number;
      created_at: string;
    }[];
  };
  evalStats: EvalStats;
}

export interface Friend {
  login: string;
  displayName: string;
  avatar: string | null;
  avatarUrl?: string | null;
  customAvatar: string | null;
  avatarBg?: string;
  avatarShape?: "round" | "square";
  avatarPosX?: number;
  avatarPosY?: number;
  avatarScale?: number;
  level: number;
  grade: string | null;
  isOnline: boolean;
  lastSeen: string | null;
  poolLabel: string | null;
  wallet: number;
  correctionPoints: number;
  lastOnlineTimestamp: number | null;
}

export interface BlobSettings {
  settings: Record<string, unknown>;
  revision: string | null;
}

export interface SessionItem {
  id: string;
  label: string;
  name?: string;
  country?: string;
  createdAt: number;
  lastUsedAt?: number;
  current: boolean;
}

// ---------------------------------------------------------------------------
// Fetchers
// ---------------------------------------------------------------------------

async function json<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await workerFetch(path, { cache: "no-store", ...init });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

export const me = () =>
  mockMode ? Promise.resolve(mock.me) : json<Me>("/api/v1/private/me");

export interface CampusAccess {
  campusId: number | null;
  campusName: string | null;
  allowed: boolean;
}

/** Campus from the worker's D1/KV record; the 42 me endpoint is only used when
 *  the campus is still unknown. Used to gate the Belgium-only tabs. */
export const myCampus = (): Promise<CampusAccess> =>
  mockMode
    ? Promise.resolve({
        campusId: mock.me.campusId,
        campusName: mock.me.campusName,
        allowed: mock.me.campusId === BELGIUM_CAMPUS,
      })
    : json<CampusAccess>("/api/v1/private/campus");

export const upcomingEvals = () =>
  mockMode
    ? Promise.resolve(mock.upcoming)
    : json<UpcomingResponse>("/api/v1/private/evaluations?action=upcoming");

export const profileStatsFor = (login: string) => {
  if (mockMode) return Promise.resolve(mock.profileStats);
  return json<ProfileStats>(
    `/api/v1/private/profile-stats?target=${encodeURIComponent(login)}`,
  );
};

export const profileStats = () => {
  if (mockMode) return Promise.resolve(mock.profileStats);
  const session = getSession();
  if (!session) throw new Error("not_authenticated");
  return profileStatsFor(session.login);
};

export interface UserLookup {
  login: string;
  displayName: string;
  avatar: string | null;
  avatarUrl?: string | null;
  level: number;
  grade: string | null;
  location: string | null;
}

/** Minimal 42 user lookup (name, avatar, level, location) for the eval dialog. */
export const userLookup = (login: string) =>
  mockMode
    ? Promise.resolve(mock.userLookup(login))
    : json<UserLookup>(
        `/api/v1/private/user?target=${encodeURIComponent(login)}`,
      );

export interface UserVisuals {
  profileColor: string | null;
  customAvatar: string | null;
  avatarBg: string;
  avatarShape?: "round" | "square";
  avatarPosX: number;
  avatarPosY: number;
  avatarScale: number;
  banner: string | null;
  bannerMode: string;
  bannerColor: string | null;
  background: string | null;
  backgroundMode: string;
  backgroundColor: string | null;
  /** Group-name → 42 colour, captured by the extension. */
  groupColors?: Record<string, string>;
}

/** The owner's LOGTIME_* preferences, so their calendar renders as they see it. */

export interface UserRecentProject extends MeProject {
  finalMark: number | null;
  validated: boolean;
  markedAt: string | null;
}

export interface UserProjects {
  total: number;
  validated: number;
  failed: number;
  inProgress: number;
  active: MeProject[];
  recent: UserRecentProject[];
}

/** Full profile of any 42 user, as rendered by the PWA profile view. */
export interface UserProfile {
  login: string;
  displayName: string;
  usualFullName: string;
  avatar: string | null;
  avatarUrl?: string | null;
  kind: string | null;
  staff: boolean;
  alumni: boolean;
  active: boolean;
  memberSince: string | null;
  alumnizedAt: string | null;
  wallet: number;
  correctionPoints: number;
  level: number;
  grade: string | null;
  location: string | null;
  campusId: number | null;
  campusName: string | null;
  poolMonth: string | null;
  poolYear: string | null;
  poolLabel: string | null;
  groups: UserGroup[];
  cursus: MeCursus | null;
  blackholedAt: string | null;
  projects: UserProjects;
  visuals: UserVisuals;
  customBadges?: CustomBadge[];
}

export const userProfile = (login: string) =>
  mockMode
    ? Promise.resolve(mock.userProfile(login))
    : json<UserProfile>(
        `/api/v1/private/profile?target=${encodeURIComponent(login)}`,
      );

export interface ScaleTeamPerson {
  login: string;
  displayName: string | null;
  avatarUrl?: string | null;
}

export interface ProjectScaleTeam {
  id: number;
  beginAt: string | null;
  endAt: string | null;
  durationMinutes: number | null;
  grade: string | null;
  finalMark: number | null;
  flag: { id: number | null; name: string; positive: boolean } | null;
  scale: { id: number | null; name: string | null; kind: string | null } | null;
  comment: string | null;
  feedback: string | null;
  corrector: ScaleTeamPerson | null;
  correctorHidden: boolean;
  correcteds: ScaleTeamPerson[];
  correctedsHidden: boolean;
  team: {
    id: number | null;
    name: string | null;
    projectId: number | null;
    finalMark?: number | null;
    users: ScaleTeamPerson[];
  } | null;
}

export interface ProjectAttempt {
  projectsUserId: number | null;
  /** 1-based chronological attempt number (newest attempt is listed first). */
  attempt: number;
  /** Project total mark for the attempt. */
  finalMark: number | null;
  scaleTeams: ProjectScaleTeam[];
}

export interface ProjectScaleTeamsResponse {
  project: { id: number; name: string | null; slug: string };
  attempts: ProjectAttempt[];
}

/** All retries/attempts of a project for a user, with their scale teams. */
export const projectScaleTeams = (login: string, slug: string) =>
  mockMode
    ? Promise.resolve(mock.projectScaleTeams(login, slug))
    : json<ProjectScaleTeamsResponse>(
        `/api/v1/private/project-scale-teams?target=${encodeURIComponent(
          login,
        )}&slug=${encodeURIComponent(slug)}`,
      );

export interface LogtimeWeek {
  /** First day of the requested week (`YYYY-MM-DD`). */
  start: string;
  /** Exactly seven entries, one per day, seconds logged (0 when none). */
  days: Record<string, number>;
  total: number;
  /** When the worker last wrote the history (ms since epoch). */
  updatedAt?: number | null;
  /** The 42 refresh failed: this is the stored snapshot. */
  stale?: boolean;
}

/**
 * One week of logtime for the home heat card. The worker re-reads the days that
 * can still change (today, a running session's start day, yesterday once, and
 * the gap since the last sync) and answers with exactly seven days.
 */
export const logtimeWeek = (
  start: string,
  login?: string,
): Promise<LogtimeWeek> => {
  const target = login?.trim().toLowerCase();
  if (mockMode) {
    const source = mock.logtime(target ?? "me").days;
    const days: Record<string, number> = {};
    let total = 0;
    for (let i = 0; i < 7; i++) {
      const date = new Date(`${start}T00:00:00`);
      date.setDate(date.getDate() + i);
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(
        2,
        "0",
      )}-${String(date.getDate()).padStart(2, "0")}`;
      const secs = source[key] ?? 0;
      days[key] = secs;
      total += secs;
    }
    return Promise.resolve({ start, days, total });
  }
  const session = getSession();
  const user = target ?? session?.login;
  if (!session || !user) {
    return Promise.reject(new Error("not_authenticated"));
  }
  return json<LogtimeWeek>(
    `/api/v1/private/logtime/week?user=${encodeURIComponent(
      user,
    )}&start=${encodeURIComponent(start)}`,
  );
};

/** Outstanding-corrector counts keyed by projects_user id. Triggers a sync. */
export async function outstandingIds(
  count: number,
): Promise<Record<number, number>> {
  if (mockMode) return mock.outstanding;
  const session = getSession();
  if (!session) return {};
  const res = await workerFetch(
    `/api/v1/private/outstanding?target=${encodeURIComponent(session.login)}&count=${count}`,
    { cache: "no-store" },
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as { ids?: Record<string, number> };
  const ids: Record<number, number> = {};
  for (const [k, v] of Object.entries(data.ids ?? {})) ids[Number(k)] = v;
  return ids;
}

export async function friendsData(logins: string[]): Promise<Friend[]> {
  if (mockMode) return Promise.resolve(mock.friends);
  if (logins.length === 0) return [];
  const res = await workerFetch(
    `/api/v1/private/friends/data?logins=${encodeURIComponent(logins.join(","))}`,
    { cache: "no-store" },
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as { friends?: Friend[] };
  return data.friends ?? [];
}

export const getBlob = () =>
  mockMode
    ? Promise.resolve(mock.blob)
    : json<BlobSettings>("/api/v1/private/settings");

/** Patches the cloud settings blob. Throws "conflict" on 409. */
export async function updateBlob(
  patch: Record<string, unknown>,
): Promise<void> {
  if (mockMode) return;
  const blob = await getBlob();
  const res = await workerFetch("/api/v1/private/settings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ settings: patch, baseRevision: blob.revision }),
  });
  if (res.status === 409) throw new Error("conflict");
  if (!res.ok) throw new Error("HTTP " + res.status);
}

/**
 * Uploads a profile picture to R2. The worker validates the type and size too;
 * the returned URL is what `PROFILE_IMAGE_URL` / `PROFILE_BACKGROUND_URL` store.
 */
export async function uploadProfileImage(file: File): Promise<string> {
  if (mockMode) return URL.createObjectURL(file);
  const form = new FormData();
  form.append("image", file);
  const res = await workerFetch("/api/v1/private/image-upload", {
    method: "POST",
    body: form,
  });
  if (!res.ok) {
    const message = (await res.text().catch(() => "")).trim();
    throw new Error(message || `HTTP ${res.status}`);
  }
  const data = (await res.json()) as { url?: string };
  if (!data.url) throw new Error("upload_failed");
  return data.url;
}

export const sessionsList = () =>
  mockMode
    ? Promise.resolve(mock.sessions)
    : json<{ sessions: SessionItem[]; max: number }>(
        "/api/v1/private/sessions",
      );

export async function revokeSession(id: string): Promise<void> {
  if (mockMode) return;
  const res = await workerFetch(
    `/api/v1/private/sessions?id=${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );
  if (!res.ok) throw new Error("HTTP " + res.status);
}

/** Logs out the current PWA session server-side. */
export async function logout(): Promise<void> {
  if (mockMode) return;
  const res = await workerFetch("/api/v1/private/settings", {
    method: "DELETE",
  });
  if (!res.ok) throw new Error("HTTP " + res.status);
}

export interface CalendarEvent {
  id: number | null;
  name: string;
  beginAt: string;
  endAt: string;
  location: string | null;
  description?: string | null;
  subscribers?: number | null;
  maxSubscribers?: number | null;
  url: string | null;
}

export const events = () =>
  mockMode
    ? Promise.resolve(mock.events)
    : json<{ events: CalendarEvent[] }>("/api/v1/private/events").then(
        (d) => d.events,
      );

const CALENDAR_TOKEN_KEY = "ft_pwa_calendar_token";

/** The calendar subscription token generated on this device, if any. Scoped to
 *  the signed-in login so a different account can't inherit the old link. */
export function getCalendarToken(): string | null {
  try {
    const raw = localStorage.getItem(CALENDAR_TOKEN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { login?: string; token?: string };
    const login = getSession()?.login;
    if (!parsed?.token) return null;
    if (parsed.login && login && parsed.login !== login) return null;
    return parsed.token;
  } catch {
    return null;
  }
}

export function setCalendarToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(
        CALENDAR_TOKEN_KEY,
        JSON.stringify({ login: getSession()?.login ?? "", token }),
      );
    } else {
      localStorage.removeItem(CALENDAR_TOKEN_KEY);
    }
  } catch {
    /* ignore */
  }
}

/** Registers a publication token so `…/calendar/<token>.ics` resolves. */
export async function createCalendarToken(token: string): Promise<void> {
  if (mockMode) return;
  const res = await workerFetch("/api/v1/private/calendar/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }),
  });
  if (!res.ok) throw new Error("HTTP " + res.status);
}

export interface EventSubscriber {
  login: string;
  displayName: string;
  avatar: string | null;
  avatarUrl?: string | null;
  location: string | null;
}

export interface EventSubscribersPage {
  users: EventSubscriber[];
  /** True when the worker stopped at its per-request cap. */
  truncated: boolean;
}

const SUBSCRIBERS_TTL = 5 * 60 * 1000;
const subscribersCache = new Map<
  number,
  { at: number; page: EventSubscribersPage }
>();

/** Users subscribed to a 42 event (live from the API via the worker). */
export async function eventSubscribers(
  id: number,
): Promise<EventSubscribersPage> {
  const cached = subscribersCache.get(id);
  if (cached && Date.now() - cached.at < SUBSCRIBERS_TTL) return cached.page;

  const page = mockMode
    ? { users: mock.eventSubscribers(id), truncated: false }
    : await json<{ users?: EventSubscriber[]; truncated?: boolean }>(
        `/api/v1/private/event-subscribers?event=${id}`,
      ).then((d) => ({
        users: d.users ?? [],
        truncated: Boolean(d.truncated),
      }));

  subscribersCache.set(id, { at: Date.now(), page });
  return page;
}

export interface StudentEntry {
  login: string;
  displayname: string;
  image_url: string;
  begin_at?: string | null;
  blackholed_at?: string | null;
  active?: boolean;
  alumni?: boolean;
  pool_month?: string | null;
  pool_year?: string | null;
  alumnized_at?: string;
  level?: number;
  correction_point?: number;
  wallet?: number;
}

export interface Intake {
  month: number;
  year: number;
  label: string;
}

export interface StudentsPageResponse {
  cached_at?: number;
  total?: number;
  active?: number;
  filtered?: number;
  offset?: number;
  limit?: number;
  options?: { intakes: Intake[]; poolYears: number[] };
  data?: StudentEntry[];
}

export interface StudentsPageParams {
  offset: number;
  limit: number;
  sort: "name" | "date";
  dir: "asc" | "desc";
  filter: "none" | "blackhole" | "alumni" | "freeze";
  poolIntake: Intake | null;
  poolYear: number | null;
  query: string;
}

export async function studentsPage(
  params: StudentsPageParams,
): Promise<StudentsPageResponse> {
  if (mockMode) return mock.studentsPage(params.offset);
  const search = new URLSearchParams({
    limit: String(params.limit),
    offset: String(params.offset),
    sort: params.sort,
    dir: params.dir,
    filter: params.filter,
  });
  if (params.poolIntake) {
    search.set("pool_month", String(params.poolIntake.month));
    search.set("pool_year", String(params.poolIntake.year));
  } else if (params.poolYear != null) {
    search.set("pool_year", String(params.poolYear));
  }
  if (params.query.trim()) search.set("q", params.query.trim());
  const res = await workerFetch(`/api/v1/students?${search.toString()}`);
  if (!res.ok) throw new Error("HTTP " + res.status);
  return (await res.json()) as StudentsPageResponse;
}

// ---------------------------------------------------------------------------
// Transit (STIB departures around Gare Centrale, proxied by the worker)
// ---------------------------------------------------------------------------

export type TransitMode = "metro" | "tram" | "bus";

export interface TransitDeparture {
  lineId: string;
  mode: TransitMode;
  /** Official GTFS line colour (`#rrggbb`), when the feed provides one. */
  color: string | null;
  textColor: string | null;
  destination: string;
  /** ISO 8601 instant of the expected arrival. */
  at: string;
}

export interface TransitStop {
  id: string;
  name: string;
  lat: number;
  lon: number;
  distanceM: number;
  departures: TransitDeparture[];
}

export interface TransitMeta {
  nearbyStops: number;
  stops: number;
  departures: number;
  upstreamRows: number;
}

export interface TransitBoard {
  area: string;
  label: string;
  /** When the worker built the board, in ms since epoch. */
  updatedAt: number;
  sourceUpdatedAt: string | null;
  stops: TransitStop[];
  meta: TransitMeta;
}

export const transitBoard = (): Promise<TransitBoard> =>
  mockMode
    ? Promise.resolve(mockTransitBoard())
    : json<TransitBoard>("/api/v1/public/transit/gare-centrale");
