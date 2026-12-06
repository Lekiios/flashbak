import { $env, $inject, z } from "alepha";
import { CryptoProvider } from "alepha/crypto";
import { $action, UnauthorizedError } from "alepha/server";

import { EventService } from "../services/EventService.ts";

/**
 * Minimal organizer access until the console (E4): the secret admin token
 * (D-006) in the X-Admin-Token header. Unset ADMIN_TOKEN refuses everything.
 */
export class AdminController {
  protected readonly env = $env(
    z.object({ ADMIN_TOKEN: z.text({ minLength: 24 }).optional() }),
  );
  protected readonly events = $inject(EventService);
  protected readonly crypto = $inject(CryptoProvider);

  protected readonly tokenHeader = z.object({ "x-admin-token": z.text() });

  protected readonly eventView = z.object({
    name: z.text(),
    hasPassword: z.boolean(),
    defaultRollSize: z.integer(),
    birthdayRollSize: z.integer(),
    sessionStartsAt: z.datetime().optional(),
    sessionEndsAt: z.datetime().optional(),
    revealAt: z.datetime().optional(),
    phase: z.text(),
  });

  protected checkToken(token: string) {
    const expected = this.env.ADMIN_TOKEN;
    if (!expected || !this.crypto.equals(token, expected)) {
      throw new UnauthorizedError("Bad admin token");
    }
  }

  protected async view() {
    const event = await this.events.get();
    return {
      name: event.name,
      hasPassword: Boolean(event.passwordHash),
      defaultRollSize: event.defaultRollSize,
      birthdayRollSize: event.birthdayRollSize,
      sessionStartsAt: event.sessionStartsAt,
      sessionEndsAt: event.sessionEndsAt,
      revealAt: event.revealAt,
      phase: this.events.phase(event),
    };
  }

  getEvent = $action({
    method: "GET",
    path: "/admin/event",
    description: "The event settings, for the organizer.",
    schema: { headers: this.tokenHeader, response: this.eventView },
    handler: async ({ headers }) => {
      this.checkToken(headers["x-admin-token"]);
      return this.view();
    },
  });

  updateEvent = $action({
    method: "PATCH",
    path: "/admin/event",
    description:
      "Changes the event settings. A new password stops the old link for new devices only.",
    schema: {
      headers: this.tokenHeader,
      body: z.object({
        name: z.text({ minLength: 1, maxLength: 80 }).optional(),
        password: z.text({ minLength: 6, maxLength: 200 }).optional(),
        defaultRollSize: z.integer().min(1).max(50).optional(),
        birthdayRollSize: z.integer().min(1).max(50).optional(),
        sessionStartsAt: z.datetime().nullable().optional(),
        sessionEndsAt: z.datetime().nullable().optional(),
        revealAt: z.datetime().nullable().optional(),
      }),
      response: this.eventView,
    },
    handler: async ({ headers, body }) => {
      this.checkToken(headers["x-admin-token"]);
      await this.events.update(body);
      return this.view();
    },
  });
}
