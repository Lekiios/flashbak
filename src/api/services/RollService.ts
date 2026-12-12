import { $inject, type FileLike } from "alepha";
import { $storage } from "alepha/api/files";
import { DateTimeProvider } from "alepha/datetime";
import { $repository } from "alepha/orm";
import { ConflictError, ForbiddenError, HttpError } from "alepha/server";

import { type DeviceRow, deviceEntity } from "../entities/deviceEntity.ts";
import type { EventRow } from "../entities/eventEntity.ts";
import { type PhotoRow, photoEntity } from "../entities/photoEntity.ts";
import { EventService } from "./EventService.ts";

export interface Roll {
  size: number;
  used: number;
  remaining: number;
}

export interface ShotUpload {
  clientId: string;
  shotNumber: number;
  capturedAt: string;
  full: FileLike;
  album: FileLike;
}

/**
 * The roll lives on the server (F3, D-009): its size comes from the device or
 * the event, and what is used is the photos stored for that device. Nothing the
 * phone does (reload, rescan, clear its storage) gives shots back.
 */
export class RollService {
  protected readonly photos = $repository(photoEntity);
  protected readonly devices = $repository(deviceEntity);
  protected readonly events = $inject(EventService);
  /** Late uploads (offline queue, D-005) are still taken this long after the reveal. */
  protected readonly lateUploadMs = 24 * 3_600_000;
  /**
   * Two shots of one phone closer than this are a script, not a guest: the
   * wheel alone takes longer to wind (Q23).
   */
  protected readonly minShotGapMs = 1_500;
  protected readonly time = $inject(DateTimeProvider);

  /** Full-size JPEGs, for the organizer. Never served to guests. */
  protected readonly full = $storage({
    name: "photos-full",
    mimeTypes: ["image/jpeg"],
    maxSize: 6,
  });

  /** Lighter JPEGs, for the album after the reveal (F5). */
  protected readonly album = $storage({
    name: "photos-album",
    mimeTypes: ["image/jpeg"],
    maxSize: 2,
  });

  /**
   * One upload at a time per device, so two shots sent together cannot both
   * take the last frame. The app runs as a single process on the Pi.
   */
  protected readonly queues = new Map<string, Promise<unknown>>();

  size(device: DeviceRow, event: EventRow): number {
    return (
      device.rollSize ??
      (device.isBirthday ? event.birthdayRollSize : event.defaultRollSize)
    );
  }

  /**
   * Most photos the whole event takes (D-009, revised 2026-12-12): exactly
   * the rolls of every guest who joined, added up, each at its own size
   * (birthday, or set by the organizer). Nothing on top.
   */
  async photoCap(event?: EventRow): Promise<number> {
    const current = event ?? (await this.events.get());
    const devices = await this.devices.findMany({});
    return devices.reduce((sum, d) => sum + this.size(d, current), 0);
  }

  /** Every photo received tonight, hidden ones too: the shared roll (F6). */
  async partyTotal(): Promise<number> {
    return await this.photos.count();
  }

  async roll(device: DeviceRow, event?: EventRow): Promise<Roll> {
    const size = this.size(device, event ?? (await this.events.get()));
    const used = await this.photos.count({ deviceId: { eq: device.id } });
    return { size, used, remaining: Math.max(0, size - used) };
  }

