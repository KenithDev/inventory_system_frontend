/// <reference lib="webworker" />
/** Service worker de la aplicación. */
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching'
import { registerRoute } from 'workbox-routing'
import { StaleWhileRevalidate } from 'workbox-strategies'
import { ExpirationPlugin } from 'workbox-expiration'

declare const self: ServiceWorkerGlobalScope

precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()

/**
 * Solo se guarda en caché el CATÁLOGO: nombres, códigos de barras y empaque.
 * Es información que casi no cambia y que hace falta sin conexión para poder
 * escanear un producto e identificarlo.
 *
 * Las existencias, el kardex y los indicadores NO se cachean a propósito.
 * Un saldo de hace seis horas se lee igual que uno real y no hay forma de
 * saber cuánto se movió entre medias: decidir una venta con esa cifra
 * provoca sobreventa. Sin conexión, esas pantallas deben decir que no hay
 * dato, no enseñar uno viejo.
 */
registerRoute(
  ({ url }) => /\/api\/v1\/(productos|familias|especies|unidades)/.test(url.pathname),
  new StaleWhileRevalidate({
    cacheName: 'catalogos',
    plugins: [new ExpirationPlugin({ maxEntries: 400, maxAgeSeconds: 60 * 60 * 24 })],
  }),
)

// ─────────────────── Notificaciones push (RF05) ───────────────────

interface CargaNotificacion {
  titulo: string
  cuerpo: string
  url?: string
  etiqueta?: string
  alerta_id?: number
}

self.addEventListener('push', (evento: PushEvent) => {
  if (!evento.data) return

  let carga: CargaNotificacion
  try {
    carga = evento.data.json() as CargaNotificacion
  } catch {
    carga = { titulo: 'Inventario', cuerpo: evento.data.text() }
  }

  evento.waitUntil(
    self.registration.showNotification(carga.titulo, {
      body: carga.cuerpo,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: carga.etiqueta ?? 'inventario',
      renotify: Boolean(carga.etiqueta),
      data: { url: carga.url ?? '/alertas' },
      vibrate: [180, 80, 180],
    } as NotificationOptions),
  )
})

self.addEventListener('notificationclick', (evento: NotificationEvent) => {
  evento.notification.close()
  const destino = (evento.notification.data?.url as string) ?? '/alertas'

  evento.waitUntil(
    (async () => {
      const ventanas = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      })

      for (const ventana of ventanas) {
        if ('focus' in ventana) {
          await ventana.focus()
          if ('navigate' in ventana) await ventana.navigate(destino)
          return
        }
      }
      await self.clients.openWindow(destino)
    })(),
  )
})

self.skipWaiting()

self.addEventListener('activate', (evento: ExtendableEvent) => {
  evento.waitUntil(
    (async () => {
      // Caché de la versión anterior: guardaba existencias e indicadores.
      await caches.delete('operacion')
      await self.clients.claim()
    })(),
  )
})
