import type { Shape } from './document';
import { encodePositions } from './meshData';

/**
 * Lecture et écriture des fichiers de maillage (STL, OBJ) : triangles non indexés,
 * x, y, z de chaque sommet, en millimètres, z vers le haut.
 */

/** Lit un STL, binaire ou texte (ASCII). */
export function parseStl(bytes: Uint8Array): Float32Array {
  if (bytes.length >= 84) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const count = view.getUint32(80, true);
    // Un STL binaire a exactement la taille annoncée ; un STL texte commence par « solid ».
    if (84 + count * 50 === bytes.length) {
      const positions = new Float32Array(count * 9);
      for (let t = 0; t < count; t++) {
        for (let i = 0; i < 9; i++) positions[t * 9 + i] = view.getFloat32(84 + t * 50 + 12 + i * 4, true);
      }
      return positions;
    }
  }
  const text = new TextDecoder().decode(bytes);
  const values: number[] = [];
  const pattern = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/gi;
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    values.push(Number(match[1]), Number(match[2]), Number(match[3]));
  }
  if (values.length === 0 || values.length % 9 !== 0 || values.some((v) => !Number.isFinite(v))) {
    throw new Error('fichier STL illisible');
  }
  return new Float32Array(values);
}

/** Lit un OBJ : sommets « v » et faces « f » (polygones découpés en éventail, indices négatifs permis). */
export function parseObj(text: string): Float32Array {
  const vertices: number[][] = [];
  const out: number[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('v ')) {
      const [x, y, z] = line.slice(2).trim().split(/\s+/).map(Number);
      vertices.push([x, y, z]);
    } else if (line.startsWith('f ')) {
      const ids = line.slice(2).trim().split(/\s+/).map((part) => {
        const n = parseInt(part.split('/')[0], 10);
        return n < 0 ? vertices.length + n : n - 1;
      });
      for (let k = 1; k + 1 < ids.length; k++) {
        for (const id of [ids[0], ids[k], ids[k + 1]]) {
          const v = vertices[id];
          if (!v) throw new Error('fichier OBJ illisible : face vers un sommet absent');
          out.push(v[0], v[1], v[2]);
        }
      }
    }
  }
  if (out.length === 0 || out.some((v) => !Number.isFinite(v))) throw new Error('fichier OBJ sans faces lisibles');
  return new Float32Array(out);
}

/** OBJ texte : sommets communs fusionnés, une face par triangle. */
export function encodeObj(triangles: Float32Array, title = 'Babiole'): string {
  const index = new Map<string, number>();
  const lines = [`# Babiole OBJ : ${title}`, 'o Babiole'];
  const faces: string[] = [];
  const round = (v: number) => String(Math.round(v * 10000) / 10000);
  for (let t = 0; t + 8 < triangles.length; t += 9) {
    const ids: number[] = [];
    for (let k = 0; k < 3; k++) {
      const key = [triangles[t + k * 3], triangles[t + k * 3 + 1], triangles[t + k * 3 + 2]].map(round).join(' ');
      let id = index.get(key);
      if (id === undefined) {
        id = index.size + 1;
        index.set(key, id);
        lines.push(`v ${key}`);
      }
      ids.push(id);
    }
    faces.push(`f ${ids.join(' ')}`);
  }
  return [...lines, ...faces, ''].join('\n');
}

/** Extension reconnue d'un nom de fichier, ou null. */
export function meshFormat(name: string): 'stl' | 'obj' | null {
  const ext = name.toLowerCase().split('.').pop();
  return ext === 'stl' || ext === 'obj' ? ext : null;
}

/** Lit un fichier STL ou OBJ selon son extension. */
export function parseMeshFile(name: string, bytes: Uint8Array): Float32Array {
  const format = meshFormat(name);
  if (format === 'stl') return parseStl(bytes);
  if (format === 'obj') return parseObj(new TextDecoder().decode(bytes));
  throw new Error('format non reconnu (STL ou OBJ attendu)');
}

/**
 * Forme « objet importé » tirée de triangles en millimètres : maillage ramené à la boîte
 * unitaire centrée, posé sur le plan de travail (le placement final revient à l'éditeur).
 */
export function meshShape(positions: Float32Array, name: string, color = '#8a9bb0'): Shape {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) {
    const axis = i % 3;
    if (positions[i] < min[axis]) min[axis] = positions[i];
    if (positions[i] > max[axis]) max[axis] = positions[i];
  }
  const size = [0, 1, 2].map((a) => max[a] - min[a] || 1);
  const center = [0, 1, 2].map((a) => (min[a] + max[a]) / 2);
  const unit = new Float32Array(positions.length);
  for (let i = 0; i < positions.length; i++) unit[i] = (positions[i] - center[i % 3]) / size[i % 3];
  const round = (v: number) => Math.round(v * 1000) / 1000;
  return {
    id: 0,
    kind: 'maillage',
    size: { x: round(size[0]), y: round(size[1]), z: round(size[2]) },
    position: { x: 0, y: 0, z: 0 },
    color,
    hole: false,
    maillage: encodePositions(unit),
    nom: name.replace(/\.(stl|obj)$/i, ''),
  };
}
