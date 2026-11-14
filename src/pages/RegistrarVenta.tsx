/** Registrar una venta: emite el comprobante y descuenta el stock con FEFO. */
import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import {
  listarCatalogoClientesApi,
  listarCatalogoProductosApi,
  listarAlmacenesApi,
  listarStockApi,
  registrarVentaApi,
  siguienteComprobanteApi,
  type Cliente,
  type LineaVentaEntrada,
  type Medida,
  type Producto,
  type VentaRegistrada,
} from '../api/client'
import { ProgresoTarea } from '../components/ProgresoTarea'
import BuscadorProducto from '../components/BuscadorProducto'
import BuscadorGenerico from '../components/BuscadorGenerico'
import {
  CheckCircle2,
  Package,
  PackageOpen,
  Plus,
  Receipt,
  Trash2,
  UserRound,
} from 'lucide-react'

/** Línea en edición: el producto se guarda entero para poder mostrar su nombre. */
interface LineaBorrador {
  producto: Producto | null
  cantidad: string
  valorUnitario: string
  medida: Medida
  abrirSiFalta: boolean
}

const LINEA_VACIA: LineaBorrador = {
  producto: null,
  cantidad: '',
  valorUnitario: '',
  medida: 'CAJA',
  abrirSiFalta: false,
}

/** Precio de lista de la presentación elegida. Es una sugerencia editable. */
function precioSugerido(p: Producto | null, medida: Medida): string {
  if (!p) return ''
  return (medida === 'UNIDAD' ? p.precio_por_unidad : p.precio_por_caja) ?? ''
}

/** Comprador de mostrador: se usa cuando el cliente no da sus datos.
 *  El DNI 00000000 es el que admite SUNAT en boletas de importe menor. */
const CLIENTE_MOSTRADOR = { documento: '00000000', nombre: 'CLIENTE VARIOS' }

