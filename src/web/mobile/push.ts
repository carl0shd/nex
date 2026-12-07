import { pushKey, pushSubscribe, pushUnsubscribe } from "./bridge";
import { keyBytes, sameKey } from "./push-key";

export type PushPermission = NotificationPermission | "unsupported";

export function pushPermission(): PushPermission {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return "unsupported";
  if (typeof Notification === "undefined") return "unsupported";
  return Notification.permission;
}

let keyRequest: Promise<Uint8Array<ArrayBuffer>> | null = null;

export function prefetchPushKey(): Promise<Uint8Array<ArrayBuffer>> {
  keyRequest ??= pushKey()
    .then(keyBytes)
    .catch((error: unknown) => {
      keyRequest = null;
      throw error;
    });
  return keyRequest;
}

const READY_TIMEOUT_MS = 10_000;

function workerReady(): Promise<ServiceWorkerRegistration> {
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("The service worker isn't running")), READY_TIMEOUT_MS),
    ),
  ]);
}

async function freshSubscription(key: Uint8Array<ArrayBuffer>): Promise<PushSubscription> {
  const registration = await workerReady();
  const existing = await registration.pushManager.getSubscription();
  if (existing && sameKey(existing.options.applicationServerKey, key)) return existing;
  await existing?.unsubscribe();
  return registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
}

async function subscribe(): Promise<void> {
  const subscription = await freshSubscription(await prefetchPushKey());
  await pushSubscribe(subscription.toJSON());
}

// iOS only asks from inside the tap, so permission comes before any await.
export async function turnOnPush(): Promise<PushPermission> {
  if (pushPermission() === "unsupported") return "unsupported";
  const permission = await Notification.requestPermission();
  if (permission === "granted") await subscribe();
  return permission;
}

export function syncPush(): Promise<void> {
  const permission = pushPermission();
  if (permission === "granted") return subscribe().catch(() => {});
  if (permission === "denied") return pushUnsubscribe().catch(() => {});
  return Promise.resolve();
}
