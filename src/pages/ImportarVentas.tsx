/** Importar el Excel de ventas del facturador: concilia y descuenta con FEFO. */
import { useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import {
  confirmarVentasApi,
  esTimeout,
  listarAlmacenesApi,
  previsualizarVentasApi,
  type PrevisualizacionImportacion,
  type ProductoConciliado,
  type ResultadoImportacion,
} from '../api/client'
import { useQuery } from '@tanstack/react-query'
import { ProgresoTarea } from '../components/ProgresoTarea'
import { FileSpreadsheet, PackageMinus, Scissors } from 'lucide-react'

function numero(valor: string | number, decimales = 2): string {
  return Number(valor).toLocaleString('es-PE', {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimales,
  })
}

function soles(valor: string | number): string {
  return `S/ ${Number(valor).toLocaleString('es-PE', { minimumFractionDigits: 2 })}`
}

function fechaCorta(iso: string | null): string {
  if (!iso) return '—'
  return new Date(`${iso}T00:00:00`).toLocaleDateString('es-PE', {
    day: '2-digit',
    month: 'short',
  })
}

function diasPara(iso: string | null): number | null {
  if (!iso) return null
  const dias = Math.ceil(
    (new Date(`${iso}T00:00:00`).getTime() - Date.now()) / 86_400_000,
  )
  return dias
}

function mensajeDeError(error: unknown): string {
  if (esTimeout(error)) {
    return (
      'La respuesta del servidor está tardando más de lo previsto, pero la importación ' +
      'probablemente SÍ se completó. No vuelvas a subir el archivo: revisa primero el stock ' +
      'o el kardex. Si los movimientos ya están, todo salió bien.'
    )
  }
  if (isAxiosError(error)) {
    const detalle = error.response?.data?.detail
    if (typeof detalle === 'string') return detalle
    if (Array.isArray(detalle) && detalle.length) {
      return detalle.map((d: { msg?: string }) => d.msg).filter(Boolean).join(' · ')
    }
    if (!error.response) return 'Sin conexión con el servidor.'
  }
  return 'No se pudo procesar el archivo.'
}

/** Cuánto se descuenta de este producto, en cajas y en unidades sueltas. */
function comoCajasYUnidades(cantidad: string, unidadesPorCaja: number | null): string {
  const cajas = Number(cantidad)
  if (!unidadesPorCaja || Number.isNaN(cajas)) return `${numero(cantidad)} cajas`
  const enteras = Math.floor(cajas)
  const sueltas = Math.round((cajas - enteras) * unidadesPorCaja)
  if (sueltas === 0) return `${numero(enteras, 0)} caja${enteras === 1 ? '' : 's'}`
  if (enteras === 0) return `${sueltas} unidad${sueltas === 1 ? '' : 'es'}`
  return `${numero(enteras, 0)} cajas + ${sueltas} unidad${sueltas === 1 ? '' : 'es'}`
}

interface FilaProps {
  item: ProductoConciliado
  tono: 'ok' | 'aviso' | 'error'
}

function FilaConciliada({ item, tono }: FilaProps) {
  const [abierto, setAbierto] = useState(false)
  const disponible = Number(item.stock_disponible)
  const pedido = Number(item.cantidad_total)
  const porcentaje = disponible > 0 ? Math.min(100, (pedido / disponible) * 100) : 100
  const hayPlan = item.plan_fefo.length > 0

  return (
    <div className={`fila-import fila-import--${tono}`}>
      <div className="fila-import-cabecera">
        <div className="fila-import-titulo">
          <strong>{item.codigo_sku}</strong>
          {item.marca && <span className="etiqueta-marca">{item.marca}</span>}
          {/* El código del archivo no existe en el catálogo y se resolvió por
              el nombre impreso en el comprobante. Conviene mirarlo antes de
              confirmar: es la única línea que el sistema dedujo. */}
          {item.emparejado_por === 'NOMBRE' && (
            <span className="etiqueta-deducida" title="Revisa que sea el producto correcto">
              por nombre
              {item.similitud !== null && ` · ${Math.round(item.similitud * 100)}%`}
            </span>
          )}
          <div className="fila-import-nombre">{item.nombre}</div>
          {item.emparejado_por === 'NOMBRE' && (
            <div className="pista">En el archivo: «{item.nombre_archivo}»</div>
          )}
        </div>
        <div className="fila-import-cifras">
          <strong>{comoCajasYUnidades(item.cantidad_total, item.unidades_por_caja)}</strong>
          <span>
            {item.lineas} {item.lineas === 1 ? 'venta' : 'ventas'} · {soles(item.total_importe)}
          </span>
        </div>
      </div>

      <div className="barra-descuento" aria-hidden="true">
        <div className={`barra-descuento-relleno barra-${tono}`} style={{ width: `${porcentaje}%` }} />
      </div>
      <div className="barra-descuento-pie">
        <span>
          Se descuenta <strong>{numero(item.cantidad_total)}</strong> de{' '}
          {numero(item.stock_disponible)} disponibles
        </span>
        {Number(item.faltante) > 0 && (
          <span className="faltante">Faltan {numero(item.faltante)}</span>
        )}
      </div>

      {hayPlan && (
        <>
          <button
            type="button"
            className="boton-plano boton-desglose"
            onClick={() => setAbierto((v) => !v)}
            aria-expanded={abierto}
          >
            {abierto ? 'Ocultar' : 'Ver'} de qué{' '}
            {item.plan_fefo.length === 1
              ? 'lote sale'
              : `${item.plan_fefo.length} lotes sale`}
          </button>

          {abierto && (
            <>
              {item.plan_fefo.length > 1 && (
                <p className="progreso-detalle">
                  Se reparte entre {item.plan_fefo.length} lotes: primero se agota el que
                  vence antes y el resto sale del siguiente.
                </p>
              )}
              <ul className="lista-lotes">
              {item.plan_fefo.map((lote, indice) => {
                const dias = diasPara(lote.fecha_vencimiento)
                return (
                  <li key={lote.lote_id}>
                    <span className="lote-orden">{indice + 1}</span>
                    <div className="lote-datos">
                      <strong>{lote.codigo_lote}</strong>
                      <span className="muted">
                        Vence {fechaCorta(lote.fecha_vencimiento)}
                        {dias !== null && ` · en ${dias} día${dias === 1 ? '' : 's'}`}
                      </span>
                    </div>
                    {indice === 0 && item.plan_fefo.length > 1 && (
                      <span className="pastilla-fefo">Vence primero</span>
                    )}
                    <span className="lote-cantidad">{numero(lote.cantidad)}</span>
                  </li>
                )
              })}
              </ul>
            </>
          )}
        </>
      )}
    </div>
  )
}

export default function ImportarVentas() {
  const entradaArchivo = useRef<HTMLInputElement>(null)
  const [archivo, setArchivo] = useState<File | null>(null)
  const [ubicacionId, setUbicacionId] = useState(0)
  const [previa, setPrevia] = useState<PrevisualizacionImportacion | null>(null)
  const [resultado, setResultado] = useState<ResultadoImportacion | null>(null)

  const almacenes = useQuery({
    queryKey: ['almacenes'],
    queryFn: listarAlmacenesApi,
  })

  const previsualizar = useMutation({
    mutationFn: () => previsualizarVentasApi(archivo!, ubicacionId),
    onSuccess: (datos) => {
      setPrevia(datos)
      setResultado(null)
    },
  })

  const confirmar = useMutation({
    mutationFn: () => confirmarVentasApi(archivo!, ubicacionId, previa!.hash_archivo),
    onSuccess: (datos) => {
      setResultado(datos)
      setPrevia(null)
    },
  })

  function elegirArchivo(nuevo: File | null) {
    setArchivo(nuevo)
    setPrevia(null)
    setResultado(null)
    previsualizar.reset()
    confirmar.reset()
  }

  const listoParaAnalizar = Boolean(archivo) && ubicacionId > 0

  // Cuántos productos se resolvieron por parecido de texto en vez de por
  // código: son los que conviene revisar antes de confirmar.
  const deducidos = (previa?.coinciden ?? []).filter(
    (x) => x.emparejado_por === 'NOMBRE',
  ).length

  return (
    <section className="pantalla">
      <header className="pantalla-cabecera">
        <h1>
          <FileSpreadsheet size={24} aria-hidden="true" /> Importar ventas
        </h1>
        <p>
          Sube el reporte de ventas del sistema de facturación. Antes de tocar el
          inventario verás exactamente qué se descuenta y de qué lote.
        </p>
      </header>

      <section className="bloque-panel">
        <h2 className="inicio-subtitulo">1. Elige el archivo y el almacén</h2>

        <div className="rejilla-import">
          <label className="campo">
            Archivo de ventas
            <input
              ref={entradaArchivo}
              type="file"
              accept=".xlsx"
              onChange={(e) => elegirArchivo(e.target.files?.[0] ?? null)}
            />
            <small className="pista">
              El «Reporte General de Productos - Ventas» en formato .xlsx.
            </small>
          </label>

          <label className="campo">
            Ubicación de salida
            <select
              value={ubicacionId}
              onChange={(e) => {
                setUbicacionId(Number(e.target.value))
                setPrevia(null)
              }}
            >
              <option value={0}>Selecciona…</option>
              {almacenes.data?.map((a) => (
                <option key={a.id} value={a.ubicacion_id ?? 0}>
                  {a.nombre}
                </option>
              ))}
            </select>
            <small className="pista">De qué almacén sale la mercadería vendida.</small>
          </label>
        </div>

        <button
          type="button"
          onClick={() => previsualizar.mutate()}
          disabled={!listoParaAnalizar || previsualizar.isPending}
        >
          <FileSpreadsheet size={16} aria-hidden="true" />
          {previsualizar.isPending ? 'Analizando…' : 'Analizar archivo'}
        </button>

        {previsualizar.isPending && (
          <ProgresoTarea
            titulo="Analizando el archivo…"
            detalle="Leyendo las ventas, buscando cada producto del catálogo y calculando de qué lote saldría. No se está modificando nada todavía."
          />
        )}

        {previsualizar.isError && (
          <p className="aviso-error" role="alert">
            {mensajeDeError(previsualizar.error)}
          </p>
        )}
      </section>

      {resultado && (
        <section className="bloque-panel">
          <div className="confirmacion" role="status">
            <div>
              <strong>Importación completada</strong>
              <div>
                {resultado.movimientos_creados} movimientos en{' '}
                {resultado.documentos_creados} comprobantes
                {resultado.clientes_nuevos > 0 &&
                  ` · ${resultado.clientes_nuevos} clientes nuevos`}
              </div>
            </div>
            <button
              type="button"
              className="boton-plano"
              onClick={() => {
                elegirArchivo(null)
                if (entradaArchivo.current) entradaArchivo.current.value = ''
              }}
            >
              Importar otro archivo
            </button>
          </div>
        </section>
      )}

      {previa && (
        <>
          <section className="bloque-panel">
            <h2 className="inicio-subtitulo">2. Revisa lo que se va a descontar</h2>
            <p className="bloque-panel-nota">
              {previa.total_lineas} líneas · {fechaCorta(previa.fecha_desde)} a{' '}
              {fechaCorta(previa.fecha_hasta)} · {soles(previa.total_importe)}
            </p>

            <div className="tarjetas">
              <div className="tarjeta">
                <span>Listos para descontar</span>
                <strong>{previa.coinciden.length}</strong>
              </div>
              <div className={previa.sin_stock.length ? 'tarjeta alerta-critica' : 'tarjeta'}>
                <span>Sin stock suficiente</span>
                <strong>{previa.sin_stock.length}</strong>
              </div>
              <div className={previa.no_encontrados.length ? 'tarjeta alerta-baja' : 'tarjeta'}>
                <span>No están en el catálogo</span>
                <strong>{previa.no_encontrados.length}</strong>
              </div>
              <div className="tarjeta">
                <span>Omitidos a propósito</span>
                <strong>{previa.excluidos.length}</strong>
              </div>
            </div>

            {previa.advertencias.map((aviso) => (
              <p className="aviso-info" key={aviso}>
                {aviso}
              </p>
            ))}

            {previa.comprobantes_ya_importados.length > 0 && (
              <p className="aviso-error" role="alert">
                Estos comprobantes ya se importaron antes:{' '}
                {previa.comprobantes_ya_importados.slice(0, 5).join(', ')}
                {previa.comprobantes_ya_importados.length > 5 && '…'}. ¿Es el mismo archivo
                de otra vez?
              </p>
            )}
          </section>

          {previa.no_encontrados.length > 0 && (
            <section className="bloque-panel">
              <h2 className="inicio-subtitulo">No están en el catálogo</h2>
              <p className="bloque-panel-nota">
                Hay que registrarlos como productos (o excluirlos) antes de poder importar.
              </p>
              {previa.no_encontrados.map((item) => (
                <FilaConciliada key={item.codigo_sku} item={item} tono="error" />
              ))}
            </section>
          )}

          {previa.sin_stock.length > 0 && (
            <section className="bloque-panel">
              <h2 className="inicio-subtitulo">Sin stock suficiente</h2>
              <p className="bloque-panel-nota">
                La venta supera lo que hay en esa ubicación. Revisa si falta registrar
                producción o si la ubicación elegida no es la correcta.
              </p>
              {previa.sin_stock.map((item) => (
                <FilaConciliada key={item.codigo_sku} item={item} tono="aviso" />
              ))}
            </section>
          )}

          {previa.coinciden.length > 0 && (
            <section className="bloque-panel">
              <h2 className="inicio-subtitulo">Listos para descontar</h2>
              <p className="bloque-panel-nota">
                Siempre sale primero el lote que vence antes.
                {deducidos > 0 && (
                  <>
                    {' '}
                    <strong>
                      {deducidos} {deducidos === 1 ? 'producto se dedujo' : 'productos se dedujeron'}
                    </strong>{' '}
                    por el nombre porque su código ya no existe en el catálogo: comprueba
                    que sean los correctos antes de confirmar.
                  </>
                )}
              </p>
              {previa.coinciden.map((item) => (
                <FilaConciliada key={item.codigo_sku} item={item} tono="ok" />
              ))}
            </section>
          )}

          {/* El stock se lleva en cajas: una venta de 0.25 de caja no se
              puede descontar sin abrir una, y esa es una decisión del
              almacén. Se listan para que se registren a mano. */}
          {previa.por_unidad.length > 0 && (
            <section className="bloque-panel">
              <h2 className="inicio-subtitulo">
                <Scissors size={18} aria-hidden="true" /> Ventas por unidad ·{' '}
                {previa.por_unidad.length}
              </h2>
              <p className="bloque-panel-nota">
                No se descuentan con la importación. Abre una caja del lote en la pantalla
                de Lotes y regístralas como salida por unidad.
              </p>
              <ul className="lista-excluidos">
                {previa.por_unidad.map((v) => (
                  <li key={`${v.fila}-${v.codigo_sku}`}>
                    <strong>{v.codigo_sku}</strong> — {v.nombre}
                    <div className="muted">
                      {v.comprobante} · {fechaCorta(v.fecha)} · {numero(v.cajas)} de caja ·{' '}
                      {soles(v.importe)}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {previa.excluidos.length > 0 && (
            <section className="bloque-panel">
              <h2 className="inicio-subtitulo">Omitidos a propósito</h2>
              <ul className="lista-excluidos">
                {previa.excluidos.map((x) => (
                  <li key={`${x.fila}-${x.codigo_sku}`}>
                    <strong>{x.codigo_sku}</strong> — {x.nombre}
                    <div className="muted">{x.motivo}</div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="bloque-panel">
            <h2 className="inicio-subtitulo">3. Confirmar</h2>
            {previa.puede_confirmar ? (
              <p className="bloque-panel-nota">
                Se registrarán las salidas y los comprobantes en una sola operación. Como
                el kardex no se puede modificar, esto no tiene deshacer.
              </p>
            ) : (
              <p className="aviso-error" role="alert">
                Resuelve primero los problemas de arriba para poder importar.
              </p>
            )}

            {confirmar.isError && (
              <p
                className={esTimeout(confirmar.error) ? 'nota-modal' : 'aviso-error'}
                role="alert"
              >
                {mensajeDeError(confirmar.error)}
              </p>
            )}

            <button
              type="button"
              onClick={() => confirmar.mutate()}
              disabled={!previa.puede_confirmar || confirmar.isPending}
            >
              <PackageMinus size={16} aria-hidden="true" />
              {confirmar.isPending
                ? 'Importando…'
                : `Descontar del inventario (${previa.coinciden.length} productos)`}
            </button>

            {confirmar.isPending && (
              <ProgresoTarea
                titulo="Descontando del inventario…"
                detalle={`Registrando ${previa.total_lineas} ventas y sus comprobantes. Todo entra junto: si algo falla, no se descuenta nada.`}
                umbralAvisoSegundos={12}
              />
            )}
          </section>
        </>
      )}
    </section>
  )
}
