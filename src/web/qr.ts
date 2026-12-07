import { AlephaError } from "alepha";

/**
 * A small QR code encoder: byte mode, error correction level L, versions 1
 * to 6 (up to 134 bytes, plenty for a link). No dependency, so the same code
 * draws the dev server's link in the terminal and, later, the party's cards
 * (Q35). Follows ISO/IEC 18004; the layout code is after Nayuki's reference.
 */

/** Per version (index 1–6): total codewords, error codewords per block, blocks. */
const VERSIONS: readonly (readonly [number, number, number])[] = [
  [0, 0, 0],
  [26, 7, 1],
  [44, 10, 1],
  [70, 15, 1],
  [100, 20, 1],
  [134, 26, 1],
  [172, 18, 2],
];
/** Where the alignment patterns' centres go, per version. */
const ALIGN: readonly (readonly number[])[] = [
  [],
  [],
  [6, 18],
  [6, 22],
  [6, 26],
  [6, 30],
  [6, 34],
];
/** Format bits for level L (M is 0, Q 3, H 2). */
const LEVEL_L = 1;

// --- Reed-Solomon over GF(256), polynomial 0x11D -------------------------

const gfMul = (x: number, y: number): number => {
  let z = 0;
  for (let i = 7; i >= 0; i -= 1) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z & 0xff;
};

const rsDivisor = (degree: number): number[] => {
  const result = Array.from<number>({ length: degree }).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i += 1) {
    for (let j = 0; j < result.length; j += 1) {
      result[j] = gfMul(result[j], root);
      if (j + 1 < result.length) result[j] ^= result[j + 1];
    }
    root = gfMul(root, 0x02);
  }
  return result;
};

/** The error correction codewords of one block. */
export const rsRemainder = (
  data: readonly number[],
  degree: number,
): number[] => {
  const divisor = rsDivisor(degree);
  const result = Array.from<number>({ length: degree }).fill(0);
  for (const b of data) {
    const factor = b ^ (result.shift() ?? 0);
    result.push(0);
    for (let i = 0; i < result.length; i += 1) {
      result[i] ^= gfMul(divisor[i], factor);
    }
  }
  return result;
};

/** The 15 format bits: level, mask, BCH check, then the fixed XOR. */
export const formatBits = (level: number, mask: number): number => {
  const data = (level << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i += 1) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
};

// --- Encoding -------------------------------------------------------------

/** Data plus error correction codewords, interleaved block by block. */
const codewords = (bytes: Uint8Array, version: number): number[] => {
  const [total, ecPerBlock, blocks] = VERSIONS[version];
  const dataCount = total - ecPerBlock * blocks;
  // Mode 0100 (bytes), 8-bit length, the bytes, terminator, padding.
  const bits: number[] = [];
  const put = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i -= 1) bits.push((value >>> i) & 1);
  };
  put(0b0100, 4);
  put(bytes.length, 8);
  for (const b of bytes) put(b, 8);
  put(0, Math.min(4, dataCount * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    data.push(bits.slice(i, i + 8).reduce((acc, bit) => (acc << 1) | bit, 0));
  }
  for (let pad = 0xec; data.length < dataCount; pad ^= 0xec ^ 0x11) {
    data.push(pad);
  }
  // Blocks of equal size for every version here.
  const size = dataCount / blocks;
  const dataBlocks = Array.from({ length: blocks }, (_, i) =>
    data.slice(i * size, (i + 1) * size),
  );
  const ecBlocks = dataBlocks.map((block) => rsRemainder(block, ecPerBlock));
  const out: number[] = [];
  for (let i = 0; i < size; i += 1) for (const b of dataBlocks) out.push(b[i]);
  for (let i = 0; i < ecPerBlock; i += 1)
    for (const b of ecBlocks) out.push(b[i]);
  return out;
};

type Grid = boolean[][];

const MASKS: readonly ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

