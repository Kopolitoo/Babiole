/**
 * Stockage dans le navigateur : designs Babiole, sauvegarde Tinkercad importée et vignettes,
 * dans IndexedDB qui accepte de gros volumes (les objets importés sont des maillages).
 * Les premiers designs, enregistrés dans localStorage, y sont recopiés au démarrage.
 * Tout reste sur l'ordinateur ; rien ne part sur Internet.
 */
import { MemoryDesignStore, copyDesign, isSavedDesign, sortSummaries, summarize, type DesignStore, type DesignSummary, type SavedDesign } from '../core/designs';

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

/** IndexedDB, sinon localStorage, sinon la mémoire (navigation privée). */
export function createDesignStore(): DesignStore & { ready?: Promise<void>; onError?: ((message: string) => void) | null } {
  if (typeof indexedDB !== 'undefined') return new IdbDesignStore();
  try {
    const store = new LocalDesignStore();
    store.list();
    localStorage.setItem('babiole.test', '1');
    localStorage.removeItem('babiole.test');
    return store;
  } catch {
    return new MemoryDesignStore();
  }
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
