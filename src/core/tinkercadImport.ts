/**
 * Conversion d'une forme Tinkercad en forme Babiole modifiable, quand c'est possible :
 * forme de base connue, agrandie, déplacée et tournée (sans miroir ni déformation).
 * Le reste (groupes avec perçages, générateurs, textes…) devient un objet importé
 * (maillage), calculé par la vue.
 */
import type { Shape, ShapeInit, ShapeKind, Vec3 } from './document';
import { eulerFromMatrix, isRotated } from './rotation';
import { shapeSpec } from './shapes';
import { decodePositions, encodePositions } from './meshData';
import { IDENTITY, multiply, type Mat4, type TcDesignFile, type TcNode } from './tinkercad';
import { boundsOf } from './transform';

const num = (params: Record<string, unknown>, key: string, fallback: number): number => {
  const v = params[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
};

type Box3 = { min: [number, number, number]; max: [number, number, number] };

/** Encombrement local (repère Tinkercad : y vers le haut) d'une forme centrée en x et z, base en y = 0. */
const centered = (x: number, y: number, z: number): Box3 => ({ min: [-x / 2, 0, -z / 2], max: [x / 2, y, z / 2] });

const close = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));

/**
 * Forme Babiole équivalente et encombrement local exact de la forme Tinkercad (le même
 * que celui de la géométrie que Babiole met à l'échelle), ou null si Babiole n'a pas
 * cette forme : une simple mise à l'échelle par axe doit suffire à passer de l'une à l'autre.
 */
function localShape(node: TcNode): { kind: ShapeKind; box: Box3 } | null {
  if (node.dataType !== 'preset') return null;
  const params = node.params ?? {};
  const segments = num(params, 'radialSegments', 32);
  switch (String(params.id ?? '')) {
    case 'box':
      return { kind: 'boite', box: centered(num(params, 'width', 20), num(params, 'height', 20), num(params, 'depth', 20)) };
    case 'cylinder': {
      const rb = num(params, 'radiusBottom', 10);
      if (!close(num(params, 'radiusTop', rb), rb) || segments < 16) return null;
      return { kind: 'cylindre', box: centered(2 * rb, num(params, 'height', 20), 2 * rb) };
    }
    case 'cone': {
      const rb = num(params, 'radiusBottom', 10);
      if (num(params, 'radiusTop', 0) !== 0 || segments < 16) return null;
      return { kind: 'cone', box: centered(2 * rb, num(params, 'height', 20), 2 * rb) };
    }
    case 'polygon': {
      // Prisme hexagonal seulement (sommets en x = r·sin, z = r·cos).
      if (num(params, 'radialSegments', 6) !== 6) return null;
      const r = num(params, 'radius', 10);
      return { kind: 'prisme', box: centered(2 * r * Math.sin(Math.PI / 3), num(params, 'height', 20), 2 * r) };
    }
    case 'sphere': {
      const r = num(params, 'radius', 10);
      return { kind: 'sphere', box: centered(2 * r, 2 * r, 2 * r) };
    }
    case 'halfSphere': {
      const r = num(params, 'radius', 10);
      return { kind: 'demisphere', box: centered(2 * r, r, 2 * r) };
    }
    case 'halfCylinder': {
      const r = num(params, 'radius', 10);
      return { kind: 'demicylindre', box: centered(2 * r, r, num(params, 'height', 20)) };
    }
    case 'paraboloid': {
      const r = num(params, 'radius', 10);
      return { kind: 'paraboloide', box: centered(2 * r, num(params, 'height', 20), 2 * r) };
    }
    case 'torus': {
      // Le tore de Babiole a les proportions par défaut (rayon 7,5, épaisseur 2,5).
      const R = num(params, 'radius', 7.5), t = num(params, 'tube', 2.5);
      if (!close(R / t, 3)) return null;
      return { kind: 'tore', box: centered(2 * (R + t), 2 * t, 2 * (R + t)) };
    }
    case 'tube2': {
      // Épaisseur relative du tube de Babiole : 2 mm pour un rayon de 10.
      const r = num(params, 'radius', 10), th = num(params, 'thickness', 2);
      if (!close(th / r, 0.2)) return null;
      return { kind: 'tube', box: centered(2 * r, num(params, 'height', 20), 2 * r) };
    }
    case 'pyramid':
      return num(params, 'side', 4) === 4 ? { kind: 'pyramide', box: centered(20, 20, 20) } : null;
    // Toit et coin : géométries de la visionneuse (voir view/tinkercadPrimitives.ts).
    case 'roof':
      return { kind: 'toit', box: { min: [-10, 0, 0], max: [10, 10, 20] } };
    case 'wedge':
      return { kind: 'coin', box: { min: [-30, 0, -10], max: [-10, 20, 10] } };
    default:
      return null;
  }
}

