import { $inject } from "alepha";
import { CryptoProvider } from "alepha/crypto";
import { DateTimeProvider } from "alepha/datetime";
import { $repository } from "alepha/orm";

import {
  EVENT_ID,
  type EventRow,
  eventEntity,
} from "../entities/eventEntity.ts";

/** Where the party stands, from the guests' point of view (F9, F7). */
export type EventPhase = "before" | "open" | "closed" | "revealed";

export interface EventSettings {
  name?: string;
  password?: string;
  defaultRollSize?: number;
  birthdayRollSize?: number;
  sessionStartsAt?: string | null;
  sessionEndsAt?: string | null;
  revealAt?: string | null;
}

export class EventService {
  protected readonly events = $repository(eventEntity);
  protected readonly crypto = $inject(CryptoProvider);
  protected readonly time = $inject(DateTimeProvider);

  /** The single event row, created with defaults on first use. */
  async get(): Promise<EventRow> {
    const found = await this.events.findById(EVENT_ID);
    if (found) return found;
    return await this.events.upsert({ id: EVENT_ID }, { target: ["id"] });
  }

  async update(settings: EventSettings): Promise<EventRow> {
    await this.get();
    const { password, ...rest } = settings;
    const patch: Partial<EventRow> = {};
    if (rest.name !== undefined) patch.name = rest.name;
    if (rest.defaultRollSize !== undefined)
      patch.defaultRollSize = rest.defaultRollSize;
    if (rest.birthdayRollSize !== undefined)
      patch.birthdayRollSize = rest.birthdayRollSize;
    for (const key of [
      "sessionStartsAt",
      "sessionEndsAt",
      "revealAt",
    ] as const) {
      if (rest[key] !== undefined) patch[key] = rest[key] ?? undefined;
    }
    if (password !== undefined) {
      // Changing the password keeps every device already in (D-006): devices
      // are identified by their cookie, never by the password they used.
      patch.passwordHash = await this.crypto.hashPassword(password);
    }
    return await this.events.updateById(EVENT_ID, patch);
  }

  async checkPassword(password: string): Promise<boolean> {
    const event = await this.get();
    if (!event.passwordHash) return false;
    return await this.crypto.verifyPassword(password, event.passwordHash);
  }

  phase(event: EventRow): EventPhase {
    const now = this.time.nowMillis();
    const at = (value?: string) => (value ? Date.parse(value) : undefined);
    const reveal = at(event.revealAt);
    if (reveal !== undefined && now >= reveal) return "revealed";
    const start = at(event.sessionStartsAt);
    if (start !== undefined && now < start) return "before";
    const end = at(event.sessionEndsAt);
    if (end !== undefined && now >= end) return "closed";
    return "open";
  }
}
