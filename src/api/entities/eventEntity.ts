import { type Infer, z } from "alepha";
import { $entity, db } from "alepha/orm";

/**
 * The party. One installation serves one event, so this table holds a single
 * row whose id is EVENT_ID. The organizer edits it (E4); guests only read it.
 */
export const EVENT_ID = "party";

export const eventEntity = $entity({
  name: "events",
  schema: z.object({
    id: db.primaryKey(z.text()),
    name: db.default(z.text(), "Flashbak"),
    /** scrypt hash of the event password; unset means nobody can get in yet. */
    passwordHash: z.text().optional(),
    /**
     * The same password, readable, so the organizer console can show it. It
     * is no secret from guests (it travels in every invitation link); the
     * hash above stays what unlocks. Unset for a password set before it.
     */
    password: z.text().optional(),
    defaultRollSize: db.default(z.integer(), 15),
    birthdayRollSize: db.default(z.integer(), 20),
    /**
     * Expected guests, the birthday person included. Set the photo cap until
     * 2026-12-12; the cap is now the joined guests' rolls (D-009, revised).
     * Kept, unused, to need no migration.
     */
    expectedGuests: db.default(z.integer(), 20),
    sessionStartsAt: z.datetime().optional(),
    sessionEndsAt: z.datetime().optional(),
    revealAt: z.datetime().optional(),
    /**
     * When the organizer last wiped guests and photos. A shot taken before it
     * belongs to a run that is gone: it is refused for good (410).
     */
    resetAt: z.datetime().optional(),
    /** Days the album stays after the reveal; then everything is deleted (Q29). */
    retentionDays: db.default(z.integer(), 30),
    /** When the retention job last deleted everything. */
    purgedAt: z.datetime().optional(),
    createdAt: db.createdAt(),
    updatedAt: db.updatedAt(),
  }),
});

export type EventRow = Infer<typeof eventEntity.schema>;
