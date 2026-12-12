import { $env, $inject, z } from "alepha";
import { CryptoProvider } from "alepha/crypto";
import { $action, UnauthorizedError } from "alepha/server";
import { $cookie } from "alepha/server/cookies";

import { AlbumZipService } from "../services/AlbumZipService.ts";
import { EventService } from "../services/EventService.ts";
import { OrganizerService } from "../services/OrganizerService.ts";
import { RollService } from "../services/RollService.ts";

/**
 * The organizer's side (F9, D-006, E4). Opened by the secret admin link
 * (`/orga#t=<ADMIN_TOKEN>`): the page trades the token once for a signed
 * HttpOnly cookie, so photos show in plain <img> tags. The X-Admin-Token
 * header still works, for curl. Unset ADMIN_TOKEN refuses everything.
 */
export class AdminController {
  protected readonly env = $env(
    z.object({ ADMIN_TOKEN: z.text({ minLength: 24 }).optional() }),
  );
  protected readonly events = $inject(EventService);
  protected readonly organizer = $inject(OrganizerService);
  protected readonly rolls = $inject(RollService);
  protected readonly zips = $inject(AlbumZipService);
  protected readonly crypto = $inject(CryptoProvider);

  /**
   * Holds a fingerprint of the admin token, so changing ADMIN_TOKEN logs
   * every organizer phone out.
   */
  protected readonly session = $cookie({
    name: "orga",
    schema: z.text({ maxLength: 128 }),
    ttl: [60, "days"],
    httpOnly: true,
    sign: true,
  });

  protected readonly tokenHeader = z.object({
    "x-admin-token": z.text().optional(),
  });

  protected readonly eventView = z.object({
    name: z.text(),
    hasPassword: z.boolean(),
    /** Readable for the organizer only; unset for one set before it was kept. */
    password: z.text().optional(),
    defaultRollSize: z.integer(),
    birthdayRollSize: z.integer(),
    expectedGuests: z.integer(),
    retentionDays: z.integer(),
    /** When everything is deleted (Q29); unset before a reveal is set. */
    expiresAt: z.datetime().optional(),
    purgedAt: z.datetime().optional(),
    /** The current reveal's album was deleted by the retention. */
    purged: z.boolean(),
    photoCap: z.integer(),
    photos: z.integer(),
    sessionStartsAt: z.datetime().optional(),
    sessionEndsAt: z.datetime().optional(),
    revealAt: z.datetime().optional(),
    phase: z.text(),
  });

  protected readonly guestView = z.object({
    id: z.uuid(),
    firstName: z.text().optional(),
    /** As the guest typed it, for the organizer to spot a typo. */
    email: z.text().optional(),
    isBirthday: z.boolean(),
    blocked: z.boolean(),
    rollSize: z.integer().optional(),
    size: z.integer(),
    used: z.integer(),
    remaining: z.integer(),
    lastShotAt: z.datetime().optional(),
    joinedAt: z.datetime(),
  });

  protected readonly photoView = z.object({
    id: z.uuid(),
    deviceId: z.uuid(),
    firstName: z.text().optional(),
    shotNumber: z.integer(),
    capturedAt: z.datetime(),
    receivedAt: z.datetime(),
    hidden: z.boolean(),
  });

  protected async fingerprint(token: string): Promise<string> {
    return (await this.crypto.hash(`flashbak-orga:${token}`)).slice(0, 32);
  }

  /** The header (curl) or the session cookie (the /orga page). */
  protected async check(headers: { "x-admin-token"?: string }) {
    const expected = this.env.ADMIN_TOKEN;
    if (!expected) throw new UnauthorizedError("Organizer access is off");
    const token = headers["x-admin-token"];
    if (token && this.crypto.equals(token, expected)) return;
    const cookie = this.session.get();
    if (cookie && this.crypto.equals(cookie, await this.fingerprint(expected)))
      return;
    throw new UnauthorizedError("Bad admin token");
  }

  protected async view() {
    const event = await this.events.get();
    return {
      name: event.name,
      hasPassword: Boolean(event.passwordHash),
      password: event.password,
      defaultRollSize: event.defaultRollSize,
      birthdayRollSize: event.birthdayRollSize,
      expectedGuests: event.expectedGuests,
      retentionDays: event.retentionDays,
      expiresAt: this.events.expiresAt(event),
      purgedAt: event.purgedAt,
      purged: this.events.isPurged(event),
      photoCap: this.events.photoCap(event),
      photos: await this.rolls.partyTotal(),
      sessionStartsAt: event.sessionStartsAt,
      sessionEndsAt: event.sessionEndsAt,
      revealAt: event.revealAt,
      phase: this.events.phase(event),
    };
  }

  login = $action({
    method: "POST",
    path: "/admin/session",
    description:
      "Trades the admin token from the secret link for the organizer cookie.",
    schema: {
      body: z.object({ token: z.text({ maxLength: 200 }) }),
      response: z.object({ ok: z.boolean() }),
    },
    handler: async ({ body }) => {
      await this.check({ "x-admin-token": body.token });
      this.session.set(await this.fingerprint(body.token));
      return { ok: true };
    },
  });

  logout = $action({
    method: "DELETE",
    path: "/admin/session",
    description: "Forgets the organizer cookie on this phone.",
    schema: { response: z.object({ ok: z.boolean() }) },
    handler: async () => {
      this.session.del();
      return { ok: true };
    },
  });

  getEvent = $action({
    method: "GET",
    path: "/admin/event",
    description: "The event settings and counts, for the organizer.",
    schema: { headers: this.tokenHeader, response: this.eventView },
    handler: async ({ headers }) => {
      await this.check(headers);
      return this.view();
    },
  });

