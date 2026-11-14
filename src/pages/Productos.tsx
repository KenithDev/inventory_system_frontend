/** Productos — RF02 */
import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import {
  actualizarProductoApi,
  crearProductoApi,
  desactivarProductoApi,
  listarEspeciesApi,
  listarFamiliasApi,
  listarProductosApi,
  listarUnidadesApi,
  type Producto,
  type ProductoFormulario,
} from '../api/client'
import { useAuthStore } from '../store/auth'
import { SkeletonTabla } from '../components/Skeleton'
import { useEscanerCamara } from '../hooks/useEscanerCamara'
import MarcoEscaner from '../components/MarcoEscaner'
import { Package, Plus } from 'lucide-react'

const TAMANO_PAGINA = 10

const LECTOR_PRODUCTO_ID = 'lector-camara-producto'

const FORMULARIO_VACIO: ProductoFormulario = {
  codigo_sku: '',
  nombre: '',
  familia_id: 0,
  especie_id: 0,
  unidad_id: 0,
  codigo_barras: '',
  marca: '',
  presentacion: '',
  stock_minimo: '',
  nivel_servicio: '0.95',
}

type Errores = Partial<Record<keyof ProductoFormulario, string>>

/** Validación en cliente. El servidor vuelve a validar exactamente lo mismo: */
function validar(f: ProductoFormulario): Errores {
  const e: Errores = {}

  if (!f.codigo_sku.trim()) e.codigo_sku = 'El SKU es obligatorio.'
  if (!f.nombre.trim()) e.nombre = 'El nombre es obligatorio.'
  if (!f.familia_id) e.familia_id = 'Elige una familia.'
  if (!f.especie_id) e.especie_id = 'Elige una especie.'
  if (!f.unidad_id) e.unidad_id = 'Elige una unidad.'

  const minimo = Number(f.stock_minimo)
  if (f.stock_minimo === '' || Number.isNaN(minimo)) e.stock_minimo = 'Indica un número.'
  else if (minimo < 0) e.stock_minimo = 'No puede ser negativo.'

  if (f.stock_maximo != null && f.stock_maximo !== '') {
    const maximo = Number(f.stock_maximo)
    if (Number.isNaN(maximo)) e.stock_maximo = 'Indica un número o déjalo vacío.'
    else if (maximo < 0) e.stock_maximo = 'No puede ser negativo.'
    else if (!e.stock_minimo && minimo >= maximo) {
      e.stock_maximo = 'El máximo debe ser mayor que el mínimo.'
    }
  }

  if (f.lead_time_dias != null) {
    if (Number.isNaN(f.lead_time_dias)) {
      e.lead_time_dias = 'Indica un número de días o déjalo vacío.'
    } else if (f.lead_time_dias < 0 || f.lead_time_dias > 365) {
      e.lead_time_dias = 'Debe estar entre 0 y 365 días.'
    }
  }

  if (f.unidades_por_caja != null && f.unidades_por_caja <= 0) {
    e.unidades_por_caja = 'Debe ser mayor que cero.'
  }

  const servicio = Number(f.nivel_servicio)
  if (f.nivel_servicio === '' || Number.isNaN(servicio)) {
    e.nivel_servicio = 'Indica el nivel de servicio.'
  } else if (servicio <= 0 || servicio >= 1) {
    e.nivel_servicio = 'Debe ser mayor que 0 y menor que 1 (por ejemplo 0.95).'
  }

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

const soles = (v: string) =>
  Number(v).toLocaleString('es-PE', { style: 'currency', currency: 'PEN' })

function numero(valor: string | null): string {
  if (valor === null) return '—'
  const n = Number(valor)
  return Number.isNaN(n) ? valor : n.toLocaleString('es-PE')
}

export default function Productos() {
  const queryClient = useQueryClient()
  const rol = useAuthStore((s) => s.usuario?.rol)
  const puedeEditar = rol === 'administrador'
  const puedeVerPrecio = rol !== 'almacen'

  const [pagina, setPagina] = useState(1)
  const [texto, setTexto] = useState('')
  const [textoAplicado, setTextoAplicado] = useState('')
  const [familiaId, setFamiliaId] = useState(0)
  const [especieId, setEspecieId] = useState(0)

  const [abierto, setAbierto] = useState(false)
  const [editando, setEditando] = useState<Producto | null>(null)
  const [form, setForm] = useState<ProductoFormulario>(FORMULARIO_VACIO)
  const [errores, setErrores] = useState<Errores>({})
  const [errorServidor, setErrorServidor] = useState<string | null>(null)
  const [escaneandoCodigo, setEscaneandoCodigo] = useState(false)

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
      ...(familiaId ? { familia_id: familiaId } : {}),
      ...(especieId ? { especie_id: especieId } : {}),
    }),
    [pagina, textoAplicado, familiaId, especieId],
  )

  const productos = useQuery({
    queryKey: ['productos', filtros],
    queryFn: () => listarProductosApi(filtros),
    placeholderData: (previo) => previo,
  })

  const familias = useQuery({ queryKey: ['familias'], queryFn: listarFamiliasApi })
  const especies = useQuery({ queryKey: ['especies'], queryFn: listarEspeciesApi })
  const unidades = useQuery({ queryKey: ['unidades'], queryFn: listarUnidadesApi })

  const guardar = useMutation({
    mutationFn: (datos: ProductoFormulario) =>
      editando ? actualizarProductoApi(editando.id, datos) : crearProductoApi(datos),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['productos'] })
      cerrar()
    },
    onError: (e) => setErrorServidor(mensajeDeError(e)),
  })

  const desactivar = useMutation({
    mutationFn: desactivarProductoApi,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['productos'] }),
  })

  function abrirNuevo() {
    setEditando(null)
    setForm(FORMULARIO_VACIO)
    setErrores({})
    setErrorServidor(null)
    setEscaneandoCodigo(false)
    setAbierto(true)
  }

  function abrirEdicion(p: Producto) {
    setEditando(p)
    setForm({
      codigo_sku: p.codigo_sku,
      nombre: p.nombre,
      familia_id: p.familia_id,
      especie_id: p.especie_id,
      unidad_id: p.unidad_id,
      codigo_barras: p.codigo_barras ?? '',
      marca: p.marca ?? '',
      presentacion: p.presentacion ?? '',
      stock_minimo: p.stock_minimo,
      stock_maximo: p.stock_maximo ?? '',
      lead_time_dias: p.lead_time_dias,
      nivel_servicio: p.nivel_servicio,
      precio_por_caja: p.precio_por_caja ?? '',
      precio_por_unidad: p.precio_por_unidad ?? '',
      unidades_por_caja: p.unidades_por_caja,
    })
    setErrores({})
    setErrorServidor(null)
    setEscaneandoCodigo(false)
    setAbierto(true)
  }

  function cerrar() {
    setAbierto(false)
    setEditando(null)
    setEscaneandoCodigo(false)
  }

  function enviar(evento: React.FormEvent) {
    evento.preventDefault()
    setErrorServidor(null)

    const fallos = validar(form)
    setErrores(fallos)
    if (Object.keys(fallos).length) return

    const limpio: ProductoFormulario = {
      ...form,
      codigo_sku: form.codigo_sku.trim(),
      nombre: form.nombre.trim(),
      codigo_barras: form.codigo_barras?.trim() || null,
      marca: form.marca?.trim() || null,
      presentacion: form.presentacion?.trim() || null,
      stock_maximo: form.stock_maximo?.toString().trim() || null,
      lead_time_dias: form.lead_time_dias ?? null,
      precio_por_caja: form.precio_por_caja?.toString().trim() || null,
      precio_por_unidad: form.precio_por_unidad?.toString().trim() || null,
      unidades_por_caja: form.unidades_por_caja ?? null,
    }

    guardar.mutate(limpio)
  }

  function campo<K extends keyof ProductoFormulario>(clave: K, valor: ProductoFormulario[K]) {
    setForm((f) => ({ ...f, [clave]: valor }))
    setErrores((e) => ({ ...e, [clave]: undefined }))
  }

  const {
    errorCamara: errorCamaraProducto,
    camaras: camarasProducto,
    indiceCamara: indiceCamaraProducto,
    cambiandoCamara: cambiandoCamaraProducto,
    cambiarCamara: cambiarCamaraProducto,
    destello: destelloProducto,
    dimensionesCaja: dimensionesCajaProducto,
  } = useEscanerCamara(LECTOR_PRODUCTO_ID, {
    activo: abierto && escaneandoCodigo,
    onDetectado: (codigo) => {
      campo('codigo_barras', codigo)
      setEscaneandoCodigo(false)
    },
  })

  const datos = productos.data
  const hayFiltros = Boolean(textoAplicado || familiaId || especieId)

  return (
    <section className="pantalla">
      <header className="pantalla-cabecera pantalla-cabecera-fila">
        <div>
          <h1>
            <Package size={24} aria-hidden="true" /> Productos
          </h1>
          <p>Catálogo de productos con búsqueda y filtros por familia y especie.</p>
        </div>
        {puedeEditar && (
          <button type="button" onClick={abrirNuevo}>
            <Plus size={16} aria-hidden="true" />
            Nuevo producto
          </button>
        )}
      </header>

      <div className="filtros">
        <input
          type="search"
          placeholder="Buscar por SKU o nombre…"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          aria-label="Buscar productos"
        />

        <select
          value={familiaId}
          onChange={(e) => {
            setFamiliaId(Number(e.target.value))
            setPagina(1)
          }}
          aria-label="Filtrar por familia"
        >
          <option value={0}>Todas las familias</option>
          {familias.data?.map((f) => (
            <option key={f.id} value={f.id}>
              {f.nombre}
            </option>
          ))}
        </select>

        <select
          value={especieId}
          onChange={(e) => {
            setEspecieId(Number(e.target.value))
            setPagina(1)
          }}
          aria-label="Filtrar por especie"
        >
          <option value={0}>Todas las especies</option>
          {especies.data?.map((e) => (
            <option key={e.id} value={e.id}>
              {e.nombre}
            </option>
          ))}
        </select>

        {hayFiltros && (
          <button
            type="button"
            className="boton-plano"
            onClick={() => {
              setTexto('')
              setFamiliaId(0)
              setEspecieId(0)
              setPagina(1)
            }}
          >
            Limpiar
          </button>
        )}
      </div>

      {productos.isLoading && <SkeletonTabla filas={8} columnas={6} />}

      {productos.isError && (
        <p className="aviso-error" role="alert">
          No se pudieron cargar los productos. {mensajeDeError(productos.error)}
        </p>
      )}

      {datos && (
        <>
          <div className="tabla-envoltorio">
            <table>
              <thead>
                <tr>
                  <th>SKU</th>
                  <th>Nombre</th>
                  <th>Familia</th>
                  <th>Especie</th>
                  {puedeVerPrecio && <th className="derecha">Precio</th>}
                  <th className="derecha">Stock mín.</th>
                  <th className="derecha">Stock máx.</th>
                  {puedeEditar && <th aria-label="Acciones" />}
                </tr>
              </thead>
              <tbody>
                {datos.items.map((p) => (
                  <tr key={p.id}>
                    <td className="mono">
                      {p.codigo_sku}
                      {p.codigo_barras && (
                        <div className="celda-codigo-barras">{p.codigo_barras}</div>
                      )}
                    </td>
                    <td data-label="Nombre">
                      {p.nombre}
                      {p.marca && <div className="celda-marca">{p.marca}</div>}
                    </td>
                    <td data-label="Familia">{p.familia}</td>
                    <td data-label="Especie">{p.especie}</td>
                    {/* Precio por caja como dato principal —así se vende— y
                        el unitario debajo, que es el que se usa al desglosar
                        una caja abierta. */}
                    {puedeVerPrecio && (
                      <td className="derecha" data-label="Precio">
                        {p.precio_por_caja === null ? (
                          '—'
                        ) : (
                          <>
                            {soles(p.precio_por_caja)}
                            {p.precio_por_unidad && (
                              <div className="celda-codigo-barras">
                                {soles(p.precio_por_unidad)} c/u
                              </div>
                            )}
                          </>
                        )}
                      </td>
                    )}
                    <td className="derecha" data-label="Stock mín.">
                      {numero(p.stock_minimo)}
                    </td>
                    <td className="derecha" data-label="Stock máx.">
                      {numero(p.stock_maximo)}
                    </td>
                    {puedeEditar && (
                      <td className="acciones">
                        <button
                          type="button"
                          className="boton-plano"
                          onClick={() => abrirEdicion(p)}
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          className="boton-plano peligro"
                          onClick={() => desactivar.mutate(p.id)}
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
                    <td
                      colSpan={4 + (puedeVerPrecio ? 1 : 0) + 2 + (puedeEditar ? 1 : 0)}
                      className="vacio"
                    >
                      {hayFiltros
                        ? 'Ningún producto coincide con los filtros.'
                        : 'Todavía no hay productos registrados.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="paginacion">
            <span>
              {datos.total} {datos.total === 1 ? 'producto' : 'productos'}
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
        <div className="modal-fondo" role="dialog" aria-modal="true" aria-label="Producto">
          <form className="modal" onSubmit={enviar} noValidate>
            <h2>{editando ? `Editar ${editando.codigo_sku}` : 'Nuevo producto'}</h2>

            {errorServidor && (
              <p className="aviso-error" role="alert">
                {errorServidor}
              </p>
            )}

            <div className="rejilla">
              <label className={errores.codigo_sku ? 'campo con-error' : 'campo'}>
                SKU
                <input
                  value={form.codigo_sku}
                  onChange={(e) => campo('codigo_sku', e.target.value)}
                  disabled={Boolean(editando)}
                />
                {errores.codigo_sku && <small>{errores.codigo_sku}</small>}
                {editando && <small className="pista">El SKU no se puede cambiar.</small>}
              </label>

              <label className={errores.nombre ? 'campo con-error' : 'campo'}>
                Nombre
                <input value={form.nombre} onChange={(e) => campo('nombre', e.target.value)} />
                {errores.nombre && <small>{errores.nombre}</small>}
              </label>

              <label className={errores.codigo_barras ? 'campo con-error ancho' : 'campo ancho'}>
                Código de barras
                <div className="campo-con-boton">
                  <input
                    value={form.codigo_barras ?? ''}
                    onChange={(e) => campo('codigo_barras', e.target.value)}
                    placeholder="EAN-13 (opcional)"
                  />
                  <button
                    type="button"
                    className="boton-plano"
                    onClick={() => setEscaneandoCodigo((v) => !v)}
                  >
                    {escaneandoCodigo ? 'Cerrar cámara' : 'Escanear'}
                  </button>
                </div>
                {errores.codigo_barras ? (
                  <small>{errores.codigo_barras}</small>
                ) : (
                  <small className="pista">
                    Se puede escribir a mano o rellenar apuntando la cámara al código.
                  </small>
                )}
              </label>

              {escaneandoCodigo && (
                <div className="escaner-en-formulario">
                  {errorCamaraProducto && (
                    <p className="aviso-info" role="status">
                      {errorCamaraProducto}
                    </p>
                  )}
                  <div className="lector-envoltorio lector-envoltorio--compacto">
                    <div id={LECTOR_PRODUCTO_ID} className="lector-camara" />
                    {!errorCamaraProducto && (
                      <MarcoEscaner
                        activo={!destelloProducto}
                        destello={destelloProducto}
                        ancho={dimensionesCajaProducto.width}
                        alto={dimensionesCajaProducto.height}
                      />
                    )}
                  </div>
                  {camarasProducto.length > 1 && (
                    <button
                      type="button"
                      className="boton-plano"
                      onClick={cambiarCamaraProducto}
                      disabled={cambiandoCamaraProducto}
                    >
                      {cambiandoCamaraProducto
                        ? 'Cambiando…'
                        : `Cambiar cámara (${camarasProducto[indiceCamaraProducto]?.label || `#${indiceCamaraProducto + 1}`})`}
                    </button>
                  )}
                </div>
              )}

              <label className={errores.familia_id ? 'campo con-error' : 'campo'}>
                Familia
                <select
                  value={form.familia_id}
                  onChange={(e) => campo('familia_id', Number(e.target.value))}
                >
                  <option value={0}>Selecciona…</option>
                  {familias.data?.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.nombre}
                    </option>
                  ))}
                </select>
                {errores.familia_id && <small>{errores.familia_id}</small>}
              </label>

              <label className={errores.especie_id ? 'campo con-error' : 'campo'}>
                Especie
                <select
                  value={form.especie_id}
                  onChange={(e) => campo('especie_id', Number(e.target.value))}
                >
                  <option value={0}>Selecciona…</option>
                  {especies.data?.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.nombre}
                    </option>
                  ))}
                </select>
                {errores.especie_id && <small>{errores.especie_id}</small>}
              </label>

              <label className={errores.unidad_id ? 'campo con-error' : 'campo'}>
                Unidad
                <select
                  value={form.unidad_id}
                  onChange={(e) => campo('unidad_id', Number(e.target.value))}
                >
                  <option value={0}>Selecciona…</option>
                  {unidades.data?.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.nombre} ({u.abreviatura})
                    </option>
                  ))}
                </select>
                {errores.unidad_id && <small>{errores.unidad_id}</small>}
              </label>

              <label className="campo">
                Marca
                <input
                  value={form.marca ?? ''}
                  onChange={(e) => campo('marca', e.target.value)}
                  placeholder="MARITUN, RICOFRES…"
                />
                <small className="pista">
                  Distingue el mismo producto con distinta etiqueta.
                </small>
              </label>

              <label className="campo">
                Presentación
                <input
                  value={form.presentacion ?? ''}
                  onChange={(e) => campo('presentacion', e.target.value)}
                  placeholder="170 g"
                />
              </label>

              <label className={errores.stock_minimo ? 'campo con-error' : 'campo'}>
                Stock mínimo
                <input
                  type="number"
                  step="0.01"
                  value={form.stock_minimo}
                  onChange={(e) => campo('stock_minimo', e.target.value)}
                />
                {errores.stock_minimo && <small>{errores.stock_minimo}</small>}
              </label>

              <label className={errores.unidades_por_caja ? 'campo con-error' : 'campo'}>
                Unidades por caja
                <input
                  type="number"
                  value={form.unidades_por_caja ?? ''}
                  onChange={(e) =>
                    campo(
                      'unidades_por_caja',
                      e.target.value === '' ? null : Number(e.target.value),
                    )
                  }
                  placeholder="48"
                />
                {errores.unidades_por_caja ? (
                  <small>{errores.unidades_por_caja}</small>
                ) : (
                  <small className="pista">Latas por caja. Permite vender por unidad.</small>
                )}
              </label>

              <label className="campo">
                Precio por caja
                <input
                  type="number"
                  step="0.01"
                  value={form.precio_por_caja ?? ''}
                  onChange={(e) => campo('precio_por_caja', e.target.value)}
                />
              </label>

              <label className="campo">
                Precio por unidad
                <input
                  type="number"
                  step="0.01"
                  value={form.precio_por_unidad ?? ''}
                  onChange={(e) => campo('precio_por_unidad', e.target.value)}
                />
              </label>

              <p className="nota-modal ancho">
                <b>Stock máximo</b> y <b>días de reposición</b> se calculan solos a partir
                de la demanda predicha y de cada cuánto se produce el producto. Déjalos
                vacíos salvo que quieras fijarlos a mano.
              </p>

              <label className={errores.stock_maximo ? 'campo con-error' : 'campo'}>
                Stock máximo (opcional)
                <input
                  type="number"
                  step="0.01"
                  value={form.stock_maximo ?? ''}
                  onChange={(e) => campo('stock_maximo', e.target.value)}
                  placeholder="Lo calcula el sistema"
                />
                {errores.stock_maximo && <small>{errores.stock_maximo}</small>}
              </label>

              <label className={errores.lead_time_dias ? 'campo con-error' : 'campo'}>
                Días de reposición (opcional)
                <input
                  type="number"
                  value={form.lead_time_dias ?? ''}
                  onChange={(e) =>
                    campo(
                      'lead_time_dias',
                      e.target.value === '' ? null : Number(e.target.value),
                    )
                  }
                  placeholder="Lo infiere el sistema"
                />
                {errores.lead_time_dias && <small>{errores.lead_time_dias}</small>}
              </label>

              <label className={errores.nivel_servicio ? 'campo con-error' : 'campo'}>
                Nivel de servicio
                <input
                  type="number"
                  step="0.01"
                  value={form.nivel_servicio}
                  onChange={(e) => campo('nivel_servicio', e.target.value)}
                />
                {errores.nivel_servicio ? (
                  <small>{errores.nivel_servicio}</small>
                ) : (
                  <small className="pista">Entre 0 y 1. Por ejemplo 0.95.</small>
                )}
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
