import { getSession, workerFetch, workerUrl } from "./api.ts";
import { clearPendingPush, readPendingPush } from "./lib/push-store.ts";
import { writePushState } from "./lib/push-state.ts";

/** Account that registered the browser's current push subscription. */
const PUSH_OWNER_KEY = "ft_pwa_push_login";

function readPushOwner(): string | null {
  try {
    return localStorage.getItem(PUSH_OWNER_KEY);
  } catch {
    return null;
  }
}

function clearPushOwner(): void {
  try {
    localStorage.removeItem(PUSH_OWNER_KEY);
  } catch {
    /* ignore */
  }
}

function ownerMatchesSession(): boolean {
  const owner = readPushOwner();
  const session = getSession();
  if (!owner || !session) return false;
  return owner === session.login.trim().toLowerCase();
}

function setPushOwner(login: string): void {
  try {
    localStorage.setItem(PUSH_OWNER_KEY, login.trim().toLowerCase());
  } catch {
    /* ignore */
  }
}

export function pushSupported(): boolean {
  return (
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const normalized = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(normalized);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** IANA timezone of this device. Sent with every push registration so the
 *  worker renders eval times locally — service workers report UTC on Android. */
export function deviceTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return null;
  try {
    // Android WebAPKs can otherwise keep serving an outdated sw.js from cache,
    // which left installed apps rendering the server's UTC fallback time.
    const reg = await navigator.serviceWorker.register("/sw.js", {
      updateViaCache: "none",
    });
    reg.update().catch(() => {
      /* best effort */
    });
    reg.addEventListener("updatefound", () => {
      const worker = reg.installing;
      worker?.addEventListener("statechange", () => {
        if (
          worker.state === "installed" &&
          navigator.serviceWorker.controller
        ) {
          worker.postMessage({ type: "SKIP_WAITING" });
        }
      });
    });
    return reg;
  } catch {
    return null;
  }
}

export async function getExistingSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

export async function enablePush(): Promise<void> {
  // iOS requires the permission prompt to be requested from the user gesture
  // (Apple docs: "call the push subscription method immediately from the
  // gesture's event handler code"). Ask first, before any other async work.
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error("permission_denied");

  const reg = await registerServiceWorker();
  if (!reg) throw new Error("no_service_worker");
  await navigator.serviceWorker.ready;

  const keyRes = await fetch(workerUrl("/api/v1/public/push/key"));
  const { publicKey } = (await keyRes.json()) as { publicKey?: string };
  if (!publicKey) throw new Error("push_not_configured");

  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    }));

  const json = sub.toJSON();
  await postSubscription(json);
  await clearPendingPush().catch(() => {});
}

/** Unsubscribes this browser and removes the endpoint from the signed-in
 *  account on the worker. Safe to call during logout while the session is
 *  still valid; local push state is cleared even if the request fails. */
export async function disablePush(): Promise<void> {
  try {
    if (!pushSupported()) return;
    let reg: ServiceWorkerRegistration | null | undefined;
    try {
      reg = await navigator.serviceWorker.getRegistration();
    } catch {
      return;
    }
    const sub = await reg?.pushManager.getSubscription();
    if (!sub) return;
    try {
      await workerFetch("/api/v1/private/push/unsubscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: sub.endpoint }),
      });
    } catch {
      /* best effort */
    }
    try {
      await sub.unsubscribe();
    } catch {
      /* best effort */
    }
  } finally {
    clearPushOwner();
    writePushState(false);
  }
}

/** Drops the browser subscription without calling the worker. Used when the
 *  session expired or changed and the old account can no longer be told. */
export async function discardPushSubscription(): Promise<void> {
  try {
    await clearPendingPush();
  } catch {
    /* ignore */
  }
  try {
    if (pushSupported()) {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      await sub?.unsubscribe();
    }
  } catch {
    /* ignore */
  } finally {
    clearPushOwner();
    writePushState(false);
  }
}

/** Stops notifications for a different account before it signs in on this device. */
export async function reconcilePushOwner(): Promise<void> {
  const owner = readPushOwner();
  const session = getSession();
  if (!owner || !session) return;
  if (owner === session.login.trim().toLowerCase()) return;
  await discardPushSubscription();
}

async function postSubscription(sub: {
  endpoint?: string;
  keys?: { p256dh?: string; auth?: string };
}): Promise<void> {
  const res = await workerFetch("/api/v1/private/push/subscribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      endpoint: sub.endpoint,
      keys: sub.keys,
      timeZone: deviceTimeZone(),
    }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const login = getSession()?.login;
  if (login) setPushOwner(login);
}

/** Re-registers a subscription the service worker rotated while we were closed. */
export async function syncPushSubscription(): Promise<void> {
  if (!pushSupported()) return;
  if (!ownerMatchesSession()) return;
  const pending = await readPendingPush();
  if (!pending) return;
  try {
    await postSubscription(pending);
    await clearPendingPush();
  } catch {
    /* keep it pending for the next attempt */
  }
}

