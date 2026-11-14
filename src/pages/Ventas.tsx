/** Cuánto se vendió en un periodo, con su desglose. */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import { BarChart3, Ban, CalendarRange, Search } from 'lucide-react'
import ExcelJS from 'exceljs'
import {
  anularVentaApi,
  exportarVentasApi,
  listarComprobantesApi,
  resumenVentasApi,
  type DocumentoVenta,
  type ResumenVentas,
  type TotalPorPeriodo,
} from '../api/client'
import { SkeletonTabla, SkeletonTarjetas } from '../components/Skeleton'
import EstadoVacio from '../components/EstadoVacio'
import ExportarRango from '../components/ExportarRango'
import { useAuthStore } from '../store/auth'
import { descargarExcel, type ColumnaExcel, type Referencias } from '../utils/excel'
import {
  COLUMNAS_INVENTARIO,
  HOJA_INVENTARIO,
  columnaInventario,
} from '../utils/inventarioSemanal'

const HOJA_SEMANAL = 'semanal_rm'
const HOJA_DETALLE = 'detalle_ventas'

/** Suma de una columna del detalle para la semana de esta fila. */
const sumaDeLaSemana = (clave: string) => (r: Referencias) =>
  `SUMIF(${r.columna(HOJA_DETALLE, 'semana')},${r.celda('semana')},` +
  `${r.columna(HOJA_DETALLE, clave)})`

/** Ficha RM: por semana, ventas e inventario al abrir y cerrar (S/).
 *  Lo vendido suma el detalle, para que se vea su origen. */
const COLUMNAS_SEMANAL: ColumnaExcel[] = [
  { clave: 'semana', tipo: 'texto', ancho: 25 },
  { clave: 'fecha_inicio', tipo: 'fecha', ancho: 13 },
  { clave: 'fecha_fin', tipo: 'fecha', ancho: 13 },
  { clave: 'cajas_vendidas', tipo: 'decimal', ancho: 16, formula: sumaDeLaSemana('cajas') },
  {
    clave: 'unidades_vendidas',
    tipo: 'entero',
    ancho: 19,
    formula: sumaDeLaSemana('unidades'),
  },
  {
    clave: 'ventas_soles',
    tipo: 'soles',
    ancho: 18,
    formula: sumaDeLaSemana('importe_soles'),
  },
  columnaInventario('inicio'),
  columnaInventario('fin'),
]

/** Cada venta no anulada: cajas (o latas sueltas) por su precio. El importe
 *  es una fórmula sobre ellas. */
const COLUMNAS_DETALLE: ColumnaExcel[] = [
  { clave: 'semana', tipo: 'texto', ancho: 25 },
  { clave: 'fecha', tipo: 'fechaHora', ancho: 17 },
  { clave: 'comprobante', tipo: 'texto', ancho: 20 },
  { clave: 'cliente', tipo: 'texto', ancho: 28 },
  { clave: 'codigo_sku', tipo: 'texto' },
  { clave: 'producto', tipo: 'texto', ancho: 32 },
  { clave: 'cajas', tipo: 'decimal' },
  { clave: 'precio_por_caja', tipo: 'soles', ancho: 16 },
  { clave: 'unidades', tipo: 'entero' },
  { clave: 'precio_por_unidad', tipo: 'soles', ancho: 18 },
  {
    clave: 'importe_soles',
    tipo: 'soles',
    ancho: 16,
    formula: (r) =>
      `${r.celda('cajas')}*${r.celda('precio_por_caja')}` +
      `+${r.celda('unidades')}*${r.celda('precio_por_unidad')}`,
  },
]

async function exportarVentas(desde: string, hasta: string) {
  const datos = await exportarVentasApi({ desde: desde || undefined, hasta: hasta || undefined })
  const sufijo = desde || hasta ? `_${desde || 'inicio'}_a_${hasta || 'hoy'}` : ''
  await descargarExcel(`ventas_rm${sufijo}.xlsx`, [
    { nombre: HOJA_SEMANAL, columnas: COLUMNAS_SEMANAL, filas: datos.semanal },
    { nombre: HOJA_DETALLE, columnas: COLUMNAS_DETALLE, filas: datos.detalle },
    { nombre: HOJA_INVENTARIO, columnas: COLUMNAS_INVENTARIO, filas: datos.inventario },
  ])
}

