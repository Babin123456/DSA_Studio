// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import type { NitroConfig } from "nitro/types";
import { offlineBuild } from "./scripts/offline-build.ts";
import { offlineShellPath } from "./src/lib/offline-workspace.ts";

const nitro = {
  preset: process.env.NITRO_PRESET,
  compressPublicAssets: process.env.NITRO_PRESET === "node_server",
  routeRules: {
    "/assets/**": { headers: { "cache-control": "public, max-age=31536000, immutable" } },
    "/offline-worker.js": { headers: { "cache-control": "no-cache" } },
    [offlineShellPath]: { headers: { "cache-control": "no-cache", "x-robots-tag": "noindex" } },
  },
} satisfies NitroConfig;

export default defineConfig({
  nitro,
  plugins: [offlineBuild()],
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    server: { entry: "server" },
    client: { entry: "client" },
  },
});
