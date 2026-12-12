/**
 * Profil d'une extrusion : contour fermé de points (en mm, vu de dessus), extrudé sur la
 * hauteur de la forme. Vérifications sans Three.js : au moins 3 points, pas de croisement.
 */
export interface Point2 {
  x: number;
  y: number;
  /** Point lissé : la courbe y passe en douceur (sinon, angle vif). */
  lisse?: boolean;
  /**
   * Poignées d'un point lissé réglées à la main (décalages en mm depuis le point) : `entree`
   * vers le point précédent, `sortie` vers le suivant. Absentes : réglées d'après les voisins.
   */
  entree?: Vec2;
  sortie?: Vec2;
  /** Poignées déconnectées : chacune garde sa direction (sinon elles restent alignées). */
  libre?: boolean;
}

export interface Vec2 {
  x: number;
  y: number;
}

/** Poignées d'un point lissé (réglées, sinon parallèles à ses deux voisins), ou null. */
export function pointHandles(points: readonly Point2[], i: number): { entree: Vec2; sortie: Vec2 } | null {
  const p = points[i];
  if (!p?.lisse) return null;
  if (p.entree && p.sortie) return { entree: p.entree, sortie: p.sortie };
  const n = points.length;
  const a = points[(i - 1 + n) % n];
  const c = points[(i + 1) % n];
  const t = { x: (c.x - a.x) / 6, y: (c.y - a.y) / 6 };
  return { entree: { x: -t.x, y: -t.y }, sortie: t };
}

/** Profil de départ : une petite maison (20 × 20 mm). */
export const DEFAULT_PROFILE: readonly Point2[] = [
  { x: 0, y: 0 },
  { x: 20, y: 0 },
  { x: 20, y: 12 },
  { x: 10, y: 20 },
  { x: 0, y: 12 },
];

/**
 * Profil de départ d'un pivot (vu de côté, l'axe de rotation est x = 0) : un gobelet à pied,
 * 28 mm de diamètre et 25 mm de haut.
 */
export const DEFAULT_PIVOT_PROFILE: readonly Point2[] = [
  { x: 0, y: 0 },
  { x: 12, y: 0 },
  { x: 12, y: 3 },
  { x: 6, y: 6 },
  { x: 6, y: 18 },
  { x: 14, y: 25 },
  { x: 0, y: 25 },
];

/** Formes faites d'une esquisse : extrusion (vue de dessus) ou pivot (profil tourné autour de x = 0). */
export type ProfileKind = 'extrusion' | 'pivot' | 'helice';

export function isProfileKind(kind: string): kind is ProfileKind {
  return kind === 'extrusion' || kind === 'pivot' || kind === 'helice';
}

/** Section de départ d'une hélice : un cercle de 3 mm (voir helix.ts, gardé ici sans import circulaire). */
const C = 0.5523 * 1.5;
const DEFAULT_HELIX_SECTION: readonly Point2[] = [
  { x: 1.5, y: 0, lisse: true, entree: { x: 0, y: -C }, sortie: { x: 0, y: C } },
  { x: 0, y: 1.5, lisse: true, entree: { x: C, y: 0 }, sortie: { x: -C, y: 0 } },
  { x: -1.5, y: 0, lisse: true, entree: { x: 0, y: C }, sortie: { x: 0, y: -C } },
  { x: 0, y: -1.5, lisse: true, entree: { x: -C, y: 0 }, sortie: { x: C, y: 0 } },
];

export function defaultProfile(kind: ProfileKind): readonly Point2[] {
  return kind === 'pivot' ? DEFAULT_PIVOT_PROFILE : kind === 'helice' ? DEFAULT_HELIX_SECTION : DEFAULT_PROFILE;
}

/** Message d'erreur si l'esquisse ne convient pas à cette forme, sinon null. */
export function sketchProblem(kind: ProfileKind, points: readonly Point2[], quality = 12): string | null {
  const problem = profileProblem(points, quality);
  if (problem || kind !== 'pivot') return problem;
  const { min, max } = profileBounds(sampleProfile(points, quality));
  if (min.x < -0.001) return 'Le profil doit rester à droite de l’axe vert (x ≥ 0)';
  if (max.x <= 0) return 'Le profil doit s’écarter de l’axe vert';
  return null;
}

/**
 * Esquisse ramenée à sa place et encombrement de la forme (mm) :
 * - extrusion : coin bas gauche à 0 0, longueur et largeur = contour ;
 * - pivot : l'axe reste en x = 0, le bas à y = 0 ; diamètre 2 × rayon maxi, hauteur du profil.
 * Mesuré sur le contour réel (les courbes peuvent dépasser les points).
 */
