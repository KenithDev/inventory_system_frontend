import axios, { isAxiosError, type AxiosRequestConfig } from 'axios'
import { obtenerAccessToken, obtenerRefreshToken, useAuthStore } from '../store/auth'

/** Dirección del backend. */
function urlPorDefecto(): string {
  const { protocol, hostname } = window.location
  return `${protocol}//${hostname}:8000`
}

/**
 * Base de la API.
 *
 * Se recorta el valor del `.env`: un espacio o un retorno de carro al final
 * de la línea —fácil de dejar al editar en Windows— viaja dentro de la
 * cadena y produce una URL inválida. El síntoma es engañoso: parece que el
 * servidor está caído cuando en realidad la petición nunca sale bien formada.
 */
export const BASE_API = (import.meta.env.VITE_API_URL?.trim() || urlPorDefecto()).replace(
  /\/+$/,
  '',
)

/** `true` si no se configuró VITE_API_URL y se está adivinando el destino. */
export const API_ADIVINADA = !import.meta.env.VITE_API_URL?.trim()

/**
 * Los planes gratuitos suspenden el servicio tras unos minutos sin uso y el
 * primer arranque tarda cerca de un minuto. Con 10 s la petición se aborta
 * antes de que el servidor despierte y parece que está caído.
 */
export const TIMEOUT_ARRANQUE_FRIO = 70_000

export const api = axios.create({
  baseURL: `${BASE_API}/api/v1`,
  timeout: 10_000,
  headers: { 'Content-Type': 'application/json' },
})

