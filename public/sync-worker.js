// Flashbak's own part of the service worker (Q18, D-005), loaded by Alepha's
// $serviceWorker through importScripts (see src/web/AppRouter.ts). The
// framework's worker does the offline part (shell, build files, never /api);
// this file only adds what is the app's own. Plain JavaScript: importScripts
// takes files of public/ as they are.
//
// - Background Sync on Android: sends the shots waiting in IndexedDB. A bonus
//   only; the page sends them too, on load, when online and on a timer.
// - Drops the cache of the hand-written worker this replaced (flashbak-v1):
//   the framework only cleans its own (alepha-offline:*).

const SYNC_TAG = "flashbak-upload"; // = SYNC_TAG in src/web/camera/useShotQueue.ts
const DB_NAME = "flashbak"; // = DB_NAME in src/web/camera/shotStore.ts
const STORE = "shots"; // = STORE in src/web/camera/shotStore.ts
const LEGACY_CACHE = "flashbak-v1";

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.delete(LEGACY_CACHE).catch(() => undefined));
});

const openDb = () =>
  new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () =>
      req.result.createObjectStore(STORE, { keyPath: "clientId" });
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
  status === 401 ||
  status === 408 ||
  status === 425 ||
  status === 429 ||
  status >= 500;

const sendWaitingShots = async () => {
  const db = await openDb();
  const shots = await inStore(db, "readonly", (s) => s.getAll());
  shots.sort((a, b) => a.shotNumber - b.shotNumber);
  for (const shot of shots) {
    const form = new FormData();
    form.append("clientId", shot.clientId);
    form.append("shotNumber", String(shot.shotNumber));
    form.append("capturedAt", shot.capturedAt);
    form.append(
      "full",
      new File([shot.full], `${shot.clientId}-full.jpg`, {
        type: "image/jpeg",
      }),
    );
    form.append(
      "album",
      new File([shot.album], `${shot.clientId}-album.jpg`, {
        type: "image/jpeg",
      }),
    );
    // A network error throws: the browser tries the sync again later.
    const response = await fetch("/api/guest/photos", {
      method: "POST",
      body: form,
      credentials: "same-origin",
    });
    if (retryable(response.status))
      throw new Error(`Retry later (${response.status})`);
    // Stored, or refused for good: either way it leaves the phone.
    await inStore(db, "readwrite", (s) => s.delete(shot.clientId));
  }
};

self.addEventListener("sync", (event) => {
  if (event.tag === SYNC_TAG) event.waitUntil(sendWaitingShots());
});