const COLOR_NARANJA = 'FFC2410C'
const COLOR_CARBON = 'FF1C1917'
const COLOR_GRIS = 'FF57534E'
const COLOR_LINEA = 'FFE7E5E4'
const COLOR_BANDA = 'FFFDF8F5'
const COLOR_BLANCO = 'FFFFFFFF'

/** El listado de comprobantes pagina de a 50: para exportar todo el rango
 *  hay que recorrer todas las páginas, no solo la primera pantalla.
 *  El backend limita `tamano` a 100 como máximo (`app/core/paginacion.py`);
 *  pedir más revienta con 422 y el Excel nunca llega a generarse. */
async function obtenerTodosLosComprobantes(desde: string, hasta: string) {
  const TAMANO = 100
  const items: DocumentoVenta[] = []
  let pagina = 1
  while (true) {
    const respuesta = await listarComprobantesApi({ desde, hasta, pagina, tamano: TAMANO })
    items.push(...respuesta.items)
    if (pagina >= respuesta.paginas || respuesta.items.length === 0) break
    pagina += 1
  }
  return items
}

function agregarTablaResumen(
  hoja: ExcelJS.Worksheet,
  filaInicio: number,
  titulo: string,
  primeraColumna: string,
  filas: TotalPorPeriodo[],
): number {
  hoja.mergeCells(filaInicio, 1, filaInicio, 5)
  const celdaTitulo = hoja.getCell(filaInicio, 1)
  celdaTitulo.value = titulo
  celdaTitulo.font = { bold: true, size: 12, color: { argb: COLOR_CARBON } }

  const filaEncabezado = hoja.getRow(filaInicio + 1)
  filaEncabezado.values = [primeraColumna, 'Comprobantes', 'Cajas', 'Unidades', 'Total']
  filaEncabezado.eachCell((celda) => {
    celda.font = { bold: true, color: { argb: COLOR_BLANCO } }
    celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_NARANJA } }
  })

  filas.forEach((f, indice) => {
    const fila = hoja.getRow(filaInicio + 2 + indice)
    fila.values = [f.etiqueta, f.comprobantes, Number(f.cajas), f.unidades, Number(f.total)]
    fila.getCell(5).numFmt = '"S/" #,##0.00'
    if (indice % 2 === 1) {
      fila.eachCell({ includeEmpty: true }, (celda) => {
        celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_BANDA } }
      })
    }
  })

  if (filas.length === 0) {
    const celdaVacia = hoja.getCell(filaInicio + 2, 1)
    celdaVacia.value = 'Sin datos en el periodo.'
    celdaVacia.font = { italic: true, color: { argb: COLOR_GRIS } }
  }

  return filaInicio + 2 + Math.max(filas.length, 1) + 1
}

const soles = (n: string | number) =>
  Number(n).toLocaleString('es-PE', { style: 'currency', currency: 'PEN' })

const numero = (n: string | number) =>
  Number(n).toLocaleString('es-PE', { maximumFractionDigits: 0 })

