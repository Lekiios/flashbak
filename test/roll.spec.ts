import { Alepha } from "alepha";
import { FileController } from "alepha/api/files";
import { $repository } from "alepha/orm";
import { describe, expect, it } from "vitest";

import { AdminController } from "../src/api/controllers/AdminController.ts";
import { GuestController } from "../src/api/controllers/GuestController.ts";
import { deviceEntity } from "../src/api/entities/deviceEntity.ts";
import { photoEntity } from "../src/api/entities/photoEntity.ts";
import type { EventSettings } from "../src/api/services/EventService.ts";

const ADMIN_TOKEN = "admin-token-for-tests-0123456789";
const HOUR = 3_600_000;
const at = (offset: number) => new Date(Date.now() + offset).toISOString();

class Tables {
  devices = $repository(deviceEntity);
  photos = $repository(photoEntity);
}

/** A phone: keeps the device cookie, like the real one would. */
class Phone {
  protected jar = new Map<string, string>();

  headers(): Record<string, string> {
    const cookie = [...this.jar].map(([k, v]) => `${k}=${v}`).join("; ");
    return cookie ? { cookie } : {};
  }

  keep(raw: Response | undefined) {
    for (const line of raw?.headers.getSetCookie() ?? []) {
      const [pair] = line.split(";");
      const index = pair.indexOf("=");
      this.jar.set(pair.slice(0, index).trim(), pair.slice(index + 1).trim());
    }
  }
}

const jpeg = (name: string) =>
  new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])], name, {
    type: "image/jpeg",
  });

/** The HTTP status of a call, success or not. */
const statusOf = async (call: Promise<{ status: number }>) =>
  call.then(
    (res) => res.status,
    (error: { data?: { status?: number } }) => error.data?.status,
  );

const setup = async () => {
  const alepha = Alepha.create({
    env: { APP_SECRET: "s".repeat(40), ADMIN_TOKEN },
  })
    .with(GuestController)
    .with(AdminController)
    .with(Tables);
  const guest = alepha.inject(GuestController);
  const admin = alepha.inject(AdminController);
  const files = alepha.inject(FileController);
  const tables = alepha.inject(Tables);
  await alepha.start();

  const settings = (body: EventSettings) =>
    admin.updateEvent.run({ headers: { "x-admin-token": ADMIN_TOKEN }, body });
  await settings({
    password: "soiree-2027",
    defaultRollSize: 3,
    sessionStartsAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
  });

  /** A guest who unlocked and picked a first name. */
  const join = async (firstName = "Léa") => {
    const phone = new Phone();
    const res = await guest.unlock.fetch({ body: { password: "soiree-2027" } });
    phone.keep(res.raw);
    await guest.updateProfile.fetch({
      body: { firstName },
      headers: phone.headers(),
    });
    return phone;
  };

  // Each shot a few seconds after the last, like a guest winding the wheel.
  let clock = 0;
  const shoot = (
    phone: Phone,
    shot: { clientId?: string; shotNumber?: number; capturedAt?: string } = {},
  ) =>
    guest.uploadShot.fetch({
      body: {
        clientId: shot.clientId ?? crypto.randomUUID(),
        shotNumber: shot.shotNumber ?? 1,
        capturedAt: shot.capturedAt ?? at(-60_000 + (clock += 3_000)),
        full: jpeg("full.jpg"),
        album: jpeg("album.jpg"),
      },
      headers: phone.headers(),
    });

  const roll = async (phone: Phone) =>
    (await guest.getState.fetch({ headers: phone.headers() })).data.guest?.roll;

  const rename = (phone: Phone, firstName: string) =>
    guest.updateProfile.fetch({
      body: { firstName },
      headers: phone.headers(),
    });

  return { guest, files, tables, settings, join, shoot, roll, rename };
};

