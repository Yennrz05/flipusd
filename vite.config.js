import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// En local y en dominios raíz es "/"; en GitHub Pages (proyecto) se compila con BASE_PATH=/flipusd/.
const base = (process.env.BASE_PATH || '/').replace(/\/?$/, '/');

const SW_RELOAD_SNIPPET = `
// Fuerza a las pestañas/apps antiguas a recargar cuando el SW nuevo se activa.
const __flipusdHadPrecache = (typeof caches !== 'undefined' ? caches.keys() : Promise.resolve([]))
  .then((keys) => keys.some((key) => key.startsWith('workbox-precache')))
  .catch(() => false);
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    try {
      if (!(await __flipusdHadPrecache)) return;
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      await Promise.all(clients.map((client) => {
        try {
          return typeof client.navigate === 'function'
            ? client.navigate(client.url).catch(() => {})
            : Promise.resolve();
        } catch {
          return Promise.resolve();
        }
      }));
    } catch {
      /* noop */
    }
  })());
});
`;

/** Inyecta en sw.js la recarga automática de clientes antiguos al actualizarse. */
function pwaReloadClientsPlugin() {
  return {
    name: 'flipusd-pwa-reload-clients',
    apply: 'build',
    closeBundle: {
      order: 'post',
      sequential: true,
      handler() {
        const swPath = resolve(process.cwd(), 'dist', 'sw.js');
        if (!existsSync(swPath)) return;
        const sw = readFileSync(swPath, 'utf8');
        if (sw.includes('__flipusdHadPrecache')) return;
        writeFileSync(swPath, sw + SW_RELOAD_SNIPPET);
      },
    },
  };
}

export default defineConfig({
  base,
  plugins: [
    react(),
    pwaReloadClientsPlugin(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: null,
      integration: { closeBundleOrder: 'pre' },
      includeAssets: ['logo-mark.png', 'icons/favicon.png', 'icons/apple-touch-icon.png'],
      manifest: {
        id: base,
        name: 'FlipUSD',
        short_name: 'FlipUSD',
        description:
          'Conversor de divisas, listas de compras y tasas para Venezuela. Funciona sin conexión.',
        lang: 'es',
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'portrait-primary',
        theme_color: '#8B5CF6',
        background_color: '#F8F7FC',
        categories: ['finance', 'productivity', 'utilities'],
        icons: [
          {
            src: 'icons/pwa-192-v2.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'icons/pwa-512-v2.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'icons/maskable-512-v2.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: 'index.html',
        // Activa el nuevo SW de inmediato y limpia cachés viejas sin tocar localStorage.
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-stylesheets',
              expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 },
            },
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-webfonts',
              expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 },
            },
          },
        ],
      },
    }),
  ],
});
