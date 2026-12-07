import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  // Chemins relatifs : l'appli marche aussi servie depuis un sous-dossier.
  base: './',
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Babiole',
        short_name: 'Babiole',
        description: 'Dessin 3D hors-ligne, pilotable à la voix ou au regard',
        lang: 'fr',
        start_url: '.',
        display: 'standalone',
        background_color: '#f4f6f9',
        theme_color: '#f4f6f9',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,wasm}'],
      },
    }),
  ],
  // Toujours la même adresse : les designs enregistrés dans le navigateur y sont rattachés.
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  build: {
    // Three.js pèse lourd ; l'appli est mise en cache une fois pour toutes.
    chunkSizeWarningLimit: 1000,
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
