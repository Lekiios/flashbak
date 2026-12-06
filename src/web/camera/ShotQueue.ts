import type { Infer } from "alepha";

import type { rollSchema } from "../../api/schemas/guestStateSchema.ts";
import type { ShotStore } from "./shotStore.ts";

type Roll = Infer<typeof rollSchema>;

/** A shot taken on the phone and not yet confirmed stored by the server. */
export interface PendingShot {
  clientId: string;
  shotNumber: number;
  capturedAt: string;
  full: Blob;
  album: Blob;
}

export type SendResult =
  | { ok: true; roll: Roll }
  | { ok: false; retry: boolean; status?: number };

export type QueueEvent =
  | { type: "stored"; shotNumber: number; roll: Roll; pending: number }
  | { type: "refused"; shotNumber: number; status?: number; pending: number }
  | { type: "waiting"; pending: number }
  | { type: "added"; pending: number }
  | { type: "loaded"; pending: number };

/**
 * Sends the shots saved on the phone, one by one in shot order, and retries
 * on network trouble (D-005). The store is the truth: a shot leaves it only
 * once the server has it or has refused it for good, so a reload, a closed
 * tab or the service worker sending it first never loses or doubles a photo
 * (the server stores a clientId once).
 */
export class ShotQueue {
  protected running = false;
  protected failures = 0;
  protected count = 0;
  protected timer?: ReturnType<typeof setTimeout>;

  constructor(
    protected readonly store: ShotStore,
    protected readonly send: (shot: PendingShot) => Promise<SendResult>,
    protected readonly listener: (event: QueueEvent) => void,
    protected readonly delays: number[] = [1_000, 3_000, 10_000, 30_000],
  ) {}

  get pending(): number {
    return this.count;
  }

  /** Counts what an earlier visit left behind, then sends it. */
  async load() {
    this.count = (await this.store.all()).length;
    this.listener({ type: "loaded", pending: this.count });
    await this.flush();
  }

  /** Saves the shot on the phone first, then tries to send it. */
  async add(shot: PendingShot) {
    await this.store.put(shot);
    this.count = (await this.store.all()).length;
    this.listener({ type: "added", pending: this.count });
    await this.flush();
  }

  /** Sends what is waiting now: on load, when back online or visible, on a timer. */
  async flush() {
    if (this.running) return;
    clearTimeout(this.timer);
    this.timer = undefined;
    this.running = true;
    try {
      for (;;) {
        const shots = await this.store.all();
        this.count = shots.length;
        const shot = shots[0];
        if (!shot) return;
        const result = await this.send(shot);
        if (!result.ok && result.retry) {
          this.failures += 1;
          const delay =
            this.delays[Math.min(this.failures, this.delays.length) - 1];
          this.timer = setTimeout(() => void this.flush(), delay);
          this.listener({ type: "waiting", pending: this.count });
          return;
        }
        // Stored, or refused for good (roll full, session over): either
        // way it leaves the phone.
        await this.store.delete(shot.clientId);
        this.count = (await this.store.all()).length;
        this.failures = 0;
        this.listener(
          result.ok
            ? {
                type: "stored",
                shotNumber: shot.shotNumber,
                roll: result.roll,
                pending: this.count,
              }
            : {
                type: "refused",
                shotNumber: shot.shotNumber,
                status: result.status,
                pending: this.count,
              },
        );
      }
    } finally {
      this.running = false;
    }
  }

  dispose() {
    clearTimeout(this.timer);
  }
}

/**
 * Worth another try: no network, server trouble, overload, 401 (the device
 * cookie may come back; dropping the photo would lose it for good) and 425
 * (the session is not open right now, and may open again).
 */
export const isRetryable = (status?: number) =>
  status === undefined ||
  status === 401 ||
  status === 408 ||
  status === 425 ||
  status === 429 ||
  status >= 500;
