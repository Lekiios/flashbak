import { type Infer, z } from "alepha";

/** The guest's roll, counted on the server (F3). */
export const rollSchema = z.object({
  size: z.integer(),
  used: z.integer(),
  remaining: z.integer(),
});

export const eventPhaseSchema = z.enum([
  "before",
  "open",
  "closed",
  "revealed",
]);

/** Everything the guest page needs to choose its screen. */
export const guestStateSchema = z.object({
  access: z.enum(["locked", "blocked", "guest"]),
  event: z.object({
    name: z.text(),
    phase: eventPhaseSchema,
    sessionStartsAt: z.datetime().optional(),
    sessionEndsAt: z.datetime().optional(),
    revealAt: z.datetime().optional(),
  }),
  guest: z
    .object({
      firstName: z.text().optional(),
      email: z.text().optional(),
      roll: rollSchema,
      /** Photos the whole party has taken: a number, never content (F6). */
      partyPhotos: z.integer(),
    })
    .optional(),
});

export type GuestState = Infer<typeof guestStateSchema>;
