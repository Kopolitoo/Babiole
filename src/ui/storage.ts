/**
 * Stockage dans le navigateur : designs Babiole (localStorage), sauvegarde Tinkercad
 * importée et vignettes (IndexedDB, qui accepte de gros fichiers).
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

  private read(): Record<string, SavedDesign> {
    const parsed = JSON.parse(localStorage.getItem(DESIGNS_KEY) ?? '{}') as Record<string, unknown>;
    return Object.fromEntries(Object.entries(parsed).filter(([, d]) => isSavedDesign(d))) as Record<string, SavedDesign>;
  }
}

/** localStorage peut être refusé (navigation privée) : on garde alors les designs en mémoire. */
export function createDesignStore(): DesignStore {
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

export type IdbStoreName = 'tinkercad' | 'vignettes';
let database: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('babiole', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('tinkercad');
      request.result.createObjectStore('vignettes');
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

export async function idbPut(store: IdbStoreName, key: string, value: unknown): Promise<void> {
  const db = await open();
  const transaction = db.transaction(store, 'readwrite');
  transaction.objectStore(store).put(value, key);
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
