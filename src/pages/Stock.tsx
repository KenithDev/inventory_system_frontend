/** Stock actual — RF04 */
import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import ExcelJS from 'exceljs'
import {
  corregirStockApi,
  listarCatalogoProductosApi,
  listarStockApi,
  listarLotesApi,
  listarAlmacenesApi,
  resumenStockApi,
  type EstadoStock,
  type ItemStock,
} from '../api/client'
import { SkeletonTabla, SkeletonTarjetas } from '../components/Skeleton'
import RequiereConexion, { useSinConexion } from '../components/RequiereConexion'
import { useAuthStore } from '../store/auth'
import { etiquetaMes } from '../utils/fechas'
import { Boxes, FileSpreadsheet, Pencil, Wallet } from 'lucide-react'

const COLOR_NARANJA = 'FFC2410C'
const COLOR_CARBON = 'FF1C1917'
const COLOR_GRIS = 'FF57534E'
const COLOR_LINEA = 'FFE7E5E4'
const COLOR_BANDA = 'FFFDF8F5'
const COLOR_BLANCO = 'FFFFFFFF'

const soles = (n: number) =>
  n.toLocaleString('es-PE', { style: 'currency', currency: 'PEN', maximumFractionDigits: 0 })

const ETIQUETA: Record<EstadoStock, string> = {
  CRITICO: 'Bajo el mínimo',
  BAJO: 'Cerca del mínimo',
  NORMAL: 'Normal',
}

function mensajeDeError(error: unknown): string {
  if (isAxiosError(error)) {
    const detalle = error.response?.data?.detail
    if (typeof detalle === 'string') return detalle
    if (!error.response) return 'Sin conexión con el servidor.'
  }
  return 'No se pudieron cargar las existencias.'
}

const numero = (n: number) => n.toLocaleString('es-PE', { maximumFractionDigits: 2 })

function mensajeDeCorreccion(error: unknown): string {
  if (isAxiosError(error)) {
    const detalle = error.response?.data?.detail
    if (typeof detalle === 'string') return detalle
    if (error.response?.status === 403) {
      return 'Solo el administrador puede corregir las existencias.'
    }
    if (!error.response) return 'Sin conexión con el servidor.'
  }
  return 'No se pudo guardar la corrección.'
}

