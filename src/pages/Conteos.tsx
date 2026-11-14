/** Conteos físicos — RF15 */
import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import {
  capturarDetalleConteoApi,
  cerrarConteoApi,
  crearConteoApi,
  exportarConteosApi,
  listarConteosApi,
  listarCatalogoProductosApi,
  listarAlmacenesApi,
  verConteoApi,
  type Conteo,
  type ConteoNuevo,
} from '../api/client'
import { SkeletonTabla } from '../components/Skeleton'
import ExportarRango from '../components/ExportarRango'
import { descargarExcel, type ColumnaExcel, type Referencias } from '../utils/excel'
import {
  COLUMNAS_INVENTARIO,
  HOJA_INVENTARIO,
  columnaInventario,
} from '../utils/inventarioSemanal'
import { ClipboardCheck, Plus } from 'lucide-react'

const TAMANO_PAGINA = 15

const HOJA_SEMANAL = 'semanal_ei'
const HOJA_DETALLE = 'detalle_conteos'

/** Suma una columna del detalle para la semana de esta fila. */
const sumaDeLaSemana = (clave: string) => (r: Referencias) =>
  `SUMIF(${r.columna(HOJA_DETALLE, 'semana')},${r.celda('semana')},` +
  `${r.columna(HOJA_DETALLE, clave)})`

/** Ficha EI: por semana, valor de la diferencia (S/) y valor del inventario.
 *  La diferencia de cajas y la de unidades van cada una en su columna; todo
 *  suma el detalle, para que se vea su origen. */
const COLUMNAS_SEMANAL: ColumnaExcel[] = [
  { clave: 'semana', tipo: 'texto', ancho: 25 },
  { clave: 'fecha_inicio', tipo: 'fecha', ancho: 13 },
  { clave: 'fecha_fin', tipo: 'fecha', ancho: 13 },
  { clave: 'conteos_cerrados', tipo: 'entero', ancho: 18 },
  {
    clave: 'valor_diferencia_cajas_soles',
    tipo: 'soles',
    ancho: 29,
    formula: sumaDeLaSemana('valor_diferencia_cajas_soles'),
  },
  {
    clave: 'valor_diferencia_unidades_soles',
    tipo: 'soles',
    ancho: 32,
    formula: sumaDeLaSemana('valor_diferencia_unidades_soles'),
  },
  {
    clave: 'valor_diferencia_soles',
    tipo: 'soles',
    ancho: 24,
    formula: (r) =>
      `${r.celda('valor_diferencia_cajas_soles')}+${r.celda('valor_diferencia_unidades_soles')}`,
  },
  {
    clave: 'valor_sistema_contado_soles',
    tipo: 'soles',
    ancho: 28,
    formula: sumaDeLaSemana('valor_sistema_soles'),
  },
  columnaInventario('inicio'),
  columnaInventario('fin'),
]

/** Cada producto de un conteo cerrado, como en la pantalla de Conteos: la
 *  diferencia en cajas junto a su precio por caja y su valor, y aparte lo
 *  mismo para las latas sueltas. Los montos son fórmulas sobre esas celdas. */
