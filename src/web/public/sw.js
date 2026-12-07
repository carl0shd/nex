const CACHE = "nex-shell-v1";
const SHELL = [
  "/",
  "/manifest.webmanifest",
  "/mobile-icons/180.png",
  "/mobile-icons/192.png",
  "/mobile-icons/512.png",
];
const NEVER = ["/api/", "/ws", "/nex-file/", "/preview/", "/@", "/node_modules/", "/src/"];
const HASHED_ASSET = /^\/assets\/.+-[A-Za-z0-9_-]{8,}\.[a-z0-9]+$/;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

// With Nex closed, Tailscale answers 502, so any failed answer falls back to the cached shell.
async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  const response = await fetch(request).catch(() => null);
  if (response?.ok) {
    if (new URL(request.url).pathname === "/") await cache.put("/", response.clone());
    return response;
  }
  const cached = await cache.match("/");
  if (cached) return cached;
  return response ?? Response.error();
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (NEVER.some((prefix) => url.pathname.startsWith(prefix))) return;
  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request));
    return;
  }
  if (HASHED_ASSET.test(url.pathname)) event.respondWith(cacheFirst(request));
});

const SESSION_ID = /^[\w-]{1,128}$/;

function readPush(data) {
  try {
    const payload = data?.json();
    if (payload && typeof payload.title === "string" && typeof payload.body === "string") {
      const sessionId = SESSION_ID.test(payload.sessionId ?? "") ? payload.sessionId : null;
      return { title: payload.title, body: payload.body, sessionId };
    }
  } catch {
    // An unreadable push still has to show something, or iOS drops the subscription.
  }
  return { title: "Nex", body: "Something needs you", sessionId: null };
}

self.addEventListener("push", (event) => {
  const { title, body, sessionId } = readPush(event.data);
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/mobile-icons/192.png",
      data: { sessionId },
      ...(sessionId && { tag: sessionId, renotify: true }),
    }),
  );
});

async function openTask(sessionId) {
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const client = windows.find((item) => new URL(item.url).origin === self.location.origin);
  if (client) {
    await client.focus();
    if (sessionId) client.postMessage({ type: "open-task", sessionId });
    return;
  }
  await self.clients.openWindow(sessionId ? `/#/task/${encodeURIComponent(sessionId)}` : "/");
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const sessionId = event.notification.data?.sessionId ?? null;
  event.waitUntil(openTask(sessionId));
});
