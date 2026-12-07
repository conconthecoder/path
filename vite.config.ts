import path from 'node:path'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

const rootDir = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Path',
        short_name: 'Path',
        description: 'Goals and the steps to reach them.',
        theme_color: '#000000',
        background_color: '#000000',
        display: 'standalone',
        scope: '/',
        start_url: '/',
        lang: 'en',
        // v2 filenames so an already-installed PWA fetches the new artwork.
        // Keep in step with iconVersion in scripts/make-icons.mjs.
        icons: [
          { src: 'icon-192-v2.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512-v2.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-512-maskable-v2.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        ignoreURLParametersMatching: [/^v$/],
      },
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(rootDir, 'src'),
    },
  },
  server: {
    host: '0.0.0.0',
    port: 4721,
    strictPort: true,
    allowedHosts: ['.cursorvm.com', '.cvm.dev'],
  },
  preview: {
    host: '0.0.0.0',
    port: 4721,
    strictPort: true,
    allowedHosts: ['.cursorvm.com', '.cvm.dev'],
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
