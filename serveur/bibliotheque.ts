/// <reference types="node" />
/**
 * Bibliothèque des designs Babiole sur le disque : un fichier .babiole par design, dans un
 * dossier choisi par l'utilisateur (par défaut Images\Babiole). Servie par le serveur local
 * de Vite (voir vite.config.ts) ; la page y lit et écrit par /__babiole/bibliotheque.
 * Ce code tourne dans Node, sur l'ordinateur de l'utilisateur ; rien ne part sur Internet.
 */
import { execFile } from 'node:child_process';
import { copyFile, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';

interface Reglages {
  dossier: string;
  /** Les designs du navigateur ont déjà été recopiés dans le dossier. */
  migre: boolean;
}

const dossierReglages = join(process.env.APPDATA ?? join(homedir(), '.config'), 'Babiole');
const fichierReglages = join(dossierReglages, 'reglages.json');

/** Images de l'utilisateur : donné par le lanceur (dossier Windows réel, OneDrive compris). */
export function dossierParDefaut(): string {
  return join(process.env.BABIOLE_IMAGES || join(homedir(), 'Pictures'), 'Babiole');
}

async function lireReglages(): Promise<Reglages> {
  try {
    const lus = JSON.parse(await readFile(fichierReglages, 'utf8')) as Partial<Reglages>;
    return { dossier: lus.dossier || dossierParDefaut(), migre: !!lus.migre };
  } catch {
    return { dossier: dossierParDefaut(), migre: false };
  }
}

async function ecrireReglages(reglages: Reglages): Promise<void> {
  await mkdir(dossierReglages, { recursive: true });
  await writeFile(fichierReglages, JSON.stringify(reglages, null, 2));
}

/** Nom de fichier sûr : sans dossier, extension .babiole obligatoire. */
function nomSur(nom: string | null): string | null {
  if (!nom) return null;
  const simple = basename(nom.replace(/\\/g, '/'));
  return /\.babiole$/i.test(simple) && !simple.startsWith('.') ? simple : null;
}

/** Tous les designs du dossier : nom de fichier et contenu (texte JSON). */
async function lireDossier(dossier: string): Promise<{ fichier: string; contenu: string }[]> {
  await mkdir(dossier, { recursive: true });
  const noms = (await readdir(dossier)).filter((n) => /\.babiole$/i.test(n));
  const designs: { fichier: string; contenu: string }[] = [];
  for (const fichier of noms) {
    try {
      designs.push({ fichier, contenu: await readFile(join(dossier, fichier), 'utf8') });
    } catch {
      /* fichier illisible : ignoré */
    }
  }
  return designs;
}

/** Écriture sûre : fichier temporaire puis renommage (pas de fichier à moitié écrit). */
async function ecrireDesign(dossier: string, fichier: string, contenu: string): Promise<void> {
  await mkdir(dossier, { recursive: true });
  const temporaire = join(dossier, `.${fichier}.${process.pid}.tmp`);
  await writeFile(temporaire, contenu);
  await rename(temporaire, join(dossier, fichier));
}

/** Corbeille de Windows (récupérable) ; ailleurs, sous-dossier « Supprimés ». */
function versCorbeille(chemin: string): Promise<void> {
  if (process.platform === 'win32') {
    const script =
      'Add-Type -AssemblyName Microsoft.VisualBasic; ' +
      "[Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($env:BABIOLE_CHEMIN, 'OnlyErrorDialogs', 'SendToRecycleBin')";
    return new Promise((resolve, reject) => {
      execFile('powershell.exe', ['-NoProfile', '-Command', script], { env: { ...process.env, BABIOLE_CHEMIN: chemin } }, (error) =>
        error ? reject(error) : resolve(),
      );
    });
  }
  const supprimes = join(chemin, '..', 'Supprimés');
  return mkdir(supprimes, { recursive: true }).then(() => rename(chemin, join(supprimes, basename(chemin))));
}

/** Fenêtre Windows « Choisir un dossier » ; null si annulée ou hors Windows. */
function choisirDossier(depart: string): Promise<string | null> {
  if (process.platform !== 'win32') return Promise.resolve(null);
  const script =
    'Add-Type -AssemblyName System.Windows.Forms; ' +
    '$d = New-Object System.Windows.Forms.FolderBrowserDialog; ' +
    "$d.Description = 'Dossier des designs Babiole'; $d.SelectedPath = $env:BABIOLE_CHEMIN; $d.ShowNewFolderButton = $true; " +
    '$f = New-Object System.Windows.Forms.Form; $f.TopMost = $true; ' +
    "if ($d.ShowDialog($f) -eq 'OK') { [Console]::OutputEncoding = [Text.Encoding]::UTF8; $d.SelectedPath }";
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-STA', '-Command', script], { env: { ...process.env, BABIOLE_CHEMIN: depart } }, (error, stdout) =>
      resolve(error ? null : String(stdout).trim() || null),
    );
  });
}

