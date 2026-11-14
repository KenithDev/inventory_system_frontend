/** Despachos — RF11 */
import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import {
  cancelarPedidoApi,
  crearClienteApi,
  crearPedidoApi,
  exportarDespachosApi,
  listarCatalogoClientesApi,
  listarPedidosApi,
  listarCatalogoProductosApi,
  registrarDespachoApi,
  type Cliente,
  type ClienteFormulario,
  type EstadoPedido,
  type ItemPedidoFormulario,
  type Pedido,
  type Producto,
} from '../api/client'
import { SkeletonTabla, SkeletonTarjetas } from '../components/Skeleton'
import BuscadorGenerico from '../components/BuscadorGenerico'
import ExportarRango from '../components/ExportarRango'
import { descargarExcel, type ColumnaExcel } from '../utils/excel'
import { Truck, Plus, Trash2 } from 'lucide-react'

const CLIENTE_VACIO: ClienteFormulario = { ruc: '', razon_social: '' }

const TAMANO_PAGINA = 15

/** Ficha NCD: por semana, despachos cumplidos a tiempo y despachos totales. */
const COLUMNAS_SEMANAL: ColumnaExcel[] = [
  { clave: 'semana', tipo: 'texto', ancho: 25 },
  { clave: 'fecha_inicio', tipo: 'fecha', ancho: 13 },
  { clave: 'fecha_fin', tipo: 'fecha', ancho: 13 },
  { clave: 'despachos_a_tiempo', tipo: 'entero', ancho: 20 },
  { clave: 'despachos_totales', tipo: 'entero', ancho: 19 },
]

/** Cada despacho, en la semana en que salió: lo que suma a la hoja semanal.
 *  Un pedido puede llevar varios productos; van juntos en `productos`. */
const COLUMNAS_DETALLE: ColumnaExcel[] = [
  { clave: 'semana', tipo: 'texto', ancho: 25 },
  { clave: 'fecha_despacho', tipo: 'fechaHora', ancho: 17 },
  { clave: 'pedido_id', tipo: 'entero' },
  { clave: 'cliente', tipo: 'texto', ancho: 28 },
  { clave: 'productos', tipo: 'texto', ancho: 40 },
  { clave: 'cajas', tipo: 'decimal' },
  { clave: 'fecha_limite', tipo: 'fecha', ancho: 13 },
  { clave: 'cumplio_plazo', tipo: 'booleano', ancho: 15 },
]

async function exportarDespachos(desde: string, hasta: string) {
  const datos = await exportarDespachosApi({
    desde: desde || undefined,
    hasta: hasta || undefined,
  })
  const sufijo = desde || hasta ? `_${desde || 'inicio'}_a_${hasta || 'hoy'}` : ''
  await descargarExcel(`despachos_ncd${sufijo}.xlsx`, [
    { nombre: 'semanal_ncd', columnas: COLUMNAS_SEMANAL, filas: datos.semanal },
    { nombre: 'detalle_despachos', columnas: COLUMNAS_DETALLE, filas: datos.detalle },
  ])
}

/** Lo que comparten todos los productos del pedido. */
interface CabeceraPedido {
  cliente_id: number
  fecha_limite: string
  observacion: string
}

/** Un producto ya agregado al pedido, con el objeto completo para mostrar SKU/nombre. */
interface LineaPedido {
  producto: Producto
  cantidad: string
}

const CABECERA_VACIA: CabeceraPedido = {
  cliente_id: 0,
  fecha_limite: '',
  observacion: '',
}

const ETIQUETA_ESTADO: Record<EstadoPedido, string> = {
  PENDIENTE: 'Pendiente',
  DESPACHADO: 'Despachado',
  CANCELADO: 'Cancelado',
}

interface ErroresPedido {
  cliente_id?: string
  fecha_limite?: string
  /** Del buscador «agregar producto». */
  producto?: string
  cantidad?: string
  /** Del pedido en conjunto: que no tenga ninguna línea. */
  items?: string
}

