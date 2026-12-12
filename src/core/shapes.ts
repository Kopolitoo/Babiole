/**
 * Catalogue des formes de base : nom affiché, mots reconnus à la voix,
 * taille et couleur par défaut, et géométrie Tinkercad équivalente
 * (dessinée par la vue, ce fichier ne dépend pas de Three.js).
 */
import type { ShapeKind, Vec3 } from './document';
import { DEFAULT_TEXT, textNaturalSize } from './text';

export interface ShapeSpec {
  kind: ShapeKind;
  /** Nom affiché et lu, avec accents. */
  name: string;
  /** Phrase envoyée par la tuile de la bibliothèque. */
  phrase: string;
  size: Vec3;
  color: string;
  /**
   * Comment se lisent deux nombres : « boîte 30 20 » = longueur et largeur,
   * « cylindre 10 30 » = diamètre et hauteur. Une sphère n'accepte qu'un nombre.
   */
  dims: 'boite' | 'rond' | 'sphere';
  /** Forme Tinkercad (identifiant de générateur) et réglages, pour la géométrie. */
  preset: { id: string; params: Record<string, number> };
  /** Groupe de la bibliothèque : formes de base (absent), générateurs Babiole ou repris de Tinkercad. */
  rangee?: 'babiole' | 'tinkercad';
}

export const SHAPES: readonly ShapeSpec[] = [
  { kind: 'boite', name: 'boîte', phrase: 'cube', size: v(20, 20, 20), color: '#e8553e', dims: 'boite', preset: { id: 'box', params: {} } },
  { kind: 'boitearrondie', name: 'boîte arrondie', phrase: 'boîte-arrondie', size: v(20, 20, 20), color: '#e0794a', dims: 'boite', preset: { id: 'box', params: {} } , rangee: 'babiole' },
  { kind: 'engrenage', name: 'engrenage', phrase: 'engrenage', size: v(40, 40, 6), color: '#7d8a99', dims: 'rond', preset: { id: 'cylinder', params: {} } , rangee: 'babiole' },
  { kind: 'filetage', name: 'tige filetée', phrase: 'filetage', size: v(10, 10, 30), color: '#a3925a', dims: 'rond', preset: { id: 'cylinder', params: {} } , rangee: 'babiole' },
  { kind: 'extrusion', name: 'extrusion', phrase: 'extrusion', size: v(20, 20, 10), color: '#4f9a6b', dims: 'boite', preset: { id: 'box', params: {} } },
  { kind: 'pivot', name: 'pivot', phrase: 'pivot', size: v(28, 28, 25), color: '#c0607e', dims: 'rond', preset: { id: 'cylinder', params: {} } },
  { kind: 'texte', name: 'texte', phrase: 'texte', size: textSize(), color: '#d4483b', dims: 'boite', preset: { id: 'text', params: {} } },
  { kind: 'engrenagetc', name: 'engrenage à dents rondes', phrase: 'engrenage-rond', size: v(27.444, 27.444, 20), color: '#8a97a6', dims: 'rond', preset: { id: 'cylinder', params: {} }, rangee: 'tinkercad' },
  { kind: 'filetagetc', name: 'tige filetée libre', phrase: 'filetage-libre', size: v(14, 14, 21.5), color: '#b09a5e', dims: 'rond', preset: { id: 'cylinder', params: {} }, rangee: 'tinkercad' },
  { kind: 'tubecintre', name: 'tube cintré', phrase: 'tube-cintré', size: v(30, 30, 10), color: '#c9703c', dims: 'boite', preset: { id: 'box', params: {} }, rangee: 'tinkercad' },
  { kind: 'tubeconique', name: 'tube conique', phrase: 'tube-conique', size: v(10, 10, 20), color: '#5a8fc2', dims: 'rond', preset: { id: 'cylinder', params: {} }, rangee: 'tinkercad' },
  { kind: 'helice', name: 'hélice', phrase: 'hélice', size: v(21.016, 19.033, 13), color: '#6c6f78', dims: 'boite', preset: { id: 'box', params: {} }, rangee: 'tinkercad' },
  { kind: 'engrenageconique', name: 'engrenage conique', phrase: 'engrenage-conique', size: v(20, 20, 5), color: '#e2363f', dims: 'rond', preset: { id: 'cylinder', params: {} }, rangee: 'tinkercad' },
  { kind: 'engrenagecouronne', name: 'engrenage couronne', phrase: 'engrenage-couronne', size: v(44.78, 44.78, 5), color: '#d9343c', dims: 'rond', preset: { id: 'cylinder', params: {} }, rangee: 'tinkercad' },
  { kind: 'banane', name: 'banane', phrase: 'banane', size: v(40, 13.494, 10), color: '#f2892b', dims: 'boite', preset: { id: 'box', params: {} }, rangee: 'tinkercad' },
  { kind: 'cylindre', name: 'cylindre', phrase: 'cylindre', size: v(20, 20, 20), color: '#f2a33a', dims: 'rond', preset: { id: 'cylinder', params: { radialSegments: 48 } } },
  { kind: 'sphere', name: 'sphère', phrase: 'sphère', size: v(20, 20, 20), color: '#2f9bd8', dims: 'sphere', preset: { id: 'sphere', params: { verticalSegments: 24 } } },
  { kind: 'cone', name: 'cône', phrase: 'cône', size: v(20, 20, 20), color: '#8b55c9', dims: 'rond', preset: { id: 'cone', params: { radialSegments: 48 } } },
  { kind: 'pyramide', name: 'pyramide', phrase: 'pyramide', size: v(20, 20, 20), color: '#f0c419', dims: 'boite', preset: { id: 'pyramid', params: {} } },
  { kind: 'toit', name: 'toit', phrase: 'toit', size: v(20, 20, 10), color: '#3a9d4f', dims: 'boite', preset: { id: 'roof', params: {} } },
  { kind: 'coin', name: 'coin', phrase: 'coin', size: v(20, 20, 20), color: '#2c7f9e', dims: 'boite', preset: { id: 'wedge', params: {} } },
  { kind: 'demicylindre', name: 'demi-cylindre', phrase: 'demi-cylindre', size: v(20, 20, 10), color: '#56b9c9', dims: 'boite', preset: { id: 'halfCylinder', params: {} } },
  { kind: 'demisphere', name: 'demi-sphère', phrase: 'demi-sphère', size: v(20, 20, 10), color: '#d6398f', dims: 'rond', preset: { id: 'halfSphere', params: {} } },
  { kind: 'tore', name: 'tore', phrase: 'tore', size: v(20, 20, 5), color: '#1b8fc4', dims: 'rond', preset: { id: 'torus', params: {} } },
  { kind: 'tube', name: 'tube', phrase: 'tube', size: v(20, 20, 20), color: '#e07b28', dims: 'rond', preset: { id: 'tube2', params: { segments: 48 } } },
  { kind: 'paraboloide', name: 'paraboloïde', phrase: 'paraboloïde', size: v(20, 20, 20), color: '#9aa3ad', dims: 'rond', preset: { id: 'paraboloid', params: {} } },
  { kind: 'prisme', name: 'prisme hexagonal', phrase: 'prisme', size: v(20, 20, 20), color: '#2f5fb3', dims: 'rond', preset: { id: 'polygon', params: { radialSegments: 6 } } },
];