  /**
   * Stores a shot, once. Sending the same clientId again returns the photo
   * already stored and changes nothing.
   */
  async upload(
    device: DeviceRow,
    shot: ShotUpload,
  ): Promise<{ photo: PhotoRow; roll: Roll }> {
    return this.serial(device.id, async () => {
      const event = await this.events.get();
      const existing = await this.byClientId(shot.clientId);
      if (existing) {
        if (existing.deviceId !== device.id) {
          throw new ConflictError("This photo id belongs to another device");
        }
        return { photo: existing, roll: await this.roll(device, event) };
      }

      this.checkReset(event, shot.capturedAt);
      this.checkWindow(event, shot.capturedAt);
      const before = await this.roll(device, event);
      if (before.remaining <= 0) throw new ConflictError("Roll full");
      await this.checkAbuse(device, event, shot.capturedAt);

      const full = await this.full.upload(shot.full);
      const album = await this.album.upload(shot.album).catch(async (e) => {
        await this.full.delete(full.id);
        throw e;
      });
      try {
        const photo = await this.photos.create({
          clientId: shot.clientId,
          deviceId: device.id,
          shotNumber: shot.shotNumber,
          capturedAt: shot.capturedAt,
          fullFileId: full.id,
          albumFileId: album.id,
        });
        return { photo, roll: await this.roll(device, event) };
      } catch (error) {
        await this.full.delete(full.id);
        await this.album.delete(album.id);
        throw error;
      }
    });
  }

  /**
   * A phone that waited with shots from before a reset sends them later: they
   * belong to a party that was wiped, so they leave the phone without a trace.
   */
  protected checkReset(event: EventRow, capturedAt: string) {
    if (event.resetAt && Date.parse(capturedAt) < Date.parse(event.resetAt)) {
      throw new HttpError(
        { status: 410 },
        { message: "Taken before the event was reset" },
      );
    }
  }

  /**
   * Shots are taken while the session is open; one taken offline before the
   * end may still arrive later, up to a day after the reveal.
   */
  protected checkWindow(event: EventRow, capturedAt: string) {
    const now = this.time.nowMillis();
    const at = (value?: string) => (value ? Date.parse(value) : undefined);
    if (this.events.phase(event) === "before") {
      // 425, not 403: the phone keeps the shot and tries again. A shot
      // taken while open, then stopped by a cleared or later start, arrives
      // once the organizer opens again instead of being dropped.
      throw new HttpError(
        { status: 425 },
        { message: "The session is not open: try again later" },
      );
    }
    const end = at(event.sessionEndsAt);
    if (end !== undefined && Date.parse(capturedAt) > end) {
      throw new ForbiddenError("Taken after the end of the session");
    }
    const reveal = at(event.revealAt);
    if (reveal !== undefined && now > reveal + this.lateUploadMs) {
      throw new ForbiddenError("Too late to add photos");
    }
  }

  /** The event cap and the gap between shots (Q23, D-009). */
  protected async checkAbuse(
    device: DeviceRow,
    event: EventRow,
    capturedAt: string,
  ) {
    if ((await this.photos.count()) >= (await this.photoCap(event))) {
      throw new ConflictError("The event has all its photos");
    }
    const at = Date.parse(capturedAt);
    const mine = await this.photos.findMany({
      where: { deviceId: { eq: device.id } },
    });
    if (
      mine.some(
        (p) => Math.abs(Date.parse(p.capturedAt) - at) < this.minShotGapMs,
      )
    ) {
      throw new ConflictError("Shots too close together");
    }
  }

  /** One of the two JPEGs of a photo, for the organizer (Q22). */
  async image(photo: PhotoRow, size: "full" | "album"): Promise<FileLike> {
    return size === "full"
      ? await this.full.download(photo.fullFileId)
      : await this.album.download(photo.albumFileId);
  }

  /** Removal on request (Q22): the photo and both its files, for good. */
  async remove(photo: PhotoRow): Promise<void> {
    await this.photos.deleteById(photo.id);
    await this.full.delete(photo.fullFileId).catch(() => undefined);
    await this.album.delete(photo.albumFileId).catch(() => undefined);
  }

  protected async byClientId(clientId: string): Promise<PhotoRow | undefined> {
    return await this.photos.findOne({ where: { clientId: { eq: clientId } } });
  }

  protected async serial<T>(key: string, run: () => Promise<T>): Promise<T> {
    const previous = this.queues.get(key) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(run);
    this.queues.set(key, next);
    try {
      return await next;
    } finally {
      if (this.queues.get(key) === next) this.queues.delete(key);
    }
  }
}
