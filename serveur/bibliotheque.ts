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
  const tous = await readdir(dossier);
  // Restes d'un enregistrement interrompu par un autre processus que celui-ci : effacés.
  for (const reste of tous.filter((n) => /^\..*\.babiole\.\d+\.tmp$/i.test(n) && !n.endsWith(`.${process.pid}.tmp`))) {
    await rm(join(dossier, reste), { force: true }).catch(() => undefined);
  }
  const noms = tous.filter((n) => /\.babiole$/i.test(n));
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
  const cible = join(dossier, fichier);
  await writeFile(temporaire, contenu);
  try {
    await renommerAvecReprise(temporaire, cible);
  } catch (erreur) {
    // Toujours bloqué : on écrit directement dans le fichier, s'il se laisse écrire.
    try {
      await writeFile(cible, contenu);
    } catch {
      await rm(temporaire, { force: true });
      throw erreur;
    }
    await rm(temporaire, { force: true });
  }
}

const BLOCAGES = new Set(['EPERM', 'EBUSY', 'EACCES']);

/**
 * Renommage qui réessaie quelques secondes : sous Windows, l'Explorateur (vignette),
 * l'indexation ou l'antivirus ouvrent brièvement le fichier et bloquent son remplacement.
 */
export async function renommerAvecReprise(de: string, vers: string, essais = 12): Promise<void> {
  for (let essai = 0; ; essai++) {
    try {
      await rename(de, vers);
      return;
    } catch (erreur) {
      const code = (erreur as NodeJS.ErrnoException).code ?? '';
      if (!BLOCAGES.has(code) || essai >= essais - 1) throw erreur;
      await new Promise((fin) => setTimeout(fin, Math.min(50 * 2 ** essai, 500)));
    }
  }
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

/**
 * Windows ne laisse pas un programme sans fenêtre (le serveur, caché) passer une fenêtre devant :
 * elle s'ouvrirait derrière Babiole. `Devant` contourne ce verrou (touche Alt simulée, comme le
 * font les lanceurs) puis met la fenêtre au premier plan.
 */
const DEVANT = `
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class Fenetre {
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int n);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern void keybd_event(byte v, byte s, uint f, UIntPtr e);
  public static void Devant(IntPtr h) {
    keybd_event(0x12, 0, 0, UIntPtr.Zero); keybd_event(0x12, 0, 2, UIntPtr.Zero);
    if (IsIconic(h)) ShowWindow(h, 9);
    SetForegroundWindow(h);
  }
}
'@
`;

/** Lance un script PowerShell (encodé : ni guillemets ni chemins à échapper) ; rend sa sortie. */
function powershell(script: string, chemin: string, sta = false): Promise<string> {
  const encode = Buffer.from(script, 'utf16le').toString('base64');
  const args = ['-NoProfile', '-NonInteractive', ...(sta ? ['-STA'] : []), '-EncodedCommand', encode];
  return new Promise((resolve, reject) => {
    execFile('powershell.exe', args, { env: { ...process.env, BABIOLE_CHEMIN: chemin }, windowsHide: true }, (error, stdout) =>
      error ? reject(error) : resolve(String(stdout).trim()),
    );
  });
}

/** Ouvre le dossier dans l'Explorateur, devant Babiole (ou ramène la fenêtre déjà ouverte). */
function ouvrirDossier(chemin: string): Promise<unknown> {
  if (process.platform !== 'win32') return Promise.resolve();
  return powershell(
    DEVANT +
      `
$chemin = $env:BABIOLE_CHEMIN
$shell = New-Object -ComObject Shell.Application
function Trouver { foreach ($w in @($shell.Windows())) { try { if ($w.Document.Folder.Self.Path -eq $chemin) { return $w } } catch {} } }
$w = Trouver
if (-not $w) {
  Start-Process explorer.exe -ArgumentList ('"' + $chemin + '"')
  for ($i = 0; $i -lt 40 -and -not $w; $i++) { Start-Sleep -Milliseconds 150; $w = Trouver }
}
if ($w) { [Fenetre]::Devant([IntPtr]$w.HWND) }
`,
    chemin,
  );
}

/** Fenêtre Windows « Choisir un dossier », devant Babiole ; null si annulée ou hors Windows. */
async function choisirDossier(depart: string): Promise<string | null> {
  if (process.platform !== 'win32') return null;
  const choisi = await powershell(
    DEVANT +
      `
Add-Type -AssemblyName System.Windows.Forms
$f = New-Object System.Windows.Forms.Form
$f.TopMost = $true; $f.ShowInTaskbar = $true; $f.Text = 'Babiole'
$f.StartPosition = 'CenterScreen'; $f.Width = 1; $f.Height = 1; $f.Opacity = 0
$f.Show(); [Fenetre]::Devant($f.Handle)
$d = New-Object System.Windows.Forms.FolderBrowserDialog
$d.Description = 'Dossier des designs Babiole'
$d.SelectedPath = $env:BABIOLE_CHEMIN
$d.ShowNewFolderButton = $true
$r = $d.ShowDialog($f)
$f.Close()
[Console]::OutputEncoding = [Text.Encoding]::UTF8
if ($r -eq 'OK') { $d.SelectedPath }
`,
    depart,
    true,
  );
  return choisi || null;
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
      await renommerAvecReprise(join(reglages.dossier, a), join(reglages.dossier, b));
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
      await ouvrirDossier(reglages.dossier);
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
