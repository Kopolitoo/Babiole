/**
 * Tube cintré (générateur « Bent Tube » de Tinkercad) : un tube droit d'entrée, un coude d'angle
 * réglable, puis un tube droit de sortie, posé à plat sur le plan de travail.
 *
 * Repère du générateur (vérifié sur les maillages Tinkercad) : la section, de côté (ou diamètre)
 * `hauteur`, est posée sur z = 0 ; l'entrée monte le long de +y depuis y = −entrée, de x = 0 à
 * x = hauteur ; le coude tourne autour du point (hauteur + courbure / 2, 0), son bord intérieur
 * passant à courbure / 2 de ce point ; la sortie suit la tangente à la fin du coude.
 * Sans Three.js : la vue construit le maillage, l'import et la taille utilisent l'encombrement.
 */

export interface TubeCintre {
  /** Côté de la section (hauteur de la pièce posée à plat). */
  hauteur: number;
  /** Diamètre intérieur du coude (« diameter » de Tinkercad). */
  courbure: number;
  /** Angle du coude, en degrés (1 à 180). */
  angle: number;
  entree: number;
  sortie: number;
}

/** Une étape du chemin suivi par le centre de la section : point et direction (unitaire). */
export interface TubeStation {
  x: number;
  y: number;
  tx: number;
  ty: number;
}

/** Nombre de tranches du coude : une tous les 7,5°. */
export function bendSteps(angle: number): number {
  return Math.max(2, Math.ceil(angle / 7.5));
}

/** Chemin du centre de la section, de l'entrée à la sortie. */
export function tubePath(t: TubeCintre): TubeStation[] {
  const angle = Math.min(180, Math.max(1, t.angle));
  const cx = t.hauteur + t.courbure / 2;
  const radius = t.courbure / 2 + t.hauteur / 2;
  const out: TubeStation[] = [];
  if (t.entree > 0) out.push({ x: t.hauteur / 2, y: -t.entree, tx: 0, ty: 1 });
  const steps = bendSteps(angle);
  for (let i = 0; i <= steps; i++) {
    // L'angle autour du centre du coude va de 180° à 180° − angle (sens des aiguilles d'une montre).
    const phi = Math.PI - ((angle * Math.PI) / 180) * (i / steps);
    out.push({ x: cx + radius * Math.cos(phi), y: radius * Math.sin(phi), tx: Math.sin(phi), ty: -Math.cos(phi) });
  }
  if (t.sortie > 0) {
    const last = out[out.length - 1];
    out.push({ x: last.x + last.tx * t.sortie, y: last.y + last.ty * t.sortie, tx: last.tx, ty: last.ty });
  }
  // Nettoyage des −0 et des arrondis de cosinus (sin π n'est pas exactement nul).
  const clean = (v: number) => (Math.abs(v) < 1e-12 ? 0 : v);
  return out.map((s) => ({ x: clean(s.x), y: clean(s.y), tx: clean(s.tx), ty: clean(s.ty) }));
}

export interface TubeBox {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/**
 * Encombrement vu de dessus (la section dépasse de hauteur / 2 de part et d'autre du chemin,
 * qu'elle soit ronde ou carrée). Exact : bords des tubes droits et extrêmes des arcs.
 */
export function tubeFootprint(t: TubeCintre): TubeBox {
  const angle = Math.min(180, Math.max(1, t.angle));
  const half = t.hauteur / 2;
  const cx = t.hauteur + t.courbure / 2;
  const radius = t.courbure / 2 + half;
  const xs: number[] = [];
  const ys: number[] = [];
  const add = (x: number, y: number) => {
    xs.push(x);
    ys.push(y);
  };
  const end = Math.PI - (angle * Math.PI) / 180;
  // Arcs intérieur et extérieur : extrémités et passages par les axes.
  const angles = [Math.PI, end, ...[Math.PI / 2, 0].filter((a) => a >= end - 1e-12)];
  for (const r of [radius - half, radius + half]) for (const a of angles) add(cx + r * Math.cos(a), r * Math.sin(a));
  // Tubes droits : bords des sections de début et de fin.
  const path = tubePath(t);
  for (const s of [path[0], path[path.length - 1]]) {
    add(s.x + s.ty * half, s.y - s.tx * half);
    add(s.x - s.ty * half, s.y + s.tx * half);
  }
  const round = (v: number) => Math.round(v * 1000) / 1000 + 0;
  return { minX: round(Math.min(...xs)), maxX: round(Math.max(...xs)), minY: round(Math.min(...ys)), maxY: round(Math.max(...ys)) };
}

/** Longueur et largeur de la pièce (encombrement vu de dessus). */
export function tubeSize(t: TubeCintre): { x: number; y: number } {
  const box = tubeFootprint(t);
  const round = (v: number) => Math.round(v * 1000) / 1000;
  return { x: round(box.maxX - box.minX), y: round(box.maxY - box.minY) };
}

/** Sections reconnues (fichiers SVG des réglages Tinkercad) : 0 rond, 1 carré. */
export const TUBE_SECTIONS = ['Rond', 'Carré'] as const;

export function tubeSectionOf(svg: unknown): number | null {
  if (svg === 'circle.svg' || svg === undefined) return 0;
  if (svg === 'square.svg') return 1;
  return null;
}
