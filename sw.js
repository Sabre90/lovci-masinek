const CACHE = "lovci-masinek-v72";
// Nahrávky mají v názvu otisk obsahu (audio/ab12cd34.mp3), takže se nemění
// a můžou zůstat i přes nové verze appky. Dlaždice mapy mají vlastní
// omezenou schránku, ať telefon nezaplní.
const AUDIO_CACHE = "lm-audio-v1";
const TILE_CACHE = "lm-tiles-v1";
const KEEP = [CACHE, AUDIO_CACHE, TILE_CACHE];
const TILE_MAX = 600; // ~10 MB
const TILE_FRESH_DEFAULT_MS = 24 * 3600 * 1000;
// Slabý signál (muzeum, údolí): kde máme uloženou kopii, čekáme na síť
// nejvýš takhle dlouho a pak ukážeme uloženou. Síť mezitím doběhne
// a uloženou kopii obnoví pro příště.
const NET_WAIT_MS = 3500;
// Když síť jednou nestihla, další minutu bereme uložené kopie hned
// (jinak by se čekání sčítalo: stránka, skripty, data = 3 × 3,5 s).
const SLOW_HOLD_MS = 60 * 1000;
let slowUntil = 0;
const ASSETS = [
  ".",
  "index.html",
  "soukromi.html",
  "privacy.html",
  "css/doc.css",
  "css/style.css?v=72",
  "js/i18n.js?v=72",
  "js/lang/en.js?v=72",
  "js/schedule.js?v=72",
  "js/photos.js?v=72",
  "js/vehicles.js?v=72",
  "js/sets.js?v=72",
  "js/levels.js?v=72",
  "js/pictures.js?v=72",
  "js/moments.js?v=72",
  "js/voice.js?v=72",
  "audio/index.json",
  "audio/en/index.json",
  "js/nearby.js?v=72",
  "js/loan.js?v=72",
  "js/app.js?v=72",
  "js/notify.js?v=72",
  "js/map.js?v=72",
  "vendor/leaflet/leaflet.js",
  "vendor/leaflet/leaflet.css",
  "js/lend.js?v=72",
  "js/cloud.js?v=72",
  "js/cloud-config.js?v=72",
  "js/stats.js?v=72",
  "data/locations.json",
  "data/events.json",
  "data/updated.json",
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
      .then((keys) => Promise.all(keys.filter((k) => !KEEP.includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Network-first: a reload should always show current data. The cache is
// the fallback when the network is down or too slow (see NET_WAIT_MS).
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.hostname === "tile.openstreetmap.org") {
    event.respondWith(tile(event.request));
    return;
  }
  // Only the app's own files and the Firebase SDK from gstatic are cached.
  // Sign-in and Firestore traffic must go straight to the network.
  if (url.origin !== self.location.origin && url.hostname !== "www.gstatic.com") return;
  if (url.origin === self.location.origin && /\/audio\/(?:[a-z]{2}\/)?[0-9a-f]{6,}\.mp3$/.test(url.pathname)) {
    event.respondWith(audio(event.request));
    return;
  }
  event.respondWith(networkFirst(event, url));
});

function networkFirst(event, url) {
  // Vlastní soubory: GitHub Pages je posílá s max-age=600, takže by prohlížeč
  // ještě 10 minut po vydání mohl vzít starý kód z HTTP cache (a lišta
  // „Je tu nová verze“ by po Obnovit načetla zase starou). no-cache = vždy
  // se zeptat serveru, nezměněné soubory přijdou jako krátké 304.
  const req = url.origin === self.location.origin ? new Request(event.request, { cache: "no-cache" }) : event.request;
  // Spuštění z plochy s ?lat=… nebo jiným parametrem: stránka je pořád index.html.
  // Soubory appky mají v adrese verzi (js/app.js?v=66), aby prohlížeč nevzal
  // starou kopii; bez signálu ale poslouží i uložená kopie jiné verze.
  const matchOpts = url.origin === self.location.origin ? { ignoreSearch: true } : undefined;
  const network = fetch(req).then((response) => {
    if (response.ok) {
      const clone = response.clone();
      event.waitUntil(caches.open(CACHE).then((cache) => cache.put(event.request, clone)));
    }
    return response;
  });
  event.waitUntil(network.catch(() => {}));
  return caches.match(event.request, matchOpts).then((cached) => {
    if (!cached) return network;
    if (Date.now() < slowUntil) return cached;
    let timer;
    const slow = new Promise((resolve) => {
      timer = setTimeout(() => {
        slowUntil = Date.now() + SLOW_HOLD_MS;
        resolve(cached);
      }, NET_WAIT_MS);
    });
    const fresh = network.then(
      (response) => {
        slowUntil = 0;
        return response;
      },
      () => {
        slowUntil = Date.now() + SLOW_HOLD_MS;
        return cached;
      }
    );
    return Promise.race([fresh, slow]).finally(() => clearTimeout(timer));
  });
}

// Nahrávka: uložená kopie, jinak celá ze sítě (a uložit). Přehrávač se ptá
// po kouscích (Range) a Safari chce odpověď 206, tak ji z celé kopie vyřízneme.
function audio(request) {
  return caches.open(AUDIO_CACHE).then((cache) =>
    cache
      .match(request.url)
      .then(
        (hit) =>
          hit ||
          fetch(request.url).then((response) => {
            if (response.status === 200) cache.put(request.url, response.clone());
            return response;
          })
      )
      .then((response) => partial(request, response))
  );
}

function partial(request, response) {
  const range = request.headers.get("range");
  const m = range && /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  if (!m || response.status !== 200) return response;
  return response.blob().then((blob) => {
    const size = blob.size;
    let start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2] || 0));
    let end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (start >= size || start > end) {
      return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + size } });
    }
    return new Response(blob.slice(start, end + 1), {
      status: 206,
      headers: {
        "Content-Type": response.headers.get("Content-Type") || "audio/mpeg",
        "Content-Range": "bytes " + start + "-" + end + "/" + size,
        "Content-Length": String(end - start + 1),
        "Accept-Ranges": "bytes",
      },
    });
  });
}

