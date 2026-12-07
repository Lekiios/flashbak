import { describe, expect, it } from "vitest";

import { formatBits, qrMatrix, rsRemainder } from "../src/web/qr.ts";

describe("QR code encoder", () => {
  it("computes Reed-Solomon codewords like the reference example (HELLO WORLD, 1-Q)", () => {
    const data = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236];
    expect(rsRemainder(data, 13)).toEqual([
      168, 72, 22, 82, 217, 54, 156, 0, 46, 15, 180, 122, 16,
    ]);
  });

  it("writes the format bits of the standard's table", () => {
    expect(formatBits(1, 0).toString(2).padStart(15, "0")).toBe(
      "111011111000100",
    ); // L, mask 0
    expect(formatBits(1, 4).toString(2).padStart(15, "0")).toBe(
      "110011000101111",
    ); // L, mask 4
    expect(formatBits(0, 0).toString(2).padStart(15, "0")).toBe(
      "101010000010010",
    ); // M, mask 0
  });

  it("picks the smallest version that holds the text", () => {
    expect(qrMatrix("https://192.168.1.152:5443/")).toHaveLength(25); // version 2
    expect(qrMatrix("a".repeat(17))).toHaveLength(21); // version 1
    expect(qrMatrix("a".repeat(18))).toHaveLength(25);
    expect(qrMatrix("a".repeat(134))).toHaveLength(41); // version 6
    expect(() => qrMatrix("a".repeat(135))).toThrow(/Too long/);
  });

  it("draws the three finders, the timing lines and the dark module", () => {
    const m = qrMatrix("https://elsl-server.freeboxos.fr/#k=soiree-2027");
    const size = m.length;
    const finder = (x: number, y: number) =>
      [0, 1, 2, 3, 4, 5, 6].map((dy) =>
        [0, 1, 2, 3, 4, 5, 6].map((dx) => (m[y + dy][x + dx] ? 1 : 0)).join(""),
      );
    const expected = [
      "1111111",
      "1000001",
      "1011101",
      "1011101",
      "1011101",
      "1000001",
      "1111111",
    ];
    expect(finder(0, 0)).toEqual(expected);
    expect(finder(size - 7, 0)).toEqual(expected);
    expect(finder(0, size - 7)).toEqual(expected);
    for (let i = 8; i < size - 8; i += 1) {
      expect(m[6][i]).toBe(i % 2 === 0);
      expect(m[i][6]).toBe(i % 2 === 0);
    }
    expect(m[size - 8][8]).toBe(true);
  });
});