/** null si la cantidad es válida; si no, el mensaje de error. */
function errorCantidad(valor: string): string | null {
  const cantidad = Number(valor)
  if (valor === '' || Number.isNaN(cantidad)) return 'Indica un número.'
  if (cantidad <= 0) return 'Debe ser mayor que 0.'
  return null
}

function validarCabecera(f: CabeceraPedido, lineas: LineaPedido[]): ErroresPedido {
  const e: ErroresPedido = {}
  if (!f.cliente_id) e.cliente_id = 'Elige un cliente.'
  if (!f.fecha_limite) e.fecha_limite = 'Elige la fecha límite.'
  if (lineas.length === 0) e.items = 'Agrega al menos un producto.'
  return e
}

function sinClave<T>(registro: Record<number, T>, clave: number): Record<number, T> {
  const copia = { ...registro }
  delete copia[clave]
  return copia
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

function fechaCorta(iso: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString('es-PE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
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

export default function Despachos() {
  const queryClient = useQueryClient()

  const [pagina, setPagina] = useState(1)
  const [estadoFiltro, setEstadoFiltro] = useState<EstadoPedido>('PENDIENTE')

  const [abierto, setAbierto] = useState(false)
  const [form, setForm] = useState<CabeceraPedido>(CABECERA_VACIA)
  const [lineas, setLineas] = useState<LineaPedido[]>([])
  const [productoPorAgregar, setProductoPorAgregar] = useState<Producto | null>(null)
  const [cantidadPorAgregar, setCantidadPorAgregar] = useState('')
  const [errores, setErrores] = useState<ErroresPedido>({})
  /** Error de cantidad de cada línea ya agregada, por producto_id. */
  const [erroresLinea, setErroresLinea] = useState<Record<number, string>>({})
  const [errorServidor, setErrorServidor] = useState<string | null>(null)

  const [despachando, setDespachando] = useState<Pedido | null>(null)
  const [fechaReal, setFechaReal] = useState('')
  const [observacionDespacho, setObservacionDespacho] = useState('')
  const [errorDespacho, setErrorDespacho] = useState<string | null>(null)

  const [errorAccion, setErrorAccion] = useState<string | null>(null)

  const [nuevoClienteAbierto, setNuevoClienteAbierto] = useState(false)
  const [formCliente, setFormCliente] = useState<ClienteFormulario>(CLIENTE_VACIO)
  const [errorCliente, setErrorCliente] = useState<string | null>(null)

  const filtros = useMemo(
    () => ({ pagina, tamano: TAMANO_PAGINA, estado: estadoFiltro }),
    [pagina, estadoFiltro],
  )

  const pedidos = useQuery({
    queryKey: ['pedidos', filtros],
    queryFn: () => listarPedidosApi(filtros),
    placeholderData: (previo) => previo,
  })

  const pendientes = useQuery({
    queryKey: ['pedidos-contador', 'PENDIENTE'],
    queryFn: () => listarPedidosApi({ estado: 'PENDIENTE', tamano: 1 }),
  })

  const fueraDePlazo = useQuery({
    queryKey: ['pedidos-contador', 'FUERA_DE_PLAZO'],
    queryFn: () => listarPedidosApi({ fuera_de_plazo: true, tamano: 1 }),
  })

  const clientes = useQuery({
    queryKey: ['clientes', 'catalogo'],
    queryFn: listarCatalogoClientesApi,
  })
  const productos = useQuery({
    queryKey: ['productos', 'catalogo'],
    queryFn: listarCatalogoProductosApi,
  })

  const clienteElegido = clientes.data?.find((c) => c.id === form.cliente_id) ?? null

  // El buscador no ofrece los productos que ya están en el pedido.
  const productosDisponibles = useMemo(() => {
    const agregados = new Set(lineas.map((l) => l.producto.id))
    return (productos.data ?? []).filter((p) => !agregados.has(p.id))
  }, [productos.data, lineas])

  function invalidarPedidos() {
    queryClient.invalidateQueries({ queryKey: ['pedidos'] })
    queryClient.invalidateQueries({ queryKey: ['pedidos-contador'] })
  }

  const crear = useMutation({
    mutationFn: crearPedidoApi,
    onSuccess: () => {
      invalidarPedidos()
      cerrarNuevo()
    },
    onError: (e) => setErrorServidor(mensajeDeError(e)),
  })

  const despachar = useMutation({
    mutationFn: registrarDespachoApi,
    onSuccess: () => {
      invalidarPedidos()
      cerrarDespacho()
    },
    onError: (e) => setErrorDespacho(mensajeDeError(e)),
  })

  const cancelar = useMutation({
    mutationFn: cancelarPedidoApi,
    onSuccess: invalidarPedidos,
    onError: (e) => setErrorAccion(mensajeDeError(e)),
  })

  const crearCliente = useMutation({
    mutationFn: crearClienteApi,
    onSuccess: (nuevo) => {
      queryClient.invalidateQueries({ queryKey: ['clientes'] })
      campo('cliente_id', nuevo.id)
      setNuevoClienteAbierto(false)
    },
    onError: (e) => {
      if (isAxiosError(e) && e.response?.status === 409) {
        const existente = clientes.data?.find((c) => c.ruc === formCliente.ruc.trim())
        if (existente) {
          campo('cliente_id', existente.id)
          setNuevoClienteAbierto(false)
          setErrorServidor(
            `El documento ya pertenece a "${existente.razon_social}"; se seleccionó ese cliente.`,
          )
          return
        }
      }
      setErrorCliente(mensajeDeError(e))
    },
  })

  function abrirNuevo() {
    setForm(CABECERA_VACIA)
    setLineas([])
    setProductoPorAgregar(null)
    setCantidadPorAgregar('')
    setErrores({})
    setErroresLinea({})
    setErrorServidor(null)
    setAbierto(true)
  }

  function cerrarNuevo() {
    setAbierto(false)
  }

  function abrirNuevoCliente() {
    setFormCliente(CLIENTE_VACIO)
    setErrorCliente(null)
    setNuevoClienteAbierto(true)
  }

  function cerrarNuevoCliente() {
    setNuevoClienteAbierto(false)
  }

  function enviarNuevoCliente(evento: React.FormEvent) {
    evento.preventDefault()
    setErrorCliente(null)

    const ruc = formCliente.ruc.trim()
    if (!/^\d{8}(\d{3})?$/.test(ruc)) {
      setErrorCliente('El documento debe ser un DNI (8 dígitos) o un RUC (11).')
      return
    }
    if (!formCliente.razon_social.trim()) {
      setErrorCliente('Indica el nombre o razón social del cliente.')
      return
    }

    crearCliente.mutate({ ruc, razon_social: formCliente.razon_social.trim() })
  }

  function campo<K extends keyof CabeceraPedido>(clave: K, valor: CabeceraPedido[K]) {
    setForm((f) => ({ ...f, [clave]: valor }))
    setErrores((e) => ({ ...e, [clave]: undefined }))
  }

  /** Pasa el producto elegido en el buscador a la lista. Devuelve la lista resultante,
   * o null si faltaba algo (y deja el error a la vista). */
  function agregarProducto(): LineaPedido[] | null {
    const fallos: ErroresPedido = {}
    if (!productoPorAgregar) fallos.producto = 'Elige un producto.'
    const fallaCantidad = errorCantidad(cantidadPorAgregar)
    if (fallaCantidad) fallos.cantidad = fallaCantidad

    if (fallos.producto || fallos.cantidad || !productoPorAgregar) {
      setErrores((e) => ({ ...e, ...fallos }))
      return null
    }

    const nuevas = [...lineas, { producto: productoPorAgregar, cantidad: cantidadPorAgregar }]
    setLineas(nuevas)
    setProductoPorAgregar(null)
    setCantidadPorAgregar('')
    setErrores((e) => ({ ...e, producto: undefined, cantidad: undefined, items: undefined }))
    return nuevas
  }

  function cambiarCantidadLinea(productoId: number, cantidad: string) {
    setLineas((ls) => ls.map((l) => (l.producto.id === productoId ? { ...l, cantidad } : l)))
    setErroresLinea((e) => sinClave(e, productoId))
  }

  function quitarLinea(productoId: number) {
    setLineas((ls) => ls.filter((l) => l.producto.id !== productoId))
    setErroresLinea((e) => sinClave(e, productoId))
  }

  function enviarNuevo(evento: React.FormEvent) {
    evento.preventDefault()
    setErrorServidor(null)

    // Si quedó un producto elegido en el buscador sin pulsar «Agregar», se suma
    // antes de guardar: es lo que el usuario espera al ver el producto ahí.
    let lineasFinales = lineas
    if (productoPorAgregar || cantidadPorAgregar !== '') {
      const conPendiente = agregarProducto()
      if (!conPendiente) return
      lineasFinales = conPendiente
    }

    const fallos = validarCabecera(form, lineasFinales)
    const fallosLinea: Record<number, string> = {}
    for (const l of lineasFinales) {
      const falla = errorCantidad(l.cantidad)
      if (falla) fallosLinea[l.producto.id] = falla
    }
    setErrores(fallos)
    setErroresLinea(fallosLinea)
    if (Object.keys(fallos).length || Object.keys(fallosLinea).length) return

    const items: ItemPedidoFormulario[] = lineasFinales.map((l) => ({
      producto_id: l.producto.id,
      cantidad: l.cantidad,
    }))
    crear.mutate({
      cliente_id: form.cliente_id,
      fecha_limite: form.fecha_limite,
      observacion: form.observacion.trim() || null,
      items,
    })
  }

  function abrirDespacho(pedido: Pedido) {
    setDespachando(pedido)
    setFechaReal('')
    setObservacionDespacho('')
    setErrorDespacho(null)
  }

  function cerrarDespacho() {
    setDespachando(null)
  }

  function enviarDespacho(evento: React.FormEvent) {
    evento.preventDefault()
    if (!despachando) return
    setErrorDespacho(null)

    despachar.mutate({
      pedido_id: despachando.id,
      ...(fechaReal ? { fecha_real: new Date(fechaReal).toISOString() } : {}),
      observacion: observacionDespacho.trim() || null,
    })
  }

  function cancelarPedido(id: number) {
    setErrorAccion(null)
    cancelar.mutate(id)
  }

  const datos = pedidos.data
  const cargandoResumen = pendientes.isLoading || fueraDePlazo.isLoading

  return (
    <section className="pantalla">
      <header className="pantalla-cabecera pantalla-cabecera-fila">
        <div>
          <h1>
          <Truck size={24} aria-hidden="true" /> Despachos
        </h1>
          <p>Pedidos por atender y seguimiento de su cumplimiento. No mueven stock: solo
            registran si la entrega salió a tiempo.</p>
        </div>
        <button type="button" onClick={abrirNuevo}>
          <Plus size={16} aria-hidden="true" />
          Nuevo pedido
        </button>
      </header>

      <ExportarRango etiqueta="Exportar datos" onExportar={exportarDespachos} />

      {cargandoResumen && <SkeletonTarjetas cantidad={2} />}

      {!cargandoResumen && (
        <div className="tarjetas">
          <article className="tarjeta">
            <span>Pendientes</span>
            <strong>{pendientes.data?.total ?? 0}</strong>
          </article>
          <article className={fueraDePlazo.data?.total ? 'tarjeta alerta-critica' : 'tarjeta'}>
            <span>Fuera de plazo</span>
            <strong>{fueraDePlazo.data?.total ?? 0}</strong>
          </article>
        </div>
      )}

      {errorAccion && (
        <p className="aviso-error" role="alert">
          {errorAccion}
        </p>
      )}

      <div className="filtros">
        <select
          value={estadoFiltro}
          onChange={(e) => {
            setEstadoFiltro(e.target.value as EstadoPedido)
            setPagina(1)
          }}
          aria-label="Filtrar por estado"
        >
          <option value="PENDIENTE">Pendientes</option>
          <option value="DESPACHADO">Despachados</option>
          <option value="CANCELADO">Cancelados</option>
        </select>
      </div>

      {pedidos.isLoading && <SkeletonTabla filas={8} columnas={6} />}

      {pedidos.isError && (
        <p className="aviso-error" role="alert">
          No se pudieron cargar los pedidos. {mensajeDeError(pedidos.error)}
        </p>
      )}

      {datos && (
        <>
          <div className="tabla-envoltorio">
            <table>
              <thead>
                <tr>
                  <th>Cliente</th>
                  <th>Productos</th>
                  <th>Fecha límite</th>
                  <th>Estado</th>
                  <th>Cumplió plazo</th>
                  <th aria-label="Acciones" />
                </tr>
              </thead>
              <tbody>
                {datos.items.map((p) => (
                  <tr key={p.id}>
                    <td className="celda-titulo">
                      #{p.id} · {p.cliente}
                    </td>
                    <td data-label="Productos">
                      <ul className="lista-productos-pedido">
                        {p.items.map((it) => (
                          <li key={it.producto_id}>
                            <span className="mono">{it.codigo_sku}</span> {it.producto}
                            <span className="muted"> × {numero(it.cantidad)}</span>
                          </li>
                        ))}
                      </ul>
                    </td>
                    <td className="nowrap" data-label="Fecha límite">
                      {fechaCorta(p.fecha_limite)}
                      {p.fuera_de_plazo && <div className="fuera-de-plazo">Fuera de plazo</div>}
                    </td>
                    <td data-label="Estado">
                      <span className={`estado-pedido ${p.estado.toLowerCase()}`}>
                        {ETIQUETA_ESTADO[p.estado]}
                      </span>
                    </td>
                    <td data-label="Cumplió plazo">
                      {p.cumplio_plazo === null ? (
                        <span className="cumplio-plazo pendiente">—</span>
                      ) : (
                        <span className={`cumplio-plazo ${p.cumplio_plazo ? 'si' : 'no'}`}>
                          {p.cumplio_plazo ? 'Sí' : 'No'}
                        </span>
                      )}
                      {p.fecha_real && (
                        <div className="detalle-atencion">{fechaLegible(p.fecha_real)}</div>
                      )}
                    </td>
                    <td className="acciones">
                      {p.estado === 'PENDIENTE' && (
                        <>
                          <button
                            type="button"
                            className="boton-plano"
                            onClick={() => abrirDespacho(p)}
                          >
                            Despachar
                          </button>
                          <button
                            type="button"
                            className="boton-plano peligro"
                            onClick={() => cancelarPedido(p.id)}
                            disabled={cancelar.isPending}
                          >
                            Cancelar
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}

                {datos.items.length === 0 && (
                  <tr>
                    <td colSpan={6} className="vacio">
                      {estadoFiltro === 'PENDIENTE'
                        ? 'No hay pedidos pendientes.'
                        : 'Ningún pedido coincide con el filtro.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="paginacion">
            <span>
              {datos.total} {datos.total === 1 ? 'pedido' : 'pedidos'}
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
        <div className="modal-fondo" role="dialog" aria-modal="true" aria-label="Nuevo pedido">
          <form className="modal modal--ancho" onSubmit={enviarNuevo} noValidate>
            <h2>Nuevo pedido</h2>

            {errorServidor && (
              <p className="aviso-error" role="alert">
                {errorServidor}
              </p>
            )}

            <div className="rejilla">
              <BuscadorGenerico<Cliente>
                items={clientes.data ?? []}
                valor={clienteElegido}
                onElegir={(c) => campo('cliente_id', c.id)}
                onLimpiar={() => campo('cliente_id', 0)}
                clave={(c) => c.id}
                filtrar={(c, t) => c.razon_social.toLowerCase().includes(t) || c.ruc.includes(t)}
                renderSugerencia={(c) => (
                  <>
                    <span className="mono">{c.ruc}</span>
                    <span>{c.razon_social}</span>
                  </>
                )}
                etiqueta="Cliente"
                accionEtiqueta={
                  <button type="button" className="boton-plano" onClick={abrirNuevoCliente}>
                    <Plus size={14} aria-hidden="true" />
                    Nuevo cliente
                  </button>
                }
                placeholder="Busca por razón social o documento…"
                mensajeVacio="Ningún cliente coincide."
                cargando={clientes.isLoading}
                error={errores.cliente_id}
              />

              <label className={errores.fecha_limite ? 'campo con-error' : 'campo'}>
                Fecha límite
                <input
                  type="date"
                  value={form.fecha_limite}
                  onChange={(e) => campo('fecha_limite', e.target.value)}
                />
                {errores.fecha_limite && <small>{errores.fecha_limite}</small>}
              </label>

              <label className="campo">
                Observación
                <input
                  value={form.observacion}
                  onChange={(e) => campo('observacion', e.target.value)}
                />
              </label>
            </div>

            <fieldset className="pedido-productos">
              <legend>
                Productos
                {lineas.length > 0 && <span className="contador-lineas">{lineas.length}</span>}
              </legend>

              <div className="agregar-producto">
                <BuscadorGenerico<Producto>
                  items={productosDisponibles}
                  valor={productoPorAgregar}
                  onElegir={(p) => {
                    setProductoPorAgregar(p)
                    setErrores((e) => ({ ...e, producto: undefined }))
                  }}
                  onLimpiar={() => setProductoPorAgregar(null)}
                  clave={(p) => p.id}
                  filtrar={(p, t) =>
                    p.nombre.toLowerCase().includes(t) ||
                    p.codigo_sku.toLowerCase().includes(t) ||
                    (p.marca ?? '').toLowerCase().includes(t)
                  }
                  renderSugerencia={(p) => (
                    <>
                      <span className="mono">{p.codigo_sku}</span>
                      <span>{p.nombre}</span>
                    </>
                  )}
                  etiqueta="Agregar producto"
                  placeholder="Busca por SKU, nombre o marca…"
                  mensajeVacio={
                    lineas.length && productos.data?.length === lineas.length
                      ? 'Ya agregaste todos los productos.'
                      : 'Ningún producto coincide.'
                  }
                  cargando={productos.isLoading}
                  error={errores.producto}
                />

                <label className={errores.cantidad ? 'campo con-error' : 'campo'}>
                  Cantidad
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={cantidadPorAgregar}
                    onChange={(e) => {
                      setCantidadPorAgregar(e.target.value)
                      setErrores((er) => ({ ...er, cantidad: undefined }))
                    }}
                    onKeyDown={(e) => {
                      // Enter agrega la línea en vez de enviar todo el formulario.
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        agregarProducto()
                      }
                    }}
                  />
                  {errores.cantidad && <small>{errores.cantidad}</small>}
                </label>

                <button
                  type="button"
                  className="boton-plano agregar-producto-boton"
                  onClick={agregarProducto}
                >
                  <Plus size={15} aria-hidden="true" />
                  Agregar
                </button>
              </div>

              {lineas.length > 0 ? (
                <ul className="lineas-pedido">
                  {lineas.map((l) => (
                    <li key={l.producto.id} className="linea-pedido">
                      <div className="linea-pedido-producto">
                        <span className="mono">{l.producto.codigo_sku}</span>
                        <span>{l.producto.nombre}</span>
                      </div>
                      <label
                        className={erroresLinea[l.producto.id] ? 'campo con-error' : 'campo'}
                      >
                        <span className="solo-lector">Cantidad de {l.producto.nombre}</span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={l.cantidad}
                          onChange={(e) => cambiarCantidadLinea(l.producto.id, e.target.value)}
                        />
                        {erroresLinea[l.producto.id] && (
                          <small>{erroresLinea[l.producto.id]}</small>
                        )}
                      </label>
                      <button
                        type="button"
                        className="boton-plano peligro"
                        onClick={() => quitarLinea(l.producto.id)}
                        aria-label={`Quitar ${l.producto.nombre}`}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={errores.items ? 'lineas-pedido-vacio con-error' : 'lineas-pedido-vacio'}>
                  {errores.items ?? 'Aún no agregas productos.'}
                </p>
              )}
            </fieldset>

            <div className="modal-acciones">
              <button type="button" className="boton-plano" onClick={cerrarNuevo}>
                Cancelar
              </button>
              <button type="submit" disabled={crear.isPending}>
                {crear.isPending ? 'Guardando…' : 'Guardar'}
              </button>
            </div>
          </form>
        </div>
      )}

      {nuevoClienteAbierto && (
        <div className="modal-fondo" role="dialog" aria-modal="true" aria-label="Nuevo cliente">
          <form className="modal" onSubmit={enviarNuevoCliente} noValidate>
            <h2>Nuevo cliente</h2>

            {errorCliente && (
              <p className="aviso-error" role="alert">
                {errorCliente}
              </p>
            )}

            <div className="rejilla">
              <label className="campo">
                DNI o RUC
                <input
                  value={formCliente.ruc}
                  maxLength={11}
                  autoFocus
                  onChange={(e) =>
                    setFormCliente((f) => ({
                      ...f,
                      ruc: e.target.value.replace(/\D/g, ''),
                    }))
                  }
                  placeholder="8 u 11 dígitos"
                />
              </label>

              <label className="campo">
                Nombre o razón social
                <input
                  value={formCliente.razon_social}
                  onChange={(e) =>
                    setFormCliente((f) => ({ ...f, razon_social: e.target.value }))
                  }
                />
              </label>
            </div>

            <div className="modal-acciones">
              <button type="button" className="boton-plano" onClick={cerrarNuevoCliente}>
                Cancelar
              </button>
              <button type="submit" disabled={crearCliente.isPending}>
                {crearCliente.isPending ? 'Guardando…' : 'Guardar cliente'}
              </button>
            </div>
          </form>
        </div>
      )}

      {despachando && (
        <div className="modal-fondo" role="dialog" aria-modal="true" aria-label="Registrar despacho">
          <form className="modal" onSubmit={enviarDespacho} noValidate>
            <h2>Despachar pedido #{despachando.id} de {despachando.cliente}</h2>
            <p className="subtitulo-modal">
              Cierra los {despachando.items.length}{' '}
              {despachando.items.length === 1 ? 'producto' : 'productos'} del pedido de una
              sola vez.
            </p>

            {errorDespacho && (
              <p className="aviso-error" role="alert">
                {errorDespacho}
              </p>
            )}

            <div className="rejilla">
              <label className="campo">
                Fecha y hora real
                <input
                  type="datetime-local"
                  value={fechaReal}
                  onChange={(e) => setFechaReal(e.target.value)}
                />
                <small className="pista">Si la dejas vacía, se usa el momento actual.</small>
              </label>

              <label className="campo">
                Observación
                <input
                  value={observacionDespacho}
                  onChange={(e) => setObservacionDespacho(e.target.value)}
                />
              </label>
            </div>

            <div className="modal-acciones">
              <button type="button" className="boton-plano" onClick={cerrarDespacho}>
                Cancelar
              </button>
              <button type="submit" disabled={despachar.isPending}>
                {despachar.isPending ? 'Registrando…' : 'Registrar despacho'}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  )
}
