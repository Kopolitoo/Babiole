import { defineConfig } from 'vite';

/**
 * Construit le serveur de la version installée (serveur/production.ts) en un seul fichier,
 * dist-serveur/babiole-serveur.mjs, que le node.exe de l'installateur lance tel quel.
 *   npm run build:serveur
 */
export default defineConfig({
  publicDir: false,
  build: {
    ssr: 'serveur/production.ts',
    outDir: 'dist-serveur',
    emptyOutDir: true,
    target: 'node22',
    minify: false,
    rollupOptions: { output: { entryFileNames: 'babiole-serveur.mjs' } },
  },
  ssr: { noExternal: true },
});
