import { mkdtemp, open, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32 } from "node:zlib";

import { Alepha } from "alepha";
import { ServerProvider } from "alepha/server";
import { describe, expect, it } from "vitest";

import { AdminController } from "../src/api/controllers/AdminController.ts";
import { AlbumController } from "../src/api/controllers/AlbumController.ts";
import { GuestController } from "../src/api/controllers/GuestController.ts";
import { AlbumZipService } from "../src/api/services/AlbumZipService.ts";
import { ZipWriter } from "../src/api/services/ZipWriter.ts";

const ADMIN_TOKEN = "admin-token-for-tests-0123456789";
const HOUR = 3_600_000;
const at = (offset: number) => new Date(Date.now() + offset).toISOString();
const token = { "x-admin-token": ADMIN_TOKEN };

/** What a zip reader sees: each entry's name and bytes, from the central directory. */
const readZip = (zip: Uint8Array) => {
  const buf = Buffer.from(zip);
  const end = buf.length - 22;
  expect(buf.readUInt32LE(end)).toBe(0x06054b50);
  const count = buf.readUInt16LE(end + 10);
  let at = buf.readUInt32LE(end + 16);
  const entries: { name: string; data: Buffer; crc: number }[] = [];
  for (let i = 0; i < count; i += 1) {
    expect(buf.readUInt32LE(at)).toBe(0x02014b50);
    const crc = buf.readUInt32LE(at + 16);
    const size = buf.readUInt32LE(at + 20);
    const nameLength = buf.readUInt16LE(at + 28);
    const offset = buf.readUInt32LE(at + 42);
    const name = buf.subarray(at + 46, at + 46 + nameLength).toString("utf8");
    const local = offset + 30 + buf.readUInt16LE(offset + 26);
    entries.push({ name, crc, data: buf.subarray(local, local + size) });
    at += 46 + nameLength;
  }
  return entries;
};

describe("zip writer (Q27)", () => {
  it("writes a zip any reader opens: names in UTF-8, bytes and checksums intact", async () => {
    const dir = await mkdtemp(join(tmpdir(), "flashbak-zip-"));
    const path = join(dir, "test.zip");
    const file = await open(path, "w");
    const zip = new ZipWriter(file);
    const a = new Uint8Array([1, 2, 3, 4]);
    const b = new TextEncoder().encode("Zoë et Léa");
    await zip.add("flashbak/photos/001-Léa-1.jpg", a, new Date());
    await zip.add("flashbak/petites/001-Léa-1.jpg", b, new Date());
    await zip.finish();
    await file.close();

    const entries = readZip(await readFile(path));
    expect(entries.map((e) => e.name)).toEqual([
      "flashbak/photos/001-Léa-1.jpg",
      "flashbak/petites/001-Léa-1.jpg",
    ]);
    expect([...entries[0].data]).toEqual([...a]);
    expect(entries[1].data.toString("utf8")).toBe("Zoë et Léa");
    for (const e of entries) expect(e.crc).toBe(crc32(e.data));
  });
});

class Phone {
  protected jar = new Map<string, string>();

  headers(): Record<string, string> {
    const cookie = [...this.jar].map(([k, v]) => `${k}=${v}`).join("; ");
    return cookie ? { cookie } : {};
  }

  keep(raw: Response | undefined) {
    for (const line of raw?.headers.getSetCookie() ?? []) {
      const [pair] = line.split(";");
      const index = pair.indexOf("=");
      this.jar.set(pair.slice(0, index).trim(), pair.slice(index + 1).trim());
    }
  }
}

const setup = async () => {
  const storage = await mkdtemp(join(tmpdir(), "flashbak-storage-"));
  const alepha = Alepha.create({
    env: { APP_SECRET: "s".repeat(40), ADMIN_TOKEN, STORAGE_PATH: storage },
  })
    .with(GuestController)
    .with(AdminController)
    .with(AlbumController);
  const guest = alepha.inject(GuestController);
  const admin = alepha.inject(AdminController);
  const album = alepha.inject(AlbumController);
  const zips = alepha.inject(AlbumZipService);
  await alepha.start();
  const base = alepha.inject(ServerProvider).hostname;

  await admin.updateEvent.fetch({
    headers: token,
    body: {
      password: "soiree-2027",
      sessionStartsAt: at(-48 * HOUR),
      revealAt: at(10 * HOUR),
    },
  });

  const join_ = async (firstName: string) => {
    const phone = new Phone();
    phone.keep(
      (await guest.unlock.fetch({ body: { password: "soiree-2027" } })).raw,
    );
    await guest.updateProfile.fetch({
      body: { firstName },
      headers: phone.headers(),
    });
    return phone;
  };

  let clock = 0;
  const shoot = (phone: Phone, bytes: number[]) =>
    guest.uploadShot.fetch({
      body: {
        clientId: crypto.randomUUID(),
        shotNumber: 1,
        capturedAt: at(-HOUR + (clock += 3_000)),
        full: new File([new Uint8Array([0xff, 0xd8, ...bytes, 1])], "f.jpg", {
          type: "image/jpeg",
        }),
        album: new File([new Uint8Array([0xff, 0xd8, ...bytes, 2])], "a.jpg", {
          type: "image/jpeg",
        }),
      },
      headers: phone.headers(),
    });

  const reveal = () =>
    admin.updateEvent.fetch({ headers: token, body: { revealAt: at(-1_000) } });

  const download = async (
    phone: Phone,
    headers: Record<string, string> = {},
  ) => {
    const res = await fetch(`${base}/api/album/zip`, {
      headers: { ...phone.headers(), ...headers },
    });
    return { res, bytes: new Uint8Array(await res.arrayBuffer()) };
  };

  return { admin, album, zips, join: join_, shoot, reveal, download };
};

