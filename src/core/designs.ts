/**
 * Designs Babiole enregistrés : format, stockage et page de parcours.
 * Sans DOM : le stockage réel (navigateur) est fourni par l'interface.
 */
import { cloneShape, type Shape } from './document';
import type { SavedHistory } from './designHistory';

export interface SavedDesign {
  format: 'babiole-design';
  version: 1;
  /** Image PNG (data URL) du design, pour la vignette de l'Explorateur Windows (fichier .babiole). */
  apercu?: string;
  id: string;
  nom: string;
  /** Date ISO de la dernière modification. */
  modifie: string;
  formes: Shape[];
  /** Les dernières modifications, pour « annuler » après réouverture (voir designHistory.ts). */
  historique?: SavedHistory;
}

export interface DesignSummary {
  id: string;
  nom: string;
  modifie: string;
  nombre: number;
}

export interface DesignStore {
  /** Les designs, du plus récent au plus ancien. */
  list(): DesignSummary[];
  load(id: string): SavedDesign | null;
  save(design: SavedDesign): void;
  /** Efface un design (après double confirmation). */
  remove(id: string): void;
}

/** Stockage en mémoire : pour les tests, ou quand le navigateur refuse de stocker. */
export class MemoryDesignStore implements DesignStore {
  private readonly designs = new Map<string, SavedDesign>();

  list(): DesignSummary[] {
    return sortSummaries([...this.designs.values()].map(summarize));
  }

  load(id: string): SavedDesign | null {
    const design = this.designs.get(id);
    return design ? copyDesign(design) : null;
  }

  save(design: SavedDesign): void {
    this.designs.set(design.id, copyDesign(design));
  }

  remove(id: string): void {
    this.designs.delete(id);
  }
}

export function summarize(design: SavedDesign): DesignSummary {
  return { id: design.id, nom: design.nom, modifie: design.modifie, nombre: design.formes.length };
}

export function sortSummaries(list: DesignSummary[]): DesignSummary[] {
  return list.sort((a, b) => b.modifie.localeCompare(a.modifie));
}

export function copyDesign(design: SavedDesign): SavedDesign {
  return { ...design, formes: design.formes.map(cloneShape) };
}

/** Vérifie qu'un objet lu (stockage, fichier) est bien un design Babiole. */
export function isSavedDesign(value: unknown): value is SavedDesign {
  const v = value as SavedDesign | null;
  return !!v && v.format === 'babiole-design' && typeof v.id === 'string' && typeof v.nom === 'string' && Array.isArray(v.formes);
}

export function newDesignId(): string {
  return `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/** Onglets de la page des designs. */
export type DesignsTab = 'babiole' | 'tinkercad';

/** Commandes de la page des designs. */
export type PageOp =
  | { kind: 'open'; tab?: DesignsTab }
  | { kind: 'close' }
  | { kind: 'next' }
  | { kind: 'previous' }
  | { kind: 'search'; query: string }
  | { kind: 'pick'; number: number }
  /** Demande la suppression du design numéro n (Mes designs), confirmée deux fois. */
  | { kind: 'delete'; number: number }
  /** Dossier des designs sur le disque : l'ouvrir dans l'Explorateur, ou en choisir un autre. */
  | { kind: 'folder'; op: 'open' | 'change' };