function iso(d: Date): string {
  const mes = String(d.getMonth() + 1).padStart(2, '0')
  const dia = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mes}-${dia}`
}

/** Atajos habituales: evitan teclear fechas para las consultas de siempre. */
function rangosRapidos(): { etiqueta: string; desde: string; hasta: string }[] {
  const hoy = new Date()
  const primerDiaDelMes = new Date(hoy.getFullYear(), hoy.getMonth(), 1)
  const primerDiaMesAnterior = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1)
  const ultimoDiaMesAnterior = new Date(hoy.getFullYear(), hoy.getMonth(), 0)
  const haceUnAnio = new Date(hoy.getFullYear() - 1, hoy.getMonth(), hoy.getDate())

  return [
    { etiqueta: 'Este mes', desde: iso(primerDiaDelMes), hasta: iso(hoy) },
    {
      etiqueta: 'Mes anterior',
      desde: iso(primerDiaMesAnterior),
      hasta: iso(ultimoDiaMesAnterior),
    },
    { etiqueta: 'Este año', desde: iso(new Date(hoy.getFullYear(), 0, 1)), hasta: iso(hoy) },
    { etiqueta: 'Últimos 12 meses', desde: iso(haceUnAnio), hasta: iso(hoy) },
  ]
}

function mensajeDeAnulacion(error: unknown): string {
  if (isAxiosError(error)) {
    const detalle = error.response?.data?.detail
    if (typeof detalle === 'string') return detalle
    if (error.response?.status === 403) {
      return 'Solo el administrador puede anular comprobantes.'
    }
    if (!error.response) return 'Sin conexión con el servidor.'
  }
  return 'No se pudo anular el comprobante.'
}

function fechaCorta(iso: string): string {
  const [anio, mes, dia] = iso.split('-')
  return `${dia}/${mes}/${anio}`
}

function mensajeDeError(error: unknown): string {
  if (isAxiosError(error)) {
    const detalle = error.response?.data?.detail
    if (typeof detalle === 'string') return detalle
    if (!error.response) return 'Sin conexión con el servidor.'
  }
  return 'No se pudo cargar el resumen de ventas.'
}

function mensajeDeErrorExportacion(error: unknown): string {
  if (isAxiosError(error)) {
    const detalle = error.response?.data?.detail
    if (typeof detalle === 'string') return detalle
    if (!error.response) return 'Sin conexión con el servidor.'
  }
  return 'No se pudo generar el Excel.'
}

/** Traduce "2026-08" a "agosto 2026"; el resto de etiquetas pasan tal cual. */
const NOMBRE_MES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
]

function etiquetaLegible(texto: string): string {
  const mes = /^(\d{4})-(\d{2})$/.exec(texto)
  if (!mes) return texto
  return `${NOMBRE_MES[Number(mes[2]) - 1]} ${mes[1]}`
}

function TablaDesglose({
  titulo,
  filas,
  primeraColumna,
}: {
  titulo: string
  filas: TotalPorPeriodo[]
  primeraColumna: string
}) {
  if (filas.length === 0) return null

  return (
    <div className="panel-desglose">
      <h2 className="titulo-panel">{titulo}</h2>
      <div className="tabla-envoltorio">
        <table>
          <thead>
            <tr>
              <th>{primeraColumna}</th>
              <th className="derecha">Comprobantes</th>
              <th className="derecha">Cajas</th>
              <th className="derecha">Unidades</th>
              <th className="derecha">Total</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.etiqueta}>
                <td className="celda-titulo">{etiquetaLegible(f.etiqueta)}</td>
                <td className="derecha" data-label="Comprobantes">
                  {f.comprobantes}
                </td>
                <td className="derecha" data-label="Cajas">
                  {numero(f.cajas)}
                </td>
                <td className="derecha" data-label="Unidades">
                  {f.unidades > 0 ? numero(f.unidades) : '—'}
                </td>
                <td className="derecha celda-total" data-label="Total">
                  <strong>{soles(f.total)}</strong>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export default function Ventas() {
  const atajos = rangosRapidos()
  const queryClient = useQueryClient()
  // Anular una venta devuelve mercadería al almacén: es potestad del admin.
  const esAdmin = useAuthStore((s) => s.usuario?.rol) === 'administrador'

  const [anulando, setAnulando] = useState<DocumentoVenta | null>(null)
  const [motivo, setMotivo] = useState('')
  const [errorAnulacion, setErrorAnulacion] = useState<string | null>(null)
  const [exportando, setExportando] = useState(false)
  const [errorExportacion, setErrorExportacion] = useState<string | null>(null)

  const [borrador, setBorrador] = useState({
    desde: atajos[0].desde,
    hasta: atajos[0].hasta,
  })
  const [rango, setRango] = useState(borrador)

  const resumen = useQuery({
    queryKey: ['ventas-resumen', rango],
    queryFn: () => resumenVentasApi(rango.desde, rango.hasta),
    placeholderData: (previo) => previo,
  })

  const comprobantes = useQuery({
    queryKey: ['comprobantes', rango],
    queryFn: () => listarComprobantesApi({ desde: rango.desde, hasta: rango.hasta }),
    placeholderData: (previo) => previo,
  })

  const anular = useMutation({
    mutationFn: ({ id, motivo: texto }: { id: number; motivo: string }) =>
      anularVentaApi(id, texto),
    onSuccess: () => {
      // La mercadería vuelve al lote: el stock y el kardex también cambian.
      queryClient.invalidateQueries({ queryKey: ['comprobantes'] })
      queryClient.invalidateQueries({ queryKey: ['ventas-resumen'] })
      queryClient.invalidateQueries({ queryKey: ['stock'] })
      queryClient.invalidateQueries({ queryKey: ['movimientos'] })
      queryClient.invalidateQueries({ queryKey: ['lotes'] })
      setAnulando(null)
      setMotivo('')
    },
    onError: (e) => setErrorAnulacion(mensajeDeAnulacion(e)),
  })

  function confirmarAnulacion(evento: React.FormEvent) {
    evento.preventDefault()
    if (!anulando) return
    if (motivo.trim().length < 3) {
      setErrorAnulacion('Explica por qué se anula: queda registrado en el kardex.')
      return
    }
    anular.mutate({ id: anulando.id, motivo: motivo.trim() })
  }

  const rangoInvertido = borrador.hasta < borrador.desde

  function consultar(evento: React.FormEvent) {
    evento.preventDefault()
    if (rangoInvertido) return
    setRango(borrador)
  }

  function aplicarAtajo(desde: string, hasta: string) {
    setBorrador({ desde, hasta })
    setRango({ desde, hasta })
  }

  async function exportarExcel(resumenDatos: ResumenVentas) {
    setErrorExportacion(null)
    setExportando(true)
    try {
      const detalle = await obtenerTodosLosComprobantes(rango.desde, rango.hasta)

      const libro = new ExcelJS.Workbook()
      libro.creator = 'Sistema de Gestión de Inventarios'
      libro.created = new Date()

      const hojaResumen = libro.addWorksheet('Resumen')
      hojaResumen.columns = [
        { width: 22 }, { width: 14 }, { width: 12 }, { width: 12 }, { width: 16 },
      ]
      hojaResumen.mergeCells(1, 1, 1, 5)
      const titulo = hojaResumen.getCell(1, 1)
      titulo.value = `Ventas del ${fechaCorta(rango.desde)} al ${fechaCorta(rango.hasta)}`
      titulo.font = { bold: true, size: 13, color: { argb: COLOR_CARBON } }
      hojaResumen.mergeCells(2, 1, 2, 5)
      const subtitulo = hojaResumen.getCell(2, 1)
      subtitulo.value = `Generado el ${new Date().toLocaleString('es-PE')} · ${resumenDatos.comprobantes} comprobante(s) · Total ${soles(resumenDatos.total)}`
      subtitulo.font = { italic: true, size: 10, color: { argb: COLOR_GRIS } }

      let fila = 4
      fila = agregarTablaResumen(hojaResumen, fila, 'Por mes', 'Mes', resumenDatos.por_mes)
      fila = agregarTablaResumen(hojaResumen, fila, 'Por almacén', 'Almacén', resumenDatos.por_almacen)
      agregarTablaResumen(hojaResumen, fila, 'Por producto', 'Producto', resumenDatos.por_producto)

      const hojaDetalle = libro.addWorksheet('Comprobantes', {
        views: [{ state: 'frozen', ySplit: 1 }],
      })
      hojaDetalle.columns = [
        { header: 'Comprobante', key: 'comprobante', width: 16 },
        { header: 'Tipo', key: 'tipo', width: 10 },
        { header: 'Fecha', key: 'fecha', width: 13 },
        { header: 'Cliente', key: 'cliente', width: 28 },
        { header: 'Almacén', key: 'almacen', width: 16 },
        { header: 'Subtotal', key: 'subtotal', width: 13 },
        { header: 'IGV', key: 'igv', width: 11 },
        { header: 'Total', key: 'total', width: 13 },
        { header: 'Estado', key: 'estado', width: 26 },
      ]
      hojaDetalle.getRow(1).eachCell((celda) => {
        celda.font = { bold: true, color: { argb: COLOR_BLANCO } }
        celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_NARANJA } }
      })
      hojaDetalle.autoFilter = { from: 'A1', to: 'I1' }

      detalle.forEach((d, indice) => {
        const filaDetalle = hojaDetalle.addRow({
          comprobante: `${d.serie}-${d.numero}`,
          tipo: d.tipo_documento === 'BOLETA' ? 'Boleta' : 'Factura',
          fecha: new Date(d.fecha_emision),
          cliente: d.cliente,
          almacen: d.almacen,
          subtotal: Number(d.subtotal),
          igv: Number(d.igv),
          total: Number(d.total),
          estado: d.anulado_en
            ? `Anulado${d.motivo_anulacion ? `: ${d.motivo_anulacion}` : ''}`
            : 'Vigente',
        })
        filaDetalle.getCell('fecha').numFmt = 'dd/mm/yyyy'
        ;['subtotal', 'igv', 'total'].forEach((clave) => {
          filaDetalle.getCell(clave).numFmt = '"S/" #,##0.00'
        })
        if (indice % 2 === 1) {
          filaDetalle.eachCell({ includeEmpty: true }, (celda) => {
            celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_BANDA } }
          })
        }
        filaDetalle.eachCell({ includeEmpty: true }, (celda) => {
          celda.border = { bottom: { style: 'hair', color: { argb: COLOR_LINEA } } }
        })
      })

      if (detalle.length === 0) {
        hojaDetalle.mergeCells(2, 1, 2, 9)
        hojaDetalle.getCell(2, 1).value = 'No hay comprobantes en este periodo.'
      }

      const buffer = await libro.xlsx.writeBuffer()
      const enlace = document.createElement('a')
      const url = URL.createObjectURL(
        new Blob([buffer], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        }),
      )
      enlace.href = url
      enlace.download = `ventas_${rango.desde}_a_${rango.hasta}.xlsx`
      enlace.click()
      URL.revokeObjectURL(url)
    } catch (error) {
      setErrorExportacion(mensajeDeErrorExportacion(error))
    } finally {
      setExportando(false)
    }
  }

  const datos = resumen.data
  const sinVentas = datos !== undefined && datos.comprobantes === 0

  return (
    <section className="pantalla">
      <header className="pantalla-cabecera pantalla-cabecera-fila">
        <div>
          <h1>
            <BarChart3 size={24} aria-hidden="true" /> Ventas por periodo
          </h1>
          <p>Cuánto se vendió entre dos fechas, con el detalle por mes, almacén y producto.</p>
        </div>
        <div className="acciones-cabecera">
          <button
            type="button"
            onClick={() => datos && void exportarExcel(datos)}
            disabled={!datos || sinVentas || exportando}
          >
            {exportando ? 'Generando…' : 'Exportar a Excel'}
          </button>
        </div>
      </header>

      <ExportarRango etiqueta="Exportar datos" onExportar={exportarVentas} />

      {errorExportacion && (
        <p className="aviso-error" role="alert">
          {errorExportacion}
        </p>
      )}

      <form className="filtros" onSubmit={consultar}>
        <label className="campo">
          Desde
          <input
            type="date"
            value={borrador.desde}
            onChange={(e) => setBorrador((b) => ({ ...b, desde: e.target.value }))}
          />
        </label>

        <label className="campo">
          Hasta
          <input
            type="date"
            value={borrador.hasta}
            onChange={(e) => setBorrador((b) => ({ ...b, hasta: e.target.value }))}
          />
        </label>

        <button type="submit" disabled={rangoInvertido}>
          <Search size={16} aria-hidden="true" />
          Consultar
        </button>
      </form>

      {rangoInvertido && (
        <p className="aviso-error" role="alert">
          La fecha final no puede ser anterior a la inicial.
        </p>
      )}

      <div className="atajos-rango">
        <CalendarRange size={15} aria-hidden="true" />
        {atajos.map((a) => (
          <button
            key={a.etiqueta}
            type="button"
            className={
              rango.desde === a.desde && rango.hasta === a.hasta
                ? 'boton-plano activo'
                : 'boton-plano'
            }
            onClick={() => aplicarAtajo(a.desde, a.hasta)}
          >
            {a.etiqueta}
          </button>
        ))}
      </div>

      {resumen.isLoading && <SkeletonTarjetas cantidad={3} />}

      {resumen.isError && (
        <p className="aviso-error" role="alert">
          {mensajeDeError(resumen.error)}
        </p>
      )}

      {datos && (
        <div className="tarjetas">
          <article className="tarjeta tarjeta--valor">
            <span>Vendido en el periodo</span>
            <strong>{soles(datos.total)}</strong>
            <small>Con IGV incluido</small>
          </article>
          <article className="tarjeta">
            <span>Comprobantes</span>
            <strong>{datos.comprobantes}</strong>
            <small>Boletas y facturas emitidas</small>
          </article>
          <article className="tarjeta">
            <span>Cajas vendidas</span>
            <strong>{numero(datos.cajas)}</strong>
            <small>
              {datos.unidades > 0
                ? `+ ${numero(datos.unidades)} unidades sueltas`
                : 'Sin ventas por unidad'}
            </small>
          </article>
        </div>
      )}

      {resumen.isLoading && <SkeletonTabla filas={6} columnas={5} />}

      {sinVentas ? (
        <EstadoVacio
          icono={BarChart3}
          titulo="No hay ventas en ese periodo"
          detalle="Prueba con otro rango de fechas, o registra una venta desde el módulo de ventas."
        />
      ) : (
        datos && (
          <>
            <TablaDesglose titulo="Por mes" filas={datos.por_mes} primeraColumna="Mes" />
            <TablaDesglose
              titulo="Por almacén"
              filas={datos.por_almacen}
              primeraColumna="Almacén"
            />
            <TablaDesglose
              titulo="Por producto"
              filas={datos.por_producto}
              primeraColumna="Producto"
            />
          </>
        )
      )}

      {/* Los comprobantes uno a uno: es donde se anula, y donde se ve qué se
          anuló. El resumen de arriba ya no los cuenta. */}
      {(comprobantes.data?.items.length ?? 0) > 0 && (
        <div className="panel-desglose">
          <h2 className="titulo-panel">Comprobantes del periodo</h2>
          <div className="tabla-envoltorio">
            <table>
              <thead>
                <tr>
                  <th>Comprobante</th>
                  <th>Fecha</th>
                  <th>Cliente</th>
                  <th>Almacén</th>
                  <th className="derecha">Total</th>
                  <th>Estado</th>
                  {esAdmin && <th aria-label="Acciones" />}
                </tr>
              </thead>
              <tbody>
                {comprobantes.data?.items.map((d) => (
                  <tr key={d.id} className={d.anulado_en ? 'fila-anulada' : undefined}>
                    <td className="celda-titulo">
                      <span className="mono">
                        {d.serie}-{d.numero}
                      </span>
                      <div className="pista">{d.tipo_documento.toLowerCase()}</div>
                    </td>
                    <td data-label="Fecha">{fechaCorta(d.fecha_emision)}</td>
                    <td data-label="Cliente">{d.cliente}</td>
                    <td data-label="Almacén">{d.almacen}</td>
                    <td className="derecha celda-total" data-label="Total">
                      <strong>{soles(d.total)}</strong>
                    </td>
                    <td data-label="Estado">
                      {d.anulado_en ? (
                        <span className="pastilla-vencimiento vencido">
                          Anulado
                          {d.motivo_anulacion ? `: ${d.motivo_anulacion}` : ''}
                        </span>
                      ) : (
                        <span className="muted">Vigente</span>
                      )}
                    </td>
                    {esAdmin && (
                      <td className="acciones">
                        {!d.anulado_en && (
                          <button
                            type="button"
                            className="boton-plano peligro"
                            onClick={() => {
                              setErrorAnulacion(null)
                              setMotivo('')
                              setAnulando(d)
                            }}
                          >
                            <Ban size={15} aria-hidden="true" />
                            Anular
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {anulando && (
        <div
          className="modal-fondo"
          role="dialog"
          aria-modal="true"
          aria-label="Anular comprobante"
        >
          <form className="modal" onSubmit={confirmarAnulacion} noValidate>
            <h2>
              <Ban size={20} aria-hidden="true" /> Anular {anulando.serie}-{anulando.numero}
            </h2>
            <p>
              De <strong>{anulando.cliente}</strong> por {soles(anulando.total)}. La
              mercadería vuelve al lote del que salió y el comprobante deja de sumar en los
              reportes.
            </p>

            {errorAnulacion && (
              <p className="aviso-error" role="alert">
                {errorAnulacion}
              </p>
            )}

            <label className="campo ancho">
              Motivo
              <input
                type="text"
                value={motivo}
                maxLength={200}
                autoFocus
                onChange={(e) => setMotivo(e.target.value)}
                placeholder="Error de digitación, devolución del cliente…"
              />
              <small className="pista">Queda escrito en el asiento de reverso.</small>
            </label>

            <div className="modal-acciones">
              <button
                type="button"
                className="boton-plano"
                onClick={() => setAnulando(null)}
              >
                Cancelar
              </button>
              <button type="submit" className="peligro" disabled={anular.isPending}>
                {anular.isPending ? 'Anulando…' : 'Anular comprobante'}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  )
}
