/**
 * Hélice (générateur « Helix » de Tinkercad) : une esquisse (la section) balayée le long d'une
 * hélice dont le rayon passe du rayon inférieur au rayon supérieur.
 *
 * Vérifié sur les maillages Tinkercad : l'esquisse est posée dans le plan vertical qui passe
 * par l'axe, son x = 0 sur le rayon de l'hélice (x vers l'extérieur), son y vers le haut ; elle
 * est mise à l'échelle pour que sa largeur vaille le « diamètre de l'esquisse ». L'hélice part
 * de l'axe x (angle 0) à z = 0 et tourne dans le sens des aiguilles d'une montre vue de dessus,
 * en montant de « séparation » à chaque tour.
 * Sans Three.js : la vue construit le maillage ; l'encombrement sert à la taille et à l'import.
 */
import { defaultProfile, profileBounds, sampleProfile, type Point2 } from './profile';

export interface Helix {
  tours: number;
  rayonBas: number;
  rayonHaut: number;
  /** Montée par tour (« séparation » de Tinkercad). */
  pas: number;
  /** Largeur de l'esquisse une fois posée (« diamètre de l'esquisse »). */
  esquisse: number;
  /** Échelle de la section à la fin de l'hélice (1 = inchangée ; « tip » de la corne en spirale). */
  pointe?: number;
}

/** Section de départ : un cercle de 3 mm de diamètre centré sur le rayon de l'hélice. */
export const DEFAULT_HELIX_PROFILE: readonly Point2[] = defaultProfile('helice');

/** Section posée (mm) : points du contour (u vers l'extérieur, v vers le haut). */
export function helixSection(profil: readonly Point2[], esquisse: number, quality: number): Point2[] {
  const points = sampleProfile(profil, quality);
  const { min, max } = profileBounds(points);
  const s = esquisse / Math.max(1e-6, max.x - min.x);
  return points.map((p) => ({ x: p.x * s, y: p.y * s }));
}

/** Point de l'hélice : angle θ (radians, de 0 à 2π × tours), décalage u, v de la section. */
export function helixPoint(h: Helix, theta: number, u: number, v: number): [number, number, number] {
  const total = 2 * Math.PI * Math.max(1e-6, h.tours);
  // Section réduite (ou agrandie) régulièrement jusqu'à l'échelle « pointe » à la fin.
  const scale = 1 + ((h.pointe ?? 1) - 1) * (theta / total);
  const radius = h.rayonBas + ((h.rayonHaut - h.rayonBas) * theta) / total + u * scale;
  return [radius * Math.cos(theta), -radius * Math.sin(theta), (h.pas * theta) / (2 * Math.PI) + v * scale];
}

export interface HelixBox {
  min: [number, number, number];
  max: [number, number, number];
}

/** Encombrement (mm) : bords intérieur et extérieur de la section tout au long de l'hélice. */
export function helixBox(h: Helix, section: readonly Point2[]): HelixBox {
  const { min: smin, max: smax } = profileBounds(section);
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  const steps = Math.max(8, Math.ceil(720 * h.tours));
  const total = 2 * Math.PI * h.tours;
  for (let i = 0; i <= steps; i++) {
    const theta = (total * i) / steps;
    for (const u of [smin.x, smax.x]) {
      for (const v of [smin.y, smax.y]) {
        const p = helixPoint(h, theta, u, v);
        for (let k = 0; k < 3; k++) {
          min[k] = Math.min(min[k], p[k]);
          max[k] = Math.max(max[k], p[k]);
        }
      }
    }
  }
  const round = (n: number) => Math.round(n * 1000) / 1000 + 0;
  return { min: min.map(round) as HelixBox['min'], max: max.map(round) as HelixBox['max'] };
}

export function helixSize(h: Helix, section: readonly Point2[]): { x: number; y: number; z: number } {
  const { min, max } = helixBox(h, section);
  const round = (n: number) => Math.round(n * 1000) / 1000;
  return { x: round(max[0] - min[0]), y: round(max[1] - min[1]), z: round(max[2] - min[2]) };
}

/**
 * Esquisse Tinkercad du générateur (chemins « M x y » puis « B c1x c1y c2x c2y x y », y vers
 * le haut) en points Babiole lissés (poignées relatives), ou null si elle n'a pas un seul
 * contour fermé. Les points sont mis à l'échelle `scale`.
 */
export function helixSketchPoints(sketch: unknown, scale: number): Point2[] | null {
  const paths = (sketch as { paths?: { data?: unknown[] }[] } | undefined)?.paths;
  if (!Array.isArray(paths) || paths.length !== 1 || !Array.isArray(paths[0]?.data)) return null;
  const data = paths[0].data;
  const nums = (i: number, n: number) => {
    const out = data.slice(i, i + n).map(Number);
    return out.length === n && out.every(Number.isFinite) ? out : null;
  };
  const r = (v: number) => Math.round(v * scale * 10000) / 10000 + 0;
  const points: Point2[] = [];
  let i = 0;
  while (i < data.length) {
    if (data[i] === 'M') {
      if (points.length > 0) return null;
      const p = nums(i + 1, 2);
      if (!p) return null;
      points.push({ x: p[0], y: p[1] });
      i += 3;
    } else if (data[i] === 'B') {
      const c = nums(i + 1, 6);
      if (!c || points.length === 0) return null;
      const last = points[points.length - 1];
      last.sortie = { x: c[0] - last.x, y: c[1] - last.y };
      points.push({ x: c[4], y: c[5], entree: { x: c[2] - c[4], y: c[3] - c[5] } });
      i += 7;
    } else if (data[i] === 'L') {
      const p = nums(i + 1, 2);
      if (!p || points.length === 0) return null;
      const last = points[points.length - 1];
      last.sortie = { x: 0, y: 0 };
      points.push({ x: p[0], y: p[1], entree: { x: 0, y: 0 } });
      i += 3;
    } else return null;
  }
  // Contour fermé : le dernier point revient sur le premier.
  const first = points[0], last = points[points.length - 1];
  if (points.length > 1 && Math.abs(first.x - last.x) < 1e-6 && Math.abs(first.y - last.y) < 1e-6) {
    first.entree = last.entree;
    points.pop();
  }
  if (points.length < 2) return null;
  return points.map((p) => {
    const ein = p.entree ?? { x: 0, y: 0 }, out = p.sortie ?? { x: 0, y: 0 };
    const smooth = Math.hypot(ein.x, ein.y) > 1e-9 || Math.hypot(out.x, out.y) > 1e-9;
    if (!smooth) return { x: r(p.x), y: r(p.y) };
    // Poignées non alignées : déconnectées (« libre »).
    const crossed = Math.abs(ein.x * out.y - ein.y * out.x) > 1e-6 * Math.hypot(ein.x, ein.y) * Math.hypot(out.x, out.y) || ein.x * out.x + ein.y * out.y > 0;
    return {
      x: r(p.x),
      y: r(p.y),
      lisse: true,
      entree: { x: r(ein.x), y: r(ein.y) },
      sortie: { x: r(out.x), y: r(out.y) },
      ...(crossed ? { libre: true } : {}),
    };
  });
}
