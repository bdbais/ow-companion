import { defineConfig } from "vite";
import preact from "@preact/preset-vite";

// Served from owcompanion.bais.info/app/, beside the showcase page.
export default defineConfig({
  base: "/app/",
  plugins: [preact()],
  build: {
    outDir: "dist",
    // Identifiers in the bundle are minified anyway; source maps would undo that.
    sourcemap: false,
  },
});
