// Les deux fonctions de Node dont vite.config.ts a besoin, sans ajouter @types/node.
declare module 'node:fs/promises' {
  export function readFile(path: string): Promise<Uint8Array>;
}