describe("roll (Q12, F3, D-009)", () => {
  it("counts shots on the server, and a reload does not reset it", async () => {
    const t = await setup();
    const phone = await t.join();
    expect(await t.roll(phone)).toEqual({ size: 3, used: 0, remaining: 3 });

    const res = await t.shoot(phone);
    expect(res.data.roll).toEqual({ size: 3, used: 1, remaining: 2 });

    // A reload asks the server again: still one shot used.
    expect((await t.roll(phone))?.remaining).toBe(2);
  });

  it("stores a retried upload once", async () => {
    const t = await setup();
    const phone = await t.join();
    const clientId = crypto.randomUUID();

    await t.shoot(phone, { clientId });
    const again = await t.shoot(phone, { clientId });

    expect(again.data).toEqual({
      clientId,
      roll: { size: 3, used: 1, remaining: 2 },
    });
    expect(await t.tables.photos.count()).toBe(1);
  });

  it("refuses a shot once the roll is full, even sent all at once", async () => {
    const t = await setup();
    const phone = await t.join();

    const statuses = await Promise.all(
      [1, 2, 3, 4].map((n) => statusOf(t.shoot(phone, { shotNumber: n }))),
    );
    expect(statuses.sort((a, b) => (a ?? 0) - (b ?? 0))).toEqual([
      200, 200, 200, 409,
    ]);
    expect(await t.roll(phone)).toEqual({ size: 3, used: 3, remaining: 0 });
  });

  it("gives the birthday person and per-guest overrides their own size", async () => {
    const t = await setup();
    const birthday = await t.join("Camille");
    const friend = await t.join("Max");
    const [camille] = await t.tables.devices.findMany({
      where: { firstName: { eq: "Camille" } },
    });
    await t.tables.devices.updateById(camille.id, { isBirthday: true });
    expect((await t.roll(birthday))?.size).toBe(20);

    const [max] = await t.tables.devices.findMany({
      where: { firstName: { eq: "Max" } },
    });
    await t.tables.devices.updateById(max.id, { rollSize: 5 });
    expect((await t.roll(friend))?.size).toBe(5);
  });

  it("takes shots only during the session, late offline ones included", async () => {
    const t = await setup();
    const phone = await t.join();

    // Not open (yet, or again): "try later", so the phone keeps the shot.
    await t.settings({ sessionStartsAt: at(HOUR) });
    expect(await statusOf(t.shoot(phone))).toBe(425);

    // Taken while open, sent while the start is cleared: kept, then lands
    // once the session opens again.
    await t.settings({ sessionStartsAt: at(-HOUR) });
    const queued = { clientId: crypto.randomUUID(), capturedAt: at(-1_000) };
    await t.settings({ sessionStartsAt: null });
    expect(await statusOf(t.shoot(phone, queued))).toBe(425);
    await t.settings({ sessionStartsAt: at(-500) });
    expect(await statusOf(t.shoot(phone, queued))).toBe(200);

    // Closed: a shot taken before the end, queued offline, still lands.
    await t.settings({
      sessionStartsAt: at(-3 * HOUR),
      sessionEndsAt: at(-HOUR),
    });
    expect(await statusOf(t.shoot(phone, { capturedAt: at(-2 * HOUR) }))).toBe(
      200,
    );
    expect(await statusOf(t.shoot(phone, { capturedAt: at(0) }))).toBe(403);

    // Revealed an hour ago: a shot from the party, queued offline, still joins.
    await t.settings({ revealAt: at(-HOUR) });
    expect(
      await statusOf(t.shoot(phone, { capturedAt: at(-2.5 * HOUR) })),
    ).toBe(200);

    // More than a day after the reveal: too late.
    // (The whole party moved back a day, so the times still follow each other.)
    await t.settings({
      sessionStartsAt: at(-28 * HOUR),
      sessionEndsAt: at(-26 * HOUR),
      revealAt: at(-25 * HOUR),
    });
    expect(await statusOf(t.shoot(phone, { capturedAt: at(-27 * HOUR) }))).toBe(
      403,
    );
  });

  it("refuses a phone without a device", async () => {
    const t = await setup();
    expect(await statusOf(t.shoot(new Phone()))).toBe(401);
  });

  it("never serves photos through the files API (F5)", async () => {
    const t = await setup();
    const phone = await t.join();
    await t.shoot(phone);
    const [photo] = await t.tables.photos.findMany({});

    for (const id of [photo.fullFileId, photo.albumFileId]) {
      expect(
        await statusOf(t.files.streamFile.fetch({ params: { id } })),
      ).toBeGreaterThanOrEqual(400);
      expect(
        await statusOf(
          t.files.streamFile.fetch({
            params: { id },
            headers: phone.headers(),
          }),
        ),
      ).toBeGreaterThanOrEqual(400);
      expect(
        await statusOf(t.files.streamPublicFile.fetch({ params: { id } })),
      ).toBe(404);
    }
    expect(await statusOf(t.files.findFiles.fetch({}))).toBe(401);
  });
});

describe("collective counter (Q13, F6)", () => {
  it("counts every guest's photos, and only the number", async () => {
    const t = await setup();
    const lea = await t.join("Léa");
    const max = await t.join("Max");
    await t.shoot(lea);
    await t.shoot(lea);
    await t.shoot(max);

    const state = await t.guest.getState.fetch({ headers: max.headers() });
    expect(state.data.guest?.partyPhotos).toBe(3);
    // A number and the guest's own roll: no photo, no file id, no name.
    expect(Object.keys(state.data.guest ?? {}).sort()).toEqual([
      "firstName",
      "partyPhotos",
      "roll",
    ]);
  });
});

describe("photographer credit (Q14, F10)", () => {
  it("tells two guests with the same first name apart", async () => {
    const t = await setup();
    await t.join("Léa");
    const second = await t.join("Max");

    // Case, accents and spaces do not make a different name.
    expect(await statusOf(t.rename(second, " lea "))).toBe(409);
    expect(await statusOf(t.rename(second, "Léa M."))).toBe(200);
    expect(await statusOf(t.rename(second, "lea m"))).toBe(200); // its own name
  });

  it("changes the name of every photo, until the reveal", async () => {
    const t = await setup();
    const phone = await t.join("Léa");
    await t.shoot(phone);
    await t.shoot(phone);

    expect(await statusOf(t.rename(phone, "Léa M."))).toBe(200);
    // The credit is the device's name: every photo of the device follows it.
    const photos = await t.tables.photos.findMany({});
    const devices = await t.tables.devices.findMany({
      where: { id: { inArray: photos.map((p) => p.deviceId) } },
    });
    expect(devices.map((d) => d.firstName)).toEqual(["Léa M."]);

    await t.settings({ sessionEndsAt: at(-2 * HOUR), revealAt: at(-HOUR) });
    expect(await statusOf(t.rename(phone, "Léa"))).toBe(403);
  });
});