function hoyISO(): string {
  const d = new Date()
  const mes = String(d.getMonth() + 1).padStart(2, '0')
  const dia = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mes}-${dia}`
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
  return 'No se pudo registrar la venta.'
}

const soles = (n: string | number) =>
  Number(n).toLocaleString('es-PE', { style: 'currency', currency: 'PEN' })

const numero = (n: string) => Number(n).toLocaleString('es-PE', { maximumFractionDigits: 2 })

function fechaCorta(iso: string | null): string {
  if (!iso) return 'sin vencimiento'
  const [anio, mes, dia] = iso.split('-')
  return `${dia}/${mes}/${anio}`
}

export default function RegistrarVenta() {
  const queryClient = useQueryClient()

  const [tipoDocumento, setTipoDocumento] = useState<'BOLETA' | 'FACTURA'>('BOLETA')
  const [serie, setSerie] = useState('')
  const [numeroDoc, setNumeroDoc] = useState('')
  const [fecha, setFecha] = useState(hoyISO())
  const [docCliente, setDocCliente] = useState('')
  const [razonSocial, setRazonSocial] = useState('')
  const [clienteElegido, setClienteElegido] = useState<Cliente | null>(null)
  const [ubicacionId, setUbicacionId] = useState(0)
  const [observacion, setObservacion] = useState('')

  const [lineas, setLineas] = useState<LineaBorrador[]>([{ ...LINEA_VACIA }])

  const [error, setError] = useState<string | null>(null)
  const [resultado, setResultado] = useState<VentaRegistrada | null>(null)

  const productos = useQuery({
    queryKey: ['productos', 'catalogo'],
    queryFn: listarCatalogoProductosApi,
  })
  const almacenes = useQuery({ queryKey: ['almacenes'], queryFn: listarAlmacenesApi })
  const clientes = useQuery({
    queryKey: ['clientes', 'catalogo'],
    queryFn: listarCatalogoClientesApi,
  })


  const sugerido = useQuery({
    queryKey: ['siguiente-comprobante', tipoDocumento],
    queryFn: () => siguienteComprobanteApi(tipoDocumento),
    
    staleTime: 0,
  })

  
  const [tocado, setTocado] = useState({ serie: false, numero: false })
  useEffect(() => {
    if (!sugerido.data) return
    if (!tocado.serie) setSerie(sugerido.data.serie)
    if (!tocado.numero) setNumeroDoc(sugerido.data.numero)
  }, [sugerido.data, tocado.serie, tocado.numero])


  useEffect(() => {
    const lista = almacenes.data ?? []
    if (ubicacionId === 0 && lista.length === 1 && lista[0].ubicacion_id) {
      setUbicacionId(lista[0].ubicacion_id)
    }
  }, [almacenes.data, ubicacionId])

  function usarClienteMostrador() {
    setDocCliente(CLIENTE_MOSTRADOR.documento)
    setRazonSocial(CLIENTE_MOSTRADOR.nombre)
    setClienteElegido(null)
  }

  const stock = useQuery({
    queryKey: ['stock', { ubicacion_id: ubicacionId, venta: true }],
    queryFn: () =>
      listarStockApi({ ubicacion_id: ubicacionId, solo_con_existencia: true }),
    enabled: ubicacionId > 0,
  })

  const registrar = useMutation({
    mutationFn: registrarVentaApi,
    onSuccess: (venta) => {
      queryClient.invalidateQueries({ queryKey: ['stock'] })
      queryClient.invalidateQueries({ queryKey: ['movimientos'] })
      queryClient.invalidateQueries({ queryKey: ['lotes'] })
      setResultado(venta)
    },
    onError: (e) => setError(mensajeDeError(e)),
  })

  const catalogo = productos.data ?? []

  /** Disponible por producto en el almacén elegido, sumando sus lotes. */
  const disponible = useMemo(() => {
    const mapa = new Map<number, { cajas: number; unidades: number }>()
    for (const fila of stock.data?.items ?? []) {
      const previo = mapa.get(fila.producto_id) ?? { cajas: 0, unidades: 0 }
      mapa.set(fila.producto_id, {
        cajas: previo.cajas + fila.cantidad,
        unidades: previo.unidades + fila.unidades_sueltas,
      })
    }
    return mapa
  }, [stock.data])

  const stockListo = ubicacionId > 0 && stock.isSuccess

  function catalogoDe(linea: LineaBorrador): Producto[] {
    if (!stockListo) return catalogo
    return catalogo.filter((p) => {
      const d = disponible.get(p.id)
      if (!d) return false
      if (linea.medida === 'CAJA') return d.cajas > 0

      return linea.abrirSiFalta ? d.unidades > 0 || d.cajas > 0 : d.unidades > 0
    })
  }

  function detalleDe(p: Producto, medida: Medida): string | null {
    const d = disponible.get(p.id)
    if (!stockListo || !d) return null
    return medida === 'UNIDAD'
      ? `${d.unidades} und sueltas`
      : `${d.cajas.toLocaleString('es-PE')} caj`
  }

  /** Debajo de la cantidad: qué hay realmente disponible de ese producto. */
  function pistaDisponible(linea: LineaBorrador) {
    if (!linea.producto) return null
    const d = stockListo ? disponible.get(linea.producto.id) : undefined

    if (linea.medida === 'CAJA') {
      return (
        <small className="pista">
          {d ? `Disponible: ${d.cajas.toLocaleString('es-PE')} cajas cerradas.` : 'Cajas cerradas.'}
        </small>
      )
    }

    const porCaja = linea.producto.unidades_por_caja
    const pedidas = Number(linea.cantidad)
    const faltan = d && Number.isFinite(pedidas) ? pedidas - d.unidades : 0

    // Cuántas cajas habrá que abrir: media caja no existe, así que se redondea
    // hacia arriba. Se dice antes de confirmar, no después.
    if (linea.abrirSiFalta && faltan > 0 && porCaja) {
      const cajas = Math.ceil(faltan / porCaja)
      return (
        <small className="pista atencion">
          Hay {d?.unidades ?? 0} sueltas: se abrirá{cajas > 1 ? 'n' : ''} {cajas} caja
          {cajas > 1 ? 's' : ''} más ({porCaja} und c/u).
        </small>
      )
    }

    if (d && d.unidades === 0) {
      return (
        <small className="pista atencion">
          Sin unidades sueltas. Marca «Abrir una caja si no alcanza» o abre una desde Lotes
          {porCaja ? ` (1 caja = ${porCaja} und)` : ''}.
        </small>
      )
    }
    return (
      <small className="pista">
        {d ? `Disponible: ${d.unidades} unidades sueltas` : 'Salen de cajas ya abiertas'}
        {porCaja ? ` (1 caja = ${porCaja} und)` : ''}.
      </small>
    )
  }

  function mensajeVacioDe(linea: LineaBorrador): string {
    if (!ubicacionId) return 'Elige primero el almacén para ver el disponible.'
    if (linea.medida === 'UNIDAD' && !linea.abrirSiFalta) {
      return 'Ninguno tiene unidades sueltas. Marca «Abrir una caja si no alcanza».'
    }
    return 'Ningún producto con existencia coincide en este almacén.'
  }

  const totalCalculado = useMemo(
    () =>
      lineas.reduce((suma, l) => {
        const c = Number(l.cantidad)
        const v = Number(l.valorUnitario)
        return suma + (Number.isFinite(c) && Number.isFinite(v) ? c * v : 0)
      }, 0),
    [lineas],
  )

  const hayLineasPorUnidad = lineas.some((l) => l.medida === 'UNIDAD')

  function actualizarLinea(indice: number, cambios: Partial<LineaBorrador>) {
    setLineas((actuales) =>
      actuales.map((l, i) => (i === indice ? { ...l, ...cambios } : l)),
    )
  }

  function elegirProducto(indice: number, p: Producto) {
    const medida = lineas[indice]?.medida ?? 'CAJA'
    // Cantidad en blanco a propósito: la del producto anterior no aplica.
    actualizarLinea(indice, {
      producto: p,
      cantidad: '',
      // El precio de lista es una sugerencia: puede llevar descuento.
      valorUnitario: precioSugerido(p, medida),
    })
  }

  /** Al cambiar de medida se resugiere el precio: no es el mismo por caja
   *  que por unidad. Si el usuario ya lo había tocado, se respeta. */
  function cambiarMedida(indice: number, medida: Medida) {
    const linea = lineas[indice]
    const eraSugerido =
      linea.valorUnitario === '' ||
      linea.valorUnitario === precioSugerido(linea.producto, linea.medida)
    actualizarLinea(indice, {
      medida,
      ...(eraSugerido ? { valorUnitario: precioSugerido(linea.producto, medida) } : {}),
    })
  }

  /** Deja la línea en blanco conservando su medida. */
  function vaciarLinea(indice: number) {
    setLineas((actuales) =>
      actuales.map((l, i) =>
        i === indice ? { ...LINEA_VACIA, medida: l.medida } : l,
      ),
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

  function limpiar() {

    setTocado({ serie: false, numero: false })
    void sugerido.refetch()
    setSerie('')
    setNumeroDoc('')
    setDocCliente('')
    setRazonSocial('')
    setObservacion('')
    setLineas([{ ...LINEA_VACIA }])
    setResultado(null)
    setError(null)
  }

  function enviar(evento: React.FormEvent) {
    evento.preventDefault()
    setError(null)

    if (!serie.trim() || !numeroDoc.trim()) {
      setError('Indica la serie y el número del comprobante.')
      return
    }
    const doc = docCliente.trim()
    if (doc.length !== 8 && doc.length !== 11) {
      setError('El documento del cliente debe ser un DNI (8 dígitos) o un RUC (11).')
      return
    }
    if (!razonSocial.trim()) {
      setError('Indica el nombre o razón social del cliente.')
      return
    }
    if (!ubicacionId) {
      setError('Elige de qué almacén sale la mercadería.')
      return
    }

    const preparadas: LineaVentaEntrada[] = []
    for (const [i, l] of lineas.entries()) {
      if (!l.producto) {
        setError(`Falta elegir el producto de la línea ${i + 1}.`)
        return
      }
      const cantidad = Number(l.cantidad)
      if (l.cantidad === '' || Number.isNaN(cantidad) || cantidad <= 0) {
        setError(`La cantidad de la línea ${i + 1} debe ser mayor que cero.`)
        return
      }
      const valor = Number(l.valorUnitario)
      if (l.valorUnitario === '' || Number.isNaN(valor) || valor < 0) {
        setError(`El precio de la línea ${i + 1} no es válido.`)
        return
      }
      if (l.medida === 'UNIDAD' && !Number.isInteger(cantidad)) {
        setError(`Las unidades sueltas de la línea ${i + 1} deben ser un número entero.`)
        return
      }
      preparadas.push({
        producto_id: l.producto.id,
        cantidad: l.cantidad,
        valor_unitario: l.valorUnitario,
        medida: l.medida,
        abrir_si_falta: l.medida === 'UNIDAD' && l.abrirSiFalta,
      })
    }

    registrar.mutate({
      tipo_documento: tipoDocumento,
      serie: serie.trim(),
      numero: numeroDoc.trim(),
      fecha_emision: fecha,
      numero_doc_cliente: doc,
      razon_social: razonSocial.trim(),
      ubicacion_id: ubicacionId,
      lineas: preparadas,
      observacion: observacion.trim() || null,
    })
  }

  if (resultado) {
    return (
      <section className="pantalla">
        <header className="pantalla-cabecera">
          <h1>
            <CheckCircle2 size={24} aria-hidden="true" /> Venta registrada
          </h1>
          <p>
            {resultado.tipo_documento} {resultado.serie}-{resultado.numero} ·{' '}
            {resultado.cliente} ({resultado.numero_doc_cliente})
            {resultado.cliente_nuevo && ' · cliente nuevo'}
          </p>
        </header>

        <div className="tarjetas">
          <div className="tarjeta">
            <span>Subtotal</span>
            <strong>{soles(resultado.subtotal)}</strong>
          </div>
          <div className="tarjeta">
            <span>IGV</span>
            <strong>{soles(resultado.igv)}</strong>
          </div>
          <div className="tarjeta">
            <span>Total</span>
            <strong>{soles(resultado.total)}</strong>
          </div>
        </div>

        <h2 className="titulo-panel">De qué lotes salió</h2>
        <div className="rejilla-import">
          {resultado.lineas.map((l) => (
            <div key={l.producto_id} className="fila-import --ok">
              <div className="fila-import-cabecera">
                <div className="fila-import-titulo">
                  <span className="mono">{l.codigo_sku}</span>
                  <span className="fila-import-nombre">{l.producto}</span>
                </div>
                <div className="fila-import-cifras">
                  {numero(l.cantidad)} {l.medida === 'CAJA' ? 'caj' : 'und'} ×{' '}
                  {soles(l.valor_unitario)} = <strong>{soles(l.total_linea)}</strong>
                </div>
              </div>

              {l.aperturas.length > 0 && (
                <p className="aviso-info apertura-hecha" role="status">
                  <PackageOpen size={15} aria-hidden="true" />
                  {l.aperturas
                    .map(
                      (a) =>
                        `Se abrió ${a.cajas} caja${a.cajas > 1 ? 's' : ''} del lote ` +
                        `${a.codigo_lote} (${a.unidades_obtenidas} und).`,
                    )
                    .join(' ')}
                </p>
              )}

              <ul className="lista-lotes">
                {l.lotes.map((lote, i) => (
                  <li key={lote.lote_id}>
                    <span className="lote-orden">{i + 1}</span>
                    <span className="lote-datos">
                      <span className="mono">{lote.codigo_lote}</span>
                      <span className="pista">vence {fechaCorta(lote.fecha_vencimiento)}</span>
                    </span>
                    {i === 0 && l.lotes.length > 1 && (
                      <span className="pastilla-fefo">Vence primero</span>
                    )}
                    <span className="lote-cantidad">
                      {numero(lote.cantidad)} {l.medida === 'CAJA' ? 'caj' : 'und'}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="modal-acciones">
          <button type="button" onClick={limpiar}>
            Registrar otra venta
          </button>
        </div>
      </section>
    )
  }

  return (
    <section className="pantalla">
      <header className="pantalla-cabecera">
        <h1>
          <Receipt size={24} aria-hidden="true" /> Registrar venta
        </h1>
        <p>
          Emite el comprobante y descuenta el inventario en una sola operación, siempre del
          lote que vence primero.
        </p>
      </header>

      <form onSubmit={enviar} noValidate>
        {error && (
          <p className="aviso-error" role="alert">
            {error}
          </p>
        )}

        {/* Sin catálogo el buscador no encuentra nada: hay que decirlo, no
            dejar que parezca que ningún producto coincide. */}
        {productos.isError && (
          <p className="aviso-error" role="alert">
            No se pudo cargar el catálogo de productos: {mensajeDeError(productos.error)}
          </p>
        )}

        <h2 className="titulo-panel">Comprobante</h2>
        <div className="rejilla">
          <label className="campo">
            Tipo
            <select
              value={tipoDocumento}
              onChange={(e) => setTipoDocumento(e.target.value as 'BOLETA' | 'FACTURA')}
            >
              <option value="BOLETA">Boleta</option>
              <option value="FACTURA">Factura</option>
            </select>
          </label>

          <label className="campo">
            Serie
            <input
              type="text"
              value={serie}
              maxLength={10}
              onChange={(e) => {
                setTocado((t) => ({ ...t, serie: true }))
                setSerie(e.target.value.toUpperCase())
              }}
              placeholder="B001"
            />
          </label>

          <label className="campo">
            Número
            <input
              type="text"
              value={numeroDoc}
              maxLength={20}
              onChange={(e) => {
                setTocado((t) => ({ ...t, numero: true }))
                setNumeroDoc(e.target.value)
              }}
              placeholder="000123"
            />
            <small className="pista">
              {sugerido.isLoading
                ? 'Buscando el correlativo…'
                : tocado.numero
                  ? 'Escrito a mano.'
                  : 'Sigue al último emitido de esta serie.'}
            </small>
          </label>

          <label className="campo">
            Fecha de emisión
            <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
          </label>

          <div className="campo ancho">
            <BuscadorGenerico<Cliente>
              items={clientes.data ?? []}
              valor={clienteElegido}
              onElegir={(c) => {
                setDocCliente(c.ruc)
                setRazonSocial(c.razon_social)
                setClienteElegido(c)
              }}
              onLimpiar={() => setClienteElegido(null)}
              clave={(c) => c.id}
              filtrar={(c, t) => c.razon_social.toLowerCase().includes(t) || c.ruc.includes(t)}
              renderSugerencia={(c) => (
                <>
                  <span className="mono">{c.ruc}</span>
                  <span>{c.razon_social}</span>
                </>
              )}
              etiqueta="Buscar cliente existente (opcional)"
              placeholder="Busca por razón social o documento…"
              mensajeVacio="Ningún cliente coincide."
              cargando={clientes.isLoading}
            />
          </div>

          <label className="campo">
            DNI o RUC del cliente
            <input
              type="text"
              inputMode="numeric"
              value={docCliente}
              maxLength={11}
              onChange={(e) => {
                setDocCliente(e.target.value.replace(/\D/g, ''))
                setClienteElegido(null)
              }}
              placeholder="20123456789"
            />
            <small className="pista">8 dígitos si es DNI, 11 si es RUC.</small>
          </label>

          <label className="campo">
            Nombre o razón social
            <input
              type="text"
              value={razonSocial}
              maxLength={140}
              onChange={(e) => {
                setRazonSocial(e.target.value)
                setClienteElegido(null)
              }}
              placeholder="Distribuidora ACME S.A.C."
            />
            {/* En boleta de mostrador el cliente no siempre se identifica.
                No se rellena solo: hay que pedirlo expresamente. */}
            {tipoDocumento === 'BOLETA' && (
              <button
                type="button"
                className="boton-plano enlace-kpi"
                onClick={usarClienteMostrador}
              >
                <UserRound size={15} aria-hidden="true" />
                Venta sin identificar
              </button>
            )}
          </label>

          <label className="campo ancho">
            Sale de
            <select
              value={ubicacionId}
              onChange={(e) => setUbicacionId(Number(e.target.value))}
            >
              <option value={0}>Selecciona el almacén…</option>
              {almacenes.data?.map((a) => (
                <option key={a.id} value={a.ubicacion_id ?? 0}>
                  {a.nombre}
                </option>
              ))}
            </select>
          </label>
        </div>

        <h2 className="titulo-panel">Productos</h2>
        <div className="lineas-venta">
          {lineas.map((linea, i) => (
            <div key={i} className="linea-venta">
              <div className="linea-venta-producto">
                <BuscadorProducto
                  productos={catalogoDe(linea)}
                  valor={linea.producto}
                  onElegir={(p) => elegirProducto(i, p)}
                  onLimpiar={() => vaciarLinea(i)}
                  idEscaner={`lector-venta-${i}`}
                  etiqueta={`Producto ${i + 1}`}
                  cargando={productos.isLoading || stock.isLoading}
                  mensajeVacio={mensajeVacioDe(linea)}
                  detalle={(p) => detalleDe(p, linea.medida)}
                />
              </div>

              <div className="campo linea-venta-medida">
                <span className="campo-etiqueta">Se vende por</span>
                <div className="segmentado" role="group" aria-label={`Medida de la línea ${i + 1}`}>
                  <button
                    type="button"
                    className={linea.medida === 'CAJA' ? 'activo' : ''}
                    onClick={() => cambiarMedida(i, 'CAJA')}
                  >
                    <Package size={15} aria-hidden="true" /> Cajas
                  </button>
                  <button
                    type="button"
                    className={linea.medida === 'UNIDAD' ? 'activo' : ''}
                    onClick={() => cambiarMedida(i, 'UNIDAD')}
                  >
                    <PackageOpen size={15} aria-hidden="true" /> Unidades
                  </button>
                </div>

                {/* Evita el paseo a Lotes: la venta abre la caja del lote que
                    vence primero y descuenta de ahí, todo en una operación. */}
                {linea.medida === 'UNIDAD' && (
                  <label className="interruptor interruptor--compacto">
                    <input
                      type="checkbox"
                      checked={linea.abrirSiFalta}
                      onChange={(e) =>
                        actualizarLinea(i, { abrirSiFalta: e.target.checked })
                      }
                    />
                    Abrir una caja si no alcanza
                  </label>
                )}
              </div>

              <label className="campo linea-venta-cantidad">
                {linea.medida === 'CAJA' ? 'Cajas' : 'Unidades sueltas'}
                <input
                  type="number"
                  step="1"
                  min="0"
                  inputMode="numeric"
                  value={linea.cantidad}
                  onChange={(e) => actualizarLinea(i, { cantidad: e.target.value })}
                />
                {pistaDisponible(linea)}
              </label>

              <label className="campo linea-venta-precio">
                {linea.medida === 'CAJA' ? 'Precio por caja' : 'Precio por unidad'} (con IGV)
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  inputMode="decimal"
                  value={linea.valorUnitario}
                  onChange={(e) => actualizarLinea(i, { valorUnitario: e.target.value })}
                />
              </label>

              {/* Con una sola línea no se elimina la fila: se vacía. Antes
                  el botón quedaba deshabilitado y no se entendía por qué. */}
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
            Total <strong>{soles(totalCalculado)}</strong>
          </div>
        </div>

        <label className="campo ancho">
          Observación (opcional)
          <input
            type="text"
            value={observacion}
            onChange={(e) => setObservacion(e.target.value)}
            placeholder="Vendedor, condición de pago…"
          />
        </label>

        <p className="nota-modal">
          Al registrar se descuenta el stock del lote más próximo a vencer y se emite el
          comprobante. Si algún producto no alcanza, no se descuenta ninguno.
          {hayLineasPorUnidad && (
            <>
              {' '}
              Las líneas en unidades salen de cajas ya abiertas; con la casilla marcada, la
              venta abre la caja que falte del lote que vence primero.
            </>
          )}
        </p>

        {registrar.isPending && (
          <ProgresoTarea
            titulo="Registrando la venta…"
            detalle="Descontando del lote más próximo a vencer y emitiendo el comprobante."
          />
        )}

        <div className="modal-acciones">
          <button type="submit" disabled={registrar.isPending}>
            <Receipt size={16} aria-hidden="true" />
            {registrar.isPending ? 'Registrando…' : 'Registrar venta'}
          </button>
        </div>
      </form>
    </section>
  )
}
