/** Equipos — activos fijos de la fábrica (cómputo, maquinaria, vehículos). */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import { HardHat, Pencil, Plus, Trash2, X } from 'lucide-react'
import {
  actualizarActivoApi,
  crearActivoApi,
  eliminarActivoApi,
  listarActivosApi,
  listarAlmacenesApi,
  type Activo,
  type ActivoFormulario,
  type CategoriaActivo,
  type EstadoActivo,
} from '../api/client'
import { useAuthStore } from '../store/auth'
import { SkeletonTabla } from '../components/Skeleton'
import EstadoVacio from '../components/EstadoVacio'

const CATEGORIAS: { valor: CategoriaActivo; etiqueta: string }[] = [
  { valor: 'COMPUTO', etiqueta: 'Cómputo' },
  { valor: 'MAQUINARIA', etiqueta: 'Maquinaria' },
  { valor: 'VEHICULO', etiqueta: 'Vehículo' },
  { valor: 'OTRO', etiqueta: 'Otro' },
]

const ESTADOS: { valor: EstadoActivo; etiqueta: string }[] = [
  { valor: 'OPERATIVO', etiqueta: 'Operativo' },
  { valor: 'EN_REPARACION', etiqueta: 'En reparación' },
  { valor: 'BAJA', etiqueta: 'De baja' },
]

interface Formulario {
  codigo_interno: string
  nombre: string
  categoria: CategoriaActivo
  marca: string
  modelo: string
  numero_serie: string
  anio_compra: string
  anio_fabricacion: string
  almacen_id: number
  estado: EstadoActivo
  valor_compra: string
  observacion: string
}

