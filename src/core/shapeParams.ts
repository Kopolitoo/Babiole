/**
 * Propriétés propres à chaque forme, comme le panneau « Forme » de Tinkercad : rayon et étapes
 * de la boîte, côtés, biseau et segments du cylindre, rayon supérieur du cône…
 * Valeurs en millimètres (rayons, biseau, épaisseur) ou en nombre (côtés, étapes, segments).
 */
import type { Shape, ShapeKind } from './document';
import { DEFAULT_MODULE, DEFAULT_THREAD, GEAR_MODULES, THREADS, standardDiameter } from './standards';
import { POLICES } from './text';
import { TUBE_SECTIONS, tubeSize } from './tubeCintre';
import { DEFAULT_HELIX_PROFILE, helixSection, helixSize } from './helix';
import type { Point2 } from './profile';

export type ParamKey = 'rayon' | 'etapes' | 'cotes' | 'biseau' | 'segments' | 'sommet' | 'epaisseur' | 'plat' | 'bords' | 'dents' | 'alesage' | 'module' | 'taille' | 'jeu' | 'qualite' | 'echellehaut' | 'echellebas' | 'torsion' | 'debut' | 'balayage' | 'bas' | 'police' | 'pas' | 'profondeur' | 'courbure' | 'angle' | 'entree' | 'sortie' | 'exterieur' | 'interieur' | 'tours' | 'rayonbas' | 'rayonhaut' | 'esquisse' | 'pointe' | 'pression' | 'largeurbase' | 'hauteurbase' | 'largeurcorps' | 'hauteurcorps' | 'largeursommet' | 'largeurespace' | 'evasement' | 'helicoidal' | 'hauteur';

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
  /** Liste de choix (normes) : la valeur est le rang dans la liste, affiché par son nom. */
  choices?: readonly string[];
  /** Choix montrés dans une liste déroulante (peu de choix : police du texte). */
  dropdown?: boolean;
}

const half = (shape: Pick<Shape, 'size'>) => Math.min(shape.size.x, shape.size.y) / 2;
const count = (key: ParamKey, label: string, value: number, min: number, max: number): ParamSpec => ({
  key, label, value, min, max: () => max, step: 1, bigStep: 10, unit: '',
});
const length = (key: ParamKey, label: string, max: ParamSpec['max']): ParamSpec => ({
  key, label, value: 0, min: 0, max, step: 0.5, bigStep: 2, unit: 'mm',
});

const choice = (key: ParamKey, label: string, choices: readonly string[], value: number): ParamSpec => ({
  ...count(key, label, value, 0, choices.length - 1),
  bigStep: 5,
  choices,
});