describe("album zip (Q27)", () => {
  it("holds every visible photo in both sizes, hidden ones left out, and follows changes", async () => {
    const t = await setup();
    const lea = await t.join("Léa");
    const max = await t.join("Max");
    await t.shoot(lea, [10]);
    await t.shoot(max, [20]);
    await t.shoot(lea, [30]);
    const [newest] = (await t.admin.listPhotos.fetch({ headers: token })).data
      .photos;
    await t.admin.updatePhoto.fetch({
      headers: token,
      params: { id: newest.id },
      body: { hidden: true },
    });

    // Nothing before the reveal, not even the zip's state.
    await expect(
      t.album.zipStatus.fetch({ headers: lea.headers() }),
    ).rejects.toThrow(/revealed/i);

    await t.reveal();
    await t.zips.ready();
    const status = (await t.album.zipStatus.fetch({ headers: lea.headers() }))
      .data;
    expect(status).toMatchObject({ ready: true, photos: 2 });

    const { res, bytes } = await t.download(max);
    expect(res.status).toBe(200);
    expect(res.headers.get("accept-ranges")).toBe("bytes");
    expect(Number(res.headers.get("content-length"))).toBe(status.size);
    const entries = readZip(bytes);
    expect(entries.map((e) => e.name)).toEqual([
      "flashbak/photos/001-Léa-1.jpg",
      "flashbak/petites/001-Léa-1.jpg",
      "flashbak/photos/002-Max-1.jpg",
      "flashbak/petites/002-Max-1.jpg",
    ]);
    expect([...entries[0].data]).toEqual([0xff, 0xd8, 10, 1]);
    expect([...entries[3].data]).toEqual([0xff, 0xd8, 20, 2]);

    // Hiding one more makes a new zip on the next ask.
    const photos = (await t.admin.listPhotos.fetch({ headers: token })).data
      .photos;
    const max_ = photos.find((p) => p.firstName === "Max");
    await t.admin.updatePhoto.fetch({
      headers: token,
      params: { id: max_?.id ?? "" },
      body: { hidden: true },
    });
    expect(
      (await t.album.zipStatus.fetch({ headers: lea.headers() })).data.ready,
    ).toBe(false);
    await t.zips.ready();
    expect(readZip((await t.download(lea)).bytes)).toHaveLength(2);
  });

  it("resumes a cut download with Range, and starts over if the zip changed", async () => {
    const t = await setup();
    const lea = await t.join("Léa");
    await t.shoot(lea, [1, 2, 3, 4, 5, 6, 7, 8]);
    await t.reveal();
    await t.zips.ready();
    const whole = await t.download(lea);
    const etag = whole.res.headers.get("etag") ?? "";
    const size = whole.bytes.length;

    const part = await t.download(lea, {
      range: "bytes=10-29",
      "if-range": etag,
    });
    expect(part.res.status).toBe(206);
    expect(part.res.headers.get("content-range")).toBe(`bytes 10-29/${size}`);
    expect([...part.bytes]).toEqual([...whole.bytes.subarray(10, 30)]);

    const rest = await t.download(lea, { range: "bytes=30-" });
    expect(rest.res.status).toBe(206);
    expect([...rest.bytes]).toEqual([...whole.bytes.subarray(30)]);

    // An old zip's ETag: the whole new zip, not a piece of it.
    const stale = await t.download(lea, {
      range: "bytes=10-29",
      "if-range": '"zip-old"',
    });
    expect(stale.res.status).toBe(200);
    expect(stale.bytes.length).toBe(size);

    const beyond = await t.download(lea, { range: `bytes=${size + 5}-` });
    expect(beyond.res.status).toBe(416);
  });
});
