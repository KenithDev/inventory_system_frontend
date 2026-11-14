/** Cabecera de la app en móvil: volver, título de la pantalla y menú. */
import { useLocation, useNavigate } from 'react-router-dom'
import { ChevronLeft, MoreHorizontal } from 'lucide-react'
import { RUTAS } from '../routes'

interface Props {
  /** Abre el cajón con el resto del menú. */
  onAbrirMenu: () => void
}

export default function BarraSuperiorMovil({ onAbrirMenu }: Props) {
  const navigate = useNavigate()
  const { pathname } = useLocation()

  const ruta = RUTAS.find((r) => r.path === pathname)
  const enInicio = pathname === '/'

  return (
    <header className="barra-superior">
      <div className="barra-superior-fila">
        {enInicio ? (
          <span className="barra-superior-marca">Inventario</span>
        ) : (
          <button
            type="button"
            className="boton-circulo"
            onClick={() => navigate(-1)}
            aria-label="Volver"
          >
            <ChevronLeft size={20} aria-hidden="true" />
          </button>
        )}

        {!enInicio && <h2 className="barra-superior-titulo">{ruta?.titulo ?? ''}</h2>}

        <button
          type="button"
          className="boton-circulo"
          onClick={onAbrirMenu}
          aria-label="Abrir el menú completo"
        >
          <MoreHorizontal size={20} aria-hidden="true" />
        </button>
      </div>
    </header>
  )
}
