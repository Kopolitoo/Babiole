/**
 * Propriétés propres à chaque forme, comme le panneau « Forme » de Tinkercad : rayon et étapes
 * de la boîte, côtés, biseau et segments du cylindre, rayon supérieur du cône…
 * Valeurs en millimètres (rayons, biseau, épaisseur) ou en nombre (côtés, étapes, segments).
 */
import type { Shape, ShapeKind } from './document';

export type ParamKey = 'rayon' | 'etapes' | 'cotes' | 'biseau' | 'segments' | 'sommet' | 'epaisseur' | 'plat' | 'bords';

export interface ParamSpec {
  key: ParamKey;
  /** Nom affiché. */
  label: string;
  /** Valeur par défaut : celle qui donne la forme habituelle. */
  value: number;
  min: number;
  /** Maximum, qui peut dépendre de la taille de la forme (un rayon ne dépasse pas la moitié). */
  max: (shape: Pick<Shape, 'size'>) => number;
  /** Pas des boutons −1 / +1 et −10 / +10 (pour les millimètres : 0,5 et 2). */
  step: number;
  bigStep: number;
  unit: 'mm' | '';
}

const half = (shape: Pick<Shape, 'size'>) => Math.min(shape.size.x, shape.size.y) / 2;
const count = (key: ParamKey, label: string, value: number, min: number, max: number): ParamSpec => ({
  key, label, value, min, max: () => max, step: 1, bigStep: 10, unit: '',
});
const length = (key: ParamKey, label: string, max: ParamSpec['max']): ParamSpec => ({
  key, label, value: 0, min: 0, max, step: 0.5, bigStep: 2, unit: 'mm',
});

const SIDES = (value: number) => count('cotes', 'Côtés', value, 3, 64);
const BEVEL = length('biseau', 'Biseau', (s) => Math.min(half(s), s.size.z / 2));
const BEVEL_SEGMENTS = count('segments', 'Segments', 1, 1, 10);

export const SHAPE_PARAMS: Partial<Record<ShapeKind, ParamSpec[]>> = {
  boite: [length('rayon', 'Rayon', (s) => Math.min(s.size.x, s.size.y, s.size.z) / 2), count('etapes', 'Étapes', 10, 1, 20)],
  // Boîte arrondie (propre à Babiole, la boîte classique restant celle de Tinkercad) : « Rayon »
  // arrondit les arêtes verticales (coins vus de dessus), « Bords » celles du haut et du bas.
  boitearrondie: [
    { ...length('rayon', 'Rayon (arêtes verticales)', (s) => half(s)), value: 4 },
    { ...length('bords', 'Bords (haut et bas)', (s) => Math.min(s.size.x, s.size.y, s.size.z) / 2), value: 2 },
    count('etapes', 'Étapes', 8, 1, 20),
  ],
  cylindre: [SIDES(48), BEVEL, BEVEL_SEGMENTS],
  cone: [length('sommet', 'Rayon supérieur', (s) => half(s)), SIDES(48)],
  prisme: [SIDES(6), BEVEL, BEVEL_SEGMENTS],
  sphere: [count('etapes', 'Étapes', 24, 4, 48)],
  // Tore : côtés autour de l'anneau, étapes autour de la section du tube ; « à plat » (1) tourne
  // la section pour qu'une face soit posée sur le plan (écrou à section carrée…).
  tore: [SIDES(48), count('etapes', 'Étapes', 24, 3, 48), count('plat', 'À plat (0 non, 1 oui)', 0, 0, 1)],
  tube: [{ ...length('epaisseur', 'Épaisseur', (s) => half(s)), value: 2 }, SIDES(48)],
};

/** Mots dits pour chaque propriété (déjà normalisés). */
export const PARAM_WORDS: Record<string, ParamKey> = {
  rayon: 'rayon',
  arrondi: 'rayon',
  etapes: 'etapes',
  pas: 'etapes',
  cotes: 'cotes',
  faces: 'cotes',
  biseau: 'biseau',
  chanfrein: 'biseau',
  segments: 'segments',
  sommet: 'sommet',
  superieur: 'sommet',
  epaisseur: 'epaisseur',
  paroi: 'epaisseur',
  plat: 'plat',
  bords: 'bords',
  bord: 'bords',
  section: 'plat',
};

export function paramsOf(kind: ShapeKind): ParamSpec[] {
  return SHAPE_PARAMS[kind] ?? [];
}

/** Valeur d'une propriété : réglée sur la forme, sinon celle par défaut, dans ses bornes. */
export function paramValue(shape: Pick<Shape, 'kind' | 'size' | 'parametres'>, key: ParamKey): number {
  const spec = paramsOf(shape.kind).find((p) => p.key === key);
  if (!spec) return 0;
  return clampParam(spec, shape, shape.parametres?.[key] ?? spec.value);
}

export function clampParam(spec: ParamSpec, shape: Pick<Shape, 'size'>, value: number): number {
  const max = Math.max(spec.min, spec.max(shape));
  const bounded = Math.min(max, Math.max(spec.min, value));
  return spec.unit === '' ? Math.round(bounded) : Math.round(bounded * 100) / 100;
}

/**
 * Propriétés réglées (différentes du défaut) d'une forme, ou undefined si elle a son aspect
 * habituel : la géométrie habituelle reste alors celle de la bibliothèque.
 */
export function customParams(shape: Pick<Shape, 'kind' | 'size' | 'parametres'>): Partial<Record<ParamKey, number>> | undefined {
  const out: Partial<Record<ParamKey, number>> = {};
  for (const spec of paramsOf(shape.kind)) {
    const value = paramValue(shape, spec.key);
    if (value !== spec.value) out[spec.key] = value;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}
