// The whole app works offline. Code refreshes in the background for next time; photos are fetched once.
importScripts("exercises.js");
const CACHE = "gym-log-v1", PHOTOS = "gym-log-photos-v1";
const FILES = ["./", "index.html", "style.css", "exercises.js", "data.js", "app.js", "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png"];
async function getPhotos() {
  const cache = await caches.open(PHOTOS), have = new Set((await cache.keys()).map(r => r.url));
  const need = EXERCISES.flatMap(x => [0, 1].map(i => new URL(`img/${x.id}-${i}.jpg`, location).href)).filter(u => !have.has(u));
  while (need.length) await Promise.allSettled(need.splice(0, 12).map(u => cache.add(u)));
}
self.addEventListener("install", e => e.waitUntil(
  caches.open(CACHE).then(c => c.addAll(FILES)).then(getPhotos).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith("gym-log-") && k !== CACHE && k !== PHOTOS).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  const photo = url.pathname.includes("/img/");
  e.respondWith(caches.open(photo ? PHOTOS : CACHE).then(async cache => {
    const hit = await cache.match(e.request, { ignoreSearch: true });
    if (hit && photo) return hit;
    const fresh = fetch(e.request, { cache: "no-cache" }).then(r => { if (r.ok) cache.put(e.request, r.clone()); return r; });
    if (!hit) return fresh;
    e.waitUntil(fresh.catch(() => {}));
    return hit;
  }));
});