const VACIO: Formulario = {
  codigo_interno: '',
  nombre: '',
  categoria: 'OTRO',
  marca: '',
  modelo: '',
  numero_serie: '',
  anio_compra: '',
  anio_fabricacion: '',
  almacen_id: 0,
  estado: 'OPERATIVO',
  valor_compra: '',
  observacion: '',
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

const oNulo = (v: string) => (v.trim() ? v.trim() : null)
const numeroONulo = (v: string) => (v.trim() ? Number(v.trim()) : null)

export default function Equipos() {
  const queryClient = useQueryClient()
  const rol = useAuthStore((s) => s.usuario?.rol)
  const esAdmin = rol === 'administrador'

  const [formulario, setFormulario] = useState<Formulario | null>(null)
  const [editando, setEditando] = useState<Activo | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [borrando, setBorrando] = useState<Activo | null>(null)
  const [errorBorrado, setErrorBorrado] = useState<string | null>(null)

  const equipos = useQuery({ queryKey: ['activos'], queryFn: listarActivosApi })
  const almacenes = useQuery({
    queryKey: ['almacenes'],
    queryFn: listarAlmacenesApi,
    enabled: esAdmin,
  })

  function invalidar() {
    queryClient.invalidateQueries({ queryKey: ['activos'] })
  }

  const guardar = useMutation({
    mutationFn: (datos: Formulario) => {
      if (!esAdmin) {
        return crearActivoApi({
          nombre: datos.nombre,
          marca: oNulo(datos.marca),
          numero_serie: datos.numero_serie,
          anio_compra: numeroONulo(datos.anio_compra),
          anio_fabricacion: numeroONulo(datos.anio_fabricacion),
        })
      }
      const cuerpo: ActivoFormulario = {
        codigo_interno: datos.codigo_interno.trim().toUpperCase(),
        nombre: datos.nombre,
        categoria: datos.categoria,
        marca: oNulo(datos.marca),
        modelo: oNulo(datos.modelo),
        numero_serie: datos.numero_serie,
        anio_compra: numeroONulo(datos.anio_compra),
        anio_fabricacion: numeroONulo(datos.anio_fabricacion),
        almacen_id: datos.almacen_id || null,
        estado: datos.estado,
        valor_compra: oNulo(datos.valor_compra),
        observacion: oNulo(datos.observacion),
      }
      return editando ? actualizarActivoApi(editando.id, cuerpo) : crearActivoApi(cuerpo)
    },
    onSuccess: () => {
      invalidar()
      setFormulario(null)
    },
    onError: (e) => setError(mensajeDeError(e)),
  })

  const borrar = useMutation({
    mutationFn: (id: number) => eliminarActivoApi(id),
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

  function editar(a: Activo) {
    setFormulario({
      codigo_interno: a.codigo_interno,
      nombre: a.nombre,
      categoria: a.categoria,
      marca: a.marca ?? '',
      modelo: a.modelo ?? '',
      numero_serie: a.numero_serie ?? '',
      anio_compra: a.anio_compra?.toString() ?? '',
      anio_fabricacion: a.anio_fabricacion?.toString() ?? '',
      almacen_id: a.almacen_id ?? 0,
      estado: a.estado,
      valor_compra: a.valor_compra ?? '',
      observacion: a.observacion ?? '',
    })
    setEditando(a)
    setError(null)
  }

  function enviar(evento: React.FormEvent) {
    evento.preventDefault()
    if (!formulario) return
    setError(null)

    if (!formulario.nombre.trim()) {
      setError('El nombre del equipo es obligatorio.')
      return
    }
    if (!formulario.numero_serie.trim()) {
      setError('El número de serie es obligatorio.')
      return
    }
    if (esAdmin && !formulario.codigo_interno.trim()) {
      setError('El código interno es obligatorio.')
      return
    }

    guardar.mutate(formulario)
  }

  const lista = equipos.data ?? []

  return (
    <section className="pantalla">
      <header className="pantalla-cabecera pantalla-cabecera-fila">
        <div>
          <h1>
            <HardHat size={24} aria-hidden="true" /> Equipos
          </h1>
          <p>
            {esAdmin
              ? 'Cómputo, maquinaria y vehículos de la fábrica.'
              : 'Registra los equipos a tu cargo.'}
          </p>
        </div>
        <button type="button" onClick={nuevo}>
          <Plus size={16} aria-hidden="true" />
          Nuevo equipo
        </button>
      </header>

      {equipos.isLoading && <SkeletonTabla filas={3} columnas={4} />}

      {equipos.isError && (
        <p className="aviso-error" role="alert">
          No se pudieron cargar los equipos. {mensajeDeError(equipos.error)}
        </p>
      )}

      {equipos.isSuccess && lista.length === 0 && (
        <EstadoVacio
          icono={HardHat}
          titulo="Todavía no hay equipos registrados"
          detalle="Un equipo es cualquier máquina, vehículo o equipo de cómputo a tu cargo."
          accion={
            <button type="button" onClick={nuevo}>
              <Plus size={16} aria-hidden="true" />
              Nuevo equipo
            </button>
          }
        />
      )}

      {equipos.isSuccess && lista.length > 0 && (
        <div className="tabla-envoltorio">
          <table>
            <thead>
              <tr>
                <th>Equipo</th>
                <th>Marca</th>
                <th>N.º de serie</th>
                <th className="derecha">Año compra</th>
                <th className="derecha">Año fabricación</th>
                {esAdmin && <th aria-label="Acciones" />}
              </tr>
            </thead>
            <tbody>
              {lista.map((a) => (
                <tr key={a.id}>
                  <td data-label="Equipo">
                    <div className="celda-codigo-barras">{a.codigo_interno}</div>
                    {a.nombre}
                  </td>
                  <td data-label="Marca">{a.marca ?? '—'}</td>
                  <td className="mono" data-label="N.º de serie">{a.numero_serie ?? '—'}</td>
                  <td className="derecha" data-label="Año compra">{a.anio_compra ?? '—'}</td>
                  <td className="derecha" data-label="Año fabricación">
                    {a.anio_fabricacion ?? '—'}
                  </td>
                  {esAdmin && (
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
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {formulario && (
        <div className="modal-fondo" role="dialog" aria-modal="true" aria-label="Equipo">
          <form className="modal" onSubmit={enviar} noValidate>
            <h2>{editando ? `Editar ${editando.codigo_interno}` : 'Nuevo equipo'}</h2>

            {error && (
              <p className="aviso-error" role="alert">
                {error}
              </p>
            )}

            <div className="rejilla">
              <label className="campo ancho">
                Nombre
                <input
                  type="text"
                  value={formulario.nombre}
                  maxLength={140}
                  autoFocus
                  onChange={(e) => setFormulario((f) => f && { ...f, nombre: e.target.value })}
                  placeholder="Laptop de almacén, montacargas…"
                />
              </label>

              <label className="campo">
                Marca (opcional)
                <input
                  type="text"
                  value={formulario.marca}
                  maxLength={60}
                  onChange={(e) => setFormulario((f) => f && { ...f, marca: e.target.value })}
                />
              </label>

              <label className="campo">
                N.º de serie
                <input
                  type="text"
                  value={formulario.numero_serie}
                  maxLength={80}
                  onChange={(e) =>
                    setFormulario((f) => f && { ...f, numero_serie: e.target.value })
                  }
                />
              </label>

              <label className="campo">
                Año de compra (opcional)
                <input
                  type="number"
                  value={formulario.anio_compra}
                  min={1900}
                  max={2100}
                  onChange={(e) =>
                    setFormulario((f) => f && { ...f, anio_compra: e.target.value })
                  }
                />
              </label>

              <label className="campo">
                Año de fabricación (opcional)
                <input
                  type="number"
                  value={formulario.anio_fabricacion}
                  min={1900}
                  max={2100}
                  onChange={(e) =>
                    setFormulario((f) => f && { ...f, anio_fabricacion: e.target.value })
                  }
                />
              </label>

              {esAdmin && (
                <>
                  <label className="campo">
                    Código interno
                    <input
                      type="text"
                      value={formulario.codigo_interno}
                      maxLength={30}
                      disabled={Boolean(editando)}
                      onChange={(e) =>
                        setFormulario((f) => f && { ...f, codigo_interno: e.target.value })
                      }
                      placeholder="EQ-0001"
                    />
                  </label>

                  <label className="campo">
                    Categoría
                    <select
                      value={formulario.categoria}
                      onChange={(e) =>
                        setFormulario(
                          (f) => f && { ...f, categoria: e.target.value as CategoriaActivo },
                        )
                      }
                    >
                      {CATEGORIAS.map((c) => (
                        <option key={c.valor} value={c.valor}>
                          {c.etiqueta}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="campo">
                    Modelo (opcional)
                    <input
                      type="text"
                      value={formulario.modelo}
                      maxLength={60}
                      onChange={(e) =>
                        setFormulario((f) => f && { ...f, modelo: e.target.value })
                      }
                    />
                  </label>

                  <label className="campo">
                    Almacén (opcional)
                    <select
                      value={formulario.almacen_id}
                      onChange={(e) =>
                        setFormulario(
                          (f) => f && { ...f, almacen_id: Number(e.target.value) },
                        )
                      }
                    >
                      <option value={0}>Sin asignar</option>
                      {almacenes.data?.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.nombre}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="campo">
                    Estado
                    <select
                      value={formulario.estado}
                      onChange={(e) =>
                        setFormulario(
                          (f) => f && { ...f, estado: e.target.value as EstadoActivo },
                        )
                      }
                    >
                      {ESTADOS.map((e) => (
                        <option key={e.valor} value={e.valor}>
                          {e.etiqueta}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="campo">
                    Valor de compra (opcional)
                    <input
                      type="number"
                      step="0.01"
                      value={formulario.valor_compra}
                      onChange={(e) =>
                        setFormulario((f) => f && { ...f, valor_compra: e.target.value })
                      }
                    />
                  </label>

                  <label className="campo ancho">
                    Observación (opcional)
                    <input
                      type="text"
                      value={formulario.observacion}
                      onChange={(e) =>
                        setFormulario((f) => f && { ...f, observacion: e.target.value })
                      }
                    />
                  </label>
                </>
              )}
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
        <div className="modal-fondo" role="dialog" aria-modal="true" aria-label="Eliminar equipo">
          <div className="modal">
            <h2>¿Eliminar {borrando.nombre}?</h2>
            <p>Esta acción no se puede deshacer.</p>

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
