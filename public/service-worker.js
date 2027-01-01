const CACHE = "my-project-shell-v10";

async function precacheAppShell() {
  const cache = await caches.open(CACHE);
  const response = await fetch("/", { cache: "reload" });
  if (!response.ok) throw new Error("The application shell could not be loaded.");
  const html = await response.clone().text();
  const assets = [...html.matchAll(/(?:src|href)="(\/[^"]+)"/g)]
    .map(match => match[1])
    .filter(path => !path.startsWith("/api/"));
  await cache.put("/", response);
  const appAssets = [...new Set([...assets, "/icons/icons-192.png", "/icons/icons-512.png", "/icons/research-logo.svg", "/ambient-pattern.svg"])];
  await cache.addAll(appAssets);
  const currentBundles = new Set(appAssets.filter(path => path.startsWith("/assets/")));
  const cachedRequests = await cache.keys();
  await Promise.all(cachedRequests
    .filter(request => {
      const path = new URL(request.url).pathname;
      return /^\/assets\/.+\.(js|css)$/.test(path) && !currentBundles.has(path);
    })
    .map(request => cache.delete(request)));
}

self.addEventListener("install", event => {
  event.waitUntil(precacheAppShell().then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(fetch(request).then(async response => {
      if (response.ok) {
        const cache = await caches.open(CACHE);
        await cache.put("/", response.clone());
      }
      return response;
    }).catch(() => caches.match("/")));
    return;
  }

  const isAppMetadata = url.pathname === "/manifest.json" || url.pathname.startsWith("/icons/");
  event.respondWith((isAppMetadata ? fetch(request).catch(() => null) : Promise.resolve(null)).then(network => {
    if (network?.ok) {
      event.waitUntil(caches.open(CACHE).then(cache => cache.put(request, network.clone())));
      return network;
    }
    return caches.match(request, { ignoreVary: true }).then(cached => {
      if (cached) return cached;
      return fetch(request).then(response => {
        if (response.ok && response.type === "basic") {
          event.waitUntil(caches.open(CACHE).then(async cache => {
            await cache.put(request, response.clone());
            const extension = url.pathname.endsWith(".js") ? ".js" : url.pathname.endsWith(".css") ? ".css" : null;
            if (!extension || !url.pathname.startsWith("/assets/")) return;
            const oldBundles = (await cache.keys()).filter(candidate => {
              const path = new URL(candidate.url).pathname;
              return path.startsWith("/assets/") && path.endsWith(extension) && path !== url.pathname;
            });
            await Promise.all(oldBundles.map(candidate => cache.delete(candidate)));
          }));
        }
        return response;
      });
    });
  }));
});
