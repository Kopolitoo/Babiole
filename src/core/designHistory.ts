/**
 * Historique enregistré avec un design : les 100 dernières modifications, pour pouvoir
 * encore « annuler » après avoir rouvert le design. Chaque étape ne garde que les formes
 * qui ont changé, et les maillages (gros) ne sont écrits qu'une fois.
 */
import { cloneShape, type SceneDocument, type Shape } from './document';
import type { Command } from './history';

export const HISTORY_LIMIT = 100;

export interface SavedHistory {
  /** Scène avant la première étape. */
  base: Shape[];
  etapes: { label: string; changees: Shape[]; ordre: number[] }[];
  /** Maillages partagés : une forme y renvoie par « #n ». */
  maillages: string[];
}

/** États successifs : la scène avant chaque étape, puis la scène actuelle. */
export function encodeHistory(steps: readonly { label: string; before: Shape[] }[], current: readonly Shape[]): SavedHistory | undefined {
  if (steps.length === 0) return undefined;
  const pool = new Map<string, number>();
  const maillages: string[] = [];
  const intern = (shape: Shape): Shape => {
    const copy = cloneShape(shape);
    if (copy.maillage !== undefined) {
      let index = pool.get(copy.maillage);
      if (index === undefined) {
        index = maillages.length;
        maillages.push(copy.maillage);
        pool.set(copy.maillage, index);
      }
      copy.maillage = `#${index}`;
    }
    if (copy.enfants) copy.enfants = copy.enfants.map(intern);
    return copy;
  };
  const states = [...steps.map((s) => s.before), current];
  const etapes = steps.map((step, i) => {
    const before = new Map(states[i].map((s) => [s.id, shapeKey(s)]));
    const after = states[i + 1];
    return {
      label: step.label,
      changees: after.filter((s) => before.get(s.id) !== shapeKey(s)).map(intern),
      ordre: after.map((s) => s.id),
    };
  });
  return { base: states[0].map(intern), etapes, maillages };
}

/** Rend les états (du plus ancien à l'actuel) et le libellé de chaque étape. */
export function decodeHistory(saved: SavedHistory): { states: Shape[][]; labels: string[] } {
  const resolve = (shape: Shape): Shape => {
    const copy = cloneShape(shape);
    const ref = /^#(\d+)$/.exec(copy.maillage ?? '');
    if (ref) copy.maillage = saved.maillages[Number(ref[1])] ?? '';
    if (copy.enfants) copy.enfants = copy.enfants.map(resolve);
    return copy;
  };
  const states: Shape[][] = [saved.base.map(resolve)];
  for (const etape of saved.etapes) {
    const previous = new Map(states[states.length - 1].map((s) => [s.id, s]));
    const changed = new Map(etape.changees.map((s) => [s.id, resolve(s)]));
    states.push(etape.ordre.map((id) => changed.get(id) ?? previous.get(id)!).filter(Boolean));
  }
  return { states, labels: saved.etapes.map((e) => e.label) };
}

/** Empreinte d'une forme, pour savoir si elle a changé (un maillage compte par sa taille et ses bouts). */
export function shapeKey(shape: Shape): string {
  return JSON.stringify(shape, (key, value: unknown) =>
    key === 'maillage' && typeof value === 'string' ? `${value.length}:${value.slice(0, 48)}${value.slice(-48)}` : value,
  );
}

/** Étape rechargée : remplace toute la scène par l'état d'après (ou d'avant pour « annuler »). */
export class SnapshotStep implements Command {
  constructor(
    readonly label: string,
    private readonly before: readonly Shape[],
    private readonly after: readonly Shape[],
  ) {}

  apply(doc: SceneDocument): void {
    replaceAll(doc, this.after);
  }

  revert(doc: SceneDocument): void {
    replaceAll(doc, this.before);
  }
}

function replaceAll(doc: SceneDocument, shapes: readonly Shape[]): void {
  for (const shape of doc.all()) doc.remove(shape.id);
  for (const shape of shapes) doc.insert(shape);
}
