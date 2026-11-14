/** Componente raíz: sesión, navegación y enrutador. */
import { Suspense, useEffect, useState, type PropsWithChildren } from 'react'
import { BrowserRouter, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import EstadoConexion from './components/EstadoConexion'
import BarraSuperiorMovil from './components/BarraSuperiorMovil'
import { IconoMenu } from './components/IconosMenu'
import InstalarApp from './components/InstalarApp'
import { useAlertasContador } from './hooks/useAlertas'
import { useContadorPendientes } from './db/dexie'
import { useSesionVerificada } from './hooks/useSesionVerificada'
import { RUTAS, type Ruta } from './routes'
import { useAuthStore } from './store/auth'

const CLAVE_MENU = 'inventario-menu-plegado'

const MAX_EN_BARRA = 4

const PRIORIDAD_BARRA = ['/', '/escaneo', '/stock', '/movimientos', '/alertas', '/productos']

function ordenarParaBarra(rutas: Ruta[]): Ruta[] {
  const posicion = (path: string) => {
    const indice = PRIORIDAD_BARRA.indexOf(path)
    return indice === -1 ? PRIORIDAD_BARRA.length : indice
  }
  return [...rutas].sort((a, b) => posicion(a.path) - posicion(b.path))
}

function IconoMas() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M4 6h16M4 12h16M4 18h16" />
    </svg>
  )
}

function IconoCerrar() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  )
}

function RutaProtegida({ ruta, children }: PropsWithChildren<{ ruta: Ruta }>) {
  const usuario = useAuthStore((s) => s.usuario)
  const location = useLocation()

  if (ruta.roles === 'publica') return <>{children}</>

  if (!usuario) {
    return <Navigate to="/login" replace state={{ desde: location.pathname }} />
  }

  if (!ruta.roles.includes(usuario.rol)) {
    return (
      <section className="pantalla">
        <header className="pantalla-cabecera">
          <h1>Sin permiso</h1>
          <p>No tienes acceso a «{ruta.titulo}». Consulta con el administrador del sistema.</p>
        </header>
      </section>
    )
  }

  return <>{children}</>
}

