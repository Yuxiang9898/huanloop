const CACHE = 'huanloop-v7'
const SHELL = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png']

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      await cache.addAll(SHELL)
      try {
        const manifestResponse = await fetch('./manifest.json')
        if (manifestResponse.ok) {
          const manifest = await manifestResponse.json()
          const files = new Set()
          Object.values(manifest).forEach((entry) => {
            if (entry.file) files.add(entry.file)
            ;(entry.css || []).forEach((cssFile) => files.add(cssFile))
          })
          await Promise.all(
            [...files].map(async (file) => {
              const url = new URL(`./${file}`, self.registration.scope).href
              const response = await fetch(url)
              if (response.ok) await cache.put(url, response)
            }),
          )
        }
      } catch {
        // HTML shell is already cached; extra asset precache is best-effort.
      }
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return
  const requestUrl = new URL(event.request.url)
  if (requestUrl.origin !== self.location.origin) return

  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone()
            const writeCache = caches.open(CACHE).then((cache) => Promise.all([
              cache.put('./', copy),
              cache.put('./index.html', response.clone()),
            ]))
            event.waitUntil(writeCache)
          }
          return response
        })
        .catch(() => caches.match('./', { ignoreVary: true }).then((hit) => hit || caches.match('./index.html', { ignoreVary: true })).then((hit) => hit || Response.error())),
    )
    return
  }

  event.respondWith(
    caches.match(event.request, { ignoreVary: true }).then((cached) => {
      if (cached) return cached
      return fetch(event.request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone()
            event.waitUntil(caches.open(CACHE).then((cache) => cache.put(event.request, copy)))
          }
          return response
        })
        .catch(() => caches.match('./index.html', { ignoreVary: true }).then((fallback) => fallback || Response.error()))
    }),
  )
})
