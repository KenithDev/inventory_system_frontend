/** Movimientos — RF03 */
import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import {
  listarMovimientosApi,
  type OrdenMovimientos,
  listarCatalogoProductosApi,
  listarTiposMovimientoApi,
  listarAlmacenesApi,
  listarLotesApi,
  registrarMovimientoApi,
  registrarSalidaFefoApi,
  type Movimiento,
  type MovimientoNuevo,
  type Producto,
} from '../api/client'
import { db } from '../db/dexie'
import { flushQueue } from '../sync/queue'
import { useAuthStore } from '../store/auth'
import { SkeletonTabla } from '../components/Skeleton'
import RequiereConexion, { useSinConexion } from '../components/RequiereConexion'
import BuscadorGenerico from '../components/BuscadorGenerico'
import { ArrowLeftRight, Plus } from 'lucide-react'

const TAMANO_PAGINA = 15

/** Valor de `lote_id` que marca «Automático (FEFO)»: no es un id real. */
const LOTE_AUTOMATICO_FEFO = -1

const FORM_VACIO = {
  producto_id: 0,
  ubicacion_id: 0,
  tipo_movimiento_id: 0,
  cantidad: '',
  documento_ref: '',
  observacion: '',
  lote_id: 0,
}

type Formulario = typeof FORM_VACIO
type Errores = Partial<Record<keyof Formulario, string>>

function validar(f: Formulario, requiereLote: boolean): Errores {
  const e: Errores = {}
  if (!f.producto_id) e.producto_id = 'Elige un producto.'
  if (!f.tipo_movimiento_id) e.tipo_movimiento_id = 'Elige el tipo de movimiento.'
  if (!f.ubicacion_id) e.ubicacion_id = 'Elige la ubicación.'
  if (requiereLote && !f.lote_id) e.lote_id = 'Elige un lote.'

  const cantidad = Number(f.cantidad)
  if (f.cantidad === '' || Number.isNaN(cantidad)) {
    e.cantidad = 'Indica la cantidad.'
  } else if (cantidad <= 0) {
    e.cantidad = 'Debe ser mayor que cero.'
  }
  return e
}

function fechaCorta(iso: string | null): string {
  if (!iso) return 'sin vencimiento'
  const [anio, mes, dia] = iso.split('-')
  return `vence ${dia}/${mes}/${anio}`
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
  return 'No se pudo registrar el movimiento.'
}

/** Guarda el movimiento en la cola local (RF07) y dispara un intento de envío */
async function guardarPendiente(datos: MovimientoNuevo & { uuid_operacion: string }): Promise<void> {
  await db.movimientosPendientes.add({
    uuid_operacion: datos.uuid_operacion,
    producto_id: datos.producto_id,
    ubicacion_id: datos.ubicacion_id,
    tipo_movimiento_id: datos.tipo_movimiento_id,
    cantidad: datos.cantidad,
    documento_ref: datos.documento_ref ?? null,
    observacion: datos.observacion ?? null,
    lote_id: datos.lote_id ?? null,
    estado: 'PENDIENTE',
    intentos: 0,
    creado_en: new Date().toISOString(),
    proximo_intento_en: null,
    ultimo_error: null,
  })
  void flushQueue()
}

const soles = (n: number) =>
  n.toLocaleString('es-PE', { style: 'currency', currency: 'PEN' })

