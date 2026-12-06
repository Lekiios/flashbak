import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, open, readdir, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";

import { $env, $inject, type FileLike, z } from "alepha";
import { $logger } from "alepha/logger";
import { $repository } from "alepha/orm";

import { photoEntity } from "../entities/photoEntity.ts";
import { AlbumService } from "./AlbumService.ts";
import { RollService } from "./RollService.ts";
import { ZipWriter } from "./ZipWriter.ts";

export interface ZipStatus {
  ready: boolean;
  /** Bytes, once ready. */
  size?: number;
  photos: number;
}

/**
 * The whole album as one zip (Q27, D-008), built by the Pi next to the photos
 * and served from disk. It is built once per set of visible photos: a photo
 * hidden, deleted or arriving late makes a new one on the next request. Only
 * one build runs at a time; the Pi 3 has one USB key and 1 GB of memory.
 */
export class AlbumZipService {
  protected readonly env = $env(
    z.object({
      STORAGE_PATH: z.text().optional(),
      DATA_DIR: z.text().optional(),
    }),
  );
  protected readonly log = $logger();
  protected readonly album = $inject(AlbumService);
  protected readonly rolls = $inject(RollService);
  protected readonly photos = $repository(photoEntity);

  protected building?: { key: string; done: Promise<void> };

  /** Next to the photo storages, so the zip lives on the same USB key. */
  protected get dir(): string {
    const root =
      this.env.STORAGE_PATH ?? this.env.DATA_DIR ?? "node_modules/.alepha";
    return join(root, "album-zip");
  }

  protected path(key: string) {
    return join(this.dir, `flashbak-${key}.zip`);
  }

  /** Which photos, under which names: a change makes a new zip. */
  protected async key(): Promise<{ key: string; count: number }> {
    const list = await this.album.list();
    const hash = createHash("sha256");
    for (const p of list) hash.update(`${p.id}:${p.firstName ?? ""}\n`);
    return { key: hash.digest("hex").slice(0, 16), count: list.length };
  }

  /** Where the zip stands; starts a build when there is none for these photos. */
  async status(): Promise<ZipStatus & { key: string }> {
    const { key, count } = await this.key();
    const size = await this.sizeOf(key);
    if (size !== undefined) return { ready: true, size, photos: count, key };
    this.start(key);
    return { ready: false, photos: count, key };
  }

  /** Waits for the zip of the current photos, building it if needed. */
  async ready(): Promise<ZipStatus & { key: string }> {
    const status = await this.status();
    if (status.ready) return status;
    await this.building?.done;
    return await this.status();
  }

  /**
   * The zip's bytes from `start` to `end` (inclusive), streamed from disk:
   * a 300 MB zip never sits in memory.
   */
  file(key: string, start: number, end: number): FileLike {
    const path = this.path(key);
    const size = end - start + 1;
    const stream = () =>
      Readable.toWeb(
        createReadStream(path, { start, end }),
      ) as ReadableStream<Uint8Array>;
    return {
      name: "flashbak-album.zip",
      type: "application/zip",
      size,
      lastModified: 0,
      stream,
      arrayBuffer: async () => await new Response(stream()).arrayBuffer(),
      text: async () => await new Response(stream()).text(),
    };
  }

  /** Every zip goes: after the retention, or when the album starts over. */
  async clear(): Promise<void> {
    await this.building?.done.catch(() => undefined);
    await rm(this.dir, { recursive: true, force: true });
  }

  protected async sizeOf(key: string): Promise<number | undefined> {
    try {
      return (await stat(this.path(key))).size;
    } catch {
      return undefined;
    }
  }

  protected start(key: string) {
    if (this.building) return;
    const done = this.build(key)
      .catch((error: unknown) => {
        this.log.error("Album zip failed", { error });
      })
      .finally(() => {
        this.building = undefined;
      });
    this.building = { key, done };
  }

  protected async build(key: string): Promise<void> {
    await mkdir(this.dir, { recursive: true });
    const list = await this.album.list();
    const rows = new Map(
      (await this.photos.findMany({})).map((row) => [row.id, row]),
    );
    const temp = `${this.path(key)}.part`;
    const file = await open(temp, "w");
    try {
      const zip = new ZipWriter(file);
      let index = 0;
      for (const p of list) {
        const row = rows.get(p.id);
        if (!row) continue;
        index += 1;
        const name = this.entryName(index, p.firstName, p.shotNumber);
        const at = new Date(p.capturedAt);
        for (const [folder, size] of [
          ["photos", "full"],
          ["petites", "album"],
        ] as const) {
          const image = await this.rolls.image(row, size);
          await zip.add(
            `flashbak/${folder}/${name}`,
            new Uint8Array(await image.arrayBuffer()),
            at,
          );
        }
      }
      await zip.finish();
    } finally {
      await file.close();
    }
    await rename(temp, this.path(key));
    // Older zips (other photos) go once the new one is in place.
    for (const old of await readdir(this.dir)) {
      if (old !== `flashbak-${key}.zip`) {
        await rm(join(this.dir, old), { force: true });
      }
    }
    this.log.info("Album zip ready", { key, photos: list.length });
  }

  /** "007-Léa-3.jpg": in the order taken, then who, then which shot. */
  protected entryName(
    index: number,
    firstName: string | undefined,
    shot: number,
  ) {
    const who = (firstName ?? "photo").replace(/[^\p{L}\p{N}-]+/gu, "-");
    return `${String(index).padStart(3, "0")}-${who}-${shot}.jpg`;
  }
}
