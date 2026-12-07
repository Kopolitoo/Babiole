/**
 * Matrices des formes (4 × 4, rangées par colonnes comme Three.js et Tinkercad), sans Three.js.
 *
 * Forme simple : sa géométrie unitaire (boîte 1 × 1 × 1 centrée) → T(centre) · R · S(taille).
 * Groupe : ses enfants (repère du cadre) → T(centre) · R · S(taille / taille du cadre) · T(−centre du cadre).
 */
import type { Shape, Vec3 } from './document';
import { eulerFromMatrix, isRotated, rotationMatrix } from './rotation';
import type { Mat4 } from './tinkercad';

const v = (x: number, y: number, z: number): Vec3 => ({ x, y, z });

export function centerOf(shape: Pick<Shape, 'position' | 'size'>): Vec3 {
  return v(shape.position.x, shape.position.y, shape.position.z + shape.size.z / 2);
}

/** Cadre d'une forme : celui du groupe, ou la boîte unitaire centrée pour une forme simple. */
function frameOf(shape: Shape): { center: Vec3; size: Vec3 } {
  if (shape.kind === 'groupe' && shape.cadre) return { center: centerOf(shape.cadre), size: shape.cadre.size };
  return { center: v(0, 0, 0), size: v(1, 1, 1) };
}

export function shapeMatrix(shape: Shape): Mat4 {
  const r = rotationMatrix(shape.rotation ?? v(0, 0, 0));
  const frame = frameOf(shape);
  const k = [shape.size.x / frame.size.x, shape.size.y / frame.size.y, shape.size.z / frame.size.z];
  const c = centerOf(shape);
  // Colonnes de R · S(k)
  const m = [0, 1, 2].map((col) => [0, 1, 2].map((row) => r[col * 3 + row] * k[col]));
  const f = [frame.center.x, frame.center.y, frame.center.z];
  const t = [0, 1, 2].map((row) => [c.x, c.y, c.z][row] - (m[0][row] * f[0] + m[1][row] * f[1] + m[2][row] * f[2]));
  return [...m[0], 0, ...m[1], 0, ...m[2], 0, t[0], t[1], t[2], 1];
}

export function transformPoint(m: Mat4, p: Vec3): Vec3 {
  return v(
    m[0] * p.x + m[4] * p.y + m[8] * p.z + m[12],
    m[1] * p.x + m[5] * p.y + m[9] * p.z + m[13],
    m[2] * p.x + m[6] * p.y + m[10] * p.z + m[14],
  );
}

/** Encombrement aligné sur les axes (boîte orientée de la forme, coins compris). */
export function worldBox(shape: Pick<Shape, 'position' | 'size' | 'rotation'>): { min: Vec3; max: Vec3 } {
  const r = rotationMatrix(shape.rotation ?? v(0, 0, 0));
  const c = centerOf(shape);
  const half = [shape.size.x / 2, shape.size.y / 2, shape.size.z / 2];
  const extent = [0, 1, 2].map((row) => [0, 1, 2].reduce((sum, col) => sum + Math.abs(r[col * 3 + row]) * half[col], 0));
  return { min: v(c.x - extent[0], c.y - extent[1], c.z - extent[2]), max: v(c.x + extent[0], c.y + extent[1], c.z + extent[2]) };
}

/** Encombrement commun de plusieurs formes, en position (centre de la base) et taille. */
export function boundsOf(shapes: readonly Pick<Shape, 'position' | 'size' | 'rotation'>[]): { position: Vec3; size: Vec3 } {
  const boxes = shapes.map(worldBox);
  const min = v(Math.min(...boxes.map((b) => b.min.x)), Math.min(...boxes.map((b) => b.min.y)), Math.min(...boxes.map((b) => b.min.z)));
  const max = v(Math.max(...boxes.map((b) => b.max.x)), Math.max(...boxes.map((b) => b.max.y)), Math.max(...boxes.map((b) => b.max.z)));
  const round = (n: number) => Math.round(n * 1000) / 1000;
  return {
    position: v(round((min.x + max.x) / 2), round((min.y + max.y) / 2), round(min.z)),
    size: v(round(max.x - min.x), round(max.y - min.y), round(max.z - min.z)),
  };
}

export function multiplyMat4(a: Mat4, b: Mat4): Mat4 {
  const out = new Array<number>(16);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[k * 4 + row] * b[col * 4 + k];
      out[col * 4 + row] = sum;
    }
  }
  return out;
}

/**
 * Remet une forme dans le monde après « dissocier » : `parent` est la matrice du groupe.
 * Position, taille et rotation sont recalculées ; si le groupe était déformé de travers
 * (étiré dans une direction qui n'est pas un axe de la forme), la rotation est approchée.
 */
export function bakeInto(parent: Mat4, shape: Shape): Shape {
  const m = multiplyMat4(parent, shapeMatrix(shape));
  const frame = frameOf(shape);
  const cols = [0, 1, 2].map((c) => [m[c * 4], m[c * 4 + 1], m[c * 4 + 2]]);
  const scale = cols.map((c) => Math.hypot(...c));
  // Gram-Schmidt : base orthonormée la plus proche (exacte sans cisaillement).
  const unit = (a: number[]) => {
    const l = Math.hypot(...a) || 1;
    return a.map((x) => x / l);
  };
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const e0 = unit(cols[0]);
  const e1 = unit(cols[1].map((x, i) => x - dot(cols[1], e0) * e0[i]));
  const cross = [e0[1] * e1[2] - e0[2] * e1[1], e0[2] * e1[0] - e0[0] * e1[2], e0[0] * e1[1] - e0[1] * e1[0]];
  // Groupe retourné en miroir : une taille reste positive, la forme est remise à l'endroit
  // (sans effet visible sur les formes symétriques, les plus courantes).
  const e2 = dot(cross, cols[2]) < 0 ? cross.map((x) => -x) : cross;
  const rotation = eulerFromMatrix([...e0, ...e1, ...e2]);
  const round = (n: number) => Math.round(n * 1000) / 1000;
  const size = v(round(scale[0] * frame.size.x), round(scale[1] * frame.size.y), round(scale[2] * frame.size.z));
  const center = transformPoint(m, frame.center);
  const baked: Shape = {
    ...shape,
    size,
    position: v(round(center.x), round(center.y), round(center.z - size.z / 2)),
  };
  if (isRotated(rotation)) baked.rotation = rotation;
  else delete baked.rotation;
  return baked;
}
