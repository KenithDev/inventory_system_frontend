/** Selector de producto: busca por texto o escaneando el código de barras. */
import { useMemo, useState } from 'react'
import { Barcode, Check, Search, X } from 'lucide-react'
import type { Producto } from '../api/client'
import { useEscanerCamara } from '../hooks/useEscanerCamara'
import MarcoEscaner from './MarcoEscaner'

interface Props {
  productos: Producto[]
  /** Producto ya elegido, o null mientras se busca. */
  valor: Producto | null
  onElegir: (producto: Producto) => void
  onLimpiar: () => void
  /** Debe ser único en la página: identifica el <div> de la cámara. */
  idEscaner: string
  etiqueta?: string
  autoFoco?: boolean
  /** Mientras el catálogo viaja: evita decir «ningún producto coincide». */
  cargando?: boolean
  /** Qué mostrar cuando la búsqueda no devuelve nada. */
  mensajeVacio?: string
  /** Texto auxiliar por sugerencia, p. ej. el disponible en el almacén. */
  detalle?: (producto: Producto) => string | null
}

const MAX_SUGERENCIAS = 8

export default function BuscadorProducto({
  productos,
  valor,
  onElegir,
  onLimpiar,
  idEscaner,
  etiqueta = 'Producto',
  autoFoco = false,
  cargando = false,
  mensajeVacio = 'Ningún producto coincide.',
  detalle,
}: Props) {
  const [texto, setTexto] = useState('')
  const [escaneando, setEscaneando] = useState(false)
  const [sinCoincidencia, setSinCoincidencia] = useState<string | null>(null)

  const coincidencias = useMemo(() => {
    const termino = texto.trim().toLowerCase()
    if (!termino) return []
    return productos
      .filter(
        (p) =>
          p.codigo_sku.toLowerCase().includes(termino) ||
          p.nombre.toLowerCase().includes(termino) ||
          (p.marca ?? '').toLowerCase().includes(termino),
      )
      .slice(0, MAX_SUGERENCIAS)
  }, [productos, texto])

  function elegir(p: Producto) {
    onElegir(p)
    setTexto('')
    setEscaneando(false)
    setSinCoincidencia(null)
  }

  // El código leído se resuelve contra la lista ya cargada: es instantáneo y
  // funciona sin conexión, a diferencia de consultar la API por cada lectura.
  function alEscanear(codigo: string) {
    const limpio = codigo.trim()
    const hallado = productos.find(
      (p) => p.codigo_barras === limpio || p.codigo_sku === limpio,
    )
    if (hallado) {
      elegir(hallado)
    } else {
      setSinCoincidencia(limpio)
    }
  }

  const { errorCamara, camaras, cambiandoCamara, cambiarCamara, destello, dimensionesCaja } =
    useEscanerCamara(idEscaner, { activo: escaneando, onDetectado: alEscanear })

  if (valor) {
    return (
      <div className="campo ancho">
        <span className="campo-etiqueta">{etiqueta}</span>
        <div className="producto-elegido">
          <div>
            <div className="celda-codigo-barras">{valor.codigo_sku}</div>
            <strong>{valor.nombre}</strong>
            {valor.marca && <div className="celda-marca">{valor.marca}</div>}
          </div>
          <button type="button" className="boton-plano" onClick={onLimpiar}>
            <X size={15} aria-hidden="true" />
            Cambiar
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="campo ancho">
      <span className="campo-etiqueta">{etiqueta}</span>

      {/* El ancla envuelve al input y a la lista: así el desplegable se
          posiciona respecto al campo y no respecto a `.campo`, que es
          flex-column y colocaba la lista encima del propio input. */}
      <div className="buscador-anclaje">
        <div className="campo-con-boton">
          <input
            type="search"
            value={texto}
            autoFocus={autoFoco}
            autoComplete="off"
            onChange={(e) => {
              setTexto(e.target.value)
              setSinCoincidencia(null)
            }}
            placeholder="Busca por código, nombre o marca…"
          />
          <button
            type="button"
            className={`boton-plano${escaneando ? ' activo' : ''}`}
            onClick={() => {
              setEscaneando((v) => !v)
              setSinCoincidencia(null)
            }}
            aria-pressed={escaneando}
          >
            <Barcode size={16} aria-hidden="true" />
            {escaneando ? 'Cerrar' : 'Escanear'}
          </button>
        </div>

        {texto.trim() !== '' && (
          <ul className="lista-sugerencias">
            {coincidencias.map((p) => {
              const auxiliar = detalle?.(p)
              return (
                <li key={p.id}>
                  <button type="button" onClick={() => elegir(p)}>
                    <span className="mono">{p.codigo_sku}</span>
                    <span>{p.nombre}</span>
                    {p.marca && <span className="celda-marca">{p.marca}</span>}
                    {auxiliar && <span className="celda-disponible">{auxiliar}</span>}
                  </button>
                </li>
              )
            })}
            {coincidencias.length === 0 && (
              <li className="vacio">
                <Search size={15} aria-hidden="true" />{' '}
                {cargando ? 'Cargando el catálogo…' : mensajeVacio}
              </li>
            )}
          </ul>
        )}
      </div>

      {escaneando && (
        <div className="escaner-en-formulario">
          {errorCamara ? (
            <p className="aviso-info" role="status">
              {errorCamara}
            </p>
          ) : (
            <div className="lector-envoltorio lector-envoltorio--compacto">
              <div id={idEscaner} className="lector-camara" />
              <MarcoEscaner
                activo
                destello={destello}
                ancho={dimensionesCaja.width}
                alto={dimensionesCaja.height}
              />
            </div>
          )}

          {camaras.length > 1 && (
            <button
              type="button"
              className="boton-plano"
              onClick={cambiarCamara}
              disabled={cambiandoCamara}
            >
              {cambiandoCamara ? 'Cambiando…' : 'Cambiar cámara'}
            </button>
          )}

          {sinCoincidencia && (
            <p className="aviso-error" role="alert">
              Ningún producto tiene el código «{sinCoincidencia}».
            </p>
          )}
        </div>
      )}

      {!escaneando && !texto && (
        <small className="pista">
          <Check size={13} aria-hidden="true" /> También puedes usar el lector láser USB.
        </small>
      )}
    </div>
  )
}