function fechaLegible(iso: string): string {
  const d = new Date(iso)
  return d.toLocaleString('es-PE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/** Un movimiento mueve cajas O unidades sueltas, nunca las dos: se muestra
 *  la que no es cero, con su medida escrita para que no haya duda. */
function cantidadConSigno(m: Movimiento): string {
  const signo = m.naturaleza === '+' ? '+' : '−'
  const cajas = Number(m.cantidad)
  if (cajas === 0 && m.unidades > 0) {
    return `${signo}${m.unidades.toLocaleString('es-PE')} und`
  }
  return `${signo}${cajas.toLocaleString('es-PE')} caj`
}

/** El importe es cantidad × precio, y la cantidad depende de la medida. */
function importeDe(m: Movimiento): number {
  const cajas = Number(m.cantidad)
  const movidas = cajas === 0 && m.unidades > 0 ? m.unidades : cajas
  return movidas * Number(m.costo_unitario)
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

export default function Movimientos() {
  const queryClient = useQueryClient()
  const rol = useAuthStore((s) => s.usuario?.rol)
  const sinConexion = useSinConexion()
  const [orden, setOrden] = useState<OrdenMovimientos>('registro')
  const puedeRegistrar = rol === 'administrador' || rol === 'almacen'

  const [pagina, setPagina] = useState(1)
  const [productoFiltro, setProductoFiltro] = useState(0)
  const [tipoFiltro, setTipoFiltro] = useState(0)
  const [desde, setDesde] = useState('')
  const [hasta, setHasta] = useState('')

  const [abierto, setAbierto] = useState(false)
  const [form, setForm] = useState<Formulario>(FORM_VACIO)
  const [errores, setErrores] = useState<Errores>({})
  const [errorServidor, setErrorServidor] = useState<string | null>(null)
  const [confirmacion, setConfirmacion] = useState<Movimiento | null>(null)
  const [avisoOffline, setAvisoOffline] = useState<string | null>(null)

  const location = useLocation()
  useEffect(() => {
    const productoId = (location.state as { producto_id?: number } | null)?.producto_id
    if (productoId && puedeRegistrar) {
      setForm((f) => ({ ...f, producto_id: productoId }))
      setErrores({})
      setErrorServidor(null)
      setAbierto(true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const filtros = useMemo(
    () => ({
      pagina,
      tamano: TAMANO_PAGINA,
      orden,
      ...(productoFiltro ? { producto_id: productoFiltro } : {}),
      ...(tipoFiltro ? { tipo_movimiento_id: tipoFiltro } : {}),
      ...(desde ? { desde: new Date(`${desde}T00:00:00`).toISOString() } : {}),
      ...(hasta ? { hasta: new Date(`${hasta}T23:59:59`).toISOString() } : {}),
    }),
    [pagina, orden, productoFiltro, tipoFiltro, desde, hasta],
  )

  const movimientos = useQuery({
    queryKey: ['movimientos', filtros],
    queryFn: () => listarMovimientosApi(filtros),
    placeholderData: (previo) => previo,
  })

  const productos = useQuery({
    queryKey: ['productos', 'catalogo'],
    queryFn: listarCatalogoProductosApi,
  })
  const tipos = useQuery({ queryKey: ['tipos-movimiento'], queryFn: listarTiposMovimientoApi })
  const almacenes = useQuery({ queryKey: ['almacenes'], queryFn: listarAlmacenesApi })

  const productoElegido = productos.data?.find((p) => p.id === form.producto_id)
  const productoFiltroElegido = productos.data?.find((p) => p.id === productoFiltro) ?? null
  const requiereLote = productoElegido?.requiere_lote ?? false
  const tipoElegido = tipos.data?.find((t) => t.id === form.tipo_movimiento_id)
  const esSalida = tipoElegido ? !tipoElegido.es_entrada : false

  const lotes = useQuery({
    queryKey: ['lotes', form.producto_id],
    queryFn: () => listarLotesApi(form.producto_id),
    enabled: requiereLote && form.producto_id > 0,
  })

  const registrar = useMutation({
    mutationFn: registrarMovimientoApi,
    onSuccess: (movimiento) => {
      setConfirmacion(movimiento)
      setAbierto(false)
      setForm(FORM_VACIO)
      queryClient.invalidateQueries({ queryKey: ['movimientos'] })
      queryClient.invalidateQueries({ queryKey: ['stock'] })
      queryClient.invalidateQueries({ queryKey: ['lotes'] })
    },
    onError: async (e, enviados) => {
      if (isAxiosError(e) && !e.response && enviados.uuid_operacion) {
        await guardarPendiente({ ...enviados, uuid_operacion: enviados.uuid_operacion })
        setAbierto(false)
        setForm(FORM_VACIO)
        setAvisoOffline(
          'Sin conexión: el movimiento quedó en cola. El inventario todavía NO se descontó.',
        )
        return
      }
      setErrorServidor(mensajeDeError(e))
    },
  })

  const registrarFefo = useMutation({
    mutationFn: registrarSalidaFefoApi,
    onSuccess: (movimientos) => {
      setConfirmacion(movimientos[0] ?? null)
      setAbierto(false)
      setForm(FORM_VACIO)
      queryClient.invalidateQueries({ queryKey: ['movimientos'] })
      queryClient.invalidateQueries({ queryKey: ['stock'] })
      queryClient.invalidateQueries({ queryKey: ['lotes'] })
    },
    onError: (e) => setErrorServidor(mensajeDeError(e)),
  })

  function campo<K extends keyof Formulario>(clave: K, valor: Formulario[K]) {
    setForm((f) => ({ ...f, [clave]: valor }))
    setErrores((e) => ({ ...e, [clave]: undefined }))
  }

  function elegirProducto(id: number) {
    setForm((f) => ({ ...f, producto_id: id, lote_id: 0 }))
    setErrores((e) => ({ ...e, producto_id: undefined, lote_id: undefined }))
  }

  function elegirTipoMovimiento(id: number) {
    setForm((f) => ({ ...f, tipo_movimiento_id: id, lote_id: 0 }))
    setErrores((e) => ({ ...e, tipo_movimiento_id: undefined, lote_id: undefined }))
  }

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault()
    setErrorServidor(null)

    const fallos = validar(form, requiereLote)
    setErrores(fallos)
    if (Object.keys(fallos).length) return

    const fefo = requiereLote && esSalida && form.lote_id === LOTE_AUTOMATICO_FEFO

    if (fefo) {
      if (!navigator.onLine) {
        setErrorServidor('La salida automática por lote (FEFO) exige conexión: elige un lote a mano o inténtalo cuando vuelva la señal.')
        return
      }
      registrarFefo.mutate({
        producto_id: form.producto_id,
        ubicacion_id: form.ubicacion_id,
        tipo_movimiento_id: form.tipo_movimiento_id,
        cantidad: form.cantidad,
        documento_ref: form.documento_ref.trim() || null,
        observacion: form.observacion.trim() || null,
      })
      return
    }

    const datos: MovimientoNuevo = {
      producto_id: form.producto_id,
      ubicacion_id: form.ubicacion_id,
      tipo_movimiento_id: form.tipo_movimiento_id,
      cantidad: form.cantidad,
      documento_ref: form.documento_ref.trim() || null,
      observacion: form.observacion.trim() || null,
      uuid_operacion: crypto.randomUUID(),
      lote_id: requiereLote ? form.lote_id : null,
    }

    if (!navigator.onLine) {
      await guardarPendiente({ ...datos, uuid_operacion: datos.uuid_operacion! })
      setAbierto(false)
      setForm(FORM_VACIO)
      setAvisoOffline('Guardado sin conexión: se enviará automáticamente al reconectar.')
      return
    }

    registrar.mutate(datos)
  }

  function abrir() {
    setForm(FORM_VACIO)
    setErrores({})
    setErrorServidor(null)
    setConfirmacion(null)
    setAvisoOffline(null)
    setAbierto(true)
  }

  const datos = movimientos.data
  const hayFiltros = Boolean(productoFiltro || tipoFiltro || desde || hasta)

  return (
    <section className="pantalla">
      <header className="pantalla-cabecera pantalla-cabecera-fila">
        <div>
          <h1>
            <ArrowLeftRight size={24} aria-hidden="true" /> Movimientos
          </h1>
          <p>Entradas y salidas del almacén, con el detalle del kardex.</p>
        </div>
        {puedeRegistrar && (
          <button type="button" onClick={abrir}>
            <Plus size={16} aria-hidden="true" />
            Registrar movimiento
          </button>
        )}
      </header>

      {confirmacion && (
        <div className="confirmacion" role="status">
          <div>
            <strong>Movimiento registrado.</strong>{' '}
            {confirmacion.tipo} de {Number(confirmacion.cantidad).toLocaleString('es-PE')} en{' '}
            {confirmacion.codigo_sku} · {confirmacion.ubicacion}.
            {confirmacion.saldo_posterior !== null && (
              <>
                {' '}
                Existencia actual:{' '}
                <strong>{Number(confirmacion.saldo_posterior).toLocaleString('es-PE')}</strong>.
              </>
            )}
          </div>
          <button
            type="button"
            className="boton-plano"
            onClick={() => setConfirmacion(null)}
            aria-label="Cerrar confirmación"
          >
            Cerrar
          </button>
        </div>
      )}

      {avisoOffline && (
        <div className="confirmacion aviso" role="status">
          <div>
            {avisoOffline}{' '}
            <Link to="/pendientes" className="enlace-panel">
              Ver pendientes
            </Link>
          </div>
          <button
            type="button"
            className="boton-plano"
            onClick={() => setAvisoOffline(null)}
            aria-label="Cerrar aviso"
          >
            Cerrar
          </button>
        </div>
      )}

      <div className="filtros">
        <BuscadorGenerico<Producto>
          items={productos.data ?? []}
          valor={productoFiltroElegido}
          onElegir={(p) => {
            setProductoFiltro(p.id)
            setPagina(1)
          }}
          onLimpiar={() => {
            setProductoFiltro(0)
            setPagina(1)
          }}
          clave={(p) => p.id}
          filtrar={filtrarProducto}
          renderSugerencia={sugerenciaProducto}
          placeholder="Filtrar por producto…"
          mensajeVacio="Ningún producto coincide."
          cargando={productos.isLoading}
        />

        <select
          value={tipoFiltro}
          onChange={(e) => {
            setTipoFiltro(Number(e.target.value))
            setPagina(1)
          }}
          aria-label="Filtrar por tipo de movimiento"
        >
          <option value={0}>Todos los tipos</option>
          {tipos.data?.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nombre}
            </option>
          ))}
        </select>

        <label className="filtro-fecha">
          Desde
          <input
            type="date"
            value={desde}
            onChange={(e) => {
              setDesde(e.target.value)
              setPagina(1)
            }}
          />
        </label>

        <label className="filtro-fecha">
          Hasta
          <input
            type="date"
            value={hasta}
            onChange={(e) => {
              setHasta(e.target.value)
              setPagina(1)
            }}
          />
        </label>

        {/* Una venta de julio importada hoy ocurrió hace semanas pero se
            registró hace un minuto: cuál va primero depende de qué se busque. */}
        <select
          value={orden}
          onChange={(e) => {
            setOrden(e.target.value as OrdenMovimientos)
            setPagina(1)
          }}
          aria-label="Ordenar por"
        >
          <option value="registro">Lo último registrado primero</option>
          <option value="movimiento">Por fecha del movimiento</option>
        </select>

        {hayFiltros && (
          <button
            type="button"
            className="boton-plano"
            onClick={() => {
              setProductoFiltro(0)
              setTipoFiltro(0)
              setDesde('')
              setHasta('')
              setPagina(1)
            }}
          >
            Limpiar
          </button>
        )}
      </div>

      {sinConexion && (
        <RequiereConexion
          que="El kardex"
          onReintentar={() => void movimientos.refetch()}
        />
      )}

      {!sinConexion && movimientos.isLoading && <SkeletonTabla filas={8} columnas={6} />}

      {!sinConexion && movimientos.isError && (
        <p className="aviso-error" role="alert">
          No se pudo cargar el kardex. {mensajeDeError(movimientos.error)}
        </p>
      )}

      {!sinConexion && datos && (
        <>
          <div className="tabla-envoltorio">
            <table>
              <thead>
                <tr>
                  <th>Fecha del movimiento</th>
                  <th>Registrado</th>
                  <th>SKU</th>
                  <th>Tipo</th>
                  <th>Almacén</th>
                  <th className="derecha">Cantidad</th>
                  <th className="derecha">Importe</th>
                  <th className="derecha">Saldo en cajas</th>
                  <th>Registró</th>
                </tr>
              </thead>
              <tbody>
                {datos.items.map((m) => (
                  <tr key={m.id}>
                    <td className="nowrap">{fechaLegible(m.fecha_movimiento)}</td>
                    {/* Cuándo entró al sistema. En lo importado del Excel no
                        coincide con la fecha de la venta, y esa diferencia es
                        justamente la trazabilidad de la carga. */}
                    <td className="nowrap celda-secundaria" data-label="Registrado">
                      {fechaLegible(m.registrado_en)}
                    </td>
                    <td className="mono" data-label="SKU">{m.codigo_sku}</td>
                    <td data-label="Tipo">{m.tipo}</td>
                    <td data-label="Almacén">{m.almacen}</td>
                    <td
                      className={
                        m.naturaleza === '+' ? 'derecha entrada' : 'derecha salida'
                      }
                      data-label="Cantidad"
                    >
                      {cantidadConSigno(m)}
                    </td>
                    {/* El importe no viene calculado del servidor: es
                        cantidad × precio unitario, y solo existe en ventas.
                        Producción y aperturas mueven stock sin valor de
                        venta, por eso muestran «—». */}
                    <td className="derecha" data-label="Importe">
                      {m.costo_unitario === null ? '—' : soles(importeDe(m))}
                    </td>
                    <td className="derecha" data-label="Saldo en cajas">
                      {m.saldo_posterior === null
                        ? '—'
                        : Number(m.saldo_posterior).toLocaleString('es-PE')}
                    </td>
                    <td data-label="Registró">{m.usuario}</td>
                  </tr>
                ))}

                {datos.items.length === 0 && (
                  <tr>
                    <td colSpan={8} className="vacio">
                      {hayFiltros
                        ? 'Ningún movimiento coincide con los filtros.'
                        : 'Todavía no hay movimientos registrados.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="paginacion">
            <span>
              {datos.total} {datos.total === 1 ? 'movimiento' : 'movimientos'}
              {datos.paginas > 1 && ` · página ${datos.pagina} de ${datos.paginas}`}
            </span>
            {datos.paginas > 1 && (
              <div className="paginacion-botones">
                <button
                  type="button"
                  className="boton-plano"
                  onClick={() => setPagina((p) => p - 1)}
                  disabled={datos.pagina <= 1}
                >
                  Anterior
                </button>
                <button
                  type="button"
                  className="boton-plano"
                  onClick={() => setPagina((p) => p + 1)}
                  disabled={datos.pagina >= datos.paginas}
                >
                  Siguiente
                </button>
              </div>
            )}
          </div>
        </>
      )}

      {abierto && (
        <div className="modal-fondo" role="dialog" aria-modal="true" aria-label="Nuevo movimiento">
          <form className="modal" onSubmit={enviar} noValidate>
            <h2>Registrar movimiento</h2>

            {errorServidor && (
              <p className="aviso-error" role="alert">
                {errorServidor}
              </p>
            )}

            <div className="rejilla">
              <BuscadorGenerico<Producto>
                items={productos.data ?? []}
                valor={productoElegido ?? null}
                onElegir={(p) => elegirProducto(p.id)}
                onLimpiar={() => elegirProducto(0)}
                clave={(p) => p.id}
                filtrar={filtrarProducto}
                renderSugerencia={sugerenciaProducto}
                etiqueta="Producto"
                placeholder="Busca por SKU, nombre o marca…"
                mensajeVacio="Ningún producto coincide."
                cargando={productos.isLoading}
                error={errores.producto_id}
              />

              <label className={errores.tipo_movimiento_id ? 'campo con-error' : 'campo'}>
                Tipo de movimiento
                <select
                  value={form.tipo_movimiento_id}
                  onChange={(e) => elegirTipoMovimiento(Number(e.target.value))}
                >
                  <option value={0}>Selecciona…</option>
                  {tipos.data?.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.nombre}
                    </option>
                  ))}
                </select>
                {errores.tipo_movimiento_id && <small>{errores.tipo_movimiento_id}</small>}
              </label>

              {requiereLote && (
                <label className={errores.lote_id ? 'campo con-error ancho' : 'campo ancho'}>
                  Lote
                  <select
                    value={form.lote_id}
                    onChange={(e) => campo('lote_id', Number(e.target.value))}
                    disabled={!form.producto_id}
                  >
                    <option value={0}>Selecciona…</option>
                    {esSalida && (
                      <option value={LOTE_AUTOMATICO_FEFO}>
                        Automático (FEFO) — descuenta el lote que vence primero
                      </option>
                    )}
                    {lotes.data?.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.codigo_lote} — {fechaCorta(l.fecha_vencimiento)} —{' '}
                        {Number(l.existencia).toLocaleString('es-PE')} caj
                      </option>
                    ))}
                  </select>
                  {errores.lote_id ? (
                    <small>{errores.lote_id}</small>
                  ) : (
                    <small className="pista">
                      Este producto se rastrea por lote (vencimientos FEFO).
                      {lotes.isSuccess && lotes.data.length === 0 && form.producto_id
                        ? ' No hay lotes con existencia para este producto.'
                        : ''}
                    </small>
                  )}
                </label>
              )}

              <label className={errores.ubicacion_id ? 'campo con-error' : 'campo'}>
                Ubicación
                <select
                  value={form.ubicacion_id}
                  onChange={(e) => campo('ubicacion_id', Number(e.target.value))}
                >
                  <option value={0}>Selecciona…</option>
                  {almacenes.data?.map((a) => (
                    <option key={a.id} value={a.ubicacion_id ?? 0}>
                      {a.nombre}
                    </option>
                  ))}
                </select>
                {errores.ubicacion_id && <small>{errores.ubicacion_id}</small>}
              </label>

              <label className={errores.cantidad ? 'campo con-error' : 'campo'}>
                Cantidad
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.cantidad}
                  onChange={(e) => campo('cantidad', e.target.value)}
                />
                {errores.cantidad ? (
                  <small>{errores.cantidad}</small>
                ) : (
                  <small className="pista">
                    {tipoElegido
                      ? tipoElegido.es_entrada
                        ? 'Este tipo SUMA al inventario.'
                        : 'Este tipo RESTA del inventario.'
                      : 'Siempre positiva: el tipo decide si suma o resta.'}
                  </small>
                )}
              </label>

              <label className="campo">
                Documento de referencia
                <input
                  value={form.documento_ref}
                  onChange={(e) => campo('documento_ref', e.target.value)}
                  placeholder="GR-00123"
                />
              </label>

              <label className="campo ancho">
                Observación
                <input
                  value={form.observacion}
                  onChange={(e) => campo('observacion', e.target.value)}
                  placeholder="Opcional"
                />
              </label>
            </div>

            <p className="nota-modal">
              El kardex no se puede modificar después. Si te equivocas, registra un movimiento
              de ajuste.
            </p>

            <div className="modal-acciones">
              <button type="button" className="boton-plano" onClick={() => setAbierto(false)}>
                Cancelar
              </button>
              <button type="submit" disabled={registrar.isPending || registrarFefo.isPending}>
                {registrar.isPending || registrarFefo.isPending ? 'Registrando…' : 'Registrar'}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  )
}
