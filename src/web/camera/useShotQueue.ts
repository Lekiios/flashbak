import { useClient } from "alepha/react";
import { useEffect, useRef, useState } from "react";

import type { GuestController } from "../../api/controllers/GuestController.ts";
import { statusOf } from "../statusOf.ts";
import {
  isRetryable,
  type PendingShot,
  type QueueEvent,
  type SendResult,
  ShotQueue,
} from "./ShotQueue.ts";
import { MemoryShotStore, openShotStore } from "./shotStore.ts";

/** A timer on top of load, online and visibility (D-005). */
const RETRY_EVERY_MS = 30_000;

/** Shared with the service worker (public/sync-worker.js). */
export const SYNC_TAG = "flashbak-upload";

const asFile = (blob: Blob, name: string) =>
  new File([blob], name, { type: "image/jpeg" });

/** Android's Background Sync, a bonus: never the only way shots leave (D-005). */
const askBackgroundSync = async () => {
  try {
    const registration = await navigator.serviceWorker?.ready;
    const sync = (
      registration as
        | (ServiceWorkerRegistration & {
            sync?: { register: (tag: string) => Promise<void> };
          })
        | undefined
    )?.sync;
    await sync?.register(SYNC_TAG);
  } catch {
    // No service worker or no Background Sync (iOS): the page sends them.
  }
};

/**
 * One queue for the whole page, so shots keep going to the lab when the
 * camera screen gives way to another. Shots are saved in IndexedDB before
 * anything else, and whatever an earlier visit left is sent on load.
 */
export const useShotQueue = (onEvent: (event: QueueEvent) => void) => {
  const api = useClient<GuestController>();
  const [pending, setPending] = useState(0);
  const pendingRef = useRef(0);
  pendingRef.current = pending;
  const listener = useRef(onEvent);
  listener.current = onEvent;
  const queue = useRef<Promise<{ queue: ShotQueue; kept: boolean }>>(undefined);

  const send = async (shot: PendingShot): Promise<SendResult> => {
    try {
      const res = await api.uploadShot({
        body: {
          clientId: shot.clientId,
          shotNumber: shot.shotNumber,
          capturedAt: shot.capturedAt,
          full: asFile(shot.full, `${shot.clientId}-full.jpg`),
          album: asFile(shot.album, `${shot.clientId}-album.jpg`),
        },
      });
      return { ok: true, roll: res.roll };
    } catch (error) {
      const status = statusOf(error);
      return { ok: false, retry: isRetryable(status), status };
    }
  };

  // Opened in the browser only: the page is rendered on the server too.
  const get = () =>
    (queue.current ??= openShotStore().then((store) => ({
      queue: new ShotQueue(store, send, (event) => {
        setPending(event.pending);
        listener.current(event);
      }),
      kept: !(store instanceof MemoryShotStore),
    })));

  useEffect(() => {
    void get().then(({ queue }) => queue.load());
    const flush = () => {
      if (!document.hidden) void get().then(({ queue }) => queue.flush());
    };
    const timer = setInterval(flush, RETRY_EVERY_MS);
    // Only when the phone cannot keep shots (private mode without IndexedDB).
    let kept = true;
    void get().then((q) => {
      kept = q.kept;
    });
    const warn = (event: BeforeUnloadEvent) => {
      if (!kept && pendingRef.current > 0) event.preventDefault();
    };
    window.addEventListener("online", flush);
    document.addEventListener("visibilitychange", flush);
    window.addEventListener("beforeunload", warn);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", flush);
      document.removeEventListener("visibilitychange", flush);
      window.removeEventListener("beforeunload", warn);
      void queue.current?.then(({ queue }) => queue.dispose());
    };
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- once per page
  }, []);

  return {
    pending,
    add: async (shot: PendingShot) => {
      const { queue } = await get();
      await queue.add(shot);
      void askBackgroundSync();
    },
  };
};
