/**
 * Normes des générateurs, métriques uniquement (choix de l'utilisateur) : filetages ISO
 * (gros pas ISO 261 et quelques pas fins) et modules d'engrenage ISO 54.
 * Profil des filets : 60°, profil de base ISO 68 (sommet tronqué de H/8, fond de H/4).
 * Engrenages : développante de cercle, angle de pression 20°.
 */
import type { Shape } from './document';

export interface ThreadSize {
  label: string;
  /** Diamètre nominal (extérieur), en mm. */
  diameter: number;
  /** Pas, en mm (distance entre deux filets). */
  pitch: number;
}

const metric = (d: number, pitch: number, fine = false): ThreadSize => ({
  label: `M${String(d).replace('.', ',')}${fine ? ` × ${String(pitch).replace('.', ',')}` : ''}`,
  diameter: d,
  pitch,
});

export const THREADS: readonly ThreadSize[] = [
  metric(1.6, 0.35), metric(2, 0.4), metric(2.5, 0.45), metric(3, 0.5), metric(4, 0.7), metric(5, 0.8),
  metric(6, 1), metric(8, 1.25), metric(10, 1.5), metric(12, 1.75), metric(14, 2), metric(16, 2),
  metric(20, 2.5), metric(24, 3), metric(30, 3.5), metric(36, 4),
  metric(8, 1, true), metric(10, 1.25, true), metric(12, 1.5, true), metric(16, 1.5, true), metric(20, 1.5, true),
];

export interface GearModule {
  label: string;
  /** Module en mm (diamètre primitif / nombre de dents). */
  module: number;
}

const ISO_MODULES = [0.5, 0.6, 0.8, 1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];

export const GEAR_MODULES: readonly GearModule[] = ISO_MODULES.map((m) => ({ label: `Module ${String(m).replace('.', ',')}`, module: m }));

export const DEFAULT_THREAD = THREADS.findIndex((t) => t.label === 'M6');
export const DEFAULT_MODULE = GEAR_MODULES.findIndex((m) => m.label === 'Module 1');

/** Profondeur radiale du profil de base ISO 68 : 5H/8 avec H = P·√3/2. */
export function threadDepth(pitch: number): number {
  return (5 / 8) * ((pitch * Math.sqrt(3)) / 2);
}

/** Diamètre de tête d'un engrenage : module × (dents + 2). */
export function gearOuterDiameter(module: number, teeth: number): number {
  return module * (teeth + 2);
}

type Params = Shape['parametres'];

/** Diamètre imposé par la norme (engrenage, tige filetée), ou null pour les autres formes. */
export function standardDiameter(kind: Shape['kind'], parametres: Params, values: (key: 'module' | 'dents' | 'taille' | 'jeu' | 'pas' | 'bas' | 'sommet') => number): number | null {
  // Tube conique : le plus grand des deux diamètres.
  if (kind === 'tubeconique') return round(Math.max(values('bas'), values('sommet')));
  if (kind === 'engrenagetc') return round(2 * roundToothTip(values('pas'), values('dents'), values('jeu')));
  if (kind === 'engrenage') {
    const module = GEAR_MODULES[values('module')]?.module ?? 1;
    return round(gearOuterDiameter(module, values('dents')));
  }
  if (kind === 'filetage') {
    const thread = THREADS[values('taille')] ?? THREADS[DEFAULT_THREAD];
    return round(Math.max(0.5, thread.diameter - 2 * values('jeu')));
  }
  void parametres;
  return null;
}

/**
 * Engrenage à dents rondes (générateur Tinkercad) : rayon primitif dents × pas / π (une dent
 * et un creux, deux demi-cercles de diamètre « pas », par pas double) ; rayon de tête.
 */
export function roundToothPitchRadius(pitch: number, teeth: number): number {
  return (teeth * pitch) / Math.PI;
}

export function roundToothTip(pitch: number, teeth: number, clearance: number): number {
  return roundToothPitchRadius(pitch, teeth) + pitch / 2 - clearance;
}

function round(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/** Réglages de l'engrenage couronne (« ProGear » de Tinkercad), en mm et en degrés. */
export interface CrownGear {
  hauteur: number;
  dents: number;
  largeurBase: number;
  hauteurBase: number;
  largeurCorps: number;
  hauteurCorps: number;
  largeurSommet: number;
  largeurEspace: number;
  evasement: number;
  helicoidal: number;
}

/**
 * Engrenage couronne (mesuré sur les maillages Tinkercad) : rayon de pied tel que bases et
 * espaces fassent le tour, trois rayons (pied, base, sommet) agrandis de h × tan(biseau) en
 * montant ; diamètre extérieur = celui du sommet en haut.
 */
export function crownRadii(g: CrownGear): { pied: number; diametre: number } {
  const pied = (g.dents * (g.largeurBase + g.largeurEspace)) / (2 * Math.PI);
  const top = pied + g.hauteurBase + g.hauteurCorps + g.hauteur * Math.tan((g.evasement * Math.PI) / 180);
  return { pied, diametre: Math.round(2 * top * 1000) / 1000 };
}

/**
 * Banane (« New banana » de Tinkercad, mesurée sur les maillages) : ellipsoïde de 40 × 10 × 10
 * dont l'axe se décale en y selon 1 − cos(πx/L) (sections verticales inchangées) ; `courbure`
 * est l'angle « curve » de Tinkercad en degrés (négatif : les bouts partent vers +y).
 * Décalage de l'axe en y à l'abscisse x.
 */
export const BANANA_LENGTH = 40;
export const BANANA_THICKNESS = 10;

export function bananaOffset(courbure: number, x: number): number {
  return (-((courbure * Math.PI) / 180) * BANANA_LENGTH * (1 - Math.cos((Math.PI * x) / BANANA_LENGTH))) / 8;
}

/** Largeur (y) de la banane et décalage à retirer pour la centrer. */
export function bananaWidth(courbure: number): { largeur: number; centre: number } {
  let min = Infinity, max = -Infinity;
  const half = BANANA_LENGTH / 2, r = BANANA_THICKNESS / 2;
  for (let i = 0; i <= 400; i++) {
    const x = -half + (BANANA_LENGTH * i) / 400;
    const s = r * Math.sqrt(Math.max(0, 1 - (x / half) ** 2));
    const c = bananaOffset(courbure, x);
    min = Math.min(min, c - s);
    max = Math.max(max, c + s);
  }
  return { largeur: Math.round((max - min) * 1000) / 1000, centre: (max + min) / 2 };
}
