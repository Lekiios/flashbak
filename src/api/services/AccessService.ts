import { $env, $inject, z } from "alepha";
import { $repository } from "alepha/orm";
import { $rateLimit } from "alepha/rate-limit";
import {
  ConflictError,
  ForbiddenError,
  TooManyRequestsError,
} from "alepha/server";
import { $cookie } from "alepha/server/cookies";

import { type DeviceRow, deviceEntity } from "../entities/deviceEntity.ts";
import { EventService } from "./EventService.ts";

/** What the guest page needs to know to pick a screen. */
export type GuestAccess =
  | { access: "locked" }
  | { access: "blocked" }
  | { access: "guest"; device: DeviceRow };

/**
 * Event access (D-006): the event password is exchanged once for a signed,
 * HttpOnly device cookie that lasts beyond the 30-day retention. No accounts.
 */
export class AccessService {
  protected readonly devices = $repository(deviceEntity);
  protected readonly events = $inject(EventService);

  protected readonly env = $env(
    z.object({
      UNLOCK_ATTEMPTS_PER_BROWSER: z.integer().default(5),
      UNLOCK_ATTEMPTS_PER_IP: z.integer().default(40),
    }),
  );

  /** The device id, signed with APP_SECRET so it cannot be forged. */
  protected readonly deviceCookie = $cookie({
    name: "device",
    schema: z.uuid(),
    ttl: [120, "days"],
    httpOnly: true,
    sign: true,
  });

  /**
   * A random id for a browser that has no device yet, so wrong passwords are
   * limited per browser: everyone in a bar shares the same public IP.
   */
  protected readonly visitorCookie = $cookie({
    name: "visitor",
    schema: z.text({ minLength: 16, maxLength: 64 }),
    ttl: [1, "days"],
    httpOnly: true,
    sign: true,
  });

  protected readonly perBrowser = $rateLimit({
    name: "unlock:browser",
    limit: () => this.env.UNLOCK_ATTEMPTS_PER_BROWSER,
    window: [15, "minutes"],
  });

  // Generous: a whole bar may share one IP. It only stops scripted guessing.
  protected readonly perIp = $rateLimit({
    name: "unlock:ip",
    limit: () => this.env.UNLOCK_ATTEMPTS_PER_IP,
    window: [15, "minutes"],
  });

  async current(): Promise<GuestAccess> {
    const id = this.deviceCookie.get();
    if (!id) return { access: "locked" };
    const device = await this.devices.findById(id);
    if (!device) return { access: "locked" };
    if (device.blocked) return { access: "blocked" };
    return { access: "guest", device };
  }

  /**
   * Checks the event password and, when it matches, creates the device and
   * sets its cookie. A browser that already has a device keeps it: unlocking
   * again never hands out a second roll.
   */
  async unlock(
    password: string,
    visitorId: string,
    ip: string,
  ): Promise<GuestAccess> {
    const existing = await this.current();
    if (existing.access !== "locked") return existing;

    const byIp = await this.perIp.consume(ip);
    const byBrowser = await this.perBrowser.consume(visitorId);
    if (!byIp.allowed || !byBrowser.allowed) {
      throw new TooManyRequestsError(
        "Too many attempts, try again in a few minutes",
      );
    }

    if (!(await this.events.checkPassword(password))) {
      throw new ForbiddenError("Wrong password");
    }

    // A right password does not use up the browser's attempts.
    if (byBrowser.ticket) await this.perBrowser.refund(byBrowser.ticket);
    if (byIp.ticket) await this.perIp.refund(byIp.ticket);

    const device = await this.devices.create({});
    this.deviceCookie.set(device.id);
    this.visitorCookie.del();
    return { access: "guest", device };
  }

  /** The visitor id for rate limiting, created on first use. */
  visitorId(newId: () => string): string {
    const current = this.visitorCookie.get();
    if (current) return current;
    const id = newId();
    this.visitorCookie.set(id);
    return id;
  }

  /**
   * Sets the name that credits the device's photos (F10). It lives on the
   * device, so a change shows on every photo it took. Allowed until the
   * reveal; after it the album is what everyone has seen.
   */
  async updateProfile(
    device: DeviceRow,
    firstName: string,
    email?: string,
  ): Promise<DeviceRow> {
    const name = firstName.trim().replace(/\s+/g, " ");
    if (name !== device.firstName) {
      const event = await this.events.get();
      if (device.firstName && this.events.phase(event) === "revealed") {
        throw new ForbiddenError("Names can no longer change after the reveal");
      }
      await this.checkNameFree(device.id, name);
    }
    return await this.devices.updateById(device.id, {
      firstName: name,
      email: email?.trim() || undefined,
    });
  }

  /**
   * Two guests may not share a credit: the second Léa is asked for an
   * initial ("Léa M."). Case and accents are ignored, so "lea" is Léa too.
   */
  protected async checkNameFree(deviceId: string, name: string) {
    const key = this.nameKey(name);
    const others = await this.devices.findMany({
      where: { firstName: { isNotNull: true }, id: { ne: deviceId } },
    });
    if (others.some((other) => this.nameKey(other.firstName ?? "") === key)) {
      throw new ConflictError("This first name is already taken");
    }
  }

  /** "Léa", "lea" and " LÉA " are the same name; so are "Léa M." and "Léa M". */
  protected nameKey(name: string): string {
    return name
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLocaleLowerCase("fr")
      .replace(/[\s.]+/g, " ")
      .trim();
  }
}
