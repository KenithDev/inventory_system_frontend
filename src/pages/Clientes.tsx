/** Clientes — registro y mantenimiento.
 *
 * Antes de esto, un cliente solo podía crearse como efecto colateral de
 * registrar una venta: no había forma de darlo de alta —ni de corregir su
 * razón social— fuera de ese flujo. Esta pantalla cubre el CRUD completo. */
import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import {
  actualizarClienteApi,
  crearClienteApi,
  desactivarClienteApi,
  listarClientesApi,
  type Cliente,
  type ClienteFormulario,
} from '../api/client'
import { useAuthStore } from '../store/auth'
import { SkeletonTabla } from '../components/Skeleton'
import { Users, Plus } from 'lucide-react'

const TAMANO_PAGINA = 10

const FORMULARIO_VACIO: ClienteFormulario = {
  ruc: '',
  razon_social: '',
  direccion: '',
  canal: '',
}

type Errores = Partial<Record<keyof ClienteFormulario, string>>

/** Validación en cliente. El servidor vuelve a validar exactamente lo mismo: */
function validar(f: ClienteFormulario): Errores {
  const e: Errores = {}

  if (!/^\d{8}(\d{3})?$/.test(f.ruc.trim())) {
    e.ruc = 'Debe ser un DNI (8 dígitos) o un RUC (11).'
  }
  if (!f.razon_social.trim()) e.razon_social = 'El nombre o razón social es obligatorio.'

  return e
}

function mensajeDeError(error: unknown): string {
  if (isAxiosError(error)) {
    const detalle = error.response?.data?.detail
    if (typeof detalle === 'string') return detalle
    if (Array.isArray(detalle) && detalle.length) {
      return detalle
        .map((d: { msg?: string }) => d.msg)
        .filter(Boolean)
        .join(' · ')
    }
    if (!error.response) return 'Sin conexión con el servidor.'
  }
  return 'No se pudo completar la operación.'
}

