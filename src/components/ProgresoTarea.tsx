/** Indicador para operaciones largas (importar ventas, confirmar el descuento). */
import { useEffect, useState } from 'react'

interface Props {
  /** Qué se está haciendo, en presente: "Analizando el archivo…". */
  titulo: string
  /** Detalle opcional: cuántas líneas, qué archivo. */
  detalle?: string
  /** Segundos tras los cuales se avisa de que la espera es normal. */
  umbralAvisoSegundos?: number
}

function comoReloj(segundos: number): string {
  const m = Math.floor(segundos / 60)
  const s = segundos % 60
  return m > 0 ? `${m} min ${String(s).padStart(2, '0')} s` : `${s} s`
}

export function ProgresoTarea({ titulo, detalle, umbralAvisoSegundos = 20 }: Props) {
  const [segundos, setSegundos] = useState(0)

  useEffect(() => {
    const id = setInterval(() => setSegundos((s) => s + 1), 1000)
    return () => clearInterval(id)
  }, [])

  return (
    <div className="progreso-tarea" role="status" aria-live="polite">
      <div className="progreso-cabecera">
        <strong>{titulo}</strong>
        <span className="progreso-reloj">{comoReloj(segundos)}</span>
      </div>

      <div
        className="progreso-barra"
        role="progressbar"
        aria-label={titulo}
      >
        <div className="progreso-barra-pulso" />
      </div>

      {detalle && <p className="progreso-detalle">{detalle}</p>}

      {segundos >= umbralAvisoSegundos && (
        <p className="progreso-aviso">
          Esto puede tardar varios minutos con archivos de un mes completo. No cierres ni
          recargues esta página: la operación sigue en curso en el servidor.
        </p>
      )}
    </div>
  )
}
