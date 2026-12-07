import { describe, expect, it, vi } from "vitest";

import {
  ALBUM_SIDE,
  EXPOSURE,
  exposureReady,
  FULL_SIDE,
  fitWithin,
  gammaTable,
  LIFT_FLOOR,
  LIFT_MIN_GAMMA,
  LIFT_TARGET,
  liftGamma,
  meanLuma,
} from "../src/web/camera/capture.ts";
import { pickMainCamera } from "../src/web/camera/pickCamera.ts";
import {
  isRetryable,
  type PendingShot,
  type QueueEvent,
  type SendResult,
  ShotQueue,
} from "../src/web/camera/ShotQueue.ts";
import { MemoryShotStore } from "../src/web/camera/shotStore.ts";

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

describe("shot queue (Q16, D-005)", () => {
  it("sends shots in shot order, one at a time", async () => {
    const sent: string[] = [];
    let used = 0;
    const queue = new ShotQueue(
      new MemoryShotStore(),
      async (s) => {
        sent.push(s.clientId);
        used += 1;
        return { ok: true, roll: roll(used) };
      },
      () => undefined,
    );
    await queue.add(shot(2));
    await queue.add(shot(1));
    expect(queue.pending).toBe(0);
    expect(sent).toEqual(["id-2", "id-1"]);
  });

  it("keeps a shot through network trouble and sends it later", async () => {
    const results: SendResult[] = [
      { ok: false, retry: true },
      { ok: true, roll: roll(1) },
    ];
    const events: QueueEvent["type"][] = [];
    const queue = new ShotQueue(
      new MemoryShotStore(),
      async () => results.shift() ?? { ok: true, roll: roll(1) },
      (e) => events.push(e.type),
      [50],
    );
    await queue.add(shot(1));
    expect(queue.pending).toBe(1);
    expect(events).toEqual(["added", "waiting"]);

    await vi.waitFor(() => expect(queue.pending).toBe(0));
    expect(events).toEqual(["added", "waiting", "stored"]);
  });

  it("loses nothing when the page closes before sending", async () => {
    const store = new MemoryShotStore();
    const offline = new ShotQueue(
      store,
      async (): Promise<SendResult> => ({ ok: false, retry: true }),
      () => undefined,
      [60_000],
    );
    await offline.add(shot(1));
    await offline.add(shot(2));
    offline.dispose(); // The tab is closed.

    // Next visit, same phone: the queue finds both and sends them.
    const sent: number[] = [];
    const back = new ShotQueue(
      store,
      async (s): Promise<SendResult> => {
        sent.push(s.shotNumber);
        return { ok: true, roll: roll(sent.length) };
      },
      () => undefined,
    );
    await back.load();
    expect(sent).toEqual([1, 2]);
    expect(await store.all()).toEqual([]);
  });

  it("drops a shot the server refuses for good, and goes on", async () => {
    const events: QueueEvent[] = [];
    const queue = new ShotQueue(
      new MemoryShotStore(),
      async (s): Promise<SendResult> =>
        s.shotNumber === 1
          ? { ok: false, retry: false, status: 409 }
          : { ok: true, roll: roll(1) },
      (e) => events.push(e),
    );
    await queue.add(shot(1));
    await queue.add(shot(2));
    expect(queue.pending).toBe(0);
    expect(events.map((e) => e.type)).toEqual([
      "added",
      "refused",
      "added",
      "stored",
    ]);
  });

  it("retries network errors, server trouble, a lost cookie and a closed door, not refusals", () => {
    expect(isRetryable(undefined)).toBe(true);
    expect(isRetryable(503)).toBe(true);
    expect(isRetryable(429)).toBe(true);
    expect(isRetryable(401)).toBe(true);
    expect(isRetryable(425)).toBe(true); // session not open right now
    expect(isRetryable(409)).toBe(false);
    expect(isRetryable(403)).toBe(false);
  });
});

