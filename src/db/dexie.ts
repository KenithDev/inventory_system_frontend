/** Cola local de movimientos capturados sin conexión — RF07. */
import Dexie, { liveQuery, type Table } from 'dexie'
import { useEffect, useState } from 'react'

export type EstadoPendiente = 'PENDIENTE' | 'ENVIANDO' | 'ERROR'

export interface MovimientoPendiente {
  uuid_operacion: string
  producto_id: number
  ubicacion_id: number
  tipo_movimiento_id: number
  cantidad: string
  documento_ref: string | null
  observacion: string | null
  /** Obligatorio si el producto tiene `requiere_lote`. */
  lote_id: number | null
  estado: EstadoPendiente
  intentos: number
  creado_en: string
  proximo_intento_en: string | null
  ultimo_error: string | null
}

class InventarioDB extends Dexie {
  movimientosPendientes!: Table<MovimientoPendiente, string>

  constructor() {
    super('inventario-offline')
    this.version(1).stores({
      movimientosPendientes: 'uuid_operacion, estado, creado_en',
    })
  }
}

export const db = new InventarioDB()

/** Contador reactivo para el badge del menú. Sin dexie-react-hooks (no está */
export function useContadorPendientes(): number {
  const [total, setTotal] = useState(0)

  useEffect(() => {
    const suscripcion = liveQuery(() => db.movimientosPendientes.count()).subscribe(setTotal)
    return () => suscripcion.unsubscribe()
  }, [])

  return total
}

/**
 * Lista reactiva de lo que sigue en la cola.
 *
 * Encolar sin poder revisarlo después es un falso éxito: el operario cree
 * que descontó y, si el servidor rechaza el movimiento por falta de stock,
 * nadie se entera. Esta lista es la que hace visible ese caso.
 */
export function usePendientes(): MovimientoPendiente[] {
  const [items, setItems] = useState<MovimientoPendiente[]>([])

  useEffect(() => {
    const suscripcion = liveQuery(() =>
      db.movimientosPendientes.orderBy('creado_en').reverse().toArray(),
    ).subscribe(setItems)
    return () => suscripcion.unsubscribe()
  }, [])

  return items
}

/** Descarta una operación que el servidor rechazó y no se va a reintentar. */
export async function descartarPendiente(uuid: string): Promise<void> {
  await db.movimientosPendientes.delete(uuid)
}

/** Devuelve a la cola un ítem en error para que se reintente ya. */
export async function reintentarPendiente(uuid: string): Promise<void> {
  await db.movimientosPendientes.update(uuid, {
    estado: 'PENDIENTE',
    proximo_intento_en: null,
    ultimo_error: null,
  })
}
