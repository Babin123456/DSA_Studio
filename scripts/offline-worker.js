const cachePrefix = "dsa-studio-workspace-";
const cacheName = cachePrefix + buildVersion;
const appAssets = new Set(precachePaths);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(cacheName).then((cache) =>
      cache.addAll(
        [...appAssets, offlineShellPath].map(
          (path) =>
            new Request(path, {
              cache: "reload",
              credentials: "omit",
              redirect: "error",
            }),
        ),
      ),
    ),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith(cachePrefix) && name !== cacheName)
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (!url.search && appAssets.has(url.pathname)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(cacheName);
        return (await cache.match(url.pathname)) ?? fetch(request);
      })(),
    );
    return;
  }

  if (request.mode === "navigate" && isOfflineStudyPath(url.pathname)) {
    event.respondWith(
      fetch(request).catch(async (error) => {
        const cache = await caches.open(cacheName);
        const shell = await cache.match(offlineShellPath);
        if (shell) return shell;
        throw error;
      }),
    );
  }
});
/* global buildVersion, precachePaths, offlineShellPath, isOfflineStudyPath */