export default function Clientes() {
  const queryClient = useQueryClient()
  const puedeEditar = useAuthStore((s) => s.usuario?.rol) === 'administrador'

  const [pagina, setPagina] = useState(1)
  const [texto, setTexto] = useState('')
  const [textoAplicado, setTextoAplicado] = useState('')

  const [abierto, setAbierto] = useState(false)
  const [editando, setEditando] = useState<Cliente | null>(null)
  const [form, setForm] = useState<ClienteFormulario>(FORMULARIO_VACIO)
  const [errores, setErrores] = useState<Errores>({})
  const [errorServidor, setErrorServidor] = useState<string | null>(null)

  useEffect(() => {
    const t = setTimeout(() => {
      setTextoAplicado(texto)
      setPagina(1)
    }, 350)
    return () => clearTimeout(t)
  }, [texto])

  const filtros = useMemo(
    () => ({
      pagina,
      tamano: TAMANO_PAGINA,
      ...(textoAplicado.trim() ? { texto: textoAplicado.trim() } : {}),
    }),
    [pagina, textoAplicado],
  )

  const clientes = useQuery({
    queryKey: ['clientes', filtros],
    queryFn: () => listarClientesApi(filtros),
    placeholderData: (previo) => previo,
  })

  const guardar = useMutation({
    mutationFn: (datos: ClienteFormulario) =>
      editando ? actualizarClienteApi(editando.id, datos) : crearClienteApi(datos),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clientes'] })
      cerrar()
    },
    onError: (e) => setErrorServidor(mensajeDeError(e)),
  })

  const desactivar = useMutation({
    mutationFn: desactivarClienteApi,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['clientes'] }),
  })

  function abrirNuevo() {
    setEditando(null)
    setForm(FORMULARIO_VACIO)
    setErrores({})
    setErrorServidor(null)
    setAbierto(true)
  }

  function abrirEdicion(c: Cliente) {
    setEditando(c)
    setForm({
      ruc: c.ruc,
      razon_social: c.razon_social,
      direccion: c.direccion ?? '',
      canal: c.canal ?? '',
    })
    setErrores({})
    setErrorServidor(null)
    setAbierto(true)
  }

  function cerrar() {
    setAbierto(false)
    setEditando(null)
  }

  function enviar(evento: React.FormEvent) {
    evento.preventDefault()
    setErrorServidor(null)

    const fallos = validar(form)
    setErrores(fallos)
    if (Object.keys(fallos).length) return

    guardar.mutate({
      ruc: form.ruc.trim(),
      razon_social: form.razon_social.trim(),
      direccion: form.direccion?.trim() || null,
      canal: form.canal?.trim() || null,
    })
  }

  function campo<K extends keyof ClienteFormulario>(clave: K, valor: ClienteFormulario[K]) {
    setForm((f) => ({ ...f, [clave]: valor }))
    setErrores((e) => ({ ...e, [clave]: undefined }))
  }

  const datos = clientes.data
  const hayFiltros = Boolean(textoAplicado)

  return (
    <section className="pantalla">
      <header className="pantalla-cabecera pantalla-cabecera-fila">
        <div>
          <h1>
            <Users size={24} aria-hidden="true" /> Clientes
          </h1>
          <p>Registro de clientes, independiente de generar una venta o un pedido.</p>
        </div>
        {puedeEditar && (
          <button type="button" onClick={abrirNuevo}>
            <Plus size={16} aria-hidden="true" />
            Nuevo cliente
          </button>
        )}
      </header>

      <div className="filtros">
        <input
          type="search"
          placeholder="Buscar por documento o razón social…"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          aria-label="Buscar clientes"
        />

        {hayFiltros && (
          <button
            type="button"
            className="boton-plano"
            onClick={() => {
              setTexto('')
              setPagina(1)
            }}
          >
            Limpiar
          </button>
        )}
      </div>

      {clientes.isLoading && <SkeletonTabla filas={8} columnas={4} />}

      {clientes.isError && (
        <p className="aviso-error" role="alert">
          No se pudieron cargar los clientes. {mensajeDeError(clientes.error)}
        </p>
      )}

      {datos && (
        <>
          <div className="tabla-envoltorio">
            <table>
              <thead>
                <tr>
                  <th>Documento</th>
                  <th>Razón social</th>
                  <th>Dirección</th>
                  <th>Canal</th>
                  {puedeEditar && <th aria-label="Acciones" />}
                </tr>
              </thead>
              <tbody>
                {datos.items.map((c) => (
                  <tr key={c.id}>
                    <td className="mono">{c.ruc}</td>
                    <td className="celda-titulo" data-label="Razón social">
                      {c.razon_social}
                    </td>
                    <td data-label="Dirección">{c.direccion ?? '—'}</td>
                    <td data-label="Canal">{c.canal ?? '—'}</td>
                    {puedeEditar && (
                      <td className="acciones">
                        <button
                          type="button"
                          className="boton-plano"
                          onClick={() => abrirEdicion(c)}
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          className="boton-plano peligro"
                          onClick={() => desactivar.mutate(c.id)}
                          disabled={desactivar.isPending}
                        >
                          Desactivar
                        </button>
                      </td>
                    )}
                  </tr>
                ))}

                {datos.items.length === 0 && (
                  <tr>
                    <td colSpan={4 + (puedeEditar ? 1 : 0)} className="vacio">
                      {hayFiltros
                        ? 'Ningún cliente coincide con la búsqueda.'
                        : 'Todavía no hay clientes registrados.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="paginacion">
            <span>
              {datos.total} {datos.total === 1 ? 'cliente' : 'clientes'}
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

      {abierto && (
        <div className="modal-fondo" role="dialog" aria-modal="true" aria-label="Cliente">
          <form className="modal" onSubmit={enviar} noValidate>
            <h2>{editando ? `Editar ${editando.razon_social}` : 'Nuevo cliente'}</h2>

            {errorServidor && (
              <p className="aviso-error" role="alert">
                {errorServidor}
              </p>
            )}

            <div className="rejilla">
              <label className={errores.ruc ? 'campo con-error' : 'campo'}>
                DNI o RUC
                <input
                  value={form.ruc}
                  maxLength={11}
                  onChange={(e) => campo('ruc', e.target.value.replace(/\D/g, ''))}
                  placeholder="8 u 11 dígitos"
                />
                {errores.ruc && <small>{errores.ruc}</small>}
              </label>

              <label className={errores.razon_social ? 'campo con-error' : 'campo'}>
                Nombre o razón social
                <input
                  value={form.razon_social}
                  onChange={(e) => campo('razon_social', e.target.value)}
                />
                {errores.razon_social && <small>{errores.razon_social}</small>}
              </label>

              <label className="campo ancho">
                Dirección (opcional)
                <input
                  value={form.direccion ?? ''}
                  onChange={(e) => campo('direccion', e.target.value)}
                />
              </label>

              <label className="campo">
                Canal (opcional)
                <input
                  value={form.canal ?? ''}
                  onChange={(e) => campo('canal', e.target.value)}
                  placeholder="mayorista, minorista…"
                />
              </label>
            </div>

            <div className="modal-acciones">
              <button type="button" className="boton-plano" onClick={cerrar}>
                Cancelar
              </button>
              <button type="submit" disabled={guardar.isPending}>
                {guardar.isPending ? 'Guardando…' : 'Guardar'}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  )
}
