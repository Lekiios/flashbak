import { Alepha } from "alepha";
import { AlephaApiFiles } from "alepha/api/files";
import { $repository } from "alepha/orm";
import { ServerProvider } from "alepha/server";
import { describe, expect, it } from "vitest";

import { AdminController } from "../src/api/controllers/AdminController.ts";
import { AlbumController } from "../src/api/controllers/AlbumController.ts";
import { GuestController } from "../src/api/controllers/GuestController.ts";
import { photoEntity } from "../src/api/entities/photoEntity.ts";

const ADMIN_TOKEN = "admin-token-for-tests-0123456789";
const HOUR = 3_600_000;
const at = (offset: number) => new Date(Date.now() + offset).toISOString();
const token = { "x-admin-token": ADMIN_TOKEN };

/** A phone: keeps the cookies it is given. */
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

/** The stored rows, for the file ids no API hands out. */
class Rows {
  photos = $repository(photoEntity);
}

const jpeg = (name: string) =>
  new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])], name, {
    type: "image/jpeg",
  });

const statusOf = async (call: Promise<{ status: number }>) =>
  call.then(
    (res) => res.status,
    (error: { data?: { status?: number } }) => error.data?.status,
  );

const setup = async () => {
  const alepha = Alepha.create({
    env: { APP_SECRET: "s".repeat(40), ADMIN_TOKEN },
  })
    .with(AlephaApiFiles)
    .with(GuestController)
    .with(AdminController)
    .with(AlbumController)
    .with(Rows);
  const guest = alepha.inject(GuestController);
  const admin = alepha.inject(AdminController);
  const album = alepha.inject(AlbumController);
  const rows = alepha.inject(Rows);
  await alepha.start();
  const base = alepha.inject(ServerProvider).hostname;

  await admin.updateEvent.fetch({
    headers: token,
    body: {
      password: "soiree-2027",
      sessionStartsAt: at(-48 * HOUR),
      revealAt: at(10 * HOUR),
    },
  });

  const join = async (firstName: string) => {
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

  let clock = 0;
  const shoot = (phone: Phone) =>
    guest.uploadShot.fetch({
      body: {
        clientId: crypto.randomUUID(),
        shotNumber: 1,
        capturedAt: at(-HOUR + (clock += 3_000)),
        full: jpeg("full.jpg"),
        album: jpeg("album.jpg"),
      },
      headers: phone.headers(),
    });

  const reveal = () =>
    admin.updateEvent.fetch({ headers: token, body: { revealAt: at(-1_000) } });

  /** Every URL a photo could be reached at, framework routes included. */
  const photoUrls = async () =>
    (await rows.photos.findMany({})).flatMap((p) => [
      `/api/files/${p.fullFileId}`,
      `/api/files/${p.albumFileId}`,
      `/public/files/${p.fullFileId}`,
      `/public/files/${p.albumFileId}`,
    ]);

  /** A raw GET, as the phone's browser would send it. */
  const get = async (phone: Phone, path: string) =>
    (await fetch(`${base}${path}`, { headers: phone.headers() })).status;

  const photos = async (phone: Phone) =>
    (await album.getAlbum.fetch({ headers: phone.headers() })).data.photos;

  return { guest, admin, album, join, shoot, reveal, photoUrls, get, photos };
};

describe("nothing before the reveal (Q25, F5)", () => {
  it("refuses the album and every photo URL to guests, the birthday person included", async () => {
    const t = await setup();
    const lea = await t.join("Léa");
    await t.shoot(lea);
    const [guest] = (await t.admin.listGuests.fetch({ headers: token })).data
      .guests;
    await t.admin.updateGuest.fetch({
      headers: token,
      params: { id: guest.id },
      body: { isBirthday: true },
    });
    const [photo] = (await t.admin.listPhotos.fetch({ headers: token })).data
      .photos;

    expect(
      await statusOf(t.album.getAlbum.fetch({ headers: lea.headers() })),
    ).toBe(403);
    for (const size of ["album", "full"] as const) {
      expect(
        await statusOf(
          t.album.albumImage.fetch({
            headers: lea.headers(),
            params: { id: photo.id, size },
          }),
        ),
      ).toBe(403);
    }
    // The framework's own file routes, even with the photographer's cookie.
    const urls = await t.photoUrls();
    expect(urls).toHaveLength(4);
    for (const url of urls) {
      expect([401, 403, 404]).toContain(await t.get(lea, url));
    }
  });

  it("keeps the framework's file routes closed after the reveal too", async () => {
    const t = await setup();
    const lea = await t.join("Léa");
    await t.shoot(lea);
    await t.reveal();
    for (const url of await t.photoUrls()) {
      expect([401, 403, 404]).toContain(await t.get(lea, url));
    }
  });
});

describe("album (Q26, F7)", () => {
  it("shows every visible photo at the reveal, in the order taken, with its photographer", async () => {
    const t = await setup();
    const lea = await t.join("Léa");
    const max = await t.join("Max");
    await t.shoot(lea);
    await t.shoot(max);
    await t.shoot(lea);

    await t.reveal();
    const photos = await t.photos(max);
    expect(photos.map((p) => p.firstName)).toEqual(["Léa", "Max", "Léa"]);
    expect(
      [...photos].sort((a, b) => a.capturedAt.localeCompare(b.capturedAt)),
    ).toEqual(photos);
  });

  it("leaves hidden photos out, and their images do not exist (Q22)", async () => {
    const t = await setup();
    const lea = await t.join("Léa");
    await t.shoot(lea);
    await t.shoot(lea);
    const [hidden, kept] = (await t.admin.listPhotos.fetch({ headers: token }))
      .data.photos;
    await t.admin.updatePhoto.fetch({
      headers: token,
      params: { id: hidden.id },
      body: { hidden: true },
    });

    await t.reveal();
    expect((await t.photos(lea)).map((p) => p.id)).toEqual([kept.id]);
    expect(
      await statusOf(
        t.album.albumImage.fetch({
          headers: lea.headers(),
          params: { id: hidden.id, size: "full" },
        }),
      ),
    ).toBe(404);
  });

  it("serves both sizes to guests with long private caching", async () => {
    const t = await setup();
    const lea = await t.join("Léa");
    await t.shoot(lea);
    await t.reveal();
    const [photo] = await t.photos(lea);
    for (const size of ["album", "full"] as const) {
      const res = await t.album.albumImage.fetch({
        headers: lea.headers(),
        params: { id: photo.id, size },
      });
      expect(res.status).toBe(200);
      expect(res.raw?.headers.get("cache-control")).toContain("private");
      expect(res.raw?.headers.get("cache-control")).toContain("immutable");
      expect(res.raw?.headers.get("etag")).toBeTruthy();
    }
  });

  it("is for guests only: no device is refused, a blocked one too", async () => {
    const t = await setup();
    const lea = await t.join("Léa");
    await t.reveal();
    expect(await statusOf(t.album.getAlbum.fetch({ headers: {} }))).toBe(401);

    const [guest] = (await t.admin.listGuests.fetch({ headers: token })).data
      .guests;
    await t.admin.updateGuest.fetch({
      headers: token,
      params: { id: guest.id },
      body: { blocked: true },
    });
    expect(
      await statusOf(t.album.getAlbum.fetch({ headers: lea.headers() })),
    ).toBe(403);
  });
});
