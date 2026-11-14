/** Hook compartido para el contador de alertas — RF05. */
import { useQuery, type UseQueryOptions } from '@tanstack/react-query'
import { contarAlertasApi, type ContadorAlertas, type EstadoAlerta } from '../api/client'

export function alertasContadorQueryKey(estado: EstadoAlerta) {
  return ['alertas-contador', estado] as const
}

export function useAlertasContador(
  estado: EstadoAlerta,
  opciones: Partial<UseQueryOptions<ContadorAlertas>> = {},
) {
  return useQuery({
    queryKey: alertasContadorQueryKey(estado),
    queryFn: () => contarAlertasApi({ estado }),
    ...opciones,
  })
}
