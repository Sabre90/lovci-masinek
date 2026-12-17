const CACHE = "lovci-masinek-v46";
const ASSETS = [
  ".",
  "index.html",
  "soukromi.html",
  "privacy.html",
  "css/doc.css",
  "css/style.css",
  "js/i18n.js",
  "js/lang/en.js",
  "js/schedule.js",
  "js/photos.js",
  "js/vehicles.js",
  "js/sets.js",
  "js/levels.js",
  "js/pictures.js",
  "js/moments.js",
  "js/voice.js",
  "audio/index.json",
  "audio/en/index.json",
  "js/nearby.js",
  "js/app.js",
  "js/notify.js",
  "js/map.js",
  "vendor/leaflet/leaflet.js",
  "vendor/leaflet/leaflet.css",
  "js/cloud.js",
  "js/cloud-config.js",
  "js/stats.js",
  "data/locations.json",
  "data/events.json",
  "data/vehicles.json",
  "data/en.json",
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

// Upozornění na akce v okolí (posílá tools/send-push.mjs, zapíná js/notify.js).
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Lovci mašinek", {
      body: data.body || "",
      tag: data.tag || "akce",
      icon: "icons/icon-192.png",
      badge: "icons/icon-192.png",
      lang: data.lang || "cs",
      data: { url: data.url || "./" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || "./", self.registration.scope).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (c.url.startsWith(self.registration.scope) && "focus" in c) {
          if ("navigate" in c && c.url !== target) c.navigate(target).catch(() => {});
          return c.focus();
        }
      }
      return self.clients.openWindow(target);
    })
  );
});
