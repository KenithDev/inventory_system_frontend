import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// La PWA se configura desde el Sprint 0 aunque la operación sin conexión
// (RF06 y RF07) se implemente en el Sprint 4. Dejarlo para después obligaría
// a refactorizar el arranque de la aplicación.
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // injectManifest y no generateSW: un service worker generado no admite
      // manejadores propios, y las notificaciones push (RF05) necesitan
      // escuchar los eventos `push` y `notificationclick`. Las estrategias de
      // caché viven ahora en src/sw.ts.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      manifest: {
        name: 'Gestión de Inventarios — Conservas Chancay',
        short_name: 'Inventario',
        description: 'Sistema de gestión de inventarios con predicción de demanda',
        theme_color: '#F95801',
        background_color: '#ffffff',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        lang: 'es-PE',
        // Chrome exige al menos un icono de 192px para ofrecer la instalación.
        // El "maskable" es un archivo aparte con margen de seguridad: Android
        // recorta ese icono en círculo o en otras formas según el lanzador, y
        // reutilizar el normal dejaría el dibujo cortado por los bordes.
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icon-512-maskable.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      // Con injectManifest solo se declara QUÉ se precachea. El CÓMO
      // (runtimeCaching) está en src/sw.ts.
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        // Formato clásico, no módulo ES. Firefox todavía no admite service
        // workers de tipo módulo, y con 'es' la PWA quedaría sin funcionar
        // ahí por completo.
        rollupFormat: 'iife',
        // El fondo del login (images/business.png) pesa 2.1 MB, por encima
        // del límite por defecto de 2 MiB. Es parte del diseño de esa
        // pantalla, así que se sube el límite en vez de excluirlo del
        // precache (dejarlo fuera rompería el login sin conexión).
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
      },
      devOptions: { enabled: true, type: 'module' },
    }),
  ],
  server: {
    port: 5173,
    host: true,
  },
})
