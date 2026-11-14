/**
 * Excel "tipo base de datos": una hoja por tabla, encabezados con el nombre de
 * columna en la fila 1 y una fila por registro, sin títulos ni totales. Así
 * se puede filtrar, hacer tablas dinámicas o aplicar fórmulas encima.
 */
import ExcelJS from 'exceljs'
import type { FilaExportada } from '../api/client'

const COLOR_NARANJA = 'FFC2410C'
const COLOR_BLANCO = 'FFFFFFFF'

export type TipoColumna =
  | 'texto'
  | 'entero'
  | 'decimal'
  | 'soles'
  | 'fecha'
  | 'fechaHora'
  | 'fechaHoraSinSegundos'
  | 'booleano'

/** Referencias para armar una fórmula de la fila que se está escribiendo. */
export interface Referencias {
  /** Celda de esta misma fila, p. ej. `celda('precio_por_caja')` → `N5`. */
  celda: (clave: string) => string
  /** Columna entera de otra hoja, p. ej. `'detalle'!$P:$P`. */
  columna: (hoja: string, clave: string) => string
}

export interface ColumnaExcel {
  clave: string
  tipo: TipoColumna
  ancho?: number
  /**
   * Si se define, la celda lleva esta fórmula en vez del valor: así se ve en
   * el Excel de dónde sale el número. El valor del servidor queda como
   * resultado inicial.
   */
  formula?: (ref: Referencias) => string
}

export interface HojaExcel {
  nombre: string
  columnas: ColumnaExcel[]
  filas: FilaExportada[]
}

const FORMATO: Partial<Record<TipoColumna, string>> = {
  decimal: '0.00',
  soles: '"S/" #,##0.00',
  fecha: 'dd/mm/yyyy',
  fechaHora: 'dd/mm/yyyy hh:mm',
}

/** ExcelJS escribe la hora en UTC: se corre para que se lea la hora local. */
function aHoraLocal(iso: string): Date {
  const d = new Date(iso)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000)
}

/** Como texto: una fecha real siempre muestra los segundos en la barra de fórmulas. */
function aTextoSinSegundos(iso: string): string {
  const d = new Date(iso)
  const dos = (n: number) => String(n).padStart(2, '0')
  return (
    `${dos(d.getDate())}/${dos(d.getMonth() + 1)}/${d.getFullYear()} ` +
    `${dos(d.getHours())}:${dos(d.getMinutes())}`
  )
}

function convertir(valor: FilaExportada[string], tipo: TipoColumna) {
  if (valor === null || valor === undefined || valor === '') return null
  switch (tipo) {
    case 'entero':
    case 'decimal':
    case 'soles':
      return Number(valor)
    case 'fecha':
      // "2026-03-02" se interpreta en UTC, que es justo lo que ExcelJS espera.
      return new Date(String(valor))
    case 'fechaHora':
      return aHoraLocal(String(valor))
    case 'fechaHoraSinSegundos':
      return aTextoSinSegundos(String(valor))
    case 'booleano':
      return Boolean(valor)
    default:
      return String(valor)
  }
}

/** 1 → A, 27 → AA. */
function letraColumna(numero: number): string {
  let letra = ''
  while (numero > 0) {
    const resto = (numero - 1) % 26
    letra = String.fromCharCode(65 + resto) + letra
    numero = Math.floor((numero - 1) / 26)
  }
  return letra
}

export async function descargarExcel(nombreArchivo: string, hojas: HojaExcel[]) {
  const libro = new ExcelJS.Workbook()
  libro.creator = 'Sistema de Gestión de Inventarios'
  libro.created = new Date()

  const letraDe = (hoja: string, clave: string) => {
    const columnas = hojas.find((h) => h.nombre === hoja)?.columnas ?? []
    const indice = columnas.findIndex((c) => c.clave === clave)
    if (indice < 0) throw new Error(`No existe la columna ${hoja}.${clave}`)
    return letraColumna(indice + 1)
  }

  for (const hoja of hojas) {
    const ws = libro.addWorksheet(hoja.nombre, { views: [{ state: 'frozen', ySplit: 1 }] })
    ws.columns = hoja.columnas.map((c) => ({
      header: c.clave,
      key: c.clave,
      width: c.ancho ?? Math.max(12, c.clave.length + 2),
      style: FORMATO[c.tipo] ? { numFmt: FORMATO[c.tipo] } : {},
    }))
    ws.getRow(1).eachCell((celda) => {
      celda.font = { bold: true, color: { argb: COLOR_BLANCO } }
      celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLOR_NARANJA } }
    })
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: hoja.columnas.length } }

    hoja.filas.forEach((fila, i) => {
      const numeroFila = i + 2
      const ref: Referencias = {
        celda: (clave) => `${letraDe(hoja.nombre, clave)}${numeroFila}`,
        columna: (otra, clave) => {
          const letra = letraDe(otra, clave)
          return `'${otra}'!$${letra}:$${letra}`
        },
      }
      ws.addRow(
        Object.fromEntries(
          hoja.columnas.map((c) => {
            const valor = convertir(fila[c.clave], c.tipo)
            return [c.clave, c.formula ? { formula: c.formula(ref), result: valor ?? 0 } : valor]
          }),
        ),
      )
    })
  }

  const buffer = await libro.xlsx.writeBuffer()
  const url = URL.createObjectURL(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
  )
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.download = nombreArchivo
  enlace.click()
  URL.revokeObjectURL(url)
}
