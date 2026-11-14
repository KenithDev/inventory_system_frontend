/** Cola de sincronización — RF07. */
import { sincronizarMovimientosApi, type MovimientoASincronizar } from '../api/client'
import { db, type MovimientoPendiente } from '../db/dexie'

const ESPERA_BASE_MS = 5_000
const ESPERA_TOPE_MS = 5 * 60_000
const SONDEO_MS = 15_000
const TAMANO_LOTE = 100

let sincronizando = false

function calcularEspera(intentos: number): number {
  const jitter = 0.85 + Math.random() * 0.3
  return Math.min(ESPERA_BASE_MS * 2 ** intentos, ESPERA_TOPE_MS) * jitter
}

function aItemSincronizar(m: MovimientoPendiente): MovimientoASincronizar {
  return {
    uuid_operacion: m.uuid_operacion,
    producto_id: m.producto_id,
    ubicacion_id: m.ubicacion_id,
    tipo_movimiento_id: m.tipo_movimiento_id,
    cantidad: m.cantidad,
    documento_ref: m.documento_ref,
    observacion: m.observacion,
    lote_id: m.lote_id,
  }
}

async function marcarError(item: MovimientoPendiente, mensaje: string | null): Promise<void> {
  const intentos = item.intentos + 1
  await db.movimientosPendientes.update(item.uuid_operacion, {
    estado: 'ERROR',
    intentos,
    ultimo_error: mensaje,
    proximo_intento_en: new Date(Date.now() + calcularEspera(intentos)).toISOString(),
  })
}

/** Envía el siguiente lote de pendientes listos (respeta el backoff por ítem). */
export async function flushQueue(): Promise<void> {
  if (sincronizando || !navigator.onLine) return

  const ahora = Date.now()
  const listos = await db.movimientosPendientes
    .where('estado')
    .anyOf('PENDIENTE', 'ERROR')
    .filter((m) => !m.proximo_intento_en || new Date(m.proximo_intento_en).getTime() <= ahora)
    .limit(TAMANO_LOTE)
    .toArray()

  if (listos.length === 0) return

  sincronizando = true
  try {
    const uuids = listos.map((m) => m.uuid_operacion)
    await db.movimientosPendientes.where('uuid_operacion').anyOf(uuids).modify({ estado: 'ENVIANDO' })

    try {
      const { resultados } = await sincronizarMovimientosApi(listos.map(aItemSincronizar))
      for (const r of resultados) {
        if (r.estado === 'REGISTRADO' || r.estado === 'DUPLICADO') {
          await db.movimientosPendientes.delete(r.uuid_operacion)
        } else {
          const item = listos.find((m) => m.uuid_operacion === r.uuid_operacion)
          if (item) await marcarError(item, r.mensaje)
        }
      }
    } catch {
      await db.movimientosPendientes.where('uuid_operacion').anyOf(uuids).modify({ estado: 'PENDIENTE' })
    }
  } finally {
    sincronizando = false
  }
}

/** Arranca los disparadores de sincronización. Llamar una sola vez al iniciar la app. */
export async function iniciarSincronizacion(): Promise<void> {
  await db.movimientosPendientes.where('estado').equals('ENVIANDO').modify({ estado: 'PENDIENTE' })

  window.addEventListener('online', () => {
    void flushQueue()
  })
  setInterval(() => {
    void flushQueue()
  }, SONDEO_MS)
  void flushQueue()
}
