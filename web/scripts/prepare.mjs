// Brings what the Android app ships into the web build, so both read the same sources.
//
//   - every strings.xml (15 languages, plurals included) becomes src/i18n/<lang>.json
//   - the bundled dataset (weapons, wiki, names, maps) is copied as the offline fallback;
//     at runtime the app prefers the copy published every morning on dataset-published
//   - hero portraits, ability icons, map pictures and the fonts are copied into public/
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const web = path.resolve(here, "..");
const main = path.resolve(web, "../app/src/main");
const res = path.join(main, "res");

function unescape(raw) {
  let s = raw.trim();
  if (s.startsWith('"') && s.endsWith('"')) s = s.slice(1, -1);
  return s
    .replace(/<[^>]+>/g, "")
    .replace(/\\n/g, "\n")
    .replace(/\\t/g, "\t")
    .replace(/\\(['"@?])/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function parse(xml) {
  const out = {};
  for (const m of xml.matchAll(/<string\s+name="([^"]+)"[^>]*>([\s\S]*?)<\/string>/g)) {
    out[m[1]] = unescape(m[2]);
  }
  for (const m of xml.matchAll(/<plurals\s+name="([^"]+)"[^>]*>([\s\S]*?)<\/plurals>/g)) {
    const forms = {};
    for (const q of m[2].matchAll(/<item\s+quantity="([^"]+)"\s*>([\s\S]*?)<\/item>/g)) {
      forms[q[1]] = unescape(q[2]);
    }
    out[m[1]] = forms;
  }
  for (const m of xml.matchAll(/<string-array\s+name="([^"]+)"[^>]*>([\s\S]*?)<\/string-array>/g)) {
    out[m[1]] = [...m[2].matchAll(/<item>([\s\S]*?)<\/item>/g)].map((i) => unescape(i[1]));
  }
  return out;
}

// Android qualifier -> BCP 47 tag the browser reports.
const LOCALE = (dir) =>
  dir === "values" ? "en" : dir.replace("values-", "").replace("-r", "-");

const i18n = path.join(web, "src/i18n");
fs.mkdirSync(i18n, { recursive: true });
const langs = [];
for (const dir of fs.readdirSync(res).filter((d) => /^values(-[a-z]{2}(-r[A-Z]{2})?)?$/.test(d))) {
  const file = path.join(res, dir, "strings.xml");
  if (!fs.existsSync(file)) continue;
  const tag = LOCALE(dir);
  fs.writeFileSync(path.join(i18n, `${tag}.json`), JSON.stringify(parse(fs.readFileSync(file, "utf8"))));
  langs.push(tag);
}
fs.writeFileSync(path.join(i18n, "languages.json"), JSON.stringify(langs.sort()));

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const name of fs.readdirSync(from)) {
    const a = path.join(from, name);
    const b = path.join(to, name);
    if (fs.statSync(a).isDirectory()) copyDir(a, b);
    else if (!fs.existsSync(b) || fs.statSync(b).mtimeMs < fs.statSync(a).mtimeMs) fs.copyFileSync(a, b);
  }
}

const pub = path.join(web, "public");
const data = path.join(pub, "data");
fs.mkdirSync(data, { recursive: true });
for (const f of ["weapons.json", "wiki.json", "maps.json"]) {
  fs.copyFileSync(path.join(main, "assets", f), path.join(data, f));
}
// names.json holds fifteen languages and a page shows one: split it, so a visitor downloads
// a hundred-odd kilobytes instead of two megabytes.
const names = JSON.parse(fs.readFileSync(path.join(main, "assets/names.json"), "utf8"));
for (const [key, table] of Object.entries(names)) {
  fs.writeFileSync(path.join(data, `names-${key}.json`), JSON.stringify(table));
}
// Same version rule as the APK (app/build.gradle.kts): the number of commits that changed
// the data, so the page never downloads the copy it already carries.
let version = 1;
try {
  const { execSync } = await import("node:child_process");
  version = Number(
    execSync(
      "git rev-list --count HEAD -- app/src/main/assets/weapons.json app/src/main/assets/wiki.json",
      { cwd: path.resolve(web, ".."), encoding: "utf8" },
    ).trim(),
  ) || 1;
} catch {
  // Outside a git checkout: the published copy will simply always look newer.
}
fs.writeFileSync(path.join(data, "version.json"), JSON.stringify({ version }));
const { execSync } = await import("node:child_process");
const execSyncSafe = (cmd) => execSync(cmd, { cwd: path.resolve(web, ".."), encoding: "utf8" }).trim();

// The About screen's "what it cost to build" figures, the same numbers the APK carries
// (dataset/development.properties, written by tools/count_tokens.py), and the app version.
const props = {};
try {
  for (const line of fs.readFileSync(path.resolve(web, "../dataset/development.properties"), "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z]+)=(.*)$/);
    if (m) props[m[1]] = m[2].trim();
  }
} catch {
  // No figures: the section is left out, as the APK does.
}
const gradle = fs.readFileSync(path.join(main, "../../build.gradle.kts"), "utf8");
fs.writeFileSync(
  path.join(web, "src/build-info.json"),
  JSON.stringify({
    versionName: gradle.match(/versionName = "([^"]+)"/)?.[1] ?? "",
    // Which build of the page a feedback report came from.
    commit: (() => {
      try {
        return execSyncSafe("git rev-parse --short HEAD");
      } catch {
        return "";
      }
    })(),
    tokens: Number(props.tokens) || 0,
    tokensOutput: Number(props.tokensOutput) || 0,
    tokensCacheRead: Number(props.tokensCacheRead) || 0,
    measured: props.measured ?? "",
  }),
);
copyDir(path.join(main, "assets/heroes"), path.join(pub, "heroes"));
copyDir(path.join(main, "assets/maps"), path.join(pub, "maps"));
copyDir(path.join(res, "font"), path.join(pub, "fonts"));

// The Lab's portrait is a vector drawable (tools/make_custom_portrait.py); the browser wants SVG.
{
  const xml = fs.readFileSync(path.join(res, "drawable/portrait_custom.xml"), "utf8");
  const color = (argb) => (argb ? `#${argb.slice(-6)}` : "none");
  const vb = [xml.match(/viewportWidth="([\d.]+)"/)[1], xml.match(/viewportHeight="([\d.]+)"/)[1]];
  const paths = [...xml.matchAll(/<path([\s\S]*?)\/>/g)].map(([, a]) => {
    const attr = (n) => a.match(new RegExp(`android:${n}="([^"]+)"`))?.[1];
    return `<path d="${attr("pathData")}" fill="${color(attr("fillColor"))}" stroke="${color(attr("strokeColor"))}" stroke-width="${attr("strokeWidth") ?? 0}"/>`;
  });
  fs.writeFileSync(
    path.join(pub, "heroes/portrait_custom.svg"),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vb[0]} ${vb[1]}">${paths.join("")}</svg>`,
  );
}

console.log(`prepare: ${langs.length} languages, dataset and media copied`);
