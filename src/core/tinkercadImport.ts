/**
 * Conversion d'une forme Tinkercad en forme Babiole modifiable, quand c'est possible :
 * forme de base connue, posée droite (seulement agrandie ou déplacée, pas tournée).
 * Le reste (groupes, formes tournées, générateurs) devient un objet importé (maillage),
 * calculé par la vue.
 */
import type { ShapeInit, ShapeKind, Vec3 } from './document';
import { shapeSpec } from './shapes';
import { IDENTITY, multiply, type Mat4, type TcNode } from './tinkercad';

const num = (params: Record<string, unknown>, key: string, fallback: number): number => {
  const v = params[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
};

/** Forme Babiole équivalente et son encombrement local (x, hauteur y, z), ou null. */
function localShape(node: TcNode): { kind: ShapeKind; size: [number, number, number] } | null {
  if (node.dataType !== 'preset') return null;
  const params = node.params ?? {};
  const segments = num(params, 'radialSegments', 32);
  switch (String(params.id ?? '')) {
    case 'box':
      return { kind: 'boite', size: [num(params, 'width', 20), num(params, 'height', 20), num(params, 'depth', 20)] };
    case 'cylinder': {
      const rb = num(params, 'radiusBottom', 10);
      if (num(params, 'radiusTop', rb) !== rb || segments < 16) return null;
      return { kind: 'cylindre', size: [2 * rb, num(params, 'height', 20), 2 * rb] };
    }
    case 'cone': {
      const rb = num(params, 'radiusBottom', 10);
      if (num(params, 'radiusTop', 0) !== 0 || segments < 16) return null;
      return { kind: 'cone', size: [2 * rb, num(params, 'height', 20), 2 * rb] };
    }
    case 'sphere': {
      const r = num(params, 'radius', 10);
      return { kind: 'sphere', size: [2 * r, 2 * r, 2 * r] };
    }
    case 'halfSphere': {
      const r = num(params, 'radius', 10);
      return { kind: 'demisphere', size: [2 * r, r, 2 * r] };
    }
    case 'paraboloid': {
      const r = num(params, 'radius', 10);
      return { kind: 'paraboloide', size: [2 * r, num(params, 'height', 20), 2 * r] };
    }
    case 'pyramid':
      return num(params, 'side', 4) === 4 ? { kind: 'pyramide', size: [20, 20, 20] } : null;
    default:
      return null;
  }
}

/** Formes de révolution : une rotation autour de la verticale ne change rien. */
const ROUND = new Set<ShapeKind>(['cylindre', 'cone', 'sphere', 'demisphere', 'paraboloide']);

/** Axe du monde (0 = x, 1 = y, 2 = z) et signe d'une colonne de matrice, si elle est alignée. */
function alignedAxis(column: number[]): { axis: number; sign: number; length: number } | null {
  const length = Math.hypot(...column);
  if (length < 1e-9) return null;
  const axis = column.findIndex((v) => Math.abs(v) / length > 0.9999);
  return axis === -1 ? null : { axis, sign: Math.sign(column[axis]), length };
}

/**
 * Forme Babiole pour une forme Tinkercad de premier niveau (matrice monde donnée), ou null
 * si elle ne correspond à aucune forme Babiole posée droite.
 */
export function editableShape(node: TcNode, world: Mat4): ShapeInit | null {
  const local = localShape(node);
  if (!local) return null;
  const round = (v: number) => Math.round(v * 1000) / 1000;
  const color = node.tags?.renderingMaterial?.color;
  const shape = (size: Vec3): ShapeInit => ({
    kind: local.kind,
    size,
    // Les formes de base Tinkercad ont leur origine au centre de la face du bas, comme Babiole.
    position: { x: round(world[12]), y: round(world[13]), z: round(world[14]) },
    color: typeof color === 'number' ? `#${color.toString(16).padStart(6, '0')}` : shapeSpec(local.kind).color,
    hole: node.tags?.volumePolarity === -1,
    ...(node.tags?.label ? { nom: node.tags.label } : {}),
  });

  // Forme ronde tournée seulement autour de la verticale, à section circulaire : la rotation ne se voit pas.
  if (ROUND.has(local.kind) && local.size[0] === local.size[2]) {
    const x = world.slice(0, 3), y = world.slice(4, 7), z = world.slice(8, 11);
    const lx = Math.hypot(...x), lz = Math.hypot(...z);
    const flat = Math.abs(x[2]) < 1e-6 * lx && Math.abs(z[2]) < 1e-6 * lz;
    const upright = Math.abs(y[0]) < 1e-6 && Math.abs(y[1]) < 1e-6 && y[2] > 0;
    if (flat && upright && Math.abs(lx - lz) < 1e-6 * lx) {
      const diameter = round(lx * local.size[0]);
      return shape({ x: diameter, y: diameter, z: round(y[2] * local.size[1]) });
    }
  }

  const columns = [0, 1, 2].map((c) => alignedAxis(world.slice(c * 4, c * 4 + 3)));
  if (columns.some((c) => c === null)) return null;
  const [cx, cy, cz] = columns as { axis: number; sign: number; length: number }[];
  // La hauteur locale (y) doit monter vers z ; x et z locaux restent à plat.
  if (cy.axis !== 2 || cy.sign < 0 || cx.axis === 2 || cz.axis === 2 || cx.axis === cz.axis) return null;
  const size: Vec3 = { x: 0, y: 0, z: round(cy.length * local.size[1]) };
  const names = ['x', 'y'] as const;
  size[names[cx.axis]] = round(cx.length * local.size[0]);
  size[names[cz.axis]] = round(cz.length * local.size[2]);
  if (size.x <= 0 || size.y <= 0 || size.z <= 0) return null;
  return shape(size);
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
