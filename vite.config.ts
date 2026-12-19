import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false, // src/lib/update.ts does it
      workbox: {
        skipWaiting: true,
        clientsClaim: true,
        // Let Firebase's sign-in helper pages through.
        navigateFallbackDenylist: [/^\/__/], globPatterns: ['**/*.{js,css,html,svg,png,woff2}'] },
      manifest: {
        name: 'Vocabulary', short_name: 'Vocabulary', display: 'standalone', orientation: 'portrait',
        background_color: '#ffc93c', theme_color: '#ffc93c',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-mask.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
})
