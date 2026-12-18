import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: null,
      includeAssets: ['favicon-32.png','apple-touch-icon.png','pwa-192.png','pwa-512.png'],
      manifest: {
        id: '/', name: 'JK Connect', short_name: 'JK Connect',
        description: 'Your people, your space, your connection.',
        theme_color: '#101426', background_color: '#0d1020',
        display: 'standalone', start_url: '/', scope: '/',
        icons: [
          { src: '/pwa-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' }
        ]
      },
      workbox: { cleanupOutdatedCaches: true, navigateFallbackDenylist: [/^\/\.netlify\//] }
    })
  ],
  server: { host: '0.0.0.0' }
})
