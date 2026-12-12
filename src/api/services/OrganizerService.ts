import { $inject } from "alepha";
import { $repository } from "alepha/orm";
import { NotFoundError } from "alepha/server";

import { deviceEntity } from "../entities/deviceEntity.ts";
import { type PhotoRow, photoEntity } from "../entities/photoEntity.ts";
import { AlbumZipService } from "./AlbumZipService.ts";
import { EventService } from "./EventService.ts";
import { RollService } from "./RollService.ts";

export interface GuestRow {
  id: string;
  firstName?: string;
  isBirthday: boolean;
  blocked: boolean;
  /** The guest's own size, when the organizer set one. */
  rollSize?: number;
  size: number;
  used: number;
  remaining: number;
  lastShotAt?: string;
  joinedAt: string;
}

export interface PhotoView {
  id: string;
  deviceId: string;
  firstName?: string;
  shotNumber: number;
  capturedAt: string;
  receivedAt: string;
  hidden: boolean;
}

/** What the organizer sees and changes during the party (F9, E4). */
export class OrganizerService {
  protected readonly devices = $repository(deviceEntity);
  protected readonly photos = $repository(photoEntity);
  protected readonly events = $inject(EventService);
  protected readonly rolls = $inject(RollService);
  protected readonly zips = $inject(AlbumZipService);

  /** Every guest with their roll, newest activity first (Q21). */
  async guests(): Promise<GuestRow[]> {
    const event = await this.events.get();
    const devices = await this.devices.findMany({});
    const photos = await this.photos.findMany({});
    const rows = devices.map((d) => {
      const mine = photos.filter((p) => p.deviceId === d.id);
      const size = this.rolls.size(d, event);
      const last = mine
        .map((p) => p.createdAt)
        .sort()
        .at(-1);
      return {
        id: d.id,
        firstName: d.firstName,
        email: d.email,
        isBirthday: d.isBirthday,
        blocked: d.blocked,
        rollSize: d.rollSize,
        size,
        used: mine.length,
        remaining: Math.max(0, size - mine.length),
        lastShotAt: last,
        joinedAt: d.createdAt,
      };
    });
    return rows.sort((a, b) =>
      (b.lastShotAt ?? b.joinedAt).localeCompare(a.lastShotAt ?? a.joinedAt),
    );
  }

  async updateGuest(
    id: string,
    patch: {
      firstName?: string;
      isBirthday?: boolean;
      blocked?: boolean;
      rollSize?: number | null;
    },
  ): Promise<void> {
    const device = await this.devices.findById(id);
    if (!device) throw new NotFoundError("No such guest");
    const { rollSize, ...rest } = patch;
    await this.devices.updateById(id, {
      ...rest,
      ...(rollSize !== undefined
        ? ({ rollSize } as { rollSize?: number })
        : {}),
    });
  }

  /** Every photo, hidden ones included, with its photographer (Q22). */
  async photoList(): Promise<PhotoView[]> {
    const devices = new Map(
      (await this.devices.findMany({})).map((d) => [d.id, d]),
    );
    const photos = await this.photos.findMany({});
    return photos
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((p) => ({
        id: p.id,
        deviceId: p.deviceId,
        firstName: devices.get(p.deviceId)?.firstName,
        shotNumber: p.shotNumber,
        capturedAt: p.capturedAt,
        receivedAt: p.createdAt,
        hidden: p.hidden,
      }));
  }

  async photo(id: string): Promise<PhotoRow> {
    const photo = await this.photos.findById(id);
    if (!photo) throw new NotFoundError("No such photo");
    return photo;
  }

  async setHidden(id: string, hidden: boolean): Promise<void> {
    await this.photo(id);
    await this.photos.updateById(id, { hidden });
  }

  async remove(id: string): Promise<void> {
    await this.rolls.remove(await this.photo(id));
  }

  /**
   * Every photo (row and both files) and every guest are gone, the settings
   * stay: what the retention does once the album is over. The reset time is
   * recorded first, so a shot still waiting on a phone is refused for good
   * instead of landing in a new run.
   */
  async wipe(): Promise<{ photos: number; guests: number }> {
    await this.events.markReset();
    const photos = await this.photos.findMany({});
    for (const photo of photos) await this.rolls.remove(photo);
    const devices = await this.devices.deleteMany({ id: { isNotNull: true } });
    // The zip is a copy of the album: it goes with it.
    await this.zips.clear();
    return { photos: photos.length, guests: devices.length };
  }

  /**
   * Starts over from scratch ("Tout effacer"): the wipe, then every setting
   * back to its default (name, password, times...). The old invitation links
   * stop working until the organizer sets a new password.
   */
  async reset(): Promise<{ photos: number; guests: number }> {
    const done = await this.wipe();
    await this.events.restoreDefaults();
    return done;
  }
}
