import { workerFetch, getSession } from "../../api.ts";
import { getBlob, updateBlob } from "../../data.ts";
import { mock, mockMode } from "../../mock.ts";
import {
  readUserStorage,
  writeUserStorage,
  removeUserStorage,
} from "../../lib/user-storage.ts";

export interface FriendData {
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

const LIST_STORAGE_KEY = "FRIENDS_LIST";
const CACHE_STORAGE_KEY = "FRIENDS_DATA_CACHE";
const normalize = (logins: string[]) => Array.from(new Set(logins)) as string[];

function readLocalList(): string[] {
  const val = readUserStorage<string[]>(LIST_STORAGE_KEY);
  return normalize(
    (Array.isArray(val) ? val : []).map((l) =>
      String(l).trim().toLowerCase(),
    ),
  );
}

function writeLocalList(logins: string[]): void {
  writeUserStorage(LIST_STORAGE_KEY, logins);
}

export async function getFriendsList(): Promise<string[]> {
  if (mockMode) {
    const list = mock.blob.settings.FRIENDS_LIST;
    return Array.isArray(list) ? (list as string[]) : [];
  }
  const local = readLocalList();
  try {
    const blob = await getBlob();
    const raw = blob.settings?.FRIENDS_LIST;
    // A successful read with no/empty list is authoritative: an empty cloud
    // list must clear the local copy instead of reviving stale friends.
    const remote = Array.isArray(raw)
      ? normalize((raw as string[]).map((l) => String(l).trim().toLowerCase()))
      : [];
    writeLocalList(remote);
    return remote;
  } catch {
    /* offline / not signed in — fall back to local */
    return local;
  }
}

export async function saveFriendsList(logins: string[]): Promise<void> {
  const previous = readLocalList();
  writeLocalList(logins);
  try {
    await updateBlob({ FRIENDS_LIST: logins });
  } catch (error) {
    // Don't leave a local change that the cloud never accepted: the next
    // read would otherwise silently lose it (or keep showing it offline).
    writeLocalList(previous);
    throw error;
  }
}

export async function addFriend(login: string): Promise<void> {
  const list = await getFriendsList();
  const normalized = login.trim().toLowerCase();
  if (list.includes(normalized)) return;
  await saveFriendsList([...list, normalized]);
}

export async function removeFriend(login: string): Promise<void> {
  const list = await getFriendsList();
  await saveFriendsList(list.filter((l) => l !== login.toLowerCase()));
}

export async function isFriend(login: string): Promise<boolean> {
  const list = await getFriendsList();
  return list.includes(login.trim().toLowerCase());
}

/** Cached friends render immediately; auto-revalidate after this long. */
export const AUTO_REFRESH_MS = 15 * 60_000;
/** Snapshot age after which online dots are presented as stale. */
export const STALE_ONLINE_MS = 5 * 60_000;

export interface FriendsCacheEntry {
  data: FriendData[];
  timestamp: number;
}

async function getCachedData(): Promise<FriendsCacheEntry | null> {
  const val = readUserStorage<FriendsCacheEntry>(CACHE_STORAGE_KEY);
  if (val && Array.isArray(val.data) && typeof val.timestamp === "number")
    return val;
  return null;
}

/** Reads the stored list at any age, without touching the network. */
export function readFriendsCache(): Promise<FriendsCacheEntry | null> {
  return getCachedData();
}

function setCachedData(data: FriendData[]): void {
  writeUserStorage(CACHE_STORAGE_KEY, { data, timestamp: Date.now() });
}

export async function clearFriendsCache(): Promise<void> {
  removeUserStorage(CACHE_STORAGE_KEY);
}

export async function fetchFriendsData(
  logins: string[],
  opts: { force?: boolean } = {},
): Promise<FriendData[]> {
  if (logins.length === 0) return [];

  if (mockMode) {
    const all = mock.friends as unknown as FriendData[];
    if (logins.length === 1) {
      const match = all.filter((f) => f.login === logins[0]);
      return match.length > 0 ? match : all.slice(0, 1);
    }
    return all;
  }

  const session = getSession();
  if (!session) return [];

  // The list travels in the body so it never lands in URLs/logs.
  const request = (list: string[]): Promise<Response> =>
    workerFetch("/api/v1/private/friends/data", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ logins: list }),
    });

  // Single-login fetches (add friend validation) always go to the API.
  if (logins.length === 1) {
    try {
      const res = await request(logins);
      return res.ok
        ? (((await res.json()) as { friends?: FriendData[] }).friends ?? [])
        : [];
    } catch {
      return [];
    }
  }

  const cached = await getCachedData();
  if (
    !opts.force &&
    cached &&
    cached.data.length > 0 &&
    Date.now() - cached.timestamp < AUTO_REFRESH_MS
  ) {
    return cached.data;
  }

  try {
    const res = await request(logins);
    if (res.ok) {
      const data = (await res.json()) as { friends?: FriendData[] };
      const friends = data.friends ?? [];
      if (friends.length > 0) {
        setCachedData(friends);
        return friends;
      }
      if (cached && cached.data.length > 0) return cached.data;
      return [];
    }
  } catch {
    /* ignore */
  }

  if (cached && cached.data.length > 0) return cached.data;
  return [];
}
