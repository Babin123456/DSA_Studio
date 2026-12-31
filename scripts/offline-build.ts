import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Plugin } from "vite";
import { isOfflineStudyPath, offlineShellPath } from "../src/lib/offline-workspace.ts";

export function offlineBuild(): Plugin {
  return {
    name: "dsa-studio-offline-workspace",
    apply: "build",
    applyToEnvironment: (environment) => environment.name === "client",
    generateBundle(_, bundle) {
      const entry = Object.values(bundle).find((file) => file.type === "chunk" && file.isEntry);
      if (!entry) this.error("Cannot generate the offline workspace without a client entry.");
      const shell = `<!doctype html>
<html lang="en" data-offline-shell>
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex">
    <title>DSA Studio</title>
    <script type="module" src="/${entry.fileName}"></script>
  </head>
  <body><noscript>Enable JavaScript to open the offline workspace.</noscript></body>
</html>`;
      const bundles = Object.keys(bundle)
        .filter((name) => name.startsWith("assets/") && /\.(?:js|css|woff2?)$/.test(name))
        .map((name) => `/${name}`)
        .sort();
      const paths = ["/favicon.png", ...bundles];
      const favicon = readFileSync(new URL("../public/favicon.png", import.meta.url));
      const worker = readFileSync(new URL("./offline-worker.js", import.meta.url), "utf8");
      const routeCheck = isOfflineStudyPath.toString();
      const version = createHash("sha256")
        .update(JSON.stringify([paths, offlineShellPath, routeCheck, shell, worker]))
        .update(favicon)
        .digest("hex")
        .slice(0, 16);

      this.emitFile({
        type: "asset",
        fileName: "offline-worker.js",
        source: [
          `const buildVersion = ${JSON.stringify(version)};`,
          `const precachePaths = ${JSON.stringify(paths)};`,
          `const offlineShellPath = ${JSON.stringify(offlineShellPath)};`,
          `const isOfflineStudyPath = ${routeCheck};`,
          worker,
        ].join("\n"),
      });
      this.emitFile({ type: "asset", fileName: offlineShellPath.slice(1), source: shell });
    },
  };
}