describe("main rear camera (Q10)", () => {
  const cams = (...labels: string[]) =>
    labels.map((label, i) => ({ deviceId: `d${i}`, label }));
  const pick = (...labels: string[]) => pickMainCamera(cams(...labels))?.label;

  it("takes Android's lowest back camera, not the ultra-wide", () => {
    expect(
      pick(
        "camera2 1, facing front",
        "camera2 2, facing back",
        "camera2 0, facing back",
        "camera2 3, facing back",
      ),
    ).toBe("camera2 0, facing back");
  });

  it("takes the iPhone's plain back camera", () => {
    expect(
      pick(
        "Front Camera",
        "Back Triple Camera",
        "Back Dual Wide Camera",
        "Back Ultra Wide Camera",
        "Back Telephoto Camera",
        "Back Camera",
      ),
    ).toBe("Back Camera");
    expect(
      pick(
        "Caméra avant",
        "Caméra ultra grand-angle arrière",
        "Caméra double grand-angle arrière",
        "Caméra téléobjectif arrière",
        "Caméra arrière",
      ),
    ).toBe("Caméra arrière");
  });

  it("keeps the browser's choice when the names say nothing", () => {
    expect(pick("", "")).toBeUndefined();
    expect(pick("Integrated Webcam")).toBeUndefined();
    expect(pick("Back Ultra Wide Camera")).toBeUndefined();
  });
});

describe("low light (Q33)", () => {
  const gray = (v: number, n = 4) =>
    new Uint8ClampedArray(
      Array.from({ length: n }, () => [v, v, v, 255]).flat(),
    );

  it("measures brightness from 0 to 1", () => {
    expect(meanLuma(gray(0))).toBe(0);
    expect(meanLuma(gray(255))).toBeCloseTo(1);
    expect(meanLuma(gray(51))).toBeCloseTo(0.2);
  });

  it("leaves a well-lit photo alone and lifts a dark one towards the target", () => {
    expect(liftGamma(0.5)).toBe(1);
    expect(liftGamma(LIFT_TARGET)).toBe(1);
    const gamma = liftGamma(0.25);
    expect(gamma).toBeLessThan(1);
    expect(0.25 ** gamma).toBeCloseTo(LIFT_TARGET);
  });

  it("lifts a very dark photo only so far, so the noise stays bearable", () => {
    expect(liftGamma(0.06)).toBe(LIFT_MIN_GAMMA);
  });

  it("leaves a nearly black frame alone instead of turning its noise into fog", () => {
    expect(liftGamma(LIFT_FLOOR - 0.01)).toBe(1);
    expect(liftGamma(0)).toBe(1);
  });

  describe("waiting for the light", () => {
    const dark = 0.03;
    const at = (elapsedMs: number, previous: number, current: number) =>
      exposureReady({ baseline: dark, previous, current, elapsedMs });

    it("does not take the dark frames that still come right after the light", () => {
      // Seen on a phone: two equally dark readings looked "steady".
      expect(at(400, dark, dark)).toBe(false);
    });

    it("takes the frame once the picture brightened and stopped moving", () => {
      expect(at(400, 0.3, 0.45)).toBe(false); // still climbing
      expect(at(460, 0.45, 0.455)).toBe(true);
    });

    it("never before the minimum, and always at the maximum", () => {
      expect(at(EXPOSURE.minMs - 1, 0.45, 0.45)).toBe(false);
      expect(at(EXPOSURE.maxMs, dark, dark)).toBe(true);
    });

    it("does not wait in a room already bright", () => {
      expect(
        exposureReady({
          baseline: 0.5,
          previous: 0.5,
          current: 0.5,
          elapsedMs: EXPOSURE.minMs,
        }),
      ).toBe(true);
    });
  });

  it("keeps black black and white white, lifting the shadows the most", () => {
    const table = gammaTable(0.5);
    expect(table[0]).toBe(0);
    expect(table[255]).toBe(255);
    expect(table[64]).toBe(128);
    expect(table[64] - 64).toBeGreaterThan(table[200] - 200);
  });
});
