import { Alepha } from "alepha";
import { describe, expect, it } from "vitest";

import { AdminController } from "../src/api/controllers/AdminController.ts";
import { GuestController } from "../src/api/controllers/GuestController.ts";
import type { EventSettings } from "../src/api/services/EventService.ts";
import { openNowPatch } from "../src/web/orga/time.ts";

const ADMIN_TOKEN = "admin-token-for-tests-0123456789";
const HOUR = 3_600_000;
const at = (offset: number) => new Date(Date.now() + offset).toISOString();

/** A phone or the organizer's browser: keeps the cookies it is given. */
class Browser {
  protected jar = new Map<string, string>();

  headers(): Record<string, string> {
    const cookie = [...this.jar].map(([k, v]) => `${k}=${v}`).join("; ");
    return cookie ? { cookie } : {};
  }

  keep(raw: Response | undefined) {
    for (const line of raw?.headers.getSetCookie() ?? []) {
      const [pair] = line.split(";");
      const index = pair.indexOf("=");
      const value = pair.slice(index + 1).trim();
      const name = pair.slice(0, index).trim();
      if (value === "" || /max-age=0\b/i.test(line)) this.jar.delete(name);
      else this.jar.set(name, value);
    }
  }
}

const jpeg = (name: string) =>
  new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 9, 9, 9])], name, {
    type: "image/jpeg",
  });

const statusOf = async (call: Promise<{ status: number }>) =>
  call.then(
    (res) => res.status,
    (error: { data?: { status?: number } }) => error.data?.status,
  );

const token = { "x-admin-token": ADMIN_TOKEN };

const setup = async () => {
  const alepha = Alepha.create({
    env: { APP_SECRET: "s".repeat(40), ADMIN_TOKEN },
  })
    .with(GuestController)
    .with(AdminController);
  const guest = alepha.inject(GuestController);
  const admin = alepha.inject(AdminController);
  await alepha.start();

  const settings = (body: EventSettings) =>
    admin.updateEvent.fetch({ headers: token, body });
  await settings({
    password: "soiree-2027",
    defaultRollSize: 5,
    sessionStartsAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
  });

  const join = async (firstName: string, email?: string) => {
    const phone = new Browser();
    const res = await guest.unlock.fetch({ body: { password: "soiree-2027" } });
    phone.keep(res.raw);
    await guest.updateProfile.fetch({
      body: { firstName, email },
      headers: phone.headers(),
    });
    return phone;
  };

  let clock = 0;
  const shoot = (phone: Browser, capturedAt?: string) =>
    guest.uploadShot.fetch({
      body: {
        clientId: crypto.randomUUID(),
        shotNumber: 1,
        capturedAt: capturedAt ?? at(-60_000 + (clock += 3_000)),
        full: jpeg("full.jpg"),
        album: jpeg("album.jpg"),
      },
      headers: phone.headers(),
    });

  const state = async (phone: Browser) =>
    (await guest.getState.fetch({ headers: phone.headers() })).data;
  const guests = async () =>
    (await admin.listGuests.fetch({ headers: token })).data.guests;
  const photos = async () =>
    (await admin.listPhotos.fetch({ headers: token })).data.photos;

  return { guest, admin, settings, join, shoot, state, guests, photos };
};

describe("organizer access (Q20, D-006)", () => {
  it("trades the secret token for a cookie, and refuses anyone else", async () => {
    const t = await setup();
    const orga = new Browser();
    expect(
      await statusOf(t.admin.getEvent.fetch({ headers: orga.headers() })),
    ).toBe(401);
    expect(
      await statusOf(t.admin.login.fetch({ body: { token: "wrong" } })),
    ).toBe(401);

    const res = await t.admin.login.fetch({ body: { token: ADMIN_TOKEN } });
    orga.keep(res.raw);
    expect(
      (await t.admin.getEvent.fetch({ headers: orga.headers() })).data.name,
    ).toBe("Flashbak");

    // A guest's device cookie is not an organizer cookie.
    const phone = await t.join("Léa");
    expect(
      await statusOf(t.admin.listPhotos.fetch({ headers: phone.headers() })),
    ).toBe(401);
  });
});

