// Flashbak service worker (Q18, D-005). Plain JavaScript: Alepha has no PWA
// module (D-001), and this file is served as is from public/.
//
// - The page itself: network first, the last copy when offline, so the camera
//   reopens without network after a first visit.
// - Hashed build files (entry.*, chunk.*, asset.*): cache first, they never change.
// - /api: never cached.
// - Background Sync on Android: sends the shots waiting in IndexedDB. A bonus
//   only; the page sends them too, on load, when online and on a timer.

const CACHE = "flashbak-v1";
const PAGE = "/";
const SYNC_TAG = "flashbak-upload"; // = SYNC_TAG in src/web/camera/useShotQueue.ts
const DB_NAME = "flashbak"; // = DB_NAME in src/web/camera/shotStore.ts
const STORE = "shots";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.add(PAGE))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

const isBuildFile = (url) => /^\/(entry|chunk|asset)\.[\w-]+\.(js|css)$/.test(url.pathname);

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(CACHE).then((cache) => cache.put(PAGE, copy));
          }
          return response;
        })
        .catch(() =>
          caches.match(PAGE).then((cached) => cached ?? Response.error()),
        ),
    );
    return;
  }

  if (isBuildFile(url) || url.pathname === "/favicon.svg") {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ??
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              void caches.open(CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          }),
      ),
    );
  }
});

// --- Background Sync (Android) ----------------------------------------------

const openDb = () =>
  new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "clientId" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

const inStore = (db, mode, run) =>
  new Promise((resolve, reject) => {
    const req = run(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

// Same rule as isRetryable in src/web/camera/ShotQueue.ts.
const retryable = (status) =>
  status === 401 || status === 408 || status === 429 || status >= 500;

const sendWaitingShots = async () => {
  const db = await openDb();
  const shots = await inStore(db, "readonly", (s) => s.getAll());
  shots.sort((a, b) => a.shotNumber - b.shotNumber);
  for (const shot of shots) {
    const form = new FormData();
    form.append("clientId", shot.clientId);
    form.append("shotNumber", String(shot.shotNumber));
    form.append("capturedAt", shot.capturedAt);
    form.append("full", new File([shot.full], `${shot.clientId}-full.jpg`, { type: "image/jpeg" }));
    form.append("album", new File([shot.album], `${shot.clientId}-album.jpg`, { type: "image/jpeg" }));
    // A network error throws: the browser tries the sync again later.
    const response = await fetch("/api/guest/photos", {
      method: "POST",
      body: form,
      credentials: "same-origin",
    });
    if (retryable(response.status)) throw new Error(`Retry later (${response.status})`);
    // Stored, or refused for good: either way it leaves the phone.
    await inStore(db, "readwrite", (s) => s.delete(shot.clientId));
  }
};

self.addEventListener("sync", (event) => {
  if (event.tag === SYNC_TAG) event.waitUntil(sendWaitingShots());
});
