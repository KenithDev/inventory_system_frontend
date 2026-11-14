import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import { Pencil, Plus, Trash2, Warehouse, X } from 'lucide-react'
import {
  actualizarAlmacenApi,
  crearAlmacenApi,
  eliminarAlmacenApi,
  listarAlmacenesApi,
  type Almacen,
  type AlmacenFormulario,
} from '../api/client'
import { SkeletonTabla } from '../components/Skeleton'
import EstadoVacio from '../components/EstadoVacio'

const VACIO: AlmacenFormulario = { codigo: '', nombre: '', direccion: '', tipo: '' }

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

/** Cadena vacía → null: para el backend "" y "sin dato" no son lo mismo. */
const oNulo = (v: string | null | undefined) => (v?.trim() ? v.trim() : null)

export default function Almacenes() {
  const queryClient = useQueryClient()

  const [formulario, setFormulario] = useState<AlmacenFormulario | null>(null)
  const [editando, setEditando] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [borrando, setBorrando] = useState<Almacen | null>(null)
  const [errorBorrado, setErrorBorrado] = useState<string | null>(null)

  const almacenes = useQuery({ queryKey: ['almacenes'], queryFn: listarAlmacenesApi })

  function invalidar() {
    queryClient.invalidateQueries({ queryKey: ['almacenes'] })
    // La ubicación interna cambia con el almacén: quien la use debe releerla.
    queryClient.invalidateQueries({ queryKey: ['ubicaciones'] })
  }

  const guardar = useMutation({
    mutationFn: (datos: AlmacenFormulario) =>
      editando === null ? crearAlmacenApi(datos) : actualizarAlmacenApi(editando, datos),
    onSuccess: () => {
      invalidar()
      setFormulario(null)
    },
    onError: (e) => setError(mensajeDeError(e)),
  })

  const borrar = useMutation({
    mutationFn: (id: number) => eliminarAlmacenApi(id),
    onSuccess: () => {
      invalidar()
      setBorrando(null)
    },
    onError: (e) => setErrorBorrado(mensajeDeError(e)),
  })

  function nuevo() {
    setFormulario(VACIO)
    setEditando(null)
    setError(null)
  }

  function editar(a: Almacen) {
    setFormulario({
      codigo: a.codigo,
      nombre: a.nombre,
      direccion: a.direccion ?? '',
      tipo: a.tipo ?? '',
    })
    setEditando(a.id)
    setError(null)
  }

  function enviar(evento: React.FormEvent) {
    evento.preventDefault()
    if (!formulario) return
    setError(null)

    if (!formulario.nombre.trim()) {
      setError('El nombre del almacén es obligatorio.')
      return
    }
    if (!formulario.codigo.trim()) {
      setError('El código es obligatorio (por ejemplo, ALM-CHANCAY).')
      return
    }

    guardar.mutate({
      codigo: formulario.codigo.trim().toUpperCase(),
      nombre: formulario.nombre.trim(),
      direccion: oNulo(formulario.direccion),
      tipo: oNulo(formulario.tipo),
    })
  }

  const lista = almacenes.data ?? []

  return (
    <section className="pantalla">
      <header className="pantalla-cabecera pantalla-cabecera-fila">
        <div>
          <h1>
            <Warehouse size={24} aria-hidden="true" /> Almacenes
          </h1>
          <p>Los locales donde se guarda la mercadería.</p>
        </div>
        <button type="button" onClick={nuevo}>
          <Plus size={16} aria-hidden="true" />
          Nuevo almacén
        </button>
      </header>

      {almacenes.isLoading && <SkeletonTabla filas={3} columnas={3} />}

      {almacenes.isError && (
        <p className="aviso-error" role="alert">
          No se pudieron cargar los almacenes. {mensajeDeError(almacenes.error)}
        </p>
      )}

      {almacenes.isSuccess && lista.length === 0 && (
        <EstadoVacio
          icono={Warehouse}
          titulo="Todavía no hay almacenes"
          detalle="Un almacén es el local donde se guarda la mercadería: Chancay, Unicachi…"
          accion={
            <button type="button" onClick={nuevo}>
              <Plus size={16} aria-hidden="true" />
              Nuevo almacén
            </button>
          }
        />
      )}

      {almacenes.isSuccess && lista.length > 0 && (
        <div className="tabla-envoltorio">
          <table>
            <thead>
              <tr>
                <th>Almacén</th>
                <th>Dirección</th>
                <th>Tipo</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {lista.map((a) => (
                <tr key={a.id}>
                  <td data-label="Almacén">
                    <div className="celda-codigo-barras">{a.codigo}</div>
                    {a.nombre}
                  </td>
                  <td data-label="Dirección">{a.direccion ?? '—'}</td>
                  <td data-label="Tipo">
                    {a.tipo ? <span className="etiqueta-marca">{a.tipo}</span> : '—'}
                  </td>
                  <td className="acciones">
                    <button type="button" className="boton-plano" onClick={() => editar(a)}>
                      <Pencil size={15} aria-hidden="true" />
                      Editar
                    </button>
                    <button
                      type="button"
                      className="boton-plano peligro"
                      onClick={() => {
                        setErrorBorrado(null)
                        setBorrando(a)
                      }}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                      Eliminar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {formulario && (
        <div className="modal-fondo" role="dialog" aria-modal="true" aria-label="Almacén">
          <form className="modal" onSubmit={enviar} noValidate>
            <h2>{editando === null ? 'Nuevo almacén' : 'Editar almacén'}</h2>

            {error && (
              <p className="aviso-error" role="alert">
                {error}
              </p>
            )}

            <div className="rejilla">
              <label className="campo ancho">
                Nombre del almacén
                <input
                  type="text"
                  value={formulario.nombre}
                  maxLength={80}
                  autoFocus
                  onChange={(e) => setFormulario((f) => f && { ...f, nombre: e.target.value })}
                  placeholder="Almacén Chancay"
                />
              </label>

              <label className="campo">
                Código
                <input
                  type="text"
                  value={formulario.codigo}
                  maxLength={15}
                  onChange={(e) => setFormulario((f) => f && { ...f, codigo: e.target.value })}
                  placeholder="ALM-CHANCAY"
                />
                <small className="pista">Corto y sin espacios. No se repite.</small>
              </label>

              <label className="campo">
                Tipo (opcional)
                <input
                  type="text"
                  value={formulario.tipo ?? ''}
                  maxLength={25}
                  onChange={(e) => setFormulario((f) => f && { ...f, tipo: e.target.value })}
                  placeholder="PRINCIPAL, PUNTO_VENTA…"
                />
              </label>

              <label className="campo ancho">
                Dirección (opcional)
                <input
                  type="text"
                  value={formulario.direccion ?? ''}
                  onChange={(e) =>
                    setFormulario((f) => f && { ...f, direccion: e.target.value })
                  }
                  placeholder="Chancay, Huaral, Lima"
                />
              </label>
            </div>

            <div className="modal-acciones">
              <button type="button" className="boton-plano" onClick={() => setFormulario(null)}>
                <X size={15} aria-hidden="true" />
                Cancelar
              </button>
              <button type="submit" disabled={guardar.isPending}>
                {guardar.isPending ? 'Guardando…' : 'Guardar'}
              </button>
            </div>
          </form>
        </div>
      )}

      {borrando && (
        <div
          className="modal-fondo"
          role="dialog"
          aria-modal="true"
          aria-label="Eliminar almacén"
        >
          <div className="modal">
            <h2>¿Eliminar {borrando.nombre}?</h2>
            <p>
              Solo se puede eliminar si nunca se movió mercadería en él. La acción no se puede
              deshacer.
            </p>

            {errorBorrado && (
              <p className="aviso-error" role="alert">
                {errorBorrado}
              </p>
            )}

            <div className="modal-acciones">
              <button type="button" className="boton-plano" onClick={() => setBorrando(null)}>
                Cancelar
              </button>
              <button
                type="button"
                disabled={borrar.isPending}
                onClick={() => borrar.mutate(borrando.id)}
              >
                {borrar.isPending ? 'Eliminando…' : 'Eliminar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
