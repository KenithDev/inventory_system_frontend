/**
 * Contrasta con el servidor la sesión guardada en el navegador.
 *
 * `localStorage` es editable por quien use el equipo: sin esta verificación,
 * bastaba con cambiar el `rol` guardado para que la interfaz mostrara las
 * pantallas de administrador. El backend seguiría rechazando las peticiones
 * —la seguridad real vive ahí—, pero la aplicación quedaba en un estado
 * incoherente: menús que no responden y errores 403 por todas partes.
 *
 * Al arrancar se pide el perfil real a `/auth/me` y ese es el que manda.
 */
import { useEffect } from 'react'
import { isAxiosError } from 'axios'
import { obtenerPerfilApi } from '../api/client'
import { useAuthStore } from '../store/auth'

export function useSesionVerificada(): boolean {
  const accessToken = useAuthStore((s) => s.accessToken)
  const sesionVerificada = useAuthStore((s) => s.sesionVerificada)

  useEffect(() => {
    if (sesionVerificada) return

    const { marcarVerificada, establecerUsuario, cerrarSesion } = useAuthStore.getState()

    // Sin token no hay nada que verificar: es una visita anónima.
    if (!accessToken) {
      marcarVerificada()
      return
    }

    let cancelado = false

    obtenerPerfilApi()
      .then((perfil) => {
        if (!cancelado) establecerUsuario(perfil)
      })
      .catch((error: unknown) => {
        if (cancelado) return

        // Que el servidor no responda no significa que la sesión sea mala:
        // puede estar apagado o sin red. Expulsar al usuario en ese caso lo
        // dejaría fuera con credenciales perfectamente válidas. Solo se
        // cierra la sesión si el servidor CONTESTA que no vale.
        const respuesta = isAxiosError(error) ? error.response : undefined
        if (respuesta && (respuesta.status === 401 || respuesta.status === 403)) {
          cerrarSesion('expirada')
          return
        }

        // Fallo de red: se conserva la sesión y se deja pasar. Cada pantalla
        // mostrará su propio aviso de "sin conexión".
        marcarVerificada()
      })

    return () => {
      cancelado = true
    }
  }, [accessToken, sesionVerificada])

  return sesionVerificada
}
