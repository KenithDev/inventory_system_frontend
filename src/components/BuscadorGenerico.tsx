/** Selector con filtro de texto en memoria, para listas largas (productos,
 * clientes) donde un <select> con todas las opciones deja de ser usable.
 *
 * Es la versión genérica de BuscadorProducto (que además sabe escanear
 * código de barras, algo que solo tiene sentido en la venta manual). */
import { useMemo, useState, type ReactNode } from 'react'
import { Search, X } from 'lucide-react'

interface Props<T> {
  items: T[]
  /** Elemento ya elegido, o null mientras se busca. */
  valor: T | null
  onElegir: (item: T) => void
  onLimpiar: () => void
  /** Identifica cada elemento en la lista de sugerencias. */
  clave: (item: T) => number | string
  /** `texto` ya viene en minúsculas y sin espacios en los extremos. */
  filtrar: (item: T, texto: string) => boolean
  renderSugerencia: (item: T) => ReactNode
  /** Si se omite, se reusa `renderSugerencia` para el elemento elegido. */
  renderElegido?: (item: T) => ReactNode
  etiqueta?: string
  /** Acción junto a la etiqueta, p. ej. un botón "+ Nuevo cliente". */
  accionEtiqueta?: ReactNode
  placeholder?: string
  autoFoco?: boolean
  /** Mientras la lista viaja: evita decir «nada coincide». */
  cargando?: boolean
  mensajeVacio?: string
  textoLimpiar?: string
  /** Igual que en un <label className="campo con-error">: resalta el borde. */
  error?: string
}

const MAX_SUGERENCIAS = 8

export default function BuscadorGenerico<T>({
  items,
  valor,
  onElegir,
  onLimpiar,
  clave,
  filtrar,
  renderSugerencia,
  renderElegido,
  etiqueta,
  accionEtiqueta,
  placeholder = 'Escribe para buscar…',
  autoFoco = false,
  cargando = false,
  mensajeVacio = 'Nada coincide.',
  textoLimpiar = 'Cambiar',
  error,
}: Props<T>) {
  const [texto, setTexto] = useState('')
  const claseCampo = error ? 'campo ancho con-error' : 'campo ancho'

  const coincidencias = useMemo(() => {
    const termino = texto.trim().toLowerCase()
    if (!termino) return []
    return items.filter((item) => filtrar(item, termino)).slice(0, MAX_SUGERENCIAS)
  }, [items, texto, filtrar])

  function elegir(item: T) {
    onElegir(item)
    setTexto('')
  }

  const cabecera = accionEtiqueta ? (
    <div className="campo-etiqueta-fila">
      {etiqueta && <span className="campo-etiqueta">{etiqueta}</span>}
      {accionEtiqueta}
    </div>
  ) : (
    etiqueta && <span className="campo-etiqueta">{etiqueta}</span>
  )

  if (valor) {
    return (
      <div className={claseCampo}>
        {cabecera}
        <div className="producto-elegido">
          <div>{(renderElegido ?? renderSugerencia)(valor)}</div>
          <button type="button" className="boton-plano" onClick={onLimpiar}>
            <X size={15} aria-hidden="true" />
            {textoLimpiar}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className={claseCampo}>
      {cabecera}
      <div className="buscador-anclaje">
        <input
          type="search"
          value={texto}
          autoFocus={autoFoco}
          autoComplete="off"
          onChange={(e) => setTexto(e.target.value)}
          placeholder={placeholder}
        />
        {texto.trim() !== '' && (
          <ul className="lista-sugerencias">
            {coincidencias.map((item) => (
              <li key={clave(item)}>
                <button type="button" onClick={() => elegir(item)}>
                  {renderSugerencia(item)}
                </button>
              </li>
            ))}
            {coincidencias.length === 0 && (
              <li className="vacio">
                <Search size={15} aria-hidden="true" /> {cargando ? 'Cargando…' : mensajeVacio}
              </li>
            )}
          </ul>
        )}
      </div>
      {error && <small>{error}</small>}
    </div>
  )
}
