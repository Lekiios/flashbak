#!/usr/bin/env node
// Development server reachable from a phone on the same Wi-Fi, over HTTPS
// (phones give the camera to HTTPS pages only).
//
//   yarn dev:phone            then open the printed https://<pc-ip>:5443/
//   yarn dev:phone --built    the same, in front of the built app
//
// It starts `alepha dev` (on localhost:5173, unless one already runs) and
// puts an HTTPS gateway in front of it on every LAN address. The
// certificate comes from a local "Flashbak dev" authority made once with
// openssl in .dev-cert/ (git-ignored). On the phone, tap through the
// browser's warning (the camera works, the service worker does not), or
// install that authority once (https://<pc-ip>:5443/__dev-ca.crt) and the
// warnings go. It prints a QR code for the guest page and one that opens the
// organizer console (with the local ADMIN_TOKEN from .env).
//
// --built runs `alepha build` and serves dist/ on localhost:5180 instead, as
// in production: the only way to try the service worker (offline reopen,
// Background Sync), which `alepha dev` never registers. It keeps its own
// database and files in .alepha/built/ (the dev database cannot run
// migrations), so the phone joins again there. The worker needs the
// authority installed: a tapped-through warning gets no service worker.

import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { createServer } from "node:https";
import { connect } from "node:net";
import { networkInterfaces } from "node:os";
import { join, resolve } from "node:path";

import { qrMatrix, qrTerminal } from "../src/web/qr.ts";

const BUILT = process.argv.includes("--built");
/** Where the gateway forwards: alepha dev, or the built app on its own port. */
const DEV_PORT = BUILT ? 5180 : 5173;
const PORT = Number(process.env.PHONE_PORT ?? 5443);
const DIR = ".dev-cert";
/** The built app's own database and files, apart from the dev ones. */
const BUILT_DATA = resolve(".alepha/built");

/** The PC's Wi-Fi / Ethernet addresses, not Docker's bridges. */
const lanAddresses = () =>
  Object.entries(networkInterfaces())
    .filter(([name]) => !/^(lo|docker|br-|veth|virbr)/.test(name))
    .flatMap(([, list]) => list ?? [])
    .filter((a) => a.family === "IPv4" && !a.internal)
    .map((a) => a.address);

const openssl = (...args) => {
  const run = spawnSync("openssl", args, {
    stdio: ["ignore", "ignore", "pipe"],
  });
  if (run.status !== 0) throw new Error(`openssl ${args[0]}: ${run.stderr}`);
};

/** The authority once; the server certificate again when the IP changes. */
const certificates = (ips) => {
  mkdirSync(DIR, { recursive: true });
  const ca = join(DIR, "flashbak-dev-ca.crt");
  const caKey = join(DIR, "flashbak-dev-ca.key");
  if (!existsSync(ca)) {
    openssl(
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-sha256",
      "-days",
      "825",
      "-subj",
      "/CN=Flashbak dev (local only)",
      "-addext",
      "basicConstraints=critical,CA:TRUE",
      "-addext",
      "keyUsage=critical,keyCertSign,cRLSign",
      "-keyout",
      caKey,
      "-out",
      ca,
    );
  }
  const crt = join(DIR, "server.crt");
  const key = join(DIR, "server.key");
  const names = [
    "DNS:localhost",
    "IP:127.0.0.1",
    ...ips.map((ip) => `IP:${ip}`),
  ];
  const stamp = join(DIR, "server.names");
  const current = existsSync(stamp) ? readFileSync(stamp, "utf8") : "";
  if (!existsSync(crt) || current !== names.join(",")) {
    const ext = join(DIR, "server.ext");
    writeFileSync(
      ext,
      [
        "basicConstraints=CA:FALSE",
        "keyUsage=critical,digitalSignature,keyEncipherment",
        "extendedKeyUsage=serverAuth",
        `subjectAltName=${names.join(",")}`,
      ].join("\n"),
    );
    const csr = join(DIR, "server.csr");
    openssl(
      "req",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-subj",
      "/CN=Flashbak dev",
      "-keyout",
      key,
      "-out",
      csr,
    );
    // 397 days at most: phones refuse longer server certificates.
    openssl(
      "x509",
      "-req",
      "-in",
      csr,
      "-CA",
      ca,
      "-CAkey",
      caKey,
      "-CAcreateserial",
      "-days",
      "397",
      "-sha256",
      "-extfile",
      ext,
      "-out",
      crt,
    );
    writeFileSync(stamp, names.join(","));
  }
  return {
    ca: readFileSync(ca),
    cert: readFileSync(crt),
    key: readFileSync(key),
  };
};

const devRunning = () =>
  new Promise((resolve) => {
    const socket = connect(DEV_PORT, "127.0.0.1");
    socket.once("connect", () => (socket.end(), resolve(true)));
    socket.once("error", () => resolve(false));
  });

const ips = lanAddresses();
if (ips.length === 0)
  throw new Error("No Wi-Fi or Ethernet address: is the PC on the network?");
const tls = certificates(ips);