const COLUMNAS_DETALLE: ColumnaExcel[] = [
  { clave: 'semana', tipo: 'texto', ancho: 25 },
  { clave: 'fecha_cierre', tipo: 'fechaHoraSinSegundos', ancho: 17 },
  { clave: 'conteo_id', tipo: 'entero' },
  { clave: 'almacen', tipo: 'texto', ancho: 18 },
  { clave: 'ubicacion', tipo: 'texto' },
  { clave: 'codigo_sku', tipo: 'texto' },
  { clave: 'producto', tipo: 'texto', ancho: 32 },
  { clave: 'cajas_sistema', tipo: 'decimal' },
  { clave: 'cajas_fisicas', tipo: 'decimal' },
  { clave: 'diferencia_cajas', tipo: 'decimal', ancho: 17 },
  { clave: 'precio_por_caja', tipo: 'soles', ancho: 16 },
  {
    clave: 'valor_diferencia_cajas_soles',
    tipo: 'soles',
    ancho: 29,
    formula: (r) => `ABS(${r.celda('diferencia_cajas')})*${r.celda('precio_por_caja')}`,
  },
  { clave: 'unidades_sistema', tipo: 'entero', ancho: 17 },
  { clave: 'unidades_fisicas', tipo: 'entero', ancho: 17 },
  { clave: 'diferencia_unidades', tipo: 'entero', ancho: 20 },
  { clave: 'precio_por_unidad', tipo: 'soles', ancho: 18 },
  {
    clave: 'valor_diferencia_unidades_soles',
    tipo: 'soles',
    ancho: 32,
    formula: (r) => `ABS(${r.celda('diferencia_unidades')})*${r.celda('precio_por_unidad')}`,
  },
  {
    clave: 'valor_diferencia_soles',
    tipo: 'soles',
    ancho: 24,
    formula: (r) =>
      `${r.celda('valor_diferencia_cajas_soles')}+${r.celda('valor_diferencia_unidades_soles')}`,
  },
  {
    clave: 'valor_sistema_soles',
    tipo: 'soles',
    ancho: 20,
    formula: (r) =>
      `${r.celda('cajas_sistema')}*${r.celda('precio_por_caja')}` +
      `+${r.celda('unidades_sistema')}*${r.celda('precio_por_unidad')}`,
  },
]

async function exportarConteos(desde: string, hasta: string) {
  const datos = await exportarConteosApi({ desde: desde || undefined, hasta: hasta || undefined })
  const sufijo = desde || hasta ? `_${desde || 'inicio'}_a_${hasta || 'hoy'}` : ''
  await descargarExcel(`conteos_ei${sufijo}.xlsx`, [
    { nombre: HOJA_SEMANAL, columnas: COLUMNAS_SEMANAL, filas: datos.semanal },
    { nombre: HOJA_DETALLE, columnas: COLUMNAS_DETALLE, filas: datos.detalle },
    { nombre: HOJA_INVENTARIO, columnas: COLUMNAS_INVENTARIO, filas: datos.inventario },
  ])
}