// Jusqu'à 128 côtés, comme les formes Tinkercad les plus fines.
const SIDES = (value: number) => count('cotes', 'Côtés', value, 3, 128);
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
  // Générateurs propres à Babiole, aux normes : le diamètre découle des propriétés (standards.ts),
  // seule la hauteur (épaisseur de la roue, longueur de la tige) est libre.
  engrenage: [
    choice('module', 'Module (norme)', GEAR_MODULES.map((m) => m.label), DEFAULT_MODULE),
    count('dents', 'Dents', 20, 6, 150),
    { ...length('alesage', 'Alésage (Ø trou)', (s) => half(s)), value: 5 },
  ],
  filetage: [
    choice('taille', 'Filetage (norme)', THREADS.map((t) => t.label), DEFAULT_THREAD),
    { ...length('jeu', 'Jeu au rayon (impression)', () => 0.5), step: 0.05, bigStep: 0.1 },
    // Jusqu'à 240 côtés pour un filet bien lisse.
    count('cotes', 'Côtés', 48, 3, 240),
  ],
  // Extrusion (comme « Extruder » de Tinkercad) : la hauteur est celle de la forme.
  extrusion: [
    count('qualite', 'Qualité (courbes)', 12, 1, 48),
    { ...count('echellehaut', 'Échelle supérieure (%)', 100, 0, 400), step: 5, bigStep: 25 },
    { ...count('echellebas', 'Échelle de base (%)', 100, 0, 400), step: 5, bigStep: 25 },
    { ...count('torsion', 'Torsion (°)', 0, -720, 720), step: 5, bigStep: 45 },
  ],
  // Pivot (comme « Faire pivoter » de Tinkercad) : profil tourné autour de l'axe vertical.
  pivot: [
    { ...count('debut', 'Début (°)', 0, 0, 360), step: 5, bigStep: 45 },
    { ...count('balayage', 'Balayage (°)', 360, 1, 360), step: 5, bigStep: 45 },
    count('cotes', 'Côtés', 32, 3, 128),
    count('qualite', 'Qualité (courbes)', 12, 1, 48),
  ],
  // Générateurs repris de Tinkercad, mêmes réglages que dans Tinkercad. Engrenage à dents rondes :
  // le diamètre découle du pas et des dents ; la hauteur est libre.
  engrenagetc: [
    { ...length('pas', 'Pas (largeur de dent)', () => 20), value: 2, min: 0.5, step: 0.5, bigStep: 2 },
    count('dents', 'Dents', 20, 4, 200),
    { ...length('jeu', 'Jeu', () => 0.5), value: 0.01, step: 0.01, bigStep: 0.1 },
    length('alesage', 'Alésage (Ø trou)', (s) => Math.max(0, s.size.x - 2)),
  ],
  // Tige filetée libre (filet à droite, profil à plats) : diamètre et longueur libres.
  filetagetc: [
    { ...length('pas', 'Pas', (s) => Math.max(0.5, s.size.z)), value: 2, min: 0.2, step: 0.25, bigStep: 1 },
    // 100 % = 0,866 × pas (filet triangulaire plein) ; au-delà pour un filet étiré en hauteur.
    { ...count('profondeur', 'Profondeur du filet (%)', 100, 10, 400), step: 5, bigStep: 25 },
    count('cotes', 'Côtés', 30, 8, 240),
  ],
  // Tube cintré : la hauteur de la pièce est le côté (ou diamètre) de la section ; longueur et
  // largeur découlent des réglages. Paroi : épaisseur autour du trou (pleine à la demi-hauteur).
  tubecintre: [
    { ...length('courbure', 'Diamètre du coude', () => 1000), value: 20 },
    { ...count('angle', 'Angle (°)', 90, 1, 180), step: 5, bigStep: 45 },
    { ...length('entree', 'Longueur d\'entrée', () => 1000), value: 10 },
    { ...length('sortie', 'Longueur de sortie', () => 1000), value: 10 },
    { ...length('epaisseur', 'Paroi', (s) => s.size.z / 2), value: 2 },
    { ...choice('exterieur', 'Section extérieure', TUBE_SECTIONS, 0), dropdown: true },
    { ...choice('interieur', 'Section du trou', TUBE_SECTIONS, 0), dropdown: true },
  ],
  // Tube conique : diamètres de base et du haut (la longueur et la largeur suivent le plus
  // grand), paroi mesurée à l'horizontale ; plein si la paroi atteint le rayon.
  tubeconique: [
    { ...length('bas', 'Diamètre de base', () => 1000), value: 10, min: 0.1 },
    { ...length('sommet', 'Diamètre du haut', () => 1000), value: 8, min: 0 },
    { ...length('epaisseur', 'Paroi', (s) => s.size.x / 2), value: 1.2, step: 0.1, bigStep: 1 },
    count('cotes', 'Côtés', 72, 3, 128),
  ],
  // Hélice (« Helix » de Tinkercad) : section dessinée (touche K), balayée en hélice. Toutes les
  // dimensions découlent des réglages.
  helice: [
    count('tours', 'Nombre d\'enroulements', 2, 1, 100),
    { ...length('rayonbas', 'Rayon inférieur', () => 500), value: 10 },
    { ...length('rayonhaut', 'Rayon supérieur', () => 500), value: 2 },
    { ...length('pas', 'Séparation (montée par tour)', () => 500), value: 5 },
    { ...length('esquisse', 'Diamètre de l\'esquisse', () => 500), value: 3, min: 0.1, step: 0.1, bigStep: 1 },
    // Échelle de la section à la fin (100 % : inchangée ; moins : corne en pointe).
    { ...count('pointe', 'Section à la fin (%)', 100, 0, 400), step: 5, bigStep: 25 },
    count('cotes', 'Côtés par tour', 48, 6, 240),
    count('qualite', 'Qualité (courbes)', 12, 1, 48),
  ],
  // Engrenage conique (« cone metric gear » de Tinkercad) : module libre, angle de pression
  // (« angle de pas » dans Tinkercad), angle du cône et largeur de denture (« hauteur »).
  engrenageconique: [
    { ...length('module', 'Module', () => 10), value: 1, min: 0.1, step: 0.1, bigStep: 0.5 },
    count('dents', 'Nombre de dents', 18, 6, 150),
    count('pression', 'Angle de pression (°)', 20, 10, 30),
    { ...count('angle', 'Angle du cône (°)', 50, 5, 85), step: 1, bigStep: 5 },
    { ...length('epaisseur', 'Largeur des dents (hauteur Tinkercad)', () => 50), value: 3 },
  ],
  // Engrenage couronne (« ProGear » de Tinkercad) : profil de dent en deux étages (base et
  // corps, puis sommet), évasé vers le haut (angle de biseau) et tourné en montant (angle
  // hélicoïdal). Construit à la hauteur réglée, puis mis à la taille de la forme.
  engrenagecouronne: [
    { ...length('hauteur', 'Hauteur (réglage)', () => 100), value: 5, min: 0.5 },
    count('dents', 'Dents', 33, 6, 200),
    { ...length('largeurbase', 'Largeur de la base de la dent', () => 20), value: 2, min: 0.1 },
    { ...length('hauteurbase', 'Hauteur de la base de la dent', () => 20), value: 1 },
    { ...length('largeurcorps', 'Largeur principale de la dent', () => 20), value: 1, min: 0.1 },
    { ...length('hauteurcorps', 'Hauteur principale de la dent', () => 20), value: 2 },
    { ...length('largeursommet', 'Largeur du sommet de la dent', () => 20), value: 1 },
    { ...length('largeurespace', 'Largeur de l\'espace entre les dents', () => 20), value: 1 },
    { ...count('evasement', 'Angle de biseau (°)', 36, 0, 80), step: 1, bigStep: 5 },
    { ...count('helicoidal', 'Angle hélicoïdal (°)', 5, -60, 60), step: 1, bigStep: 5 },
  ],
  // Banane (« New banana » de Tinkercad) : ellipsoïde courbé ; courbure en degrés (l'angle de
  // l'arc), négative vers l'arrière.
  banane: [
    { ...count('courbure', 'Courbure (°)', -86, -180, 180), step: 5, bigStep: 15 },
    count('etapes', 'Étapes', 24, 6, 64),
  ],
  // Texte : police (celles de Tinkercad) ; le texte écrit se change par son champ (touche K).
  // Biseau : pente du bord des lettres, en mm (au plus 1,5 mm, au-delà les traits fins se
  // chevauchent ; et au plus la moitié de l'épaisseur).
  texte: [
    { ...choice('police', 'Police', POLICES.map((p) => p.nom), 0), dropdown: true },
    { ...length('biseau', 'Biseau', (s) => Math.min(1.5, s.size.z / 2)), step: 0.1, bigStep: 0.5 },
    count('segments', 'Segments', 1, 1, 10),
  ],
  cylindre: [SIDES(48), BEVEL, BEVEL_SEGMENTS],
  // Cône : rayon de base (par défaut, la moitié de la largeur) et rayon supérieur, comme Tinkercad
  // (un cône peut s'évaser vers le haut : base plus petite que le sommet).
  cone: [
    // Rayons comptés sur la largeur (x), le cône étant ensuite étiré en y.
    { ...length('bas', 'Rayon de base', (s) => s.size.x / 2), value: 1e6 },
    length('sommet', 'Rayon supérieur', (s) => s.size.x / 2),
    SIDES(48),
  ],
  prisme: [SIDES(6), BEVEL, BEVEL_SEGMENTS],
  sphere: [count('etapes', 'Étapes', 24, 4, 64)],
  // Paraboloïde : étapes en hauteur (24 comme Tinkercad) ; côtés autour de l'axe.
  paraboloide: [count('etapes', 'Étapes', 24, 2, 64), SIDES(48)],
  // Tore : côtés autour de l'anneau, étapes autour de la section du tube ; « à plat » (1) tourne
  // la section pour qu'une face soit posée sur le plan (écrou à section carrée…).
  tore: [SIDES(48), count('etapes', 'Étapes', 24, 3, 64), count('plat', 'À plat (0 non, 1 oui)', 0, 0, 1)],
  tube: [{ ...length('epaisseur', 'Épaisseur', (s) => half(s)), value: 2 }, SIDES(48)],
};

