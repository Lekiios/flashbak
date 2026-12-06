#!/usr/bin/env node
// Load test (Q31): N guests shoot their whole roll at once, then the morning:
// everyone opens the album, and a few download the zip together.
//
//   node scripts/load-test.mjs [--url https://elsl-server.freeboxos.fr]
//     [--env .env.production] [--guests 20] [--shots 15] [--zips 4]
//     [--full-kb 1000] [--album-kb 200] [--keep]
//
// It changes the event while it runs (open session, larger cap, then a
// reveal), and at the end it runs "Tout effacer" and puts the settings back
// as they were. --keep skips that cleanup. The settings are also saved to
// node_modules/.alepha/load-test-snapshot.json in case the run dies midway:
// `--restore` puts them back from that file. Tout effacer deletes EVERY
// photo and guest, not only the test ones.
//
// The admin token is read from the env file and never printed.

import { randomBytes, randomUUID } from "node:crypto";
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";

const { values: opts } = parseArgs({
  options: {
    url: { type: "string", default: "http://localhost:5173" },
    env: { type: "string" },
    guests: { type: "string", default: "20" },
    shots: { type: "string", default: "15" },
    zips: { type: "string", default: "4" },
    "full-kb": { type: "string", default: "1000" },
    "album-kb": { type: "string", default: "200" },
    keep: { type: "boolean", default: false },
    restore: { type: "boolean", default: false },
  },
});

const BASE = opts.url.replace(/\/$/, "");
const GUESTS = Number(opts.guests);
const SHOTS = Number(opts.shots);
const ZIPS = Number(opts.zips);
const SNAPSHOT = "node_modules/.alepha/load-test-snapshot.json";
const envFile =
  opts.env ?? (BASE.includes("localhost") ? ".env" : ".env.production");

