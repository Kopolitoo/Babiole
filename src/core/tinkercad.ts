/**
 * Lecture des designs Tinkercad sauvegardés (format interne de l'éditeur Tinkercad)
 * pour la visionneuse. Données pures, sans Three.js.
 *
 * Repères (vérifiés sur la sauvegarde) :
 * - les matrices sont des 4×4 en colonnes (ordre de Three.js) ;
 * - monde = matrice de rootNode × matrices des ancêtres × matrice du nœud × point local ;
 * - le monde obtenu a Z vers le haut et le plan de travail en z = 0, comme Babiole ;
 * - la géométrie locale des formes de base a Y vers le haut, la base en y = 0,
 *   centrée en x et z (la matrice du nœud fait la mise à l'échelle et la rotation).
 */
import { normalize } from './parser';

export type Mat4 = number[];

export interface TcNode {
  $id: string;
  dataType?: string;
  matrix?: Mat4;
  children?: Record<string, { $idref: string }>;
  params?: Record<string, unknown> & { id?: string };
  tags?: {
    label?: string;
    renderingMaterial?: { color?: number; opacity?: number };
    volumePolarity?: number;
    isMulticolor?: boolean;
  };
}

export interface TcEditor3D {
  rootNode: { matrix?: Mat4; children?: Record<string, { $idref: string }> };
  nodes: Record<string, TcNode>;
  unit?: string;
}

/** Un design dans la bibliothèque produite par outils/tinkercad-vers-bibliotheque.mjs. */
export interface TcDesignFile {
  id: string;
  titre: string;
  mtime?: string;
  editor3d: TcEditor3D;
  /** id du nœud → clé du maillage dans `maillages`. */
  formes: Record<string, string>;
  /** clé → triangles non indexés, Float32 x,y,z little-endian, en base64, repère local du nœud. */
  maillages: Record<string, string>;
  manquants?: string[];
}

export interface TcIndexEntry {
  id: string;
  titre: string;
  mtime?: string;
  fichier: string;
  nbNoeuds: number;
}

export interface GeneratorUse {
  /** Nom lisible, par exemple « boîte » ou « générateur 8hxRPsH2Xbz0 ». */
  nom: string;
  /** Type interne Tinkercad : preset, import, legacy-shapegenerator… */
  type: string;
  /** Identifiant interne (params.id) quand il existe. */
  ref: string;
  nombre: number;
}

/**
 * - final : résultat calculé par Tinkercad quand il existe, sinon calculé par Babiole ;
 * - calcule : tout recalculé par Babiole à partir des pièces (pour vérifier la reconstruction) ;
 * - pieces : chaque forme à sa place, trous en gris.
 */
export type ViewerMode = 'final' | 'calcule' | 'pieces';

export type ItemSource =
  | { type: 'mesh'; cle: string }
  | { type: 'preset'; id: string; params: Record<string, unknown> }
  | { type: 'missing' }
  /** Groupe à calculer (union des solides moins les trous), voir `csgTree`. */
  | { type: 'csg' };

export interface RenderItem {
  nodeId: string;
  /** Objet de premier niveau auquel appartient l'élément (sélection, copie). */
  topId: string;
  label: string;
  matrix: Mat4;
  color: string;
  opacity: number;
  hole: boolean;
  source: ItemSource;
}

