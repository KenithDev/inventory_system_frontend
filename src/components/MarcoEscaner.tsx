/** Visor sobre la cámara del lector de códigos de barras (RF06). */
interface Props {
  activo: boolean
  destello: boolean
  ancho: number
  alto: number
}

export default function MarcoEscaner({ activo, destello, ancho, alto }: Props) {
  return (
    <div
      className={`marco-escaner${destello ? ' marco-escaner--destello' : ''}`}
      style={{ width: ancho, height: alto }}
      aria-hidden="true"
    >
      <span className="marco-escaner__esquina marco-escaner__esquina--sup-izq" />
      <span className="marco-escaner__esquina marco-escaner__esquina--sup-der" />
      <span className="marco-escaner__esquina marco-escaner__esquina--inf-izq" />
      <span className="marco-escaner__esquina marco-escaner__esquina--inf-der" />
      {activo && !destello && <span className="marco-escaner__linea" />}
    </div>
  )
}
