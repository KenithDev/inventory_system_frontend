/** Indicadores — RF12-14 */
import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import ExcelJS from 'exceljs'
import { listarIndicadoresSemanalesApi, type FaseIndicador } from '../api/client'
import { PantallaCargando, Skeleton, SkeletonTarjetas } from '../components/Skeleton'
import { LineChart } from 'lucide-react'

const COLOR_NARANJA = 'FFC2410C'
const COLOR_CARBON = 'FF1C1917'
const COLOR_GRIS = 'FF57534E'
const COLOR_GRIS_CLARO = 'FFA8A29E'
const COLOR_LINEA = 'FFE7E5E4'
const COLOR_BANDA = 'FFFDF8F5'
const COLOR_BLANCO = 'FFFFFFFF'

interface PuntoSerie {
  etiqueta: string
  fase: FaseIndicador
  ei: number | null
  ncd: number | null
  /** Veces que rota el inventario en la semana (ventas sin IGV S/ ÷ inventario promedio S/). */
  rm: number | null
}

const UMBRAL_SEMANAS_TENDENCIA = 2

interface SerieTendenciaProps {
  nombre: string
  campo: 'ei' | 'ncd' | 'rm'
  color: string
  serie: PuntoSerie[]
  dominioY: [number, number | 'auto']
  formatearValor: (valor: number | null) => string
  formatearEje: (valor: number) => string
  inicioPosprueba?: string
}

