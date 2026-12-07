import { type Infer, z } from "alepha";
import { $entity, db } from "alepha/orm";

/**
 * A guest's phone (D-006). Created when the event password is accepted, and
 * identified by a signed HttpOnly cookie holding its id. No account: the first
 * name and the optional email belong to the device.
 */
export const deviceEntity = $entity({
  name: "devices",
  schema: z.object({
    id: db.primaryKey(),
    firstName: z.text({ maxLength: 40 }).optional(),
    /** Only used to send the album link after the reveal (F7). */
    email: z.email().optional(),
    /** When the album link was mailed to `email`: once per guest (Q28). */
    albumMailedAt: z.datetime().optional(),
    /** Overrides the event's roll size for this guest (F3, D-009). */
    rollSize: z.integer().optional(),
    isBirthday: db.default(z.boolean(), false),
    blocked: db.default(z.boolean(), false),
    createdAt: db.createdAt(),
    updatedAt: db.updatedAt(),
  }),
});

export type DeviceRow = Infer<typeof deviceEntity.schema>;
