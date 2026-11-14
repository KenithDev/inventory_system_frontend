/** Placeholders de carga (skeleton). */
import type { CSSProperties } from 'react'

interface SkeletonProps {
  /** Ancho CSS (por ejemplo '60%' o 180). Por defecto ocupa todo el ancho. */
  ancho?: string | number
  /** Alto CSS. Por defecto 14px, la altura de una línea de texto. */
  alto?: string | number
  /** Bordes redondeados completos, para avatares o etiquetas. */
  circular?: boolean
  className?: string
}

export function Skeleton({ ancho, alto, circular, className }: SkeletonProps) {
  const estilo: CSSProperties = {
    width: ancho ?? '100%',
    height: alto ?? 14,
    borderRadius: circular ? 999 : 6,
  }
  return (
    <span
      className={className ? `skeleton ${className}` : 'skeleton'}
      style={estilo}
      aria-hidden="true"
    />
  )
}

/** Varias líneas de texto, la última más corta para imitar un párrafo real. */
export function SkeletonTexto({ lineas = 3 }: { lineas?: number }) {
  return (
    <div className="skeleton-grupo" aria-hidden="true">
      {Array.from({ length: lineas }, (_, i) => (
        <Skeleton key={i} ancho={i === lineas - 1 ? '65%' : '100%'} />
      ))}
    </div>
  )
}

/** Rejilla de tarjetas de indicadores. */
export function SkeletonTarjetas({ cantidad = 4 }: { cantidad?: number }) {
  return (
    <div className="skeleton-tarjetas" aria-hidden="true">
      {Array.from({ length: cantidad }, (_, i) => (
        <div className="skeleton-tarjeta" key={i}>
          <Skeleton ancho="45%" alto={11} />
          <Skeleton ancho="70%" alto={26} />
        </div>
      ))}
    </div>
  )
}

/** Tabla con cabecera y filas. */
export function SkeletonTabla({ filas = 6, columnas = 4 }: { filas?: number; columnas?: number }) {
  return (
    <div className="skeleton-tabla" aria-hidden="true">
      <div className="skeleton-fila skeleton-cabecera">
        {Array.from({ length: columnas }, (_, c) => (
          <Skeleton key={c} alto={11} />
        ))}
      </div>
      {Array.from({ length: filas }, (_, f) => (
        <div className="skeleton-fila" key={f}>
          {Array.from({ length: columnas }, (_, c) => (
            <Skeleton key={c} ancho={c === 0 ? '80%' : '55%'} />
          ))}
        </div>
      ))}
    </div>
  )
}

/** Lista de elementos con un punto de color a la izquierda (alertas, avisos). */
export function SkeletonLista({ elementos = 5 }: { elementos?: number }) {
  return (
    <div className="skeleton-lista" aria-hidden="true">
      {Array.from({ length: elementos }, (_, i) => (
        <div className="skeleton-item" key={i}>
          <Skeleton ancho={10} alto={10} circular />
          <div className="skeleton-item-texto">
            <Skeleton ancho="42%" alto={13} />
            <Skeleton ancho="76%" alto={11} />
          </div>
        </div>
      ))}
    </div>
  )
}

/** Envoltorio de una pantalla que aún carga: título real + contenido simulado. */
export function PantallaCargando({
  titulo,
  descripcion,
  children,
}: {
  titulo: string
  descripcion?: string
  children: React.ReactNode
}) {
  return (
    <section className="pantalla" role="status" aria-busy="true" aria-label={`Cargando ${titulo}`}>
      <header className="pantalla-cabecera">
        <h1>{titulo}</h1>
        {descripcion && <p>{descripcion}</p>}
      </header>
      {children}
    </section>
  )
}
