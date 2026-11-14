/** Lotes de producción: registrar lo producido y ver su existencia viva. */
import { useEffect, useMemo, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import {
  abrirCajaApi,
  corregirLoteApi,
  crearProduccionApi,
  listarLotesApi,
  listarCatalogoProductosApi,
  listarAlmacenesApi,
  type Lote,
  type Producto,
  type ProduccionRegistrada,
} from '../api/client'
import { SkeletonTabla } from '../components/Skeleton'
import BuscadorProducto from '../components/BuscadorProducto'
import BuscadorGenerico from '../components/BuscadorGenerico'
import EstadoVacio from '../components/EstadoVacio'
import {
  CheckCircle2,
  ChevronDown,
  PackagePlus,
  Pencil,
  Plus,
  Scissors,
  Trash2,
  X,
} from 'lucide-react'
import { useAuthStore } from '../store/auth'

/** Umbral en días para marcar un lote como "por vencer" en el listado. */
const DIAS_AVISO_VENCIMIENTO = 60

function hoyISO(): string {
  const d = new Date()
  const mes = String(d.getMonth() + 1).padStart(2, '0')
  const dia = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mes}-${dia}`
}

function filtrarProducto(p: Producto, texto: string): boolean {
  return (
    p.nombre.toLowerCase().includes(texto) ||
    p.codigo_sku.toLowerCase().includes(texto) ||
    (p.marca ?? '').toLowerCase().includes(texto)
  )
}

function sugerenciaProducto(p: Producto) {
  return (
    <>
      <span className="mono">{p.codigo_sku}</span>
      <span>{p.nombre}</span>
    </>
  )
}

/** Una fila del formulario: el producto entero para poder mostrar su nombre. */
interface LineaBorrador {
  producto: Producto | null
  cantidad: string
  fechaVencimiento: string
}

const LINEA_VACIA: LineaBorrador = { producto: null, cantidad: '', fechaVencimiento: '' }

/** Lo común a toda la corrida: dónde entra y cuándo se produjo. */
interface Cabecera {
  ubicacion_id: number
  fecha_produccion: string
  observacion: string
}

const CABECERA_VACIA: Cabecera = {
  ubicacion_id: 0,
  fecha_produccion: hoyISO(),
  observacion: '',
}

function mensajeDeError(error: unknown): string {
  if (isAxiosError(error)) {
    const detalle = error.response?.data?.detail
    if (typeof detalle === 'string') return detalle
    if (Array.isArray(detalle) && detalle.length) {
      return detalle
        .map((d: { msg?: string }) => d.msg)
        .filter(Boolean)
        .join(' · ')
    }
    if (!error.response) return 'Sin conexión con el servidor.'
  }
  return 'No se pudo completar la operación.'
}

const numero = (n: string) => Number(n).toLocaleString('es-PE', { maximumFractionDigits: 2 })

function fechaCorta(iso: string | null): string {
  if (!iso) return '—'
  const [anio, mes, dia] = iso.split('-')
  return `${dia}/${mes}/${anio}`
}

/** Etiqueta y tono según lo que le queda de vida al lote. */
function estadoVencimiento(dias: number | null): { texto: string; tono: string } {
  if (dias === null) return { texto: 'Sin vencimiento', tono: '' }
  if (dias < 0) return { texto: `Vencido hace ${Math.abs(dias)} d`, tono: 'error' }
  if (dias <= DIAS_AVISO_VENCIMIENTO) return { texto: `Vence en ${dias} d`, tono: 'aviso' }
  return { texto: `${dias} días`, tono: 'ok' }
}

/** "120 cajas = 5 760 unidades" — la cantidad del lote se registra en CAJAS. */
function equivalenciaEnUnidades(cajas: string, unidadesPorCaja: number | null): string | null {
  if (!unidadesPorCaja || unidadesPorCaja <= 0) return null
  const n = Number(cajas)
  if (!Number.isFinite(n) || n <= 0) return null
  return `= ${(n * unidadesPorCaja).toLocaleString('es-PE')} unidades (${unidadesPorCaja} por caja).`
}

export default function Lotes() {
  const queryClient = useQueryClient()

  const [abierto, setAbierto] = useState(false)
  const [cabecera, setCabecera] = useState<Cabecera>(CABECERA_VACIA)
  const [lineas, setLineas] = useState<LineaBorrador[]>([{ ...LINEA_VACIA }])
  const [error, setError] = useState<string | null>(null)
  const [confirmacion, setConfirmacion] = useState<ProduccionRegistrada | null>(null)


  const [corridaAbierta, setCorridaAbierta] = useState<string | null>(null)

  const [filtroProducto, setFiltroProducto] = useState(0)
  const [soloAbiertas, setSoloAbiertas] = useState(false)


  const [abriendo, setAbriendo] = useState<Lote | null>(null)
  const [cajasAAbrir, setCajasAAbrir] = useState('1')
  const [errorApertura, setErrorApertura] = useState<string | null>(null)

  const esAdmin = useAuthStore((s) => s.usuario?.rol) === 'administrador'
  const [corrigiendo, setCorrigiendo] = useState<Lote | null>(null)
  const [cajasProducidas, setCajasProducidas] = useState('')
  const [errorCorreccion, setErrorCorreccion] = useState<string | null>(null)

  const productos = useQuery({
    queryKey: ['productos', 'catalogo'],
    queryFn: listarCatalogoProductosApi,
  })

  const almacenes = useQuery({ queryKey: ['almacenes'], queryFn: listarAlmacenesApi })

  const lotes = useQuery({
    queryKey: ['lotes', filtroProducto],
    queryFn: () => listarLotesApi(filtroProducto || undefined),
  })

  const crear = useMutation({
    mutationFn: crearProduccionApi,
    onSuccess: (produccion) => {
      queryClient.invalidateQueries({ queryKey: ['lotes'] })
      queryClient.invalidateQueries({ queryKey: ['stock'] })
      queryClient.invalidateQueries({ queryKey: ['movimientos'] })
      setAbierto(false)
      setConfirmacion(produccion)
      setCorridaAbierta(produccion.referencia)
    },
    onError: (e) => setError(mensajeDeError(e)),
  })

  const abrir = useMutation({
    mutationFn: ({ loteId, cajas }: { loteId: number; cajas: number }) =>
      abrirCajaApi(loteId, {
        ubicacion_id: almacenes.data?.[0]?.ubicacion_id ?? 0,
        cajas,
      }),
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: ['lotes'] })
      queryClient.invalidateQueries({ queryKey: ['stock'] })
      queryClient.invalidateQueries({ queryKey: ['movimientos'] })
      setAbriendo(null)
      setConfirmacionApertura(
        `${r.cajas_abiertas} caja(s) de ${r.codigo_lote} → ${r.unidades_obtenidas} unidades sueltas.`,
      )
    },
    onError: (e) => setErrorApertura(mensajeDeError(e)),
  })

  const [confirmacionApertura, setConfirmacionApertura] = useState<string | null>(null)

  const corregir = useMutation({
    mutationFn: ({ loteId, cantidad }: { loteId: number; cantidad: string }) =>
      corregirLoteApi(loteId, cantidad),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['lotes'] })
      queryClient.invalidateQueries({ queryKey: ['stock'] })
      setCorrigiendo(null)
    },
    onError: (e) => setErrorCorreccion(mensajeDeError(e)),
  })

  function guardarCorreccion(evento: React.FormEvent) {
    evento.preventDefault()
    if (!corrigiendo) return

    const cantidad = Number(cajasProducidas)
    if (!Number.isInteger(cantidad) || cantidad < 0) {
      setErrorCorreccion('Las cajas producidas deben ser un entero no negativo.')
      return
    }
    corregir.mutate({ loteId: corrigiendo.id, cantidad: String(cantidad) })
  }

  const listaProductos = productos.data ?? []
  const productoFiltroElegido = listaProductos.find((p) => p.id === filtroProducto) ?? null

  // Llegada desde Reabastecimiento: la sugerencia dice qué producir y cuánto,
  // así que el formulario se abre con esa línea ya puesta. Reabastecer aquí
  // no es reponer un lote —cada uno es de una producción— sino fabricar uno
  // nuevo del mismo producto.
  const location = useLocation()
  useEffect(() => {
    const sugerencia = (location.state as { producir?: { productoId: number; cajas: number } })
      ?.producir
    if (!sugerencia || listaProductos.length === 0) return

    const producto = listaProductos.find((p) => p.id === sugerencia.productoId)
    if (!producto) return

    setCabecera(CABECERA_VACIA)
    setLineas([
      {
        ...LINEA_VACIA,
        producto,
        // Se produce en cajas enteras: media caja no existe.
        cantidad: String(Math.ceil(sugerencia.cajas)),
      },
    ])
    setError(null)
    setAbierto(true)
    // Se limpia el estado para que al recargar no se reabra solo.
    window.history.replaceState({}, '')
  }, [location.state, listaProductos])

  const totalCajas = useMemo(
    () =>
      lineas.reduce((suma, l) => {
        const n = Number(l.cantidad)
        return suma + (Number.isFinite(n) ? n : 0)
      }, 0),
    [lineas],
  )

  function abrirFormulario() {
    setCabecera(CABECERA_VACIA)
    setLineas([{ ...LINEA_VACIA }])
    setError(null)
    setConfirmacion(null)
    setAbierto(true)
  }

  function actualizarLinea(indice: number, cambios: Partial<LineaBorrador>) {
    setLineas((actuales) =>
      actuales.map((l, i) => (i === indice ? { ...l, ...cambios } : l)),
    )
  }

  function elegirProducto(indice: number, p: Producto) {
    actualizarLinea(indice, { producto: p })
  }

  function vaciarLinea(indice: number) {
    setLineas((actuales) =>
      actuales.map((l, i) => (i === indice ? { ...LINEA_VACIA } : l)),
    )
  }

  function agregarLinea() {
    setLineas((actuales) => [...actuales, { ...LINEA_VACIA }])
  }

  function quitarLinea(indice: number) {
    if (lineas.length === 1) {
      vaciarLinea(indice)
      return
    }
    setLineas((actuales) => actuales.filter((_, i) => i !== indice))
  }

  function enviar(evento: React.FormEvent) {
    evento.preventDefault()
    setError(null)

    if (!cabecera.ubicacion_id) {
      setError('Elige el almacén donde entra la mercadería.')
      return
    }
    if (!cabecera.fecha_produccion) {
      setError('Indica la fecha de producción.')
      return
    }

    const vistos = new Set<number>()
    const preparadas = []
    for (const [i, l] of lineas.entries()) {
      if (!l.producto) {
        setError(`Falta elegir el producto de la línea ${i + 1}.`)
        return
      }
      if (vistos.has(l.producto.id)) {
        setError(
          `«${l.producto.nombre}» está dos veces: súmalo en una sola línea.`,
        )
        return
      }
      vistos.add(l.producto.id)

      const cantidad = Number(l.cantidad)
      if (l.cantidad === '' || Number.isNaN(cantidad) || cantidad <= 0) {
        setError(`Las cajas de la línea ${i + 1} deben ser mayores que cero.`)
        return
      }
      if (!Number.isInteger(cantidad)) {
        setError('Las cajas se registran en números enteros: media caja no existe.')
        return
      }
      if (l.fechaVencimiento && l.fechaVencimiento <= cabecera.fecha_produccion) {
        setError(
          `El vencimiento de la línea ${i + 1} debe ser posterior a la fecha de producción.`,
        )
        return
      }

      preparadas.push({
        producto_id: l.producto.id,
        cantidad: l.cantidad,
        fecha_vencimiento: l.fechaVencimiento || null,
      })
    }

    crear.mutate({
      ubicacion_id: cabecera.ubicacion_id,
      fecha_produccion: cabecera.fecha_produccion,
      lineas: preparadas,
      observacion: cabecera.observacion.trim() || null,
    })
  }

  // Filtro en cliente: es una vista puntual para saber de qué se puede
  // vender por unidad ahora mismo, no un criterio del servidor.
  const filas = useMemo(() => {
    let todos = lotes.data ?? []
    if (soloAbiertas) todos = todos.filter((l) => l.unidades_sueltas > 0)
    if (corridaAbierta === 'SIN_CORRIDA') {
      todos = todos.filter((l) => !l.referencia_produccion)
    } else if (corridaAbierta) {
      todos = todos.filter((l) => l.referencia_produccion === corridaAbierta)
    }
    return todos
  }, [lotes.data, soloAbiertas, corridaAbierta])

  const lotesAbiertos = (lotes.data ?? []).filter((l) => l.unidades_sueltas > 0).length

  /** Corridas disponibles para el selector, de la más reciente a la más
   *  antigua, con un resumen de qué contiene cada una. */
  const corridas = useMemo(() => {
    const mapa = new Map<
      string,
      { referencia: string; fecha: string | null; productos: number; cajas: number }
    >()
    for (const lote of lotes.data ?? []) {
      if (!lote.referencia_produccion) continue
      const previa = mapa.get(lote.referencia_produccion) ?? {
        referencia: lote.referencia_produccion,
        fecha: lote.fecha_produccion,
        productos: 0,
        cajas: 0,
      }
      previa.productos += 1
      previa.cajas += Number(lote.cantidad_inicial)
      mapa.set(lote.referencia_produccion, previa)
    }
    return [...mapa.values()].sort((a, b) => b.referencia.localeCompare(a.referencia))
  }, [lotes.data])

  /** Lotes anteriores al sistema (cargados por SQL) que no tienen corrida. */
  const haySinCorrida = (lotes.data ?? []).some((l) => !l.referencia_produccion)

  return (
    <section className="pantalla">
      <header className="pantalla-cabecera pantalla-cabecera-fila">
        <div>
          <h1>
            <PackagePlus size={24} aria-hidden="true" /> Lotes de producción
          </h1>
          <p>
            Un lote se crea al registrar una producción: indicas producto, cajas y fechas, y
            el sistema genera el código del lote. Luego descuenta siempre del que vence
            primero.
          </p>
        </div>
        <button type="button" onClick={abrirFormulario}>
          <PackagePlus size={16} aria-hidden="true" />
          Registrar producción
        </button>
      </header>

      {confirmacion && (
        <div className="confirmacion" role="status">
          <div>
            <CheckCircle2 size={16} aria-hidden="true" />{' '}
            <strong>Producción {confirmacion.referencia} registrada.</strong>{' '}
            {confirmacion.lotes.length} lote(s) creados con{' '}
            {confirmacion.lotes
              .reduce((suma, l) => suma + Number(l.cantidad_inicial), 0)
              .toLocaleString('es-PE')}{' '}
            cajas en total.
          </div>
          <button
            type="button"
            className="boton-plano"
            onClick={() => setConfirmacion(null)}
            aria-label="Cerrar aviso"
          >
            <X size={15} aria-hidden="true" />
            Cerrar
          </button>
        </div>
      )}

      {confirmacionApertura && (
        <div className="confirmacion" role="status">
          <div>
            <Scissors size={16} aria-hidden="true" /> {confirmacionApertura}{' '}
            Ya puedes venderlas por unidad.
          </div>
          <button
            type="button"
            className="boton-plano"
            onClick={() => setConfirmacionApertura(null)}
            aria-label="Cerrar aviso"
          >
            <X size={15} aria-hidden="true" />
            Cerrar
          </button>
        </div>
      )}

      {corridaAbierta && (
        <div className="confirmacion" role="status">
          <div>
            <PackagePlus size={16} aria-hidden="true" />{' '}
            {corridaAbierta === 'SIN_CORRIDA' ? (
              <>Viendo los lotes que no vienen de una producción registrada.</>
            ) : (
              <>
                Viendo los {filas.length} producto(s) de la producción{' '}
                <strong>{corridaAbierta}</strong>.
              </>
            )}
          </div>
          <button
            type="button"
            className="boton-plano"
            onClick={() => setCorridaAbierta(null)}
          >
            <X size={15} aria-hidden="true" />
            Ver todos los lotes
          </button>
        </div>
      )}

      <div className="filtros">
        <BuscadorGenerico<Producto>
          items={listaProductos}
          valor={productoFiltroElegido}
          onElegir={(p) => setFiltroProducto(p.id)}
          onLimpiar={() => setFiltroProducto(0)}
          clave={(p) => p.id}
          filtrar={filtrarProducto}
          renderSugerencia={sugerenciaProducto}
          placeholder="Filtrar por producto…"
          mensajeVacio="Ningún producto coincide."
          cargando={productos.isLoading}
        />

        <select
          value={corridaAbierta ?? ''}
          onChange={(e) => setCorridaAbierta(e.target.value || null)}
          aria-label="Filtrar por producción"
        >
          <option value="">Todas las producciones</option>
          {corridas.map((c) => (
            <option key={c.referencia} value={c.referencia}>
              {c.referencia} · {fechaCorta(c.fecha)} · {c.productos} producto(s),{' '}
              {c.cajas.toLocaleString('es-PE')} cajas
            </option>
          ))}
          {haySinCorrida && <option value="SIN_CORRIDA">Sin producción registrada</option>}
        </select>

        <label className="interruptor">
          <input
            type="checkbox"
            checked={soloAbiertas}
            onChange={(e) => setSoloAbiertas(e.target.checked)}
          />
          Solo lotes con cajas abiertas
          {lotesAbiertos > 0 && <span className="pastilla-abierta">{lotesAbiertos}</span>}
        </label>
      </div>

      {lotes.isLoading && <SkeletonTabla filas={8} columnas={9} />}

      {lotes.isError && (
        <p className="aviso-error" role="alert">
          No se pudieron cargar los lotes. {mensajeDeError(lotes.error)}
        </p>
      )}

      {lotes.isSuccess && (
        <div className="tabla-envoltorio">
          <table>
            <thead>
              <tr>
                <th>Producto</th>
                <th>Lote</th>
                <th>Producción</th>
                <th className="derecha">Producido (cajas)</th>
                <th className="derecha">Cajas cerradas</th>
                <th className="derecha">Unidades sueltas</th>
                <th>Producido el</th>
                <th>Vencimiento</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {filas.map((l) => {
                const estado = estadoVencimiento(l.dias_para_vencer)
                // Agotado solo si no quedan ni cajas ni unidades sueltas.
                const agotado = Number(l.existencia) <= 0 && l.unidades_sueltas <= 0
                const sinCajas = Number(l.existencia) <= 0
                return (
                  <tr key={l.id} className={agotado ? 'fila-atenuada' : undefined}>
                    <td className="celda-titulo">
                      <div className="celda-codigo-barras">{l.codigo_sku}</div>
                      {l.producto}
                    </td>
                    <td className="mono" data-label="Lote">
                      {l.codigo_lote}
                    </td>
                    {/* Agrupa visualmente los lotes de una misma jornada. */}
                    <td className="mono" data-label="Producción">
                      {l.referencia_produccion ? (
                        <button
                          type="button"
                          className="enlace-corrida"
                          onClick={() =>
                            setCorridaAbierta(
                              corridaAbierta === l.referencia_produccion
                                ? null
                                : l.referencia_produccion,
                            )
                          }
                          title="Ver solo los productos de esta producción"
                        >
                          {l.referencia_produccion}
                          <ChevronDown size={13} aria-hidden="true" />
                        </button>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td className="derecha" data-label="Producido (cajas)">
                      {numero(l.cantidad_inicial)}
                    </td>
                    <td className="derecha" data-label="Cajas cerradas">
                      {sinCajas ? <span className="vacio">0</span> : `${numero(l.existencia)} caj`}
                    </td>
                    {/* Solo hay unidades si alguien abrió una caja de este lote. */}
                    <td
                      className={l.unidades_sueltas > 0 ? 'derecha' : 'derecha muted'}
                      data-label="Unidades sueltas"
                    >
                      {l.unidades_sueltas > 0 ? (
                        <span className="pastilla-abierta">
                          {l.unidades_sueltas.toLocaleString('es-PE')} und
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td data-label="Producido el">{fechaCorta(l.fecha_produccion)}</td>
                    <td data-label="Vencimiento">
                      {fechaCorta(l.fecha_vencimiento)}
                      {estado.tono && (
                        <span className={`pastilla-vencimiento ${estado.tono}`}>
                          {estado.texto}
                        </span>
                      )}
                    </td>
                    <td className="acciones">
                      {!sinCajas && (
                        <button
                          type="button"
                          className="boton-plano"
                          onClick={() => {
                            setErrorApertura(null)
                            setCajasAAbrir('1')
                            setAbriendo(l)
                          }}
                        >
                          <Scissors size={15} aria-hidden="true" />
                          Abrir caja
                        </button>
                      )}
                      {esAdmin && (
                        <button
                          type="button"
                          className="boton-plano"
                          onClick={() => {
                            setErrorCorreccion(null)
                            setCajasProducidas(l.cantidad_inicial)
                            setCorrigiendo(l)
                          }}
                        >
                          <Pencil size={15} aria-hidden="true" />
                          Corregir
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}

              {filas.length === 0 && (
                <tr>
                  <td colSpan={9} className="vacio">
                    <EstadoVacio
                      icono={soloAbiertas ? Scissors : PackagePlus}
                      titulo={
                        soloAbiertas
                          ? 'Ningún lote tiene cajas abiertas'
                          : 'Todavía no hay lotes'
                      }
                      detalle={
                        soloAbiertas
                          ? 'Usa «Abrir caja» en cualquier lote para convertir una caja en unidades sueltas y poder venderlas de a una.'
                          : 'Un lote se crea registrando una producción: el stock aparece aquí con su fecha de vencimiento.'
                      }
                      accion={
                        soloAbiertas ? (
                          <button
                            type="button"
                            className="boton-plano"
                            onClick={() => setSoloAbiertas(false)}
                          >
                            Ver todos los lotes
                          </button>
                        ) : (
                          <button type="button" onClick={abrirFormulario}>
                            <PackagePlus size={16} aria-hidden="true" />
                            Crear el primer lote
                          </button>
                        )
                      }
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {abierto && (
        <div
          className="modal-fondo"
          role="dialog"
          aria-modal="true"
          aria-label="Nuevo lote de producción"
        >
          <form className="modal modal--ancho" onSubmit={enviar} noValidate>
            <h2>Registrar producción</h2>
            <p className="subtitulo-modal">
              Agrega todos los productos de la jornada. El sistema crea un lote por producto
              —cada uno vence distinto— y los agrupa bajo una misma referencia.
            </p>

            {error && (
              <p className="aviso-error" role="alert">
                {error}
              </p>
            )}

            <div className="rejilla">
              <label className="campo">
                Almacén de entrada
                <select
                  value={cabecera.ubicacion_id}
                  onChange={(e) =>
                    setCabecera((c) => ({ ...c, ubicacion_id: Number(e.target.value) }))
                  }
                >
                  <option value={0}>Selecciona…</option>
                  {almacenes.data?.map((a) => (
                    <option key={a.id} value={a.ubicacion_id ?? 0}>
                      {a.nombre}
                    </option>
                  ))}
                </select>
              </label>

              <label className="campo">
                Fecha de producción
                <input
                  type="date"
                  value={cabecera.fecha_produccion}
                  max={hoyISO()}
                  onChange={(e) =>
                    setCabecera((c) => ({ ...c, fecha_produccion: e.target.value }))
                  }
                />
              </label>
            </div>

            <h3 className="titulo-panel">Productos producidos</h3>
            <div className="lineas-venta">
              {lineas.map((linea, i) => (
                <div key={i} className="linea-produccion">
                  <div className="linea-venta-producto">
                    <BuscadorProducto
                      productos={listaProductos}
                      valor={linea.producto}
                      onElegir={(p) => elegirProducto(i, p)}
                      onLimpiar={() => vaciarLinea(i)}
                      idEscaner={`lector-produccion-${i}`}
                      etiqueta={`Producto ${i + 1}`}
                      cargando={productos.isLoading}
                    />
                  </div>

                  <label className="campo linea-produccion-cajas">
                    Cajas producidas
                    <input
                      type="number"
                      step="1"
                      min="0"
                      inputMode="numeric"
                      placeholder="Ej. 120"
                      value={linea.cantidad}
                      onChange={(e) => actualizarLinea(i, { cantidad: e.target.value })}
                    />
                    {linea.producto?.unidades_por_caja && (
                      <small className="pista">
                        {equivalenciaEnUnidades(
                          linea.cantidad,
                          linea.producto.unidades_por_caja,
                        ) ?? `Cada caja trae ${linea.producto.unidades_por_caja} unidades.`}
                      </small>
                    )}
                  </label>

                  <label className="campo linea-produccion-vence">
                    Vence el
                    <input
                      type="date"
                      value={linea.fechaVencimiento}
                      onChange={(e) =>
                        actualizarLinea(i, { fechaVencimiento: e.target.value })
                      }
                    />
                    <small className="pista">Vacío solo si no vence.</small>
                  </label>

                  <button
                    type="button"
                    className="boton-plano peligro linea-venta-quitar"
                    onClick={() => quitarLinea(i)}
                    aria-label={
                      lineas.length === 1 ? 'Limpiar la línea' : `Quitar la línea ${i + 1}`
                    }
                  >
                    <Trash2 size={15} aria-hidden="true" />
                    {lineas.length === 1 ? 'Limpiar' : 'Quitar'}
                  </button>
                </div>
              ))}
            </div>

            <div className="pie-venta">
              <button type="button" className="boton-plano" onClick={agregarLinea}>
                <Plus size={16} aria-hidden="true" />
                Añadir producto
              </button>
              <div className="total-venta">
                Total <strong>{totalCajas.toLocaleString('es-PE')} cajas</strong>
                <span className="pista"> en {lineas.length} producto(s)</span>
              </div>
            </div>

            <label className="campo ancho">
              Observación (opcional)
              <input
                type="text"
                value={cabecera.observacion}
                onChange={(e) => setCabecera((c) => ({ ...c, observacion: e.target.value }))}
                placeholder="Turno, línea de producción, responsable…"
              />
            </label>

            <p className="nota-modal ancho">
              Al guardar se crean los lotes y sus entradas en el kardex. El kardex no se puede
              editar después: una corrección se registra como movimiento de ajuste.
            </p>

            <div className="modal-acciones">
              <button type="button" className="boton-plano" onClick={() => setAbierto(false)}>
                Cancelar
              </button>
              <button type="submit" disabled={crear.isPending}>
                {crear.isPending ? 'Guardando…' : 'Crear lote'}
              </button>
            </div>
          </form>
        </div>
      )}

      {abriendo && (
        <div className="modal-fondo" role="dialog" aria-modal="true" aria-label="Abrir caja">
          <div className="modal">
            <h2>
              <Scissors size={20} aria-hidden="true" /> Abrir caja
            </h2>
            <p>
              De <strong>{abriendo.producto}</strong> (lote {abriendo.codigo_lote}). La caja
              deja de contarse como cerrada y sus unidades quedan disponibles para vender
              sueltas, conservando la fecha de vencimiento del lote.
            </p>

            {errorApertura && (
              <p className="aviso-error" role="alert">
                {errorApertura}
              </p>
            )}

            <div className="rejilla">
              <label className="campo">
                Cajas a abrir
                <input
                  type="number"
                  min="1"
                  step="1"
                  inputMode="numeric"
                  value={cajasAAbrir}
                  autoFocus
                  onChange={(e) => setCajasAAbrir(e.target.value)}
                />
                <small className="pista">
                  Quedan {numero(abriendo.existencia)} cajas en este lote.
                </small>
              </label>
            </div>

            <div className="modal-acciones">
              <button type="button" className="boton-plano" onClick={() => setAbriendo(null)}>
                Cancelar
              </button>
              <button
                type="button"
                disabled={abrir.isPending}
                onClick={() => {
                  const cajas = Number(cajasAAbrir)
                  if (!Number.isInteger(cajas) || cajas <= 0) {
                    setErrorApertura('Indica un número entero de cajas, mayor que cero.')
                    return
                  }
                  abrir.mutate({ loteId: abriendo.id, cajas })
                }}
              >
                <Scissors size={16} aria-hidden="true" />
                {abrir.isPending ? 'Abriendo…' : 'Abrir'}
              </button>
            </div>
          </div>
        </div>
      )}

      {corrigiendo && (
        <div
          className="modal-fondo"
          role="dialog"
          aria-modal="true"
          aria-label="Corregir cajas producidas"
        >
          <form className="modal" onSubmit={guardarCorreccion} noValidate>
            <h2>
              <Pencil size={20} aria-hidden="true" /> Corregir producción
            </h2>
            <p>
              Lote <span className="mono">{corrigiendo.codigo_lote}</span> de{' '}
              <strong>{corrigiendo.producto}</strong>.
            </p>

            {errorCorreccion && (
              <p className="aviso-error" role="alert">
                {errorCorreccion}
              </p>
            )}

            <div className="rejilla">
              <label className="campo">
                Cajas producidas
                <input
                  type="number"
                  min="0"
                  step="1"
                  inputMode="numeric"
                  value={cajasProducidas}
                  autoFocus
                  onChange={(e) => setCajasProducidas(e.target.value)}
                />
                <small className="pista">
                  Ahora dice {numero(corrigiendo.cantidad_inicial)} producidas y quedan{' '}
                  {numero(corrigiendo.existencia)} en almacén.
                </small>
              </label>
            </div>

            {/* La diferencia se aplica también al almacén: si no, el lote y el
                stock contarían cosas distintas. */}
            <p className="nota-modal atencion">
              La diferencia se suma o se resta de la existencia de este lote, sin
              movimiento de kardex. No se puede bajar por debajo de lo que ya se
              vendió.
            </p>

            <div className="modal-acciones">
              <button
                type="button"
                className="boton-plano"
                onClick={() => setCorrigiendo(null)}
              >
                Cancelar
              </button>
              <button type="submit" disabled={corregir.isPending}>
                {corregir.isPending ? 'Guardando…' : 'Guardar'}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  )
}
