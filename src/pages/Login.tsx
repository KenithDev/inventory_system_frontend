/** Iniciar sesión — RF01 */
import { useState, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { isAxiosError } from 'axios'
import { API_ADIVINADA, BASE_API, iniciarSesionApi, obtenerPerfilApi } from '../api/client'
import { useAuthStore } from '../store/auth'


function mensajeDeError(error: unknown): string {
  if (isAxiosError(error)) {
    if (error.response?.status === 401) {
      return 'Usuario o contraseña incorrectos.'
    }
    if (error.response?.status === 422) {
      return 'Completa usuario y contraseña.'
    }
    if (error.code === 'ECONNABORTED') {
      return `El servidor no respondió a tiempo. Si está en un plan gratuito puede estar despertando: espera un momento y reinténtalo. Destino: ${BASE_API}`
    }
    if (!error.response) {
      if (API_ADIVINADA) {
        return `No hay una dirección de backend configurada, así que se intentó ${BASE_API}. Define VITE_API_URL en el entorno de despliegue y vuelve a compilar.`
      }
      return `No se pudo conectar con ${BASE_API}. Puede estar apagado, o no aceptar peticiones desde este dominio (CORS).`
    }
  }
  return 'Ocurrió un error inesperado. Inténtalo de nuevo.'
}

/** Ojo abierto / tachado para alternar la visibilidad de la contraseña. */
function IconoOjo({ visible }: { visible: boolean }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {visible ? (
        <>
          <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
          <line x1="1" y1="1" x2="23" y2="23" />
        </>
      ) : (
        <>
          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
          <circle cx="12" cy="12" r="3" />
        </>
      )}
    </svg>
  )
}

export default function Login() {
  const navigate = useNavigate()
  const location = useLocation()
  const guardarTokens = useAuthStore((s) => s.guardarTokens)
  const establecerUsuario = useAuthStore((s) => s.establecerUsuario)
  const motivoCierre = useAuthStore((s) => s.motivoCierre)
  const limpiarMotivo = useAuthStore((s) => s.limpiarMotivo)

  // A dónde volver: la ruta que se intentó abrir antes del desvío.
  const destino = (location.state as { desde?: string } | null)?.desde ?? '/'

  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [verPassword, setVerPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [cargando, setCargando] = useState(false)

  async function enviar(evento: FormEvent) {
    evento.preventDefault()
    setError(null)
    limpiarMotivo()

    if (!username.trim() || !password) {
      setError('Completa usuario y contraseña.')
      return
    }

    setCargando(true)
    try {
      const tokens = await iniciarSesionApi(username.trim(), password)
      guardarTokens({ accessToken: tokens.access_token, refreshToken: tokens.refresh_token })

      const perfil = await obtenerPerfilApi()
      establecerUsuario(perfil)

      navigate(destino, { replace: true })
    } catch (err) {
      useAuthStore.getState().cerrarSesion()
      setError(mensajeDeError(err))
    } finally {
      setCargando(false)
    }
  }

  return (
    <div className="login">
      <section className="login-lateral" />


      <section className="login-panel">
        <form className="login-formulario" onSubmit={enviar}>
          <div className="login-marca">
            <img src="/isologo-login.png" alt="Inventario Conservas Chancay" className="logo-login" />
          </div>

          <h1>Iniciar sesión</h1>
          <p className="login-subtitulo">Ingresa tus credenciales para continuar.</p>

          {/* Antes la sesión se cerraba en silencio y parecía un fallo. */}
          {!error && motivoCierre === 'expirada' && (
            <p className="login-aviso" role="status">
              Tu sesión caducó por inactividad. Vuelve a entrar para continuar.
            </p>
          )}

          {error && (
            <p className="login-error" role="alert">
              {error}
            </p>
          )}

          <label className="login-campo">
            Usuario
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              autoFocus
              disabled={cargando}
            />
          </label>

          <label className="login-campo">
            Contraseña
            <span className="login-password">
              <input
                type={verPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                disabled={cargando}
              />
              <button
                type="button"
                className="login-ojo"
                onClick={() => setVerPassword((v) => !v)}
                aria-label={verPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                aria-pressed={verPassword}
                title={verPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              >
                <IconoOjo visible={verPassword} />
              </button>
            </span>
          </label>

          <button type="submit" disabled={cargando}>
            {cargando ? 'Entrando…' : 'Entrar'}
          </button>

          <img src="/images/filete.png" alt="" className="login-filete" />
        </form>
      </section>
    </div>
  )
}
