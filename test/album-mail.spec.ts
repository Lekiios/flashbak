import { Alepha } from "alepha";
import { DateTimeProvider } from "alepha/datetime";
import { EmailProvider, MemoryEmailProvider } from "alepha/email";
import { describe, expect, it } from "vitest";

import { AdminController } from "../src/api/controllers/AdminController.ts";
import { GuestController } from "../src/api/controllers/GuestController.ts";
import { AlbumMailService } from "../src/api/services/AlbumMailService.ts";
import { RetentionService } from "../src/api/services/RetentionService.ts";

const ADMIN_TOKEN = "admin-token-for-tests-0123456789";
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const at = (offset: number) => new Date(Date.now() + offset).toISOString();
const token = { "x-admin-token": ADMIN_TOKEN };
const SITE = "https://party.example";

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

/** A transport that fails, the first `failures` times. */
class FlakyEmailProvider extends MemoryEmailProvider {
  failures = 0;

  override async send(
    options: Parameters<MemoryEmailProvider["send"]>[0],
  ): ReturnType<MemoryEmailProvider["send"]> {
    if (this.failures > 0) {
      this.failures -= 1;
      throw new Error("SMTP down");
    }
    return await super.send(options);
  }
}

const setup = async (env: Record<string, string> = { PUBLIC_URL: SITE }) => {
  const alepha = Alepha.create({
    env: { APP_SECRET: "s".repeat(40), ADMIN_TOKEN, ...env },
  })
    .with({ provide: EmailProvider, use: FlakyEmailProvider })
    .with(GuestController)
    .with(AdminController)
    .with(RetentionService)
    .with(AlbumMailService);
  const guest = alepha.inject(GuestController);
  const admin = alepha.inject(AdminController);
  const mails = alepha.inject(AlbumMailService);
  const retention = alepha.inject(RetentionService);
  const outbox = alepha.inject(EmailProvider) as FlakyEmailProvider;
  const clock = alepha.inject(DateTimeProvider);
  await alepha.start();

  await admin.updateEvent.fetch({
    headers: token,
    body: {
      name: "Les 30 de Léa",
      password: "soiree 2027",
      sessionStartsAt: at(-2 * DAY),
      revealAt: at(HOUR),
      retentionDays: 30,
    },
  });

  const join = async (firstName: string, email?: string) => {
    const phone = new Phone();
    phone.keep(
      (await guest.unlock.fetch({ body: { password: "soiree 2027" } })).raw,
    );
    await guest.updateProfile.fetch({
      body: { firstName, email },
      headers: phone.headers(),
    });
    return phone;
  };
  const reveal = async () => {
    await admin.updateEvent.fetch({
      headers: token,
      body: { revealAt: at(-1_000) },
    });
  };
  const guestId = async (firstName: string) => {
    const { guests } = (await admin.listGuests.fetch({ headers: token })).data;
    const found = guests.find((g) => g.firstName === firstName);
    if (!found) throw new Error(`No guest ${firstName}`);
    return found.id;
  };

  return { admin, mails, retention, outbox, clock, join, reveal, guestId };
};

describe("reveal emails (Q28)", () => {
  it("mails nothing before the reveal", async () => {
    const t = await setup();
    await t.join("Léa", "lea@example.com");
    expect(await t.mails.sendLinks()).toBe(0);
    expect(t.outbox.records).toHaveLength(0);
  });

  it("mails the album link to every guest who left an email, once", async () => {
    const t = await setup();
    await t.join("Léa", "lea@example.com");
    await t.join("Tom", "tom@example.com");
    await t.join("Zoé"); // no email
    await t.reveal();

    expect(await t.mails.sendLinks()).toBe(2);
    expect(t.outbox.wasSent("lea@example.com", /Les 30 de Léa/)).toBe(true);
    expect(t.outbox.wasSent("tom@example.com")).toBe(true);
    expect(t.outbox.records).toHaveLength(2);

    // The next runs find nobody left.
    expect(await t.mails.sendLinks()).toBe(0);
    await t.clock.travel(1, "hours");
    expect(await t.mails.sendLinks()).toBe(0);
    expect(t.outbox.records).toHaveLength(2);
  });

  it("links to the album with the password in the fragment, and says until when", async () => {
    const t = await setup();
    await t.join("Léa", "lea@example.com");
    await t.reveal();
    await t.mails.sendLinks();
    const mail = t.outbox.last;
    const link = `${SITE}/#k=soiree%202027`;
    expect(mail?.body).toContain(`href="${link}"`);
    expect(mail?.text).toContain(link);
    expect(mail?.text).toContain("Salut Léa !");
    expect(mail?.text).toMatch(/jusqu'au \d{1,2} \p{L}+/u);
  });

  it("mails a guest who adds an email after the reveal on the next run", async () => {
    const t = await setup();
    await t.join("Léa", "lea@example.com");
    await t.reveal();
    await t.mails.sendLinks();
    await t.join("Tom", "tom@example.com");
    expect(await t.mails.sendLinks()).toBe(1);
    expect(t.outbox.wasSent("tom@example.com")).toBe(true);
  });

  it("does not mail a blocked guest", async () => {
    const t = await setup();
    await t.join("Léa", "lea@example.com");
    await t.admin.updateGuest.fetch({
      headers: token,
      params: { id: await t.guestId("Léa") },
      body: { blocked: true },
    });
    await t.reveal();
    expect(await t.mails.sendLinks()).toBe(0);
  });

  it("tries a failed send again on the next run, still once in the end", async () => {
    const t = await setup();
    await t.join("Léa", "lea@example.com");
    await t.reveal();
    t.outbox.failures = 1;
    expect(await t.mails.sendLinks()).toBe(0);
    expect(await t.mails.sendLinks()).toBe(1);
    expect(await t.mails.sendLinks()).toBe(0);
    expect(t.outbox.records).toHaveLength(1);
  });

  it("goes out by itself within 5 minutes of the reveal", async () => {
    const t = await setup();
    await t.join("Léa", "lea@example.com");
    await t.reveal();
    expect(t.outbox.records).toHaveLength(0);
    await t.clock.travel(5, "minutes");
    expect(t.outbox.wasSent("lea@example.com")).toBe(true);
    await t.clock.travel(1, "hours");
    expect(t.outbox.records).toHaveLength(1);
  });

  it("does not mail once the album is deleted", async () => {
    const t = await setup();
    await t.reveal();
    await t.clock.travel(31, "days");
    await t.retention.purgeIfExpired();
    // A guest who comes back after the deletion is a new device, unmailed.
    await t.join("Léa", "lea@example.com");
    expect(await t.mails.sendLinks()).toBe(0);
  });

  it("sends nothing in production without PUBLIC_URL to link to", async () => {
    const t = await setup({
      NODE_ENV: "production",
      DATABASE_URL: "sqlite://:memory:",
    });
    await t.join("Léa", "lea@example.com");
    await t.reveal();
    expect(await t.mails.sendLinks()).toBe(0);
  });
});
