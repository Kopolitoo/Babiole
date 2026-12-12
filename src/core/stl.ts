/**
 * Fichier STL binaire (le format qu'attendent les trancheurs pour l'impression 3D).
 * Les triangles arrivent déjà en millimètres, dans le repère de la scène (z vers le haut).
 */

/** Nom de fichier sans caractères refusés par Windows, avec l'extension voulue. */
export function fileName(name: string, extension: string): string {
  const clean = name.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
  return `${clean || 'Design sans nom'}.${extension}`;
}

/**
 * STL binaire : en-tête de 80 octets, nombre de triangles, puis pour chacun la normale
 * et les trois sommets (float32 petit-boutiste) suivis de deux octets nuls.
 * `triangles` : x, y, z de chaque sommet, trois sommets par triangle, sens direct vu de l'extérieur.
 */
export function encodeStl(triangles: Float32Array, title = 'Babiole'): Uint8Array {
  const count = Math.floor(triangles.length / 9);
  const bytes = new Uint8Array(84 + count * 50);
  const view = new DataView(bytes.buffer);
  const header = `Babiole STL : ${title}`.slice(0, 80);
  for (let i = 0; i < header.length; i++) bytes[i] = header.charCodeAt(i) < 128 ? header.charCodeAt(i) : 63;
  view.setUint32(80, count, true);
  for (let t = 0; t < count; t++) {
    const p = triangles.subarray(t * 9, t * 9 + 9);
    const ux = p[3] - p[0], uy = p[4] - p[1], uz = p[5] - p[2];
    const vx = p[6] - p[0], vy = p[7] - p[1], vz = p[8] - p[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const length = Math.hypot(nx, ny, nz) || 1;
    nx /= length; ny /= length; nz /= length;
    let offset = 84 + t * 50;
    for (const value of [nx, ny, nz, ...p]) {
      view.setFloat32(offset, value, true);
      offset += 4;
    }
  }
  return bytes;
}

/** Relit un STL binaire (pour les tests) : nombre de triangles et sommets. */
export function decodeStl(bytes: Uint8Array): { count: number; vertices: Float32Array } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint32(80, true);
  const vertices = new Float32Array(count * 9);
  for (let t = 0; t < count; t++) {
    for (let i = 0; i < 9; i++) vertices[t * 9 + i] = view.getFloat32(84 + t * 50 + 12 + i * 4, true);
  }
  return { count, vertices };
}