describe("event settings (Q20, Q24)", () => {
  it("shows the invitation password to the organizer, never to guests", async () => {
    const t = await setup();
    const event = (await t.admin.getEvent.fetch({ headers: token })).data;
    expect(event.password).toBe("soiree-2027");
    const phone = await t.join("Léa");
    expect(JSON.stringify(await t.state(phone))).not.toContain("soiree-2027");

    await t.settings({ password: "nouveau-mdp" });
    expect(
      (await t.admin.getEvent.fetch({ headers: token })).data.password,
    ).toBe("nouveau-mdp");
    // The hash still decides: the new password unlocks, the old one no more.
    expect(
      await statusOf(
        t.guest.unlock.fetch({ body: { password: "nouveau-mdp" } }),
      ),
    ).toBe(200);
    expect(
      await statusOf(
        t.guest.unlock.fetch({ body: { password: "soiree-2027" } }),
      ),
    ).toBe(403);
  });

  it("changes during the party, and a time can be cleared", async () => {
    const t = await setup();
    const phone = await t.join("Léa");

    await t.settings({ sessionStartsAt: at(HOUR) });
    expect((await t.state(phone)).event.phase).toBe("before");
    await t.settings({ sessionStartsAt: at(-HOUR) });
    expect((await t.state(phone)).event.phase).toBe("open");
    // No start: not open until the organizer opens it.
    await t.settings({ sessionStartsAt: null });
    expect((await t.state(phone)).event.phase).toBe("before");
  });

  it("refuses times out of order: start, then end, then reveal", async () => {
    const t = await setup();
    const end = at(HOUR);
    await t.settings({ sessionStartsAt: at(-HOUR), sessionEndsAt: end });
    // An end before the start, a reveal before the end: refused, nothing saved.
    expect(await statusOf(t.settings({ sessionEndsAt: at(-2 * HOUR) }))).toBe(
      400,
    );
    expect(await statusOf(t.settings({ revealAt: at(0) }))).toBe(400);
    const event = (await t.admin.getEvent.fetch({ headers: token })).data;
    expect(event.sessionEndsAt).toBe(end);
    expect(event.revealAt).toBeUndefined();

    // "Reveal now" during the session ends it at the same instant: allowed.
    const now = new Date().toISOString();
    expect(
      await statusOf(t.settings({ sessionEndsAt: now, revealAt: now })),
    ).toBe(200);
    // Clearing the end keeps a reveal valid on its own.
    expect(await statusOf(t.settings({ sessionEndsAt: null }))).toBe(200);
  });

  it("reveals at once when the reveal is moved to now", async () => {
    const t = await setup();
    const phone = await t.join("Léa");
    await t.settings({ sessionEndsAt: at(-HOUR), revealAt: at(10 * HOUR) });
    expect((await t.state(phone)).event.phase).toBe("closed");
    await t.settings({ revealAt: at(-1_000) });
    expect((await t.state(phone)).event.phase).toBe("revealed");
  });

  it("applies a roll size change at once, to guests already shooting", async () => {
    const t = await setup();
    const phone = await t.join("Léa");
    await t.shoot(phone);
    await t.settings({ defaultRollSize: 12 });
    expect((await t.state(phone)).guest?.roll).toEqual({
      size: 12,
      used: 1,
      remaining: 11,
    });

    const [lea] = await t.guests();
    await t.admin.updateGuest.fetch({
      headers: token,
      params: { id: lea.id },
      body: { isBirthday: true },
    });
    expect((await t.state(phone)).guest?.roll.size).toBe(20);
    await t.admin.updateGuest.fetch({
      headers: token,
      params: { id: lea.id },
      body: { rollSize: 3 },
    });
    expect((await t.state(phone)).guest?.roll.size).toBe(3);
    await t.admin.updateGuest.fetch({
      headers: token,
      params: { id: lea.id },
      body: { rollSize: null },
    });
    expect((await t.state(phone)).guest?.roll.size).toBe(20);
  });

  it("gives as many poses as the organizer wants, no cap", async () => {
    const t = await setup();
    const phone = await t.join("Léa");
    await t.settings({ defaultRollSize: 120, birthdayRollSize: 200 });
    expect((await t.state(phone)).guest?.roll.size).toBe(120);

    const [lea] = await t.guests();
    await t.admin.updateGuest.fetch({
      headers: token,
      params: { id: lea.id },
      body: { rollSize: 500 },
    });
    expect((await t.state(phone)).guest?.roll.size).toBe(500);

    // A long roll's late shots are numbered past 100.
    const res = await t.guest.uploadShot.fetch({
      body: {
        clientId: crypto.randomUUID(),
        shotNumber: 150,
        capturedAt: at(-60_000),
        full: jpeg("full.jpg"),
        album: jpeg("album.jpg"),
      },
      headers: phone.headers(),
    });
    expect(res.data.roll).toEqual({ size: 500, used: 1, remaining: 499 });
  });
});

