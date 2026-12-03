import { join } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const here = import.meta.dirname;

/** The window, built from this folder alone. Nothing is read from outside electron/. */
export default defineConfig({
  root: join(here, "src/screen"),
  plugins: [react()],
  build: { target: "chrome150", outDir: join(here, "dist/screen"), emptyOutDir: true, assetsInlineLimit: 0, modulePreload: false },
});
