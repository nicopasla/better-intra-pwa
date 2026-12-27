import type {
  ProjectScaleTeam,
  ProjectScaleTeamsResponse,
  StudentEntry,
  TransitBoard,
  UserProfile,
} from "./data.ts";
import { catImage } from "./lib/cat-images.ts";
import type { SeatComponentKey } from "./views/clusters-feature/components.ts";
import type {
  OccupancyEntry,
  SeatComponentStatus,
  SeatReport,
  SeatReportEvent,
} from "./views/clusters-feature/types.ts";

/**
 * Fixtures are a dev-only tool: production builds fold this to `false`, and
 * the module (plus everything it pulls in) is tree-shaken out of the bundle.
 * `npm run dev` starts in mock mode; add `?real` to use the worker instead.
 */
export const mockMode =
  import.meta.env.DEV &&
  !new URLSearchParams(window.location.search).has("real");

const now = Date.now();
const pad2 = (n: number) => String(n).padStart(2, "0");

/** Local wall-clock ISO (no timezone) so the 24h mock times render exactly. */
function mins(m: number): string {
  const d = new Date(now + m * 60000);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

/** Stable small hash so mock profiles/logtime are deterministic per login. */
function mockHash(login: string): number {
  let hash = 0;
  for (const ch of login.toLowerCase())
    hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return hash;
}

const MOCK_NAMES: Record<string, string> = {
  "mock.user": "Mock User",
  jsmith: "Marie-Charlotte de la Fontaine-Beaumont",
  amelie: "Jean-Baptiste Alexandre de La Rochefoucauld",
  bdurand: "Bob Durand",
  cpetit: "Charlie Petit",
  dleroy: "Diana Leroy",
  vmoreau: "Victor Moreau",
};

/** Mock profile used by the in-app user profile view (`?mock`). */
function mockProfile(login: string): UserProfile {
  const l = login.trim().toLowerCase();
  const hash = mockHash(l);
  const isSelf = l === "mock.user";
  const name = MOCK_NAMES[l] ?? l.charAt(0).toUpperCase() + l.slice(1);
  const customAvatar =
    isSelf || l === "bdurand" ? catImage(isSelf ? 36 : 37) : null;
  return {
    login: l,
    displayName: name,
    usualFullName: name,
    avatar: catImage(hash % 100000),
    kind: "student",
    staff: false,
    alumni: l === "dleroy",
    active: l !== "cpetit",
    memberSince: new Date(now - 420 * 86400000).toISOString(),
    alumnizedAt:
      l === "dleroy" ? new Date(now - 90 * 86400000).toISOString() : null,
    wallet: 200 + (hash % 3000),
    correctionPoints: hash % 40,
    level: Number(((hash % 1800) / 100).toFixed(2)),
    grade: hash % 3 === 0 ? "Cadet" : "Member",
    location:
      l === "amelie" || l === "bdurand"
        ? "fu-c1-p1"
        : hash % 2 === 0
          ? "fu-r2-p3"
          : null,
    campusId: 12,
    campusName: "Belgium",
    poolMonth: "february",
    poolYear: "2024",
    poolLabel: "02/2024",
    groups: [
      { name: "Nebula", color: "#00babc" },
      { name: "Comet", color: "#0099ff" },
    ],
    cursus: {
      name: "42cursus",
      slug: "42cursus",
      kind: "main",
      beginAt: new Date(now - 400 * 86400000).toISOString(),
      endAt: null,
    },
    blackholedAt:
      l === "cpetit"
        ? new Date(now - 20 * 86400000).toISOString()
        : new Date(now + 120 * 86400000).toISOString(),
    projects: {
      total: 36,
      validated: 30,
      failed: 4,
      inProgress: 2,
      active: [
        { id: 1, name: "Fly-in", slug: "fly-in", occurrence: 1 },
        {
          id: 2,
          name: "Python Module 10",
          slug: "python-module-10",
          occurrence: 0,
        },
      ],
      recent: [
        {
          id: 101,
          name: "Born2beroot",
          slug: "42next-born2beroot",
          occurrence: 2,
          finalMark: 100,
          validated: true,
          markedAt: new Date(now - 3 * 86400000).toISOString(),
        },
        {
          id: 102,
          name: "Libft",
          slug: "libft",
          occurrence: 0,
          finalMark: 42,
          validated: false,
          markedAt: new Date(now - 12 * 86400000).toISOString(),
        },
        {
          id: 201,
          name: "Minishell",
          slug: "minishell",
          occurrence: 1,
          finalMark: 100,
          validated: true,
          markedAt: new Date(now - 15 * 86400000).toISOString(),
        },
        {
          id: 202,
          name: "Philosophers",
          slug: "philosophers",
          occurrence: 1,
          finalMark: 100,
          validated: true,
          markedAt: new Date(now - 18 * 86400000).toISOString(),
        },
        {
          id: 203,
          name: "Get Next Line",
          slug: "get_next_line",
          occurrence: 0,
          finalMark: 100,
          validated: true,
          markedAt: new Date(now - 21 * 86400000).toISOString(),
        },
        {
          id: 204,
          name: "Pipex",
          slug: "pipex",
          occurrence: 0,
          finalMark: 100,
          validated: true,
          markedAt: new Date(now - 24 * 86400000).toISOString(),
        },
        {
          id: 205,
          name: "Push Swap",
          slug: "push_swap",
          occurrence: 0,
          finalMark: 84,
          validated: true,
          markedAt: new Date(now - 27 * 86400000).toISOString(),
        },
        {
          id: 206,
          name: "So Long",
          slug: "so_long",
          occurrence: 0,
          finalMark: 100,
          validated: true,
          markedAt: new Date(now - 30 * 86400000).toISOString(),
        },
        {
          id: 207,
          name: "FdF",
          slug: "fdf",
          occurrence: 0,
          finalMark: 100,
          validated: true,
          markedAt: new Date(now - 33 * 86400000).toISOString(),
        },
        {
          id: 208,
          name: "NetPractice",
          slug: "netpractice",
          occurrence: 0,
          finalMark: 100,
          validated: true,
          markedAt: new Date(now - 36 * 86400000).toISOString(),
        },
        {
          id: 209,
          name: "CPP Module 00",
          slug: "cpp-module-00",
          occurrence: 0,
          finalMark: 100,
          validated: true,
          markedAt: new Date(now - 39 * 86400000).toISOString(),
        },
        {
          id: 210,
          name: "CPP Module 01",
          slug: "cpp-module-01",
          occurrence: 0,
          finalMark: 100,
          validated: true,
          markedAt: new Date(now - 42 * 86400000).toISOString(),
        },
        {
          id: 211,
          name: "Inception",
          slug: "inception",
          occurrence: 0,
          finalMark: 100,
          validated: true,
          markedAt: new Date(now - 45 * 86400000).toISOString(),
        },
        {
          id: 212,
          name: "ft_irc",
          slug: "ft_irc",
          occurrence: 0,
          finalMark: 0,
          validated: false,
          markedAt: new Date(now - 48 * 86400000).toISOString(),
        },
      ],
    },
    visuals: {
      profileColor: "#00BCBA",
      customAvatar,
      avatarBg: customAvatar ? "#0f766e" : "transparent",
      avatarPosX: 50,
      avatarPosY: 40,
      avatarScale: 120,
      banner: null,
      bannerMode: "fill",
      bannerColor: null,
      background: isSelf ? catImage(35) : null,
      backgroundMode: "fill",
      backgroundColor: null,
    },
    customBadges:
      isSelf || l === "bdurand"
        ? [
            {
              id: "mock-badge",
              label: "Mock badge",
              color: "#8b5cf6",
              icon: "✨",
              tooltip: "Fixture badge, not a real grant",
            },
            {
              id: "mock-badge",
              label: "Mock badgre",
              color: "#8b5cf6",
              icon: "",
              tooltip: "Fixture badge, not a real grant",
            },
          ]
        : [],
  };
}

/** Mock logtime: seconds per day for roughly a year, weekends quieter. */
function mockLogtimeDays(login: string): Record<string, number> {
  const hash = mockHash(login);
  const days: Record<string, number> = {};
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  for (let i = 0; i < 900; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const key = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
    const weekday = d.getDay();
    const weekend = weekday === 0 || weekday === 6;
    if ((hash + i) % (weekend ? 3 : 11) === 0) continue;
    const base = weekend ? 3600 : 3600 * 4;
    days[key] = base + ((hash + i * 37) % 4) * 3600 + ((hash + i) % 60) * 60;
  }
  return days;
}

/** Inline badge so the mock renders offline: the real icons live behind the
 *  signed worker proxy and the raw CDN 403s. */
function badgeIcon(label: string, color: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="28" fill="${color}"/><text x="32" y="43" font-family="system-ui,sans-serif" font-size="26" font-weight="700" text-anchor="middle" fill="#fff">${label}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export const mock = {
  me: {
    login: "jsmith",
    displayName: "Marie-Charlotte de la Fontaine-Beaumont",
    usualFullName: "Marie-Charlotte de la Fontaine-Beaumont",
    image: catImage(1),
    kind: "student",
    staff: false,
    alumni: false,
    active: true,
    memberSince: "2024-01-30T13:30:43.828Z",
    wallet: 1234,
    correctionPoints: 42,
    level: 8.47,
    grade: "Cadet",
    location: "fu-r2-p3",
    campusId: 12,
    campusName: "Belgium",
    poolMonth: "february",
    poolYear: "2026",
    poolLabel: "02/2026",
    groups: [
      { name: "Nebula", color: "#6000bc" },
      { name: "Quasar", color: "#f99e3b" },
      { name: "Pulsar", color: "#0099ff" },
      { name: "Vortex", color: "#2e9e5b" },
      { name: "Photon", color: "#c98a2b" },
      { name: "Comet", color: "#00babc" },
      { name: "Orbit", color: null },
      { name: "Cosmos", color: null },
    ],
    cursus: {
      name: "42cursus",
      slug: "42cursus",
      kind: "main",
      beginAt: "2024-04-13T09:30:00.000Z",
      endAt: null,
    },
    blackholedAt: new Date(now + 120 * 86400000).toISOString(),
    projects: {
      total: 37,
      validated: 31,
      failed: 4,
      inProgress: 2,
      active: [
        { id: 1, name: "Fly-in", slug: "fly-in", occurrence: 1 },
        {
          id: 2,
          name: "Python Module 10",
          slug: "python-module-10",
          occurrence: 0,
        },
      ],
      recent: [
        {
          id: 101,
          name: "Born2beroot",
          slug: "42next-born2beroot",
          occurrence: 2,
          finalMark: 100,
          validated: true,
          markedAt: new Date(now - 3 * 86400000).toISOString(),
          outstanding: 3,
        },
        {
          id: 102,
          name: "A-Maze-ing",
          slug: "a-maze-ing",
          occurrence: 0,
          finalMark: 125,
          validated: true,
          markedAt: new Date(now - 10 * 86400000).toISOString(),
          outstanding: 1,
        },
        {
          id: 103,
          name: "Fly-in",
          slug: "fly-in",
          occurrence: 1,
          finalMark: 0,
          validated: false,
          markedAt: new Date(now - 1 * 86400000).toISOString(),
          outstanding: 0,
        },
        {
          id: 104,
          name: "Minishell",
          slug: "minishell",
          occurrence: 1,
          finalMark: 100,
          validated: true,
          markedAt: new Date(now - 4 * 86400000).toISOString(),
          outstanding: 0,
        },
        {
          id: 105,
          name: "Philosophers",
          slug: "philosophers",
          occurrence: 1,
          finalMark: 100,
          validated: true,
          markedAt: new Date(now - 7 * 86400000).toISOString(),
          outstanding: 1,
        },
        {
          id: 106,
          name: "Get Next Line",
          slug: "get_next_line",
          occurrence: 0,
          finalMark: 100,
          validated: true,
          markedAt: new Date(now - 10 * 86400000).toISOString(),
          outstanding: 2,
        },
        {
          id: 107,
          name: "Pipex",
          slug: "pipex",
          occurrence: 0,
          finalMark: 100,
          validated: true,
          markedAt: new Date(now - 13 * 86400000).toISOString(),
          outstanding: 3,
        },
        {
          id: 108,
          name: "Push Swap",
          slug: "push_swap",
          occurrence: 0,
          finalMark: 84,
          validated: true,
          markedAt: new Date(now - 16 * 86400000).toISOString(),
          outstanding: 0,
        },
        {
          id: 109,
          name: "So Long",
          slug: "so_long",
          occurrence: 0,
          finalMark: 100,
          validated: true,
          markedAt: new Date(now - 19 * 86400000).toISOString(),
          outstanding: 1,
        },
        {
          id: 110,
          name: "FdF",
          slug: "fdf",
          occurrence: 0,
          finalMark: 100,
          validated: true,
          markedAt: new Date(now - 22 * 86400000).toISOString(),
          outstanding: 2,
        },
        {
          id: 111,
          name: "NetPractice",
          slug: "netpractice",
          occurrence: 0,
          finalMark: 100,
          validated: true,
          markedAt: new Date(now - 25 * 86400000).toISOString(),
          outstanding: 3,
        },
        {
          id: 112,
          name: "CPP Module 00",
          slug: "cpp-module-00",
          occurrence: 0,
          finalMark: 100,
          validated: true,
          markedAt: new Date(now - 28 * 86400000).toISOString(),
          outstanding: 0,
        },
        {
          id: 113,
          name: "CPP Module 01",
          slug: "cpp-module-01",
          occurrence: 0,
          finalMark: 100,
          validated: true,
          markedAt: new Date(now - 31 * 86400000).toISOString(),
          outstanding: 1,
        },
        {
          id: 114,
          name: "Inception",
          slug: "inception",
          occurrence: 0,
          finalMark: 100,
          validated: true,
          markedAt: new Date(now - 34 * 86400000).toISOString(),
          outstanding: 2,
        },
        {
          id: 115,
          name: "ft_irc",
          slug: "ft_irc",
          occurrence: 0,
          finalMark: 0,
          validated: false,
          markedAt: new Date(now - 37 * 86400000).toISOString(),
          outstanding: 3,
        },
        {
          id: 116,
          name: "Exam Rank 02",
          slug: "exam_rank_02",
          occurrence: 0,
          finalMark: 100,
          validated: true,
          markedAt: new Date(now - 40 * 86400000).toISOString(),
          outstanding: 0,
        },
      ],
    },
    achievements: [
      {
        name: "Welcome, Cadet !",
        description: "You have passed the C Piscine! Welcome to 42!",
        tier: "none",
        kind: "project",
        nbrOfSuccess: null,
        image: "https://cdn.intra.42.fr/achievement/image/1/PRO001.svg",
        imageUrl: badgeIcon("1", "#00babc"),
      },
      {
        name: "Bonus Hunter",
        description: "Validated 3 projects with the maximum score.",
        tier: "medium",
        kind: "project",
        nbrOfSuccess: 3,
        image: "https://cdn.intra.42.fr/achievement/image/18/PRO005.svg",
        imageUrl: badgeIcon("3", "#f59e0b"),
      },
      {
        name: "It's a rich man's world",
        description: "Collected 100 wallet points.",
        tier: "none",
        kind: "social",
        nbrOfSuccess: 100,
        image: "https://cdn.intra.42.fr/achievement/image/36/SOC004.svg",
        imageUrl: badgeIcon("$", "#22c55e"),
      },
      {
        name: "Code Explorer",
        description: "Completed your first 42 projects.",
        tier: "easy",
        kind: "project",
        nbrOfSuccess: 5,
        image: "https://cdn.intra.42.fr/achievement/image/40/PRO010.svg",
        imageUrl: badgeIcon("5", "#00babc"),
      },
      {
        name: "Team Player",
        description: "Evaluated 25 peers.",
        tier: "medium",
        kind: "social",
        nbrOfSuccess: 25,
        image: "https://cdn.intra.42.fr/achievement/image/41/PRO011.svg",
        imageUrl: badgeIcon("25", "#8b5cf6"),
      },
      {
        name: "Night Owl",
        description: "Connected and worked late for a full week.",
        tier: "none",
        kind: "social",
        nbrOfSuccess: 7,
        image: "https://cdn.intra.42.fr/achievement/image/42/PRO012.svg",
        imageUrl: badgeIcon("7", "#f59e0b"),
      },
      {
        name: "Debugging Master",
        description: "Solved a peer's issue during an evaluation.",
        tier: "medium",
        kind: "project",
        nbrOfSuccess: 10,
        image: "https://cdn.intra.42.fr/achievement/image/43/PRO013.svg",
        imageUrl: badgeIcon("10", "#ef4444"),
      },
      {
        name: "Peer Mentor",
        description: "Helped five students through their piscine.",
        tier: "hard",
        kind: "social",
        nbrOfSuccess: 5,
        image: "https://cdn.intra.42.fr/achievement/image/44/PRO014.svg",
        imageUrl: badgeIcon("5", "#22c55e"),
      },
      {
        name: "Project Marathon",
        description: "Validated three projects in a row with full marks.",
        tier: "medium",
        kind: "project",
        nbrOfSuccess: 3,
        image: "https://cdn.intra.42.fr/achievement/image/45/PRO015.svg",
        imageUrl: badgeIcon("3", "#3b82f6"),
      },
      {
        name: "Roulette Winner",
        description: "Won a Thursday roulette.",
        tier: "none",
        kind: "social",
        nbrOfSuccess: 1,
        image: "https://cdn.intra.42.fr/achievement/image/46/PRO016.svg",
        imageUrl: badgeIcon("1", "#ec4899"),
      },
      {
        name: "Consistency",
        description: "Logged more than 100 hours of work.",
        tier: "hard",
        kind: "project",
        nbrOfSuccess: 100,
        image: "https://cdn.intra.42.fr/achievement/image/47/PRO017.svg",
        imageUrl: badgeIcon("100", "#14b8a6"),
      },
      {
        name: "Campus Regular",
        description: "Spent a full month on campus.",
        tier: "medium",
        kind: "social",
        nbrOfSuccess: 30,
        image: "https://cdn.intra.42.fr/achievement/image/48/PRO018.svg",
        imageUrl: badgeIcon("30", "#6366f1"),
      },
      {
        name: "Code Reviewer",
        description: "Reviewed over fifty code submissions.",
        tier: "hard",
        kind: "project",
        nbrOfSuccess: 50,
        image: "https://cdn.intra.42.fr/achievement/image/49/PRO019.svg",
        imageUrl: badgeIcon("50", "#f97316"),
      },
      {
        name: "Good Vibes",
        description: "Received ten positive evaluation comments.",
        tier: "easy",
        kind: "social",
        nbrOfSuccess: 10,
        image: "https://cdn.intra.42.fr/achievement/image/50/PRO020.svg",
        imageUrl: badgeIcon("10", "#84cc16"),
      },
      {
        name: "Legend",
        description: "Reached level 10.",
        tier: "hard",
        kind: "project",
        nbrOfSuccess: 10,
        image: "https://cdn.intra.42.fr/achievement/image/51/PRO021.svg",
        imageUrl: badgeIcon("10", "#eab308"),
      },
    ],
    achievementsCount: 15,
    customAvatar: null,
    avatarBg: "transparent",
    avatarPosX: 50,
    avatarPosY: 50,
    avatarScale: 100,
  },
  upcoming: {
    tracked: true,
    items: [
      {
        id: 4,
        // Names + project are revealed 15 min before the slot.
        beginAt: mins(15),
        state: "revealed" as const,
        project: "Libft",
        slug: "42cursus-libft",
        role: "evaluator" as const,
        correcteds: ["marvin"],
      },
      {
        id: 1,
        beginAt: mins(15),
        state: "revealed" as const,
        project: "get_next_line",
        slug: "get_next_line",
        role: "evaluator" as const,
        correcteds: ["jdoe"],
      },
      {
        // Booked: project isn't revealed yet.
        id: 2,
        beginAt: mins(3 * 60),
        state: "booked" as const,
        project: null,
        slug: null,
        role: "evaluator" as const,
      },
      {
        // Someone is evaluating you; the evaluator is revealed 15 min before.
        id: 5,
        beginAt: mins(15),
        state: "revealed" as const,
        project: "push_swap",
        slug: "push_swap",
        role: "corrected" as const,
        corrector: "amelie",
      },
      {
        id: 6,
        beginAt: mins(26 * 60),
        state: "booked" as const,
        project: "Born2beroot",
        slug: "born2beroot",
        role: "corrected" as const,
        corrector: null,
      },
      {
        // Already over: it stays in the collapsed "Past" section.
        id: 7,
        beginAt: mins(-3 * 60),
        state: "revealed" as const,
        project: "so_long",
        slug: "so_long",
        role: "evaluator" as const,
        correcteds: ["nbarreto"],
      },
      {
        id: 8,
        beginAt: mins(-26 * 60),
        state: "revealed" as const,
        project: "ft_printf",
        slug: "ft_printf",
        role: "corrected" as const,
        corrector: "jdoe",
      },
      {
        id: 9,
        beginAt: mins(-2 * 24 * 60),
        state: "revealed" as const,
        project: "minishell",
        slug: "minishell",
        role: "evaluator" as const,
        correcteds: ["lperrin"],
      },
      {
        id: 10,
        beginAt: mins(-2 * 24 * 60 - 5 * 60),
        state: "revealed" as const,
        project: "cub3d",
        slug: "cub3d",
        role: "corrected" as const,
        corrector: "marvin",
      },
      {
        id: 11,
        beginAt: mins(-4 * 24 * 60),
        state: "revealed" as const,
        project: "philosophers",
        slug: "philosophers",
        role: "evaluator" as const,
        correcteds: ["kchen", "tmoreau"],
      },
      {
        id: 12,
        beginAt: mins(-5 * 24 * 60),
        state: "booked" as const,
        project: "NetPractice",
        slug: "netpractice",
        role: "corrected" as const,
        corrector: null,
      },
      {
        id: 13,
        beginAt: mins(-6 * 24 * 60),
        state: "booked" as const,
        project: null,
        slug: null,
        role: "evaluator" as const,
      },
      {
        id: 14,
        beginAt: mins(-9 * 24 * 60),
        state: "revealed" as const,
        project: "miniRT",
        slug: "minirt",
        role: "corrected" as const,
        corrector: "amelie",
      },
      {
        id: 15,
        beginAt: mins(-13 * 24 * 60),
        state: "revealed" as const,
        project: "Inception",
        slug: "inception",
        role: "evaluator" as const,
        correcteds: ["sbenali"],
      },
      {
        id: 16,
        beginAt: mins(-18 * 24 * 60),
        state: "revealed" as const,
        project: "webserv",
        slug: "webserv",
        role: "corrected" as const,
        corrector: "vgarcia",
      },
      {
        id: 17,
        beginAt: mins(-24 * 24 * 60),
        state: "revealed" as const,
        project: "ft_transcendence",
        slug: "ft_transcendence",
        role: "evaluator" as const,
        correcteds: ["adupont"],
      },
      {
        id: 18,
        beginAt: mins(-27 * 24 * 60),
        state: "revealed" as const,
        project: "Born2beroot",
        slug: "born2beroot",
        role: "corrected" as const,
        corrector: "jdoe",
      },
    ],
  },
  profileStats: {
    roulette: {
      entries: [
        {
          historic_id: 101,
          sum: 2,
          total: 3,
          created_at: new Date(now - 86400000).toISOString(),
        },
        {
          historic_id: 102,
          sum: 1,
          total: 3,
          created_at: new Date(now - 3 * 86400000).toISOString(),
        },
        {
          historic_id: 103,
          sum: 1,
          total: 2,
          created_at: new Date(now - 5 * 86400000).toISOString(),
        },
        {
          historic_id: 104,
          sum: 3,
          total: 3,
          created_at: new Date(now - 8 * 86400000).toISOString(),
        },
        {
          historic_id: 105,
          sum: 1,
          total: 2,
          created_at: new Date(now - 11 * 86400000).toISOString(),
        },
        {
          historic_id: 106,
          sum: 2,
          total: 3,
          created_at: new Date(now - 15 * 86400000).toISOString(),
        },
        {
          historic_id: 107,
          sum: 2,
          total: 2,
          created_at: new Date(now - 19 * 86400000).toISOString(),
        },
        {
          historic_id: 108,
          sum: 1,
          total: 3,
          created_at: new Date(now - 24 * 86400000).toISOString(),
        },
        {
          historic_id: 109,
          sum: 3,
          total: 4,
          created_at: new Date(now - 30 * 86400000).toISOString(),
        },
        {
          historic_id: 110,
          sum: 1,
          total: 2,
          created_at: new Date(now - 36 * 86400000).toISOString(),
        },
      ],
    },
    evalStats: {
      global: { total: 68, failed: 8, successPercentage: 88.2 },
      byMonth: {
        "2026-10": { total: 1, failed: 1, successPercentage: 0 },
        "2026-09": { total: 10, failed: 0, successPercentage: 100 },
        "2026-08": { total: 3, failed: 2, successPercentage: 33.3 },
        "2026-07": { total: 16, failed: 1, successPercentage: 93.8 },
        "2026-06": { total: 11, failed: 2, successPercentage: 81.8 },
        "2026-05": { total: 19, failed: 2, successPercentage: 89.5 },
        "2026-04": { total: 7, failed: 1, successPercentage: 85.7 },
        "2026-03": { total: 12, failed: 2, successPercentage: 83.3 },
        "2026-02": { total: 18, failed: 3, successPercentage: 83.3 },
        "2026-01": { total: 9, failed: 0, successPercentage: 100 },
        "2025-12": { total: 5, failed: 1, successPercentage: 80 },
        "2025-11": { total: 8, failed: 2, successPercentage: 75 },
      },
    },
  },
  userLookup: (login: string) => {
    const l = login.toLowerCase();
    let hash = 0;
    for (const ch of l) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
    const fullNames: Record<string, string> = {
      marvin: "Marvin Martian",
      jdoe: "John Doe",
    };
    const avatar = catImage(hash % 100000);
    return {
      login: l,
      displayName: fullNames[l] ?? l.charAt(0).toUpperCase() + l.slice(1),
      avatar,
      avatarUrl: avatar,
      level: Number(((hash % 1800) / 100).toFixed(2)),
      grade: "Cadet",
      location:
        l === "amelie" || l === "bdurand"
          ? "fu-c1-p1"
          : hash % 2 === 0
            ? "fu-r2-p3"
            : null,
    };
  },
  userProfile: (login: string): UserProfile => mockProfile(login),
  projectScaleTeams: (login: string, slug: string): ProjectScaleTeamsResponse => {
    const l = login.trim().toLowerCase();
    const target = slug.trim().toLowerCase();
    const profile = mockProfile(l);
    const own =
      l === mock.me.login
        ? mock.me.projects
        : { active: [], recent: [] as typeof mock.me.projects.recent };

    type Source = {
      id: number;
      slug: string | null;
      name: string;
      occurrence: number;
      status: "finished" | "in_progress";
      validated: boolean | null;
      finalMark: number | null;
      markedAt: string | null;
    };

    const profileSources: Source[] = [
      ...profile.projects.recent.map((p) => ({
        id: p.id as number,
        slug: p.slug,
        name: p.name,
        occurrence: p.occurrence,
        status: "finished" as const,
        validated: p.validated,
        finalMark: p.finalMark,
        markedAt: p.markedAt,
      })),
      ...profile.projects.active.map((p) => ({
        id: p.id as number,
        slug: p.slug,
        name: p.name,
        occurrence: p.occurrence,
        status: "in_progress" as const,
        validated: null,
        finalMark: null,
        markedAt: null,
      })),
    ];
    const ownSources: Source[] = [
      ...own.recent.map((p) => ({
        id: p.id as number,
        slug: p.slug,
        name: p.name,
        occurrence: p.occurrence,
        status: "finished" as const,
        validated: p.validated,
        finalMark: p.finalMark,
        markedAt: p.markedAt,
      })),
      ...own.active.map((p) => ({
        id: p.id as number,
        slug: p.slug,
        name: p.name,
        occurrence: p.occurrence,
        status: "in_progress" as const,
        validated: null,
        finalMark: null,
        markedAt: null,
      })),
    ];
    const raw = (l === mock.me.login ? ownSources : profileSources).filter(
      (p) => p.slug?.toLowerCase() === target && Number.isFinite(p.id),
    );

    const byId = new Map<number, Source>();
    for (const item of raw) if (!byId.has(item.id)) byId.set(item.id, item);

    const extraAttempts: Record<string, Source[]> = {
      "42next-born2beroot": [
        {
          id: 9001,
          slug: target,
          name: "Born2beroot",
          occurrence: 1,
          status: "finished",
          validated: false,
          finalMark: 25,
          markedAt: new Date(now - 27 * 86400000).toISOString(),
        },
      ],
      minishell: [
        {
          id: 9002,
          slug: target,
          name: "Minishell",
          occurrence: 0,
          status: "finished",
          validated: false,
          finalMark: 42,
          markedAt: new Date(now - 29 * 86400000).toISOString(),
        },
      ],
    };
    for (const extra of extraAttempts[target] ?? []) {
      if (!byId.has(extra.id)) byId.set(extra.id, extra);
    }

    const sources = [...byId.values()].sort(
      (a, b) =>
        a.occurrence - b.occurrence ||
        Date.parse(a.markedAt ?? "0") - Date.parse(b.markedAt ?? "0"),
    );

    const person = (personLogin: string, displayName?: string) => ({
      login: personLogin,
      displayName:
        displayName ??
        MOCK_NAMES[personLogin] ??
        personLogin.charAt(0).toUpperCase() + personLogin.slice(1),
      avatarUrl: catImage(mockHash(personLogin)),
    });

    const failFlags = [
      { id: 2, name: "Empty work", positive: false },
      { id: 3, name: "Incomplete work", positive: false },
      { id: 5, name: "Invalid compilation", positive: false },
      { id: 6, name: "Norme", positive: false },
      { id: 7, name: "Cheat", positive: false },
      { id: 8, name: "Crash", positive: false },
      { id: 11, name: "Concerning situation", positive: false },
      { id: 12, name: "Leaks", positive: false },
      { id: 13, name: "Forbidden function", positive: false },
      { id: 14, name: "Can't support / explain code", positive: false },
    ];

    const flagFor = (source: Source) => {
      if (source.validated) {
        return source.finalMark != null && source.finalMark >= 125
          ? { id: 9, name: "Outstanding project", positive: true }
          : { id: 1, name: "Ok", positive: true };
      }
      // Check-flag with 0%: the flag stays positive, the grade must stay red.
      if (target === "fly-in" && source.finalMark === 0) {
        return { id: 1, name: "Ok", positive: true };
      }
      return failFlags[Math.abs(source.id) % failFlags.length];
    };

    const correctors = ["amelie", "jdoe", "marvin", "bdurand"];
    const buildEvaluation = (
      source: Source,
      index: number,
      variant: number,
    ): ProjectScaleTeam => {
      const flag = flagFor(source);
      const correctorLogin =
        correctors[(index + variant) % correctors.length] === l
          ? correctors[(index + variant + 1) % correctors.length]
          : correctors[(index + variant) % correctors.length];
      const beginBase = source.markedAt
        ? Date.parse(source.markedAt)
        : now;
      const beginAt = new Date(
        beginBase - (variant + 1) * 3_600_000,
      ).toISOString();
      const mark = source.finalMark;
      return {
        id: 9000 + source.id * 10 + variant,
        beginAt,
        endAt: new Date(Date.parse(beginAt) + 900_000).toISOString(),
        durationMinutes: 15,
        grade: mark != null && mark >= 75 ? "ok" : "fail",
        finalMark: mark,
        flag,
        scale: { id: 2, name: "Standard", kind: "standard" },
        comment:
          variant === 0
            ? mark != null && mark >= 75
              ? "Good work, everything required is present."
              : "Some requirements are missing."
            : "Second evaluation: clean implementation and clear explanations.",
        feedback:
          variant === 0
            ? "Evaluator feedback from the defence."
            : "I learned a lot while debugging this project.",
        corrector: person(correctorLogin),
        correctorHidden: false,
        correcteds: [person(l, profile.displayName)],
        correctedsHidden: false,
        team: {
          id: 500 + source.id,
          name: `team-${l}`,
          projectId: 1000 + mockHash(target),
          finalMark: source.finalMark,
          users: [person(l, profile.displayName)],
        },
      };
    };

    const attempts = sources.map((source, index) => {
      const extraEvaluation =
        source.status === "finished" &&
        source.validated &&
        (target === "42next-born2beroot" || target === "minishell");
      const scaleTeams =
        source.status === "finished"
          ? [0, ...(extraEvaluation ? [1] : [])].map((variant) =>
              buildEvaluation(source, index, variant),
            )
          : [];
      return {
        projectsUserId: source.id,
        attempt: index + 1,
        finalMark: source.finalMark,
        scaleTeams,
      };
    });

    return {
      project: {
        id: 1000 + mockHash(target),
        name: sources[0]?.name ?? slug,
        slug: target,
      },
      attempts: attempts.reverse(),
    };
  },
  logtime: (login: string) => ({ days: mockLogtimeDays(login) }),
  outstanding: { 101: 3, 102: 1 } as Record<number, number>,
  friends: [
    {
      login: "amelie",
      displayName: "Jean-Baptiste Alexandre de La Rochefoucauld",
      avatar: catImage(2),
      customAvatar: null,
      avatarBg: "transparent",
      avatarPosX: 50,
      avatarPosY: 50,
      avatarScale: 100,
      level: 14.32,
      grade: "Member at 42cursus",
      isOnline: true,
      lastSeen: "fu-c1-p1",
      poolLabel: "06/2001",
      wallet: 2100,
      correctionPoints: 12,
      lastOnlineTimestamp: null,
    },
    {
      login: "bdurand",
      displayName: "Bob Durand",
      avatar: catImage(3),
      customAvatar: catImage(4),
      avatarBg: "#5b21b6",
      avatarPosX: 60,
      avatarPosY: 40,
      avatarScale: 130,
      level: 7.9,
      grade: "Learner",
      isOnline: true,
      lastSeen: "fu-c2-p2",
      poolLabel: null,
      wallet: 842,
      correctionPoints: 3,
      lastOnlineTimestamp: null,
    },
    {
      login: "cpetit",
      displayName: "Charlie Petit",
      avatar: catImage(5),
      customAvatar: null,
      avatarBg: "transparent",
      avatarPosX: 50,
      avatarPosY: 50,
      avatarScale: 100,
      level: 3.42,
      grade: null,
      isOnline: false,
      lastSeen: null,
      poolLabel: "12/2004",
      wallet: 150,
      correctionPoints: 0,
      lastOnlineTimestamp: now - 2 * 3600 * 1000,
    },
    {
      login: "dleroy",
      displayName: "Diana Leroy",
      avatar: catImage(6),
      customAvatar: null,
      avatarBg: "transparent",
      avatarPosX: 50,
      avatarPosY: 50,
      avatarScale: 100,
      level: 21.05,
      grade: "Member",
      isOnline: false,
      lastSeen: null,
      poolLabel: null,
      wallet: 3500,
      correctionPoints: 21,
      lastOnlineTimestamp: now - 86400000,
    },
    {
      login: "vmoreau",
      displayName: "Victor Moreau",
      avatar: catImage(7),
      customAvatar: null,
      avatarBg: "transparent",
      avatarPosX: 50,
      avatarPosY: 50,
      avatarScale: 100,
      level: 5.67,
      grade: "Member",
      isOnline: true,
      lastSeen: "fu-c3-p1",
      poolLabel: "06/2001",
      wallet: 5,
      correctionPoints: 1,
      lastOnlineTimestamp: null,
    },
  ],
  blob: {
    settings: {
      BETTER_INTRA_THEME: "light",
      PROFILE_THEME_PRESET: "lemonade",
      FRIENDS_LIST: ["amelie", "bdurand", "cpetit", "dleroy", "vmoreau"],
      SHOW_CUSTOM_AVATARS_IN_FRIENDS: true,
      PROFILE_USE_CUSTOM_COLOR: true,
      LOGTIME_CALENDAR_COLOR: "#a855f7",
      CLUSTERS_DEFAULT_ID: "fu",
    },
    revision: "mock",
  },
  sessions: {
    max: 20,
    sessions: [
      {
        id: "1",
        label: "Safari · iOS 27",
        name: "Blue Fox",
        current: true,
        createdAt: now - 3600 * 1000,
        lastUsedAt: now - 30 * 1000,
      },
      {
        id: "2",
        label: "Firefox 131",
        current: false,
        createdAt: now - 3 * 86400000,
        lastUsedAt: now - 2 * 3600 * 1000,
      },
    ],
  },
  events: [
    {
      id: 101,
      name: "🎓 Alumni Fireside Chat #20 with Antoine @Google Cloud and friends",
      beginAt: mins(5 * 24 * 60),
      endAt: mins(5 * 24 * 60 + 60),
      location: "Amphithéâtre",
      description:
        "Unsure what comes after 42? Get your answers from two 42 Alumni at the next Fireside Chat.\n\n• Antoine — 42 Paris, Senior Software Engineer @ Google Cloud\n• Mounia — 1337 Benguerir, Data Scientist @ CRSA\n\nJourneys, career choices, relocation, life after 42… Come ask your questions!",
      subscribers: 803,
      maxSubscribers: 1000,
      url: "https://events.intra.42.fr/events/101",
    },
    {
      id: 102,
      name: "⚙️ 42 Workspace: Docker for beginners",
      beginAt: mins(-20),
      endAt: mins(100),
      location: "Room 4.2",
      description:
        "Hands-on introduction to Docker: images, containers, volumes and compose. Bring your laptop.",
      subscribers: 42,
      maxSubscribers: null,
      url: "https://events.intra.42.fr/events/102",
    },
    {
      id: 103,
      name: "🛠 Hackathon: Neural link",
      beginAt: mins(26 * 60),
      endAt: mins(26 * 60 + 6 * 60),
      location: "The Hive",
      url: "https://events.intra.42.fr/events/103",
    },
    {
      id: 104,
      name: "🍝 Meetup: 42 Pasta Night",
      beginAt: mins(30),
      endAt: mins(150),
      location: null,
      url: "https://events.intra.42.fr/events/104",
    },
    {
      id: 105,
      name: "🧪 Mock event: Lorem ipsum dolor sit amet, consectetur adipiscing elit",
      beginAt: mins(3 * 24 * 60),
      endAt: mins(3 * 24 * 60 + 90),
      location: "Cluster Lorem",
      description:
        "Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.\n\nDuis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.\n\nSed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugit.\n\nNeque porro quisquam est, qui dolorem ipsum quia dolor sit amet, consectetur, adipisci velit, sed quia non numquam eius modi tempora incidunt ut labore et dolore magnam aliquam quaerat voluptatem.\n\nUt enim ad minima veniam, quis nostrum exercitationem ullam corporis suscipit laboriosam, nisi ut aliquid ex ea commodi consequatur? Quis autem vel eum iure reprehenderit qui in ea voluptate velit esse quam nihil molestiae consequatur.\n\nAt vero eos et accusamus et iusto odio dignissimos ducimus qui blanditiis praesentium voluptatum deleniti atque corrupti quos dolores et quas molestias excepturi sint occaecati cupiditate non provident, similique sunt in culpa qui officia deserunt mollitia animi, id est laborum et dolorum fuga.",
      subscribers: 12,
      maxSubscribers: 30,
      url: "https://events.intra.42.fr/events/105",
    },
    {
      id: 105,
      name: "📚 Exam: Final Exam",
      beginAt: mins(12 * 24 * 60),
      endAt: mins(12 * 24 * 60 + 4 * 60),
      location: "Cluster 1",
      url: "https://events.intra.42.fr/exams/105",
    },
  ],
  eventSubscribers: (id: number) => {
    const count = (id % 12) + 6;
    const names = [
      "alex",
      "sam",
      "jordan",
      "riley",
      "casey",
      "morgan",
      "taylor",
      "quinn",
      "avery",
      "drew",
      "robin",
      "jamie",
    ];
    return Array.from({ length: count }, (_, i) => {
      const login = `${names[(id + i) % names.length]}${id}${i}`;
      return {
        login,
        displayName: login.charAt(0).toUpperCase() + login.slice(1),
        avatar: catImage(id * 100 + i),
        location: (id + i) % 3 !== 0 ? "fu-r1-p2" : null,
      };
    });
  },
  studentsPage: (offset: number) => {
    const list: StudentEntry[] = [
      {
        login: "aberger",
        displayname: "Maximilien Alexandre de la Tour d'Auvergne",
        image_url: catImage(11),
        begin_at: mins(-20 * 24 * 60),
        blackholed_at: mins(90 * 24 * 60),
        active: true,
        alumni: false,
        pool_month: "july",
        pool_year: "2023",
        level: 21.42,
        correction_point: 9,
        wallet: 2310,
      },
      {
        login: "bdewit",
        displayname: "Brent de Wit",
        image_url: catImage(12),
        begin_at: mins(-30 * 24 * 60),
        blackholed_at: mins(200 * 24 * 60),
        active: true,
        alumni: false,
        pool_month: "july",
        pool_year: "2022",
        level: 17.02,
        correction_point: 14,
        wallet: 1520,
      },
      {
        login: "cdupont",
        displayname: "Camille Dupont",
        image_url: catImage(13),
        begin_at: mins(-500 * 24 * 60),
        blackholed_at: mins(-400 * 24 * 60),
        active: false,
        alumni: true,
        pool_month: "november",
        pool_year: "2019",
        level: 8.9,
        correction_point: 3,
        wallet: 120,
      },
      {
        login: "dlaurens",
        displayname: "Denis Laurens",
        image_url: catImage(14),
        begin_at: mins(-25 * 24 * 60),
        blackholed_at: null,
        active: false,
        alumni: true,
        pool_month: "february",
        pool_year: "2020",
        level: 12.5,
        correction_point: 0,
        wallet: 0,
      },
      {
        login: "emartel",
        displayname: "Elisa Martel",
        image_url: catImage(15),
        begin_at: mins(-15 * 24 * 60),
        blackholed_at: mins(30 * 24 * 60),
        active: true,
        alumni: false,
        pool_month: "july",
        pool_year: "2024",
        level: 9.31,
        correction_point: 6,
        wallet: 780,
      },
      {
        login: "fvanden",
        displayname: "Félix Vandenbroeck",
        image_url: catImage(16),
        begin_at: mins(-45 * 24 * 60),
        blackholed_at: mins(60 * 24 * 60),
        active: true,
        alumni: false,
        pool_month: "july",
        pool_year: "2023",
        level: 14.77,
        correction_point: 11,
        wallet: 1220,
      },
      {
        login: "gpeeters",
        displayname: "Gaël Peeters",
        image_url: catImage(17),
        begin_at: mins(-10 * 24 * 60),
        blackholed_at: mins(15 * 24 * 60),
        active: true,
        alumni: false,
        pool_month: "may",
        pool_year: "2025",
        level: 4.56,
        correction_point: 2,
        wallet: 350,
      },
      {
        login: "hclaeys",
        displayname: "Hugo Claeys",
        image_url: catImage(18),
        begin_at: mins(-60 * 24 * 60),
        blackholed_at: mins(5 * 24 * 60),
        active: true,
        alumni: false,
        pool_month: "november",
        pool_year: "2022",
        level: 19.88,
        correction_point: 22,
        wallet: 3100,
      },
      {
        login: "ijeunhomme",
        displayname: "Iris Jeunhomme",
        image_url: catImage(19),
        begin_at: mins(-400 * 24 * 60),
        blackholed_at: null,
        active: false,
        alumni: true,
        pool_month: "february",
        pool_year: "2019",
        level: 11.1,
        correction_point: 0,
        wallet: 0,
      },
      {
        login: "jvdberg",
        displayname: "Joren van den Berg",
        image_url: catImage(20),
        begin_at: mins(-5 * 24 * 60),
        blackholed_at: mins(400 * 24 * 60),
        active: true,
        alumni: false,
        pool_month: "october",
        pool_year: "2025",
        level: 2.1,
        correction_point: 1,
        wallet: 90,
      },
      {
        login: "kvermeulen",
        displayname: "Kim Vermeulen",
        image_url: catImage(21),
        begin_at: mins(-70 * 24 * 60),
        blackholed_at: mins(120 * 24 * 60),
        active: true,
        alumni: false,
        pool_month: "july",
        pool_year: "2022",
        level: 16.4,
        correction_point: 8,
        wallet: 2050,
      },
      {
        login: "lgeertsen",
        displayname: "Lena Geertsen",
        image_url: catImage(22),
        begin_at: mins(-12 * 24 * 60),
        blackholed_at: mins(2 * 24 * 60),
        active: true,
        alumni: false,
        pool_month: "may",
        pool_year: "2025",
        level: 5.02,
        correction_point: 4,
        wallet: 410,
      },
      {
        login: "mvanhoof",
        displayname: "Max Vanhoof",
        image_url: catImage(23),
        begin_at: mins(-800 * 24 * 60),
        blackholed_at: mins(-500 * 24 * 60),
        active: false,
        alumni: true,
        pool_month: "july",
        pool_year: "2018",
        level: 7.6,
        correction_point: 0,
        wallet: 0,
      },
      {
        login: "ndeclercq",
        displayname: "Noor De Clercq",
        image_url: catImage(24),
        begin_at: mins(-35 * 24 * 60),
        blackholed_at: mins(75 * 24 * 60),
        active: true,
        alumni: false,
        pool_month: "november",
        pool_year: "2022",
        level: 13.03,
        correction_point: 5,
        wallet: 910,
      },
      {
        login: "otheys",
        displayname: "Olivier Theys",
        image_url: catImage(25),
        begin_at: mins(-8 * 24 * 60),
        blackholed_at: mins(20 * 24 * 60),
        active: true,
        alumni: false,
        pool_month: "may",
        pool_year: "2025",
        level: 3.77,
        correction_point: 3,
        wallet: 260,
      },
      {
        login: "pstoffel",
        displayname: "Paul Stoffel",
        image_url: catImage(26),
        begin_at: mins(-500 * 24 * 60),
        blackholed_at: null,
        active: false,
        alumni: true,
        pool_month: "july",
        pool_year: "2019",
        level: 9.9,
        correction_point: 0,
        wallet: 0,
      },
      {
        login: "qjacobs",
        displayname: "Quinn Jacobs",
        image_url: catImage(27),
        begin_at: mins(-20 * 24 * 60),
        blackholed_at: mins(150 * 24 * 60),
        active: true,
        alumni: false,
        pool_month: "july",
        pool_year: "2023",
        level: 11.55,
        correction_point: 7,
        wallet: 640,
      },
      {
        login: "rsegers",
        displayname: "Robin Segers",
        image_url: catImage(28),
        begin_at: mins(-55 * 24 * 60),
        blackholed_at: mins(10 * 24 * 60),
        active: true,
        alumni: false,
        pool_month: "november",
        pool_year: "2022",
        level: 18.21,
        correction_point: 16,
        wallet: 2400,
      },
      {
        login: "slefevre",
        displayname: "Sara Lefèvre",
        image_url: catImage(29),
        begin_at: mins(-30 * 24 * 60),
        blackholed_at: mins(90 * 24 * 60),
        active: true,
        alumni: false,
        pool_month: "july",
        pool_year: "2022",
        level: 15.34,
        correction_point: 12,
        wallet: 1750,
      },
      {
        login: "tclaen",
        displayname: "Tessa Claen",
        image_url: catImage(30),
        begin_at: mins(-3 * 24 * 60),
        blackholed_at: mins(500 * 24 * 60),
        active: true,
        alumni: false,
        pool_month: "october",
        pool_year: "2025",
        level: 1.2,
        correction_point: 0,
        wallet: 30,
      },
    ];
    const start = Math.min(offset, list.length);
    return {
      total: list.length,
      active: list.filter((e) => e.active === true).length,
      filtered: list.length,
      offset: start,
      limit: 60,
      options: {
        intakes: [
          { month: 10, year: 2025, label: "October 2025" },
          { month: 5, year: 2025, label: "May 2025" },
          { month: 7, year: 2024, label: "July 2024" },
        ],
        poolYears: [2025, 2024, 2023, 2022, 2020, 2019, 2018],
      },
      data: list.slice(start, start + 60),
    };
  },
  future: [
    {
      login: "znew",
      displayname: "Zoë New",
      image_url: catImage(31),
      begin_at: mins(45 * 24 * 60),
      active: true,
      pool_month: "october",
      pool_year: "2026",
    },
    {
      login: "yfresh",
      displayname: "Yann Fresh",
      image_url: catImage(32),
      begin_at: mins(80 * 24 * 60),
      active: true,
      pool_month: "january",
      pool_year: "2027",
    },
  ],
};

// Test hook: `?mock&campus=<id>` overrides the mock campus so the Belgium-only
// features (Students, Clusters) can be exercised for other campuses.
if (mockMode) {
  const campus = Number(
    new URLSearchParams(window.location.search).get("campus"),
  );
  if (Number.isFinite(campus) && campus > 0) {
    (mock.me as { campusId: number | null }).campusId = campus;
  }
}

// ---------------------------------------------------------------------------
// Cluster fixtures. They live here (not next to the production code) so the
// whole set disappears from production builds along with this module.
// ---------------------------------------------------------------------------

const MOCK_PEOPLE: { login: string; name: string }[] = [
  { login: "nponchon", name: "Nicolas Ponchon" },
  { login: "arobion", name: "Alice Robion" },
  { login: "clemarche", name: "Clément Le Marchand" },
  { login: "mferreir", name: "Marco Ferreira" },
  { login: "jdupont", name: "Julien Dupont" },
  { login: "svandenb", name: "Sophie Van Den Berg" },
  { login: "akadri", name: "Amina Kadri" },
  { login: "lmoreau", name: "Louis Moreau" },
  { login: "tlecoq", name: "Théo Lecocq" },
  { login: "ebastien", name: "Emma Bastien" },
  { login: "ghubert", name: "Gaëtan Hubert" },
  { login: "vmarquet", name: "Victor Marquet" },
  // Keep the clusters fixtures testable: one self seat and two friends.
  { login: "mock.user", name: "Mock User" },
  { login: "amelie", name: "Jean-Baptiste Alexandre de La Rochefoucauld" },
  { login: "vmoreau", name: "Victor Moreau" },
];

const MOCK_HOSTS = [
  "fu-r1-p1",
  "fu-r1-p2",
  "fu-r2-p3",
  "fu-r5-p5",
  "fu-r10-p1",
  "fu-c1-p1",
  "fu-c2-p2",
  "fu-c3-p1",
  "fu-c4-p1",
];

/** Occupancy fixtures for `?mock`: one self seat and two friends. */
export function mockOccupancy(): OccupancyEntry[] {
  return MOCK_PEOPLE.map((p, i) => ({
    host: i % 4 === 3 ? `wifi-${i + 1}` : MOCK_HOSTS[i % MOCK_HOSTS.length],
    login: p.login,
    name: p.name,
    cdn_uri: catImage(i),
    begin_at: new Date(Date.now() - (i * 17 + 4) * 60_000).toISOString(),
    end_at: null,
  }));
}

const MOCK_REPORTS: SeatReport[] = [
  {
    host: "fu-r1-p2",
    cluster: "fu",
    components: [
      {
        component: "boot",
        status: "broken",
        updatedAt: Date.now() - 5 * 60_000,
        confirmations: 2,
        reporter: "mock.user",
      },
    ],
  },
  {
    host: "fu-r2-p3",
    cluster: "fu",
    components: [
      {
        component: "keyboard",
        status: "broken",
        updatedAt: Date.now() - 20 * 60_000,
        confirmations: 1,
        reporter: "mock.user",
      },
      {
        component: "computer",
        status: "works",
        updatedAt: Date.now() - 20 * 60_000,
        confirmations: 1,
        reporter: null,
      },
    ],
  },
  {
    host: "fu-r4-p1",
    cluster: "fu",
    components: [
      {
        component: "network",
        status: "broken",
        updatedAt: Date.now() - 45 * 60_000,
        confirmations: 1,
        reporter: "arobion",
      },
    ],
  },
  {
    host: "fu-r4-p5",
    cluster: "fu",
    components: [
      {
        component: "computer",
        status: "broken",
        updatedAt: Date.now() - 90 * 60_000,
        confirmations: 3,
        reporter: "clemarche",
      },
    ],
  },
  {
    // Empty seat: shows the USB-C badge on the map.
    host: "fu-r4-p6",
    cluster: "fu",
    components: [
      {
        component: "usbc",
        status: "works",
        updatedAt: Date.now() - 3 * 60 * 60_000,
        confirmations: 1,
        reporter: "mferreir",
      },
    ],
  },
];

let mockReports: SeatReport[] = MOCK_REPORTS.map((seat) => ({
  ...seat,
  components: seat.components.map((component) => ({ ...component })),
}));

type MockHistoryEvent = SeatReportEvent & { host: string };

const mockHistory: MockHistoryEvent[] = MOCK_REPORTS.flatMap((seat) =>
  seat.components.map((component) => ({
    host: seat.host,
    component: component.component,
    status: component.status,
    createdAt: component.updatedAt,
    reporter: component.reporter,
  })),
);

/** Current cluster reports for `?mock`. */
export function mockSeatReports(): SeatReport[] {
  return mockReports;
}

/** Status-change history for one seat in `?mock`, newest first. */
export function mockSeatHistory(host: string): SeatReportEvent[] {
  return mockHistory
    .filter((event) => event.host === host)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 50)
    .map(({ host: _host, ...event }) => event);
}

/** STIB board around Gare Centrale, with times relative to now so the home
 *  card can be exercised in `?mock` without the worker. */
export function mockTransitBoard(): TransitBoard {
  const now = Date.now();
  const at = (minutes: number): string =>
    new Date(now + minutes * 60_000).toISOString();

  return {
    area: "gare-centrale",
    label: "Gare Centrale",
    updatedAt: now,
    sourceUpdatedAt: new Date(now - 20_000).toISOString(),
    stops: [
      {
        id: "8022",
        name: "GARE CENTRALE",
        lat: 50.8459,
        lon: 4.3571,
        distanceM: 18,
        departures: [
          {
            lineId: "1",
            mode: "metro",
            color: "#b5378c",
            textColor: "#ffffff",
            destination: "STOCKEL",
            at: at(2),
          },
          {
            lineId: "1",
            mode: "metro",
            color: "#b5378c",
            textColor: "#ffffff",
            destination: "STOCKEL",
            at: at(9),
          },
          {
            lineId: "5",
            mode: "metro",
            color: "#f6a90b",
            textColor: "#ffffff",
            destination: "HERRMANN-DEBROUX",
            at: at(4),
          },
          {
            lineId: "5",
            mode: "metro",
            color: "#f6a90b",
            textColor: "#ffffff",
            destination: "HERRMANN-DEBROUX",
            at: at(12),
          },
        ],
      },
      {
        id: "6444",
        name: "GARE CENTRALE",
        lat: 50.8456,
        lon: 4.3566,
        distanceM: 62,
        departures: [
          {
            lineId: "38",
            mode: "bus",
            color: null,
            textColor: null,
            destination: "HEROS",
            at: at(1),
          },
          {
            lineId: "38",
            mode: "bus",
            color: null,
            textColor: null,
            destination: "HEROS",
            at: at(11),
          },
          {
            lineId: "71",
            mode: "bus",
            color: "#4c8b33",
            textColor: "#ffffff",
            destination: "DELTA",
            at: at(5),
          },
          {
            lineId: "71",
            mode: "bus",
            color: "#4c8b33",
            textColor: "#ffffff",
            destination: "DELTA",
            at: at(17),
          },
          {
            lineId: "95",
            mode: "bus",
            color: null,
            textColor: null,
            destination: "WIENER",
            at: at(7),
          },
        ],
      },
    ],
    meta: {
      nearbyStops: 2,
      stops: 2,
      departures: 9,
      upstreamRows: 1216,
    },
  };
}

/** Persists a submitted batch in mock mode so the reports stay coherent. */ export function mockRecordSeatReports(
  seats: SeatReport[],
  host: string,
  entries: { component: SeatComponentKey; status: SeatComponentStatus }[],
  reporter: string | null,
): void {
  mockReports = seats.map((seat) => ({
    ...seat,
    components: seat.components.map((component) => ({ ...component })),
  }));
  const now = Date.now();
  mockHistory.push(
    ...entries.map((entry) => ({
      host,
      component: entry.component,
      status: entry.status,
      createdAt: now,
      reporter,
    })),
  );
}