const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * Forme Babiole pour une forme Tinkercad de matrice monde donnée, ou null si elle ne
 * correspond à aucune forme Babiole (forme inconnue, ou matrice déformante).
 */
export function editableShape(node: TcNode, world: Mat4): ShapeInit | null {
  const local = localShape(node);
  if (!local) return null;
  const round = (v: number) => Math.round(v * 1000) / 1000;
  const cols = [0, 1, 2].map((c) => world.slice(c * 4, c * 4 + 3));
  const lengths = cols.map((c) => Math.hypot(...c));
  if (lengths.some((l) => l < 1e-9)) return null;
  // Axes de la forme Babiole : x = x Tinkercad, y = −z Tinkercad, z (hauteur) = y Tinkercad.
  const unit = cols.map((c, i) => c.map((v) => v / lengths[i]));
  let bx = unit[0];
  const by = unit[2].map((v) => -v), bz = unit[1];
  if (Math.abs(dot(bx, by)) > 1e-4 || Math.abs(dot(bx, bz)) > 1e-4 || Math.abs(dot(by, bz)) > 1e-4) return null; // cisaillement
  const det = bx[0] * (by[1] * bz[2] - by[2] * bz[1]) - bx[1] * (by[0] * bz[2] - by[2] * bz[0]) + bx[2] * (by[0] * bz[1] - by[1] * bz[0]);
  // Forme retournée en miroir : on retourne son x, et la forme Babiole est marquée « miroir ».
  const mirrored = det < 0;
  if (mirrored) bx = bx.map((v) => -v);

  const { min, max } = local.box;
  const size: Vec3 = {
    x: round(lengths[0] * (max[0] - min[0])),
    y: round(lengths[2] * (max[2] - min[2])),
    z: round(lengths[1] * (max[1] - min[1])),
  };
  if (size.x <= 0 || size.y <= 0 || size.z <= 0) return null;
  // Centre de l'encombrement, dans le monde ; Babiole tourne la forme autour de ce point.
  const c = [0, 1, 2].map((i) => (min[i] + max[i]) / 2);
  const center = [0, 1, 2].map((row) => world[12 + row] + world[row] * c[0] + world[4 + row] * c[1] + world[8 + row] * c[2]);
  const rotation = eulerFromMatrix([...bx, ...by, ...bz]);
  const color = node.tags?.renderingMaterial?.color;
  return {
    kind: local.kind,
    size,
    position: { x: round(center[0]), y: round(center[1]), z: round(center[2] - size.z / 2) },
    color: typeof color === 'number' ? `#${color.toString(16).padStart(6, '0')}` : shapeSpec(local.kind).color,
    hole: node.tags?.volumePolarity === -1,
    ...(isRotated(rotation) ? { rotation } : {}),
    ...(mirrored ? { miroir: true } : {}),
    ...(isSeeThrough(node) ? { transparent: true } : {}),
    ...(node.tags?.label ? { nom: node.tags.label } : {}),
  };
}

/** Ce qu'il faut pour convertir un design : ses nœuds, et les maillages des formes qui en ont. */
export interface ImportSource {
  nodes: Record<string, TcNode>;
  /** Triangles (x, y, z) d'une forme dans son repère local Tinkercad, s'ils sont connus. */
  positionsOf?: (nodeId: string, node: TcNode) => Float32Array | null;
}

/** Source de conversion d'un design de la bibliothèque : maillages enregistrés par la sauvegarde. */
export function designSource(design: Pick<TcDesignFile, 'editor3d' | 'formes' | 'maillages'>, presetPositions?: (node: TcNode) => Float32Array | null): ImportSource {
  return {
    nodes: design.editor3d.nodes,
    positionsOf: (nodeId, node) => {
      const key = design.formes[nodeId];
      const data = key ? design.maillages[key] : undefined;
      if (data) return decodePositions(data);
      return presetPositions?.(node) ?? null;
    },
  };
}

const isSeeThrough = (node: TcNode) => (node.tags?.renderingMaterial?.opacity ?? 1) < 1;

const colorText = (node: TcNode, fallback: string) => {
  const c = node.tags?.renderingMaterial?.color;
  return typeof c === 'number' ? `#${c.toString(16).padStart(6, '0')}` : fallback;
};