export const IDENTITY: Mat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/** Produit de deux matrices 4×4 rangées en colonnes : a × b. */
export function multiply(a: Mat4, b: Mat4): Mat4 {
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

const PRESET_NAMES: Record<string, string> = {
  box: 'boîte',
  cylinder: 'cylindre',
  sphere: 'sphère',
  halfSphere: 'demi-sphère',
  halfCylinder: 'demi-cylindre',
  cone: 'cône',
  torus: 'tore',
  tube2: 'tube',
  polygon: 'polygone',
  roof: 'toit',
  pyramid: 'pyramide',
  wedge: 'coin',
  paraboloid: 'paraboloïde',
  text: 'texte',
  sketch: 'esquisse',
  sketchRevolve: 'esquisse en révolution',
};

/** Nom lisible d'une forme Tinkercad. */
export function shapeName(node: TcNode): string {
  const type = node.dataType ?? 'inconnu';
  const ref = String(node.params?.id ?? '');
  if (type === 'preset') return PRESET_NAMES[ref] ?? `forme ${ref}`;
  if (type === 'csg') return 'groupe';
  if (type === 'import') return `fichier importé${node.params?.fileName ? ` ${String(node.params.fileName)}` : ''}`;
  if (type.startsWith('legacy')) return `ancien générateur ${ref || type}`;
  if (type === 'part') return `pièce ${ref}`;
  return `${type} ${ref}`.trim();
}

/** Formes de base que la visionneuse sait dessiner sans maillage. */
export const DRAWABLE_PRESETS = new Set([
  'box', 'cylinder', 'sphere', 'halfSphere', 'halfCylinder', 'cone', 'torus', 'tube2',
  'polygon', 'roof', 'pyramid', 'wedge', 'paraboloid',
]);

function isHole(node: TcNode): boolean {
  return node.tags?.volumePolarity === -1;
}

function colorOf(node: TcNode): string {
  const c = node.tags?.renderingMaterial?.color;
  return typeof c === 'number' ? `#${c.toString(16).padStart(6, '0')}` : '#b8c2cf';
}

function childIds(children: TcEditor3D['rootNode']['children']): string[] {
  return Object.values(children ?? {}).map((c) => c.$idref);
}

/**
 * Liste ce qu'il faut dessiner.
 * - « final » : un objet par élément de premier niveau, avec son maillage final calculé par
 *   Tinkercad (trous déjà soustraits) ; s'il manque, on détaille ses pièces.
 * - « pieces » : chaque forme de base, trou ou fichier importé, à sa place.
 */
export function buildItems(design: Pick<TcDesignFile, 'editor3d' | 'formes'>, mode: ViewerMode): RenderItem[] {
  const { editor3d, formes } = design;
  const items: RenderItem[] = [];
  const root = editor3d.rootNode.matrix ?? IDENTITY;

  const visit = (id: string, parent: Mat4, inheritedHole: boolean, depth: number, topId: string) => {
    const node = editor3d.nodes[id];
    if (!node || depth > 64) return;
    const matrix = multiply(parent, node.matrix ?? IDENTITY);
    const hole = inheritedHole || isHole(node);
    const mesh = formes[id];
    const topLevel = depth === 0;
    const kids = childIds(node.children);
    const base = { nodeId: id, topId, label: node.tags?.label ?? shapeName(node), matrix, color: colorOf(node), opacity: node.tags?.renderingMaterial?.opacity ?? 1, hole };

    if (mode === 'final' && topLevel && mesh) {
      items.push({ ...base, source: { type: 'mesh', cle: mesh } });
      return;
    }
    if (mode !== 'pieces' && topLevel && kids.length > 0) {
      // Pas de résultat Tinkercad (ou mode calculé) : la vue calcule le groupe.
      items.push({ ...base, source: { type: 'csg' } });
      return;
    }
    if (kids.length > 0) {
      for (const kid of kids) visit(kid, matrix, hole, depth + 1, topId);
      return;
    }
    const presetId = String(node.params?.id ?? '');
    if (node.dataType === 'preset' && DRAWABLE_PRESETS.has(presetId)) {
      items.push({ ...base, source: { type: 'preset', id: presetId, params: node.params ?? {} } });
    } else if (mesh) {
      items.push({ ...base, source: { type: 'mesh', cle: mesh } });
    } else {
      items.push({ ...base, source: { type: 'missing' } });
    }
  };

  for (const id of childIds(editor3d.rootNode.children)) visit(id, root, false, 0, id);
  return items;
}

/** Arbre d'un groupe, pour le calcul des trous : matrices locales, polarité propre à chaque nœud. */
export interface CsgNode {
  nodeId: string;
  /** Matrice du nœud relative à son parent. */
  matrix: Mat4;
  hole: boolean;
  source: ItemSource | null;
  children: CsgNode[];
}

export function csgTree(design: Pick<TcDesignFile, 'editor3d' | 'formes'>, nodeId: string): CsgNode | null {
  const build = (id: string, depth: number): CsgNode | null => {
    const node = design.editor3d.nodes[id];
    if (!node || depth > 64) return null;
    const kids = childIds(node.children);
    const presetId = String(node.params?.id ?? '');
    let source: ItemSource | null = null;
    if (kids.length === 0) {
      if (node.dataType === 'preset' && DRAWABLE_PRESETS.has(presetId)) source = { type: 'preset', id: presetId, params: node.params ?? {} };
      else if (design.formes[id]) source = { type: 'mesh', cle: design.formes[id] };
      else source = { type: 'missing' };
    }
    return {
      nodeId: id,
      matrix: node.matrix ?? IDENTITY,
      hole: isHole(node),
      source,
      children: kids.map((k) => build(k, depth + 1)).filter((c): c is CsgNode => c !== null),
    };
  };
  return build(nodeId, 0);
}

/** Pièces d'un seul objet de premier niveau (secours quand le calcul échoue). */
export function pieceItemsOf(design: Pick<TcDesignFile, 'editor3d' | 'formes'>, nodeId: string): RenderItem[] {
  const editor3d: TcEditor3D = { ...design.editor3d, rootNode: { ...design.editor3d.rootNode, children: { [nodeId]: { $idref: nodeId } } } };
  return buildItems({ editor3d, formes: design.formes }, 'pieces');
}

/** Recense les types de formes et générateurs utilisés, du plus fréquent au plus rare. */
export function generatorsUsed(editor3d: TcEditor3D): GeneratorUse[] {
  const uses = new Map<string, GeneratorUse>();
  for (const node of Object.values(editor3d.nodes)) {
    const type = node.dataType ?? 'inconnu';
    if (type === 'csg') continue;
    const ref = type === 'import' ? 'import' : String(node.params?.id ?? '');
    const key = `${type}:${ref}`;
    const use = uses.get(key) ?? { nom: type === 'import' ? 'fichier importé' : shapeName(node), type, ref, nombre: 0 };
    use.nombre++;
    uses.set(key, use);
  }
  return [...uses.values()].sort((a, b) => b.nombre - a.nombre || a.nom.localeCompare(b.nom));
}

/**
 * Retrouve un design par son numéro dans la liste (à partir de 1) ou par son nom,
 * tel que dicté : sans accents, mots dans le désordre, mots partiels acceptés.
 */
export function findDesign(index: readonly Pick<TcIndexEntry, 'titre'>[], query: string): number {
  const q = normalize(query);
  if (!q) return -1;
  if (/^\d+$/.test(q)) {
    const n = Number(q);
    return n >= 1 && n <= index.length ? n - 1 : -1;
  }
  const titles = index.map((d) => normalize(d.titre));
  const exact = titles.indexOf(q);
  if (exact !== -1) return exact;
  const words = q.split(' ');
  let best = -1;
  let bestScore = 0;
  titles.forEach((title, i) => {
    const titleWords = title.split(' ');
    const matched = words.filter((w) => titleWords.some((t) => t.startsWith(w))).length;
    if (matched < words.length) return;
    // À égalité, le titre le plus court (le plus proche de la phrase) gagne.
    const score = matched * 1000 - title.length;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return best;
}