describe("participants (Q21)", () => {
  it("lists every guest with shots taken, left and the last one", async () => {
    const t = await setup();
    const lea = await t.join("Léa");
    await t.join("Max");
    await t.shoot(lea);
    await t.shoot(lea);

    const guests = await t.guests();
    expect(guests.map((g) => [g.firstName, g.used, g.remaining])).toEqual([
      ["Léa", 2, 3],
      ["Max", 0, 5],
    ]);
    expect(guests[0].lastShotAt).toBeDefined();
  });

  it("shows each guest's email as typed, to check it for mistakes", async () => {
    const t = await setup();
    await t.join("Léa", "lea@exemple.fr");
    await t.join("Max");

    const email = new Map(
      (await t.guests()).map((g) => [g.firstName, g.email]),
    );
    expect(email.get("Léa")).toBe("lea@exemple.fr");
    expect(email.get("Max")).toBeUndefined();
  });
});

describe("abuse controls (Q23)", () => {
  it("refuses a blocked device", async () => {
    const t = await setup();
    const phone = await t.join("Léa");
    const [lea] = await t.guests();
    await t.admin.updateGuest.fetch({
      headers: token,
      params: { id: lea.id },
      body: { blocked: true },
    });
    expect(await statusOf(t.shoot(phone))).toBe(403);
    expect((await t.state(phone)).access).toBe("blocked");
  });

  it("caps the whole event at every joined guest's roll, added up", async () => {
    const t = await setup();
    const cap = async () =>
      (await t.admin.getEvent.fetch({ headers: token })).data.photoCap;
    expect(await cap()).toBe(0);

    // The default roll is 5 in setup(); the expected guests count no more.
    await t.settings({ expectedGuests: 50, birthdayRollSize: 20 });
    await t.join("Léa");
    await t.join("Max");
    expect(await cap()).toBe(10);

    const [first, second] = await t.guests();
    await t.admin.updateGuest.fetch({
      headers: token,
      params: { id: first.id },
      body: { isBirthday: true },
    });
    expect(await cap()).toBe(25);
    await t.admin.updateGuest.fetch({
      headers: token,
      params: { id: second.id },
      body: { rollSize: 8 },
    });
    expect(await cap()).toBe(28);
  });

  it("refuses two shots of one phone closer than a wind of the wheel", async () => {
    const t = await setup();
    const phone = await t.join("Léa");
    const now = Date.now();
    expect(await statusOf(t.shoot(phone, new Date(now).toISOString()))).toBe(
      200,
    );
    expect(
      await statusOf(t.shoot(phone, new Date(now + 500).toISOString())),
    ).toBe(409);
    expect(
      await statusOf(t.shoot(phone, new Date(now + 2_000).toISOString())),
    ).toBe(200);
  });
});

describe("moderation (Q22)", () => {
  it("shows every photo with its photographer, and hides, shows, removes", async () => {
    const t = await setup();
    const phone = await t.join("Léa");
    await t.shoot(phone);
    await t.shoot(phone);
    const [newest] = await t.photos();
    expect(newest.firstName).toBe("Léa");

    await t.admin.updatePhoto.fetch({
      headers: token,
      params: { id: newest.id },
      body: { hidden: true },
    });
    expect((await t.photos()).find((p) => p.id === newest.id)?.hidden).toBe(
      true,
    );

    await t.admin.deletePhoto.fetch({
      headers: token,
      params: { id: newest.id },
    });
    expect(await t.photos()).toHaveLength(1);
  });

  it("serves a photo to the organizer only", async () => {
    const t = await setup();
    const phone = await t.join("Léa");
    await t.shoot(phone);
    const [photo] = await t.photos();

    const res = await t.admin.photoImage.fetch({
      headers: token,
      params: { id: photo.id, size: "album" },
    });
    expect(res.status).toBe(200);
    expect(res.raw?.headers.get("cache-control")).toContain("private");

    // The photographer themself cannot see it before the reveal (F5).
    expect(
      await statusOf(
        t.admin.photoImage.fetch({
          headers: phone.headers(),
          params: { id: photo.id, size: "album" },
        }),
      ),
    ).toBe(401);
  });
});

