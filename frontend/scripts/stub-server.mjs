// A stand-in backend that speaks the Part 2.5 contract over real HTTP, backed
// by the same mock logic the screens are built on.
//
// Why it exists: mocks are called in-process, so they never exercise api.ts —
// the URLs, the JSON bodies, the {"detail": ...} error shape or the 409 on an
// early seal. This does, and it lets the frontend be driven end to end before
// P2 and P3's backend is up. Point the app at a real backend instead with
// VITE_USE_MOCK=false; nothing here ships in the build.
//
// `npm run stub` — serves on http://127.0.0.1:8787/api

import { build } from "esbuild";
import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

/** Bundles mocks.ts and returns its exports. */
export async function loadMocks() {
  const outDir = await mkdtemp(join(tmpdir(), "gawah-stub-"));
  const outfile = join(outDir, "mocks.mjs");
  await build({
    entryPoints: [resolve(here, "..", "src", "mocks.ts")],
    bundle: true,
    format: "esm",
    platform: "node",
    outfile,
    loader: { ".json": "json" },
    logLevel: "error",
  });
  const module = await import(pathToFileURL(outfile).href);
  return { module, cleanup: () => rm(outDir, { recursive: true, force: true }) };
}

function send(response, status, body) {
  const payload = JSON.stringify(body);
  response.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  });
  response.end(payload);
}

function readRaw(request) {
  return new Promise((resolve_, reject) => {
    let raw = "";
    request.on("data", (chunk) => {
      raw += chunk;
    });
    request.on("end", () => resolve_(raw));
    request.on("error", reject);
  });
}

function readBody(request) {
  return new Promise((resolve_, reject) => {
    let raw = "";
    request.on("data", (chunk) => {
      raw += chunk;
    });
    request.on("end", () => {
      if (!raw) return resolve_({});
      try {
        resolve_(JSON.parse(raw));
      } catch (error) {
        reject(error);
      }
    });
    request.on("error", reject);
  });
}

/**
 * `overrides` lets a test play a server with a Sarvam key: `config` replaces
 * /config, and `stt(raw, contentType)` answers /stt with [status, body].
 */
export function createStubServer(mocks, overrides = {}) {
  const { mockApi, peekDeal } = mocks;

  return createServer(async (request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    const path = url.pathname.replace(/^\/api/, "");
    const method = request.method ?? "GET";

    if (method === "OPTIONS") return send(response, 204, {});

    try {
      if (path === "/health") return send(response, 200, await mockApi.health());
      if (path === "/config") {
        return send(response, 200, overrides.config ?? (await mockApi.config()));
      }
      if (path === "/stt" && overrides.stt) {
        const raw = await readRaw(request);
        const [status, body] = await overrides.stt(raw, request.headers["content-type"] ?? "");
        return send(response, status, body);
      }

      if (path === "/deals" && method === "POST") {
        const body = await readBody(request);
        if (!body.name_a || !body.name_b) {
          return send(response, 422, { detail: "name_a and name_b are required" });
        }
        return send(response, 200, await mockApi.createDeal(body));
      }

      if (path === "/verify" && method === "POST") {
        return send(response, 200, await mockApi.verify(await readBody(request)));
      }

      const deal = path.match(/^\/deals\/([^/]+)(\/.*)?$/);
      if (deal) {
        const [, id, rest = ""] = deal;
        const body = method === "POST" ? await readBody(request) : {};

        // The real backend refuses to change a deal that has been stopped or
        // sealed (P2's contract notes, items 1, 3 and 6). The mock is more
        // permissive, so the rule is applied here — otherwise the frontend's
        // recovery from those 409s would never be exercised.
        if (method === "POST" && ["/consent", "/utterance", "/confirm"].includes(rest)) {
          const current = peekDeal(id);
          if (current) {
            if (current.consent.a === false || current.consent.b === false) {
              return send(response, 409, { detail: "deal stopped: consent was refused" });
            }
            if (current.status === "sealed") {
              return send(response, 409, { detail: "deal is sealed and can no longer change" });
            }
          }
        }

        try {
          if (rest === "" && method === "GET") {
            return send(response, 200, await mockApi.getDeal(id));
          }
          if (rest === "/consent") {
            return send(response, 200, await mockApi.consent(id, body.party, body.transcript));
          }
          if (rest === "/utterance") {
            return send(
              response,
              200,
              await mockApi.utterance(
                id,
                body.party,
                body.transcript,
                body.mode,
                body.expected_field ?? null,
              ),
            );
          }
          if (rest === "/readback") {
            const party = url.searchParams.get("party");
            if (party !== "a" && party !== "b") {
              return send(response, 422, { detail: "party must be a or b" });
            }
            return send(response, 200, await mockApi.readback(id, party));
          }
          if (rest === "/confirm") {
            return send(response, 200, await mockApi.confirm(id, body.party, body.transcript));
          }
          if (rest === "/audio") {
            // Multipart: the stub only needs to answer in the right shape.
            return send(response, 200, { sha256: "0".repeat(64) });
          }
          if (rest === "/seal") {
            try {
              return send(response, 200, await mockApi.seal(id));
            } catch (error) {
              // The contract says 409 until both parties have confirmed.
              return send(response, 409, { detail: error.message });
            }
          }
          if (rest === "/receipt") {
            return send(response, 200, await mockApi.receipt(id));
          }
        } catch (error) {
          return send(response, 404, { detail: error.message });
        }
      }

      if (path === "/stt" || path === "/tts") {
        return send(response, 400, { detail: "key not set" });
      }

      return send(response, 404, { detail: `no route for ${method} ${url.pathname}` });
    } catch (error) {
      return send(response, 500, { detail: error.message });
    }
  });
}

// Run directly: node scripts/stub-server.mjs
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { module } = await loadMocks();
  const port = Number(process.env.PORT ?? 8787);
  createStubServer(module).listen(port, "127.0.0.1", () => {
    console.log(`stub backend on http://127.0.0.1:${port}/api`);
    console.log("point the app at it with:");
    console.log(
      `  VITE_USE_MOCK=false VITE_API_BASE=http://127.0.0.1:${port}/api npm run dev`,
    );
  });
}