/** `alepha build`, then dist/ served as in production, on the dev port. */
const startBuilt = () => {
  const build = spawnSync("yarn", ["build"], { stdio: "inherit" });
  if (build.status !== 0) process.exit(build.status ?? 1);
  mkdirSync(BUILT_DATA, { recursive: true });
  return spawn(
    "node",
    [...(existsSync(".env") ? ["--env-file=.env"] : []), "dist/index.node.js"],
    {
      stdio: "inherit",
      env: {
        ...process.env,
        SERVER_PORT: String(DEV_PORT),
        DATABASE_URL: `sqlite://${join(BUILT_DATA, "flashbak.sqlite")}`,
        DATA_DIR: BUILT_DATA,
        STORAGE_PATH: BUILT_DATA,
      },
    },
  );
};

let dev;
if (await devRunning()) {
  if (BUILT) {
    console.error(
      `Something already runs on localhost:${DEV_PORT}: another --built? Stop it first.`,
    );
    process.exit(1);
  }
  console.log(`Using the dev server already on localhost:${DEV_PORT}.`);
} else {
  dev = BUILT ? startBuilt() : spawn("yarn", ["dev"], { stdio: "inherit" });
  dev.on("exit", (code) => process.exit(code ?? 0));
}

const gateway = createServer({ cert: tls.cert, key: tls.key }, (req, res) => {
  if (req.url === "/__dev-ca.crt") {
    res.writeHead(200, {
      "content-type": "application/x-x509-ca-cert",
      "content-disposition": 'attachment; filename="flashbak-dev-ca.crt"',
    });
    res.end(tls.ca);
    return;
  }
  const upstream = request(
    {
      host: "127.0.0.1",
      port: DEV_PORT,
      method: req.method,
      path: req.url,
      headers: {
        ...req.headers,
        "x-forwarded-proto": "https",
        "x-forwarded-for": req.socket.remoteAddress ?? "",
      },
    },
    (answer) => {
      res.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(res);
    },
  );
  upstream.on("error", () => {
    if (!res.headersSent) res.writeHead(502, { "content-type": "text/plain" });
    res.end("The server is not answering yet: wait a second and reload.");
  });
  req.pipe(upstream);
});

// Live reload (Vite's websocket) goes through as raw bytes.
gateway.on("upgrade", (req, socket, head) => {
  const upstream = connect(DEV_PORT, "127.0.0.1", () => {
    const lines = [`${req.method} ${req.url} HTTP/1.1`];
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      lines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
    }
    upstream.write(`${lines.join("\r\n")}\r\n\r\n`);
    if (head.length) upstream.write(head);
    upstream.pipe(socket).pipe(upstream);
  });
  upstream.on("error", () => socket.destroy());
  socket.on("error", () => upstream.destroy());
});

/** The local ADMIN_TOKEN from .env, for the organizer's code; never sent anywhere. */
const adminToken = () => {
  try {
    return readFileSync(".env", "utf8")
      .split("\n")
      .find((line) => line.startsWith("ADMIN_TOKEN="))
      ?.slice("ADMIN_TOKEN=".length)
      .replace(/^["']|["']$/g, "")
      .trim();
  } catch {
    return undefined;
  }
};

/** Codes next to each other, each with its caption above. */
const sideBySide = (blocks) => {
  const drawn = blocks.map(({ caption, url }) => {
    const lines = qrTerminal(url).split("\n");
    // One character per module, with the 2-module quiet zone on each side.
    const width = qrMatrix(url).length + 4;
    return { width, lines: [caption.padEnd(width), ...lines] };
  });
  const height = Math.max(...drawn.map((d) => d.lines.length));
  const rows = [];
  for (let i = 0; i < height; i += 1) {
    rows.push(drawn.map((d) => d.lines[i] ?? " ".repeat(d.width)).join("    "));
  }
  return rows.join("\n");
};

gateway.on("error", (error) => {
  console.error(
    error.code === "EADDRINUSE"
      ? `Port ${PORT} is taken: another yarn dev:phone is running? Stop it, or set PHONE_PORT.`
      : error,
  );
  dev?.kill();
  process.exit(1);
});

gateway.listen(PORT, "0.0.0.0", async () => {
  const base = `https://${ips[0]}:${PORT}/`;
  // After the dev server's own start-up lines, so the codes stay in view.
  for (let tries = 0; tries < 120 && !(await devRunning()); tries += 1) {
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  const token = adminToken();
  const blocks = [{ caption: "📱 Invité", url: base }];
  if (token) {
    blocks.push({ caption: "🔑 Organisateur", url: `${base}orga#t=${token}` });
  }
  console.log(`\n${sideBySide(blocks)}\n`);
  console.log(`Scan with the phone (same Wi-Fi): ${base}`);
  if (!token) console.log("No ADMIN_TOKEN in .env: no organizer code.");
  console.log(
    "First visit: the phone warns about the certificate, tap Advanced → Proceed.",
  );
  console.log(
    BUILT
      ? `Built app: the service worker needs ${base}__dev-ca.crt installed once (no warning tapped through).\n`
      : `Optional, no more warnings and background upload: install ${base}__dev-ca.crt once.\n`,
  );
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    dev?.kill(signal);
    gateway.close();
    process.exit(0);
  });
}
