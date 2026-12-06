import { $inject, z } from "alepha";
import {
  $action,
  ConflictError,
  ForbiddenError,
  HttpError,
  UnauthorizedError,
} from "alepha/server";

import { AccessService } from "../services/AccessService.ts";
import { AlbumService } from "../services/AlbumService.ts";
import { AlbumZipService } from "../services/AlbumZipService.ts";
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
  protected readonly zip = $inject(AlbumZipService);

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
        /** When the album is deleted (Q29). */
        expiresAt: z.datetime().optional(),
        /** The retention is over and everything was deleted. */
        purged: z.boolean(),
        photos: z.array(this.photoView),
      }),
    },
    handler: async () => {
      const event = await this.check();
      return {
        name: event.name,
        revealAt: event.revealAt,
        expiresAt: this.events.expiresAt(event),
        purged: this.events.isPurged(event),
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

  zipStatus = $action({
    method: "GET",
    path: "/album/zip/status",
    description:
      "Whether the zip of the whole album is ready, and its size. Asking starts building it.",
    schema: {
      response: z.object({
        ready: z.boolean(),
        size: z.integer().optional(),
        photos: z.integer(),
      }),
    },
    handler: async () => {
      await this.check();
      const { ready, size, photos } = await this.zip.status();
      return { ready, size, photos };
    },
  });

  albumZip = $action({
    method: "GET",
    path: "/album/zip",
    description:
      "The whole album as one zip, both sizes. Honours Range, so a cut download resumes. 409 while it is being built.",
    schema: {
      headers: z.object({
        range: z.text().optional(),
        "if-range": z.text().optional(),
      }),
      response: z.file(),
    },
    handler: async ({ headers, reply }) => {
      await this.check();
      const status = await this.zip.status();
      if (!status.ready || status.size === undefined) {
        throw new ConflictError("The zip is being prepared");
      }
      const size = status.size;
      const etag = `"zip-${status.key}"`;
      reply.setHeader("accept-ranges", "bytes");
      reply.setHeader("etag", etag);
      reply.setHeader("cache-control", "private, no-cache");
      reply.setHeader("x-robots-tag", "noindex");

      // A resumed download sends If-Range: a different zip means start over.
      const ifRange = headers["if-range"];
      const range =
        headers.range && (!ifRange || ifRange === etag)
          ? this.parseRange(headers.range, size)
          : undefined;
      if (range === "invalid") {
        reply.setHeader("content-range", `bytes */${size}`);
        throw new HttpError(
          { status: 416 },
          { message: "Range not satisfiable" },
        );
      }
      const [start, end] = range ?? [0, size - 1];
      if (range) {
        reply.setStatus(206);
        reply.setHeader("content-range", `bytes ${start}-${end}/${size}`);
      }
      reply.setHeader("content-length", String(end - start + 1));
      return this.zip.file(status.key, start, end);
    },
  });

  /** One `bytes=a-b`, `bytes=a-` or `bytes=-n` range; anything else: the whole zip. */
  protected parseRange(
    header: string,
    size: number,
  ): [number, number] | "invalid" | undefined {
    const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
    if (!match || (match[1] === "" && match[2] === "")) return undefined;
    let start: number;
    let end: number;
    if (match[1] === "") {
      start = Math.max(0, size - Number(match[2]));
      end = size - 1;
    } else {
      start = Number(match[1]);
      end = match[2] === "" ? size - 1 : Math.min(Number(match[2]), size - 1);
    }
    if (start >= size || start > end) return "invalid";
    return [start, end];
  }
}