function SerieTendencia({
  nombre,
  campo,
  color,
  serie,
  dominioY,
  formatearValor,
  formatearEje,
  inicioPosprueba,
}: SerieTendenciaProps) {
  const puntosConValor = serie.filter((p) => p[campo] !== null)

  return (
    <>
      {puntosConValor.length < UMBRAL_SEMANAS_TENDENCIA ? (
        <div className="tendencia-vacia">
          <p>
            Aún no hay suficientes semanas calculadas para mostrar una tendencia — se
            necesitan al menos {UMBRAL_SEMANAS_TENDENCIA} y por ahora hay{' '}
            {puntosConValor.length}.
          </p>
          {puntosConValor.length === 1 && (
            <p className="tendencia-vacia-valor">
              Semana {puntosConValor[0].etiqueta}:{' '}
              <strong>{formatearValor(puntosConValor[0][campo])}</strong>
            </p>
          )}
        </div>
      ) : (
        <ResponsiveContainer width="100%" height={260}>
          <AreaChart data={serie} margin={{ top: 10, right: 20, left: 4, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="#e7e5e4" />
            <XAxis
              dataKey="etiqueta"
              tick={{ fontSize: 11.5 }}
              tickLine={false}
              axisLine={{ stroke: '#e7e5e4' }}
            />
            <YAxis
              domain={dominioY}
              tickFormatter={formatearEje}
              tick={{ fontSize: 11.5 }}
              tickLine={false}
              axisLine={false}
              width={66}
            />
            <Tooltip
              formatter={(v: unknown) => formatearValor(typeof v === 'number' ? v : null)}
              contentStyle={{
                borderRadius: 8,
                border: '1px solid var(--linea)',
                fontSize: 13,
                boxShadow: '0 4px 14px rgb(28 25 23 / 10%)',
              }}
              labelStyle={{ color: 'var(--gris)', fontWeight: 600, marginBottom: 4 }}
              cursor={{ stroke: '#e7e5e4' }}
            />
            {inicioPosprueba && (
              <ReferenceLine
                x={inicioPosprueba}
                stroke="#57534e"
                strokeDasharray="4 4"
                label={{ value: 'Inicio POSPRUEBA', fontSize: 11, fill: '#57534e' }}
              />
            )}
            <Area
              type="monotone"
              dataKey={campo}
              name={nombre}
              stroke={color}
              fill={color}
              fillOpacity={0.1}
              strokeWidth={2}
              connectNulls={false}
              dot={{ r: 4, strokeWidth: 2, stroke: '#fff', fill: color }}
              activeDot={{ r: 5, strokeWidth: 2, stroke: '#fff' }}
            />
          </AreaChart>
        </ResponsiveContainer>
      )}
    </>
  )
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

function etiquetaSemana(anio: number, semanaIso: number): string {
  return `${anio}-W${String(semanaIso).padStart(2, '0')}`
}

function formatearPorcentaje(valor: number | null, decimales: number): string {
  if (valor === null) return '—'
  const numero = (valor * 100).toLocaleString('es-PE', {
    minimumFractionDigits: decimales,
    maximumFractionDigits: decimales,
  })
  return `${numero} %`
}

function formatearEI(valor: number | null): string {
  return formatearPorcentaje(valor, 4)
}

function formatearNCD(valor: number | null): string {
  return formatearPorcentaje(valor, 2)
}

function formatearNumeroRM(valor: number): string {
  return valor.toLocaleString('es-PE', {
    minimumFractionDigits: 4,
    maximumFractionDigits: 4,
  })
}

/** La rotación no es un porcentaje: se lee como «0.0100 veces». */
function formatearRM(valor: number | null): string {
  if (valor === null) return '—'
  return `${formatearNumeroRM(valor)} veces`
}

function promedio(valores: (number | null)[]): number | null {
  const validos = valores.filter((v): v is number => v !== null)
  if (!validos.length) return null
  return validos.reduce((a, b) => a + b, 0) / validos.length
}

export default function Dashboard() {
  const [desde, setDesde] = useState('')
  const [hasta, setHasta] = useState('')

  const filtros = useMemo(
    () => ({
      ...(desde ? { desde } : {}),
      ...(hasta ? { hasta } : {}),
    }),
    [desde, hasta],
  )

  const indicadores = useQuery({
    queryKey: ['indicadores-semanales', desde, hasta],
    queryFn: () => listarIndicadoresSemanalesApi(filtros),
  })

  const serie: PuntoSerie[] = useMemo(
    () =>
      (indicadores.data?.items ?? []).map((i) => ({
        etiqueta: etiquetaSemana(i.anio, i.semana_iso),
        fase: i.fase,
        ei: i.ei === null ? null : Number(i.ei),
        ncd: i.ncd === null ? null : Number(i.ncd),
        rm: i.rm === null ? null : Number(i.rm),
      })),
    [indicadores.data],
  )

  const ultimaEI = [...serie].reverse().find((p) => p.ei !== null)?.ei ?? null
  const ultimaNCD = [...serie].reverse().find((p) => p.ncd !== null)?.ncd ?? null
  const promedioEI = useMemo(() => promedio(serie.map((p) => p.ei)), [serie])
  const promedioNCD = useMemo(() => promedio(serie.map((p) => p.ncd)), [serie])
  const ultimaRM = [...serie].reverse().find((p) => p.rm !== null)?.rm ?? null
  const promedioRM = useMemo(() => promedio(serie.map((p) => p.rm)), [serie])

  const inicioPosprueba = useMemo(() => {
    const hayAmbasFases =
      serie.some((p) => p.fase === 'PREPRUEBA') && serie.some((p) => p.fase === 'POSPRUEBA')
    return hayAmbasFases ? serie.find((p) => p.fase === 'POSPRUEBA')?.etiqueta : undefined
  }, [serie])

  const comparacion = useMemo(() => {
    const porFase = (fase: FaseIndicador) => {
      const filas = serie.filter((p) => p.fase === fase)
      return {
        n: filas.length,
        ei: promedio(filas.map((p) => p.ei)),
        rm: promedio(filas.map((p) => p.rm)),
        ncd: promedio(filas.map((p) => p.ncd)),
      }
    }
    return { PREPRUEBA: porFase('PREPRUEBA'), POSPRUEBA: porFase('POSPRUEBA') }
  }, [serie])

  const [exportando, setExportando] = useState(false)

  async function exportarExcel() {
    const filas = indicadores.data?.items ?? []
    setExportando(true)
    try {
      const libro = new ExcelJS.Workbook()
      libro.creator = 'Sistema de Gestión de Inventarios'
      libro.created = new Date()

      const hoja = libro.addWorksheet('Indicadores semanales', {
        views: [{ state: 'frozen', ySplit: 4 }],
        properties: { defaultRowHeight: 20 },
      })

      const columnas = [
        { key: 'anio', width: 8 },
        { key: 'semana_iso', width: 10 },
        { key: 'fecha_inicio_semana', width: 17 },
        { key: 'ei', width: 28 },
        { key: 'rm', width: 16 },
        { key: 'ncd', width: 26 },
        { key: 'dias_cobertura', width: 15 },
        { key: 'fase', width: 13 },
        { key: 'calculado_en', width: 19 },
      ]
      hoja.columns = columnas
      const numColumnas = columnas.length

      hoja.mergeCells(1, 1, 1, numColumnas)
      const celdaTitulo = hoja.getCell(1, 1)
      celdaTitulo.value =
        'Indicadores semanales — Exactitud del inventario (EI), Rotación de mercancía (RM) y Nivel de cumplimiento en despachos (NCD)'
      celdaTitulo.font = { bold: true, size: 13, color: { argb: COLOR_CARBON } }
      hoja.getRow(1).height = 26

      hoja.mergeCells(2, 1, 2, numColumnas)
      const celdaSubtitulo = hoja.getCell(2, 1)
      const textoPeriodo =
        desde || hasta ? `Periodo: ${desde || 'inicio'} a ${hasta || 'hoy'} · ` : ''
      celdaSubtitulo.value = `${textoPeriodo}Generado el ${new Date().toLocaleString('es-PE')} · ${filas.length} semana(s)`
      celdaSubtitulo.font = { italic: true, size: 10, color: { argb: COLOR_GRIS } }

      const encabezados = [
        'Año',
        'Semana',
        'Inicio de semana',
        'EI (% diferencia valorizada)',
        'RM (veces)',
        'NCD (% líneas a tiempo)',
        'Días de cobertura',
        'Fase',
        'Calculado en',
      ]
      const filaEncabezado = hoja.getRow(4)
      filaEncabezado.values = encabezados
      filaEncabezado.height = 22
      filaEncabezado.eachCell((celda) => {
        celda.font = { bold: true, color: { argb: COLOR_BLANCO } }
        celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_NARANJA } }
        celda.alignment = { vertical: 'middle', horizontal: 'left' }
        celda.border = { bottom: { style: 'thin', color: { argb: COLOR_NARANJA } } }
      })
      hoja.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: numColumnas } }

      filas.forEach((i, indice) => {
        const fila = hoja.getRow(5 + indice)
        fila.values = [
          i.anio,
          i.semana_iso,
          new Date(i.fecha_inicio_semana),
          i.ei === null ? null : Number(i.ei),
          i.rm === null ? null : Number(i.rm),
          i.ncd === null ? null : Number(i.ncd),
          i.dias_cobertura === null ? null : Number(i.dias_cobertura),
          i.fase === 'PREPRUEBA' ? 'Preprueba' : 'Posprueba',
          new Date(i.calculado_en),
        ]
        fila.getCell(3).numFmt = 'dd/mm/yyyy'
        fila.getCell(4).numFmt = '0.0000%'
        fila.getCell(5).numFmt = '0.0000'
        fila.getCell(6).numFmt = '0.00%'
        fila.getCell(7).numFmt = '0.0'
        fila.getCell(9).numFmt = 'dd/mm/yyyy hh:mm'

        const bandaClara = indice % 2 === 1
        fila.eachCell({ includeEmpty: true }, (celda, numeroColumna) => {
          celda.border = { bottom: { style: 'hair', color: { argb: COLOR_LINEA } } }
          if (bandaClara) {
            celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_BANDA } }
          }
          if (numeroColumna === 4 || numeroColumna === 5 || numeroColumna === 6) {
            celda.alignment = { horizontal: 'right' }
          }
        })
        if (i.ei === null) fila.getCell(4).value = null
        if (i.rm === null) fila.getCell(5).value = null
        if (i.ncd === null) fila.getCell(6).value = null
      })

      if (!filas.length) {
        hoja.mergeCells(5, 1, 5, numColumnas)
        const celdaVacia = hoja.getCell(5, 1)
        celdaVacia.value = 'No hay semanas calculadas todavía.'
        celdaVacia.font = { italic: true, color: { argb: COLOR_GRIS_CLARO } }
        celdaVacia.alignment = { horizontal: 'center' }
      }

      const buffer = await libro.xlsx.writeBuffer()
      const enlace = document.createElement('a')
      const url = URL.createObjectURL(
        new Blob([buffer], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        }),
      )
      enlace.href = url
      enlace.download = `indicadores_semanales_${new Date().toISOString().slice(0, 10)}.xlsx`
      enlace.click()
      URL.revokeObjectURL(url)
    } finally {
      setExportando(false)
    }
  }

  if (indicadores.isLoading) {
    return (
      <PantallaCargando
        titulo="Indicadores"
        descripcion="Exactitud de inventario, rotación y cumplimiento en despachos."
      >
        <SkeletonTarjetas cantidad={4} />
        <Skeleton alto={260} />
        <Skeleton alto={260} />
      </PantallaCargando>
    )
  }

  return (
    <section className="pantalla">
      <header className="pantalla-cabecera pantalla-cabecera-fila">
        <div>
          <h1>
            <LineChart size={24} aria-hidden="true" /> Indicadores
          </h1>
          <p>Exactitud de inventario, rotación y cumplimiento en despachos.</p>
        </div>
        <div className="indicadores-controles">
          <label className="campo indicadores-fecha">
            <span>Desde</span>
            <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
          </label>
          <label className="campo indicadores-fecha">
            <span>Hasta</span>
            <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} />
          </label>
          <button
            type="button"
            onClick={() => void exportarExcel()}
            disabled={!serie.length || exportando}
          >
            {exportando ? 'Generando…' : 'Exportar a Excel'}
          </button>
        </div>
      </header>

      {indicadores.isError && (
        <p className="aviso-error" role="alert">
          No se pudieron cargar los indicadores. {mensajeDeError(indicadores.error)}
        </p>
      )}

      {!indicadores.isError && (
        <>
          <section className="indicador-seccion" id="indicador-ei">
            <h2>Exactitud del inventario (EI)</h2>
            <p className="indicador-formula">
              Diferencia valorizada entre stock físico y registrado ÷ valor del inventario · menor es mejor
            </p>
            <div className="tarjetas">
              <article className="tarjeta">
                <span>Última semana del periodo</span>
                <strong>{formatearEI(ultimaEI)}</strong>
              </article>
              <article className="tarjeta">
                <span>Promedio del periodo</span>
                <strong>{formatearEI(promedioEI)}</strong>
              </article>
            </div>
            <SerieTendencia
              nombre="Exactitud del inventario (EI)"
              campo="ei"
              color="#c2410c"
              serie={serie}
              dominioY={[0, 'auto']}
              formatearValor={formatearEI}
              formatearEje={(v) => formatearEI(v)}
              inicioPosprueba={inicioPosprueba}
            />
          </section>

          <section className="indicador-seccion" id="indicador-rm">
            <h2>Rotación de mercancía (RM)</h2>
            <p className="indicador-formula">
              Ventas sin IGV (S/) ÷ inventario promedio (S/) · veces por semana
            </p>
            <div className="tarjetas">
              <article className="tarjeta">
                <span>Última semana del periodo</span>
                <strong>{formatearRM(ultimaRM)}</strong>
              </article>
              <article className="tarjeta">
                <span>Promedio del periodo</span>
                <strong>{formatearRM(promedioRM)}</strong>
              </article>
            </div>
            <SerieTendencia
              nombre="Rotación de mercancía (RM)"
              campo="rm"
              color="#a16207"
              serie={serie}
              dominioY={[0, 'auto']}
              formatearValor={formatearRM}
              formatearEje={formatearNumeroRM}
              inicioPosprueba={inicioPosprueba}
            />
          </section>

          <section className="indicador-seccion" id="indicador-ncd">
            <h2>Nivel de cumplimiento en despachos (NCD)</h2>
            <p className="indicador-formula">
              Líneas de producto despachadas a tiempo ÷ líneas despachadas
            </p>
            <div className="tarjetas">
              <article className="tarjeta">
                <span>Última semana del periodo</span>
                <strong>{formatearNCD(ultimaNCD)}</strong>
              </article>
              <article className="tarjeta">
                <span>Promedio del periodo</span>
                <strong>{formatearNCD(promedioNCD)}</strong>
              </article>
            </div>
            <SerieTendencia
              nombre="Nivel de cumplimiento en despachos (NCD)"
              campo="ncd"
              color="#047857"
              serie={serie}
              dominioY={[0, 1]}
              formatearValor={formatearNCD}
              formatearEje={(v) => formatearNCD(v)}
              inicioPosprueba={inicioPosprueba}
            />
          </section>

          <h2>Comparación PREPRUEBA vs. POSPRUEBA</h2>
          <div className="tabla-envoltorio">
            <table>
              <thead>
                <tr>
                  <th>Fase</th>
                  <th className="derecha">Semanas</th>
                  <th className="derecha">EI promedio</th>
                  <th className="derecha">RM promedio</th>
                  <th className="derecha">NCD promedio</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td data-label="Fase">Preprueba</td>
                  <td className="derecha" data-label="Semanas">{comparacion.PREPRUEBA.n}</td>
                  <td className="derecha" data-label="EI promedio">
                    {formatearEI(comparacion.PREPRUEBA.ei)}
                  </td>
                  <td className="derecha" data-label="RM promedio">
                    {formatearRM(comparacion.PREPRUEBA.rm)}
                  </td>
                  <td className="derecha" data-label="NCD promedio">
                    {formatearNCD(comparacion.PREPRUEBA.ncd)}
                  </td>
                </tr>
                <tr>
                  <td data-label="Fase">Posprueba</td>
                  <td className="derecha" data-label="Semanas">{comparacion.POSPRUEBA.n}</td>
                  <td className="derecha" data-label="EI promedio">
                    {formatearEI(comparacion.POSPRUEBA.ei)}
                  </td>
                  <td className="derecha" data-label="RM promedio">
                    {formatearRM(comparacion.POSPRUEBA.rm)}
                  </td>
                  <td className="derecha" data-label="NCD promedio">
                    {formatearNCD(comparacion.POSPRUEBA.ncd)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  )
}
