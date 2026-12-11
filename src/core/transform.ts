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
  const k = [(shape.miroir ? -1 : 1) * (shape.size.x / frame.size.x), shape.size.y / frame.size.y, shape.size.z / frame.size.z];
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
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const crossOf = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  // Matrice retournée (déterminant négatif) : on inverse l'axe x propre, la forme est en miroir.
  const mirrored = dot(crossOf(cols[0], cols[1]), cols[2]) < 0;
  if (mirrored) cols[0] = cols[0].map((x) => -x);
  const scale = cols.map((c) => Math.hypot(...c));
  // Gram-Schmidt : base orthonormée la plus proche (exacte sans cisaillement).
  const unit = (a: number[]) => {
    const l = Math.hypot(...a) || 1;
    return a.map((x) => x / l);
  };
  const e0 = unit(cols[0]);
  const e1 = unit(cols[1].map((x, i) => x - dot(cols[1], e0) * e0[i]));
  const e2 = crossOf(e0, e1);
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
  if (mirrored) baked.miroir = true;
  else delete baked.miroir;
  return baked;
}

/**
 * Miroir d'une forme selon un axe du monde, par rapport au plan qui passe par `center`.
 * Si F est le retournement du monde et Fx celui de l'axe x propre : F · R · S = (F · R · Fx) · S · Fx,
 * donc la forme garde sa taille, prend la rotation F · R · Fx et change d'état « miroir ».
 */
export function mirrorShape(shape: Shape, axis: 'x' | 'y' | 'z', center: Vec3): Pick<Shape, 'position' | 'rotation' | 'miroir'> {
  const index = { x: 0, y: 1, z: 2 }[axis];
  const r = rotationMatrix(shape.rotation ?? v(0, 0, 0));
  // F · R · Fx : la ligne `index` change de signe, puis la colonne 0.
  const turned = r.map((value, i) => {
    const row = i % 3;
    const col = Math.floor(i / 3);
    return value * (row === index ? -1 : 1) * (col === 0 ? -1 : 1);
  });
  const rotation = eulerFromMatrix(turned);
  const c = centerOf(shape);
  const flipped = { ...c };
  flipped[axis] = 2 * center[axis] - c[axis];
  const round = (n: number) => Math.round(n * 1000) / 1000;
  return {
    position: v(round(flipped.x), round(flipped.y), round(flipped.z - shape.size.z / 2)),
    rotation: isRotated(rotation) ? rotation : undefined,
    miroir: shape.miroir ? undefined : true,
  };
}

export type AlignTo = 'min' | 'centre' | 'max';

/**
 * Aligne des formes sur leur encombrement commun, selon un axe : bord bas (min), milieu ou
 * bord haut (max), comme les poignées « Aligner » de Tinkercad. Rend le déplacement de chacune.
 */
export function alignShapes(shapes: readonly Shape[], axis: 'x' | 'y' | 'z', to: AlignTo): { id: number; delta: number }[] {
  const boxes = shapes.map((s) => ({ id: s.id, box: worldBox(s) }));
  const min = Math.min(...boxes.map((b) => b.box.min[axis]));
  const max = Math.max(...boxes.map((b) => b.box.max[axis]));
  const round = (n: number) => Math.round(n * 1000) / 1000;
  return boxes.map(({ id, box }) => {
    const delta =
      to === 'min' ? min - box.min[axis] : to === 'max' ? max - box.max[axis] : (min + max) / 2 - (box.min[axis] + box.max[axis]) / 2;
    return { id, delta: round(delta) };
  });
}

/**
 * Répartit les formes à espaces égaux le long d'un axe : les deux formes des extrémités
 * restent en place, les autres sont décalées pour que les écarts entre les boîtes
 * englobantes soient tous les mêmes (ordre : centres le long de l'axe).
 */
export function distributeShapes(shapes: readonly Shape[], axis: 'x' | 'y' | 'z'): { id: number; delta: number }[] {
  const boxes = shapes
    .map((s) => ({ id: s.id, box: worldBox(s) }))
    .sort((a, b) => a.box.min[axis] + a.box.max[axis] - (b.box.min[axis] + b.box.max[axis]));
  if (boxes.length < 3) return boxes.map(({ id }) => ({ id, delta: 0 }));
  const first = boxes[0].box;
  const last = boxes[boxes.length - 1].box;
  const sizes = boxes.reduce((sum, b) => sum + (b.box.max[axis] - b.box.min[axis]), 0);
  const gap = (last.max[axis] - first.min[axis] - sizes) / (boxes.length - 1);
  const round = (n: number) => Math.round(n * 1000) / 1000;
  let cursor = first.min[axis];
  return boxes.map(({ id, box }) => {
    const delta = round(cursor - box.min[axis]);
    cursor += box.max[axis] - box.min[axis] + gap;
    return { id, delta };
  });
}
