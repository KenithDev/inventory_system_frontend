/** Tabla de rutas de la aplicación. */
import { lazy } from 'react'

const Login = lazy(() => import('./pages/Login'))
const Inicio = lazy(() => import('./pages/Inicio'))
const Productos = lazy(() => import('./pages/Productos'))
const Movimientos = lazy(() => import('./pages/Movimientos'))
const Stock = lazy(() => import('./pages/Stock'))
const Escaneo = lazy(() => import('./pages/Escaneo'))
const Alertas = lazy(() => import('./pages/Alertas'))
const Despachos = lazy(() => import('./pages/Despachos'))
const Clientes = lazy(() => import('./pages/Clientes'))
const Conteos = lazy(() => import('./pages/Conteos'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Reabastecimiento = lazy(() => import('./pages/Reabastecimiento'))
const ImportarVentas = lazy(() => import('./pages/ImportarVentas'))
const Lotes = lazy(() => import('./pages/Lotes'))
const Almacenes = lazy(() => import('./pages/Almacenes'))
const RegistrarVenta = lazy(() => import('./pages/RegistrarVenta'))
const Ventas = lazy(() => import('./pages/Ventas'))
const Pendientes = lazy(() => import('./pages/Pendientes'))
const Equipos = lazy(() => import('./pages/Equipos'))

export type Rol = 'administrador' | 'almacen' | 'gerencia'

export interface Ruta {
  path: string
  titulo: string
  componente: React.LazyExoticComponent<() => JSX.Element>
  roles: Rol[] | 'publica'
  enMenu: boolean
  rf: string
  owner: 'Kenith' | 'Luis'
}

export const RUTAS: Ruta[] = [
  { path: '/login',            titulo: 'Iniciar sesión',   componente: Login,            roles: 'publica',                                  enMenu: false, rf: 'RF01',      owner: 'Kenith' },
  { path: '/',                 titulo: 'Inicio',           componente: Inicio,           roles: ['administrador', 'almacen', 'gerencia'],   enMenu: true,  rf: '—',         owner: 'Kenith' },
  { path: '/productos',        titulo: 'Productos',        componente: Productos,        roles: ['administrador', 'almacen', 'gerencia'],   enMenu: true,  rf: 'RF02',      owner: 'Luis'   },
  { path: '/lotes',            titulo: 'Lotes',            componente: Lotes,            roles: ['administrador'],                          enMenu: true,  rf: 'RF03', owner: 'Kenith' },
  { path: '/movimientos',      titulo: 'Movimientos',      componente: Movimientos,      roles: ['administrador', 'gerencia'],              enMenu: true,  rf: 'RF03',      owner: 'Kenith' },
  { path: '/stock',            titulo: 'Stock actual',     componente: Stock,            roles: ['administrador', 'almacen', 'gerencia'],   enMenu: true,  rf: 'RF04',      owner: 'Kenith' },
  { path: '/escaneo',          titulo: 'Escanear',         componente: Escaneo,          roles: ['administrador', 'almacen'],               enMenu: true,  rf: 'RF06/RF07', owner: 'Kenith' },
  { path: '/alertas',          titulo: 'Alertas',          componente: Alertas,          roles: ['administrador', 'gerencia'],              enMenu: true,  rf: 'RF05',      owner: 'Kenith' },
  { path: '/despachos',        titulo: 'Despachos',        componente: Despachos,        roles: ['administrador'],                          enMenu: true,  rf: 'RF11',      owner: 'Luis'   },
  { path: '/clientes',         titulo: 'Clientes',         componente: Clientes,         roles: ['administrador'],                          enMenu: true,  rf: 'RF11',      owner: 'Luis'   },
  { path: '/conteos',          titulo: 'Conteos físicos',  componente: Conteos,          roles: ['administrador', 'almacen'],               enMenu: true,  rf: 'RF15',      owner: 'Luis'   },
  { path: '/equipos',          titulo: 'Equipos',          componente: Equipos,          roles: ['administrador', 'almacen'],               enMenu: true,  rf: '—',         owner: 'Kenith' },
  { path: '/dashboard',        titulo: 'Indicadores',      componente: Dashboard,        roles: ['administrador', 'gerencia'],              enMenu: true,  rf: 'RF12-14',   owner: 'Luis'   },
  { path: '/reabastecimiento', titulo: 'Reabastecimiento', componente: Reabastecimiento, roles: ['administrador', 'gerencia'],              enMenu: true,  rf: 'RF09/RF10', owner: 'Luis'   },
  { path: '/registrar-venta',  titulo: 'Registrar venta',  componente: RegistrarVenta,   roles: ['administrador'],                          enMenu: true,  rf: 'RF03', owner: 'Kenith' },
  { path: '/ventas',           titulo: 'Reporte de ventas', componente: Ventas,        roles: ['administrador', 'gerencia'],              enMenu: true,  rf: 'RF12-14',   owner: 'Kenith' },
  { path: '/importar-ventas',  titulo: 'Importar ventas',  componente: ImportarVentas,   roles: ['administrador'],                          enMenu: true,  rf: 'RF03', owner: 'Kenith' },
  { path: '/pendientes',       titulo: 'Pendientes de enviar', componente: Pendientes,  roles: ['administrador'],                          enMenu: true,  rf: 'RF07',      owner: 'Kenith' },
  { path: '/almacenes',        titulo: 'Almacenes',        componente: Almacenes,        roles: ['administrador'],                          enMenu: true,  rf: 'RF02',      owner: 'Kenith' },
]