// Dlaždice mapy: jen ty, které si dítě samo prohlédlo (nic se nestahuje
// dopředu, zásady OSM hromadné stahování zakazují). Uložená platí, dokud
// je čerstvá podle Cache-Control serveru, pak síť; bez signálu i starší.
// Leaflet je chce s CORS (crossOrigin v js/map.js), neprůhledné odpovědi
// neukládáme (počítaly by se jako megabajty).
function tile(request) {
  return caches.open(TILE_CACHE).then((cache) =>
    cache.match(request).then((hit) => {
      const until = hit ? Number(hit.headers.get("x-lm-until")) || 0 : 0;
      if (hit && Date.now() < until) return hit;
      return fetch(request)
        .then((response) => {
          if (response.ok && response.type === "cors") {
            const clone = response.clone();
            const m = /max-age=(\d+)/.exec(response.headers.get("cache-control") || "");
            const fresh = m ? Number(m[1]) * 1000 : TILE_FRESH_DEFAULT_MS;
            clone
              .blob()
              .then((body) => {
                const headers = new Headers(clone.headers);
                headers.set("x-lm-until", String(Date.now() + fresh));
                return cache.put(request, new Response(body, { status: 200, headers })).then(() => trimTiles(cache));
              })
              .catch(() => {});
          }
          return response;
        })
        .catch((err) => {
          if (hit) return hit;
          throw err;
        });
    })
  );
}

let trimming = false;
function trimTiles(cache) {
  if (trimming) return Promise.resolve();
  trimming = true;
  return cache
    .keys()
    .then((keys) => Promise.all(keys.slice(0, Math.max(0, keys.length - TILE_MAX)).map((k) => cache.delete(k))))
    .finally(() => {
      trimming = false;
    });
}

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
