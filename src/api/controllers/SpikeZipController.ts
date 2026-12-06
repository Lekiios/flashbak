import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

import { $env, $inject, AlephaError, z } from "alepha";
import { $storage } from "alepha/api/files";
import { DateTimeProvider } from "alepha/datetime";
import { $action, HttpError, UnauthorizedError } from "alepha/server";
import { type ZipEntry, ZipArchive } from "alepha/system";

/**
 * Q7 spike: can the Pi build and serve the album zip (~300 MB, D-008/D-009)
 * within the 384m memory cap, with HTTP Range so a dropped 4G download resumes?
 *
 * Alepha's file responses stream but do not handle Range, so the download is
 * served here from disk with `createReadStream({ start, end })`. Delete this
 * controller with SpikeController once the dry run passes.
 */
export class SpikeZipController {
  protected readonly env = $env(
    z.object({
      SPIKE_TOKEN: z.text({ minLength: 16 }).optional(),
      STORAGE_PATH: z.text().optional(),
      DATA_DIR: z.text().optional(),
    }),
  );

  protected readonly zip = $inject(ZipArchive);
  protected readonly time = $inject(DateTimeProvider);

  // Same storage as SpikeController: the photos copied into the zip.
  protected readonly photos = $storage({
    name: "spike-photos",
    mimeTypes: ["image/jpeg"],
    maxSize: 5,
  });

  protected readonly tokenHeader = z.object({ "x-spike-token": z.text() });

  protected checkToken(token: string | undefined) {
    const expected = this.env.SPIKE_TOKEN;
    if (!expected || token !== expected) {
      throw new UnauthorizedError("Bad spike token");
    }
  }

  protected zipPath(): string {
    const root = this.env.STORAGE_PATH ?? this.env.DATA_DIR ?? "data";
    return join(root, "spike-zip", "album.zip");
  }

  buildZip = $action({
    method: "POST",
    path: "/spike/zip",
    description:
      "Builds a STORED zip of N copies of the latest spike photo on disk, and reports time, size and peak memory.",
    timeout: false,
    schema: {
      headers: this.tokenHeader,
      query: z.object({
        copies: z.integer().min(1).max(2000).optional(),
      }),
      response: z.object({
        size: z.number(),
        entries: z.number(),
        ms: z.number(),
        peakRssMb: z.number(),
      }),
    },
    handler: async ({ headers, query }) => {
      this.checkToken(headers["x-spike-token"]);
      const latest = (await this.photos.list({ size: 1 })).content[0];
      if (!latest) {
        throw new HttpError(
          { status: 409 },
          { message: "Upload a spike photo first" },
        );
      }

      const copies = query.copies ?? 600;
      const photos = this.photos;
      // ZipArchive takes a plain iterable and reads entries one after the
      // other, so each photo stream is only opened when the zip reaches it.
      const lazy = (): ReadableStream<Uint8Array<ArrayBuffer>> => {
        let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
        return new ReadableStream<Uint8Array<ArrayBuffer>>({
          async pull(controller) {
            reader ??= (await photos.download(latest)).stream().getReader();
            const { done, value } = await reader.read();
            if (done) controller.close();
            else controller.enqueue(value as Uint8Array<ArrayBuffer>);
          },
        });
      };
      function* entries(): Generator<ZipEntry> {
        for (let i = 0; i < copies; i++) {
          yield {
            name: `flashbak/photo-${String(i + 1).padStart(4, "0")}.jpg`,
            data: lazy(),
            method: "store",
          };
        }
      }

      const path = this.zipPath();
      await mkdir(dirname(path), { recursive: true });

      let peakRss = process.memoryUsage().rss;
      const sampler = setInterval(() => {
        peakRss = Math.max(peakRss, process.memoryUsage().rss);
      }, 200);
      const started = this.time.nowMillis();
      try {
        await pipeline(
          Readable.fromWeb(this.zip.create(entries()) as never),
          createWriteStream(path),
        );
      } finally {
        clearInterval(sampler);
      }

      const { size } = await stat(path);
      return {
        size,
        entries: copies,
        ms: this.time.nowMillis() - started,
        peakRssMb: Math.round(peakRss / 1024 / 1024),
      };
    },
  });

  downloadZip = $action({
    method: "GET",
    path: "/spike/zip",
    description:
      "Serves the spike zip with ETag and single-range HTTP Range support (206, 416, If-Range).",
    timeout: false,
    schema: {
      // Header or query, so a phone browser can test the download too.
      query: z.object({ token: z.text().optional() }),
      headers: z.object({
        "x-spike-token": z.text().optional(),
        range: z.text().optional(),
        "if-range": z.text().optional(),
      }),
      response: z.file(),
    },
    handler: async ({ query, headers, reply }) => {
      this.checkToken(headers["x-spike-token"] ?? query.token);

      const path = this.zipPath();
      const info = await stat(path).catch(() => undefined);
      if (!info) {
        throw new HttpError(
          { status: 404 },
          { message: "Build the zip first" },
        );
      }

      const size = info.size;
      const etag = `"${size.toString(16)}-${Math.floor(info.mtimeMs).toString(16)}"`;
      reply.setHeader("accept-ranges", "bytes");
      reply.setHeader("etag", etag);
      reply.setHeader("cache-control", "private, no-cache");

      let start = 0;
      let end = size - 1;
      const range = headers.range;
      const ifRange = headers["if-range"];
      if (range && (!ifRange || ifRange === etag)) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
        if (!match || (match[1] === "" && match[2] === "")) {
          reply.setHeader("content-range", `bytes */${size}`);
          throw new HttpError({ status: 416 }, { message: "Bad range" });
        }
        if (match[1] === "") {
          start = Math.max(0, size - Number(match[2]));
        } else {
          start = Number(match[1]);
          if (match[2] !== "") end = Math.min(Number(match[2]), size - 1);
        }
        if (start >= size || start > end) {
          reply.setHeader("content-range", `bytes */${size}`);
          throw new HttpError(
            { status: 416 },
            { message: "Range not satisfiable" },
          );
        }
        reply.status = 206;
        reply.setHeader("content-range", `bytes ${start}-${end}/${size}`);
      }

      const length = end - start + 1;
      reply.setHeader("content-length", String(length));
      return {
        name: "flashbak-album.zip",
        type: "application/zip",
        size: length,
        lastModified: Math.floor(info.mtimeMs),
        stream: () =>
          Readable.toWeb(
            createReadStream(path, { start, end }),
          ) as ReadableStream<Uint8Array>,
        arrayBuffer: async () => {
          throw new AlephaError("The zip is only streamed");
        },
        text: async () => {
          throw new AlephaError("The zip is only streamed");
        },
      };
    },
  });
}
