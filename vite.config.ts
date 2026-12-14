import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';
import type { Plugin } from 'vite';
/// <reference types="node" />
import { readFile } from 'node:fs/promises';
import { ROUTES, arretAutomatique as arreterSansFenetre } from './serveur/routes';

/**
 * Lancé par Lancer-Babiole.bat (variable BABIOLE_ARRET_AUTO), le serveur s'arrête tout seul
 * quand plus aucune fenêtre de Babiole ne donne signe de vie : pas de terminal à fermer.
 * Les adresses /__babiole/… sont dans serveur/routes.ts, communes avec la version installée.
 */
function arretAutomatique(): Plugin {
  return {
    name: 'babiole-arret-automatique',
    apply: 'serve',
    configureServer(server) {
      for (const [adresse, route] of Object.entries(ROUTES)) server.middlewares.use(adresse, route);
      if (process.env.BABIOLE_ARRET_AUTO) arreterSansFenetre();
    },
  };
}

/**
 * Licences jointes à la version construite (dist/licences) : celle de Babiole, la liste des
 * éléments tiers et la licence de chaque paquet inclus dans l'application. Toute copie
 * diffusée de Babiole (dossier, archive, .exe) les emporte ainsi avec elle.
 */
const LICENCES_JOINTES: Record<string, string> = {
  'LICENSE-Babiole.txt': 'LICENSE',
  'LICENCES-TIERCES.md': 'LICENCES-TIERCES.md',
  'LICENCE-APACHE-2.0.txt': 'LICENCE-APACHE-2.0.txt',
  'three-LICENSE.txt': 'node_modules/three/LICENSE',
  'manifold-3d-LICENSE.txt': 'node_modules/manifold-3d/LICENSE',
  'workbox-LICENSE.txt': 'node_modules/workbox-core/LICENSE',
  'vite-plugin-pwa-LICENSE.txt': 'node_modules/vite-plugin-pwa/LICENSE',
};

function licences(): Plugin {
  return {
    name: 'babiole-licences',
    apply: 'build',
    async generateBundle() {
      for (const [nom, source] of Object.entries(LICENCES_JOINTES)) {
        this.emitFile({ type: 'asset', fileName: `licences/${nom}`, source: await readFile(source) });
      }
    },
  };
}

export default defineConfig({
  // Chemins relatifs : l'appli marche aussi servie depuis un sous-dossier.
  base: './',
  plugins: [
    arretAutomatique(),
    licences(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['babiole.ico', 'logo-64.png'],
      manifest: {
        name: 'Babiole',
        short_name: 'Babiole',
        description: 'Dessin 3D hors-ligne, pilotable à la voix ou au regard',
        lang: 'fr',
        start_url: '.',
        display: 'standalone',
        background_color: '#f4f6f9',
        theme_color: '#f4f6f9',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,wasm}'],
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
