import { mkdtemp, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Alepha } from "alepha";
import { DateTimeProvider } from "alepha/datetime";
import { describe, expect, it } from "vitest";

import { AdminController } from "../src/api/controllers/AdminController.ts";
import { AlbumController } from "../src/api/controllers/AlbumController.ts";
import { GuestController } from "../src/api/controllers/GuestController.ts";
import { AlbumZipService } from "../src/api/services/AlbumZipService.ts";
import { RetentionService } from "../src/api/services/RetentionService.ts";

const ADMIN_TOKEN = "admin-token-for-tests-0123456789";
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const at = (offset: number) => new Date(Date.now() + offset).toISOString();
const token = { "x-admin-token": ADMIN_TOKEN };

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

const setup = async () => {
  const storage = await mkdtemp(join(tmpdir(), "flashbak-retention-"));
  const alepha = Alepha.create({
    env: { APP_SECRET: "s".repeat(40), ADMIN_TOKEN, STORAGE_PATH: storage },
  })
    .with(GuestController)
    .with(AdminController)
    .with(AlbumController)
    .with(RetentionService);
  const guest = alepha.inject(GuestController);
  const admin = alepha.inject(AdminController);
  const album = alepha.inject(AlbumController);
  const retention = alepha.inject(RetentionService);
  const zips = alepha.inject(AlbumZipService);
  const clock = alepha.inject(DateTimeProvider);
  await alepha.start();

  await admin.updateEvent.fetch({
    headers: token,
    body: { password: "soiree-2027", sessionStartsAt: at(-2 * DAY) },
  });

  const join_ = async (firstName: string) => {
    const phone = new Phone();
    phone.keep(
      (await guest.unlock.fetch({ body: { password: "soiree-2027" } })).raw,
    );
    await guest.updateProfile.fetch({
      body: { firstName },
      headers: phone.headers(),
    });
    return phone;
  };

  let step = 0;
  const shoot = (phone: Phone) =>
    guest.uploadShot.fetch({
      body: {
        clientId: crypto.randomUUID(),
        shotNumber: 1,
        capturedAt: at(-HOUR + (step += 3_000)),
        full: new File([new Uint8Array([0xff, 0xd8, 1])], "f.jpg", {
          type: "image/jpeg",
        }),
        album: new File([new Uint8Array([0xff, 0xd8, 2])], "a.jpg", {
          type: "image/jpeg",
        }),
      },
      headers: phone.headers(),
    });

  const event = async () =>
    (await admin.getEvent.fetch({ headers: token })).data;
  const zipFiles = async () =>
    await readdir(join(storage, "album-zip")).catch(() => []);

  return {
    guest,
    admin,
    album,
    retention,
    zips,
    clock,
    join: join_,
    shoot,
    event,
    zipFiles,
  };
};

describe("retention (Q29)", () => {
  it("is set by the organizer, in days after the reveal", async () => {
    const t = await setup();
    expect((await t.event()).retentionDays).toBe(30);
    expect((await t.event()).expiresAt).toBeUndefined();

    const reveal = at(DAY);
    await t.admin.updateEvent.fetch({
      headers: token,
      body: { revealAt: reveal, retentionDays: 7 },
    });
    expect((await t.event()).expiresAt).toBe(
      new Date(Date.parse(reveal) + 7 * DAY).toISOString(),
    );
  });

  it("deletes every photo, the zip and every guest once over, and only once", async () => {
    const t = await setup();
    const lea = await t.join("Léa");
    await t.shoot(lea);
    await t.shoot(lea);
    await t.admin.updateEvent.fetch({
      headers: token,
      body: { name: "Les 30 ans", revealAt: at(-1_000), retentionDays: 2 },
    });
    await t.zips.ready();
    expect(await t.zipFiles()).toHaveLength(1);

    // Not yet: a day in, the album is still there.
    await t.clock.travel(1, "days");
    expect(await t.retention.purgeIfExpired()).toBe(false);
    expect(
      (await t.album.getAlbum.fetch({ headers: lea.headers() })).data.photos,
    ).toHaveLength(2);

    await t.clock.travel(1, "days");
    await t.clock.travel(1, "hours");
    expect(await t.retention.purgeIfExpired()).toBe(true);
    expect(
      (await t.admin.listPhotos.fetch({ headers: token })).data.photos,
    ).toEqual([]);
    expect(
      (await t.admin.listGuests.fetch({ headers: token })).data.guests,
    ).toEqual([]);
    expect(await t.zipFiles()).toEqual([]);
    const after = await t.event();
    expect(after.purgedAt).toBeDefined();
    // Unlike "Tout effacer", the settings stay: the same link still opens.
    expect(after).toMatchObject({ name: "Les 30 ans", hasPassword: true });

    // The same link still opens: an empty album that says why.
    const back = new Phone();
    back.keep(
      (await t.guest.unlock.fetch({ body: { password: "soiree-2027" } })).raw,
    );
    const shown = (await t.album.getAlbum.fetch({ headers: back.headers() }))
      .data;
    expect(shown).toMatchObject({ purged: true, photos: [] });

    // The hourly job finds nothing more to do.
    expect(await t.retention.purgeIfExpired()).toBe(false);

    // A longer retention set afterwards brings nothing back: still deleted.
    await t.admin.updateEvent.fetch({
      headers: token,
      body: { retentionDays: 60 },
    });
    expect((await t.event()).purged).toBe(true);
    expect(
      (await t.album.getAlbum.fetch({ headers: back.headers() })).data.purged,
    ).toBe(true);
  });

  it("never deletes before a reveal is set", async () => {
    const t = await setup();
    const lea = await t.join("Léa");
    await t.shoot(lea);
    await t.clock.travel(400, "days");
    expect(await t.retention.purgeIfExpired()).toBe(false);
    expect(
      (await t.admin.listPhotos.fetch({ headers: token })).data.photos,
    ).toHaveLength(1);
  });
});

describe("organizer zip link (Q27)", () => {
  it("says nothing before the reveal, then builds the zip", async () => {
    const t = await setup();
    const lea = await t.join("Léa");
    await t.shoot(lea);
    expect(
      (await t.admin.orgaZipStatus.fetch({ headers: token })).data,
    ).toEqual({
      revealed: false,
      ready: false,
      photos: 0,
    });
    expect(await t.zipFiles()).toEqual([]);

    await t.admin.updateEvent.fetch({
      headers: token,
      body: { revealAt: at(-1_000) },
    });
    await t.admin.orgaZipStatus.fetch({ headers: token });
    await t.zips.ready();
    expect(
      (await t.admin.orgaZipStatus.fetch({ headers: token })).data,
    ).toMatchObject({ revealed: true, ready: true, photos: 1 });
  });
});
