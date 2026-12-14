/// <reference types="node" />
/**
 * Serveur de la version installée de Babiole (installateur Windows, voir installateur/).
 * Sert l'application construite (dossier « app », fait par `npm run build`) et les adresses
 * /__babiole/… (serveur/routes.ts), sur cet ordinateur seulement (127.0.0.1).
 *
 * Construit en un seul fichier par `npm run build:serveur` (dist-serveur/babiole-serveur.mjs),
 * lancé par Babiole.exe avec le node.exe livré dans l'installateur :
 *   node babiole-serveur.mjs
 * Variables : BABIOLE_PORT (5180 par défaut, pas 5173 : celle du serveur de développement),
 * BABIOLE_APPLI (dossier de l'application, par défaut ../app à côté de ce fichier),
 * BABIOLE_JOURNAL (fichier où écrire les messages), BABIOLE_ARRET_AUTO (arrêt sans fenêtre).
 */
import { createWriteStream, type WriteStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { dirname, extname, join, posix, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROUTES, arretAutomatique } from './routes';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.gz': 'application/gzip',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

/** Type de contenu d'un fichier, d'après son extension. */
export function typeDe(chemin: string): string {
  return TYPES[extname(chemin).toLowerCase()] ?? 'application/octet-stream';
}

/**
 * Chemin sur le disque d'une adresse de l'application, ou null si elle sort du dossier.
 * « / » donne index.html.
 */
export function cheminDe(racine: string, adresse: string): string | null {
  let chemin: string;
  try {
    chemin = decodeURIComponent(new URL(adresse, 'http://localhost').pathname);
  } catch {
    return null;
  }
  if (chemin.includes('\0')) return null;
  if (chemin.endsWith('/')) chemin += 'index.html';
  const base = resolve(racine);
  // Chemin d'adresse : « .. » se règle comme sur un site web (jamais au-dessus de la racine),
  // puis le reste est relatif au dossier. Sous Windows, « // » au début serait un partage réseau.
  const relatif = posix.normalize('/' + chemin).replace(/^\/+/, '');
  const complet = resolve(base, relatif);
  return complet === base || complet.startsWith(base + sep) ? complet : null;
}

/**
 * Refuse les demandes qui ne viennent pas de Babiole lui-même : un autre nom d'hôte que
 * localhost (un site qui se ferait passer pour lui) ou une page d'une autre origine.
 */
export function demandeLocale(req: IncomingMessage, port: number): boolean {
  const hotes = [`localhost:${port}`, `127.0.0.1:${port}`];
  if (!hotes.includes(req.headers.host ?? '')) return false;
  const origine = req.headers.origin;
  return !origine || hotes.some((h) => origine === `http://${h}`);
}

async function servirFichier(racine: string, req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.end();
    return;
  }
  const chemin = cheminDe(racine, req.url ?? '/');
  const infos = chemin ? await stat(chemin).catch(() => null) : null;
  if (!chemin || !infos?.isFile()) {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('introuvable');
    return;
  }
  res.setHeader('Content-Type', typeDe(chemin));
  res.setHeader('Content-Length', infos.size);
  // Les fichiers de assets/ portent une empreinte dans leur nom : ils ne changent jamais.
  const fige = chemin.includes(`${sep}assets${sep}`);
  res.setHeader('Cache-Control', fige ? 'public, max-age=31536000, immutable' : 'no-cache');
  res.end(req.method === 'HEAD' ? undefined : await readFile(chemin));
}

/** Le gestionnaire de toutes les demandes. */
export function gestionnaire(racine: string, port: number) {
  return (req: IncomingMessage, res: ServerResponse): void => {
    if (!demandeLocale(req, port)) {
      res.statusCode = 403;
      res.end('refusé');
      return;
    }
    const url = req.url ?? '/';
    for (const [prefixe, route] of Object.entries(ROUTES)) {
      if (url === prefixe || url.startsWith(prefixe + '/') || url.startsWith(prefixe + '?')) {
        // Comme un middleware Vite monté sur l'adresse : la route ne voit que la suite.
        req.url = url.slice(prefixe.length) || '/';
        if (req.url.startsWith('?')) req.url = '/' + req.url;
        route(req, res);
        return;
      }
    }
    servirFichier(racine, req, res).catch((erreur: unknown) => {
      console.error(erreur);
      if (!res.headersSent) res.statusCode = 500;
      res.end();
    });
  };
}

function journal(chemin: string | undefined): void {
  if (!chemin) return;
  let flux: WriteStream;
  try {
    flux = createWriteStream(chemin, { flags: 'w' });
  } catch {
    return;
  }
  const ecrire = (...morceaux: unknown[]) =>
    flux.write(`${new Date().toISOString()} ${morceaux.map((m) => (m instanceof Error ? m.stack : String(m))).join(' ')}\n`);
  console.log = ecrire;
  console.error = ecrire;
  process.on('uncaughtException', (erreur) => {
    ecrire('Erreur :', erreur);
    flux.end(() => process.exit(1));
  });
}

function demarrer(): void {
  journal(process.env.BABIOLE_JOURNAL);
  const port = Number(process.env.BABIOLE_PORT) || 5180;
  const ici = dirname(fileURLToPath(import.meta.url));
  const racine = process.env.BABIOLE_APPLI || join(ici, '..', 'app');
  const serveur = createServer(gestionnaire(racine, port));
  serveur.on('error', (erreur) => {
    console.error('Serveur impossible à démarrer :', erreur);
    process.exit(1);
  });
  serveur.listen(port, '127.0.0.1', () => console.log(`Babiole servi sur http://localhost:${port}/ depuis ${racine}`));
  if (process.env.BABIOLE_ARRET_AUTO) arretAutomatique();
}

// Lancé par node (pas importé par un test Vitest).
if (!process.env.VITEST) demarrer();