export function normalizeSketch(
  kind: ProfileKind,
  points: readonly Point2[],
  quality: number,
): { profil: Point2[]; size: { x: number; y: number; z?: number } } {
  const { min, max } = profileBounds(sampleProfile(points, quality));
  const round = (n: number) => Math.round(n * 1000) / 1000 + 0;
  // Hélice : la section reste où elle est dessinée (x = 0 sur le rayon de l'hélice) ; sa taille
  // est celle de l'hélice, calculée d'après les réglages (withStandardSize).
  if (kind === 'helice') return { profil: points.map((p) => cleanPoint({ ...p, x: round(p.x), y: round(p.y) })), size: { x: round(max.x - min.x), y: round(max.y - min.y) } };
  const dx = kind === 'pivot' ? 0 : min.x;
  const profil = points.map((p) => cleanPoint({ ...p, x: round(p.x - dx), y: round(p.y - min.y) }));
  if (kind === 'pivot') return { profil, size: { x: round(2 * max.x), y: round(2 * max.x), z: round(max.y - min.y) } };
  return { profil, size: { x: round(max.x - min.x), y: round(max.y - min.y) } };
}

/** Point sans champs inutiles (poignées seulement sur un point lissé), décalages arrondis. */
export function cleanPoint(p: Point2): Point2 {
  const round = (n: number) => Math.round(n * 1000) / 1000 + 0;
  const out: Point2 = { x: p.x, y: p.y };
  if (!p.lisse) return out;
  out.lisse = true;
  if (p.entree && p.sortie) {
    out.entree = { x: round(p.entree.x), y: round(p.entree.y) };
    out.sortie = { x: round(p.sortie.x), y: round(p.sortie.y) };
  }
  if (p.libre) out.libre = true;
  return out;
}

export function profileBounds(points: readonly Point2[]): { min: Point2; max: Point2 } {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return { min: { x: Math.min(...xs), y: Math.min(...ys) }, max: { x: Math.max(...xs), y: Math.max(...ys) } };
}

/** Aire signée (positive dans le sens inverse des aiguilles d'une montre). */
export function signedArea(points: readonly Point2[]): number {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    area += a.x * b.y - b.x * a.y;
  }
  return area / 2;
}

function cross(o: Point2, a: Point2, b: Point2): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

function segmentsCross(a: Point2, b: Point2, c: Point2, d: Point2): boolean {
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
  const on = (p: Point2, q: Point2, r: Point2) =>
    cross(p, q, r) === 0 && Math.min(p.x, q.x) <= r.x && r.x <= Math.max(p.x, q.x) && Math.min(p.y, q.y) <= r.y && r.y <= Math.max(p.y, q.y);
  return on(c, d, a) || on(c, d, b) || on(a, b, c) || on(a, b, d);
}

/** Message d'erreur si le profil ne peut pas être extrudé, sinon null. */
export function profileProblem(given: readonly Point2[], quality = 12): string | null {
  if (given.length < 3) return 'Il faut au moins 3 points pour fermer un contour';
  for (let i = 0; i < given.length; i++) {
    for (let j = i + 1; j < given.length; j++) {
      if (given[i].x === given[j].x && given[i].y === given[j].y) return `Les points ${i + 1} et ${j + 1} sont au même endroit`;
    }
  }
  // Contrôle sur le contour réellement extrudé (courbes comprises).
  const points = sampleProfile(given, quality);
  if (points.length < 3) return 'Il faut au moins 3 points pour fermer un contour';
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      if (points[i].x === points[j].x && points[i].y === points[j].y) return `Les points ${i + 1} et ${j + 1} sont au même endroit`;
    }
  }
  const n = points.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      // Côtés voisins : ils se touchent par leur point commun, c'est normal.
      if (j === i + 1 || (i === 0 && j === n - 1)) continue;
      if (segmentsCross(points[i], points[(i + 1) % n], points[j], points[(j + 1) % n])) {
        return 'Le contour se croise : déplacez ou retirez un point';
      }
    }
  }
  if (Math.abs(signedArea(points)) < 0.01) return 'Le contour est plat : écartez les points';
  return null;
}

/**
 * Contour réellement extrudé : les côtés qui touchent un point lissé deviennent des courbes
 * (Bézier cubiques ; au point lissé, ses poignées : voir pointHandles), découpées en
 * `quality` segments ; les côtés entre deux angles vifs restent droits.
 */
export function sampleProfile(points: readonly Point2[], quality: number): Point2[] {
  const n = points.length;
  if (!points.some((p) => p.lisse)) return points.map(({ x, y }) => ({ x, y }));
  const out: Point2[] = [];
  const steps = Math.max(1, Math.round(quality));
  for (let i = 0; i < n; i++) {
    const p0 = points[i];
    const p3 = points[(i + 1) % n];
    out.push({ x: p0.x, y: p0.y });
    if (!p0.lisse && !p3.lisse) continue;
    const out0 = pointHandles(points, i)?.sortie ?? { x: 0, y: 0 };
    const in3 = pointHandles(points, (i + 1) % n)?.entree ?? { x: 0, y: 0 };
    const p1 = { x: p0.x + out0.x, y: p0.y + out0.y };
    const p2 = { x: p3.x + in3.x, y: p3.y + in3.y };
    for (let k = 1; k < steps; k++) {
      const t = k / steps;
      const u = 1 - t;
      out.push({
        x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
        y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
      });
    }
  }
  return out;
}
