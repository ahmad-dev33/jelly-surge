const CACHE_NAME = "jelly-surge-v5";
const ASSETS = [
  "./",
  "./index.html",
  "./tailwind.css",
  "./static-demo.js",
  "./game.js",
  "./manifest.webmanifest",
  "./assets/icon.svg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") {
    return;
  }

  const url = new URL(event.request.url);
  const basePath = new URL(".", location.href).pathname;
  if (url.origin !== location.origin || url.pathname.startsWith("/api/") || url.pathname.startsWith(`${basePath}api/`)) {
    return;
  }

  const isAppShell =
    event.request.mode === "navigate" || /\.(html|js|css|webmanifest)$/.test(url.pathname);

  if (isAppShell) {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          return response;
        })
        .catch(() => caches.match(event.request))
    );
    return;
  }

  event.respondWith(caches.match(event.request).then((cached) => cached || fetch(event.request)));
});
