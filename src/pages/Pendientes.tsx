
import { useQuery } from '@tanstack/react-query'
import { CloudUpload, RefreshCw, Trash2, TriangleAlert } from 'lucide-react'
import {
  descartarPendiente,
  reintentarPendiente,
  usePendientes,
  type MovimientoPendiente,
} from '../db/dexie'
import { flushQueue } from '../sync/queue'
import { listarCatalogoProductosApi, listarTiposMovimientoApi } from '../api/client'
import EstadoVacio from '../components/EstadoVacio'

function fechaHora(iso: string): string {
  return new Date(iso).toLocaleString('es-PE', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const ETIQUETA_ESTADO: Record<MovimientoPendiente['estado'], string> = {
  PENDIENTE: 'En espera',
  ENVIANDO: 'Enviando',
  ERROR: 'Rechazado',
}

export default function Pendientes() {
  const items = usePendientes()

  // Los nombres no se guardan en la cola, solo los identificadores: se
  // resuelven contra el catálogo, que sí está disponible sin conexión.
  const productos = useQuery({
    queryKey: ['productos', 'catalogo'],
    queryFn: listarCatalogoProductosApi,
  })
  const tipos = useQuery({ queryKey: ['tipos-movimiento'], queryFn: listarTiposMovimientoApi })

  const nombreProducto = (id: number) =>
    productos.data?.find((p) => p.id === id)?.nombre ?? `Producto ${id}`
  const nombreTipo = (id: number) =>
    tipos.data?.find((t) => t.id === id)?.nombre ?? `Tipo ${id}`

  const rechazados = items.filter((i) => i.estado === 'ERROR')

  return (
    <section className="pantalla">
      <header className="pantalla-cabecera pantalla-cabecera-fila">
        <div>
          <h1>
            <CloudUpload size={24} aria-hidden="true" /> Pendientes de enviar
          </h1>
          <p>
            Movimientos registrados sin conexión. Se envían solos al recuperar la red; aquí
            puedes ver cuáles siguen en cola y cuáles rechazó el servidor.
          </p>
        </div>
        <button type="button" onClick={() => void flushQueue()} disabled={items.length === 0}>
          <RefreshCw size={16} aria-hidden="true" />
          Enviar ahora
        </button>
      </header>

      {rechazados.length > 0 && (
        <p className="aviso-error" role="alert">
          <TriangleAlert size={16} aria-hidden="true" /> {rechazados.length} operación(es) no
          se pudieron registrar. Revísalas: el inventario NO se descontó.
        </p>
      )}

      {items.length === 0 ? (
        <EstadoVacio
          icono={CloudUpload}
          titulo="No hay nada pendiente"
          detalle="Todo lo que se registró ya está guardado en el servidor."
        />
      ) : (
        <div className="tabla-envoltorio">
          <table>
            <thead>
              <tr>
                <th>Producto</th>
                <th>Movimiento</th>
                <th className="derecha">Cantidad</th>
                <th>Capturado</th>
                <th>Estado</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.uuid_operacion}>
                  <td className="celda-titulo">{nombreProducto(i.producto_id)}</td>
                  <td data-label="Movimiento">{nombreTipo(i.tipo_movimiento_id)}</td>
                  <td className="derecha" data-label="Cantidad">
                    {i.cantidad} caj
                  </td>
                  <td data-label="Capturado">{fechaHora(i.creado_en)}</td>
                  <td data-label="Estado">
                    <span
                      className={`semaforo ${i.estado === 'ERROR' ? 'critico' : 'normal'}`}
                    >
                      <span className="punto" aria-hidden="true" />
                      {ETIQUETA_ESTADO[i.estado]}
                      {i.intentos > 0 && ` · ${i.intentos} intento(s)`}
                    </span>
                    {i.ultimo_error && <div className="pista">{i.ultimo_error}</div>}
                  </td>
                  <td className="acciones">
                    {i.estado === 'ERROR' && (
                      <>
                        <button
                          type="button"
                          className="boton-plano"
                          onClick={() => void reintentarPendiente(i.uuid_operacion)}
                        >
                          <RefreshCw size={15} aria-hidden="true" />
                          Reintentar
                        </button>
                        <button
                          type="button"
                          className="boton-plano peligro"
                          onClick={() => void descartarPendiente(i.uuid_operacion)}
                        >
                          <Trash2 size={15} aria-hidden="true" />
                          Descartar
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
