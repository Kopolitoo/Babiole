/**
 * Rotations des formes, sans Three.js : angles en degrés, appliqués comme les angles
 * d'Euler « XYZ » de Three.js (matrice = Rx · Ry · Rz). Une forme tourne autour de son centre.
 */
import type { Vec3 } from './document';

/** Matrice 3 × 3 rangée par colonnes : m[col * 3 + row]. */
export type Mat3 = number[];

const RAD = Math.PI / 180;

export function rotationMatrix(r: Vec3): Mat3 {
  const [a, b, c] = [r.x * RAD, r.y * RAD, r.z * RAD];
  const [ca, sa, cb, sb, cc, sc] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(c), Math.sin(c)];
  // Formules de Three.js (Matrix4.makeRotationFromEuler, ordre XYZ), par colonnes.
  return [
    cb * cc, ca * sc + sa * sb * cc, sa * sc - ca * sb * cc,
    -cb * sc, ca * cc - sa * sb * sc, sa * cc + ca * sb * sc,
    sb, -sa * cb, ca * cb,
  ];
}

/** Angles (degrés, arrondis au millième) d'une matrice de rotation. */
export function eulerFromMatrix(m: Mat3): Vec3 {
  const at = (row: number, col: number) => m[col * 3 + row];
  const m13 = Math.max(-1, Math.min(1, at(0, 2)));
  const y = Math.asin(m13);
  let x: number;
  let z: number;
  if (Math.abs(m13) < 0.9999999) {
    x = Math.atan2(-at(1, 2), at(2, 2));
    z = Math.atan2(-at(0, 1), at(0, 0));
  } else {
    x = Math.atan2(at(2, 1), at(1, 1));
    z = 0;
  }
  const clean = (v: number) => {
    const d = Math.round((v / RAD) * 1000) / 1000;
    return Object.is(d, -0) || Math.abs(d) < 1e-9 ? 0 : d === -180 ? 180 : d;
  };
  return { x: clean(x), y: clean(y), z: clean(z) };
}

export function multiply3(a: Mat3, b: Mat3): Mat3 {
  const out = new Array<number>(9);
  for (let col = 0; col < 3; col++) {
    for (let row = 0; row < 3; row++) {
      let sum = 0;
      for (let k = 0; k < 3; k++) sum += a[k * 3 + row] * b[col * 3 + k];
      out[col * 3 + row] = sum;
    }
  }
  return out;
}

export function apply3(m: Mat3, v: Vec3): Vec3 {
  return {
    x: m[0] * v.x + m[3] * v.y + m[6] * v.z,
    y: m[1] * v.x + m[4] * v.y + m[7] * v.z,
    z: m[2] * v.x + m[5] * v.y + m[8] * v.z,
  };
}

/** Rotation d'un angle autour d'un axe du monde, ajoutée à une orientation existante. */
export function rotateAbout(current: Vec3 | undefined, axis: 'x' | 'y' | 'z', degrees: number): Vec3 {
  const turn = rotationMatrix({ x: 0, y: 0, z: 0, [axis]: degrees });
  return eulerFromMatrix(multiply3(turn, rotationMatrix(current ?? { x: 0, y: 0, z: 0 })));
}

export function isRotated(r: Vec3 | undefined): boolean {
  return r !== undefined && (r.x !== 0 || r.y !== 0 || r.z !== 0);
}
