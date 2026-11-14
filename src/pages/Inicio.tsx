/** Inicio — panel de control de la operación. */
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  AlertTriangle,
  ArrowRight,
  Barcode,
  Boxes,
  CalendarClock,
  FileSpreadsheet,
  HardHat,
  PackagePlus,
  Receipt,
  TrendingDown,
  TrendingUp,
} from 'lucide-react'
import {
  listarAlertasApi,
  listarMovimientosApi,
  lotesPorVencerApi,
  reporteMensualVentasApi,
  resumenStockApi,
  type Movimiento,
} from '../api/client'
import { useAuthStore } from '../store/auth'
import { SkeletonLista, SkeletonTarjetas } from '../components/Skeleton'

/** Meses hacia atrás en el gráfico de ventas. */
const MESES_GRAFICO = 6
/** Ventana del aviso de vencimiento. */
const DIAS_POR_VENCER = 60

const NOMBRE_MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

/**
 * Colores del gráfico en hexadecimal, no en variables CSS.
 *
 * Recharts escribe el color en el atributo `fill` del SVG y, durante la
 * animación de entrada, interpola entre valores: un `var(--x)` no se puede
 * interpolar y la barra acaba pintada con el color de reserva. Con el valor
 * literal el resultado es el mismo en el primer fotograma y en el último.
 */
const BARRA_ACTIVA = '#c2410c'
const BARRA_NORMAL = '#fb923c'

const numero = (v: number | string) =>
  Number(v).toLocaleString('es-PE', { maximumFractionDigits: 0 })

const soles = (v: number | string) =>
  Number(v).toLocaleString('es-PE', { style: 'currency', currency: 'PEN', maximumFractionDigits: 0 })

function saludo(): string {
  const h = new Date().getHours()
  if (h < 12) return 'Buenos días'
  if (h < 19) return 'Buenas tardes'
  return 'Buenas noches'
}

