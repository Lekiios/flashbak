import { $inject, z } from "alepha";
import { CryptoProvider } from "alepha/crypto";
import { $action, ForbiddenError, UnauthorizedError } from "alepha/server";

import {
  type GuestState,
  guestStateSchema,
  rollSchema,
} from "../schemas/guestStateSchema.ts";
import { AccessService, type GuestAccess } from "../services/AccessService.ts";
import { EventService } from "../services/EventService.ts";
import { RollService } from "../services/RollService.ts";

/** The guest side of event access and first use (F1, F10, D-006). */
export class GuestController {
  protected readonly access = $inject(AccessService);
  protected readonly events = $inject(EventService);
  protected readonly rolls = $inject(RollService);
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
          ? {
              firstName: current.device.firstName,
              email: current.device.email,
              roll: await this.rolls.roll(current.device, event),
              partyPhotos: await this.rolls.partyTotal(),
            }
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

  uploadShot = $action({
    method: "POST",
    path: "/guest/photos",
    description:
      "Stores one shot of the guest's roll. Safe to retry: the same clientId is stored once.",
    schema: {
      body: z.object({
        clientId: z.uuid(),
        shotNumber: z.integer().min(1).max(100),
        capturedAt: z.datetime(),
        full: z.file({ maxBytes: 6_000_000 }),
        album: z.file({ maxBytes: 2_000_000 }),
      }),
      response: z.object({
        clientId: z.uuid(),
        roll: rollSchema,
      }),
    },
    handler: async ({ body }) => {
      const current = await this.access.current();
      if (current.access === "blocked") throw new ForbiddenError("Blocked");
      if (current.access !== "guest") throw new UnauthorizedError("No device");
      if (!current.device.firstName) {
        throw new ForbiddenError("A first name is needed to credit the photo");
      }
      const { photo, roll } = await this.rolls.upload(current.device, body);
      return { clientId: photo.clientId, roll };
    },
  });
}
