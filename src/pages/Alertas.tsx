/** Alertas — RF05 */
import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import {
  atenderAlertaApi,
  listarAlertasApi,
  type Alerta,
  type EstadoAlerta,
  type NivelAlerta,
  type TipoAlerta,
} from '../api/client'
import { alertasContadorQueryKey, useAlertasContador } from '../hooks/useAlertas'
import { useAuthStore } from '../store/auth'
import Notificaciones from '../components/Notificaciones'
import { SkeletonTabla, SkeletonTarjetas } from '../components/Skeleton'
import { Bell } from 'lucide-react'

const TAMANO_PAGINA = 15

const ETIQUETA_TIPO: Record<TipoAlerta, string> = {
  MINIMO: 'Stock mínimo',
  ROP: 'Punto de reorden',
  VENCIMIENTO: 'Vencimiento',
  DESPACHO_PROXIMO: 'Pedido por vencer',
  DESPACHO_VENCIDO: 'Pedido vencido',
  DESPACHO_REALIZADO: 'Pedido despachado',
}

/** Las alertas de despacho (RF11) no tienen producto: llevan pedido y cliente. */
const esAlertaDeDespacho = (tipo: TipoAlerta) => tipo.startsWith('DESPACHO_')

const ETIQUETA_NIVEL: Record<NivelAlerta, string> = {
  ALTA: 'Alta',
  MEDIA: 'Media',
  BAJA: 'Baja',
}

const ETIQUETA_ESTADO: Record<EstadoAlerta, string> = {
  PENDIENTE: 'Pendiente',
  ATENDIDA: 'Atendida',
  DESCARTADA: 'Descartada',
}

function mensajeDeError(error: unknown): string {
  if (isAxiosError(error)) {
    const detalle = error.response?.data?.detail
    if (typeof detalle === 'string') return detalle
    if (!error.response) return 'Sin conexión con el servidor.'
  }
  return 'No se pudo completar la operación.'
}