function corps(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const morceaux: Buffer[] = [];
    req.on('data', (m: Buffer) => morceaux.push(m));
    req.on('end', () => resolve(Buffer.concat(morceaux).toString('utf8')));
    req.on('error', reject);
  });
}

function json(res: ServerResponse, valeur: unknown, statut = 200): void {
  res.statusCode = statut;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(valeur));
}

/**
 * /__babiole/bibliotheque…
 *   GET                      → { dossier, migre, designs: [{ fichier, contenu }] }
 *   PUT    /design?fichier=  → écrit le design (corps : JSON du design)
 *   DELETE /design?fichier=  → met le fichier à la corbeille
 *   POST   /renommer         → { de, vers }
 *   POST   /reglages         → { dossier?, migre? } ; un nouveau dossier reçoit une copie des designs
 *   POST   /choisir          → { dossier } choisi dans la fenêtre Windows, ou null
 *   POST   /ouvrir           → ouvre le dossier dans l'Explorateur
 */
export async function bibliotheque(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const route = url.pathname.replace(/\/+$/, '') || '/';
  try {
    const reglages = await lireReglages();
    if (req.method === 'GET' && route === '/') {
      json(res, { ...reglages, designs: await lireDossier(reglages.dossier) });
      return;
    }
    if (route === '/design') {
      const fichier = nomSur(url.searchParams.get('fichier'));
      if (!fichier) return json(res, { erreur: 'nom de fichier refusé' }, 400);
      if (req.method === 'PUT') {
        const contenu = await corps(req);
        JSON.parse(contenu); // refuse un contenu abîmé
        await ecrireDesign(reglages.dossier, fichier, contenu);
        return json(res, { fichier });
      }
      if (req.method === 'DELETE') {
        await versCorbeille(join(reglages.dossier, fichier));
        return json(res, { fichier });
      }
    }
    if (req.method === 'POST' && route === '/renommer') {
      const { de, vers } = JSON.parse(await corps(req)) as { de?: string; vers?: string };
      const a = nomSur(de ?? null);
      const b = nomSur(vers ?? null);
      if (!a || !b) return json(res, { erreur: 'nom de fichier refusé' }, 400);
      await rename(join(reglages.dossier, a), join(reglages.dossier, b));
      return json(res, { fichier: b });
    }
    if (req.method === 'POST' && route === '/reglages') {
      const demande = JSON.parse(await corps(req)) as Partial<Reglages>;
      const suivants: Reglages = { dossier: demande.dossier?.trim() || reglages.dossier, migre: demande.migre ?? reglages.migre };
      if (suivants.dossier !== reglages.dossier) {
        // Les designs suivent dans le nouveau dossier (copie, sans écraser ni effacer l'ancien).
        await mkdir(suivants.dossier, { recursive: true });
        const deja = new Set((await readdir(suivants.dossier)).map((n) => n.toLowerCase()));
        for (const { fichier } of await lireDossier(reglages.dossier)) {
          if (!deja.has(fichier.toLowerCase())) await copyFile(join(reglages.dossier, fichier), join(suivants.dossier, fichier));
        }
      }
      await ecrireReglages(suivants);
      return json(res, { ...suivants, designs: await lireDossier(suivants.dossier) });
    }
    if (req.method === 'POST' && route === '/choisir') {
      return json(res, { dossier: await choisirDossier(reglages.dossier) });
    }
    if (req.method === 'POST' && route === '/ouvrir') {
      await mkdir(reglages.dossier, { recursive: true });
      if (process.platform === 'win32') execFile('explorer.exe', [reglages.dossier]);
      return json(res, { dossier: reglages.dossier });
    }
    json(res, { erreur: 'route inconnue' }, 404);
  } catch (error) {
    json(res, { erreur: error instanceof Error ? error.message : String(error) }, 500);
  }
}

/** Pour les tests : efface les réglages enregistrés. */
export async function oublierReglages(): Promise<void> {
  await rm(fichierReglages, { force: true });
}
