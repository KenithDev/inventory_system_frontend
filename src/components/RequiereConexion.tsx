/**
 * Aviso para las pantallas cuyo dato no se puede cachear.
 *
 * Las existencias y el kardex cambian con cada venta: mostrar una copia
 * guardada sería mostrar un número que ya no es cierto, sin forma de saber
 * cuánto se movió mientras no había red. Antes que enseñar una cifra vieja,
 * se dice claramente que hace falta conexión.
 */
import { useEffect, useState } from 'react'
import { CloudOff, RefreshCw } from 'lucide-react'

/** `true` mientras el navegador reporte que no hay red. */
export function useSinConexion(): boolean {
  const [sinRed, setSinRed] = useState(!navigator.onLine)

  useEffect(() => {
    const actualizar = () => setSinRed(!navigator.onLine)
    window.addEventListener('online', actualizar)
    window.addEventListener('offline', actualizar)
    return () => {
      window.removeEventListener('online', actualizar)
      window.removeEventListener('offline', actualizar)
    }
  }, [])

  return sinRed
}

interface Props {
  /** Qué se estaba intentando ver, para concretar el mensaje. */
  que: string
  onReintentar?: () => void
}

export default function RequiereConexion({ que, onReintentar }: Props) {
  return (
    <div className="requiere-conexion" role="status">
      <CloudOff size={26} aria-hidden="true" />
      <div>
        <strong>Sin conexión</strong>
        <p>
          {que} cambia con cada venta, así que no se guarda una copia: un saldo antiguo
          llevaría a vender lo que ya no hay. Vuelve a intentarlo cuando haya red.
        </p>
      </div>
      {onReintentar && (
        <button type="button" className="boton-plano" onClick={onReintentar}>
          <RefreshCw size={15} aria-hidden="true" />
          Reintentar
        </button>
      )}
    </div>
  )
}
