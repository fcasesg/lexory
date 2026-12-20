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
        name: 'Lexory', short_name: 'Lexory', display: 'standalone', orientation: 'portrait',
        // Android paints the strip under an installed app in one fixed colour from here, so use one that suits every screen.
        background_color: '#221b44', theme_color: '#221b44',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-mask.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
})
