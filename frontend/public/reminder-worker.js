self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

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
