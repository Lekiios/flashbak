import { type Infer, z } from "alepha";
import { $entity, db } from "alepha/orm";

import { deviceEntity } from "./deviceEntity.ts";

/**
 * One shot of a guest's roll (F3, F4). The phone sends two JPEGs it made
 * itself: the full one kept for the organizer, and a lighter one for the
 * album (F5). Neither is reachable by anyone before the reveal.
 */
export const photoEntity = $entity({
  name: "photos",
  schema: z.object({
    id: db.primaryKey(),
    /**
     * Chosen by the phone before the first try, so a retried upload (bad
     * network, reload, offline queue) is the same photo and never costs a
     * second shot.
     */
    clientId: z.uuid(),
    deviceId: db.ref(z.uuid(), () => deviceEntity.cols.id),
    /** The shot number shown on the phone, 1 for the first shot. */
    shotNumber: z.integer(),
    /** When the shutter was pressed, by the phone's clock. */
    capturedAt: z.datetime(),
    fullFileId: z.uuid(),
    albumFileId: z.uuid(),
    /** Hidden by the organizer (moderation, E4); still counts on the roll. */
    hidden: db.default(z.boolean(), false),
    createdAt: db.createdAt(),
  }),
  indexes: [{ column: "clientId", unique: true }, { column: "deviceId" }],
});

export type PhotoRow = Infer<typeof photoEntity.schema>;