function Layout() {
  const usuario = useAuthStore((s) => s.usuario)
  const cerrarSesion = useAuthStore((s) => s.cerrarSesion)
  const location = useLocation()

  const [plegado, setPlegado] = useState(
    () => localStorage.getItem(CLAVE_MENU) === '1',
  )
  const [cajonAbierto, setCajonAbierto] = useState(false)

  useEffect(() => {
    localStorage.setItem(CLAVE_MENU, plegado ? '1' : '0')
  }, [plegado])

  useEffect(() => {
    setCajonAbierto(false)
  }, [location.pathname])

  useEffect(() => {
    if (!cajonAbierto) return

    function alTeclado(evento: KeyboardEvent) {
      if (evento.key === 'Escape') setCajonAbierto(false)
    }
    const overflowPrevio = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', alTeclado)

    return () => {
      document.body.style.overflow = overflowPrevio
      window.removeEventListener('keydown', alTeclado)
    }
  }, [cajonAbierto])

  const itemsMenu = RUTAS.filter(
    (r) => r.enMenu && r.roles !== 'publica' && usuario && r.roles.includes(usuario.rol),
  )

  const enBarra = ordenarParaBarra(itemsMenu).slice(0, MAX_EN_BARRA)

  const porEnviar = useContadorPendientes()

  const alertasPendientes = useAlertasContador('PENDIENTE', {
    enabled: itemsMenu.some((r) => r.path === '/alertas'),
    refetchInterval: 30_000,
  })

  return (
    <div className={plegado ? 'layout menu-plegado' : 'layout'}>
      <aside className="menu">
        <div className="marca">
          {!plegado ? (
            <div className="marca-logo-container">
              <img src="/isologo.png" alt="Inventario Conservas Chancay" className="logo-pc" />
            </div>
          ) : (
            <div className="marca-logo-container">
              <img src="/icon-192.png" alt="Inventario" className="logo-app" />
            </div>
          )}
          <button
            type="button"
            className="plegar"
            onClick={() => setPlegado((p) => !p)}
            aria-label={plegado ? 'Expandir el menú' : 'Plegar el menú'}
            aria-expanded={!plegado}
            title={plegado ? 'Expandir el menú' : 'Plegar el menú'}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d={plegado ? 'm9 6 6 6-6 6' : 'm15 6-6 6 6 6'} />
            </svg>
          </button>
        </div>

        <nav>
          {itemsMenu.map((r) => (
            <NavLink
              key={r.path}
              to={r.path}
              className={({ isActive }) => (isActive ? 'activo' : undefined)}
              title={plegado ? r.titulo : undefined}
              aria-label={plegado ? r.titulo : undefined}
            >
              <span className="icono">
                <IconoMenu path={r.path} />
              </span>
              {!plegado && <span className="etiqueta-menu">{r.titulo}</span>}
              {r.path === '/alertas' && Boolean(alertasPendientes.data?.total) && (
                <span className="contador-menu">{alertasPendientes.data!.total}</span>
              )}
              {/* Lo encolado aún no está en el servidor: debe verse siempre. */}
              {r.path === '/pendientes' && porEnviar > 0 && (
                <span className="contador-menu">{porEnviar}</span>
              )}
            </NavLink>
          ))}
        </nav>

        {usuario && (
          <div className="usuario-sesion">
            {!plegado && (
              <div className="usuario-datos">
                <strong>{usuario.nombres}</strong>
                <span>{usuario.rol}</span>
              </div>
            )}
            <button
              type="button"
              onClick={() => cerrarSesion('voluntario')}
              title="Cerrar sesión"
              aria-label="Cerrar sesión"
            >
              {plegado ? (
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <path d="m16 17 5-5-5-5" />
                  <path d="M21 12H9" />
                </svg>
              ) : (
                'Salir'
              )}
            </button>
          </div>
        )}

        <EstadoConexion plegado={plegado} />
      </aside>

      <BarraSuperiorMovil onAbrirMenu={() => setCajonAbierto(true)} />

      <main className="contenido">
        <Suspense fallback={<p className="cargando">Cargando…</p>}>
          <Routes>
            {RUTAS.map((r) => (
              <Route
                key={r.path}
                path={r.path}
                element={
                  <RutaProtegida ruta={r}>
                    <r.componente />
                  </RutaProtegida>
                }
              />
            ))}
            <Route path="*" element={<p>Página no encontrada.</p>} />
          </Routes>
        </Suspense>
      </main>

      <nav className="barra-inferior" aria-label="Navegación principal">
        {enBarra.map((r) => (
          <NavLink
            key={r.path}
            to={r.path}
            end={r.path === '/'}
            className={({ isActive }) => (isActive ? 'activo' : undefined)}
          >
            <span className="icono">
              <IconoMenu path={r.path} />
            </span>
            <span className="etiqueta-barra">{r.titulo}</span>
            {r.path === '/alertas' && Boolean(alertasPendientes.data?.total) && (
              <span className="contador-menu">{alertasPendientes.data!.total}</span>
            )}
          </NavLink>
        ))}

        <button
          type="button"
          onClick={() => setCajonAbierto(true)}
          aria-label="Abrir el menú completo"
          aria-expanded={cajonAbierto}
        >
          <IconoMas />
          <span className="etiqueta-barra">Más</span>
        </button>
      </nav>

      {cajonAbierto && (
        <div
          className="cajon-fondo"
          role="presentation"
          onClick={() => setCajonAbierto(false)}
        >
          <div
            className="cajon"
            role="dialog"
            aria-modal="true"
            aria-label="Menú"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="cajon-cabecera">
              <div className="cajon-marca-container">
                <img src="/isologo.png" alt="Inventario Conservas Chancay" className="logo-cajon" />
              </div>
              <button
                type="button"
                className="cajon-cerrar"
                onClick={() => setCajonAbierto(false)}
                aria-label="Cerrar el menú"
              >
                <IconoCerrar />
              </button>
            </div>

            <nav>
              {itemsMenu.map((r) => (
                <NavLink
                  key={r.path}
                  to={r.path}
                  end={r.path === '/'}
                  className={({ isActive }) => (isActive ? 'activo' : undefined)}
                >
                  <span className="icono">
                    <IconoMenu path={r.path} />
                  </span>
                  <span className="etiqueta-menu">{r.titulo}</span>
                  {r.path === '/alertas' && Boolean(alertasPendientes.data?.total) && (
                    <span className="contador-menu">{alertasPendientes.data!.total}</span>
                  )}
                </NavLink>
              ))}
            </nav>

            {usuario && (
              <div className="usuario-sesion">
                <div className="usuario-datos">
                  <strong>{usuario.nombres}</strong>
                  <span>{usuario.rol}</span>
                </div>
                <button type="button" onClick={() => cerrarSesion('voluntario')}>
                  Salir
                </button>
              </div>
            )}

            <EstadoConexion plegado={false} />
          </div>
        </div>
      )}
    </div>
  )
}

function LoginStandalone() {
  const usuario = useAuthStore((s) => s.usuario)
  if (usuario) return <Navigate to="/" replace />

  const Login = RUTAS.find((r) => r.path === '/login')!.componente
  return (
    <Suspense fallback={<p className="cargando">Cargando…</p>}>
      <Login />
    </Suspense>
  )
}

export default function App() {
  // Hasta que el servidor confirme quién es el usuario no se pinta nada:
  // así ninguna pantalla se abre apoyándose solo en lo que hay guardado en
  // el navegador, que es editable.
  const verificada = useSesionVerificada()

  if (!verificada) {
    return (
      <div className="pantalla-carga" role="status" aria-live="polite">
        <span className="cargando">Verificando la sesión…</span>
      </div>
    )
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginStandalone />} />
        <Route path="/*" element={<Layout />} />
      </Routes>
      <InstalarApp />
    </BrowserRouter>
  )
}
