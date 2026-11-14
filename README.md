# Sistema de Gestión de Inventarios — Frontend

Aplicación web progresiva (PWA) para la gestión de inventarios de una fábrica
de conservas en Chancay. Funciona sin conexión y sincroniza los movimientos al
recuperar internet.

El backend vive en un repositorio aparte: **inventory_system**.

| Capa | Tecnología |
|---|---|
| Interfaz | React 18 + TypeScript |
| Compilador | Vite 6 |
| PWA | vite-plugin-pwa + Workbox (service worker propio) |
| Estado del servidor | TanStack Query |
| Sesión | Zustand (persistida en localStorage) |
| Base local | Dexie (IndexedDB) |
| Gráficos | Recharts |
| Escaneo | html5-qrcode |

---

## Requisitos

- Node 20 o superior
- pnpm 9.15
- El backend corriendo (en local, `http://localhost:8000`)

---

## Arranque

```powershell
corepack enable                       # habilita pnpm (viene con Node 20+)
corepack prepare pnpm@9.15.0 --activate

pnpm install
pnpm dev                              # http://localhost:5173
```

No hace falta configurar nada más: si no defines `VITE_API_URL`, la aplicación
busca el backend en el mismo host desde el que se abrió la página, puerto 8000.

### Probar desde el celular

```powershell
pnpm dev --host                       # expone la IP de tu red local
```

Entra desde el celular a `http://TU-IP:5173`. Ten en cuenta dos cosas:

- El backend debe escuchar en toda la red: `uvicorn app.main:app --host 0.0.0.0`.
- **Instalar la aplicación, las notificaciones y la cámara del escáner NO
  funcionan por HTTP.** Los navegadores exigen HTTPS o `localhost` para esas
  tres cosas. Para probarlas hace falta desplegar o usar un túnel
  (`cloudflared tunnel --url http://localhost:5173`).

---

## Comandos

| Comando | Qué hace |
|---|---|
| `pnpm dev` | Servidor de desarrollo con recarga en caliente |
| `pnpm build` | Comprueba tipos y compila a `dist/` |
| `pnpm preview` | Sirve lo compilado, para verificar la PWA |
| `pnpm lint` | ESLint sobre `.ts` y `.tsx` |
| `pnpm typecheck:sw` | Comprueba los tipos del service worker |

---

## Estructura

```
src/
├── main.tsx                punto de entrada
├── App.tsx                 sesión, menú lateral y enrutador
├── routes.tsx              tabla de rutas — NO se edita al añadir pantallas
├── sw.ts                   service worker: caché offline y notificaciones push
├── api/client.ts           cliente HTTP y tipos de la API
├── store/auth.ts           sesión del usuario
├── db/dexie.ts             cola local de movimientos sin conexión
├── sync/queue.ts           reenvío de la cola al recuperar conexión
├── hooks/                  hooks compartidos
├── components/             componentes reutilizables
└── pages/                  una pantalla por archivo
```

### Dos archivos que conviene no tocar a la ligera

**`routes.tsx`** contiene todas las rutas ya declaradas. Para trabajar en una
pantalla se edita únicamente su archivo en `src/pages/`. Así dos personas
pueden desarrollar en paralelo sin chocar en el enrutador.

**`sw.ts`** es el service worker. Sus estrategias de caché son las que hacen
que la aplicación funcione sin conexión, y sus manejadores `push` y
`notificationclick` son los que muestran las alertas de stock. Un cambio
descuidado ahí rompe el modo offline sin que salte ningún error.

---

## Despliegue

Producción corre en una VM de Google Cloud junto con el backend. `Dockerfile.prod`
compila la PWA y la sirve con Caddy; las instrucciones están en
`inventory_system/deploy/README.md` y los cambios se publican con
`inventory_system/deploy/actualizar.sh`.

El `Caddyfile` de ese despliegue resuelve dos cosas necesarias en una PWA con
enrutador del lado del cliente: que recargar `/alertas` no devuelva 404, y que
el service worker no se sirva desde caché (si se cacheara, los usuarios se
quedarían con una versión vieja de la aplicación).

> `VITE_API_URL` se incrusta al compilar, no se lee al arrancar. Si la cambias,
> hay que volver a desplegar.
