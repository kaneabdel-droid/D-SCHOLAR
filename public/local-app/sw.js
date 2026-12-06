const CACHE_NAME = 'dscholar-local-v1.0.0'
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE_NAME).then((c) => c.addAll(['./', './manifest.json'])).catch(() => { })); self.skipWaiting() })
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))); self.clients.claim() })
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return
  const url = new URL(e.request.url)
  if (url.origin !== self.location.origin) return
  e.respondWith(fetch(e.request).then((r) => { if (r && r.status === 200) { const cl = r.clone(); caches.open(CACHE_NAME).then((c) => c.put(e.request, cl)).catch(() => { }) } return r }).catch(() => caches.match(e.request).then((c) => c || caches.match('./'))))
})
