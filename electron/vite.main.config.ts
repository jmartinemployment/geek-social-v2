import { builtinModules } from "node:module";
import { defineConfig } from "vite";

const external = ["electron", ...builtinModules, /^node:/];

/** The main process, with openid-client and zod built into it, so the app carries no node_modules. */
export default defineConfig({
  root: import.meta.dirname,
  resolve: { conditions: ["node"] },
  build: {
    target: "node24",
    outDir: "dist/main",
    minify: false,
    sourcemap: false,
    lib: { entry: "src/main/main.ts", formats: ["cjs"], fileName: () => "main.cjs" },
    rollupOptions: { external },
  },
});
