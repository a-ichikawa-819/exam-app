const CACHE_PREFIX = "csv-exam-app-";
const RELEASE = "1.1.2-r6";
const CACHE_NAME = `${CACHE_PREFIX}v${RELEASE}-notes`;
const ASSETS = [
  "./",
  "./index.html",
  "./manual.html",
  `./styles.css?v=${RELEASE}`,
  `./app.js?v=${RELEASE}`,
  "./manifest.webmanifest",
  "./icon.svg",
  "./data/questions.csv",
];

self.addEventListener("install", (event) => {
  const requests = ASSETS.map((asset) => new Request(asset, { cache: "reload" }));
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(requests)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  if (event.request.mode === "navigate") {
    event.respondWith(fetch(event.request).catch(async () =>
      (await caches.match(event.request, { ignoreSearch: true })) || caches.match("./index.html"),
    ));
    return;
  }
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        return response;
      })
      .catch(() => caches.match(event.request)),
  );
});
