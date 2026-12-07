import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import Module from 'manifold-3d';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import type { CsgNode } from '../core/tinkercad';

/**
 * Calcul des groupes Tinkercad (solides réunis, trous soustraits) avec manifold-3d.
 * Sémantique de Tinkercad : dans un groupe, les enfants « trou » creusent l'union des
 * enfants solides ; un groupe marqué trou devient lui-même un trou pour son parent.
 */

type Wasm = Awaited<ReturnType<typeof Module>>;
type Manifold = InstanceType<Wasm['Manifold']>;

let wasmPromise: Promise<Wasm> | null = null;

/** Module manifold-3d, chargé une seule fois (aussi pour les groupes de l'éditeur). */
export function loadWasm(): Promise<Wasm> {
  wasmPromise ??= Module({ locateFile: () => wasmUrl }).then((wasm) => {
    wasm.setup();
    return wasm;
  });
  return wasmPromise;
}

/** Convertit une géométrie Three.js en solide manifold (sommets fusionnés). Null si elle n'est pas étanche. */
function toManifold(wasm: Wasm, geometry: THREE.BufferGeometry): Manifold | null {
  const onlyPositions = new THREE.BufferGeometry();
  onlyPositions.setAttribute('position', geometry.getAttribute('position'));
  if (geometry.index) onlyPositions.setIndex(geometry.index);
  const merged = mergeVertices(onlyPositions.index ? onlyPositions.toNonIndexed() : onlyPositions, 1e-4);
  const positions = merged.getAttribute('position').array as Float32Array;
  const index = merged.index!.array;
  // Les triangles dégénérés (pôles des sphères) gênent manifold : on les retire.
  const triangles: number[] = [];
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i], index[i + 1], index[i + 2]];
    if (a !== b && b !== c && a !== c) triangles.push(a, b, c);
  }
  const mesh = new wasm.Mesh({ numProp: 3, vertProperties: new Float32Array(positions), triVerts: new Uint32Array(triangles) });
  mesh.merge();
  try {
    const solid = new wasm.Manifold(mesh);
    return solid.isEmpty() ? null : solid;
  } catch {
    return null;
  }
}

export interface CsgResult {
  geometry: THREE.BufferGeometry;
  /** Pièces qui n'ont pas pu entrer dans le calcul (maillage non étanche ou absent). */
  ignored: number;
}

/**
 * Calcule un groupe. `geometryOf` fournit la géométrie locale d'une feuille.
 * Le résultat est dans le repère du parent du nœud (sa propre matrice est appliquée).
 */
export async function evaluateCsg(
  tree: CsgNode,
  geometryOf: (node: CsgNode) => THREE.BufferGeometry | null,
): Promise<CsgResult | null> {
  const wasm = await loadWasm();
  let ignored = 0;
  const garbage: Manifold[] = [];
  const keep = <T extends Manifold | null>(m: T): T => {
    if (m) garbage.push(m);
    return m;
  };

  const evaluate = (node: CsgNode): Manifold | null => {
    let local: Manifold | null;
    if (node.children.length === 0) {
      const geometry = geometryOf(node);
      local = geometry ? keep(toManifold(wasm, geometry)) : null;
      if (!local) ignored++;
    } else {
      const solids: Manifold[] = [];
      const holes: Manifold[] = [];
      for (const child of node.children) {
        const result = evaluate(child);
        if (result) (child.hole ? holes : solids).push(result);
      }
      if (solids.length === 0) {
        // Groupe fait uniquement de trous : il reste un trou (union des trous).
        local = holes.length ? keep(wasm.Manifold.union(holes)) : null;
      } else {
        local = keep(wasm.Manifold.union(solids));
        if (holes.length) local = keep(local.subtract(keep(wasm.Manifold.union(holes))));
      }
    }
    return local ? keep(local.transform(node.matrix as never)) : null;
  };

  try {
    const result = evaluate(tree);
    if (!result || result.isEmpty()) return null;
    const mesh = result.getMesh();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(mesh.vertProperties), mesh.numProp === 3 ? 3 : 3));
    geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(mesh.triVerts), 1));
    // Facettes nettes, comme dans Tinkercad.
    const flat = geometry.toNonIndexed();
    flat.computeVertexNormals();
    return { geometry: flat, ignored };
  } finally {
    for (const m of garbage) m.delete();
  }
}
