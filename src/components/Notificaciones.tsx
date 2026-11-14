/** Activación de las notificaciones push de alertas de stock.  RF05. */
import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  clavePublicaPushApi,
  desuscribirPushApi,
  estadoPushApi,
  probarPushApi,
  suscribirPushApi,
} from '../api/client'
import { useAuthStore } from '../store/auth'

/** La clave llega en base64url y el navegador la exige como bytes. */
function base64UrlABytes(base64: string): ArrayBuffer {
  const relleno = '='.repeat((4 - (base64.length % 4)) % 4)
  const normal = (base64 + relleno).replace(/-/g, '+').replace(/_/g, '/')
  const binario = atob(normal)
  const bytes = new Uint8Array(new ArrayBuffer(binario.length))
  for (let i = 0; i < binario.length; i += 1) bytes[i] = binario.charCodeAt(i)
  return bytes.buffer
}

function esIOS(): boolean {
  const iPadModerno = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || iPadModerno
}

function estaInstalada(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  )
}

const SOPORTADO = 'serviceWorker' in navigator && 'PushManager' in window

export default function Notificaciones() {
  const queryClient = useQueryClient()
  const rol = useAuthStore((s) => s.usuario?.rol)
  const puedeRecibir = rol === 'administrador' || rol === 'almacen'

  const [permiso, setPermiso] = useState<NotificationPermission>(
    SOPORTADO ? Notification.permission : 'denied',
  )
  const [error, setError] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)

  const clave = useQuery({
    queryKey: ['push-clave'],
    queryFn: clavePublicaPushApi,
    enabled: puedeRecibir && SOPORTADO,
    staleTime: Infinity,
  })

  const estado = useQuery({
    queryKey: ['push-estado'],
    queryFn: estadoPushApi,
    enabled: puedeRecibir && SOPORTADO,
  })

  useEffect(() => {
    if (!SOPORTADO) return
    const alVolver = () => setPermiso(Notification.permission)
    document.addEventListener('visibilitychange', alVolver)
    return () => document.removeEventListener('visibilitychange', alVolver)
  }, [])

  const activar = useMutation({
    mutationFn: async () => {
      const clavePublica = clave.data?.clave_publica
      if (!clavePublica) throw new Error('El servidor no tiene configuradas las notificaciones.')

      const resultado = await Notification.requestPermission()
      setPermiso(resultado)
      if (resultado !== 'granted') {
        throw new Error(
          resultado === 'denied'
            ? 'Bloqueaste las notificaciones. Habilítalas desde la configuración del navegador para este sitio.'
            : 'No se concedió el permiso.',
        )
      }

      const registro = await navigator.serviceWorker.ready
      const suscripcion = await registro.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: base64UrlABytes(clavePublica),
      })

      return suscribirPushApi(suscripcion.toJSON(), navigator.userAgent)
    },
    onSuccess: () => {
      setError(null)
      setAviso('Notificaciones activadas en este dispositivo.')
      queryClient.invalidateQueries({ queryKey: ['push-estado'] })
    },
    onError: (e: Error) => {
      setAviso(null)
      setError(e.message)
    },
  })

  const desactivar = useMutation({
    mutationFn: async () => {
      const registro = await navigator.serviceWorker.ready
      const suscripcion = await registro.pushManager.getSubscription()
      if (!suscripcion) return
      await desuscribirPushApi(suscripcion.endpoint)
      await suscripcion.unsubscribe()
    },
    onSuccess: () => {
      setAviso('Notificaciones desactivadas en este dispositivo.')
      queryClient.invalidateQueries({ queryKey: ['push-estado'] })
    },
  })

  const probar = useMutation({
    mutationFn: probarPushApi,
    onSuccess: () => setAviso('Enviada. Debería llegarte en unos segundos.'),
    onError: () => setError('No se pudo enviar la prueba.'),
  })

  if (!puedeRecibir) return null

  // ── Casos en los que no se puede ofrecer el botón ──

  if (!SOPORTADO) {
    return (
      <div className="notificaciones">
        <p className="notificaciones-nota">
          Este navegador no admite notificaciones. Las alertas seguirán apareciendo dentro de la
          aplicación.
        </p>
      </div>
    )
  }

  if (esIOS() && !estaInstalada()) {
    return (
      <div className="notificaciones">
        <p className="notificaciones-nota">
          En iPhone y iPad las notificaciones solo funcionan con la aplicación instalada. Usa{' '}
          <b>Compartir → Añadir a pantalla de inicio</b> y vuelve a entrar desde ahí.
        </p>
      </div>
    )
  }

  if (clave.data && !clave.data.disponible) {
    return (
      <div className="notificaciones">
        <p className="notificaciones-nota">
          Las notificaciones aún no están configuradas en el servidor.
        </p>
      </div>
    )
  }

  const activa = Boolean(estado.data?.activa)

  return (
    <div className="notificaciones">
      <div className="notificaciones-texto">
        <strong>Avisos en este dispositivo</strong>
        <span>
          {activa
            ? 'Recibirás una notificación cuando un producto baje del mínimo, aunque tengas la aplicación cerrada.'
            : 'Actívalos para enterarte de que un producto se está agotando sin tener que abrir la aplicación.'}
        </span>
        {activa && estado.data && estado.data.dispositivos > 1 && (
          <span className="notificaciones-detalle">
            Tienes {estado.data.dispositivos} dispositivos con avisos activos.
          </span>
        )}
      </div>

      <div className="notificaciones-acciones">
        {activa ? (
          <>
            <button
              type="button"
              className="boton-plano"
              onClick={() => probar.mutate()}
              disabled={probar.isPending}
            >
              Probar
            </button>
            <button
              type="button"
              className="boton-plano"
              onClick={() => desactivar.mutate()}
              disabled={desactivar.isPending}
            >
              Desactivar
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => activar.mutate()}
            disabled={activar.isPending || permiso === 'denied'}
          >
            {activar.isPending ? 'Activando…' : 'Activar avisos'}
          </button>
        )}
      </div>

      {error && (
        <p className="notificaciones-error" role="alert">
          {error}
        </p>
      )}
      {aviso && !error && <p className="notificaciones-ok">{aviso}</p>}
    </div>
  )
}
