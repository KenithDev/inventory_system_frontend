/** Nombres de mes en español, usados para etiquetar reportes y periodos. */
export const NOMBRE_MES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
]

/** "septiembre 2026" a partir de un año y un mes 1-indexado. */
export function etiquetaMes(anio: number, mes: number): string {
  return `${NOMBRE_MES[mes - 1]} ${anio}`
}