const FORM_NUEVO_VACIO: ConteoNuevo = {
  ubicacion_id: 0,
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

function fechaLegible(iso: string): string {
  return new Date(iso).toLocaleString('es-PE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const numero = (n: string) => Number(n).toLocaleString('es-PE', { maximumFractionDigits: 2 })

function claseDiferencia(diferencia: string): string {
  const n = Number(diferencia)
  if (n > 0) return 'entrada'
  if (n < 0) return 'salida'
  return ''
}

export default function Conteos() {
  const queryClient = useQueryClient()

  // ── Lista ──
  const [pagina, setPagina] = useState(1)
  const [estadoFiltro, setEstadoFiltro] = useState<'' | 'ABIERTO' | 'CERRADO'>('ABIERTO')

  const [abiertoNuevo, setAbiertoNuevo] = useState(false)
  const [formNuevo, setFormNuevo] = useState<ConteoNuevo>(FORM_NUEVO_VACIO)
  const [fechaInicio, setFechaInicio] = useState('')
  const [errorNuevo, setErrorNuevo] = useState<string | null>(null)

  // ── Conteo seleccionado (captura) ──
  const [conteoId, setConteoId] = useState<number | null>(null)
  const [productoCaptura, setProductoCaptura] = useState(0)
  const [cantidadCaptura, setCantidadCaptura] = useState('')
  const [unidadesCaptura, setUnidadesCaptura] = useState('')
  const [errorCaptura, setErrorCaptura] = useState<string | null>(null)
  const [ultimaCaptura, setUltimaCaptura] = useState<{ producto: string; diferencia: string } | null>(
    null,
  )

  const [confirmandoCierre, setConfirmandoCierre] = useState(false)
  const [fechaCierre, setFechaCierre] = useState('')
  const [errorCierre, setErrorCierre] = useState<string | null>(null)
  const [resumenCierre, setResumenCierre] = useState<Conteo | null>(null)

  const filtros = useMemo(
    () => ({
      pagina,
      tamano: TAMANO_PAGINA,
      ...(estadoFiltro ? { estado: estadoFiltro } : {}),
    }),
    [pagina, estadoFiltro],
  )

  const conteos = useQuery({
    queryKey: ['conteos', filtros],
    queryFn: () => listarConteosApi(filtros),
    placeholderData: (previo) => previo,
  })

  const almacenes = useQuery({ queryKey: ['almacenes'], queryFn: listarAlmacenesApi })
  const productos = useQuery({
    queryKey: ['productos', 'catalogo'],
    queryFn: listarCatalogoProductosApi,
  })

  const conteoActivo = useQuery({
    queryKey: ['conteo', conteoId],
    queryFn: () => verConteoApi(conteoId!),
    enabled: conteoId !== null,
  })

  function invalidarConteos() {
    queryClient.invalidateQueries({ queryKey: ['conteos'] })
  }

  const crear = useMutation({
    mutationFn: crearConteoApi,
    onSuccess: (conteo) => {
      invalidarConteos()
      setAbiertoNuevo(false)
      setConteoId(conteo.id)
    },
    onError: (e) => setErrorNuevo(mensajeDeError(e)),
  })

  const capturar = useMutation({
    mutationFn: (datos: {
      producto_id: number
      cantidad_fisica: string
      unidades_fisicas: number
    }) =>
      capturarDetalleConteoApi(conteoId!, datos),
    onSuccess: (detalle) => {
      queryClient.invalidateQueries({ queryKey: ['conteo', conteoId] })
      setProductoCaptura(0)
      setCantidadCaptura('')
      setUnidadesCaptura('')
      setUltimaCaptura({ producto: detalle.producto, diferencia: detalle.diferencia })
    },
    onError: (e) => setErrorCaptura(mensajeDeError(e)),
  })

  const cerrar = useMutation({
    mutationFn: () =>
      cerrarConteoApi(
        conteoId!,
        fechaCierre ? { cerrado_en: new Date(fechaCierre).toISOString() } : {},
      ),
    onSuccess: (conteo) => {
      queryClient.invalidateQueries({ queryKey: ['conteo', conteoId] })
      invalidarConteos()
      setConfirmandoCierre(false)
      setResumenCierre(conteo)
    },
    onError: (e) => setErrorCierre(mensajeDeError(e)),
  })

  function abrirNuevo() {
    setFormNuevo(FORM_NUEVO_VACIO)
    setFechaInicio('')
    setErrorNuevo(null)
    setAbiertoNuevo(true)
  }

  function enviarNuevo(evento: React.FormEvent) {
    evento.preventDefault()
    setErrorNuevo(null)
    if (!formNuevo.ubicacion_id) {
      setErrorNuevo('Elige una ubicación.')
      return
    }
    crear.mutate({
      ...formNuevo,
      observacion: formNuevo.observacion?.trim() || null,
      ...(fechaInicio ? { iniciado_en: new Date(fechaInicio).toISOString() } : {}),
    })
  }

  function abrirConteo(id: number) {
    setConteoId(id)
    setProductoCaptura(0)
    setCantidadCaptura('')
    setUnidadesCaptura('')
    setErrorCaptura(null)
    setUltimaCaptura(null)
    setResumenCierre(null)
  }

  function volverALaLista() {
    setConteoId(null)
  }

  function enviarCaptura(evento: React.FormEvent) {
    evento.preventDefault()
    setErrorCaptura(null)
    setUltimaCaptura(null)

    if (!productoCaptura) {
      setErrorCaptura('Elige un producto.')
      return
    }
    const cantidad = Number(cantidadCaptura)
    if (cantidadCaptura === '' || Number.isNaN(cantidad) || cantidad < 0) {
      setErrorCaptura('Indica la cantidad contada (0 o más).')
      return
    }

    const unidades = Number(unidadesCaptura || 0)
    if (Number.isNaN(unidades) || unidades < 0 || !Number.isInteger(unidades)) {
      setErrorCaptura('Las unidades sueltas deben ser un número entero mayor o igual a cero.')
      return
    }

    capturar.mutate({
      producto_id: productoCaptura,
      cantidad_fisica: cantidadCaptura,
      unidades_fisicas: unidades,
    })
  }

  const datos = conteos.data
  const conteo = conteoActivo.data
  const productosDisponibles = (productos.data ?? []).filter(
    (p) => !conteo?.detalles.some((d) => d.producto_id === p.id),
  )

  if (conteoId !== null) {
    return (
      <section className="pantalla">
        <header className="pantalla-cabecera pantalla-cabecera-fila">
          <div>
            <h1>Conteo #{conteoId}</h1>
            {conteo && (
              <p>
                Ubicación {conteo.ubicacion} · iniciado el {fechaLegible(conteo.iniciado_en)}
              </p>
            )}
          </div>
          <button type="button" className="boton-plano" onClick={volverALaLista}>
            Volver a la lista
          </button>
        </header>

        {conteoActivo.isLoading && <SkeletonTabla filas={4} columnas={4} />}

        {conteoActivo.isError && (
          <p className="aviso-error" role="alert">
            No se pudo cargar el conteo. {mensajeDeError(conteoActivo.error)}
          </p>
        )}

        {resumenCierre && (
          <div className="confirmacion" role="status">
            <div>
              <strong>Conteo cerrado.</strong>{' '}
              {resumenCierre.detalles.filter((d) => d.movimiento_id !== null).length} de{' '}
              {resumenCierre.detalles.length} producto(s) generaron un movimiento de ajuste.
            </div>
            <button
              type="button"
              className="boton-plano"
              onClick={() => setResumenCierre(null)}
              aria-label="Cerrar aviso"
            >
              Cerrar
            </button>
          </div>
        )}

        {ultimaCaptura && (
          <div className="confirmacion" role="status">
            <div>
              <strong>{ultimaCaptura.producto}:</strong> diferencia{' '}
              <span className={claseDiferencia(ultimaCaptura.diferencia)}>
                {numero(ultimaCaptura.diferencia)}
              </span>{' '}
              frente al sistema.
            </div>
            <button
              type="button"
              className="boton-plano"
              onClick={() => setUltimaCaptura(null)}
              aria-label="Cerrar aviso"
            >
              Cerrar
            </button>
          </div>
        )}

        {conteo && (
          <>
            <div className="tabla-envoltorio">
              <table>
                <thead>
                  <tr>
                    <th>Producto</th>
                    <th className="derecha">Cajas contadas</th>
                    <th className="derecha">Cajas en sistema</th>
                    <th className="derecha">Dif. cajas</th>
                    <th className="derecha">Unidades sueltas</th>
                    <th className="derecha">Dif. unidades</th>
                    <th>Capturado por</th>
                  </tr>
                </thead>
                <tbody>
                  {conteo.detalles.map((d) => (
                    <tr key={d.id}>
                      <td className="celda-titulo">
                        <div className="celda-codigo-barras">{d.codigo_sku}</div>
                        {d.producto}
                      </td>
                      <td className="derecha" data-label="Cajas contadas">
                        {numero(d.cantidad_fisica)} caj
                      </td>
                      <td className="derecha muted" data-label="Cajas en sistema">
                        {numero(d.cantidad_sistema)} caj
                      </td>
                      <td
                        className={`derecha ${claseDiferencia(d.diferencia)}`}
                        data-label="Dif. cajas"
                      >
                        {numero(d.diferencia)}
                      </td>
                      {/* Las latas sueltas son otra existencia: si no se
                          cuentan aparte, una merma de unidades no aparece. */}
                      <td className="derecha" data-label="Unidades sueltas">
                        {d.unidades_fisicas > 0 || d.unidades_sistema > 0
                          ? `${d.unidades_fisicas} / ${d.unidades_sistema} und`
                          : '—'}
                      </td>
                      <td
                        className={`derecha ${claseDiferencia(String(d.diferencia_unidades))}`}
                        data-label="Dif. unidades"
                      >
                        {d.diferencia_unidades === 0 ? '—' : d.diferencia_unidades}
                      </td>
                      <td data-label="Capturado por">{d.capturado_por_nombre}</td>
                    </tr>
                  ))}

                  {conteo.detalles.length === 0 && (
                    <tr>
                      <td colSpan={7} className="vacio">
                        Todavía no capturaste ningún producto.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {conteo.estado === 'ABIERTO' && (
              <form className="panel panel-captura" onSubmit={enviarCaptura} noValidate>
                <h2 className="titulo-panel">Capturar producto</h2>

                {errorCaptura && (
                  <p className="aviso-error" role="alert">
                    {errorCaptura}
                  </p>
                )}

                <div className="rejilla">
                  <label className="campo ancho">
                    Producto
                    <select
                      value={productoCaptura}
                      onChange={(e) => setProductoCaptura(Number(e.target.value))}
                    >
                      <option value={0}>Selecciona…</option>
                      {productosDisponibles?.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.codigo_sku} — {p.nombre}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="campo">
                    Cajas cerradas contadas
                    <input
                      type="number"
                      step="1"
                      min="0"
                      inputMode="numeric"
                      value={cantidadCaptura}
                      onChange={(e) => setCantidadCaptura(e.target.value)}
                    />
                  </label>

                  {/* Se cuentan aparte porque son otra existencia: cuadrar
                      solo las cajas deja fuera cualquier merma de latas. */}
                  <label className="campo">
                    Unidades sueltas contadas
                    <input
                      type="number"
                      step="1"
                      min="0"
                      inputMode="numeric"
                      value={unidadesCaptura}
                      onChange={(e) => setUnidadesCaptura(e.target.value)}
                      placeholder="0"
                    />
                    <small className="pista">
                      Latas fuera de caja. Déjalo en 0 si no hay ninguna caja abierta. Lo que
                      dice el sistema se compara al confirmar.
                    </small>
                  </label>
                </div>

                <div className="acciones-panel">
                  <button type="submit" disabled={capturar.isPending}>
                    {capturar.isPending ? 'Guardando…' : 'Añadir al conteo'}
                  </button>
                </div>
              </form>
            )}

            {conteo.estado === 'ABIERTO' && (
              <div className="pie-conteo">
                <p className="pista">
                  {conteo.detalles.length === 0
                    ? 'Captura al menos un producto para poder cerrar el conteo.'
                    : `${conteo.detalles.length} producto(s) capturados. Al cerrar se generan
                       los ajustes de inventario y el conteo ya no se puede editar.`}
                </p>
                <button
                  type="button"
                  disabled={conteo.detalles.length === 0}
                  onClick={() => {
                    setErrorCierre(null)
                    setFechaCierre('')
                    setConfirmandoCierre(true)
                  }}
                >
                  Cerrar conteo
                </button>
              </div>
            )}
          </>
        )}

        {confirmandoCierre && (
          <div className="modal-fondo" role="dialog" aria-modal="true" aria-label="Cerrar conteo">
            <div className="modal">
              <h2>¿Cerrar este conteo?</h2>
              <p>
                Se generará un movimiento de ajuste por cada producto con diferencia distinta de
                cero. Esta acción no se puede deshacer.
              </p>

              {errorCierre && (
                <p className="aviso-error" role="alert">
                  {errorCierre}
                </p>
              )}

              <label className="campo">
                Fecha y hora de cierre
                <input
                  type="datetime-local"
                  value={fechaCierre}
                  onChange={(e) => setFechaCierre(e.target.value)}
                />
                <small className="pista">Si la dejas vacía, se usa el momento actual.</small>
              </label>

              <div className="modal-acciones">
                <button
                  type="button"
                  className="boton-plano"
                  onClick={() => setConfirmandoCierre(false)}
                >
                  Cancelar
                </button>
                <button type="button" disabled={cerrar.isPending} onClick={() => cerrar.mutate()}>
                  {cerrar.isPending ? 'Cerrando…' : 'Cerrar conteo'}
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    )
  }

  return (
    <section className="pantalla">
      <header className="pantalla-cabecera pantalla-cabecera-fila">
        <div>
          <h1>
          <ClipboardCheck size={24} aria-hidden="true" /> Conteos físicos
        </h1>
          <p>Comparación entre la cantidad contada y la registrada por el sistema.</p>
        </div>
        <button type="button" onClick={abrirNuevo}>
          <Plus size={16} aria-hidden="true" />
          Nuevo conteo
        </button>
      </header>

      <ExportarRango etiqueta="Exportar datos" onExportar={exportarConteos} />

      <div className="filtros">
        <select
          value={estadoFiltro}
          onChange={(e) => {
            setEstadoFiltro(e.target.value as '' | 'ABIERTO' | 'CERRADO')
            setPagina(1)
          }}
          aria-label="Filtrar por estado"
        >
          <option value="ABIERTO">Abiertos</option>
          <option value="CERRADO">Cerrados</option>
          <option value="">Todos</option>
        </select>
      </div>

      {conteos.isLoading && <SkeletonTabla filas={8} columnas={5} />}

      {conteos.isError && (
        <p className="aviso-error" role="alert">
          No se pudieron cargar los conteos. {mensajeDeError(conteos.error)}
        </p>
      )}

      {datos && (
        <>
          <div className="tabla-envoltorio">
            <table>
              <thead>
                <tr>
                  <th>Almacén</th>
                  <th>Estado</th>
                  <th className="derecha">Productos</th>
                  <th>Iniciado por</th>
                  <th>Iniciado el</th>
                  <th aria-label="Acciones" />
                </tr>
              </thead>
              <tbody>
                {datos.items.map((c) => (
                  <tr key={c.id}>
                    <td className="mono">{c.ubicacion}</td>
                    <td data-label="Estado">{c.estado === 'ABIERTO' ? 'Abierto' : 'Cerrado'}</td>
                    <td className="derecha" data-label="Productos">{c.detalles.length}</td>
                    <td data-label="Iniciado por">{c.iniciado_por_nombre}</td>
                    <td className="nowrap" data-label="Iniciado el">
                      {fechaLegible(c.iniciado_en)}
                    </td>
                    <td className="acciones">
                      <button type="button" className="boton-plano" onClick={() => abrirConteo(c.id)}>
                        {c.estado === 'ABIERTO' ? 'Continuar' : 'Ver'}
                      </button>
                    </td>
                  </tr>
                ))}

                {datos.items.length === 0 && (
                  <tr>
                    <td colSpan={6} className="vacio">
                      {estadoFiltro === 'ABIERTO'
                        ? 'No hay conteos abiertos.'
                        : 'Ningún conteo coincide con el filtro.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="paginacion">
            <span>
              {datos.total} {datos.total === 1 ? 'conteo' : 'conteos'}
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

      {abiertoNuevo && (
        <div className="modal-fondo" role="dialog" aria-modal="true" aria-label="Nuevo conteo">
          <form className="modal" onSubmit={enviarNuevo} noValidate>
            <h2>Nuevo conteo</h2>

            {errorNuevo && (
              <p className="aviso-error" role="alert">
                {errorNuevo}
              </p>
            )}

            <div className="rejilla">
              <label className="campo">
                Ubicación
                <select
                  value={formNuevo.ubicacion_id}
                  onChange={(e) =>
                    setFormNuevo((f) => ({ ...f, ubicacion_id: Number(e.target.value) }))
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
                Observación
                <input
                  value={formNuevo.observacion ?? ''}
                  onChange={(e) => setFormNuevo((f) => ({ ...f, observacion: e.target.value }))}
                  placeholder="Opcional"
                />
              </label>

              <label className="campo">
                Fecha y hora de inicio
                <input
                  type="datetime-local"
                  value={fechaInicio}
                  onChange={(e) => setFechaInicio(e.target.value)}
                />
                <small className="pista">Si la dejas vacía, se usa el momento actual.</small>
              </label>
            </div>

            <div className="modal-acciones">
              <button type="button" className="boton-plano" onClick={() => setAbiertoNuevo(false)}>
                Cancelar
              </button>
              <button type="submit" disabled={crear.isPending}>
                {crear.isPending ? 'Creando…' : 'Crear conteo'}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  )
}
