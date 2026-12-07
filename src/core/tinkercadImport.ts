/**
 * Conversion d'une forme Tinkercad en forme Babiole modifiable, quand c'est possible :
 * forme de base connue, agrandie, déplacée et tournée (sans miroir ni déformation).
 * Le reste (groupes avec perçages, générateurs, textes…) devient un objet importé
 * (maillage), calculé par la vue.
 */
import type { ShapeInit, ShapeKind, Vec3 } from './document';
import { eulerFromMatrix, isRotated } from './rotation';
import { shapeSpec } from './shapes';
import { IDENTITY, multiply, type Mat4, type TcNode } from './tinkercad';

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
 * correspond à aucune forme Babiole (forme inconnue, ou matrice déformante / en miroir).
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
  if (det < 0) {
    // Forme retournée en miroir : toutes ces formes sont symétriques selon leur x local
    // (profil symétrique ou extrusion selon x), le miroir ne change rien ; on retourne x.
    bx = bx.map((v) => -v);
  }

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
    ...(node.tags?.label ? { nom: node.tags.label } : {}),
  };
}

/** Un nœud (ou l'un de ses descendants) est-il un perçage ? */
function containsHole(nodes: Record<string, TcNode>, node: TcNode): boolean {
  if (node.tags?.volumePolarity === -1) return true;
  return Object.values(node.children ?? {}).some((c) => {
    const kid = nodes[c.$idref];
    return kid !== undefined && containsHole(nodes, kid);
  });
}

/**
 * Formes Babiole pour un nœud Tinkercad de matrice monde `world`, groupes compris, ou null.
 *
 * Un groupe sans perçage n'est que la réunion de ses formes : on le défait sans rien changer
 * au résultat, à condition que chaque forme ait son équivalent Babiole. Un groupe qui sert
 * de perçage est la réunion de perçages : défait aussi. Un groupe qui contient des perçages
 * est un vrai calcul (les perçages ne creusent que ses propres formes) : null, il reste un
 * objet importé tant que Babiole n'a pas de groupes.
 * Un groupe d'une seule couleur (non multicolore) impose sa couleur à ses formes.
 */
export function editableShapes(
  nodes: Record<string, TcNode>,
  node: TcNode,
  world: Mat4,
  inherited: { hole?: boolean; color?: string } = {},
): ShapeInit[] | null {
  const kids = Object.values(node.children ?? {}).map((c) => nodes[c.$idref]);
  if (kids.length === 0) {
    const shape = editableShape(node, world);
    if (!shape) return null;
    if (inherited.hole) shape.hole = true;
    if (inherited.color) shape.color = inherited.color;
    return [shape];
  }
  if (node.dataType !== 'csg' || kids.some((k) => k === undefined)) return null;
  const groupHole = inherited.hole || node.tags?.volumePolarity === -1;
  if (!groupHole && kids.some((k) => containsHole(nodes, k as TcNode))) return null;
  const tags = node.tags;
  const color = tags?.renderingMaterial?.color;
  const groupColor = inherited.color
    ?? (tags?.isMulticolor === false && typeof color === 'number' ? `#${color.toString(16).padStart(6, '0')}` : undefined);
  const out: ShapeInit[] = [];
  for (const kid of kids as TcNode[]) {
    const shapes = editableShapes(nodes, kid, multiply(world, kid.matrix ?? IDENTITY), { hole: groupHole, color: groupColor });
    if (!shapes) return null;
    out.push(...shapes);
  }
  // Le nom du groupe aide à s'y retrouver quand ses formes n'en ont pas.
  const label = node.tags?.label;
  return label ? out.map((s) => (s.nom ? s : { ...s, nom: label })) : out;
}
