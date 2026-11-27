// Copies the shared fixtures from contract/ into src/contract/ so the frontend
// builds on its own — no Vite fs.allow escape hatch, and P3's Docker stage can
// copy frontend/ alone.
//
// contract/ is the source of truth (P1 owns it). The copies are committed so a
// build never depends on a sibling folder; `npm run dev` and `npm run build`
// re-sync them first, and the build is skipped silently when contract/ is not
// there (inside a Docker stage, for instance).

import { copyFile, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const source = resolve(here, "..", "..", "contract");
const target = resolve(here, "..", "src", "contract");

if (!existsSync(source)) {
  console.log("sync-contract: ../contract not found — using the committed copies.");
  process.exit(0);
}

await mkdir(target, { recursive: true });

const files = (await readdir(source)).filter((name) => name.endsWith(".json"));
const changed = [];

for (const name of files) {
  const from = join(source, name);
  const to = join(target, name);
  const incoming = await readFile(from, "utf8");
  const current = existsSync(to) ? await readFile(to, "utf8") : null;
  if (incoming !== current) {
    await copyFile(from, to);
    changed.push(name);
  }
}

await writeFile(
  join(target, "README.md"),
  [
    "# Generated — do not edit",
    "",
    "These are copies of `/contract/*.json`, written by `npm run sync:contract`.",
    "Edit the originals in `/contract` and re-run the script (or just `npm run dev`).",
    "",
  ].join("\n"),
  "utf8",
);

console.log(
  changed.length > 0
    ? `sync-contract: updated ${changed.join(", ")}`
    : `sync-contract: ${files.length} fixtures already up to date`,
);