api.interceptors.request.use((config) => {
  const token = obtenerAccessToken()
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

/** Peticiones que ya se reintentaron: evita un bucle infinito de refresh. */
interface PeticionReintentable extends AxiosRequestConfig {
  _reintentada?: boolean
}

/**
 * Renovación del access token.
 *
 * Se guarda la promesa en curso para que varias peticiones que caduquen a la
 * vez compartan un único /auth/refresh en lugar de dispararlo N veces.
 */
let renovacionEnCurso: Promise<string | null> | null = null

async function renovarAccessToken(): Promise<string | null> {
  const refreshToken = obtenerRefreshToken()
  if (!refreshToken) return null

  try {
    // Instancia limpia: si usara `api`, el interceptor volvería a entrar aquí.
    const { data } = await axios.post<{ access_token: string }>(
      `${BASE_API}/api/v1/auth/refresh`,
      { refresh_token: refreshToken },
      { headers: { 'Content-Type': 'application/json' }, timeout: 10_000 },
    )
    useAuthStore.getState().actualizarAccessToken(data.access_token)
    return data.access_token
  } catch {
    return null
  }
}

api.interceptors.response.use(
  (r) => r,
  async (error) => {
    const original = error.config as PeticionReintentable | undefined
    const esLoginORefresh =
      typeof original?.url === 'string' &&
      (original.url.includes('/auth/login') || original.url.includes('/auth/refresh'))

    // El access token dura 60 minutos y el refresh 7 días: antes de expulsar
    // al usuario a mitad de una tarea, se intenta renovarlo una sola vez.
    if (error.response?.status === 401 && original && !original._reintentada && !esLoginORefresh) {
      original._reintentada = true

      renovacionEnCurso = renovacionEnCurso ?? renovarAccessToken()
      const nuevoToken = await renovacionEnCurso
      renovacionEnCurso = null

      if (nuevoToken) {
        original.headers = { ...original.headers, Authorization: `Bearer ${nuevoToken}` }
        return api.request(original)
      }
      // El refresh también caducó: ahora sí, y diciendo por qué.
      useAuthStore.getState().cerrarSesion('expirada')
    }

    if (!error.response) {
      console.warn('Sin conexión con el servidor: la operación se encolará localmente.')
    }
    return Promise.reject(error)
  },
)

// ── RF01: autenticación ──

export interface TokensSesion {
  access_token: string
  refresh_token: string
  token_type: string
}

export interface PerfilUsuario {
  id: number
  username: string
  email: string
  nombres: string
  rol: 'administrador' | 'almacen' | 'gerencia'
}

const enviarCredenciales = (username: string, password: string) =>
  api
    .post<TokensSesion>('/auth/login', new URLSearchParams({ username, password }), {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      // Es la primera petición de la sesión: la que despierta al servidor.
      timeout: TIMEOUT_ARRANQUE_FRIO,
    })
    .then((r) => r.data)

/**
 * Despierta el servidor antes de reintentar.
 *
 * En los planes gratuitos el servicio se suspende por inactividad. Mientras
 * arranca, la plataforma responde por su cuenta —sin las cabeceras CORS que
 * pone la aplicación—, así que el navegador descarta la respuesta y muestra
 * un error de CORS que no tiene nada que ver con la configuración. Basta con
 * insistir una vez cuando ya está en pie.
 */
async function despertarServidor(): Promise<void> {
  try {
    await api.get('/health', { timeout: TIMEOUT_ARRANQUE_FRIO })
  } catch {
    // Da igual el resultado: lo que importa es haber provocado el arranque.
  }
}

export async function iniciarSesionApi(
  username: string,
  password: string,
): Promise<TokensSesion> {
  try {
    return await enviarCredenciales(username, password)
  } catch (error) {
    // Solo se reintenta cuando no hubo respuesta. Si el servidor contestó
    // —credenciales incorrectas, por ejemplo—, insistir no arregla nada.
    if (isAxiosError(error) && !error.response) {
      await despertarServidor()
      return enviarCredenciales(username, password)
    }
    throw error
  }
}

export const obtenerPerfilApi = () => api.get<PerfilUsuario>('/auth/me').then((r) => r.data)

// ── RF02: productos y catálogos ──

export interface Producto {
  id: number
  codigo_sku: string
  codigo_barras: string | null
  nombre: string
  /** Distingue productos con el mismo nombre: RICOFRES vs MARITUN. */
  marca: string | null
  familia_id: number
  familia: string
  especie_id: number
  especie: string
  unidad_id: number
  unidad: string
  presentacion: string | null
  stock_minimo: string
  /** `null` = sin tope fijado; el sistema calcula el nivel objetivo solo. */
  stock_maximo: string | null
  /** `null` = el sistema lo infiere de la cadencia real de producción. */
  lead_time_dias: number | null
  nivel_servicio: string
  costo_unitario: string | null
  precio_venta: string | null
  /** Empaque y precios por presentación. */
  precio_por_caja: string | null
  precio_por_unidad: string | null
  unidades_por_caja: number | null
  /** Si es `true`, cada movimiento de este producto exige elegir un lote. */
  requiere_lote: boolean
  activo: boolean
}

export interface PaginaProductos {
  items: Producto[]
  total: number
  pagina: number
  tamano: number
  paginas: number
}

export interface FiltrosProductos {
  pagina?: number
  tamano?: number
  familia_id?: number
  especie_id?: number
  texto?: string
  /** Coincidencia exacta con el código de barras (RF06). */
  codigo_barras?: string
}

/** Campos que se envían al crear o editar. Los numéricos van como texto: */
export interface ProductoFormulario {
  codigo_sku: string
  nombre: string
  familia_id: number
  especie_id: number
  unidad_id: number
  /** Opcional: no todo producto tiene EAN-13 impreso (RF06). */
  codigo_barras?: string | null
  /** Opcional: distingue el mismo producto con distinta etiqueta. */
  marca?: string | null
  presentacion?: string | null
  stock_minimo: string
  /** Opcionales: vacíos = el sistema los calcula. */
  stock_maximo?: string | null
  lead_time_dias?: number | null
  nivel_servicio: string
  precio_por_caja?: string | null
  precio_por_unidad?: string | null
  unidades_por_caja?: number | null
}

export interface Familia {
  id: number
  codigo: string
  nombre: string
}

export interface Especie {
  id: number
  codigo: string
  nombre: string
  nombre_cientifico: string | null
}

export interface Unidad {
  id: number
  nombre: string
  abreviatura: string
}

export const listarProductosApi = (filtros: FiltrosProductos) =>
  api.get<PaginaProductos>('/productos', { params: filtros }).then((r) => r.data)

/** Tope del servidor (`le=100` en la paginación). Pedir más devuelve 422. */
const TAMANO_MAXIMO = 100

/**
 * Catálogo completo para los selectores y buscadores.
 *
 * Los selectores no paginan: necesitan todos los productos o el buscador
 * simplemente no encuentra los que quedaron fuera de la primera página.
 * Como el servidor tope a 100 por página, se recorren las que hagan falta.
 */
export async function listarCatalogoProductosApi(): Promise<Producto[]> {
  // El servidor ya devuelve solo los activos por defecto.
  const primera = await listarProductosApi({ tamano: TAMANO_MAXIMO })
  const items = [...primera.items]

  for (let pagina = 2; pagina <= primera.paginas; pagina += 1) {
    const siguiente = await listarProductosApi({ tamano: TAMANO_MAXIMO, pagina })
    items.push(...siguiente.items)
  }
  return items
}

export const crearProductoApi = (datos: ProductoFormulario) =>
  api.post<Producto>('/productos', datos).then((r) => r.data)

export const actualizarProductoApi = (id: number, datos: Partial<ProductoFormulario>) =>
  api.patch<Producto>(`/productos/${id}`, datos).then((r) => r.data)

export const desactivarProductoApi = (id: number) =>
  api.delete<Producto>(`/productos/${id}`).then((r) => r.data)

export const listarFamiliasApi = () =>
  api.get<Familia[]>('/catalogos/familias').then((r) => r.data)

export const listarEspeciesApi = () =>
  api.get<Especie[]>('/catalogos/especies').then((r) => r.data)

export const listarUnidadesApi = () => api.get<Unidad[]>('/catalogos/unidades').then((r) => r.data)

export interface Ubicacion {
  id: number
  almacen_id: number
  codigo_qr: string
  zona: string | null
  pasillo: string | null
  rack: string | null
  nivel: string | null
  capacidad_max: string | null
}

export const listarUbicacionesApi = () =>
  api.get<Ubicacion[]>('/catalogos/ubicaciones').then((r) => r.data)

/** Campos que se envían al crear o editar una ubicación. */
export interface UbicacionFormulario {
  almacen_id: number
  codigo_qr: string
  zona?: string | null
  pasillo?: string | null
  rack?: string | null
  nivel?: string | null
  capacidad_max?: string | null
}

export const crearUbicacionApi = (datos: UbicacionFormulario) =>
  api.post<Ubicacion>('/catalogos/ubicaciones', datos).then((r) => r.data)

export const actualizarUbicacionApi = (id: number, datos: UbicacionFormulario) =>
  api.patch<Ubicacion>(`/catalogos/ubicaciones/${id}`, datos).then((r) => r.data)

// ── Almacenes (locales: Chancay, Unicachi) ──

export interface Almacen {
  id: number
  codigo: string
  nombre: string
  direccion: string | null
  tipo: string | null
  /** Ubicación interna: es lo que se manda al registrar un movimiento. */
  ubicacion_id: number | null
}

export interface AlmacenFormulario {
  codigo: string
  nombre: string
  direccion?: string | null
  tipo?: string | null
}

export const listarAlmacenesApi = () =>
  api.get<Almacen[]>('/catalogos/almacenes').then((r) => r.data)

export const crearAlmacenApi = (datos: AlmacenFormulario) =>
  api.post<Almacen>('/catalogos/almacenes', datos).then((r) => r.data)

export const actualizarAlmacenApi = (id: number, datos: AlmacenFormulario) =>
  api.patch<Almacen>(`/catalogos/almacenes/${id}`, datos).then((r) => r.data)

/** Falla con 409 si el almacén todavía tiene ubicaciones. */
export const eliminarAlmacenApi = (id: number) =>
  api.delete(`/catalogos/almacenes/${id}`).then(() => undefined)

// ── Equipos (activos fijos: cómputo, maquinaria, vehículos) ──

export type CategoriaActivo = 'COMPUTO' | 'MAQUINARIA' | 'VEHICULO' | 'OTRO'
export type EstadoActivo = 'OPERATIVO' | 'EN_REPARACION' | 'BAJA'

export interface Activo {
  id: number
  codigo_interno: string
  nombre: string
  categoria: CategoriaActivo
  marca: string | null
  modelo: string | null
  numero_serie: string | null
  anio_compra: number | null
  anio_fabricacion: number | null
  almacen_id: number | null
  responsable_usuario_id: number | null
  estado: EstadoActivo
  valor_compra: string | null
  fecha_compra: string | null
  observacion: string | null
  activo: boolean
}

/** Formulario reducido: lo usa almacén para registrar sus propios equipos.
 *  El backend completa solo el código interno, la categoría, el estado y
 *  el responsable (quien lo registra). */
export interface ActivoFormularioAlmacen {
  nombre: string
  marca?: string | null
  numero_serie: string
  anio_compra?: number | null
  anio_fabricacion?: number | null
}

/** Formulario completo: lo usa administrador. */
export interface ActivoFormulario extends ActivoFormularioAlmacen {
  codigo_interno: string
  categoria: CategoriaActivo
  modelo?: string | null
  almacen_id?: number | null
  responsable_usuario_id?: number | null
  estado?: EstadoActivo
  valor_compra?: string | null
  fecha_compra?: string | null
  observacion?: string | null
  activo?: boolean
}

export const listarActivosApi = () => api.get<Activo[]>('/activos').then((r) => r.data)

export const crearActivoApi = (datos: ActivoFormularioAlmacen | ActivoFormulario) =>
  api.post<Activo>('/activos', datos).then((r) => r.data)

export const actualizarActivoApi = (id: number, datos: Partial<ActivoFormulario>) =>
  api.patch<Activo>(`/activos/${id}`, datos).then((r) => r.data)

export const eliminarActivoApi = (id: number) =>
  api.delete(`/activos/${id}`).then(() => undefined)

// ── Venta de mostrador (uno por uno) ──

/** De qué existencia se descuenta la línea. */
export type Medida = 'CAJA' | 'UNIDAD'

export interface LineaVentaEntrada {
  producto_id: number
  cantidad: string
  /** Precio unitario CON IGV: el que figura en la boleta. */
  valor_unitario: string
  medida: Medida
  /** Solo con medida UNIDAD: abre las cajas que falten en esta venta. */
  abrir_si_falta?: boolean
}

export interface VentaManualEntrada {
  tipo_documento: 'BOLETA' | 'FACTURA'
  serie: string
  numero: string
  fecha_emision: string
  /** DNI de 8 o RUC de 11 dígitos. */
  numero_doc_cliente: string
  razon_social: string
  ubicacion_id: number
  lineas: LineaVentaEntrada[]
  observacion?: string | null
}

export interface LoteDescontado {
  lote_id: number
  codigo_lote: string
  fecha_vencimiento: string | null
  cantidad: string
}

export interface AperturaAplicada {
  lote_id: number
  codigo_lote: string
  cajas: number
  unidades_obtenidas: number
}

export interface LineaAplicada {
  producto_id: number
  codigo_sku: string
  producto: string
  medida: Medida
  cantidad: string
  valor_unitario: string
  total_linea: string
  /** En orden FEFO: el primero es el que vencía antes. */
  lotes: LoteDescontado[]
  /** Vacío salvo que la venta haya tenido que abrir cajas. */
  aperturas: AperturaAplicada[]
}

export interface VentaRegistrada {
  documento_id: number
  tipo_documento: string
  serie: string
  numero: string
  fecha_emision: string
  cliente: string
  numero_doc_cliente: string
  cliente_nuevo: boolean
  subtotal: string
  igv: string
  total: string
  lineas: LineaAplicada[]
}

export const registrarVentaApi = (datos: VentaManualEntrada) =>
  api.post<VentaRegistrada>('/documentos-venta/venta', datos).then((r) => r.data)

export interface LineaReporteMensual {
  fecha_emision: string
  almacen: string
  tipo_documento: string
  serie: string
  numero: string
  ruc: string
  razon_social: string
  codigo_sku: string
  producto: string
  valor_venta: string
  /** CAJAS vendidas (0 si la línea fue por unidad suelta). */
  cajas: string
  /** UNIDADES sueltas vendidas (0 si fue por caja). */
  unidades: number
}

export interface ReporteMensual {
  items: LineaReporteMensual[]
  total_mes: string
}

export const reporteMensualVentasApi = (anio: number, mes: number) =>
  api
    .get<ReporteMensual>('/documentos-venta/reportes/mensual', { params: { anio, mes } })
    .then((r) => r.data)

// ── Lotes de producción ──

export interface Lote {
  id: number
  producto_id: number
  codigo_sku: string
  producto: string
  codigo_lote: string
  fecha_produccion: string | null
  fecha_vencimiento: string | null
  cantidad_inicial: string
  /** CAJAS cerradas que quedan del lote tras las salidas. */
  existencia: string
  /** UNIDADES sueltas: solo hay si se abrió una caja de este lote. */
  unidades_sueltas: number
  unidades_por_caja: number | null
  /** Agrupa los lotes de una misma corrida: PROD-AAAAMMDD-###. */
  referencia_produccion: string | null
  /** Negativo si ya venció. Null si el lote no lleva vencimiento. */
  dias_para_vencer: number | null
}

export interface LoteFormulario {
  producto_id: number
  ubicacion_id: number
  cantidad: string
  fecha_produccion: string
  fecha_vencimiento?: string | null
  costo_unitario?: string | null
  documento_ref?: string | null
  observacion?: string | null
}

export const crearLoteApi = (datos: LoteFormulario) =>
  api.post<Lote>('/lotes', datos).then((r) => r.data)

export const listarLotesApi = (productoId?: number, referenciaProduccion?: string) =>
  api
    .get<Lote[]>('/lotes', {
      params: {
        ...(productoId ? { producto_id: productoId } : {}),
        ...(referenciaProduccion ? { referencia_produccion: referenciaProduccion } : {}),
      },
    })
    .then((r) => r.data)

/** Una línea de la corrida: qué producto y cuántas CAJAS salieron. */
export interface LineaProduccionEntrada {
  producto_id: number
  cantidad: string
  fecha_vencimiento?: string | null
  costo_unitario?: string | null
}

export interface ProduccionFormulario {
  ubicacion_id: number
  fecha_produccion: string
  lineas: LineaProduccionEntrada[]
  observacion?: string | null
}

export interface ProduccionRegistrada {
  referencia: string
  fecha_produccion: string
  lotes: Lote[]
}

/** Registra de una vez todos los productos de una jornada de producción. */
export const crearProduccionApi = (datos: ProduccionFormulario) =>
  api.post<ProduccionRegistrada>('/lotes/produccion', datos).then((r) => r.data)

export interface AperturaCaja {
  ubicacion_id: number
  cajas?: number
  observacion?: string | null
}

export interface AperturaRegistrada {
  lote_id: number
  codigo_lote: string
  producto: string
  codigo_sku: string
  cajas_abiertas: number
  unidades_obtenidas: number
  unidades_por_caja: number
  documento_ref: string
}

/** Convierte cajas cerradas de un lote en unidades sueltas del mismo lote. */
export const abrirCajaApi = (loteId: number, datos: AperturaCaja) =>
  api.post<AperturaRegistrada>(`/lotes/${loteId}/abrir-caja`, datos).then((r) => r.data)

export const lotesPorVencerApi = (dias = 30) =>
  api.get<Lote[]>('/lotes/por-vencer', { params: { dias } }).then((r) => r.data)

// ── RF03: movimientos (kardex) ──

export interface Movimiento {
  id: number
  uuid_operacion: string
  producto_id: number
  codigo_sku: string
  producto: string
  ubicacion_id: number
  /** Código interno; la interfaz muestra el almacén. */
  ubicacion: string
  almacen: string
  tipo_movimiento_id: number
  tipo: string
  naturaleza: '+' | '-'
  usuario_id: number
  usuario: string
  /** CAJAS movidas. Vale 0 cuando el movimiento es de unidades sueltas. */
  cantidad: string
  /** UNIDADES sueltas movidas. Vale 0 cuando el movimiento es de cajas. */
  unidades: number
  /** Precio unitario con IGV en las ventas. Null en entradas y ajustes. */
  costo_unitario: string | null
  saldo_posterior: string | null
  /** Cuándo ocurrió la venta o la entrada. */
  fecha_movimiento: string
  /** Cuándo se cargó en el sistema; difiere en lo importado del Excel. */
  registrado_en: string
  documento_ref: string | null
  observacion: string | null
}

export interface PaginaMovimientos {
  items: Movimiento[]
  total: number
  pagina: number
  tamano: number
  paginas: number
}

export interface TipoMovimiento {
  id: number
  codigo: string
  nombre: string
  naturaleza: '+' | '-'
  es_entrada: boolean
}

/** Qué fecha manda al ordenar: cuándo ocurrió o cuándo entró al sistema. */
export type OrdenMovimientos = 'movimiento' | 'registro'

export interface FiltrosMovimientos {
  pagina?: number
  tamano?: number
  producto_id?: number
  tipo_movimiento_id?: number
  desde?: string
  hasta?: string
  orden?: OrdenMovimientos
}

/** La cantidad va SIEMPRE positiva: el signo lo aporta el tipo de movimiento. */
export interface MovimientoNuevo {
  producto_id: number
  ubicacion_id: number
  tipo_movimiento_id: number
  cantidad: string
  documento_ref?: string | null
  observacion?: string | null
  uuid_operacion?: string
  /** Obligatorio si el producto tiene `requiere_lote`. */
  lote_id?: number | null
}

/** Salida sin lote elegido a mano: descuenta el lote que vence primero. */
export interface SalidaFefoNueva {
  producto_id: number
  ubicacion_id: number
  tipo_movimiento_id: number
  cantidad: string
  documento_ref?: string | null
  observacion?: string | null
}

export const listarMovimientosApi = (filtros: FiltrosMovimientos) =>
  api.get<PaginaMovimientos>('/movimientos', { params: filtros }).then((r) => r.data)

export const registrarMovimientoApi = (datos: MovimientoNuevo) =>
  api.post<Movimiento>('/movimientos', datos).then((r) => r.data)

/** Reparte la salida entre los lotes con existencia, el que vence antes primero. */
export const registrarSalidaFefoApi = (datos: SalidaFefoNueva) =>
  api.post<Movimiento[]>('/movimientos/salida-fefo', datos).then((r) => r.data)

export const listarTiposMovimientoApi = () =>
  api.get<TipoMovimiento[]>('/movimientos/tipos').then((r) => r.data)

// ── RF07: sincronización de movimientos capturados sin conexión ──

/** Lo que manda la cola local (src/sync/queue.ts) por cada pendiente. */
export interface MovimientoASincronizar {
  uuid_operacion: string
  producto_id: number
  ubicacion_id: number
  tipo_movimiento_id: number
  cantidad: string
  documento_ref: string | null
  observacion: string | null
  lote_id: number | null
}

export interface ResultadoSincronizacion {
  uuid_operacion: string
  estado: 'REGISTRADO' | 'DUPLICADO' | 'ERROR'
  movimiento_id: number | null
  mensaje: string | null
}

export interface RespuestaSincronizacion {
  resultados: ResultadoSincronizacion[]
}

export const sincronizarMovimientosApi = (movimientos: MovimientoASincronizar[]) =>
  api
    .post<RespuestaSincronizacion>('/sync/movimientos', { movimientos })
    .then((r) => r.data)

// ── RF04: existencias ──

export type EstadoStock = 'CRITICO' | 'BAJO' | 'NORMAL'

export interface ItemStock {
  producto_id: number
  codigo_sku: string
  producto: string
  ubicacion: string
  /** Hace falta para corregir la existencia desde la pantalla de Stock. */
  ubicacion_id: number
  almacen: string
  /** CAJAS cerradas. */
  cantidad: number
  /** Unidades de cajas ya abiertas de este lote. */
  unidades_sueltas: number
  unidades_por_caja: number | null
  lote_id: number | null
  codigo_lote: string | null
  /** Cuánto vale esta existencia a precio de venta (con IGV). `null` para
   *  quien no debe ver precios (rol almacén). */
  valor_venta: number | null
  stock_minimo: number
  estado: EstadoStock
}

export interface RespuestaStock {
  items: ItemStock[]
  total: number
  /** Valor de venta de las filas devueltas, ya con los filtros aplicados.
   *  `null` para quien no debe ver precios (rol almacén). */
  valor_total: number | null
}

export interface ValorPorAlmacen {
  almacen: string
  cajas: number
  unidades_sueltas: number
  /** `null` para quien no debe ver precios (rol almacén). */
  valor_venta: number | null
}

export interface ResumenStock {
  productos_con_existencia: number
  en_critico: number
  en_bajo: number
  /** Total en cajas: es como se guarda y se vende el stock. */
  cajas_totales: number
  unidades_sueltas_totales: number
  /** Cuánto vale el inventario si se vendiera a precio de lista. `null`
   *  para quien no debe ver precios (rol almacén). */
  valor_venta_total: number | null
  por_almacen: ValorPorAlmacen[]
}

export interface FiltrosStock {
  producto_id?: number
  ubicacion_id?: number
  lote_id?: number
  estado?: EstadoStock
  solo_con_existencia?: boolean
}

export const listarStockApi = (filtros: FiltrosStock = {}) =>
  api.get<RespuestaStock>('/stock', { params: filtros }).then((r) => r.data)

export const resumenStockApi = () =>
  api.get<ResumenStock>('/stock/resumen').then((r) => r.data)

/** Corrección manual de una existencia. Solo el administrador. */
export interface CorreccionStock {
  producto_id: number
  ubicacion_id: number
  lote_id: number | null
  cantidad: string
  unidades_sueltas: number
}

export interface StockCorregido {
  producto_id: number
  codigo_sku: string
  producto: string
  ubicacion_id: number
  almacen: string
  lote_id: number | null
  codigo_lote: string | null
  cantidad: string
  unidades_sueltas: number
}

export const corregirStockApi = (datos: CorreccionStock) =>
  api.put<StockCorregido>('/stock', datos).then((r) => r.data)

/** Corrige las cajas producidas de un lote. Solo el administrador. */
export const corregirLoteApi = (loteId: number, cantidadInicial: string) =>
  api
    .patch<Lote>(`/lotes/${loteId}`, { cantidad_inicial: cantidadInicial })
    .then((r) => r.data)

/** Un tramo del resumen de ventas: un mes, un almacén o un producto. */
export interface TotalPorPeriodo {
  etiqueta: string
  comprobantes: number
  cajas: string
  unidades: number
  total: string
}

export interface ResumenVentas {
  desde: string
  hasta: string
  comprobantes: number
  cajas: string
  unidades: number
  total: string
  por_mes: TotalPorPeriodo[]
  por_almacen: TotalPorPeriodo[]
  por_producto: TotalPorPeriodo[]
}

/** Cuánto se vendió entre dos fechas, con su desglose. */
export const resumenVentasApi = (desde: string, hasta: string) =>
  api
    .get<ResumenVentas>('/documentos-venta/reportes/resumen', { params: { desde, hasta } })
    .then((r) => r.data)

export interface DocumentoVenta {
  id: number
  tipo_documento: 'BOLETA' | 'FACTURA'
  serie: string
  numero: string
  fecha_emision: string
  cliente_id: number
  cliente: string
  almacen_id: number
  almacen: string
  subtotal: string
  igv: string
  total: string
  /** Con valor, el comprobante está anulado y no cuenta en los reportes. */
  anulado_en: string | null
  motivo_anulacion: string | null
}

export interface FiltrosComprobantes {
  desde?: string
  hasta?: string
  pagina?: number
  tamano?: number
}

export interface PaginaComprobantes {
  items: DocumentoVenta[]
  total: number
  pagina: number
  tamano: number
  paginas: number
}

export const listarComprobantesApi = (filtros: FiltrosComprobantes = {}) =>
  api
    .get<PaginaComprobantes>('/documentos-venta', {
      params: { tamano: 50, ...filtros },
    })
    .then((r) => r.data)

export interface VentaAnulada {
  documento_id: number
  tipo_documento: string
  serie: string
  numero: string
  anulado_en: string
  motivo_anulacion: string
  movimientos_revertidos: number
}

/** Anula el comprobante y devuelve la mercadería a su lote. Solo el administrador. */
export const anularVentaApi = (documentoId: number, motivo: string) =>
  api
    .post<VentaAnulada>(`/documentos-venta/${documentoId}/anular`, { motivo })
    .then((r) => r.data)

export interface SiguienteComprobante {
  serie: string
  numero: string
}

/** Serie y correlativo que tocan, para no chocar con un comprobante ya emitido. */
export const siguienteComprobanteApi = (
  tipoDocumento: 'BOLETA' | 'FACTURA',
  serie?: string,
) =>
  api
    .get<SiguienteComprobante>('/documentos-venta/siguiente-numero', {
      params: { tipo_documento: tipoDocumento, ...(serie ? { serie } : {}) },
    })
    .then((r) => r.data)

// ── RF05: notificaciones push ──

export interface ClavePublicaPush {
  clave_publica: string
  /** false si el servidor no tiene configuradas las claves VAPID. */
  disponible: boolean
}

export interface EstadoPush {
  activa: boolean
  dispositivos: number
}

export const clavePublicaPushApi = () =>
  api.get<ClavePublicaPush>('/push/clave-publica').then((r) => r.data)

export const estadoPushApi = () => api.get<EstadoPush>('/push/estado').then((r) => r.data)

export const suscribirPushApi = (suscripcion: PushSubscriptionJSON, userAgent: string) =>
  api
    .post<EstadoPush>('/push/suscribir', {
      endpoint: suscripcion.endpoint,
      keys: suscripcion.keys,
      user_agent: userAgent,
    })
    .then((r) => r.data)

export const desuscribirPushApi = (endpoint: string) =>
  api.delete<EstadoPush>('/push/suscribir', { params: { endpoint } }).then((r) => r.data)

export const probarPushApi = () => api.post('/push/prueba').then(() => undefined)

// ── RF05: alertas ──

export type TipoAlerta =
  | 'MINIMO'
  | 'ROP'
  | 'VENCIMIENTO'
  | 'DESPACHO_PROXIMO'
  | 'DESPACHO_VENCIDO'
  | 'DESPACHO_REALIZADO'
export type NivelAlerta = 'ALTA' | 'MEDIA' | 'BAJA'
export type EstadoAlerta = 'PENDIENTE' | 'ATENDIDA' | 'DESCARTADA'

export interface Alerta {
  id: number
  // Alertas de stock/vencimiento (RF05, RF10): producto lleno, pedido vacío.
  producto_id: number | null
  codigo_sku: string
  producto: string
  // Alertas de despacho (RF11): pedido lleno, producto vacío.
  pedido_id: number | null
  cliente: string
  fecha_limite_pedido: string | null
  tipo: TipoAlerta
  nivel: NivelAlerta
  mensaje: string
  valor_referencia: number | null
  valor_actual: number | null
  generada_en: string
  atendida_por: number | null
  atendida_por_nombre: string | null
  atendida_en: string | null
  estado: EstadoAlerta
}

export interface PaginaAlertas {
  items: Alerta[]
  total: number
  pagina: number
  tamano: number
  paginas: number
}

export interface FiltrosAlertas {
  pagina?: number
  tamano?: number
  estado?: EstadoAlerta
  tipo?: TipoAlerta
  producto_id?: number
  pedido_id?: number
}

export const listarAlertasApi = (filtros: FiltrosAlertas = {}) =>
  api.get<PaginaAlertas>('/alertas', { params: filtros }).then((r) => r.data)

/** Marca la alerta como ATENDIDA. Solo administrador o almacén (lo valida el servidor). */
export const atenderAlertaApi = (id: number) =>
  api.patch<Alerta>(`/alertas/${id}/atender`).then((r) => r.data)

export interface ContadorAlertas {
  total: number
}

export interface FiltrosContadorAlertas {
  estado?: EstadoAlerta
  tipo?: TipoAlerta
}

/** Solo el total que cumple el filtro, sin los ítems: para badges y tarjetas resumen. */
export const contarAlertasApi = (filtros: FiltrosContadorAlertas = {}) =>
  api.get<ContadorAlertas>('/alertas/contador', { params: filtros }).then((r) => r.data)

// ── RF11: despachos ──

export type EstadoPedido = 'PENDIENTE' | 'DESPACHADO' | 'CANCELADO'

export interface Cliente {
  id: number
  ruc: string
  razon_social: string
  direccion: string | null
  canal: string | null
  activo: boolean
}

export interface PaginaClientes {
  items: Cliente[]
  total: number
  pagina: number
  tamano: number
  paginas: number
}

export interface FiltrosClientes {
  pagina?: number
  tamano?: number
  texto?: string
  activo?: boolean
}

/** Documento: DNI (8 dígitos) o RUC (11), igual que valida el backend. */
export interface ClienteFormulario {
  ruc: string
  razon_social: string
  direccion?: string | null
  canal?: string | null
}

export const listarClientesApi = (filtros: FiltrosClientes = {}) =>
  api.get<PaginaClientes>('/clientes', { params: filtros }).then((r) => r.data)

/**
 * Catálogo completo de clientes activos, para selectores y buscadores.
 *
 * Mismo motivo que `listarCatalogoProductosApi`: el selector filtra en
 * memoria y necesita ver todos los clientes, no solo la primera página.
 */
export async function listarCatalogoClientesApi(): Promise<Cliente[]> {
  const TAMANO_MAXIMO = 100
  const primera = await listarClientesApi({ tamano: TAMANO_MAXIMO })
  const items = [...primera.items]

  for (let pagina = 2; pagina <= primera.paginas; pagina += 1) {
    const siguiente = await listarClientesApi({ tamano: TAMANO_MAXIMO, pagina })
    items.push(...siguiente.items)
  }
  return items
}

export const crearClienteApi = (datos: ClienteFormulario) =>
  api.post<Cliente>('/clientes', datos).then((r) => r.data)

export const actualizarClienteApi = (id: number, datos: Partial<ClienteFormulario>) =>
  api.patch<Cliente>(`/clientes/${id}`, datos).then((r) => r.data)

export const desactivarClienteApi = (id: number) =>
  api.delete<Cliente>(`/clientes/${id}`).then((r) => r.data)

/** Un producto y su cantidad dentro de un pedido. Los numéricos van como texto:
 * el backend usa Decimal, evita redondeos de coma flotante. */
export interface ItemPedido {
  producto_id: number
  codigo_sku: string
  producto: string
  cantidad: string
}

/** Un pedido agrupa uno o más productos para un mismo cliente y fecha límite;
 * se despacha completo, no producto por producto. */
export interface Pedido {
  id: number
  cliente_id: number
  cliente: string
  fecha_limite: string
  estado: EstadoPedido
  observacion: string | null
  creado_por: number
  creado_por_nombre: string
  creado_en: string
  fuera_de_plazo: boolean
  fecha_real: string | null
  cumplio_plazo: boolean | null
  items: ItemPedido[]
}

export interface PaginaPedidos {
  items: Pedido[]
  total: number
  pagina: number
  tamano: number
  paginas: number
}

export interface FiltrosPedidos {
  pagina?: number
  tamano?: number
  estado?: EstadoPedido
  cliente_id?: number
  producto_id?: number
  fuera_de_plazo?: boolean
}

/** Un producto a agregar al pedido: la cantidad va como texto, igual que en Pedido. */
export interface ItemPedidoFormulario {
  producto_id: number
  cantidad: string
}

export interface PedidoFormulario {
  cliente_id: number
  fecha_limite: string
  observacion?: string | null
  items: ItemPedidoFormulario[]
}

export const listarPedidosApi = (filtros: FiltrosPedidos = {}) =>
  api.get<PaginaPedidos>('/pedidos', { params: filtros }).then((r) => r.data)

/** Crea la cabecera y todos sus productos en una sola transacción: si uno falla,
 * no se crea nada. */
export const crearPedidoApi = (datos: PedidoFormulario) =>
  api.post<Pedido>('/pedidos', datos).then((r) => r.data)

/** Solo la cabecera es editable así (fecha límite, observación); los productos
 * no se pueden cambiar una vez creado el pedido. */
export const actualizarPedidoApi = (
  id: number,
  datos: Partial<Pick<PedidoFormulario, 'fecha_limite' | 'observacion'>>,
) => api.patch<Pedido>(`/pedidos/${id}`, datos).then((r) => r.data)

export const cancelarPedidoApi = (id: number) =>
  api.patch<Pedido>(`/pedidos/${id}/cancelar`).then((r) => r.data)

/** Cierre de un pedido completo: todos sus productos salen en el mismo despacho. */
export interface Despacho {
  id: number
  pedido_id: number
  cliente: string
  fecha_limite: string
  fecha_real: string
  cumplio_plazo: boolean
  observacion: string | null
  registrado_por: number
  registrado_por_nombre: string
  registrado_en: string
  items: ItemPedido[]
}

export interface DespachoNuevo {
  pedido_id: number
  fecha_real?: string
  observacion?: string | null
}

/** Cierra el pedido: fecha_real es opcional, si se omite el servidor usa el momento actual. */
export const registrarDespachoApi = (datos: DespachoNuevo) =>
  api.post<Despacho>('/despachos', datos).then((r) => r.data)

// ── RF15: conteos físicos ──

export interface ConteoDetalle {
  id: number
  producto_id: number
  codigo_sku: string
  producto: string
  /** CAJAS cerradas. */
  cantidad_sistema: string
  cantidad_fisica: string
  diferencia: string
  /** UNIDADES sueltas de cajas ya abiertas. */
  unidades_sistema: number
  unidades_fisicas: number
  diferencia_unidades: number
  movimiento_id: number | null
  capturado_por: number
  capturado_por_nombre: string
  capturado_en: string
}

export interface Conteo {
  id: number
  ubicacion_id: number
  ubicacion: string
  estado: 'ABIERTO' | 'CERRADO'
  observacion: string | null
  iniciado_por: number
  iniciado_por_nombre: string
  iniciado_en: string
  cerrado_por: number | null
  cerrado_por_nombre: string | null
  cerrado_en: string | null
  detalles: ConteoDetalle[]
}

export interface PaginaConteos {
  items: Conteo[]
  total: number
  pagina: number
  tamano: number
  paginas: number
}

export interface FiltrosConteos {
  pagina?: number
  tamano?: number
  estado?: 'ABIERTO' | 'CERRADO'
  ubicacion_id?: number
}

export interface ConteoNuevo {
  ubicacion_id: number
  observacion?: string | null
  /** Si se omite, el servidor usa el momento actual. */
  iniciado_en?: string
}

export interface ConteoCierre {
  /** Si se omite, el servidor usa el momento actual. */
  cerrado_en?: string
}

/** cantidad_fisica va como texto por la misma razón que en movimientos: el */
export interface ConteoDetalleNuevo {
  producto_id: number
  cantidad_fisica: string
  /** Latas sueltas contadas. Cero si el producto no tiene cajas abiertas. */
  unidades_fisicas?: number
}

export const listarConteosApi = (filtros: FiltrosConteos = {}) =>
  api.get<PaginaConteos>('/conteos', { params: filtros }).then((r) => r.data)

export const verConteoApi = (id: number) => api.get<Conteo>(`/conteos/${id}`).then((r) => r.data)

export const crearConteoApi = (datos: ConteoNuevo) =>
  api.post<Conteo>('/conteos', datos).then((r) => r.data)

export const capturarDetalleConteoApi = (conteoId: number, datos: ConteoDetalleNuevo) =>
  api.post<ConteoDetalle>(`/conteos/${conteoId}/detalle`, datos).then((r) => r.data)

export const cerrarConteoApi = (conteoId: number, datos: ConteoCierre = {}) =>
  api.post<Conteo>(`/conteos/${conteoId}/cerrar`, datos).then((r) => r.data)

export interface EstadoSalud {
  servicio: string
  base_datos: string
  entorno: string
  hora: string
  postgres?: string
  tablas?: number
  mensaje?: string
}

export const obtenerSalud = () => api.get<EstadoSalud>('/health').then((r) => r.data)

// ── RF12-14: indicadores semanales (EI, NCD) ──

export type FaseIndicador = 'PREPRUEBA' | 'POSPRUEBA'

export interface IndicadorSemanal {
  anio: number
  semana_iso: number
  fecha_inicio_semana: string
  ei: string | null
  ncd: string | null
  rm: string | null
  dias_cobertura: string | null
  fase: FaseIndicador
  calculado_en: string
}

export interface SerieIndicadores {
  items: IndicadorSemanal[]
  total: number
}

export interface FiltrosIndicadores {
  desde?: string
  hasta?: string
  fase?: FaseIndicador
}

export const listarIndicadoresSemanalesApi = (filtros: FiltrosIndicadores = {}) =>
  api.get<SerieIndicadores>('/indicadores/semanales', { params: filtros }).then((r) => r.data)

// ── RF09/RF10: sugerencias de reabastecimiento ──

export type EstadoSugerencia = 'PENDIENTE' | 'APROBADA' | 'RECHAZADA'
export type DecisionSugerencia = 'APROBADA' | 'RECHAZADA'

export interface Sugerencia {
  id: number
  producto_id: number
  codigo_sku: string
  producto: string
  cantidad_sugerida: number
  stock_actual_momento: number
  punto_reorden_momento: number
  demanda_predicha_momento: number | null
  fecha_propuesta: string | null
  estado: EstadoSugerencia
  fecha_generacion: string
  usuario_decision_id: number | null
  usuario_decision_nombre: string | null
  fecha_decision: string | null
  semana: string
  es_nueva: boolean | null
  algoritmo: string | null
  mase: number | null
  semanas_entrenamiento: number | null
}

/** Semana más reciente primero y, dentro de ella, por déficit contra el ROP — lo decide el backend. */
export const listarSugerenciasApi = (estado: EstadoSugerencia = 'PENDIENTE') =>
  api
    .get<Sugerencia[]>('/reabastecimiento/sugerencias', { params: { estado } })
    .then((r) => r.data)

/** Aprueba o rechaza. Solo administrador o almacén (lo valida el servidor). */
export const decidirSugerenciaApi = (id: number, decision: DecisionSugerencia) =>
  api.patch<Sugerencia>(`/reabastecimiento/sugerencias/${id}`, { decision }).then((r) => r.data)

// ── RF08: pronóstico de demanda ──

export interface Prediccion {
  id: number
  producto_id: number
  codigo_sku: string
  producto: string
  modelo_id: number
  anio: number
  semana_iso: number
  demanda_predicha: number
  fecha_generacion: string
}

/** Resumen de la semana futura más próxima, para el dashboard de inicio. */
export interface ResumenPredicciones {
  /** `null` mientras el modelo no haya generado ninguna predicción todavía. */
  anio: number | null
  semana_iso: number | null
  /** Suma de la semana COMPLETA, no solo de los `items` devueltos. */
  total_demanda_predicha: number
  productos_con_prediccion: number
  generado_en: string | null
  items: Prediccion[]
}

export const resumenPrediccionesApi = (limite = 8) =>
  api
    .get<ResumenPredicciones>('/predicciones/proximas', { params: { limite } })
    .then((r) => r.data)

export const prediccionesProductoApi = (productoId: number) =>
  api.get<Prediccion[]>(`/predicciones/${productoId}`).then((r) => r.data)

// ── RF08: módulo de Machine Learning (pipeline por nodos) ──

export type EstadoNodo = 'PENDIENTE' | 'EXITO' | 'OMITIDO' | 'ERROR'
export type EstadoEjecucion = 'EN_CURSO' | 'EXITO' | 'OMITIDO' | 'ERROR'

export interface NodoPipeline {
  nombre: string
  descripcion: string
  depende_de: string[]
  estado: EstadoNodo | null
  duracion_ms: number | null
  resumen: Record<string, unknown> | null
  error: string | null
}

export interface EjecucionML {
  id: number
  pipeline: 'ENTRENAMIENTO' | 'PREDICCION'
  origen: 'SCHEDULER' | 'MANUAL' | 'ARRANQUE'
  estado: EstadoEjecucion
  error: string | null
  modelo_id: number | null
  fecha_inicio: string
  fecha_fin: string | null
  duracion_ms: number | null
  nodos: NodoPipeline[]
}

export interface MetricasModelo {
  mae: number | null
  rmse: number | null
  r2: number | null
  mase: number | null
  /** Demanda predicha ÷ real en la validación (1 = sin sesgo). */
  sesgo: number | null
}

export interface ModeloActivo {
  id: number
  nombre: string
  algoritmo: 'lightgbm' | 'xgboost' | string
  version: number
  metricas: MetricasModelo
  comparacion: Record<string, MetricasModelo>
  semanas_entrenamiento: number | null
  fecha_entrenamiento: string
}

export interface EstadoML {
  modelo_activo: ModeloActivo | null
  datos: { semanas: number; productos: number; desde: string | null; hasta: string | null }
  predicciones: {
    total: number
    productos: number
    desde: string | null
    hasta: string | null
    generado_en: string | null
  }
  ultimo_entrenamiento: EjecucionML | null
  ultima_prediccion: EjecucionML | null
  grafo_entrenamiento: NodoPipeline[]
  grafo_prediccion: NodoPipeline[]
}

export interface ProductoPronostico {
  producto_id: number
  codigo_sku: string
  producto: string
  demanda_ultimas_4: number
  pronostico_proximas_4: number
  semanas_con_venta: number
}

export interface PuntoSerieML {
  anio: number
  semana_iso: number
  etiqueta: string
  inicio_semana: string
  real: number | null
  predicho: number | null
}

export interface SerieProductoML {
  producto_id: number
  codigo_sku: string
  producto: string
  modelo_id: number | null
  puntos: PuntoSerieML[]
}

export const estadoMLApi = () => api.get<EstadoML>('/ml/estado').then((r) => r.data)

export const ejecucionesMLApi = (limite = 15) =>
  api.get<EjecucionML[]>('/ml/ejecuciones', { params: { limite } }).then((r) => r.data)

/** Entrena LightGBM y XGBoost, activa el ganador y predice. Solo administrador. */
// Entrenar dos algoritmos en walk-forward tarda bastante más que una consulta.
export const entrenarMLApi = () =>
  api.post<EjecucionML[]>('/ml/entrenar', null, { timeout: 180_000 }).then((r) => r.data)

export const predecirMLApi = () =>
  api.post<EjecucionML>('/ml/predecir', null, { timeout: 60_000 }).then((r) => r.data)

export const productosPronosticoApi = () =>
  api.get<ProductoPronostico[]>('/ml/productos').then((r) => r.data)

export const serieProductoMLApi = (productoId: number) =>
  api.get<SerieProductoML>(`/ml/serie/${productoId}`).then((r) => r.data)

// ── Importación del Excel de ventas del facturador ──

export interface PlanLote {
  lote_id: number
  codigo_lote: string
  fecha_vencimiento: string | null
  /** Cuánto sale de ESTE lote. El primero es el que vence antes (FEFO). */
  cantidad: string
}

export interface ProductoConciliado {
  codigo_sku: string
  producto_id: number | null
  nombre: string
  marca: string | null
  unidades_por_caja: number | null
  cantidad_total: string
  total_importe: string
  lineas: number
  stock_disponible: string
  faltante: string
  plan_fefo: PlanLote[]
  /** CODIGO: el SKU del archivo existe. NOMBRE: se encontró por parecido de
   *  texto porque el código no está en el catálogo actual. */
  emparejado_por: 'CODIGO' | 'NOMBRE'
  /** Cómo lo llama el archivo. Útil para contrastarlo con el del catálogo. */
  nombre_archivo: string
  /** Parecido entre ambos nombres, de 0 a 1. Solo si se emparejó por nombre. */
  similitud: number | null
}

export interface ExcluidoImportacion {
  fila: number
  codigo_sku: string
  nombre: string
  motivo: string
}

/** Venta en fracción de caja: no se descuenta, se registra a mano. */
export interface VentaPorUnidad {
  fila: number
  codigo_sku: string
  nombre: string
  comprobante: string
  fecha: string
  cajas: string
  importe: string
}

export interface PrevisualizacionImportacion {
  hash_archivo: string
  fecha_desde: string | null
  fecha_hasta: string | null
  total_lineas: number
  total_importe: string
  /** Cruzan y hay stock: se descontarán tal cual. */
  coinciden: ProductoConciliado[]
  /** Cruzan pero falta stock: bloquean la importación. */
  sin_stock: ProductoConciliado[]
  /** No están en el catálogo: hay que crearlos o excluirlos. */
  no_encontrados: ProductoConciliado[]
  excluidos: ExcluidoImportacion[]
  /** Ventas por unidad: hay que abrir una caja y registrarlas a mano. */
  por_unidad: VentaPorUnidad[]
  comprobantes_ya_importados: string[]
  advertencias: string[]
  puede_confirmar: boolean
}

export interface ResultadoImportacion {
  documentos_creados: number
  movimientos_creados: number
  clientes_nuevos: number
  hash_archivo: string
}

const TIMEOUT_PREVISUALIZAR = 180_000
const TIMEOUT_CONFIRMAR = 600_000

export const previsualizarVentasApi = (archivo: File, ubicacionId: number) => {
  const cuerpo = new FormData()
  cuerpo.append('archivo', archivo)
  cuerpo.append('ubicacion_id', String(ubicacionId))
  return api
    .post<PrevisualizacionImportacion>('/importaciones/ventas/previsualizar', cuerpo, {
      headers: { 'Content-Type': undefined },
      timeout: TIMEOUT_PREVISUALIZAR,
    })
    .then((r) => r.data)
}

export const confirmarVentasApi = (
  archivo: File,
  ubicacionId: number,
  hashArchivo: string,
) => {
  const cuerpo = new FormData()
  cuerpo.append('archivo', archivo)
  cuerpo.append('ubicacion_id', String(ubicacionId))
  cuerpo.append('hash_archivo', hashArchivo)
  return api
    .post<ResultadoImportacion>('/importaciones/ventas/confirmar', cuerpo, {
      headers: { 'Content-Type': undefined },
      timeout: TIMEOUT_CONFIRMAR,
    })
    .then((r) => r.data)
}

/** True si el error fue por timeout del cliente y NO por un rechazo del */
export function esTimeout(error: unknown): boolean {
  return (
    isAxiosError(error) && !error.response && (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT')
  )
}

// ── Exportaciones: datos crudos por indicador (EI, RM, NCD) ──

/** Una fila tal como la devuelve la base: los decimales llegan como texto. */
export type FilaExportada = Record<string, string | number | boolean | null>

export interface RangoExportacion {
  desde?: string
  hasta?: string
}

/** Lo que la ficha post-test necesita: una fila por semana y su detalle. */
export interface ExportacionIndicador {
  semanal: FilaExportada[]
  detalle: FilaExportada[]
}

/** EI y RM traen además el stock por producto al abrir y cerrar cada semana. */
export interface ExportacionConInventario extends ExportacionIndicador {
  inventario: FilaExportada[]
}

export const exportarConteosApi = (rango: RangoExportacion = {}) =>
  api
    .get<ExportacionConInventario>('/exportaciones/conteos', { params: rango })
    .then((r) => r.data)

export const exportarDespachosApi = (rango: RangoExportacion = {}) =>
  api
    .get<ExportacionIndicador>('/exportaciones/despachos', { params: rango })
    .then((r) => r.data)

export const exportarVentasApi = (rango: RangoExportacion = {}) =>
  api
    .get<ExportacionConInventario>('/exportaciones/ventas', { params: rango })
    .then((r) => r.data)
