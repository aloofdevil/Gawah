// Serves the built app to a phone on the same Wi-Fi, over HTTPS.
//
//   npm run build && npm run phone
//
// Why HTTPS: a microphone needs a secure context, and `http://192.168.x.x` is
// not one. So this makes a self-signed certificate for this machine's LAN
// address and serves over TLS. The phone will warn about the certificate once —
// accept it and carry on.
//
// Honest limit: a self-signed certificate is enough for a secure context, but
// some browsers restrict microphone access on a page whose certificate they do
// not trust. Everything that does not need the mic — layout at real phone size,
// touch targets, typing a whole deal, scanning the QR with a second phone —
// works regardless. If the mic is refused, that is the certificate, and the
// answer is a trusted one: P3's deployment, or a tunnel.
//
// Against the real backend, build without mocks and point /api at it:
//
//   VITE_USE_MOCK=false npm run build
//   GAWAH_API_BASE=http://127.0.0.1:8000/api npm run phone
//
// The proxy keeps the browser talking only to this HTTPS origin, so there is no
// mixed-content block.

import { spawn } from "node:child_process";
import { createReadStream, existsSync, readFileSync } from "node:fs";
import { mkdir, stat } from "node:fs/promises";
import { createServer } from "node:https";
import { createServer as createHttpServer, request as httpRequest } from "node:http";
import { networkInterfaces } from "node:os";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const dist = join(root, "dist");
const certDir = join(root, ".cert");
const PORT = Number(process.env.GAWAH_PHONE_PORT ?? 5174);
const API = process.env.GAWAH_API_BASE?.replace(/\/$/, "") ?? null;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".png": "image/png",
};

function lanAddress() {
  for (const entries of Object.values(networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family === "IPv4" && !entry.internal) return entry.address;
    }
  }
  return null;
}

/** openssl ships with Git for Windows, macOS and every Linux worth the name. */
async function ensureCert(address) {
  const key = join(certDir, "key.pem");
  const cert = join(certDir, "cert.pem");
  if (existsSync(key) && existsSync(cert)) {
    const made = (await stat(cert)).mtime;
    // A certificate made for a different address would not match; cheap to redo.
    const subject = readFileSync(cert, "utf8");
    if (subject.length > 0 && Date.now() - made.getTime() < 1000 * 60 * 60 * 24 * 300) {
      return { key, cert };
    }
  }
  await mkdir(certDir, { recursive: true });
  const names = ["localhost", "127.0.0.1", address].filter(Boolean);
  const san = names
    .map((name) => (/^\d+\.\d+\.\d+\.\d+$/.test(name) ? `IP:${name}` : `DNS:${name}`))
    .join(",");

  const done = await new Promise((resolve_) => {
    const child = spawn(
      "openssl",
      [
        "req", "-x509", "-newkey", "rsa:2048", "-nodes",
        "-keyout", key, "-out", cert, "-days", "365",
        "-subj", "/CN=gawah-local",
        "-addext", `subjectAltName=${san}`,
      ],
      { stdio: "ignore" },
    );
    child.on("exit", (code) => resolve_(code === 0));
    child.on("error", () => resolve_(false));
  });
  if (!done) {
    console.error(
      "Could not run openssl to make a certificate.\n" +
        "On Windows it comes with Git; make sure its bin directory is on PATH.",
    );
    process.exit(1);
  }
  return { key, cert };
}

function proxyApi(request, response) {
  const target = new URL(API);
  const upstream = httpRequest(
    {
      hostname: target.hostname,
      port: target.port || 80,
      path: target.pathname.replace(/\/$/, "") + request.url.replace(/^\/api/, ""),
      method: request.method,
      headers: { ...request.headers, host: target.host },
    },
    (upstreamResponse) => {
      response.writeHead(upstreamResponse.statusCode ?? 502, upstreamResponse.headers);
      upstreamResponse.pipe(response);
    },
  );
  upstream.on("error", () => {
    response.writeHead(502, { "content-type": "application/json" });
    response.end(JSON.stringify({ detail: `cannot reach the backend at ${API}` }));
  });
  request.pipe(upstream);
}

if (!existsSync(join(dist, "index.html"))) {
  console.error("No dist/ to serve. Run `npm run build` first.");
  process.exit(1);
}

const address = lanAddress();
if (!address) {
  console.error("No non-internal IPv4 address found — is this machine on a network?");
  process.exit(1);
}

const { key, cert } = await ensureCert(address);

const handle = async (request, response) => {
  if (API && request.url?.startsWith("/api")) return proxyApi(request, response);

  const path = decodeURIComponent(new URL(request.url ?? "/", "https://x").pathname);
  let file = join(dist, path === "/" ? "index.html" : path.replace(/^\/+/, ""));
  try {
    if (!(await stat(file)).isFile()) throw new Error("not a file");
  } catch {
    file = join(dist, "index.html"); // /check and /verify are client routes
  }
  response.writeHead(200, {
    "content-type": MIME[extname(file)] ?? "application/octet-stream",
    "cache-control": "no-store",
  });
  createReadStream(file).pipe(response);
};

const server = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, handle);

// The same app over plain HTTP, on loopback only. This exists for Chrome's USB
// port forwarding: chrome://inspect on the laptop maps a port on the phone to a
// port here, so the phone opens `http://localhost:<port>` — and localhost is a
// secure context that every browser trusts, with no certificate in the picture
// at all. That is the one way to get the microphone on a phone without either a
// real certificate or a tunnel. Loopback only, because this one is not
// encrypted and has no business on the Wi-Fi.
const forwarded = createHttpServer(handle);

const FORWARD_PORT = PORT + 1;
forwarded.listen(FORWARD_PORT, "127.0.0.1");

server.listen(PORT, "0.0.0.0", () => {
  const url = `https://${address}:${PORT}`;
  console.log(`\nOn your phone, same Wi-Fi, open:\n\n    ${url}\n`);
  console.log("Accept the certificate warning once (Advanced → Proceed).");
  console.log(`API: ${API ? `proxied to ${API}` : "the built-in mocks (no backend needed)"}`);
  console.log(`\n    ${url}/check    the device check, on the phone`);
  console.log(`    ${url}/verify   scan a sealed deal's QR from another phone\n`);
  console.log("If the phone refuses the microphone, that is the certificate, not");
  console.log("the app. Then use USB instead of Wi-Fi, which needs no certificate:");
  console.log("  1. phone: Settings → Developer options → USB debugging, then plug it in");
  console.log("  2. laptop Chrome: chrome://inspect → Port forwarding…");
  console.log(`  3. add port ${FORWARD_PORT} → localhost:${FORWARD_PORT}, tick "Enable port forwarding"`);
  console.log(`  4. phone: open http://localhost:${FORWARD_PORT}`);
  console.log("localhost is a secure context every browser trusts, so the mic just works.");
  console.log("\nCtrl-C to stop.");
});
