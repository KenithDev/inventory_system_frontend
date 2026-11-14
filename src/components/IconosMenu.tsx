/** Iconos del menú lateral, indexados por ruta. */
const TRAZO = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
}

function Svg({ children }: { children: React.ReactNode }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" {...TRAZO}>
      {children}
    </svg>
  )
}

const ICONOS: Record<string, React.ReactNode> = {
  '/': (
    <Svg>
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V21h14V9.5" />
    </Svg>
  ),
  '/productos': (
    <Svg>
      <path d="M21 8 12 3 3 8v8l9 5 9-5V8Z" />
      <path d="m3 8 9 5 9-5" />
      <path d="M12 13v8" />
    </Svg>
  ),
  '/movimientos': (
    <Svg>
      <path d="M7 3v14" />
      <path d="m3 13 4 4 4-4" />
      <path d="M17 21V7" />
      <path d="m13 11 4-4 4 4" />
    </Svg>
  ),
  '/stock': (
    <Svg>
      <rect x="3" y="12" width="5" height="9" rx="1" />
      <rect x="9.5" y="7" width="5" height="14" rx="1" />
      <rect x="16" y="3" width="5" height="18" rx="1" />
    </Svg>
  ),
  '/escaneo': (
    <Svg>
      <path d="M3 8V5a2 2 0 0 1 2-2h3" />
      <path d="M16 3h3a2 2 0 0 1 2 2v3" />
      <path d="M21 16v3a2 2 0 0 1-2 2h-3" />
      <path d="M8 21H5a2 2 0 0 1-2-2v-3" />
      <path d="M3 12h18" />
    </Svg>
  ),
  '/alertas': (
    <Svg>
      <path d="M18 8A6 6 0 1 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.7 21a2 2 0 0 1-3.4 0" />
    </Svg>
  ),
  '/despachos': (
    <Svg>
      <path d="M14 17V5H2v12h12Z" />
      <path d="M14 9h4l4 4v4h-8" />
      <circle cx="7" cy="19" r="2" />
      <circle cx="17.5" cy="19" r="2" />
    </Svg>
  ),
  '/clientes': (
    <Svg>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3.5 20c0-3.3 2.5-6 5.5-6s5.5 2.7 5.5 6" />
      <path d="M16 4.5A3.2 3.2 0 0 1 16 11" />
      <path d="M19 14.3c2 .5 3.5 2.7 3.5 5.7" />
    </Svg>
  ),
  '/conteos': (
    <Svg>
      <path d="M9 3h6a1 1 0 0 1 1 1v1H8V4a1 1 0 0 1 1-1Z" />
      <path d="M16 5h1a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h1" />
      <path d="m9 13 2 2 4-4" />
    </Svg>
  ),
  '/dashboard': (
    <Svg>
      <path d="M3 3v18h18" />
      <path d="m7 14 4-4 3 3 5-6" />
    </Svg>
  ),
  '/machine-learning': (
    <Svg>
      <circle cx="5" cy="6" r="2" />
      <circle cx="5" cy="18" r="2" />
      <circle cx="12" cy="12" r="2" />
      <circle cx="19" cy="7" r="2" />
      <circle cx="19" cy="17" r="2" />
      <path d="m7 7 3.3 3.6M7 17l3.3-3.6M14 11.3l3.2-3M14 12.7l3.2 3" />
    </Svg>
  ),
  '/reabastecimiento': (
    <Svg>
      <path d="M3 3h2l2.4 11.4A2 2 0 0 0 9.4 16h8.5a2 2 0 0 0 2-1.6L21 7H6" />
      <circle cx="10" cy="20" r="1.5" />
      <circle cx="18" cy="20" r="1.5" />
    </Svg>
  ),
  '/almacenes': (
    <Svg>
      <path d="M3 10.5 12 4l9 6.5V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V10.5Z" />
      <path d="M9 21v-6h6v6" />
      <path d="M7 12h2" />
      <path d="M15 12h2" />
    </Svg>
  ),
  '/lotes': (
    <Svg>
      <rect x="3" y="9" width="8" height="6" rx="1" />
      <rect x="13" y="9" width="8" height="6" rx="1" />
      <rect x="8" y="15" width="8" height="6" rx="1" />
      <path d="M12 3v4" />
      <path d="M9.5 5.5 12 3l2.5 2.5" />
    </Svg>
  ),
  '/registrar-venta': (
    <Svg>
      <path d="M6 3h12v18l-2-1.5L14 21l-2-1.5L10 21l-2-1.5L6 21V3Z" />
      <path d="M9 8h6" />
      <path d="M9 12h6" />
    </Svg>
  ),
  '/pendientes': (
    <Svg>
      <path d="M12 13V3" />
      <path d="m8 7 4-4 4 4" />
      <path d="M20 17v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2" />
      <path d="M4 13h4l1.5 3h5L16 13h4" />
    </Svg>
  ),
  '/ventas': (
    <Svg>
      <path d="M3 3v18h18" />
      <rect x="7" y="12" width="3" height="6" rx="1" />
      <rect x="12" y="8" width="3" height="10" rx="1" />
      <rect x="17" y="4" width="3" height="14" rx="1" />
    </Svg>
  ),
  '/importar-ventas': (
    <Svg>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
      <path d="M12 18v-6" />
      <path d="m9.5 14.5 2.5-2.5 2.5 2.5" />
    </Svg>
  ),
  '/equipos': (
    <Svg>
      <rect x="4" y="4" width="16" height="12" rx="1.5" />
      <path d="M2 20h20" />
      <path d="M9 20v-4" />
      <path d="M15 20v-4" />
    </Svg>
  ),
}

const RESPALDO = (
  <Svg>
    <circle cx="12" cy="12" r="3" />
  </Svg>
)

export function IconoMenu({ path }: { path: string }) {
  return <>{ICONOS[path] ?? RESPALDO}</>
}
