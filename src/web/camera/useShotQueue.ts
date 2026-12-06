import { useClient } from "alepha/react";
import { useEffect, useRef, useState } from "react";

import type { GuestController } from "../../api/controllers/GuestController.ts";
import { statusOf } from "../statusOf.ts";
import {
  isRetryable,
  type PendingShot,
  type QueueEvent,
  ShotQueue,
} from "./ShotQueue.ts";

const asFile = (blob: Blob, name: string) =>
  new File([blob], name, { type: "image/jpeg" });

/**
 * One queue for the whole page, so shots keep going to the lab when the
 * camera screen gives way to the roll-full one. Retried when the phone comes
 * back online or back to the page (D-005).
 */
export const useShotQueue = (onEvent: (event: QueueEvent) => void) => {
  const api = useClient<GuestController>();
  const [pending, setPending] = useState(0);
  const listener = useRef(onEvent);
  listener.current = onEvent;

  const queue = useRef<ShotQueue>(undefined);
  queue.current ??= new ShotQueue(
    async (shot: PendingShot) => {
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
    },
    (event) => {
      setPending(event.pending);
      listener.current(event);
    },
  );

  useEffect(() => {
    const current = queue.current;
    const flush = () => {
      if (!document.hidden) void current?.flush();
    };
    // Closing the tab would lose what is not sent yet (no IndexedDB until E3).
    const warn = (event: BeforeUnloadEvent) => {
      if (current?.pending) event.preventDefault();
    };
    window.addEventListener("online", flush);
    document.addEventListener("visibilitychange", flush);
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("online", flush);
      document.removeEventListener("visibilitychange", flush);
      window.removeEventListener("beforeunload", warn);
      current?.dispose();
    };
  }, []);

  return {
    pending,
    add: (shot: PendingShot) => queue.current?.add(shot),
  };
};
