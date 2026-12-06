import { $inject, z } from "alepha";
import { $action, ForbiddenError, UnauthorizedError } from "alepha/server";

import { AccessService } from "../services/AccessService.ts";
import { AlbumService } from "../services/AlbumService.ts";
import { EventService } from "../services/EventService.ts";

/**
 * The album (F7, Q25, Q26). Nothing before the reveal, for anyone holding a
 * guest cookie: the birthday person included (F5). After it, every guest
 * sees every photo the organizer did not hide. The same invitation link and
 * QR codes lead here, so no other access exists.
 */
export class AlbumController {
  protected readonly access = $inject(AccessService);
  protected readonly events = $inject(EventService);
  protected readonly album = $inject(AlbumService);

  /** Photos never change once stored: cache them for the 30-day retention. */
  protected readonly cacheControl = "private, max-age=2592000, immutable";

  protected readonly photoView = z.object({
    id: z.uuid(),
    firstName: z.text().optional(),
    shotNumber: z.integer(),
    capturedAt: z.datetime(),
  });

  /** A guest's device, once the roll is developed. */
  protected async check() {
    const current = await this.access.current();
    if (current.access === "locked") throw new UnauthorizedError("No device");
    if (current.access === "blocked") throw new ForbiddenError("Blocked");
    const event = await this.events.get();
    if (this.events.phase(event) !== "revealed") {
      throw new ForbiddenError("The album is not revealed yet");
    }
    return event;
  }

  getAlbum = $action({
    method: "GET",
    path: "/album",
    description:
      "Every visible photo, in the order taken, with its photographer. Only after the reveal.",
    schema: {
      response: z.object({
        name: z.text(),
        revealAt: z.datetime().optional(),
        photos: z.array(this.photoView),
      }),
    },
    handler: async () => {
      const event = await this.check();
      return {
        name: event.name,
        revealAt: event.revealAt,
        photos: await this.album.list(),
      };
    },
  });

  albumImage = $action({
    method: "GET",
    path: "/album/photos/:id/:size",
    description:
      "One visible photo's JPEG, album size for the grid or full size to download. Only after the reveal.",
    schema: {
      params: z.object({ id: z.uuid(), size: z.enum(["album", "full"]) }),
      response: z.file(),
    },
    handler: async ({ params, reply }) => {
      await this.check();
      const { file, fileId } = await this.album.image(params.id, params.size);
      reply.setHeader("cache-control", this.cacheControl);
      reply.setHeader("etag", `"${fileId}"`);
      reply.setHeader("x-robots-tag", "noindex");
      return file;
    },
  });
}
