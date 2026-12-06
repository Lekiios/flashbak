import { describe, expect, it, vi } from "vitest";

import { ALBUM_SIDE, FULL_SIDE, fitWithin } from "../src/web/camera/capture.ts";
import {
  isRetryable,
  type PendingShot,
  type QueueEvent,
  type SendResult,
  ShotQueue,
} from "../src/web/camera/ShotQueue.ts";

const shot = (n: number): PendingShot => ({
  clientId: `id-${n}`,
  shotNumber: n,
  capturedAt: new Date().toISOString(),
  full: new Blob(["full"]),
  album: new Blob(["album"]),
});

const roll = (used: number) => ({ size: 3, used, remaining: 3 - used });

describe("photo sizes (Q15, D-004)", () => {
  it("scales the longest side down, never up", () => {
    expect(fitWithin(4032, 3024, FULL_SIDE)).toEqual({
      width: 2048,
      height: 1536,
    });
    expect(fitWithin(1080, 1920, ALBUM_SIDE)).toEqual({
      width: 576,
      height: 1024,
    });
    expect(fitWithin(640, 480, FULL_SIDE)).toEqual({ width: 640, height: 480 });
  });
});

describe("shot queue (D-005)", () => {
  it("sends shots in order, one at a time", async () => {
    const sent: string[] = [];
    let used = 0;
    const queue = new ShotQueue(
      async (s) => {
        sent.push(s.clientId);
        used += 1;
        return { ok: true, roll: roll(used) };
      },
      () => undefined,
    );
    queue.add(shot(1));
    queue.add(shot(2));
    await vi.waitFor(() => expect(queue.pending).toBe(0));
    expect(sent).toEqual(["id-1", "id-2"]);
  });

  it("keeps a shot through network trouble and sends it later", async () => {
    const results: SendResult[] = [
      { ok: false, retry: true },
      { ok: true, roll: roll(1) },
    ];
    const events: QueueEvent["type"][] = [];
    const queue = new ShotQueue(
      async () => results.shift() ?? { ok: true, roll: roll(1) },
      (e) => events.push(e.type),
      [300],
    );
    queue.add(shot(1));
    await vi.waitFor(() => expect(events).toContain("waiting"), {
      interval: 5,
    });
    expect(queue.pending).toBe(1);

    await vi.waitFor(() => expect(queue.pending).toBe(0));
    expect(events).toEqual(["added", "waiting", "stored"]);
  });

  it("drops a shot the server refuses for good, and goes on", async () => {
    const events: QueueEvent[] = [];
    const queue = new ShotQueue(
      async (s): Promise<SendResult> =>
        s.shotNumber === 1
          ? { ok: false, retry: false, status: 409 }
          : { ok: true, roll: roll(1) },
      (e) => events.push(e),
    );
    queue.add(shot(1));
    queue.add(shot(2));
    await vi.waitFor(() => expect(queue.pending).toBe(0));
    expect(events.map((e) => e.type)).toContain("refused");
    expect(events.at(-1)?.type).toBe("stored");
  });

  it("retries network errors and server trouble, not refusals", () => {
    expect(isRetryable(undefined)).toBe(true);
    expect(isRetryable(503)).toBe(true);
    expect(isRetryable(429)).toBe(true);
    expect(isRetryable(409)).toBe(false);
    expect(isRetryable(403)).toBe(false);
  });
});
