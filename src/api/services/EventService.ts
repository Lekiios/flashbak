import { $inject } from "alepha";
import { CryptoProvider } from "alepha/crypto";
import { DateTimeProvider } from "alepha/datetime";
import { $repository } from "alepha/orm";
import { BadRequestError } from "alepha/server";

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
  expectedGuests?: number;
  retentionDays?: number;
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
    if (rest.expectedGuests !== undefined)
      patch.expectedGuests = rest.expectedGuests;
    if (rest.retentionDays !== undefined)
      patch.retentionDays = rest.retentionDays;
    // null clears a time (no session start: open now; no reveal: not yet).
    const times: Record<string, string | null> = {};
    for (const key of [
      "sessionStartsAt",
      "sessionEndsAt",
      "revealAt",
    ] as const) {
      if (rest[key] !== undefined) times[key] = rest[key];
    }
    this.checkOrder({ ...(await this.get()), ...(times as Partial<EventRow>) });
    if (password !== undefined) {
      // Changing the password keeps every device already in (D-006): devices
      // are identified by their cookie, never by the password they used.
      patch.passwordHash = await this.crypto.hashPassword(password);
      patch.password = password;
    }
    return await this.events.updateById(EVENT_ID, {
      ...patch,
      ...(times as Partial<EventRow>),
    });
  }

  /**
   * Times that are set must follow each other: start, then end, then reveal.
   * A reveal at the very end of the session is fine ("reveal now" ends it).
   */
  protected checkOrder(event: Partial<EventRow>) {
    const at = (value?: string | null) =>
      value ? Date.parse(value) : undefined;
    const start = at(event.sessionStartsAt);
    const end = at(event.sessionEndsAt);
    const reveal = at(event.revealAt);
    const before = (a?: number, b?: number, strict = false) =>
      a === undefined || b === undefined || (strict ? a < b : a <= b);
    if (
      !before(start, end, true) ||
      !before(end, reveal) ||
      !before(start, reveal)
    ) {
      throw new BadRequestError(
        "Times must follow each other: start, then end, then reveal",
      );
    }
  }

  /** When the album and everything with it is deleted (Q29); unset before a reveal. */
  expiresAt(event: EventRow): string | undefined {
    if (!event.revealAt) return undefined;
    return new Date(
      Date.parse(event.revealAt) + event.retentionDays * 86_400_000,
    ).toISOString();
  }

  /**
   * Whether the album of the current reveal was already deleted: a purge
   * after this reveal. A longer retention set afterwards does not bring the
   * photos back, so it does not undo this either.
   */
  isPurged(event: EventRow): boolean {
    return Boolean(
      event.revealAt &&
      event.purgedAt &&
      Date.parse(event.purgedAt) >= Date.parse(event.revealAt),
    );
  }

  async markPurged(): Promise<void> {
    await this.events.updateById(EVENT_ID, {
      purgedAt: this.time.nowISOString(),
    });
  }

  /** Records a reset (see eventEntity.resetAt): settings stay as they are. */
  async markReset(): Promise<EventRow> {
    await this.get();
    return await this.events.updateById(EVENT_ID, {
      resetAt: this.time.nowISOString(),
    });
  }

  /**
   * Every setting back to its default: name, password, times, rolls,
   * retention. Only the reset time survives, so a shot from the old run
   * still waiting on a phone stays refused. With no password the session is
   * not open (see phase): nothing starts until the organizer sets one.
   */
  async restoreDefaults(): Promise<EventRow> {
    const { resetAt } = await this.get();
    await this.events.deleteById(EVENT_ID);
    return await this.events.create({ id: EVENT_ID, resetAt });
  }

  /**
   * Most photos the whole event takes (D-009, Q23): every guest's roll, the
   * birthday person's bigger one, plus 10 %. 19 × 15 + 20 → 336. Integer math: 380 × 1.1 in floats is 418.00…06.
   */
  photoCap(event: EventRow): number {
    const others =
      Math.max(0, event.expectedGuests - 1) * event.defaultRollSize;
    return Math.ceil(((others + event.birthdayRollSize) * 11) / 10);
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
    // No password: nobody can join, so the session has not started, whatever
    // the times say (a new event, or right after "Tout effacer").
    if (!event.passwordHash) return "before";
    const start = at(event.sessionStartsAt);
    if (start !== undefined && now < start) return "before";
    const end = at(event.sessionEndsAt);
    if (end !== undefined && now >= end) return "closed";
    return "open";
  }
}
