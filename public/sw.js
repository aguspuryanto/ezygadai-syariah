// Hanya aset statis yang di-cache. Halaman dan data tenant tidak pernah disimpan,
// agar tidak terbaca setelah logout atau oleh pengguna lain di perangkat yang sama.
const CACHE = "ezygadai-static-v2";
const isStatic = (path) => path.startsWith("/_next/static/") || path.startsWith("/icons/");
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin || !isStatic(url.pathname)) return;
  event.respondWith(caches.match(event.request).then((cached) => cached || fetch(event.request).then((res) => {
    if (res.ok) { const copy = res.clone(); event.waitUntil(caches.open(CACHE).then((c) => c.put(event.request, copy))); }
    return res;
  })));
});
