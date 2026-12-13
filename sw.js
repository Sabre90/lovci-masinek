const CACHE = "lovci-masinek-v31";
const ASSETS = [
  ".",
  "index.html",
  "css/style.css",
  "js/schedule.js",
  "js/photos.js",
  "js/vehicles.js",
  "js/pictures.js",
  "js/voice.js",
  "js/app.js",
  "js/map.js",
  "vendor/leaflet/leaflet.js",
  "vendor/leaflet/leaflet.css",
  "js/cloud.js",
  "js/cloud-config.js",
  "js/stats.js",
  "data/locations.json",
  "data/events.json",
  "data/vehicles.json",
  "manifest.webmanifest",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-512.png",
  "icons/apple-touch-icon.png",
  "icons/icon.svg",
  "icons/favicon-32.png",
  "fonts/ZillaSlab-Bold.woff2",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Network-first: while actively developing, a reload should always show
// current data. Cache is only a fallback for when the network is down
// (real offline support), not a way to speed up normal loads.
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  // Only the app's own files and the Firebase SDK from gstatic are cached.
  // Sign-in and Firestore traffic must go straight to the network.
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin && url.hostname !== "www.gstatic.com") return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.ok) {
          const clone = response.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, clone));
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