  updateEvent = $action({
    method: "PATCH",
    path: "/admin/event",
    description:
      "Changes the event settings, during the party too. null clears a time. A new password stops the old link for new devices only.",
    schema: {
      headers: this.tokenHeader,
      body: z.object({
        name: z.text({ minLength: 1, maxLength: 80 }).optional(),
        password: z.text({ minLength: 6, maxLength: 200 }).optional(),
        defaultRollSize: z.integer().min(1).max(50).optional(),
        birthdayRollSize: z.integer().min(1).max(50).optional(),
        expectedGuests: z.integer().min(1).max(200).optional(),
        retentionDays: z.integer().min(1).max(365).optional(),
        sessionStartsAt: z.datetime().nullable().optional(),
        sessionEndsAt: z.datetime().nullable().optional(),
        revealAt: z.datetime().nullable().optional(),
      }),
      response: this.eventView,
    },
    handler: async ({ headers, body }) => {
      await this.check(headers);
      await this.events.update(body);
      return this.view();
    },
  });

  listGuests = $action({
    method: "GET",
    path: "/admin/guests",
    description:
      "Every guest with shots taken and left, latest activity first (Q21).",
    schema: {
      headers: this.tokenHeader,
      response: z.object({ guests: z.array(this.guestView) }),
    },
    handler: async ({ headers }) => {
      await this.check(headers);
      return { guests: await this.organizer.guests() };
    },
  });

  updateGuest = $action({
    method: "PATCH",
    path: "/admin/guests/:id",
    description:
      "Birthday person, own roll size (null: back to the event's), block, name (Q20, Q23).",
    schema: {
      headers: this.tokenHeader,
      params: z.object({ id: z.uuid() }),
      body: z.object({
        firstName: z.text({ minLength: 1, maxLength: 40 }).optional(),
        isBirthday: z.boolean().optional(),
        blocked: z.boolean().optional(),
        rollSize: z.integer().min(1).max(50).nullable().optional(),
      }),
      response: z.object({ guests: z.array(this.guestView) }),
    },
    handler: async ({ headers, params, body }) => {
      await this.check(headers);
      await this.organizer.updateGuest(params.id, body);
      return { guests: await this.organizer.guests() };
    },
  });

  listPhotos = $action({
    method: "GET",
    path: "/admin/photos",
    description:
      "Every photo, hidden ones included, newest first, with its photographer (Q22).",
    schema: {
      headers: this.tokenHeader,
      response: z.object({ photos: z.array(this.photoView) }),
    },
    handler: async ({ headers }) => {
      await this.check(headers);
      return { photos: await this.organizer.photoList() };
    },
  });

  updatePhoto = $action({
    method: "PATCH",
    path: "/admin/photos/:id",
    description:
      "Hides or shows a photo: a hidden one never reaches the album.",
    schema: {
      headers: this.tokenHeader,
      params: z.object({ id: z.uuid() }),
      body: z.object({ hidden: z.boolean() }),
      response: z.object({ ok: z.boolean() }),
    },
    handler: async ({ headers, params, body }) => {
      await this.check(headers);
      await this.organizer.setHidden(params.id, body.hidden);
      return { ok: true };
    },
  });

  deletePhoto = $action({
    method: "DELETE",
    path: "/admin/photos/:id",
    description: "Removal on request: the photo and both files, for good.",
    schema: {
      headers: this.tokenHeader,
      params: z.object({ id: z.uuid() }),
      response: z.object({ ok: z.boolean() }),
    },
    handler: async ({ headers, params }) => {
      await this.check(headers);
      await this.organizer.remove(params.id);
      return { ok: true };
    },
  });

  reset = $action({
    method: "POST",
    path: "/admin/reset",
    description:
      "Starts over: deletes every photo, forgets every guest and puts every setting back to its default (name, password, times). Asks for the word RESET.",
    schema: {
      headers: this.tokenHeader,
      body: z.object({ confirm: z.literal("RESET") }),
      response: z.object({
        photos: z.integer(),
        guests: z.integer(),
        event: this.eventView,
      }),
    },
    handler: async ({ headers }) => {
      await this.check(headers);
      const done = await this.organizer.reset();
      return { ...done, event: await this.view() };
    },
  });

  orgaZipStatus = $action({
    method: "GET",
    path: "/admin/zip",
    description:
      "The album zip for the organizer's share link: nothing before the reveal, then built on the first ask.",
    schema: {
      headers: this.tokenHeader,
      response: z.object({
        revealed: z.boolean(),
        ready: z.boolean(),
        size: z.integer().optional(),
        photos: z.integer(),
      }),
    },
    handler: async ({ headers }) => {
      await this.check(headers);
      const event = await this.events.get();
      if (this.events.phase(event) !== "revealed") {
        return { revealed: false, ready: false, photos: 0 };
      }
      const { ready, size, photos } = await this.zips.status();
      return { revealed: true, ready, size, photos };
    },
  });

  photoImage = $action({
    method: "GET",
    path: "/admin/photos/:id/:size",
    description:
      "One photo's JPEG for the organizer, album size or full. Never cached by a proxy.",
    schema: {
      headers: this.tokenHeader,
      params: z.object({ id: z.uuid(), size: z.enum(["album", "full"]) }),
      response: z.file(),
    },
    handler: async ({ headers, params, reply }) => {
      await this.check(headers);
      const photo = await this.organizer.photo(params.id);
      reply.setHeader("cache-control", "private, max-age=3600");
      return await this.rolls.image(photo, params.size);
    },
  });
}
