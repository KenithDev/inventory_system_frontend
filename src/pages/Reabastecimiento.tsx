import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import {
  decidirSugerenciaApi,
  listarSugerenciasApi,
  type DecisionSugerencia,
  type EstadoSugerencia,
  type Sugerencia,
} from '../api/client'
import { useAuthStore } from '../store/auth'
import { PantallaCargando, SkeletonTabla } from '../components/Skeleton'
import { Factory } from 'lucide-react'

const ETIQUETA_ESTADO: Record<EstadoSugerencia, string> = {
  PENDIENTE: 'Pendiente',
  APROBADA: 'Aprobada',
  RECHAZADA: 'Rechazada',
}

function mensajeDeError(error: unknown): string {
  if (isAxiosError(error)) {
    const detalle = error.response?.data?.detail
    if (typeof detalle === 'string') return detalle
    if (!error.response) return 'Sin conexión con el servidor.'
  }
  return 'No se pudo completar la operación.'
}

function fechaCorta(iso: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString('es-PE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
}

const numero = (n: number | null) =>
  n === null ? '—' : n.toLocaleString('es-PE', { maximumFractionDigits: 2 })

export default function Reabastecimiento() {
  const queryClient = useQueryClient()
  const rol = useAuthStore((s) => s.usuario?.rol)
  const puedeDecidir = rol === 'administrador' || rol === 'almacen'

  const [estadoFiltro, setEstadoFiltro] = useState<EstadoSugerencia>('PENDIENTE')
  const [semana, setSemana] = useState('')
  const [soloNuevas, setSoloNuevas] = useState(false)

  const sugerencias = useQuery({
    queryKey: ['sugerencias', estadoFiltro],
    queryFn: () => listarSugerenciasApi(estadoFiltro),
    placeholderData: (previo) => previo,
  })

  const decidir = useMutation({
    mutationFn: ({ id, decision }: { id: number; decision: DecisionSugerencia }) =>
      decidirSugerenciaApi(id, decision),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sugerencias'] })
    },
  })

  const [errorDecision, setErrorDecision] = useState<string | null>(null)

  function decidirSugerencia(id: number, decision: DecisionSugerencia) {
    setErrorDecision(null)
    decidir.mutate({ id, decision }, { onError: (e) => setErrorDecision(mensajeDeError(e)) })
  }

  if (sugerencias.isLoading) {
    return (
      <PantallaCargando
        titulo="Reabastecimiento"
        descripcion="Sugerencias de compra a partir de la demanda prevista."
      >
        <SkeletonTabla filas={6} columnas={7} />
      </PantallaCargando>
    )
  }

  const todas = sugerencias.data ?? []
  const semanas = [...new Set(todas.map((s) => s.semana))].sort().reverse()
  const datos = todas.filter(
    (s) => (!soloNuevas || s.es_nueva !== false) && (!semana || s.semana === semana),
  )

  return (
    <section className="pantalla">
      <header className="pantalla-cabecera">
        <h1>
          <Factory size={24} aria-hidden="true" /> Reabastecimiento
        </h1>
        <p>
          Qué conviene volver a producir. La sugerencia aparece cuando el stock de un producto
          —sumando todos sus lotes— cae al punto de reorden, y se calcula con la demanda
          prevista y el tiempo que suele tardar una nueva producción.
        </p>
      </header>

      {errorDecision && (
        <p className="aviso-error" role="alert">
          {errorDecision}
        </p>
      )}

      <div className="filtros">
        <select
          value={estadoFiltro}
          onChange={(e) => {
            setEstadoFiltro(e.target.value as EstadoSugerencia)
            setSemana('')
          }}
          aria-label="Filtrar por estado"
        >
          <option value="PENDIENTE">Pendientes</option>
          <option value="APROBADA">Aprobadas</option>
          <option value="RECHAZADA">Rechazadas</option>
        </select>
        <select
          value={semana}
          onChange={(e) => setSemana(e.target.value)}
          aria-label="Filtrar por semana"
        >
          <option value="">Todas las semanas</option>
          {semanas.map((c) => (
            <option key={c} value={c}>
              Semana del {fechaCorta(c)}
            </option>
          ))}
        </select>
        <select
          value={soloNuevas ? 'nuevas' : 'todas'}
          onChange={(e) => setSoloNuevas(e.target.value === 'nuevas')}
          aria-label="Filtrar por tipo de aviso"
        >
          <option value="todas">Todos los avisos</option>
          <option value="nuevas">Solo sugerencias nuevas</option>
        </select>
      </div>

      {sugerencias.isError && (
        <p className="aviso-error" role="alert">
          No se pudieron cargar las sugerencias. {mensajeDeError(sugerencias.error)}
        </p>
      )}

      <div className="tabla-envoltorio">
        <table>
          <thead>
            <tr>
              <th>Semana</th>
              <th>Producto</th>
              <th>Demanda semanal prevista</th>
              <th>Stock ese día</th>
              <th>Punto de reorden</th>
              <th>Cajas a producir</th>
              <th>Debería estar lista</th>
              <th>Estado</th>
              <th aria-label="Acciones" />
            </tr>
          </thead>
          <tbody>
            {datos.map((s: Sugerencia) => (
              <tr key={s.id}>
                <td className="nowrap" data-label="Semana">{fechaCorta(s.semana)}</td>
                <td>
                  <span className="mono">{s.codigo_sku}</span> {s.producto}
                </td>
                <td data-label="Demanda semanal prevista">{numero(s.demanda_predicha_momento)}</td>
                <td data-label="Stock ese día">{numero(s.stock_actual_momento)} caj</td>
                <td data-label="Punto de reorden">{numero(s.punto_reorden_momento)}</td>
                <td data-label="Cajas a producir">
                  <strong>{numero(s.cantidad_sugerida)} caj</strong>
                </td>
                <td className="nowrap" data-label="Debería estar lista">
                  {s.fecha_propuesta ? fechaCorta(s.fecha_propuesta) : '—'}
                </td>
                <td data-label="Estado">
                  <span className={`estado-alerta ${s.estado.toLowerCase()}`}>
                    {ETIQUETA_ESTADO[s.estado]}
                  </span>
                </td>
                <td className="acciones">
                  {s.estado === 'APROBADA' && (
                    <Link
                      to="/lotes"
                      state={{ producir: { productoId: s.producto_id, cajas: s.cantidad_sugerida } }}
                      className="boton-plano"
                    >
                      <Factory size={15} aria-hidden="true" />
                      Programar producción
                    </Link>
                  )}
                  {s.estado === 'PENDIENTE' && puedeDecidir && (
                    <>
                      <button
                        type="button"
                        className="boton-plano"
                        onClick={() => decidirSugerencia(s.id, 'APROBADA')}
                        disabled={decidir.isPending}
                      >
                        Aprobar
                      </button>{' '}
                      <button
                        type="button"
                        className="boton-plano peligro"
                        onClick={() => decidirSugerencia(s.id, 'RECHAZADA')}
                        disabled={decidir.isPending}
                      >
                        Rechazar
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}

            {datos.length === 0 && (
              <tr>
                <td colSpan={9} className="vacio">
                  {estadoFiltro === 'PENDIENTE' && todas.length === 0
                    ? 'No hay sugerencias pendientes.'
                    : 'Ninguna sugerencia coincide con el filtro.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}