const build = (data: number[], version: number, mask: number): Grid => {
  const size = version * 4 + 17;
  const modules: Grid = Array.from({ length: size }, () =>
    Array.from<boolean>({ length: size }).fill(false),
  );
  const fixed: Grid = Array.from({ length: size }, () =>
    Array.from<boolean>({ length: size }).fill(false),
  );
  const set = (x: number, y: number, dark: boolean) => {
    modules[y][x] = dark;
    fixed[y][x] = true;
  };

  // Timing lines.
  for (let i = 0; i < size; i += 1) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  // Finders with their light separators.
  for (const [cx, cy] of [
    [3, 3],
    [size - 4, 3],
    [3, size - 4],
  ]) {
    for (let dy = -4; dy <= 4; dy += 1) {
      for (let dx = -4; dx <= 4; dx += 1) {
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        set(x, y, d !== 2 && d !== 4);
      }
    }
  }
  // Alignment patterns, except where a finder sits.
  const align = ALIGN[version];
  for (const cy of align) {
    for (const cx of align) {
      if (
        (cx === 6 && cy === 6) ||
        (cx === 6 && cy === align.at(-1)) ||
        (cx === align.at(-1) && cy === 6)
      ) {
        continue;
      }
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }
  }
  // Format information (both copies) and the dark module.
  const format = formatBits(LEVEL_L, mask);
  const bit = (i: number) => ((format >>> i) & 1) === 1;
  for (let i = 0; i <= 5; i += 1) set(8, i, bit(i));
  set(8, 7, bit(6));
  set(8, 8, bit(7));
  set(7, 8, bit(8));
  for (let i = 9; i < 15; i += 1) set(14 - i, 8, bit(i));
  for (let i = 0; i < 8; i += 1) set(size - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i += 1) set(8, size - 15 + i, bit(i));
  set(8, size - 8, true);

  // Data, in two-column zigzags from the bottom right, masked.
  let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert += 1) {
      for (let j = 0; j < 2; j += 1) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (fixed[y][x]) continue;
        let dark = false;
        if (i < data.length * 8) {
          dark = ((data[i >>> 3] >>> (7 - (i & 7))) & 1) === 1;
          i += 1;
        }
        modules[y][x] = dark !== MASKS[mask](x, y);
      }
    }
  }
  return modules;
};

/** How hard a symbol is to read (lower is better), rules 1 to 4 of the standard. */
const penalty = (m: Grid): number => {
  const size = m.length;
  let score = 0;
  const lines: boolean[][] = [];
  for (let y = 0; y < size; y += 1) lines.push(m[y]);
  for (let x = 0; x < size; x += 1) lines.push(m.map((row) => row[x]));
  for (const line of lines) {
    // Rule 1: runs of five or more of one colour.
    let run = 1;
    for (let k = 1; k <= line.length; k += 1) {
      if (k < line.length && line[k] === line[k - 1]) run += 1;
      else {
        if (run >= 5) score += run - 2;
        run = 1;
      }
    }
    // Rule 3: something that looks like a finder.
    const text = line.map((d) => (d ? "1" : "0")).join("");
    for (const pattern of ["10111010000", "00001011101"]) {
      for (
        let at = text.indexOf(pattern);
        at !== -1;
        at = text.indexOf(pattern, at + 1)
      ) {
        score += 40;
      }
    }
  }
  // Rule 2: 2×2 blocks of one colour.
  for (let y = 0; y + 1 < size; y += 1) {
    for (let x = 0; x + 1 < size; x += 1) {
      const c = m[y][x];
      if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1])
        score += 3;
    }
  }
  // Rule 4: far from half dark.
  const dark = m.flat().filter(Boolean).length;
  score += Math.floor(Math.abs((dark * 100) / (size * size) - 50) / 5) * 10;
  return score;
};

/** The QR code of `text` as rows of modules, true for dark. */
export const qrMatrix = (text: string): Grid => {
  const bytes = new TextEncoder().encode(text);
  let version = 1;
  while (
    version < VERSIONS.length &&
    VERSIONS[version][0] - VERSIONS[version][1] * VERSIONS[version][2] - 2 <
      bytes.length
  ) {
    version += 1;
  }
  if (version >= VERSIONS.length) {
    throw new AlephaError(
      `Too long for a QR code here: ${bytes.length} bytes, 134 at most`,
    );
  }
  const data = codewords(bytes, version);
  let best: Grid | undefined;
  let bestScore = Number.POSITIVE_INFINITY;
  for (let mask = 0; mask < 8; mask += 1) {
    const grid = build(data, version, mask);
    const score = penalty(grid);
    if (score < bestScore) {
      best = grid;
      bestScore = score;
    }
  }
  return best as Grid;
};

/**
 * The QR code for a terminal: two module rows per line with half blocks,
 * black on white whatever the terminal's theme, and a quiet zone around.
 */
export const qrTerminal = (text: string, quiet = 2): string => {
  const m = qrMatrix(text);
  const size = m.length + quiet * 2;
  const dark = (x: number, y: number) => m[y - quiet]?.[x - quiet] === true;
  const lines: string[] = [];
  for (let y = 0; y < size; y += 2) {
    let line = "";
    for (let x = 0; x < size; x += 1) {
      const top = dark(x, y) ? 30 : 97;
      const bottom = y + 1 < size && dark(x, y + 1) ? 40 : 107;
      line += `\x1b[${top};${bottom}m▀`;
    }
    lines.push(`${line}\x1b[0m`);
  }
  return lines.join("\n");
};
