/** Rango de fechas opcional + botón que descarga un Excel con los datos crudos. */
import { useState, type FormEvent } from 'react'
import { isAxiosError } from 'axios'
import { FileSpreadsheet } from 'lucide-react'

interface Props {
  /** Texto del botón, p. ej. "Exportar datos (EI)". */
  etiqueta: string
  /** Fechas en `YYYY-MM-DD`; vacías si el usuario no acota el rango. */
  onExportar: (desde: string, hasta: string) => Promise<void>
}

function mensajeDeError(error: unknown): string {
  if (isAxiosError(error)) {
    const detalle = error.response?.data?.detail
    if (typeof detalle === 'string') return detalle
    if (!error.response) return 'Sin conexión con el servidor.'
  }
  return 'No se pudo generar el Excel.'
}

export default function ExportarRango({ etiqueta, onExportar }: Props) {
  const [desde, setDesde] = useState('')
  const [hasta, setHasta] = useState('')
  const [exportando, setExportando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const rangoInvertido = Boolean(desde && hasta && hasta < desde)

  async function exportar(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setExportando(true)
    try {
      await onExportar(desde, hasta)
    } catch (err) {
      setError(mensajeDeError(err))
    } finally {
      setExportando(false)
    }
  }

  return (
    <>
      <form className="exportacion-rango" onSubmit={exportar}>
        <label className="campo">
          Desde
          <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
        </label>
        <label className="campo">
          Hasta
          <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} />
        </label>
        <button type="submit" disabled={exportando || rangoInvertido}>
          <FileSpreadsheet size={16} aria-hidden="true" />
          {exportando ? 'Generando…' : etiqueta}
        </button>
      </form>
      <p className="pista-exportacion">Sin fechas se exporta todo el historial.</p>
      {rangoInvertido && (
        <p className="aviso-error" role="alert">
          La fecha final no puede ser anterior a la inicial.
        </p>
      )}
      {error && (
        <p className="aviso-error" role="alert">
          {error}
        </p>
      )}
    </>
  )
}