const token = (await readFile(envFile, "utf8"))
  .split("\n")
  .find((l) => l.startsWith("ADMIN_TOKEN="))
  ?.slice("ADMIN_TOKEN=".length)
  .replace(/^["']|["']$/g, "")
  .trim();
if (!token) throw new Error(`No ADMIN_TOKEN in ${envFile}`);

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sec = (ms) => `${(ms / 1000).toFixed(1)} s`;
const mb = (b) => `${(b / 1e6).toFixed(1)} MB`;

// --- HTTP ---------------------------------------------------------------

const admin = async (method, path, body) => {
  const res = await fetch(`${BASE}/api${path}`, {
    method,
    headers: {
      "x-admin-token": token,
      ...(body ? { "content-type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok)
    throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  return await res.json();
};

class Phone {
  jar = new Map();
  constructor(name) {
    this.name = name;
  }
  async call(method, path, init = {}) {
    const cookie = [...this.jar].map(([k, v]) => `${k}=${v}`).join("; ");
    const res = await fetch(`${BASE}/api${path}`, {
      method,
      ...init,
      headers: { ...init.headers, ...(cookie ? { cookie } : {}) },
    });
    for (const line of res.headers.getSetCookie()) {
      const [pair] = line.split(";");
      const i = pair.indexOf("=");
      this.jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
    }
    return res;
  }
  json(method, path, body) {
    return this.call(method, path, {
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  }
}

// --- Stats --------------------------------------------------------------

const timings = new Map();
const statuses = new Map();
const time = async (kind, fn) => {
  const t = performance.now();
  try {
    const res = await fn();
    const key = `${kind} ${res.status}`;
    statuses.set(key, (statuses.get(key) ?? 0) + 1);
    return res;
  } catch (error) {
    const key = `${kind} ${error.cause?.code ?? error.name}`;
    statuses.set(key, (statuses.get(key) ?? 0) + 1);
    throw error;
  } finally {
    const list = timings.get(kind) ?? [];
    list.push(performance.now() - t);
    timings.set(kind, list);
  }
};
const report = () => {
  for (const [kind, list] of timings) {
    const s = [...list].sort((a, b) => a - b);
    const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
    log(
      `  ${kind.padEnd(14)} n=${String(s.length).padStart(4)}  p50 ${sec(q(0.5))}  p95 ${sec(q(0.95))}  max ${sec(s.at(-1))}`,
    );
  }
  log("  statuses:", Object.fromEntries(statuses));
  timings.clear();
  statuses.clear();
};

/** Runs tasks with at most `n` at once, like a browser's per-host limit. */
const pool = async (n, items, fn) => {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) await fn(items[next++]);
    }),
  );
};

// --- Settings snapshot --------------------------------------------------

const SETTINGS = [
  "name",
  "password",
  "defaultRollSize",
  "birthdayRollSize",
  "expectedGuests",
  "retentionDays",
  "sessionStartsAt",
  "sessionEndsAt",
  "revealAt",
];
const restore = async () => {
  const saved = JSON.parse(await readFile(SNAPSHOT, "utf8"));
  const body = {};
  for (const k of SETTINGS) {
    if (k === "password") {
      if (saved.password) body.password = saved.password;
    } else if (k.endsWith("At")) body[k] = saved[k] ?? null;
    else body[k] = saved[k];
  }
  await admin("PATCH", "/admin/event", body);
  log("Settings put back from", SNAPSHOT);
};

if (opts.restore) {
  await restore();
  process.exit(0);
}

// --- Run ----------------------------------------------------------------

const before = await admin("GET", "/admin/event");
await mkdir("node_modules/.alepha", { recursive: true });
await writeFile(SNAPSHOT, JSON.stringify(before, null, 2));
await chmod(SNAPSHOT, 0o600);
const startPhotos = (await admin("GET", "/admin/photos")).photos.length;
log(
  `${BASE}: ${GUESTS} guests × ${SHOTS} shots (${opts["full-kb"]} + ${opts["album-kb"]} KB each), ${ZIPS} zips. Already ${startPhotos} photo(s).`,
);

const password = before.password || `load-test-${randomUUID().slice(0, 8)}`;
await admin("PATCH", "/admin/event", {
  ...(before.password ? {} : { password }),
  sessionStartsAt: new Date(Date.now() - 1_000).toISOString(),
  sessionEndsAt: null,
  revealAt: null,
  defaultRollSize: Math.max(before.defaultRollSize, SHOTS),
  birthdayRollSize: Math.max(before.birthdayRollSize, SHOTS),
  expectedGuests: Math.max(
    before.expectedGuests,
    GUESTS + 1 + Math.ceil(startPhotos / SHOTS),
  ),
});

let failed = false;
try {
  // Arrival: everyone opens the invitation link and types a first name.
  const phones = Array.from(
    { length: GUESTS },
    (_, i) => new Phone(`Charge${i + 1}`),
  );
  await Promise.all(
    phones.map(async (p) => {
      const u = await time("unlock", () =>
        p.json("POST", "/guest/unlock", { password }),
      );
      if (!u.ok) throw new Error(`unlock ${u.status}`);
      const r = await time("profile", () =>
        p.json("POST", "/guest/profile", { firstName: p.name }),
      );
      if (!r.ok) throw new Error(`profile ${r.status}`);
    }),
  );
  log("Arrival:");
  report();

  // The party: every phone sends its roll, one shot after the other, all
  // phones at the same time. Shot 3 is sent twice, as after a lost answer.
  const full = randomBytes(Number(opts["full-kb"]) * 1000);
  const small = randomBytes(Number(opts["album-kb"]) * 1000);
  const jpeg = (bytes) => {
    const b = Buffer.from(bytes);
    b[0] = 0xff;
    b[1] = 0xd8;
    return new Blob([b], { type: "image/jpeg" });
  };
  const sent = new Map();
  const t0 = performance.now();
  await Promise.all(
    phones.map(async (p) => {
      // Taken from now on: a shot dated before the last reset is refused (410).
      const start = Date.now() + 1_000;
      const ids = [];
      for (let n = 1; n <= SHOTS; n += 1) {
        const clientId = randomUUID();
        const upload = (kind = "upload") => {
          const form = new FormData();
          form.set("clientId", clientId);
          form.set("shotNumber", String(n));
          form.set("capturedAt", new Date(start + n * 2_000).toISOString());
          form.set("full", jpeg(full), "full.jpg");
          form.set("album", jpeg(small), "album.jpg");
          return time(kind, () =>
            p.call("POST", "/guest/photos", { body: form }),
          );
        };
        let res;
        for (let attempt = 0; attempt < 3; attempt += 1) {
          res = await upload().catch(() => undefined);
          if (res?.ok) break;
        }
        if (!res?.ok)
          throw new Error(`${p.name} shot ${n}: ${res?.status ?? "network"}`);
        if (n === 3) {
          const again = await upload("retry");
          if (!again.ok) throw new Error(`${p.name} retry: ${again.status}`);
        }
        ids.push(clientId);
      }
      sent.set(p.name, ids);
    }),
  );
  const partyMs = performance.now() - t0;
  const bytes = GUESTS * SHOTS * (full.length + small.length);
  log(
    `Party: ${GUESTS * SHOTS} shots, ${mb(bytes)} in ${sec(partyMs)} (${mb((bytes / partyMs) * 1000)}/s)`,
  );
  report();

  // Nothing lost, nothing twice.
  const photos = (await admin("GET", "/admin/photos")).photos;
  const mine = photos.filter((p) => p.firstName?.startsWith("Charge"));
  const expected = [...sent.values()].flat();
  const ids = new Set(mine.map((p) => p.id));
  const perGuest = Object.fromEntries(
    phones.map((p) => [
      p.name,
      mine.filter((x) => x.firstName === p.name).length,
    ]),
  );
  const ok =
    mine.length === expected.length &&
    ids.size === mine.length &&
    Object.values(perGuest).every((n) => n === SHOTS);
  log(
    `Check: ${mine.length}/${expected.length} test photos stored, ${ids.size} distinct, ${photos.length} in all → ${ok ? "OK" : "MISMATCH"}`,
  );
  if (!ok) {
    failed = true;
    log("  per guest:", perGuest);
  }

  // The morning: the reveal, everyone opens the album and scrolls through
  // the small photos, six requests at a time like a browser.
  const now = new Date().toISOString();
  await admin("PATCH", "/admin/event", { sessionEndsAt: now, revealAt: now });
  const t1 = performance.now();
  let albumBytes = 0;
  await Promise.all(
    phones.map(async (p) => {
      const res = await time("album", () => p.call("GET", "/album"));
      const { photos: list } = await res.json();
      await pool(6, list, async (photo) => {
        const img = await time("thumbnail", () =>
          p.call("GET", `/album/photos/${photo.id}/album`),
        );
        const size = (await img.arrayBuffer()).byteLength;
        albumBytes += size;
      });
    }),
  );
  const morningMs = performance.now() - t1;
  log(
    `Morning: ${GUESTS} albums, ${mb(albumBytes)} of small photos in ${sec(morningMs)} (${mb((albumBytes / morningMs) * 1000)}/s)`,
  );
  report();

  // The zip: built on the first ask, then several download it at once.
  const t2 = performance.now();
  let status;
  do {
    status = await (await phones[0].call("GET", "/album/zip/status")).json();
    if (!status.ready) await new Promise((r) => setTimeout(r, 2_000));
  } while (!status.ready);
  log(
    `Zip built: ${status.photos} photos, ${mb(status.size)} in ${sec(performance.now() - t2)}`,
  );
  const t3 = performance.now();
  await Promise.all(
    phones.slice(0, ZIPS).map(async (p) => {
      const res = await time("zip", () => p.call("GET", "/album/zip"));
      let got = 0;
      for await (const chunk of res.body) got += chunk.byteLength;
      if (got !== status.size) {
        failed = true;
        log(`  ${p.name}: zip ${got} bytes, expected ${status.size}`);
      }
    }),
  );
  const zipMs = performance.now() - t3;
  log(
    `Zip: ${ZIPS} × ${mb(status.size)} in ${sec(zipMs)} (${mb(((ZIPS * status.size) / zipMs) * 1000)}/s together)`,
  );
  report();
} catch (error) {
  failed = true;
  log("Run failed:", error.message);
} finally {
  if (opts.keep) {
    log(
      `--keep: test data left in place. Settings saved in ${SNAPSHOT}; --restore puts them back.`,
    );
  } else {
    const done = await admin("POST", "/admin/reset", { confirm: "RESET" });
    log(
      `Tout effacer: ${done.photos} photo(s), ${done.guests} guest(s) deleted.`,
    );
    await restore();
  }
}
process.exit(failed ? 1 : 0);
