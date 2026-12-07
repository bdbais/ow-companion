// Copies the packed panel artwork from the Android assets into public/, byte for byte.
// The web decodes it at runtime exactly as the app does (src/common/fieldArt.ts).
import { copyFileSync, mkdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const from = resolve(here, "../../app/src/main/assets/field.bin");
const to = resolve(here, "../public/field.bin");

mkdirSync(dirname(to), { recursive: true });
copyFileSync(from, to);
const size = statSync(to).size;
if (size !== statSync(from).size) throw new Error(`copy-field: size mismatch (${size})`);
console.log(`copy-field: ${size} bytes`);