/** Mots dits pour chaque propriété (déjà normalisés). */
export const PARAM_WORDS: Record<string, ParamKey> = {
  rayon: 'rayon',
  arrondi: 'rayon',
  etapes: 'etapes',
  dents: 'dents',
  alesage: 'alesage',
  module: 'module',
  taille: 'taille',
  norme: 'taille',
  filet: 'taille',
  jeu: 'jeu',
  qualite: 'qualite',
  echelle: 'echellehaut',
  haut: 'echellehaut',
  base: 'echellebas',
  torsion: 'torsion',
  debut: 'debut',
  commencer: 'debut',
  balayage: 'balayage',
  sweep: 'balayage',
  cotes: 'cotes',
  faces: 'cotes',
  biseau: 'biseau',
  chanfrein: 'biseau',
  segments: 'segments',
  sommet: 'sommet',
  bas: 'bas',
  inferieur: 'bas',
  superieur: 'sommet',
  epaisseur: 'epaisseur',
  paroi: 'epaisseur',
  plat: 'plat',
  bords: 'bords',
  bord: 'bords',
  section: 'plat',
  police: 'police',
  pas: 'pas',
  profondeur: 'profondeur',
  fonte: 'police',
  courbure: 'courbure',
  angle: 'angle',
  entree: 'entree',
  sortie: 'sortie',
  exterieur: 'exterieur',
  interieur: 'interieur',
  trou: 'interieur',
  tours: 'tours',
  enroulements: 'tours',
  spires: 'tours',
  separation: 'pas',
  esquisse: 'esquisse',
  pointe: 'pointe',
  pression: 'pression',
  evasement: 'evasement',
  helicoidal: 'helicoidal',
  courbe: 'courbure',
  caracteres: 'police',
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
    // Valeur par défaut, ramenée dans ses bornes (le rayon de base vaut la demi-largeur).
    if (value !== clampParam(spec, shape, spec.value)) out[spec.key] = value;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * Forme ramenée à sa norme : diamètre (longueur et largeur) d'un engrenage ou d'une tige
 * filetée, calculé d'après ses propriétés. Les autres formes sont rendues telles quelles.
 */
export function withStandardSize<T extends Pick<Shape, 'kind' | 'size' | 'parametres'>>(shape: T): T {
  if (shape.kind === 'helice') {
    const value = (key: ParamKey) => paramValue(shape, key);
    const profil = (shape as { profil?: Point2[] }).profil ?? DEFAULT_HELIX_PROFILE;
    const size = helixSize(helixOf(shape), helixSection(profil, value('esquisse'), value('qualite')));
    if (shape.size.x === size.x && shape.size.y === size.y && shape.size.z === size.z) return shape;
    return { ...shape, size };
  }
  if (shape.kind === 'tubecintre') {
    const value = (key: ParamKey) => paramValue(shape, key);
    const { x, y } = tubeSize({ hauteur: shape.size.z, courbure: value('courbure'), angle: value('angle'), entree: value('entree'), sortie: value('sortie') });
    if (shape.size.x === x && shape.size.y === y) return shape;
    return { ...shape, size: { ...shape.size, x, y } };
  }
  const diameter = standardDiameter(shape.kind, shape.parametres, (key) => paramValue(shape, key));
  if (diameter === null || (shape.size.x === diameter && shape.size.y === diameter)) return shape;
  return { ...shape, size: { ...shape.size, x: diameter, y: diameter } };
}

/** Texte d'une valeur de propriété : nom du choix, ou nombre avec virgule. */
export function paramText(spec: ParamSpec, value: number): string {
  return spec.choices ? (spec.choices[value] ?? String(value)) : String(value).replace('.', ',');
}

/** Réglages d'une hélice. */
export function helixOf(shape: Pick<Shape, 'kind' | 'size' | 'parametres'>) {
  const value = (key: ParamKey) => paramValue(shape, key);
  return { tours: value('tours'), rayonBas: value('rayonbas'), rayonHaut: value('rayonhaut'), pas: value('pas'), esquisse: value('esquisse'), pointe: value('pointe') / 100 };
}
