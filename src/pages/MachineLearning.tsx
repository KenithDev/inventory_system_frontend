/** Machine Learning — RF08: pronóstico de demanda con LightGBM y XGBoost */
import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { BrainCircuit } from 'lucide-react'
import {
  ejecucionesMLApi,
  entrenarMLApi,
  estadoMLApi,
  predecirMLApi,
  productosPronosticoApi,
  serieProductoMLApi,
  type EjecucionML,
  type MetricasModelo,
  type NodoPipeline,
} from '../api/client'
import { useAuthStore } from '../store/auth'
import { PantallaCargando, Skeleton, SkeletonTarjetas } from '../components/Skeleton'

const NOMBRE_ALGORITMO: Record<string, string> = {
  lightgbm: 'LightGBM',
  xgboost: 'XGBoost',
}

const ETIQUETA_ORIGEN: Record<EjecucionML['origen'], string> = {
  SCHEDULER: 'Programado',
  MANUAL: 'Manual',
  ARRANQUE: 'Al arrancar',
}

const ETIQUETA_ESTADO: Record<string, string> = {
  EXITO: 'Éxito',
  OMITIDO: 'Omitido',
  ERROR: 'Error',
  PENDIENTE: 'No ejecutado',
  EN_CURSO: 'En curso',
}

function mensajeDeError(error: unknown): string {
  if (isAxiosError(error)) {
    const detalle = error.response?.data?.detail
    if (typeof detalle === 'string') return detalle
    if (error.code === 'ECONNABORTED') return 'El servidor tardó demasiado en responder.'
    if (!error.response) return 'Sin conexión con el servidor.'
  }
  return 'No se pudo completar la operación.'
}

const numero = (n: number | null | undefined, decimales = 2) =>
  n === null || n === undefined
    ? '—'
    : n.toLocaleString('es-PE', { maximumFractionDigits: decimales })

