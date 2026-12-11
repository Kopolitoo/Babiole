/**
 * Profil d'une extrusion : contour fermé de points (en mm, vu de dessus), extrudé sur la
 * hauteur de la forme. Vérifications sans Three.js : au moins 3 points, pas de croisement.
 */
export interface Point2 {
  x: number;
  y: number;
  /** Point lissé : la courbe y passe en douceur (sinon, angle vif). */
  lisse?: boolean;
}

/** Profil de départ : une petite maison (20 × 20 mm). */
export const DEFAULT_PROFILE: readonly Point2[] = [
  { x: 0, y: 0 },
  { x: 20, y: 0 },
  { x: 20, y: 12 },
  { x: 10, y: 20 },
  { x: 0, y: 12 },
];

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
 * (Bézier cubiques, tangente au point lissé parallèle à ses deux voisins), découpées en
 * `quality` segments ; les côtés entre deux angles vifs restent droits.
 */
export function sampleProfile(points: readonly Point2[], quality: number): Point2[] {
  const n = points.length;
  if (!points.some((p) => p.lisse)) return points.map(({ x, y }) => ({ x, y }));
  const tangent = (i: number): Point2 => {
    const p = points[i];
    if (!p.lisse) return { x: 0, y: 0 };
    const a = points[(i - 1 + n) % n];
    const c = points[(i + 1) % n];
    return { x: (c.x - a.x) / 2, y: (c.y - a.y) / 2 };
  };
  const out: Point2[] = [];
  const steps = Math.max(1, Math.round(quality));
  for (let i = 0; i < n; i++) {
    const p0 = points[i];
    const p3 = points[(i + 1) % n];
    out.push({ x: p0.x, y: p0.y });
    if (!p0.lisse && !p3.lisse) continue;
    const t0 = tangent(i);
    const t1 = tangent((i + 1) % n);
    const p1 = { x: p0.x + t0.x / 3, y: p0.y + t0.y / 3 };
    const p2 = { x: p3.x - t1.x / 3, y: p3.y - t1.y / 3 };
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
