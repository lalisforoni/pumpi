/* The production build prefixes this file with its revision and asset list. */
const cacheName = `pumpi-shell-${self.PUMPI_BUILD.revision}`;
const root = new URL("./", self.registration.scope);
const shell = new URL("index.html", root).href;
const assets = new Set(self.PUMPI_BUILD.files.map((file) => new URL(file, root).href));

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll([...assets].map((url) => new Request(url, { cache: "reload" })));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith("pumpi-shell-") && name !== cacheName)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== root.origin) return;

  if (event.request.mode === "navigate" && [root.pathname, new URL(shell).pathname].includes(url.pathname)) {
    event.respondWith(caches.open(cacheName).then(async (cache) =>
      await cache.match(shell, { ignoreVary: true }) ?? fetch(event.request)
    ));
  } else if (assets.has(url.href)) {
    event.respondWith(caches.open(cacheName).then(async (cache) =>
      await cache.match(url.href, { ignoreVary: true }) ?? fetch(event.request)
    ));
  }
});
