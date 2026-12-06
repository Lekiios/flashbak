import type { FileHandle } from "node:fs/promises";
import { crc32 } from "node:zlib";

interface Entry {
  name: Buffer;
  crc: number;
  size: number;
  offset: number;
  time: number;
  date: number;
}

/**
 * A plain zip, written entry by entry to an open file (Q27). Entries are
 * stored, not deflated: JPEGs do not shrink, and the Pi saves its CPU. No
 * zip64, so under 4 GB and 65 535 entries: the party is ~300 MB, ~700 files.
 * Names are UTF-8 (Léa, Zoë).
 */
export class ZipWriter {
  protected readonly entries: Entry[] = [];
  protected offset = 0;

  constructor(protected readonly file: FileHandle) {}

  async add(name: string, data: Uint8Array, at: Date): Promise<void> {
    const entry: Entry = {
      name: Buffer.from(name, "utf8"),
      crc: crc32(data),
      size: data.byteLength,
      offset: this.offset,
      ...this.dosTime(at),
    };
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4); // version needed: 2.0
    header.writeUInt16LE(0x0800, 6); // UTF-8 names
    header.writeUInt16LE(0, 8); // stored
    header.writeUInt16LE(entry.time, 10);
    header.writeUInt16LE(entry.date, 12);
    header.writeUInt32LE(entry.crc, 14);
    header.writeUInt32LE(entry.size, 18);
    header.writeUInt32LE(entry.size, 22);
    header.writeUInt16LE(entry.name.length, 26);
    header.writeUInt16LE(0, 28);
    await this.write(header);
    await this.write(entry.name);
    await this.write(data);
    this.entries.push(entry);
  }

  /** Writes the central directory; the zip is complete after this. */
  async finish(): Promise<number> {
    const start = this.offset;
    for (const e of this.entries) {
      const header = Buffer.alloc(46);
      header.writeUInt32LE(0x02014b50, 0);
      header.writeUInt16LE(20, 4); // made by
      header.writeUInt16LE(20, 6); // needed
      header.writeUInt16LE(0x0800, 8);
      header.writeUInt16LE(0, 10);
      header.writeUInt16LE(e.time, 12);
      header.writeUInt16LE(e.date, 14);
      header.writeUInt32LE(e.crc, 16);
      header.writeUInt32LE(e.size, 20);
      header.writeUInt32LE(e.size, 24);
      header.writeUInt16LE(e.name.length, 28);
      // extra, comment, disk, internal and external attributes: all 0
      header.writeUInt32LE(e.offset, 42);
      await this.write(header);
      await this.write(e.name);
    }
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(this.entries.length, 8);
    end.writeUInt16LE(this.entries.length, 10);
    end.writeUInt32LE(this.offset - start, 12);
    end.writeUInt32LE(start, 16);
    await this.write(end);
    return this.offset;
  }

  protected async write(bytes: Uint8Array) {
    await this.file.write(bytes);
    this.offset += bytes.byteLength;
  }

  /** MS-DOS date and time, as zip keeps them (2-second steps, no zone). */
  protected dosTime(at: Date) {
    return {
      time:
        (at.getHours() << 11) | (at.getMinutes() << 5) | (at.getSeconds() >> 1),
      date:
        ((at.getFullYear() - 1980) << 9) |
        ((at.getMonth() + 1) << 5) |
        at.getDate(),
    };
  }
}
