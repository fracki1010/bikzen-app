// Shell cache for the installed app. Bump CACHE to drop everything cached so far.
const CACHE = "bikzen-v1";
const SHELL = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/bikzen-icon.svg",
  "/bikzen-logo-light.svg",
  "/bikzen-logo-dark.svg",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
];

// The first visit loads its scripts before this worker controls the page, so the entry assets are cached here.
// shortcut: lazy route chunks are cached on first online use, not at install.
self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(SHELL);
      const html = await (await cache.match("/index.html")).text();
      const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((match) => match[1]);
      await cache.addAll(assets);
    })(),
  );
  // A new worker takes over at once: the shell is network-first, so no old HTML is pinned.
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

// Network-first: the latest version when online, the cached copy only when the network fails.
async function networkFirst(request, key) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) await cache.put(key, response.clone());
    return response;
  } catch {
    return (await cache.match(key)) ?? Response.error();
  }
}

// Build files carry a content hash in their name, so a cached copy never goes stale.
// shortcut: old hashed files are never pruned, they stay until CACHE is bumped; revisit if the cache grows.
// Vary: Origin on the stored copy would miss CORS module requests, so the match ignores it: the same file is served to any origin.
async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request, { ignoreVary: true });
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // Login, Firestore and the API go straight to the network: other origins and these paths are never cached.
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/__/")) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request, "/index.html"));
  } else if (url.pathname.startsWith("/assets/")) {
    event.respondWith(cacheFirst(request));
  } else if (SHELL.includes(url.pathname)) {
    event.respondWith(networkFirst(request, url.pathname));
  }
});
