/// <reference types="node" />
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Dossiers temporaires : réglages et images de l'utilisateur.
const racine = mkdtempSync(join(tmpdir(), 'babiole-'));
process.env.APPDATA = join(racine, 'appdata');
process.env.BABIOLE_IMAGES = join(racine, 'Images');
let server: Server;
let base = '';

const design = (id: string, nom: string, modifie = '2026-12-12T08:00:00.000Z') =>
  JSON.stringify({ format: 'babiole-design', version: 1, id, nom, modifie, formes: [] });
const call = async (method: string, path: string, body?: string) => {
  const response = await fetch(`${base}${path}`, { method, body });
  return { status: response.status, data: (await response.json()) as Record<string, unknown> };
};

beforeAll(async () => {
  const { bibliotheque } = await import('../serveur/bibliotheque');
  server = createServer((req, res) => void bibliotheque(req, res));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as { port: number };
  base = `http://127.0.0.1:${address.port}`;
});
afterAll(() => {
  server.close();
  rmSync(racine, { recursive: true, force: true });
});

describe('bibliothèque de designs sur le disque', () => {
  it('par défaut Images/Babiole ; écrit, renomme, met à la corbeille', async () => {
    const vide = await call('GET', '/');
    expect(vide.data.dossier).toBe(join(racine, 'Images', 'Babiole'));
    expect(vide.data.migre).toBe(false);
    expect(vide.data.designs).toEqual([]);

    expect((await call('PUT', '/design?fichier=Support.babiole', design('a', 'Support'))).status).toBe(200);
    const dossier = join(racine, 'Images', 'Babiole');
    expect(readdirSync(dossier)).toEqual(['Support.babiole']);
    expect(JSON.parse(readFileSync(join(dossier, 'Support.babiole'), 'utf8')).nom).toBe('Support');

    await call('POST', '/renommer', JSON.stringify({ de: 'Support.babiole', vers: 'Support v2.babiole' }));
    expect(readdirSync(dossier)).toEqual(['Support v2.babiole']);

    const liste = await call('GET', '/');
    expect(liste.data.designs).toEqual([{ fichier: 'Support v2.babiole', contenu: design('a', 'Support') }]);

    await call('DELETE', '/design?fichier=Support%20v2.babiole');
    expect(readdirSync(dossier).filter((n) => n.endsWith('.babiole'))).toEqual([]);
    // Sous Windows, le fichier part dans la corbeille de Windows ; ailleurs, dans « Supprimés ».
    if (process.platform !== 'win32') {
      expect(existsSync(join(racine, 'Images', 'Babiole', 'Supprimés', 'Support v2.babiole'))).toBe(true);
    }
  });

  it('refuse les chemins hors du dossier et les contenus abîmés', async () => {
    expect((await call('PUT', '/design?fichier=..%2F..%2Fpirate.txt', '{}')).status).toBe(400);
    expect((await call('PUT', '/design?fichier=abime.babiole', 'pas du json')).status).toBe(500);
    expect(existsSync(join(racine, 'Images', 'Babiole', 'abime.babiole'))).toBe(false);
  });

  it('change de dossier : les designs y sont copiés, l’ancien reste ; réglage gardé', async () => {
    await call('PUT', '/design?fichier=Vase.babiole', design('v', 'Vase'));
    const nouveau = join(racine, 'Autre');
    const reponse = await call('POST', '/reglages', JSON.stringify({ dossier: nouveau, migre: true }));
    expect(reponse.data.dossier).toBe(nouveau);
    expect(readdirSync(nouveau)).toEqual(['Vase.babiole']);
    expect(existsSync(join(racine, 'Images', 'Babiole', 'Vase.babiole'))).toBe(true);
    const relu = await call('GET', '/');
    expect(relu.data).toMatchObject({ dossier: nouveau, migre: true });
    writeFileSync(join(nouveau, 'Ajout.babiole'), design('x', 'Ajout'));
    expect((relu.data.designs as unknown[]).length).toBe(1);
    expect(((await call('GET', '/')).data.designs as unknown[]).length).toBe(2);
  });
});

describe('renommage repris', () => {
  it('remplace le fichier, et renonce tout de suite si la source manque', async () => {
    const { renommerAvecReprise } = await import('../serveur/bibliotheque');
    const de = join(racine, 'a.tmp'), vers = join(racine, 'a.babiole');
    writeFileSync(vers, 'ancien');
    writeFileSync(de, 'nouveau');
    await renommerAvecReprise(de, vers);
    expect(readFileSync(vers, 'utf8')).toBe('nouveau');
    const debut = Date.now();
    await expect(renommerAvecReprise(join(racine, 'absent'), vers)).rejects.toThrow();
    expect(Date.now() - debut).toBeLessThan(200);
  });
});
