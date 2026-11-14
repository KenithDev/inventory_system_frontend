/** Store de sesión (RF01). */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Rol } from '../routes'

export interface UsuarioSesion {
  id: number
  username: string
  email: string
  nombres: string
  rol: Rol
}

/** Por qué terminó la sesión: se muestra en la pantalla de acceso. */
export type MotivoCierre = 'expirada' | 'voluntario' | null

interface EstadoAuth {
  usuario: UsuarioSesion | null
  accessToken: string | null
  refreshToken: string | null
  /**
   * `false` hasta que se contrasta la sesión guardada con el servidor.
   * Sin esta bandera, el rol persistido en localStorage —que el usuario
   * puede editar— decidiría qué pantallas se muestran.
   */
  sesionVerificada: boolean
  motivoCierre: MotivoCierre
  /** Guarda los tokens recién obtenidos de /auth/login (el perfil llega después, de /auth/me). */
  guardarTokens: (tokens: { accessToken: string; refreshToken: string }) => void
  /** Completa la sesión con el perfil devuelto por /auth/me. */
  establecerUsuario: (usuario: UsuarioSesion) => void
  /** Reemplaza solo el access token (usado al refrescar con /auth/refresh). */
  actualizarAccessToken: (accessToken: string) => void
  marcarVerificada: () => void
  cerrarSesion: (motivo?: MotivoCierre) => void
  limpiarMotivo: () => void
}

export const useAuthStore = create<EstadoAuth>()(
  persist(
    (set) => ({
      usuario: null,
      accessToken: null,
      refreshToken: null,
      sesionVerificada: false,
      motivoCierre: null,

      guardarTokens: ({ accessToken, refreshToken }) =>
        set({ accessToken, refreshToken, motivoCierre: null }),

      establecerUsuario: (usuario) => set({ usuario, sesionVerificada: true }),

      actualizarAccessToken: (accessToken) => set({ accessToken }),

      marcarVerificada: () => set({ sesionVerificada: true }),

      cerrarSesion: (motivo = 'voluntario') =>
        set({
          usuario: null,
          accessToken: null,
          refreshToken: null,
          sesionVerificada: true,
          motivoCierre: motivo,
        }),

      limpiarMotivo: () => set({ motivoCierre: null }),
    }),
    {
      name: 'inventario-auth',
      // `sesionVerificada` queda fuera a propósito: al recargar debe volver
      // a ser `false` para que la sesión se contraste con el servidor.
      partialize: (estado) => ({
        usuario: estado.usuario,
        accessToken: estado.accessToken,
        refreshToken: estado.refreshToken,
      }),
    },
  ),
)

/** Lecturas fuera de componentes React (interceptores de axios). */
export const obtenerAccessToken = () => useAuthStore.getState().accessToken
export const obtenerRefreshToken = () => useAuthStore.getState().refreshToken