function horaCorta(iso: string): string {
  return new Date(iso).toLocaleString('es-PE', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/** Los últimos N meses, del más antiguo al actual. */
/** Un movimiento mueve cajas O unidades: se muestra la que no es cero, con
 *  su medida escrita. Antes se pintaba solo `cantidad` y las ventas por
 *  unidad aparecían como 0. */
function cantidadConMedida(m: Movimiento): string {
  const cajas = Number(m.cantidad)
  if (cajas === 0 && m.unidades > 0) return `${m.unidades.toLocaleString('es-PE')} und`
  return `${cajas.toLocaleString('es-PE')} caj`
}

function ultimosMeses(cantidad: number): { anio: number; mes: number; etiqueta: string }[] {
  const hoy = new Date()
  return Array.from({ length: cantidad }, (_, i) => {
    const d = new Date(hoy.getFullYear(), hoy.getMonth() - (cantidad - 1 - i), 1)
    return { anio: d.getFullYear(), mes: d.getMonth() + 1, etiqueta: NOMBRE_MES[d.getMonth()] }
  })
}

interface TarjetaProps {
  icono: React.ReactNode
  titulo: string
  valor: string
  pie?: React.ReactNode
  /** Destaca la tarjeta principal, como en un panel financiero. */
  destacada?: boolean
  tono?: 'ok' | 'aviso' | 'error'
  a?: string
}

function Tarjeta({ icono, titulo, valor, pie, destacada, tono, a }: TarjetaProps) {
  const contenido = (
    <>
      <div className="kpi-cabecera">
        <span className="kpi-titulo">{titulo}</span>
        <span className="kpi-icono">{icono}</span>
      </div>
      <strong className="kpi-valor">{valor}</strong>
      {pie && <div className="kpi-pie">{pie}</div>}
    </>
  )

  const clase = `kpi${destacada ? ' kpi--destacada' : ''}${tono ? ` kpi--${tono}` : ''}`

  // Solo son enlaces las que llevan a algún sitio útil: una tarjeta que parece
  // pulsable y no hace nada es peor que una que no lo parece.
  return a ? (
    <Link to={a} className={`${clase} kpi--enlace`}>
      {contenido}
      <ArrowRight className="kpi-flecha" size={16} aria-hidden="true" />
    </Link>
  ) : (
    <div className={clase}>{contenido}</div>
  )
}

export default function Inicio() {
  const usuario = useAuthStore((s) => s.usuario)
  const rol = usuario?.rol
  const puedeOperar = rol === 'administrador' || rol === 'almacen'
  // Almacén no tiene acceso a alertas, lotes, movimientos ni ventas: ese
  // panel es de administrador/gerencia y ni siquiera se consulta para no
  // disparar peticiones que el backend va a rechazar con 403.
  const esAlmacen = rol === 'almacen'

  const resumen = useQuery({ queryKey: ['stock-resumen'], queryFn: resumenStockApi })

  const alertas = useQuery({
    queryKey: ['alertas-recientes'],
    queryFn: () => listarAlertasApi({ estado: 'PENDIENTE', tamano: 5 }),
    enabled: !esAlmacen,
  })

  const porVencer = useQuery({
    queryKey: ['lotes-por-vencer', DIAS_POR_VENCER],
    queryFn: () => lotesPorVencerApi(DIAS_POR_VENCER),
    enabled: !esAlmacen,
  })

  const movimientos = useQuery({
    queryKey: ['movimientos-recientes'],
    queryFn: () => listarMovimientosApi({ tamano: 8 }),
    enabled: !esAlmacen,
  })

  const meses = useMemo(() => ultimosMeses(MESES_GRAFICO), [])

  // Un mes por consulta: el backend expone el reporte mensual, no una serie.
  const ventas = useQuery({
    queryKey: ['ventas-por-mes', meses.map((m) => `${m.anio}-${m.mes}`).join()],
    queryFn: async () => {
      const reportes = await Promise.all(
        meses.map((m) =>
          reporteMensualVentasApi(m.anio, m.mes).catch(() => ({ items: [], total_mes: '0' })),
        ),
      )
      return meses.map((m, i) => ({
        etiqueta: m.etiqueta,
        total: Number(reportes[i].total_mes) || 0,
        comprobantes: new Set(reportes[i].items.map((x) => `${x.serie}-${x.numero}`)).size,
      }))
    },
    enabled: !esAlmacen,
  })

  const serieVentas = ventas.data ?? []

  // Índice del mes que se está mirando. `null` = el más reciente, que es lo
  // que interesa al abrir; al tocar una barra se fija el mes elegido.
  const [mesElegido, setMesElegido] = useState<number | null>(null)

  const indiceMostrado =
    mesElegido !== null && mesElegido < serieVentas.length
      ? mesElegido
      : serieVentas.length - 1

  const mesActual = serieVentas[indiceMostrado]
  const mesPrevio = indiceMostrado > 0 ? serieVentas[indiceMostrado - 1] : undefined
  const esMesEnCurso = indiceMostrado === serieVentas.length - 1

  // Sin mes anterior no hay comparación posible: se omite en vez de mostrar 0 %.
  const variacion =
    mesActual && mesPrevio && mesPrevio.total > 0
      ? ((mesActual.total - mesPrevio.total) / mesPrevio.total) * 100
      : null

  const criticos = resumen.data?.en_critico ?? 0
  const bajos = resumen.data?.en_bajo ?? 0
  const vencenPronto = porVencer.data?.length ?? 0

  return (
    <section className="pantalla">
      <header className="pantalla-cabecera cabecera-saludo">
        <h1>
          {saludo()}
          {usuario ? `, ${usuario.nombres.split(' ')[0]}` : ''}
        </h1>
        <p>Estado del inventario, ventas del mes y lo último que se movió en el almacén.</p>
      </header>

      {/* ── Accesos rápidos: lo que se hace todos los días ── */}
      {puedeOperar && (
        <div className="accesos-rapidos">
          {!esAlmacen && (
            <Link to="/registrar-venta" className="acceso">
              <Receipt size={17} aria-hidden="true" />
              Registrar venta
            </Link>
          )}
          {!esAlmacen && (
            <Link to="/lotes" className="acceso">
              <PackagePlus size={17} aria-hidden="true" />
              Registrar producción
            </Link>
          )}
          <Link to="/escaneo" className="acceso">
            <Barcode size={17} aria-hidden="true" />
            Escanear producto
          </Link>
          {!esAlmacen && (
            <Link to="/importar-ventas" className="acceso">
              <FileSpreadsheet size={17} aria-hidden="true" />
              Importar ventas
            </Link>
          )}
          {esAlmacen && (
            <Link to="/equipos" className="acceso">
              <HardHat size={17} aria-hidden="true" />
              Registrar equipo
            </Link>
          )}
        </div>
      )}

      {/* ── Indicadores ── */}
      {resumen.isLoading ? (
        <SkeletonTarjetas />
      ) : (
        <div className="rejilla-kpi">
          {!esAlmacen && (
            <Tarjeta
              destacada
              icono={<Receipt size={18} aria-hidden="true" />}
              titulo={
                esMesEnCurso
                  ? `Ventas de ${mesActual?.etiqueta ?? 'este mes'}`
                  : `Ventas de ${mesActual?.etiqueta ?? ''} · mes cerrado`
              }
              valor={mesActual ? soles(mesActual.total) : soles(0)}
              pie={
                <>
                  {variacion === null ? (
                    <span>{mesActual?.comprobantes ?? 0} comprobantes</span>
                  ) : (
                    <span className={variacion >= 0 ? 'kpi-sube' : 'kpi-baja'}>
                      {variacion >= 0 ? (
                        <TrendingUp size={14} aria-hidden="true" />
                      ) : (
                        <TrendingDown size={14} aria-hidden="true" />
                      )}
                      {Math.abs(variacion).toFixed(1)}% frente al mes anterior
                    </span>
                  )}
                  {/* Solo aparece cuando se está mirando un mes del pasado. */}
                  {!esMesEnCurso && (
                    <button
                      type="button"
                      className="enlace-kpi"
                      onClick={() => setMesElegido(null)}
                    >
                      Volver al mes actual
                    </button>
                  )}
                </>
              }
            />
          )}

          <Tarjeta
            destacada={esAlmacen}
            a="/stock"
            icono={<Boxes size={18} aria-hidden="true" />}
            titulo="Cajas en almacén"
            valor={numero(resumen.data?.cajas_totales ?? 0)}
            pie={<span>{numero(resumen.data?.productos_con_existencia ?? 0)} productos con stock</span>}
          />

          {!esAlmacen && (
            <Tarjeta
              a="/alertas"
              tono={criticos > 0 ? 'error' : bajos > 0 ? 'aviso' : 'ok'}
              icono={<AlertTriangle size={18} aria-hidden="true" />}
              titulo="Stock bajo mínimo"
              valor={numero(criticos)}
              pie={
                <span>
                  {criticos > 0
                    ? `${numero(bajos)} más cerca del mínimo`
                    : bajos > 0
                      ? `${numero(bajos)} cerca del mínimo`
                      : 'Todo por encima del mínimo'}
                </span>
              }
            />
          )}

          {!esAlmacen && (
            <Tarjeta
              a="/lotes"
              tono={vencenPronto > 0 ? 'aviso' : 'ok'}
              icono={<CalendarClock size={18} aria-hidden="true" />}
              titulo={`Vencen en ${DIAS_POR_VENCER} días`}
              valor={numero(vencenPronto)}
              pie={
                <span>
                  {vencenPronto > 0
                    ? 'Se descuentan primero (FEFO)'
                    : 'Ningún lote próximo a vencer'}
                </span>
              }
            />
          )}
        </div>
      )}

      {!esAlmacen && (
      <div className="rejilla-panel">
        {/* ── Ventas por mes ── */}
        <div className="panel">
          <div className="panel-cabecera">
            <div>
              <h2 className="titulo-panel">Ventas por mes</h2>
              <p className="pista">
                Últimos {MESES_GRAFICO} meses, con IGV incluido. Toca una barra para ver ese
                mes en la tarjeta.
              </p>
            </div>
          </div>

          {ventas.isLoading ? (
            <SkeletonLista elementos={4} />
          ) : serieVentas.every((m) => m.total === 0) ? (
            <p className="vacio">
              Todavía no hay ventas registradas. Aparecerán aquí al registrar una venta o
              importar el Excel del facturador.
            </p>
          ) : (
            <div className="grafico">
              <ResponsiveContainer width="100%" height={230}>
                <BarChart
                  data={serieVentas}
                  margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
                  onClick={(estado) => {
                    const indice = estado?.activeTooltipIndex
                    if (typeof indice !== 'number') return
                    // Volver a tocar el mes ya elegido deshace la selección.
                    setMesElegido((previo) => (previo === indice ? null : indice))
                  }}
                  style={{ cursor: 'pointer' }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" vertical={false} />
                  <XAxis dataKey="etiqueta" tickLine={false} axisLine={false} fontSize={12} />
                  <YAxis
                    tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`}
                    tickLine={false}
                    axisLine={false}
                    fontSize={12}
                  />
                  <Tooltip
                    formatter={(v: number) => [soles(v), 'Vendido']}
                    labelFormatter={(l) => `Mes de ${l}`}
                    // Por defecto Recharts pinta un bloque gris tras la barra
                    // señalada, que ensucia el color de la serie.
                    cursor={{ fill: '#fff4ed' }}
                    contentStyle={{
                      borderRadius: 8,
                      border: '1px solid var(--linea)',
                      fontSize: 13,
                    }}
                  />
                  {/* `fill` en la serie además de en cada celda: es el que
                      usa Recharts mientras dura la animación de entrada. */}
                  <Bar
                    dataKey="total"
                    fill={BARRA_NORMAL}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={46}
                    isAnimationActive={false}
                  >
                    {serieVentas.map((m, i) => (
                      <Cell
                        key={m.etiqueta}
                        fill={i === indiceMostrado ? BARRA_ACTIVA : BARRA_NORMAL}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* ── Lotes por vencer ── */}
        <div className="panel">
          <div className="panel-cabecera">
            <h2 className="titulo-panel">Vencen primero</h2>
            <Link to="/lotes" className="enlace-panel">
              Ver lotes <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>

          {porVencer.isLoading ? (
            <SkeletonLista elementos={4} />
          ) : (porVencer.data?.length ?? 0) === 0 ? (
            <p className="vacio">Ningún lote vence en los próximos {DIAS_POR_VENCER} días.</p>
          ) : (
            <ul className="lista-panel">
              {porVencer.data?.slice(0, 5).map((l) => (
                <li key={l.id}>
                  <div className="lista-panel-datos">
                    <strong>{l.producto}</strong>
                    <span className="mono">{l.codigo_lote}</span>
                  </div>
                  <div className="lista-panel-cifra">
                    <strong>{numero(l.existencia)} caj</strong>
                    <span
                      className={`pastilla-vencimiento ${
                        (l.dias_para_vencer ?? 999) < 0
                          ? 'error'
                          : (l.dias_para_vencer ?? 999) <= 30
                            ? 'aviso'
                            : 'ok'
                      }`}
                    >
                      {l.dias_para_vencer === null
                        ? 'Sin fecha'
                        : l.dias_para_vencer < 0
                          ? 'Vencido'
                          : `${l.dias_para_vencer} d`}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      )}

      {/* ── Alertas pendientes ── */}
      {!esAlmacen && (alertas.data?.items.length ?? 0) > 0 && (
        <div className="panel">
          <div className="panel-cabecera">
            <h2 className="titulo-panel">
              <AlertTriangle size={18} aria-hidden="true" /> Alertas pendientes
            </h2>
            <Link to="/alertas" className="enlace-panel">
              Ver todas <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
          <ul className="lista-panel">
            {alertas.data?.items.map((a) => (
              <li key={a.id}>
                <div className="lista-panel-datos">
                  <strong>{a.producto}</strong>
                  <span className="pista">{a.mensaje}</span>
                </div>
                <span className={`pastilla-vencimiento ${a.nivel === 'ALTA' ? 'error' : 'aviso'}`}>
                  {a.tipo}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* ── Actividad reciente del kardex ── */}
      {!esAlmacen && (
        <div className="panel">
          <div className="panel-cabecera">
            <h2 className="titulo-panel">Actividad reciente</h2>
            <Link to="/movimientos" className="enlace-panel">
              Ver el kardex <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>

          {movimientos.isLoading ? (
            <SkeletonLista elementos={5} />
          ) : (movimientos.data?.items.length ?? 0) === 0 ? (
            <p className="vacio">Todavía no hay movimientos registrados.</p>
          ) : (
            <div className="tabla-envoltorio">
              <table>
                <thead>
                  <tr>
                    <th>Producto</th>
                    <th>Movimiento</th>
                    <th className="derecha">Cantidad</th>
                    <th>Almacén</th>
                    <th>Cuándo</th>
                  </tr>
                </thead>
                <tbody>
                  {movimientos.data?.items.map((m) => (
                    <tr key={m.id}>
                      <td className="celda-titulo">
                        <div className="celda-codigo-barras">{m.codigo_sku}</div>
                        {m.producto}
                      </td>
                      <td data-label="Movimiento">
                        <span
                          className={`pastilla-mov ${m.naturaleza === '+' ? 'entrada' : 'salida'}`}
                        >
                          {m.naturaleza === '+' ? '↑' : '↓'} {m.tipo}
                        </span>
                      </td>
                      <td className="derecha" data-label="Cantidad">
                        {cantidadConMedida(m)}
                      </td>
                      <td data-label="Almacén">{m.almacen}</td>
                      <td data-label="Cuándo">{horaCorta(m.fecha_movimiento)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