export default function Stock() {
  const queryClient = useQueryClient()
  // Corregir a mano el stock es potestad del administrador: para el resto,
  // la vía es el conteo físico, que sí deja rastro.
  const esAdmin = useAuthStore((s) => s.usuario?.rol) === 'administrador'
  // El valor monetario del inventario no es un dato que almacén deba ver.
  const puedeVerValor = useAuthStore((s) => s.usuario?.rol) !== 'almacen'

  const [exportando, setExportando] = useState(false)
  const [errorExportacion, setErrorExportacion] = useState<string | null>(null)

  const [corrigiendo, setCorrigiendo] = useState<ItemStock | null>(null)
  const [cajas, setCajas] = useState('')
  const [sueltas, setSueltas] = useState('')
  const [errorCorreccion, setErrorCorreccion] = useState<string | null>(null)

  const [productoId, setProductoId] = useState(0)
  const [ubicacionId, setUbicacionId] = useState(0)
  const [estado, setEstado] = useState<EstadoStock | ''>('')
  const [soloConExistencia, setSoloConExistencia] = useState(true)
  const [soloSueltas, setSoloSueltas] = useState(false)
  const [loteId, setLoteId] = useState(0)

  const filtros = useMemo(
    () => ({
      ...(productoId ? { producto_id: productoId } : {}),
      ...(ubicacionId ? { ubicacion_id: ubicacionId } : {}),
      ...(loteId ? { lote_id: loteId } : {}),
      ...(estado ? { estado } : {}),
      solo_con_existencia: soloConExistencia,
    }),
    [productoId, ubicacionId, loteId, estado, soloConExistencia],
  )

  const stock = useQuery({
    queryKey: ['stock', filtros],
    queryFn: () => listarStockApi(filtros),
    placeholderData: (previo) => previo,
  })

  const resumen = useQuery({ queryKey: ['stock-resumen'], queryFn: resumenStockApi })

  const productos = useQuery({
    queryKey: ['productos', 'catalogo'],
    queryFn: listarCatalogoProductosApi,
  })
  const almacenes = useQuery({ queryKey: ['almacenes'], queryFn: listarAlmacenesApi })

  // Solo los lotes del producto filtrado: la lista completa son cientos.
  const lotes = useQuery({
    queryKey: ['lotes', productoId],
    queryFn: () => listarLotesApi(productoId || undefined),
  })

  const corregir = useMutation({
    mutationFn: corregirStockApi,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['stock'] })
      queryClient.invalidateQueries({ queryKey: ['stock-resumen'] })
      queryClient.invalidateQueries({ queryKey: ['lotes'] })
      cerrarCorreccion()
    },
    onError: (e) => setErrorCorreccion(mensajeDeCorreccion(e)),
  })

  function abrirCorreccion(fila: ItemStock) {
    setCorrigiendo(fila)
    setCajas(String(fila.cantidad))
    setSueltas(String(fila.unidades_sueltas))
    setErrorCorreccion(null)
  }

  function cerrarCorreccion() {
    setCorrigiendo(null)
    setErrorCorreccion(null)
  }

  function guardarCorreccion(evento: React.FormEvent) {
    evento.preventDefault()
    if (!corrigiendo) return

    const nCajas = Number(cajas)
    const nSueltas = Number(sueltas)
    if (!Number.isFinite(nCajas) || nCajas < 0) {
      setErrorCorreccion('Las cajas deben ser un número no negativo.')
      return
    }
    if (!Number.isInteger(nSueltas) || nSueltas < 0) {
      setErrorCorreccion('Las unidades sueltas deben ser un entero no negativo.')
      return
    }
    corregir.mutate({
      producto_id: corrigiendo.producto_id,
      ubicacion_id: corrigiendo.ubicacion_id,
      lote_id: corrigiendo.lote_id,
      cantidad: String(nCajas),
      unidades_sueltas: nSueltas,
    })
  }

  const sinConexion = useSinConexion()
  const hayFiltros = Boolean(productoId || ubicacionId || loteId || estado)

  // El filtro de sueltas se aplica en cliente: es una vista puntual para
  // saber qué se puede vender por unidad, no un criterio del servidor.
  const filas = useMemo(() => {
    const items = stock.data?.items ?? []
    return soloSueltas ? items.filter((i) => i.unidades_sueltas > 0) : items
  }, [stock.data, soloSueltas])

  async function exportarExcel() {
    setErrorExportacion(null)
    setExportando(true)
    try {
      const libro = new ExcelJS.Workbook()
      libro.creator = 'Sistema de Gestión de Inventarios'
      libro.created = new Date()

      const hoja = libro.addWorksheet('Stock actual', {
        views: [{ state: 'frozen', ySplit: 4 }],
      })

      const columnas: Partial<ExcelJS.Column>[] = [
        { header: 'SKU', key: 'sku', width: 12 },
        { header: 'Producto', key: 'producto', width: 28 },
        { header: 'Almacén', key: 'almacen', width: 16 },
        { header: 'Lote', key: 'lote', width: 16 },
        { header: 'Cajas cerradas', key: 'cajas', width: 15 },
        { header: 'Unidades sueltas', key: 'sueltas', width: 16 },
        { header: 'Mínimo (cajas)', key: 'minimo', width: 14 },
        ...(puedeVerValor
          ? [{ header: 'Valor de venta', key: 'valor', width: 15 } as Partial<ExcelJS.Column>]
          : []),
        { header: 'Estado', key: 'estado', width: 16 },
      ]
      hoja.columns = columnas
      const numColumnas = columnas.length

      const ahora = new Date()
      const mesActual = etiquetaMes(ahora.getFullYear(), ahora.getMonth() + 1)

      hoja.mergeCells(1, 1, 1, numColumnas)
      const titulo = hoja.getCell(1, 1)
      titulo.value = `Stock actual por producto, almacén y lote — cierre de ${mesActual}`
      titulo.font = { bold: true, size: 13, color: { argb: COLOR_CARBON } }

      hoja.mergeCells(2, 1, 2, numColumnas)
      const subtitulo = hoja.getCell(2, 1)
      const filtrosTexto = [
        productoId ? productos.data?.find((p) => p.id === productoId)?.nombre : null,
        ubicacionId ? almacenes.data?.find((a) => a.ubicacion_id === ubicacionId)?.nombre : null,
        estado ? ETIQUETA[estado] : null,
      ]
        .filter(Boolean)
        .join(' · ')
      subtitulo.value = `Generado el ${ahora.toLocaleString('es-PE')} · ${filas.length} registro(s)${filtrosTexto ? ` · Filtros: ${filtrosTexto}` : ''}`
      subtitulo.font = { italic: true, size: 10, color: { argb: COLOR_GRIS } }

      const filaEncabezado = hoja.getRow(4)
      columnas.forEach((c, indice) => {
        filaEncabezado.getCell(indice + 1).value = c.header as string
      })
      filaEncabezado.eachCell((celda) => {
        celda.font = { bold: true, color: { argb: COLOR_BLANCO } }
        celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_NARANJA } }
      })
      hoja.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: numColumnas } }

      filas.forEach((i, indice) => {
        const fila = hoja.getRow(5 + indice)
        const valores: Record<string, ExcelJS.CellValue> = {
          sku: i.codigo_sku,
          producto: i.producto,
          almacen: i.almacen,
          lote: i.codigo_lote ?? '—',
          cajas: i.cantidad,
          sueltas: i.unidades_sueltas,
          minimo: i.stock_minimo,
          estado: ETIQUETA[i.estado],
        }
        if (puedeVerValor) valores.valor = i.valor_venta ?? 0
        fila.values = columnas.map((c) => valores[c.key as string])

        if (puedeVerValor) fila.getCell('valor').numFmt = '"S/" #,##0.00'

        const bandaClara = indice % 2 === 1
        fila.eachCell({ includeEmpty: true }, (celda) => {
          celda.border = { bottom: { style: 'hair', color: { argb: COLOR_LINEA } } }
          if (bandaClara) {
            celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_BANDA } }
          }
        })
      })

      if (filas.length === 0) {
        hoja.mergeCells(5, 1, 5, numColumnas)
        hoja.getCell(5, 1).value = 'No hay existencias que coincidan con los filtros.'
      }

      const buffer = await libro.xlsx.writeBuffer()
      const enlace = document.createElement('a')
      const url = URL.createObjectURL(
        new Blob([buffer], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        }),
      )
      enlace.href = url
      enlace.download = `stock_${ahora.toISOString().slice(0, 7)}.xlsx`
      enlace.click()
      URL.revokeObjectURL(url)
    } catch (error) {
      setErrorExportacion(
        isAxiosError(error) && !error.response
          ? 'Sin conexión con el servidor.'
          : 'No se pudo generar el Excel.',
      )
    } finally {
      setExportando(false)
    }
  }

  return (
    <section className="pantalla">
      <header className="pantalla-cabecera pantalla-cabecera-fila">
        <div>
          <h1>
            <Boxes size={24} aria-hidden="true" /> Stock actual
          </h1>
          <p>Existencia por producto y ubicación, en tiempo real.</p>
        </div>
        <button
          type="button"
          onClick={() => void exportarExcel()}
          disabled={!filas.length || exportando}
        >
          <FileSpreadsheet size={16} aria-hidden="true" />
          {exportando ? 'Generando…' : 'Exportar a Excel'}
        </button>
      </header>

      <p className="pista pista-exportacion">
        El Excel refleja la existencia de ahora mismo: expórtalo el último día del mes
        para tu reporte mensual de stock.
      </p>

      {errorExportacion && (
        <p className="aviso-error" role="alert">
          {errorExportacion}
        </p>
      )}

      {sinConexion && (
        <RequiereConexion
          que="La existencia del almacén"
          onReintentar={() => {
            void stock.refetch()
            void resumen.refetch()
          }}
        />
      )}

      {!sinConexion && resumen.isLoading && <SkeletonTarjetas cantidad={4} />}

      {!sinConexion && resumen.data && (
        <div className="tarjetas">
          {puedeVerValor && resumen.data.valor_venta_total !== null && (
            <article className="tarjeta tarjeta--valor">
              <span>
                <Wallet size={15} aria-hidden="true" /> Valor del inventario
              </span>
              <strong>{soles(resumen.data.valor_venta_total)}</strong>
              <small>Si se vendiera todo a precio de lista</small>
            </article>
          )}
          <article className="tarjeta">
            <span>Cajas cerradas</span>
            <strong>{numero(resumen.data.cajas_totales)}</strong>
            <small>
              {resumen.data.unidades_sueltas_totales > 0
                ? `+ ${numero(resumen.data.unidades_sueltas_totales)} unidades sueltas`
                : 'Sin unidades sueltas'}
            </small>
          </article>
          <article className="tarjeta">
            <span>Productos con stock</span>
            <strong>{numero(resumen.data.productos_con_existencia)}</strong>
            <small>Filas producto + almacén + lote</small>
          </article>
          <article
            className={resumen.data.en_critico > 0 ? 'tarjeta alerta-critica' : 'tarjeta'}
          >
            <span>Bajo el mínimo</span>
            <strong>{numero(resumen.data.en_critico)}</strong>
            <small>
              {resumen.data.en_bajo > 0
                ? `${numero(resumen.data.en_bajo)} más cerca del mínimo`
                : 'Todo por encima del mínimo'}
            </small>
          </article>
        </div>
      )}

      {/* De dónde sale ese dinero: reparto por almacén. */}
      {puedeVerValor && !sinConexion && resumen.data && resumen.data.por_almacen.length > 0 && (
        <div className="reparto-almacenes">
          {resumen.data.por_almacen.map((a) => (
            <article key={a.almacen} className="reparto-almacen">
              <span className="reparto-nombre">{a.almacen}</span>
              <strong>{a.valor_venta !== null ? soles(a.valor_venta) : '—'}</strong>
              <span className="pista">
                {numero(a.cajas)} cajas
                {a.unidades_sueltas > 0 ? ` + ${numero(a.unidades_sueltas)} und` : ''}
              </span>
            </article>
          ))}
        </div>
      )}

      <div className="filtros">
        <select
          value={productoId}
          onChange={(e) => setProductoId(Number(e.target.value))}
          aria-label="Filtrar por producto"
        >
          <option value={0}>Todos los productos</option>
          {productos.data?.map((p) => (
            <option key={p.id} value={p.id}>
              {p.codigo_sku} — {p.nombre}
            </option>
          ))}
        </select>

        <select
          value={ubicacionId}
          onChange={(e) => setUbicacionId(Number(e.target.value))}
          aria-label="Filtrar por ubicación"
        >
          <option value={0}>Todos los almacenes</option>
          {almacenes.data?.map((a) => (
            <option key={a.id} value={a.ubicacion_id ?? 0}>
              {a.nombre}
            </option>
          ))}
        </select>

        <select
          value={loteId}
          onChange={(e) => setLoteId(Number(e.target.value))}
          aria-label="Filtrar por lote"
        >
          <option value={0}>
            {productoId ? 'Todos los lotes del producto' : 'Todos los lotes'}
          </option>
          {lotes.data?.map((l) => (
            <option key={l.id} value={l.id}>
              {l.codigo_lote} — {l.codigo_sku}
            </option>
          ))}
        </select>

        <select
          value={estado}
          onChange={(e) => setEstado(e.target.value as EstadoStock | '')}
          aria-label="Filtrar por estado"
        >
          <option value="">Todos los estados</option>
          <option value="CRITICO">Bajo el mínimo</option>
          <option value="BAJO">Cerca del mínimo</option>
          <option value="NORMAL">Normal</option>
        </select>

        <label className="interruptor">
          <input
            type="checkbox"
            checked={soloConExistencia}
            onChange={(e) => setSoloConExistencia(e.target.checked)}
          />
          Ocultar las que están en cero
        </label>

        <label className="interruptor">
          <input
            type="checkbox"
            checked={soloSueltas}
            onChange={(e) => setSoloSueltas(e.target.checked)}
          />
          Solo con unidades sueltas
        </label>

        {hayFiltros && (
          <button
            type="button"
            className="boton-plano"
            onClick={() => {
              setProductoId(0)
              setUbicacionId(0)
              setLoteId(0)
              setEstado('')
            }}
          >
            Limpiar
          </button>
        )}
      </div>

      {!sinConexion && stock.isLoading && <SkeletonTabla filas={8} columnas={5} />}

      {stock.isError && (
        <p className="aviso-error" role="alert">
          {mensajeDeError(stock.error)}
        </p>
      )}

      {!sinConexion && stock.data && (
        <>
          <div className="tabla-envoltorio">
            <table>
              <thead>
                <tr>
                  <th>Producto</th>
                  <th>Almacén</th>
                  <th>Lote</th>
                  <th className="derecha">Cajas cerradas</th>
                  <th className="derecha">Unidades sueltas</th>
                  <th className="derecha">Mínimo (cajas)</th>
                  {puedeVerValor && <th className="derecha">Valor de venta</th>}
                  <th>Estado</th>
                  {esAdmin && <th aria-label="Acciones" />}
                </tr>
              </thead>
              <tbody>
                {filas.map((i) => (
                  <tr key={`${i.producto_id}-${i.ubicacion}-${i.lote_id ?? 0}`}>
                    <td className="celda-titulo">
                      <div className="celda-codigo-barras">{i.codigo_sku}</div>
                      {i.producto}
                    </td>
                    <td data-label="Almacén">{i.almacen}</td>
                    <td className="mono" data-label="Lote">{i.codigo_lote ?? '—'}</td>
                    <td className="derecha" data-label="Cajas cerradas">
                      {numero(i.cantidad)} caj
                    </td>
                    {/* Las unidades sueltas solo aparecen tras abrir una caja
                        desde Lotes; son una existencia aparte de las cajas. */}
                    <td
                      className={i.unidades_sueltas > 0 ? 'derecha' : 'derecha muted'}
                      data-label="Unidades sueltas"
                    >
                      {i.unidades_sueltas > 0 ? `${numero(i.unidades_sueltas)} und` : '—'}
                    </td>
                    <td className="derecha muted" data-label="Mínimo (cajas)">
                      {numero(i.stock_minimo)}
                    </td>
                    {puedeVerValor && (
                      <td className="derecha" data-label="Valor de venta">
                        {i.valor_venta && i.valor_venta > 0 ? soles(i.valor_venta) : '—'}
                      </td>
                    )}
                    <td data-label="Estado">
                      <span className={`semaforo ${i.estado.toLowerCase()}`}>
                        <span className="punto" aria-hidden="true" />
                        {ETIQUETA[i.estado]}
                      </span>
                    </td>
                    {esAdmin && (
                      <td className="acciones">
                        <button
                          type="button"
                          className="boton-plano"
                          onClick={() => abrirCorreccion(i)}
                        >
                          <Pencil size={15} aria-hidden="true" />
                          Corregir
                        </button>
                      </td>
                    )}
                  </tr>
                ))}

                {filas.length === 0 && (
                  <tr>
                    <td
                      colSpan={6 + (puedeVerValor ? 1 : 0) + 1 + (esAdmin ? 1 : 0)}
                      className="vacio"
                    >
                      {soloSueltas
                        ? 'Ningún lote tiene unidades sueltas. Abre una caja desde Lotes.'
                        : hayFiltros
                          ? 'Ninguna existencia coincide con los filtros.'
                          : 'Todavía no hay existencias registradas.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="paginacion">
            <span>
              {filas.length} {filas.length === 1 ? 'registro' : 'registros'}
            </span>
            {puedeVerValor && (
              <span className="total-filtrado">
                Valor de lo mostrado{' '}
                <strong>{soles(filas.reduce((s, i) => s + (i.valor_venta ?? 0), 0))}</strong>
              </span>
            )}
          </div>
        </>
      )}

      {corrigiendo && (
        <div
          className="modal-fondo"
          role="dialog"
          aria-modal="true"
          aria-label="Corregir existencia"
        >
          <form className="modal" onSubmit={guardarCorreccion} noValidate>
            <h2>
              <Pencil size={20} aria-hidden="true" /> Corregir existencia
            </h2>
            <p>
              <strong>{corrigiendo.producto}</strong> en {corrigiendo.almacen}
              {corrigiendo.codigo_lote ? `, lote ${corrigiendo.codigo_lote}` : ''}.
            </p>

            {errorCorreccion && (
              <p className="aviso-error" role="alert">
                {errorCorreccion}
              </p>
            )}

            <div className="rejilla">
              <label className="campo">
                Cajas cerradas
                <input
                  type="number"
                  step="1"
                  min="0"
                  inputMode="numeric"
                  value={cajas}
                  onChange={(e) => setCajas(e.target.value)}
                  autoFocus
                />
              </label>

              <label className="campo">
                Unidades sueltas
                <input
                  type="number"
                  step="1"
                  min="0"
                  inputMode="numeric"
                  value={sueltas}
                  onChange={(e) => setSueltas(e.target.value)}
                />
                <small className="pista">
                  {corrigiendo.unidades_por_caja
                    ? `1 caja = ${corrigiendo.unidades_por_caja} und.`
                    : 'Unidades de cajas ya abiertas.'}
                </small>
              </label>
            </div>

            {/* Es una escotilla de emergencia y conviene que se note: el
                kardex no registrará este cambio y el conteo físico dejará de
                detectar la diferencia que estás tapando. */}
            <p className="nota-modal atencion">
              Esta corrección escribe el stock directamente, sin movimiento de
              kardex. Para diferencias del día a día usa el conteo físico: deja
              rastro y es lo que alimenta el indicador de exactitud.
            </p>

            <div className="modal-acciones">
              <button type="button" className="boton-plano" onClick={cerrarCorreccion}>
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
