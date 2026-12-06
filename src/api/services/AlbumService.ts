import { $inject, type FileLike } from "alepha";
import { $repository } from "alepha/orm";
import { NotFoundError } from "alepha/server";

import { deviceEntity } from "../entities/deviceEntity.ts";
import { photoEntity } from "../entities/photoEntity.ts";
import { RollService } from "./RollService.ts";

export interface AlbumPhoto {
  id: string;
  firstName?: string;
  shotNumber: number;
  capturedAt: string;
}

/**
 * The developed roll (F7, E5): every photo the organizer did not hide, in the
 * order they were taken. Who may see it, and when, is the controller's call.
 */
export class AlbumService {
  protected readonly photos = $repository(photoEntity);
  protected readonly devices = $repository(deviceEntity);
  protected readonly rolls = $inject(RollService);

  async list(): Promise<AlbumPhoto[]> {
    const photos = await this.photos.findMany({
      where: { hidden: { eq: false } },
    });
    const names = new Map(
      (await this.devices.findMany({})).map((d) => [d.id, d.firstName]),
    );
    return photos
      .map((p) => ({
        id: p.id,
        firstName: names.get(p.deviceId),
        shotNumber: p.shotNumber,
        capturedAt: p.capturedAt,
      }))
      .sort((a, b) => a.capturedAt.localeCompare(b.capturedAt));
  }

  /** One visible photo's JPEG; a hidden or unknown one does not exist. */
  async image(
    id: string,
    size: "album" | "full",
  ): Promise<{ file: FileLike; fileId: string }> {
    const photo = await this.photos.findById(id);
    if (!photo || photo.hidden) throw new NotFoundError("No such photo");
    return {
      file: await this.rolls.image(photo, size),
      fileId: size === "full" ? photo.fullFileId : photo.albumFileId,
    };
  }
}
