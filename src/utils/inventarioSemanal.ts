/**
 * Hoja que desglosa el valor del inventario de cada semana por producto,
 * para que los totales de la hoja semanal no aparezcan "de la nada".
 */
import type { ColumnaExcel, Referencias } from './excel'

export const HOJA_INVENTARIO = 'inventario_semanal'

/** Stock de cada producto al abrir (inicio) y cerrar (fin) la semana. */
export const COLUMNAS_INVENTARIO: ColumnaExcel[] = [
  { clave: 'semana', tipo: 'texto', ancho: 25 },
  { clave: 'momento', tipo: 'texto', ancho: 10 },
  { clave: 'codigo_sku', tipo: 'texto' },
  { clave: 'producto', tipo: 'texto', ancho: 32 },
  { clave: 'cajas', tipo: 'decimal' },
  { clave: 'precio_por_caja', tipo: 'soles', ancho: 16 },
  { clave: 'unidades', tipo: 'entero' },
  { clave: 'precio_por_unidad', tipo: 'soles', ancho: 18 },
  {
    clave: 'valor_soles',
    tipo: 'soles',
    ancho: 16,
    formula: (r) =>
      `${r.celda('cajas')}*${r.celda('precio_por_caja')}` +
      `+${r.celda('unidades')}*${r.celda('precio_por_unidad')}`,
  },
]

/** Columna de la hoja semanal: suma del desglose de esa semana y momento. */
export function columnaInventario(momento: 'inicio' | 'fin'): ColumnaExcel {
  return {
    clave: `inventario_${momento}_soles`,
    tipo: 'soles',
    ancho: momento === 'inicio' ? 24 : 22,
    formula: (r: Referencias) =>
      `SUMIFS(${r.columna(HOJA_INVENTARIO, 'valor_soles')},` +
      `${r.columna(HOJA_INVENTARIO, 'semana')},${r.celda('semana')},` +
      `${r.columna(HOJA_INVENTARIO, 'momento')},"${momento}")`,
  }
}
