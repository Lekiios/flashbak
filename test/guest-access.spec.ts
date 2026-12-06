import { Alepha } from "alepha";
import { $repository } from "alepha/orm";
import { describe, expect, it } from "vitest";

import { AdminController } from "../src/api/controllers/AdminController.ts";
import { GuestController } from "../src/api/controllers/GuestController.ts";
import { deviceEntity } from "../src/api/entities/deviceEntity.ts";
import { EventService } from "../src/api/services/EventService.ts";

const ADMIN_TOKEN = "admin-token-for-tests-0123456789";

class Devices {
  repo = $repository(deviceEntity);
}

/** A browser: keeps the cookies the server sets, like a phone would. */
class Browser {
  protected jar = new Map<string, string>();

  headers(): Record<string, string> {
    const cookie = [...this.jar].map(([k, v]) => `${k}=${v}`).join("; ");
    return cookie ? { cookie } : {};
  }

  keep(raw: Response | undefined) {
    for (const line of raw?.headers.getSetCookie() ?? []) {
      const [pair, ...attributes] = line.split(";");
      const index = pair.indexOf("=");
      const name = pair.slice(0, index).trim();
      const value = pair.slice(index + 1).trim();
      const expired = attributes.some((a) => /max-age=0\b/i.test(a.trim()));
      if (expired || value === "") this.jar.delete(name);
      else this.jar.set(name, value);
    }
  }
}

const setup = async (env: Record<string, string> = {}) => {
  const alepha = Alepha.create({
    env: { APP_SECRET: "s".repeat(40), ADMIN_TOKEN, ...env },
  })
    .with(GuestController)
    .with(AdminController)
    .with(Devices);
  const guest = alepha.inject(GuestController);
  const admin = alepha.inject(AdminController);
  const devices = alepha.inject(Devices).repo;
  const events = alepha.inject(EventService);
  await alepha.start();
  const setPassword = (password: string) =>
    admin.updateEvent.run({
      headers: { "x-admin-token": ADMIN_TOKEN },
      body: { password },
    });

  const unlock = async (browser: Browser, password: string) => {
    try {
      const res = await guest.unlock.fetch({
        body: { password },
        headers: browser.headers(),
      });
      browser.keep(res.raw);
      return { status: res.status, data: res.data };
    } catch (error) {
      return {
        status: (error as { data?: { status?: number } }).data?.status,
        data: undefined,
      };
    }
  };
  const state = async (browser: Browser) => {
    const res = await guest.getState.fetch({ headers: browser.headers() });
    browser.keep(res.raw);
    return res.data;
  };
  return { alepha, guest, admin, devices, events, setPassword, unlock, state };
};

describe("event access (Q8, D-006)", () => {
  it("is locked until the password is set and given", async () => {
    const t = await setup();
    const phone = new Browser();
    expect((await t.state(phone)).access).toBe("locked");
    // No password set yet: nobody gets in.
    expect((await t.unlock(phone, "anything")).status).toBe(403);
  });

  it("exchanges the right password for a device cookie that survives reloads", async () => {
    const t = await setup();
    await t.setPassword("soiree-2027");
    const phone = new Browser();

    expect((await t.unlock(phone, "wrong")).status).toBe(403);
    const ok = await t.unlock(phone, "soiree-2027");
    expect(ok.status).toBe(200);
    expect(ok.data?.access).toBe("guest");

    // A reload: same cookie, still in, nothing to type.
    expect((await t.state(phone)).access).toBe("guest");
    expect(await t.devices.count()).toBe(1);

    // Opening the link again does not create a second device (no second roll).
    await t.unlock(phone, "soiree-2027");
    expect(await t.devices.count()).toBe(1);
  });

  it("keeps devices already in when the password changes", async () => {
    const t = await setup();
    await t.setPassword("first-password");
    const early = new Browser();
    await t.unlock(early, "first-password");

    await t.setPassword("second-password");

    expect((await t.state(early)).access).toBe("guest");
    const late = new Browser();
    expect((await t.unlock(late, "first-password")).status).toBe(403);
    expect((await t.unlock(late, "second-password")).status).toBe(200);
  });

  it("limits wrong attempts per browser, not per bar", async () => {
    const t = await setup({ UNLOCK_ATTEMPTS_PER_BROWSER: "3" });
    await t.setPassword("soiree-2027");
    const guesser = new Browser();
    // The page always loads the state first. (The test client throws on a 4xx
    // and keeps no cookie from it, so the visitor id must come from here.)
    await t.state(guesser);
    for (let i = 0; i < 3; i++) {
      expect((await t.unlock(guesser, `guess-${i}`)).status).toBe(403);
    }
    expect((await t.unlock(guesser, "guess-4")).status).toBe(429);

    // Another phone on the same bar Wi-Fi is not punished.
    const neighbour = new Browser();
    await t.state(neighbour);
    expect((await t.unlock(neighbour, "soiree-2027")).status).toBe(200);
  });

  it("shows a blocked device as blocked", async () => {
    const t = await setup();
    await t.setPassword("soiree-2027");
    const phone = new Browser();
    await t.unlock(phone, "soiree-2027");
    const [device] = await t.devices.findMany({});
    await t.devices.updateById(device.id, { blocked: true });
    expect((await t.state(phone)).access).toBe("blocked");
  });
});

describe("first use (Q9)", () => {
  it("stores the first name and optional email on the device", async () => {
    const t = await setup();
    await t.setPassword("soiree-2027");
    const phone = new Browser();
    await t.unlock(phone, "soiree-2027");

    const res = await t.guest.updateProfile.fetch({
      body: { firstName: "  Léa ", email: "" },
      headers: phone.headers(),
    });
    expect(res.data.guest).toEqual({
      firstName: "Léa",
      roll: { size: 15, used: 0, remaining: 15 },
      partyPhotos: 0,
    });

    // Remembered on the device.
    expect((await t.state(phone)).guest?.firstName).toBe("Léa");
  });

  it("refuses a profile without a device", async () => {
    const t = await setup();
    const stranger = new Browser();
    await expect(
      t.guest.updateProfile.fetch({
        body: { firstName: "Max" },
        headers: stranger.headers(),
      }),
    ).rejects.toMatchObject({ data: { status: 401 } });
  });
});

describe("admin token", () => {
  it("refuses a wrong token", async () => {
    const t = await setup();
    await expect(
      t.admin.getEvent.fetch({ headers: { "x-admin-token": "nope" } }),
    ).rejects.toMatchObject({ data: { status: 401 } });
  });
});

describe("event phase", () => {
  it("follows the session and reveal times", async () => {
    const t = await setup();
    const events = t.events;
    const fresh = await events.get();
    const hour = 3_600_000;
    const at = (offset: number) => new Date(Date.now() + offset).toISOString();

    // No start yet: not open until the organizer opens it.
    expect(events.phase(fresh)).toBe("before");
    const event = { ...fresh, sessionStartsAt: at(-hour) };
    expect(events.phase(event)).toBe("open");
    expect(events.phase({ ...event, sessionStartsAt: at(hour) })).toBe(
      "before",
    );
    expect(events.phase({ ...event, sessionEndsAt: at(-hour) })).toBe("closed");
    expect(
      events.phase({ ...event, sessionEndsAt: at(-hour), revealAt: at(-1) }),
    ).toBe("revealed");
  });
});