function fechaLegible(iso: string): string {
  return new Date(iso).toLocaleString('es-PE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const numero = (n: number | null) =>
  n === null ? '—' : n.toLocaleString('es-PE', { maximumFractionDigits: 2 })

export default function Alertas() {
  const queryClient = useQueryClient()
  const rol = useAuthStore((s) => s.usuario?.rol)
  const puedeAtender = rol === 'administrador' || rol === 'almacen'

  const [pagina, setPagina] = useState(1)
  const [estadoFiltro, setEstadoFiltro] = useState<EstadoAlerta>('PENDIENTE')
  const [tipoFiltro, setTipoFiltro] = useState<TipoAlerta | ''>('')

  const filtros = useMemo(
    () => ({
      pagina,
      tamano: TAMANO_PAGINA,
      estado: estadoFiltro,
      ...(tipoFiltro ? { tipo: tipoFiltro } : {}),
    }),
    [pagina, estadoFiltro, tipoFiltro],
  )

  const alertas = useQuery({
    queryKey: ['alertas', filtros],
    queryFn: () => listarAlertasApi(filtros),
    placeholderData: (previo) => previo,
  })

  const pendientes = useAlertasContador('PENDIENTE')
  const atendidas = useAlertasContador('ATENDIDA')

  const atender = useMutation({
    mutationFn: atenderAlertaApi,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['alertas'] })
      queryClient.invalidateQueries({ queryKey: alertasContadorQueryKey('PENDIENTE') })
      queryClient.invalidateQueries({ queryKey: alertasContadorQueryKey('ATENDIDA') })
    },
  })

  const [errorAtender, setErrorAtender] = useState<string | null>(null)

  function atenderAlerta(id: number) {
    setErrorAtender(null)
    atender.mutate(id, { onError: (e) => setErrorAtender(mensajeDeError(e)) })
  }

  const datos = alertas.data
  const cargandoResumen = pendientes.isLoading || atendidas.isLoading

  return (
    <section className="pantalla">
      <header className="pantalla-cabecera">
        <h1>
          <Bell size={24} aria-hidden="true" /> Alertas
        </h1>
        <p>
          Avisos de stock mínimo, punto de reorden, vencimiento y pedidos de despacho,
          generados automáticamente.
        </p>
      </header>

      <Notificaciones />

      {cargandoResumen && <SkeletonTarjetas cantidad={2} />}

      {!cargandoResumen && (
        <div className="tarjetas">
          <article className={pendientes.data?.total ? 'tarjeta alerta-critica' : 'tarjeta'}>
            <span>Pendientes</span>
            <strong>{pendientes.data?.total ?? 0}</strong>
          </article>
          <article className="tarjeta">
            <span>Atendidas</span>
            <strong>{atendidas.data?.total ?? 0}</strong>
          </article>
        </div>
      )}

      {errorAtender && (
        <p className="aviso-error" role="alert">
          {errorAtender}
        </p>
      )}

      <div className="filtros">
        <select
          value={estadoFiltro}
          onChange={(e) => {
            setEstadoFiltro(e.target.value as EstadoAlerta)
            setPagina(1)
          }}
          aria-label="Filtrar por estado"
        >
          <option value="PENDIENTE">Pendientes</option>
          <option value="ATENDIDA">Atendidas</option>
          <option value="DESCARTADA">Descartadas</option>
        </select>

        <select
          value={tipoFiltro}
          onChange={(e) => {
            setTipoFiltro(e.target.value as TipoAlerta | '')
            setPagina(1)
          }}
          aria-label="Filtrar por tipo"
        >
          <option value="">Todos los tipos</option>
          <option value="MINIMO">Stock mínimo</option>
          <option value="ROP">Punto de reorden</option>
          <option value="VENCIMIENTO">Vencimiento</option>
          <option value="DESPACHO_PROXIMO">Pedido por vencer</option>
          <option value="DESPACHO_VENCIDO">Pedido vencido</option>
          <option value="DESPACHO_REALIZADO">Pedido despachado</option>
        </select>
      </div>

      {alertas.isLoading && <SkeletonTabla filas={8} columnas={6} />}

      {alertas.isError && (
        <p className="aviso-error" role="alert">
          No se pudieron cargar las alertas. {mensajeDeError(alertas.error)}
        </p>
      )}

      {datos && (
        <>
          <div className="tabla-envoltorio">
            <table>
              <thead>
                <tr>
                  <th>Generada</th>
                  <th>SKU / Pedido</th>
                  <th>Producto / Cliente</th>
                  <th>Tipo</th>
                  <th>Nivel</th>
                  <th>Mensaje</th>
                  <th>Estado</th>
                  <th aria-label="Acciones" />
                </tr>
              </thead>
              <tbody>
                {datos.items.map((a: Alerta) => (
                  <tr key={a.id}>
                    <td className="nowrap" data-label="Generada">
                      {fechaLegible(a.generada_en)}
                    </td>
                    {esAlertaDeDespacho(a.tipo) ? (
                      <>
                        <td className="mono" data-label="SKU / Pedido">#{a.pedido_id}</td>
                        <td className="celda-titulo">
                          {a.cliente}
                          {a.fecha_limite_pedido && (
                            <div className="detalle-atencion">
                              Fecha límite: {a.fecha_limite_pedido}
                            </div>
                          )}
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="mono" data-label="SKU / Pedido">{a.codigo_sku}</td>
                        <td className="celda-titulo">{a.producto}</td>
                      </>
                    )}
                    <td data-label="Tipo">{ETIQUETA_TIPO[a.tipo]}</td>
                    <td data-label="Nivel">
                      <span className={`nivel ${a.nivel.toLowerCase()}`}>
                        <span className="punto" aria-hidden="true" />
                        {ETIQUETA_NIVEL[a.nivel]}
                      </span>
                    </td>
                    <td data-label="Mensaje">
                      {a.mensaje}
                      {!esAlertaDeDespacho(a.tipo) &&
                        a.valor_referencia !== null &&
                        a.valor_actual !== null && (
                          <>
                            {' '}
                            <span className="muted">
                              ({numero(a.valor_actual)} / {numero(a.valor_referencia)})
                            </span>
                          </>
                        )}
                    </td>
                    <td data-label="Estado">
                      <span className={`estado-alerta ${a.estado.toLowerCase()}`}>
                        {ETIQUETA_ESTADO[a.estado]}
                      </span>
                      {a.estado !== 'PENDIENTE' && a.atendida_por_nombre && (
                        <div className="detalle-atencion">
                          {a.atendida_por_nombre}
                          {a.atendida_en ? ` · ${fechaLegible(a.atendida_en)}` : ''}
                        </div>
                      )}
                    </td>
                    <td className="acciones">
                      {a.estado === 'PENDIENTE' && puedeAtender && (
                        <button
                          type="button"
                          className="boton-plano"
                          onClick={() => atenderAlerta(a.id)}
                          disabled={atender.isPending}
                        >
                          Atender
                        </button>
                      )}
                    </td>
                  </tr>
                ))}

                {datos.items.length === 0 && (
                  <tr>
                    <td colSpan={8} className="vacio">
                      {estadoFiltro === 'PENDIENTE'
                        ? 'No hay alertas pendientes.'
                        : 'Ninguna alerta coincide con los filtros.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="paginacion">
            <span>
              {datos.total} {datos.total === 1 ? 'alerta' : 'alertas'}
              {datos.paginas > 1 && ` · página ${datos.pagina} de ${datos.paginas}`}
            </span>
            {datos.paginas > 1 && (
              <div className="paginacion-botones">
                <button
                  type="button"
                  className="boton-plano"
                  onClick={() => setPagina((p) => p - 1)}
                  disabled={datos.pagina <= 1}
                >
                  Anterior
                </button>
                <button
                  type="button"
                  className="boton-plano"
                  onClick={() => setPagina((p) => p + 1)}
                  disabled={datos.pagina >= datos.paginas}
                >
                  Siguiente
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  )
}
