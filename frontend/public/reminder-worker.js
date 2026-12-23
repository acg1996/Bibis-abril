// ---------- La app, guardada para abrirla sin conexión ----------
const CACHE = 'bibis-app'
const VERSIONS = 'versiones.json'
const at = (path) => new URL(path, self.registration.scope).href

/** Guarda los archivos de la versión publicada. El HTML va al final: así nunca apunta a algo que falte. */
async function saveApp() {
  const response = await fetch(at('precache.json'), { cache: 'no-store' })
  if (!response.ok) return
  const files = await response.json()
  const page = await fetch(at('./'), { cache: 'no-store' })
  if (!page.ok) return
  const used = (await page.clone().text()).match(/assets\/[^"']+/g) || []
  if (!used.every((file) => files.includes(file))) return // publicación a medias: ya se guardará en la próxima apertura
  const cache = await caches.open(CACHE)
  await Promise.all(files.map(async (file) => {
    if (!await cache.match(at(file))) await cache.add(at(file))
  }))
  await cache.put(at('./'), page)
  // Se conserva también la versión anterior, por si quedó abierta.
  const saved = await cache.match(at(VERSIONS))
  const previous = saved ? await saved.json() : []
  if (JSON.stringify(previous[0]) === JSON.stringify(files)) return
  const versions = [files, ...previous].slice(0, 2)
  await cache.put(at(VERSIONS), new Response(JSON.stringify(versions)))
  const keep = new Set([...versions.flat(), './', VERSIONS].map(at))
  await Promise.all((await cache.keys()).filter((request) => !keep.has(request.url)).map((request) => cache.delete(request)))
}

async function openPage(request) {
  const cache = await caches.open(CACHE)
  const saved = await cache.match(at('./'))
  if (!saved) return fetch(request)
  const slow = new Promise((resolve) => setTimeout(resolve, 4000, saved))
  return Promise.race([fetch(request).then((response) => response.ok ? response : saved, () => saved), slow])
}

self.addEventListener('install', (event) => {
  self.skipWaiting()
  event.waitUntil(saveApp().catch(() => {}))
})
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('fetch', (event) => {
  const { request } = event
  // Los datos de Supabase van siempre por la red: aquí solo pasa la propia app.
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return
  if (request.mode === 'navigate') {
    event.respondWith(openPage(request))
    event.waitUntil(saveApp().catch(() => {}))
  } else {
    event.respondWith(caches.open(CACHE).then((cache) => cache.match(request)).then((saved) => saved || fetch(request)))
  }
})

// ---------- Avisos ----------

self.addEventListener('push', (event) => {
  let message = {}
  try { message = event.data.json() } catch { /* aviso sin contenido */ }
  event.waitUntil(self.registration.showNotification(message.title || '¡Hora del bibi!', {
    body: message.body || 'Ya toca la próxima toma.',
    icon: 'icon-192.png',
    tag: message.tag || 'bibis-next-feeding',
    renotify: true,
    silent: false,
    requireInteraction: Boolean(message.alarm),
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const app = windows.find((client) => client.url.startsWith(self.registration.scope))
    if (app) return app.focus()
    return self.clients.openWindow(self.registration.scope)
  })())
})
