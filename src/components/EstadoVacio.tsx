/** Estado vacío con icono: explica por qué no hay nada y qué hacer. */
import type { LucideIcon } from 'lucide-react'

interface Props {
  icono: LucideIcon
  titulo: string
  detalle?: string
  /** Acción para salir del vacío: crear el primer registro, limpiar filtros… */
  accion?: React.ReactNode
}

export default function EstadoVacio({ icono: Icono, titulo, detalle, accion }: Props) {
  return (
    <div className="estado-vacio">
      <Icono size={34} aria-hidden="true" />
      <strong>{titulo}</strong>
      {detalle && <p>{detalle}</p>}
      {accion}
    </div>
  )
}
