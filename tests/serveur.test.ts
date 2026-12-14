/// <reference types="node" />
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, request, type Server } from 'node:http';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type * as Production from '../serveur/production';

// Serveur de la version installée : application construite servie depuis un dossier temporaire.
const racine = mkdtempSync(join(tmpdir(), 'babiole-appli-'));
process.env.APPDATA = join(racine, 'appdata');
process.env.BABIOLE_IMAGES = join(racine, 'Images');
const appli = join(racine, 'app');
mkdirSync(join(appli, 'assets'), { recursive: true });
writeFileSync(join(appli, 'index.html'), '<!doctype html><title>Babiole</title>');
writeFileSync(join(appli, 'assets', 'index-abc.js'), 'console.log(1)');
writeFileSync(join(racine, 'secret.txt'), 'à ne pas servir');
const modele = join(racine, 'cube.stl');
writeFileSync(modele, 'solid cube\nendsolid cube\n');

let server: Server;
let port = 0;
// Importé après le choix des dossiers temporaires : les réglages ne touchent pas ceux de l'ordinateur.
let cheminDe: typeof Production.cheminDe;
let typeDe: typeof Production.typeDe;

/** Demande brute : permet de choisir l'en-tête Host, que fetch impose. */
function demander(chemin: string, entetes: Record<string, string> = {}, methode = 'GET') {
  return new Promise<{ status: number; type: string; texte: string }>((fin, echec) => {
    const req = request({ host: '127.0.0.1', port, path: chemin, method: methode, headers: { host: `localhost:${port}`, ...entetes } }, (res) => {
      let texte = '';
      res.setEncoding('utf8');
      res.on('data', (morceau: string) => (texte += morceau));
      res.on('end', () => fin({ status: res.statusCode ?? 0, type: String(res.headers['content-type'] ?? ''), texte }));
    });
    req.on('error', echec);
    req.end();
  });
}

beforeAll(async () => {
  const production = await import('../serveur/production');
  ({ cheminDe, typeDe } = production);
  server = createServer();
  await new Promise<void>((fin) => server.listen(0, '127.0.0.1', fin));
  port = (server.address() as { port: number }).port;
  server.on('request', production.gestionnaire(appli, port));
});
afterAll(() => {
  server.close();
  rmSync(racine, { recursive: true, force: true });
});

describe('serveur de la version installée', () => {
  it('trouve les fichiers de l’application, jamais en dehors', () => {
    expect(cheminDe(appli, '/')).toBe(resolve(appli, 'index.html'));
    expect(cheminDe(appli, '/assets/index-abc.js?v=1')).toBe(resolve(appli, 'assets', 'index-abc.js'));
    expect(cheminDe(appli, '/../secret.txt')).toBe(resolve(appli, 'secret.txt'));
    expect(cheminDe(appli, '/%2e%2e/secret.txt')).toBe(resolve(appli, 'secret.txt'));
    expect(cheminDe(appli, '/%2e%2e%2fsecret.txt')).toBe(resolve(appli, 'secret.txt'));
    expect(cheminDe(appli, '/%E0%A4%A')).toBeNull();
  });

  it('donne le bon type aux fichiers', () => {
    expect(typeDe('a/manifold.wasm')).toBe('application/wasm');
    expect(typeDe('index.HTML')).toBe('text/html; charset=utf-8');
    expect(typeDe('manifest.webmanifest')).toContain('manifest+json');
  });

  it('sert l’application', async () => {
    const page = await demander('/');
    expect(page.status).toBe(200);
    expect(page.type).toContain('text/html');
    expect(page.texte).toContain('Babiole');
    expect((await demander('/assets/index-abc.js')).type).toContain('javascript');
    expect((await demander('/rien.js')).status).toBe(404);
    expect((await demander('/../secret.txt')).status).toBe(404);
    expect((await demander('/', {}, 'POST')).status).toBe(405);
  });

  it('répond aux adresses /__babiole', async () => {
    expect((await demander('/__babiole/vie')).texte).toBe('ok');
    const fichier = await demander(`/__babiole/fichier?chemin=${encodeURIComponent(modele)}`);
    expect(fichier.texte).toContain('solid cube');
    expect((await demander(`/__babiole/fichier?chemin=${encodeURIComponent(join(racine, 'secret.txt'))}`)).status).toBe(400);
    const designs = await demander('/__babiole/bibliotheque');
    expect(JSON.parse(designs.texte)).toMatchObject({ designs: [] });
  });

  it('refuse les demandes qui ne viennent pas de Babiole', async () => {
    expect((await demander('/', { host: `exemple.com:${port}` })).status).toBe(403);
    expect((await demander('/__babiole/vie', { origin: 'https://exemple.com' })).status).toBe(403);
    expect((await demander('/__babiole/vie', { host: `127.0.0.1:${port}`, origin: `http://127.0.0.1:${port}` })).texte).toBe('ok');
  });
});