/**
 * Maillage « cuit » dans le repère du parent : triangles transformés par la matrice, puis
 * ramenés dans la boîte unitaire ; la forme garde l'encombrement. Sert aux fichiers importés,
 * textes, anciens générateurs, et aux formes déformées de travers par un groupe.
 */
export function bakedMesh(positions: Float32Array, world: Mat4): Pick<ShapeInit, 'kind' | 'size' | 'position' | 'maillage'> | null {
  if (positions.length < 9) return null;
  const out = new Float32Array(positions.length);
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  const mirrored = det3(world) < 0;
  for (let i = 0; i < positions.length; i += 3) {
    const [x, y, z] = [positions[i], positions[i + 1], positions[i + 2]];
    for (let row = 0; row < 3; row++) {
      const value = world[row] * x + world[4 + row] * y + world[8 + row] * z + world[12 + row];
      out[i + row] = value;
      min[row] = Math.min(min[row], value);
      max[row] = Math.max(max[row], value);
    }
  }
  if (mirrored) {
    // Un miroir retourne les triangles : on remet l'ordre des sommets à l'endroit.
    for (let i = 0; i < out.length; i += 9) {
      for (let k = 0; k < 3; k++) [out[i + 3 + k], out[i + 6 + k]] = [out[i + 6 + k], out[i + 3 + k]];
    }
  }
  const size = [0, 1, 2].map((a) => Math.max(max[a] - min[a], 1e-3));
  const center = [0, 1, 2].map((a) => (min[a] + max[a]) / 2);
  for (let i = 0; i < out.length; i += 3) {
    for (let a = 0; a < 3; a++) out[i + a] = (out[i + a] - center[a]) / size[a];
  }
  const round = (v: number) => Math.round(v * 1000) / 1000;
  return {
    kind: 'maillage',
    size: { x: round(size[0]), y: round(size[1]), z: round(size[2]) },
    position: { x: round(center[0]), y: round(center[1]), z: round(min[2]) },
    maillage: encodePositions(out),
  };
}

function det3(m: Mat4): number {
  return m[0] * (m[5] * m[10] - m[9] * m[6]) - m[4] * (m[1] * m[10] - m[9] * m[2]) + m[8] * (m[1] * m[6] - m[5] * m[2]);
}

/**
 * Forme Babiole pour un nœud Tinkercad, `world` étant sa matrice dans le repère du parent
 * Babiole (le monde, ou le cadre du groupe qui le contient), ou null si c'est impossible.
 *
 * - forme de base : forme Babiole modifiable (taille, position, rotation) ;
 * - maillage connu (fichier importé, texte, ancien générateur, forme déformée) : objet importé ;
 * - groupe : groupe Babiole, mêmes enfants, perçages compris (calculés par l'éditeur).
 *
 * Les matrices des groupes Tinkercad sont reportées sur leurs enfants : le groupe Babiole
 * a pour cadre l'encombrement de ses enfants, sans déformation.
 */
export function convertNode(source: ImportSource, nodeId: string, world: Mat4, depth = 0): ShapeInit | null {
  const node = source.nodes[nodeId];
  if (!node || depth > 64) return null;
  const kids = Object.values(node.children ?? {}).map((c) => c.$idref);
  const label = node.tags?.label ? { nom: node.tags.label } : {};
  const hole = node.tags?.volumePolarity === -1;
  if (kids.length === 0) {
    const simple = editableShape(node, world);
    if (simple) return simple;
    const positions = source.positionsOf?.(nodeId, node);
    const baked = positions ? bakedMesh(positions, world) : null;
    if (!baked) return null;
    return { ...baked, color: colorText(node, '#b8c2cf'), hole, ...label, ...(isSeeThrough(node) ? { transparent: true } : {}) };
  }
  if (node.dataType !== 'csg') return null;
  const enfants: Shape[] = [];
  for (const kid of kids) {
    const child = source.nodes[kid];
    const shape = convertNode(source, kid, multiply(world, child?.matrix ?? IDENTITY), depth + 1);
    if (!shape) return null;
    enfants.push({ ...shape, id: enfants.length + 1 });
  }
  if (enfants.length === 0) return null;
  const cadre = boundsOf(enfants);
  return {
    kind: 'groupe',
    size: { ...cadre.size },
    position: { ...cadre.position },
    color: colorText(node, enfants.find((s) => !s.hole)?.color ?? '#b8c2cf'),
    hole,
    enfants,
    cadre,
    multicolore: node.tags?.isMulticolor !== false,
    ...(isSeeThrough(node) ? { transparent: true } : {}),
    ...label,
  };
}
