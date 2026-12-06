import { $inject, z } from "alepha";
import { CryptoProvider } from "alepha/crypto";
import { $action, UnauthorizedError } from "alepha/server";

import {
  type GuestState,
  guestStateSchema,
} from "../schemas/guestStateSchema.ts";
import { AccessService, type GuestAccess } from "../services/AccessService.ts";
import { EventService } from "../services/EventService.ts";

/** The guest side of event access and first use (F1, F10, D-006). */
export class GuestController {
  protected readonly access = $inject(AccessService);
  protected readonly events = $inject(EventService);
  protected readonly crypto = $inject(CryptoProvider);

  protected async state(current: GuestAccess): Promise<GuestState> {
    const event = await this.events.get();
    return {
      access: current.access,
      event: {
        name: event.name,
        phase: this.events.phase(event),
        sessionStartsAt: event.sessionStartsAt,
        sessionEndsAt: event.sessionEndsAt,
        revealAt: event.revealAt,
      },
      guest:
        current.access === "guest"
          ? { firstName: current.device.firstName, email: current.device.email }
          : undefined,
    };
  }

  getState = $action({
    method: "GET",
    path: "/guest/state",
    description:
      "Where this browser stands: locked, blocked or guest, and the event phase.",
    schema: { response: guestStateSchema },
    handler: async () => {
      const current = await this.access.current();
      // Hand a locked browser its visitor id up front, so its first unlock
      // attempt is already counted under a stable id.
      if (current.access === "locked")
        this.access.visitorId(() => this.crypto.randomText(32));
      return this.state(current);
    },
  });

  unlock = $action({
    method: "POST",
    path: "/guest/unlock",
    description:
      "Exchanges the event password (from the link fragment or typed) for a device cookie.",
    schema: {
      body: z.object({ password: z.text({ minLength: 1, maxLength: 200 }) }),
      response: guestStateSchema,
    },
    handler: async ({ body, ip }) => {
      const visitor = this.access.visitorId(() => this.crypto.randomText(32));
      return this.state(
        await this.access.unlock(body.password, visitor, ip ?? "unknown"),
      );
    },
  });

  updateProfile = $action({
    method: "POST",
    path: "/guest/profile",
    description:
      "Sets the guest's first name and optional email (first use, F1, F10).",
    schema: {
      body: z.object({
        firstName: z.text({ minLength: 1, maxLength: 40 }),
        email: z.union([z.email(), z.literal("")]).optional(),
      }),
      response: guestStateSchema,
    },
    handler: async ({ body }) => {
      const current = await this.access.current();
      if (current.access !== "guest") throw new UnauthorizedError("No device");
      const device = await this.access.updateProfile(
        current.device,
        body.firstName,
        body.email || undefined,
      );
      return this.state({ access: "guest", device });
    },
  });
}
