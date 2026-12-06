import { $inject } from "alepha";
import { $job } from "alepha/api/jobs";
import { DateTimeProvider } from "alepha/datetime";
import { $logger } from "alepha/logger";

import { EventService } from "./EventService.ts";
import { OrganizerService } from "./OrganizerService.ts";

/**
 * Retention (Q29, D-008): the album lives `retentionDays` after the reveal
 * (30 by default, set by the organizer), then every photo, both files, the
 * zip and every guest (first names, emails) are deleted from the Pi. The
 * event's settings stay. The laptop backup is the organizer's to purge:
 * `yarn backup:purge`.
 */
export class RetentionService {
  protected readonly events = $inject(EventService);
  protected readonly organizer = $inject(OrganizerService);
  protected readonly time = $inject(DateTimeProvider);
  protected readonly log = $logger();

  /** Hourly: a deletion due at 10:00 happens before 11:00. */
  purge = $job({
    name: "album.purge-expired",
    description:
      "Deletes every photo, the zip and every guest once the album's retention is over.",
    cron: "7 * * * *",
    handler: async () => {
      await this.purgeIfExpired();
    },
  });

  /** Deletes everything when the retention is over; true when it did. */
  async purgeIfExpired(): Promise<boolean> {
    const event = await this.events.get();
    const expires = this.events.expiresAt(event);
    if (!expires || this.time.nowMillis() < Date.parse(expires)) return false;
    if (this.events.isPurged(event)) return false;
    const done = await this.organizer.reset();
    await this.events.markPurged();
    this.log.info("Retention over: album deleted", { expires, ...done });
    return true;
  }
}
