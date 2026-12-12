/**
 * Stockage dans le navigateur : designs Babiole, sauvegarde Tinkercad importée et vignettes,
 * dans IndexedDB qui accepte de gros volumes (les objets importés sont des maillages).
 * Les premiers designs, enregistrés dans localStorage, y sont recopiés au démarrage.
 * Tout reste sur l'ordinateur ; rien ne part sur Internet.
 */
import { copyDesign, isSavedDesign, sortSummaries, summarize, type DesignStore, type DesignSummary, type SavedDesign } from '../core/designs';

import { fileName } from '../core/stl';

const DESIGNS_KEY = 'babiole.designs';

/** Designs Babiole dans localStorage (un objet JSON id → design). */
export class LocalDesignStore implements DesignStore {
  list(): DesignSummary[] {
    return sortSummaries(Object.values(this.read()).map(summarize));
  }

  load(id: string): SavedDesign | null {
    const design = this.read()[id];
    return design ? copyDesign(design) : null;
  }

  save(design: SavedDesign): void {
    const all = this.read();
    all[design.id] = design;
    localStorage.setItem(DESIGNS_KEY, JSON.stringify(all));
  }

  remove(id: string): void {
    const all = this.read();
    delete all[id];
    localStorage.setItem(DESIGNS_KEY, JSON.stringify(all));
  }

  private read(): Record<string, SavedDesign> {
    const parsed = JSON.parse(localStorage.getItem(DESIGNS_KEY) ?? '{}') as Record<string, unknown>;
    return Object.fromEntries(Object.entries(parsed).filter(([, d]) => isSavedDesign(d))) as Record<string, SavedDesign>;
  }
}

/**
 * Designs dans IndexedDB, avec une copie en mémoire pour que la lecture reste immédiate.
 * L'écriture part en arrière-plan ; un échec est signalé par `onError`.
 */
export class IdbDesignStore implements DesignStore {
  private readonly cache = new Map<string, SavedDesign>();
  readonly ready: Promise<void>;
  onError: ((message: string) => void) | null = null;

  constructor() {
    this.ready = this.loadAll();
  }

  list(): DesignSummary[] {
    return sortSummaries([...this.cache.values()].map(summarize));
  }

  load(id: string): SavedDesign | null {
    const design = this.cache.get(id);
    return design ? copyDesign(design) : null;
  }

  save(design: SavedDesign): void {
    const copy = copyDesign(design);
    this.cache.set(copy.id, copy);
    idbPut('designs', copy.id, copy).catch((error: unknown) => this.onError?.(`Enregistrement de « ${copy.nom} » impossible : ${String(error)}`));
  }

  remove(id: string): void {
    const nom = this.cache.get(id)?.nom ?? id;
    this.cache.delete(id);
    idbDelete('designs', id).catch((error: unknown) => this.onError?.(`Suppression de « ${nom} » impossible : ${String(error)}`));
  }

  private async loadAll(): Promise<void> {
    for (const design of await idbAll<SavedDesign>('designs')) if (isSavedDesign(design)) this.cache.set(design.id, design);
    // Reprise des designs enregistrés avant (localStorage), une seule fois.
    try {
      const old = new LocalDesignStore();
      for (const summary of old.list()) {
        if (this.cache.has(summary.id)) continue;
        const design = old.load(summary.id);
        if (design) this.save(design);
      }
      localStorage.removeItem(DESIGNS_KEY);
    } catch {
      /* rien à reprendre */
    }
  }
}

/**
 * Designs en fichiers .babiole dans un dossier du disque (Images\\Babiole par défaut), lus et
 * écrits par le serveur local de Babiole. Copie en mémoire pour une lecture immédiate ;
 * les écritures partent dans l'ordre, en arrière-plan. Sans serveur (appli installée hors
 * ligne), les designs restent dans le navigateur (IndexedDB).
 */
export class DesignLibrary implements DesignStore {
  private readonly cache = new Map<string, SavedDesign>();
  /** Fichier de chaque design (mode fichiers). */
  private readonly files = new Map<string, string>();
  private browser: IdbDesignStore | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  /** Dossier des designs ; null tant qu'ils sont dans le navigateur. */
  folder: string | null = null;
  ready: Promise<void>;
  onError: ((message: string) => void) | null = null;

  constructor() {
    this.ready = this.start();
  }

  list(): DesignSummary[] {
    if (this.browser) return this.browser.list();
    return sortSummaries([...this.cache.values()].map(summarize));
  }

  load(id: string): SavedDesign | null {
    if (this.browser) return this.browser.load(id);
    const design = this.cache.get(id);
    return design ? copyDesign(design) : null;
  }

  save(design: SavedDesign): void {
    if (this.browser) return this.browser.save(design);
    const copy = copyDesign(design);
    this.cache.set(copy.id, copy);
    const previous = this.files.get(copy.id);
    const target = this.fileFor(copy);
    this.files.set(copy.id, target);
    const text = JSON.stringify(copy);
    this.enqueue(`Enregistrement de « ${copy.nom} »`, async () => {
      if (previous && previous !== target) await call('POST', '/renommer', JSON.stringify({ de: previous, vers: target }));
      await call('PUT', `/design?fichier=${encodeURIComponent(target)}`, text);
    });
  }

  remove(id: string): void {
    if (this.browser) return this.browser.remove(id);
    const nom = this.cache.get(id)?.nom ?? id;
    const file = this.files.get(id);
    this.cache.delete(id);
    this.files.delete(id);
    if (file) this.enqueue(`Suppression de « ${nom} »`, () => call('DELETE', `/design?fichier=${encodeURIComponent(file)}`));
  }

