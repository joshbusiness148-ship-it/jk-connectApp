import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// Every production build gets a new identifier. Nothing from the environment,
// keys, or user accounts is included in this public version file.
const build = new Date().toISOString()

export default defineConfig({
  define: { __JK_BUILD__: JSON.stringify(build) },
  plugins: [
    react(),
    {
      name: 'jk-connect-build-version',
      generateBundle() {
        this.emitFile({ type:'asset', fileName:'version.json', source:JSON.stringify({build}) })
      }
    },
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.js',
      registerType: 'autoUpdate',
      injectRegister: null,
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,webp,webmanifest}'],
        globIgnores: ['**/update.html','**/service-worker.js']
      },
      manifest: {
        id: '/', name: 'JK Connect', short_name: 'JK Connect',
        description: 'Your people, your space, your connection.',
        theme_color: '#101426', background_color: '#0d1020',
        display: 'standalone', start_url: '/', scope: '/',
        icons: [
          { src: '/pwa-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' }
        ]
      }
    })
  ],
  server: { host: '0.0.0.0' }
})