function fechaLegible(iso: string | null): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('es-PE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function duracion(ms: number | null): string {
  if (ms === null) return ''
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`
}

/** Las cifras que deja cada nodo, en texto corto ("filas 350 · productos 14"). */
function resumenNodo(resumen: Record<string, unknown> | null): string {
  if (!resumen) return ''
  return Object.entries(resumen)
    .filter(([, v]) => typeof v === 'number' || typeof v === 'string')
    .slice(0, 4)
    .map(([k, v]) => `${k.replace(/_/g, ' ')} ${typeof v === 'number' ? numero(v, 3) : v}`)
    .join(' · ')
}

function GrafoPipeline({
  titulo,
  estructura,
  ejecucion,
}: {
  titulo: string
  estructura: NodoPipeline[]
  ejecucion: EjecucionML | null
}) {
  // Con una corrida registrada se pinta su estado real; si no, solo la forma.
  const nodos = ejecucion?.nodos.length ? ejecucion.nodos : estructura
  return (
    <div className="ml-pipeline">
      <div className="ml-pipeline-cabecera">
        <h3>{titulo}</h3>
        {ejecucion ? (
          <span className={`ml-estado ml-estado--${ejecucion.estado.toLowerCase()}`}>
            {ETIQUETA_ESTADO[ejecucion.estado]} · {ETIQUETA_ORIGEN[ejecucion.origen]} ·{' '}
            {fechaLegible(ejecucion.fecha_inicio)}
          </span>
        ) : (
          <span className="ml-estado">Sin ejecuciones registradas</span>
        )}
      </div>
      <ol className="ml-nodos">
        {nodos.map((n) => (
          <li
            key={n.nombre}
            className={`ml-nodo ml-nodo--${(n.estado ?? 'pendiente').toLowerCase()}`}
            title={n.descripcion}
          >
            <div className="ml-nodo-nombre">
              <span className="ml-punto" aria-hidden="true" />
              {n.nombre.replace(/_/g, ' ')}
              {n.duracion_ms !== null && <small>{duracion(n.duracion_ms)}</small>}
            </div>
            <div className="ml-nodo-detalle">
              {n.error ?? (resumenNodo(n.resumen) || n.descripcion)}
            </div>
            {n.depende_de.length > 1 && (
              <div className="ml-nodo-deps">espera a: {n.depende_de.join(', ').replace(/_/g, ' ')}</div>
            )}
          </li>
        ))}
      </ol>
    </div>
  )
}

function FilaMetricas({
  algoritmo,
  m,
  ganador,
}: {
  algoritmo: string
  m: MetricasModelo
  ganador: boolean
}) {
  return (
    <tr className={ganador ? 'ml-fila-ganador' : undefined}>
      <td>
        <strong>{NOMBRE_ALGORITMO[algoritmo] ?? algoritmo}</strong>
        {ganador && <span className="ml-insignia">Activo</span>}
      </td>
      <td className="derecha" data-label="MASE">{numero(m.mase, 3)}</td>
      <td className="derecha" data-label="Sesgo">{numero(m.sesgo, 2)}</td>
      <td className="derecha" data-label="MAE">{numero(m.mae, 1)}</td>
      <td className="derecha" data-label="RMSE">{numero(m.rmse, 1)}</td>
      <td className="derecha" data-label="R²">{numero(m.r2, 3)}</td>
    </tr>
  )
}

export default function MachineLearning() {
  const queryClient = useQueryClient()
  const esAdmin = useAuthStore((s) => s.usuario?.rol) === 'administrador'
  const [productoId, setProductoId] = useState<number | null>(null)
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)

  const estado = useQuery({ queryKey: ['ml', 'estado'], queryFn: estadoMLApi })
  const productos = useQuery({ queryKey: ['ml', 'productos'], queryFn: productosPronosticoApi })
  const ejecuciones = useQuery({ queryKey: ['ml', 'ejecuciones'], queryFn: () => ejecucionesMLApi() })

  const listaProductos = useMemo(() => productos.data ?? [], [productos.data])
  useEffect(() => {
    if (productoId === null && listaProductos.length) setProductoId(listaProductos[0].producto_id)
  }, [listaProductos, productoId])

  const serie = useQuery({
    queryKey: ['ml', 'serie', productoId],
    queryFn: () => serieProductoMLApi(productoId as number),
    enabled: productoId !== null,
  })

  const refrescar = () => {
    queryClient.invalidateQueries({ queryKey: ['ml'] })
    queryClient.invalidateQueries({ queryKey: ['sugerencias'] })
  }

  const entrenar = useMutation({
    mutationFn: entrenarMLApi,
    onSuccess: (corridas) => {
      const fallida = corridas.find((c) => c.estado !== 'EXITO')
      setAviso(
        fallida
          ? { tipo: 'error', texto: `El pipeline se detuvo: ${fallida.error ?? fallida.estado}` }
          : { tipo: 'ok', texto: 'Modelo reentrenado y predicciones actualizadas.' },
      )
      refrescar()
    },
    onError: (e) => setAviso({ tipo: 'error', texto: mensajeDeError(e) }),
  })

  const predecir = useMutation({
    mutationFn: predecirMLApi,
    onSuccess: (c) => {
      setAviso(
        c.estado === 'EXITO'
          ? { tipo: 'ok', texto: 'Predicciones, puntos de reorden y sugerencias actualizados.' }
          : { tipo: 'error', texto: `La predicción se detuvo: ${c.error ?? c.estado}` },
      )
      refrescar()
    },
    onError: (e) => setAviso({ tipo: 'error', texto: mensajeDeError(e) }),
  })

  if (estado.isLoading) {
    return (
      <PantallaCargando titulo="Machine Learning" descripcion="Pronóstico de demanda.">
        <SkeletonTarjetas />
        <Skeleton alto={260} />
      </PantallaCargando>
    )
  }

  const e = estado.data
  const modelo = e?.modelo_activo ?? null
  const ocupado = entrenar.isPending || predecir.isPending
  const comparacion = modelo ? Object.entries(modelo.comparacion) : []
  const puntos = serie.data?.puntos ?? []

  return (
    <section className="pantalla">
      <header className="pantalla-cabecera pantalla-cabecera-fila">
        <div>
          <h1>
            <BrainCircuit size={24} aria-hidden="true" /> Machine Learning
          </h1>
          <p>
            Pronóstico semanal de demanda por producto. Cada semana compiten LightGBM y XGBoost
            con validación walk-forward; el ganador alimenta el punto de reorden y las
            sugerencias de reabastecimiento.
          </p>
        </div>
        {esAdmin && (
          <div className="acciones-cabecera">
            <button type="button" className="boton-plano" onClick={() => predecir.mutate()}
              disabled={ocupado || !modelo}>
              {predecir.isPending ? 'Prediciendo…' : 'Volver a predecir'}
            </button>
            <button type="button" onClick={() => entrenar.mutate()} disabled={ocupado}>
              {entrenar.isPending ? 'Entrenando…' : 'Reentrenar modelo'}
            </button>
          </div>
        )}
      </header>

      {aviso && (
        <p className={aviso.tipo === 'ok' ? 'aviso-ok' : 'aviso-error'} role="status">
          {aviso.texto}
        </p>
      )}

      {estado.isError && (
        <p className="aviso-error" role="alert">
          No se pudo cargar el estado del modelo. {mensajeDeError(estado.error)}
        </p>
      )}

      {e && !modelo && (
        <div className="ml-sin-modelo" role="status">
          <strong>Todavía no hay un modelo activo.</strong>{' '}
          {e.ultimo_entrenamiento
            ? `El último entrenamiento (${fechaLegible(e.ultimo_entrenamiento.fecha_inicio)}) terminó en «${ETIQUETA_ESTADO[e.ultimo_entrenamiento.estado]}»${e.ultimo_entrenamiento.error ? `: ${e.ultimo_entrenamiento.error}` : '.'}`
            : 'Aún no se ha ejecutado ningún entrenamiento.'}{' '}
          {esAdmin ? 'Usa «Reentrenar modelo» para entrenarlo ahora.' : 'Pide a un administrador que lo entrene.'}
        </div>
      )}

      {e && (
        <div className="tarjetas">
          <article className="tarjeta tarjeta--valor">
            <span>Modelo activo</span>
            <strong>{modelo ? NOMBRE_ALGORITMO[modelo.algoritmo] ?? modelo.algoritmo : '—'}</strong>
            <small>
              {modelo
                ? `v${modelo.version} · ${fechaLegible(modelo.fecha_entrenamiento)}`
                : 'Sin entrenar'}
            </small>
          </article>
          <article className="tarjeta">
            <span>MASE</span>
            <strong>{numero(modelo?.metricas.mase, 3)}</strong>
            <small>Menor que 1: mejor que repetir la semana anterior</small>
          </article>
          <article className="tarjeta">
            <span>Sesgo</span>
            <strong>{numero(modelo ? modelo.comparacion[modelo.algoritmo]?.sesgo : null, 2)}</strong>
            <small>Demanda predicha ÷ real (1 = sin sesgo)</small>
          </article>
          <article className="tarjeta">
            <span>Historia disponible</span>
            <strong>{e.datos.semanas} sem.</strong>
            <small>
              {e.datos.productos} productos · {e.datos.desde ?? '—'} a {e.datos.hasta ?? '—'}
            </small>
          </article>
          <article className="tarjeta">
            <span>Predicciones vigentes</span>
            <strong>{e.predicciones.total}</strong>
            <small>
              {e.predicciones.total
                ? `${e.predicciones.productos} productos · ${e.predicciones.desde} a ${e.predicciones.hasta}`
                : 'Ninguna para semanas futuras'}
            </small>
          </article>
        </div>
      )}

      {comparacion.length > 0 && modelo && (
        <>
          <h2>LightGBM vs. XGBoost</h2>
          <p className="ml-nota">
            Validación walk-forward de {modelo.semanas_entrenamiento ?? '—'} semanas: siempre se
            entrena con el pasado y se evalúa en las semanas siguientes. Gana el menor MASE entre
            los modelos con sesgo entre 0,8 y 1,25.
          </p>
          <div className="tabla-envoltorio">
            <table>
              <thead>
                <tr>
                  <th>Algoritmo</th>
                  <th className="derecha">MASE</th>
                  <th className="derecha">Sesgo</th>
                  <th className="derecha">MAE (cajas)</th>
                  <th className="derecha">RMSE</th>
                  <th className="derecha">R²</th>
                </tr>
              </thead>
              <tbody>
                {comparacion.map(([algoritmo, m]) => (
                  <FilaMetricas key={algoritmo} algoritmo={algoritmo} m={m}
                    ganador={algoritmo === modelo.algoritmo} />
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {e && (
        <>
          <h2>Pipeline</h2>
          <div className="ml-pipelines">
            <GrafoPipeline titulo="Entrenamiento (lunes 01:00)" estructura={e.grafo_entrenamiento}
              ejecucion={e.ultimo_entrenamiento} />
            <GrafoPipeline titulo="Predicción (diaria 02:00)" estructura={e.grafo_prediccion}
              ejecucion={e.ultima_prediccion} />
          </div>
        </>
      )}

      <h2>Pronóstico por producto</h2>
      {productos.isError && (
        <p className="aviso-error" role="alert">{mensajeDeError(productos.error)}</p>
      )}
      <div className="ml-pronostico">
        <div className="tabla-envoltorio">
          <table>
            <thead>
              <tr>
                <th>Producto</th>
                <th className="derecha">Últimas 4 sem.</th>
                <th className="derecha">Próximas 4 sem.</th>
                <th className="derecha">Semanas con venta</th>
              </tr>
            </thead>
            <tbody>
              {listaProductos.map((p) => (
                <tr
                  key={p.producto_id}
                  className={p.producto_id === productoId ? 'ml-fila-seleccionada' : 'ml-fila-clic'}
                  onClick={() => setProductoId(p.producto_id)}
                >
                  <td>
                    <span className="mono">{p.codigo_sku}</span> {p.producto}
                  </td>
                  <td className="derecha" data-label="Últimas 4 sem.">{numero(p.demanda_ultimas_4, 1)}</td>
                  <td className="derecha" data-label="Próximas 4 sem.">
                    <strong>{numero(p.pronostico_proximas_4, 1)}</strong>
                  </td>
                  <td className="derecha" data-label="Semanas con venta">{p.semanas_con_venta}</td>
                </tr>
              ))}
              {!productos.isLoading && listaProductos.length === 0 && (
                <tr>
                  <td colSpan={4} className="vacio">Aún no hay ventas registradas para pronosticar.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="ml-grafico">
          <h3>{serie.data ? `${serie.data.codigo_sku} ${serie.data.producto}` : 'Selecciona un producto'}</h3>
          {puntos.length > 0 ? (
            <ResponsiveContainer width="100%" height={280}>
              <LineChart data={puntos} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="#e7e5e4" />
                <XAxis dataKey="etiqueta" tick={{ fontSize: 11 }} tickLine={false}
                  axisLine={{ stroke: '#e7e5e4' }} minTickGap={16} />
                <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} width={44} />
                <Tooltip
                  formatter={(v: unknown) => `${numero(typeof v === 'number' ? v : null, 1)} cajas`}
                  contentStyle={{ borderRadius: 8, border: '1px solid var(--linea)', fontSize: 13 }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line type="monotone" dataKey="real" name="Demanda real" stroke="#1c1917"
                  strokeWidth={2} dot={{ r: 2.5 }} connectNulls={false} />
                <Line type="monotone" dataKey="predicho" name="Pronóstico" stroke="#c2410c"
                  strokeWidth={2} strokeDasharray="5 4" dot={{ r: 3 }} connectNulls />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <div className="tendencia-vacia">
              <p>{serie.isLoading ? 'Cargando…' : 'Sin datos para este producto.'}</p>
            </div>
          )}
        </div>
      </div>

      <h2>Historial de ejecuciones</h2>
      <div className="tabla-envoltorio">
        <table>
          <thead>
            <tr>
              <th>Fecha</th>
              <th>Pipeline</th>
              <th>Origen</th>
              <th>Estado</th>
              <th className="derecha">Duración</th>
              <th>Detalle</th>
            </tr>
          </thead>
          <tbody>
            {(ejecuciones.data ?? []).map((c) => (
              <tr key={c.id}>
                <td className="nowrap" data-label="Fecha">{fechaLegible(c.fecha_inicio)}</td>
                <td data-label="Pipeline">{c.pipeline === 'ENTRENAMIENTO' ? 'Entrenamiento' : 'Predicción'}</td>
                <td data-label="Origen">{ETIQUETA_ORIGEN[c.origen]}</td>
                <td data-label="Estado">
                  <span className={`ml-estado ml-estado--${c.estado.toLowerCase()}`}>
                    {ETIQUETA_ESTADO[c.estado]}
                  </span>
                </td>
                <td className="derecha" data-label="Duración">{duracion(c.duracion_ms)}</td>
                <td data-label="Detalle">{c.error ?? '—'}</td>
              </tr>
            ))}
            {!ejecuciones.isLoading && (ejecuciones.data ?? []).length === 0 && (
              <tr>
                <td colSpan={6} className="vacio">Sin ejecuciones registradas todavía.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}
