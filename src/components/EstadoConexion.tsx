/** Indicador de conexión del menú lateral. */
import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { obtenerSalud } from '../api/client'
import { useContadorPendientes } from '../db/dexie'
import { flushQueue } from '../sync/queue'

export default function EstadoConexion({ plegado = false }: { plegado?: boolean }) {
  const [enLinea, setEnLinea] = useState(navigator.onLine)

  useEffect(() => {
    const cambiar = () => setEnLinea(navigator.onLine)
    window.addEventListener('online', cambiar)
    window.addEventListener('offline', cambiar)
    return () => {
      window.removeEventListener('online', cambiar)
      window.removeEventListener('offline', cambiar)
    }
  }, [])

  const { data, isError } = useQuery({
    queryKey: ['salud'],
    queryFn: obtenerSalud,
    refetchInterval: 20_000,
    retry: 1,
  })

  const apiOk = !isError && data?.base_datos === 'ok'

  const pendientes = useContadorPendientes()

  const apiOkAntes = useRef(false)
  useEffect(() => {
    if (apiOk && !apiOkAntes.current) void flushQueue()
    apiOkAntes.current = apiOk
  }, [apiOk])

  const sinRed = !enLinea
  const sinServidor = enLinea && !apiOk
  const hayPendientes = pendientes > 0

  if (!sinRed && !sinServidor && !hayPendientes) return null

  if (plegado) {
    const resumen = sinRed
      ? 'Sin conexión'
      : sinServidor
        ? 'El servidor no responde'
        : `${pendientes} pendiente${pendientes === 1 ? '' : 's'} de sincronizar`

    return (
      <div className="estado estado-plegado" title={resumen} aria-label={resumen}>
        <span className={`punto ${sinRed || sinServidor ? 'error' : 'aviso'}`} />
      </div>
    )
  }

  return (
    <div className="estado" role="status">
      {sinRed && (
        <p className="aviso">
          <span className="punto" /> Sin conexión
        </p>
      )}

      {sinServidor && (
        <p className="error">
          <span className="punto" /> El servidor no responde
        </p>
      )}

      {hayPendientes && (
        <p className="aviso">
          <span className="punto" /> {pendientes} pendiente{pendientes === 1 ? '' : 's'} de
          sincronizar
        </p>
      )}
    </div>
  )
}
