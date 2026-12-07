// Builds the web app and places it under statico/app/, so the showcase Worker serves it at
// owcompanion.bais.info/app/. Run before `npx wrangler deploy`:
//
//   node site/build.mjs && cd site && npx wrangler deploy
//
// The dataset is not baked in for good: the page fetches the copy republished every morning
// on dataset-published and only falls back to the one bundled here. A redeploy is needed for
// new code, never for new numbers.
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const site = path.dirname(fileURLToPath(import.meta.url));
const web = path.resolve(site, "../web");
const target = path.join(site, "statico/app");

execSync("npm run build", { cwd: web, stdio: "inherit" });
fs.rmSync(target, { recursive: true, force: true });
fs.cpSync(path.join(web, "dist"), target, { recursive: true });

let files = 0;
let bytes = 0;
(function count(dir) {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    const s = fs.statSync(p);
    if (s.isDirectory()) count(p);
    else {
      files++;
      bytes += s.size;
      // Cloudflare refuses any single asset over 25 MiB.
      if (s.size > 25 * 1024 * 1024) throw new Error(`asset too large for Workers: ${p}`);
    }
  }
})(target);
console.log(`statico/app: ${files} files, ${(bytes / 1e6).toFixed(1)} MB`);