describe("reset", () => {
  it("deletes every photo and guest, puts every setting back, and starts a new run", async () => {
    const t = await setup();
    await t.settings({
      name: "Les 30 ans",
      defaultRollSize: 4,
      sessionEndsAt: at(5 * 3_600_000),
      revealAt: at(10 * 3_600_000),
      retentionDays: 7,
    });
    const phone = await t.join("Léa");
    await t.join("Max");
    await t.shoot(phone);
    await t.shoot(phone);
    const [old] = await t.photos();

    // A typo in the confirmation word changes nothing.
    await expect(
      t.admin.reset.fetch({
        headers: token,
        body: { confirm: "reset" as "RESET" },
      }),
    ).rejects.toThrow(/RESET|invalid|expected/i);
    expect(await t.photos()).toHaveLength(2);

    const res = await t.admin.reset.fetch({
      headers: token,
      body: { confirm: "RESET" },
    });
    expect(res.data).toMatchObject({ photos: 2, guests: 2 });
    expect(await t.photos()).toEqual([]);
    expect(await t.guests()).toEqual([]);
    expect(
      await statusOf(
        t.admin.photoImage.fetch({
          headers: token,
          params: { id: old.id, size: "full" },
        }),
      ),
    ).toBe(404);

    const event = (await t.admin.getEvent.fetch({ headers: token })).data;
    expect(res.data.event).toEqual(event);
    expect(event).toMatchObject({
      name: "Flashbak",
      defaultRollSize: 15,
      retentionDays: 30,
      hasPassword: false,
    });
    expect(event.password).toBeUndefined();
    expect(event.sessionStartsAt).toBeUndefined();
    expect(event.revealAt).toBeUndefined();
    expect(event.sessionEndsAt).toBeUndefined();
    // No password: the session is not open, whatever the empty times say.
    expect(event.phase).toBe("before");

    // The old link no longer opens anything: no password, nobody gets in.
    expect(
      await statusOf(
        t.guest.unlock.fetch({ body: { password: "soiree-2027" } }),
      ),
    ).toBe(403);

    // The old phone is forgotten: a new password and invitation link bring
    // it back with a fresh roll, and the name Léa is free again.
    expect((await t.state(phone)).access).toBe("locked");
    // A password alone does not open it: "Ouvrir" sets the start to now.
    await t.settings({ password: "fete-2028" });
    expect((await t.admin.getEvent.fetch({ headers: token })).data.phase).toBe(
      "before",
    );
    await t.settings({ sessionStartsAt: at(-1_000) });
    phone.keep(
      (
        await t.guest.unlock.fetch({
          body: { password: "fete-2028" },
          headers: phone.headers(),
        })
      ).raw,
    );
    await t.guest.updateProfile.fetch({
      body: { firstName: "Léa" },
      headers: phone.headers(),
    });
    expect((await t.state(phone)).guest?.roll).toEqual({
      size: 15,
      used: 0,
      remaining: 15,
    });

    // A shot still waiting from before the reset is refused for good.
    expect(await statusOf(t.shoot(phone, at(-60_000)))).toBe(410);
    expect(await statusOf(t.shoot(phone, at(1_000)))).toBe(200);
  });

  it("is for the organizer only", async () => {
    const t = await setup();
    const phone = await t.join("Léa");
    expect(
      await statusOf(
        t.admin.reset.fetch({
          headers: phone.headers(),
          body: { confirm: "RESET" },
        }),
      ),
    ).toBe(401);
  });
});

describe("open now", () => {
  it("clears an end or a reveal already passed, and keeps one still to come", () => {
    const now = Date.parse("2027-01-01T20:00:00.000Z");
    expect(
      openNowPatch(
        {
          sessionEndsAt: "2027-01-01T19:00:00.000Z",
          revealAt: "2027-01-01T19:30:00.000Z",
        },
        now,
      ),
    ).toEqual({
      sessionStartsAt: "2027-01-01T20:00:00.000Z",
      sessionEndsAt: null,
      revealAt: null,
    });
    expect(
      openNowPatch(
        {
          sessionEndsAt: "2027-01-02T02:00:00.000Z",
          revealAt: "2027-01-02T10:00:00.000Z",
        },
        now,
      ),
    ).toEqual({ sessionStartsAt: "2027-01-01T20:00:00.000Z" });
  });
});
