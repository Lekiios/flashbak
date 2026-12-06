import type { Infer } from "alepha";

import type { rollSchema } from "../../api/schemas/guestStateSchema.ts";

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
  | { type: "stored"; roll: Roll; pending: number }
  | { type: "refused"; status?: number; pending: number }
  | { type: "waiting"; pending: number }
  | { type: "added"; pending: number };

/**
 * Sends shots one by one, in order, and retries on network trouble (D-005).
 * Kept in memory for now: the IndexedDB queue that survives a closed tab
 * comes with E3. A retry is safe, the server stores a clientId once.
 */
export class ShotQueue {
  protected readonly items: PendingShot[] = [];
  protected running = false;
  protected failures = 0;
  protected timer?: ReturnType<typeof setTimeout>;

  constructor(
    protected readonly send: (shot: PendingShot) => Promise<SendResult>,
    protected readonly listener: (event: QueueEvent) => void,
    protected readonly delays: number[] = [1_000, 3_000, 10_000, 30_000],
  ) {}

  get pending(): number {
    return this.items.length;
  }

  add(shot: PendingShot) {
    this.items.push(shot);
    this.listener({ type: "added", pending: this.items.length });
    void this.flush();
  }

  /** Sends what is waiting now: on load, when back online or visible. */
  async flush() {
    if (this.running) return;
    clearTimeout(this.timer);
    this.timer = undefined;
    this.running = true;
    try {
      while (this.items.length > 0) {
        const result = await this.send(this.items[0]);
        if (result.ok) {
          this.items.shift();
          this.failures = 0;
          this.listener({
            type: "stored",
            roll: result.roll,
            pending: this.items.length,
          });
        } else if (!result.retry) {
          // Refused for good (roll full, session over): retrying cannot help.
          this.items.shift();
          this.listener({
            type: "refused",
            status: result.status,
            pending: this.items.length,
          });
        } else {
          this.failures += 1;
          const delay =
            this.delays[Math.min(this.failures, this.delays.length) - 1];
          this.timer = setTimeout(() => void this.flush(), delay);
          this.listener({ type: "waiting", pending: this.items.length });
          return;
        }
      }
    } finally {
      this.running = false;
    }
  }

  dispose() {
    clearTimeout(this.timer);
  }
}

/** Network errors, overload and server errors are worth another try. */
export const isRetryable = (status?: number) =>
  status === undefined || status === 408 || status === 429 || status >= 500;