const BY_KIND = new Map(SHAPES.map((s) => [s.kind, s]));

export function shapeSpec(kind: ShapeKind): ShapeSpec {
  return BY_KIND.get(kind)!;
}

/** Mots dits pour créer une forme (déjà normalisés : sans accents ni traits d'union). */
export const SHAPE_WORDS: Record<string, ShapeKind> = {
  cube: 'boite',
  boite: 'boite',
  pave: 'boite',
  bloc: 'boite',
  boitearrondie: 'boitearrondie',
  engrenage: 'engrenage',
  extrusion: 'extrusion',
  pivot: 'pivot',
  texte: 'texte',
  engrenagerond: 'engrenagetc',
  filetagelibre: 'filetagetc',
  vislibre: 'filetagetc',
  tubecintre: 'tubecintre',
  coude: 'tubecintre',
  tubeconique: 'tubeconique',
  oeuf: 'paraboloide',
  helice: 'helice',
  engrenageconique: 'engrenageconique',
  engrenagecouronne: 'engrenagecouronne',
  couronne: 'engrenagecouronne',
  banane: 'banane',
  helix: 'helice',
  spirale: 'helice',
  lettres: 'texte',
  inscription: 'texte',
  revolution: 'pivot',
  roue: 'engrenage',
  pignon: 'engrenage',
  filetage: 'filetage',
  vis: 'filetage',
  tige: 'filetage',
  pavearrondi: 'boitearrondie',
  cylindre: 'cylindre',
  sphere: 'sphere',
  boule: 'sphere',
  balle: 'sphere',
  cone: 'cone',
  pyramide: 'pyramide',
  toit: 'toit',
  coin: 'coin',
  rampe: 'coin',
  demicylindre: 'demicylindre',
  demisphere: 'demisphere',
  dome: 'demisphere',
  tore: 'tore',
  anneau: 'tore',
  donut: 'tore',
  tube: 'tube',
  paraboloide: 'paraboloide',
  prisme: 'prisme',
  hexagone: 'prisme',
};

/**
 * Taille d'une nouvelle forme d'après les nombres dits, ou null s'il y en a trop.
 * Un seul nombre agrandit la forme par défaut en gardant ses proportions.
 */
export function sizeFromDims(kind: ShapeKind, dims: number[]): Vec3 | null {
  const spec = shapeSpec(kind);
  const base = spec.size;
  const [a, b, c] = dims;
  if (dims.length === 0) return { ...base };
  if (dims.length === 1) {
    const k = a / base.x;
    return { x: a, y: round(base.y * k), z: round(base.z * k) };
  }
  if (spec.dims === 'sphere') return null;
  if (spec.dims === 'rond') return dims.length === 2 ? { x: a, y: a, z: b } : null;
  // « boîte 30 20 » : la hauteur reste celle par défaut.
  return dims.length <= 3 ? { x: a, y: b, z: c ?? base.z } : null;
}

/** Texte neuf : « Texte » à sa taille naturelle (capitales de 19,84 mm), 10 mm d'épaisseur. */
function textSize(): Vec3 {
  const natural = textNaturalSize(DEFAULT_TEXT)!;
  return { x: round(natural.x), y: round(natural.y), z: 10 };
}

function v(x: number, y: number, z: number): Vec3 {
  return { x, y, z };
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}
