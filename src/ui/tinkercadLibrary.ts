/**
 * Sauvegarde Tinkercad importée dans Babiole : le dossier choisi une fois est copié
 * dans le navigateur (IndexedDB), et repris à chaque lancement sans le rouvrir.
 */
import type { TcDesignFile, TcIndexEntry } from '../core/tinkercad';
import type { TinkercadLibrary } from '../core/tinkercadViewer';
import { idbGet, idbReplaceAll } from './storage';

const INDEX_KEY = 'index.json';

/** Lit un dossier choisi par l'utilisateur et le copie dans le navigateur. */
export async function importLibrary(files: File[]): Promise<{ library: TinkercadLibrary; kept: boolean }> {
  const byPath = new Map<string, File>();
  for (const file of files) {
    // webkitRelativePath commence par le nom du dossier choisi : on l'enlève.
    const path = (file.webkitRelativePath || file.name).split('/').slice(1).join('/') || file.name;
    byPath.set(path, file);
  }
  const indexFile = byPath.get(INDEX_KEY);
  if (!indexFile) {
    throw new Error("Ce dossier n'est pas une bibliothèque Tinkercad : index.json est introuvable");
  }
  const index = parseIndex(await indexFile.text());
  const fromFiles = libraryOf(index, async (path) => byPath.get(path) ?? null);
  try {
    const entries: [string, unknown][] = [[INDEX_KEY, index]];
    for (const entry of index) {
      const file = byPath.get(entry.fichier);
      // On garde une copie en mémoire du fichier (un File peut devenir illisible plus tard).
      if (file) entries.push([entry.fichier, new Blob([await file.arrayBuffer()])]);
    }
    await idbReplaceAll('tinkercad', entries);
    void navigator.storage?.persist?.();
    return { library: storedLibrary(index), kept: true };
  } catch {
    return { library: fromFiles, kept: false };
  }
}

/** La sauvegarde importée lors d'un lancement précédent, ou null. */
export async function restoreLibrary(): Promise<TinkercadLibrary | null> {
  try {
    const index = await idbGet<TcIndexEntry[]>('tinkercad', INDEX_KEY);
    return index && index.length > 0 ? storedLibrary(index) : null;
  } catch {
    return null;
  }
}

function storedLibrary(index: TcIndexEntry[]): TinkercadLibrary {
  return libraryOf(index, (path) => idbGet<Blob>('tinkercad', path).then((blob) => blob ?? null));
}

function libraryOf(index: TcIndexEntry[], read: (path: string) => Promise<Blob | null>): TinkercadLibrary {
  return {
    index,
    async load(entry: TcIndexEntry): Promise<TcDesignFile> {
      const blob = await read(entry.fichier);
      if (!blob) throw new Error(`fichier ${entry.fichier} absent`);
      const stream = blob.stream().pipeThrough(new DecompressionStream('gzip'));
      return JSON.parse(await new Response(stream).text()) as TcDesignFile;
    },
  };
}

function parseIndex(text: string): TcIndexEntry[] {
  const parsed = JSON.parse(text) as { format?: string; designs?: TcIndexEntry[] };
  if (parsed.format !== 'babiole-tinkercad-bibliotheque' || !Array.isArray(parsed.designs)) {
    throw new Error("index.json n'est pas celui d'une bibliothèque Tinkercad");
  }
  return parsed.designs;
}