  /** Relit le dossier (fichiers ajoutés ou changés à côté de Babiole). */
  async reload(): Promise<void> {
    if (this.browser) return;
    await this.queue;
    this.fill(await call('GET', '/'));
  }

  /** Change de dossier : les designs y sont recopiés (l'ancien dossier reste tel quel). */
  async moveTo(folder: string): Promise<void> {
    await this.queue;
    this.fill(await call('POST', '/reglages', JSON.stringify({ dossier: folder })));
  }

  /** Fenêtre Windows de choix du dossier ; rend le dossier choisi, ou null. */
  async chooseFolder(): Promise<string | null> {
    const answer = (await call('POST', '/choisir')) as { dossier: string | null };
    return answer.dossier;
  }

  openFolder(): void {
    void call('POST', '/ouvrir').catch(() => undefined);
  }

  private async start(): Promise<void> {
    let library: Library;
    try {
      library = await call('GET', '/');
    } catch {
      // Pas de serveur Babiole : les designs restent dans le navigateur.
      this.browser = new IdbDesignStore();
      this.browser.onError = (message) => this.onError?.(message);
      return this.browser.ready;
    }
    this.fill(library);
    if (!library.migre) {
      // Une seule fois : les designs du navigateur rejoignent le dossier.
      const old = new IdbDesignStore();
      await old.ready;
      for (const summary of old.list()) {
        const design = old.load(summary.id);
        if (design && !this.cache.has(design.id)) this.save(design);
      }
      await this.queue;
      await call('POST', '/reglages', JSON.stringify({ migre: true }));
    }
  }

  private fill(library: Library): void {
    this.folder = library.dossier;
    this.cache.clear();
    this.files.clear();
    for (const { fichier, contenu } of library.designs) {
      try {
        const design = JSON.parse(contenu) as unknown;
        if (!isSavedDesign(design)) continue;
        // Deux fichiers pour le même design (copie faite à la main) : le plus récent gagne.
        const known = this.cache.get(design.id);
        if (known && known.modifie >= design.modifie) continue;
        this.cache.set(design.id, design);
        this.files.set(design.id, fichier);
      } catch {
        /* fichier abîmé : ignoré */
      }
    }
  }

  /** Nom de fichier d'après le nom du design, sans prendre celui d'un autre design. */
  private fileFor(design: SavedDesign): string {
    const taken = new Set([...this.files].filter(([id]) => id !== design.id).map(([, file]) => file.toLowerCase()));
    const base = fileName(design.nom, 'babiole').replace(/\.babiole$/, '');
    let candidate = `${base}.babiole`;
    for (let n = 2; taken.has(candidate.toLowerCase()); n++) candidate = `${base} (${n}).babiole`;
    return candidate;
  }

  private enqueue(what: string, job: () => Promise<unknown>): void {
    this.queue = this.queue.then(job).catch((error: unknown) => this.onError?.(`${what} impossible : ${error instanceof Error ? error.message : String(error)}`));
  }
}

interface Library {
  dossier: string;
  migre: boolean;
  designs: { fichier: string; contenu: string }[];
}

async function call<T = Library>(method: string, path: string, body?: string): Promise<T> {
  const response = await fetch(`/__babiole/bibliotheque${path}`, { method, body, headers: body ? { 'Content-Type': 'application/json' } : undefined });
  const text = await response.text();
  let answer: unknown;
  try {
    answer = JSON.parse(text);
  } catch {
    throw new Error('serveur Babiole absent');
  }
  if (!response.ok) throw new Error((answer as { erreur?: string }).erreur ?? `erreur ${response.status}`);
  return answer as T;
}

/** Le dossier de designs si le serveur local répond, sinon le navigateur. */
export function createDesignStore(): DesignLibrary {
  return new DesignLibrary();
}

// --- IndexedDB ---

export type IdbStoreName = 'tinkercad' | 'vignettes' | 'designs';
let database: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('babiole', 2);
    request.onupgradeneeded = () => {
      for (const name of ['tinkercad', 'vignettes', 'designs']) {
        if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return database;
}

function done(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

export async function idbGet<T>(store: IdbStoreName, key: string): Promise<T | undefined> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const request = db.transaction(store).objectStore(store).get(key);
    request.onsuccess = () => resolve(request.result as T | undefined);
    request.onerror = () => reject(request.error);
  });
}

export async function idbAll<T>(store: IdbStoreName): Promise<T[]> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const request = db.transaction(store).objectStore(store).getAll();
    request.onsuccess = () => resolve(request.result as T[]);
    request.onerror = () => reject(request.error);
  });
}

export async function idbPut(store: IdbStoreName, key: string, value: unknown): Promise<void> {
  const db = await open();
  const transaction = db.transaction(store, 'readwrite');
  transaction.objectStore(store).put(value, key);
  return done(transaction);
}

export async function idbDelete(store: IdbStoreName, key: string): Promise<void> {
  const db = await open();
  const transaction = db.transaction(store, 'readwrite');
  transaction.objectStore(store).delete(key);
  return done(transaction);
}

/** Remplace tout le contenu d'un magasin en une seule transaction. */
export async function idbReplaceAll(store: IdbStoreName, entries: [string, unknown][]): Promise<void> {
  const db = await open();
  const transaction = db.transaction(store, 'readwrite');
  const objects = transaction.objectStore(store);
  objects.clear();
  for (const [key, value] of entries) objects.put(value, key);
  return done(transaction);
}