/** Idempotently re-registers the current subscription with the worker. */
export async function ensurePushSubscription(): Promise<void> {
  if (!pushSupported()) return;
  if (typeof Notification === "undefined") return;
  if (Notification.permission !== "granted") return;
  // Only heal a subscription that was explicitly enabled for this account.
  if (!ownerMatchesSession()) return;
  const sub = await getExistingSubscription();
  if (!sub) return;
  try {
    await postSubscription(sub.toJSON());
  } catch {
    /* best effort */
  }
}

/** Fires when the service worker re-subscribed and the page should re-sync. */
export function onPushSubscriptionChange(cb: () => void): void {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.addEventListener("message", (e: MessageEvent) => {
    if (
      (e.data as { type?: string } | null)?.type === "push-subscription-changed"
    ) {
      cb();
    }
  });
}

export interface PushTestResult {
  ok: boolean;
  status: number;
  host?: string;
  reason?: string;
}

export async function sendTest(
  variant?: "booked" | "revealed",
): Promise<PushTestResult> {
  // Send to THIS device's own subscription, otherwise the worker would pick
  // the first stored one (e.g. a desktop browser) and the test is meaningless.
  const sub = await getExistingSubscription();
  if (!sub) throw new Error("no_subscription");
  const json = sub.toJSON();

  const res = await workerFetch("/api/v1/private/push/test", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      endpoint: json.endpoint,
      keys: json.keys,
      variant,
      timeZone: deviceTimeZone(),
    }),
  });
  let data: Partial<PushTestResult> = {};
  try {
    data = (await res.json()) as Partial<PushTestResult>;
  } catch {
    /* non-JSON response */
  }
  return {
    ok: Boolean(data.ok),
    status: typeof data.status === "number" ? data.status : res.status,
    host: data.host,
    reason: data.reason,
  };
}

export interface EvalTrackingResult {
  tracked: boolean;
  reason?: string;
}

/** Tells the worker whether this device still wants evals tracked. Enabling
 *  only sticks once a test push has been delivered (gated server-side via
 *  `pushTestedAt`). Disabling keeps tracking while another device still has a
 *  subscription. */
export async function syncEvalTracking(
  enabled: boolean,
): Promise<EvalTrackingResult> {
  const res = await workerFetch("/api/v1/private/evaluations?action=sync", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ enabled }),
  });
  let data: { tracked?: unknown; reason?: unknown } = {};
  try {
    data = (await res.json()) as { tracked?: unknown; reason?: unknown };
  } catch {
    /* non-JSON response */
  }
  return {
    tracked: data.tracked === true,
    reason: typeof data.reason === "string" ? data.reason : undefined,
  };
}

export interface EnablePushResult {
  /** The test notification was accepted by the push service. */
  delivered: boolean;
  /** This device still has a usable push subscription. */
  subscribed: boolean;
  /** The worker now has eval tracking enabled for this account. */
  tracked: boolean;
  status: number;
  host?: string;
  reason?: string;
}

/** Subscribes this device then verifies delivery with a test push. Permanent
 *  push-service rejections roll the subscription back; transient failures keep
 *  it so a working device is not disabled by a 429/5xx/network blip. */
export async function enablePushWithTest(): Promise<EnablePushResult> {
  await enablePush();
  let res: PushTestResult;
  try {
    res = await sendTest();
  } catch {
    const sub = await getExistingSubscription().catch(() => null);
    return {
      delivered: false,
      subscribed: Boolean(sub),
      tracked: false,
      status: 0,
    };
  }
  if (!res.ok) {
    const permanent =
      res.status === 403 || res.status === 404 || res.status === 410;
    if (permanent) {
      try {
        await disablePush();
      } catch {
        /* best effort */
      }
    }
    return {
      delivered: false,
      subscribed: !permanent,
      tracked: false,
      status: res.status,
      host: res.host,
      reason: res.reason,
    };
  }
  let tracked = false;
  try {
    tracked = (await syncEvalTracking(true)).tracked;
  } catch {
    /* tracking is best effort; notification delivery already succeeded */
  }
  return {
    delivered: true,
    subscribed: true,
    tracked,
    status: res.status,
    host: res.host,
    reason: res.reason,
  };
}

export interface EvalTrackingStatus {
  tracked: boolean;
  pushTestedAt: number | null;
  subscriptions: number;
}

/** Read-only snapshot of the worker's eval tracking state, for the debug page. */
export async function evalTrackingStatus(): Promise<EvalTrackingStatus> {
  const res = await workerFetch("/api/v1/private/evaluations?action=status", {
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as Partial<EvalTrackingStatus>;
  return {
    tracked: data.tracked === true,
    pushTestedAt:
      typeof data.pushTestedAt === "number" ? data.pushTestedAt : null,
    subscriptions:
      typeof data.subscriptions === "number" ? data.subscriptions : 0,
  };
}

/** Re-asserts eval tracking on app open when this device has push enabled.
 *  The worker no-ops until a test has been delivered. */
export async function syncEvalTrackingIfEnabled(): Promise<void> {
  if (!pushSupported()) return;
  if (typeof Notification === "undefined") return;
  if (Notification.permission !== "granted") return;
  if (!ownerMatchesSession()) return;
  const sub = await getExistingSubscription();
  if (!sub) return;
  try {
    await syncEvalTracking(true);
  } catch {
    /* best effort */
  }
}
