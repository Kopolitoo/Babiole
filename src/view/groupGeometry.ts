import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type Module from 'manifold-3d';
import type { Shape } from '../core/document';
import { centerOf, shapeMatrix } from '../core/transform';
import { loadWasm } from './tinkercadCsg';

/**
 * Géométrie d'un groupe Babiole, calculée avec manifold-3d comme dans Tinkercad :
 * union des enfants solides moins union des enfants perçages, à chaque niveau.
 * Le résultat est ramené dans la boîte unitaire du cadre ; la forme le met à sa taille.
 * Le calcul est asynchrone : en attendant, les formes sont montrées sans être creusées.
 */

type Wasm = Awaited<ReturnType<typeof Module>>;
type Manifold = InstanceType<Wasm['Manifold']>;
type LeafGeometry = (shape: Shape) => THREE.BufferGeometry;

const ready = new Map<string, THREE.BufferGeometry>();
const pending = new Map<string, Promise<THREE.BufferGeometry>>();
const listeners = new Set<() => void>();

/** Appelé quand un groupe a fini d'être calculé (la vue se redessine). */
export function onGroupGeometryReady(listener: () => void): void {
  listeners.add(listener);
}

/** Clé d'un groupe : ses enfants, son cadre et ses couleurs (les maillages par leur début et fin). */
function groupKey(shape: Shape): string {
  const { enfants, cadre, color, multicolore, lot } = shape;
  return JSON.stringify({ enfants, cadre, color, multicolore, lot }, (k, value: unknown) => {
    if (k === 'maillage' && typeof value === 'string') return `${value.length}:${value.slice(0, 48)}:${value.slice(-48)}`;
    return k === 'id' || k === 'nom' ? undefined : value;
  });
}

/** Géométrie (boîte unitaire) d'un groupe : calculée, ou provisoire pendant le calcul. */
export function groupGeometry(shape: Shape, leafGeometry: LeafGeometry): THREE.BufferGeometry {
  const key = groupKey(shape);
  const done = ready.get(key);
  if (done) return done;
  if (!pending.has(key)) {
    const job = evaluateGroup(shape, leafGeometry).then(
      (geometry) => {
        ready.set(key, geometry);
        pending.delete(key);
        for (const listener of listeners) listener();
        return geometry;
      },
      (error: unknown) => {
        console.error('Calcul du groupe impossible', error);
        const fallback = previewGeometry(shape, leafGeometry);
        ready.set(key, fallback);
        pending.delete(key);
        return fallback;
      },
    );
    pending.set(key, job);
  }
  return previewOf(key, shape, leafGeometry);
}

/** Attend que les groupes de ces formes soient calculés (vignettes). */
export async function groupsReady(shapes: readonly Shape[], leafGeometry: LeafGeometry): Promise<void> {
  await Promise.all(
    shapes.filter((s) => s.kind === 'groupe').map((s) => {
      groupGeometry(s, leafGeometry);
      return pending.get(groupKey(s)) ?? Promise.resolve();
    }),
  );
}

const previews = new Map<string, THREE.BufferGeometry>();
function previewOf(key: string, shape: Shape, leafGeometry: LeafGeometry): THREE.BufferGeometry {
  let geometry = previews.get(key);
  if (!geometry) {
    geometry = previewGeometry(shape, leafGeometry);
    previews.set(key, geometry);
  }
  return geometry;
}

/** Repère du cadre → boîte unitaire centrée. */
function normalization(shape: Shape): THREE.Matrix4 {
  const cadre = shape.cadre ?? { position: shape.position, size: shape.size };
  const c = centerOf(cadre);
  return new THREE.Matrix4()
    .makeScale(1 / cadre.size.x, 1 / cadre.size.y, 1 / cadre.size.z)
    .multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z));
}

const toMatrix4 = (shape: Shape) => new THREE.Matrix4().fromArray(shapeMatrix(shape));

/** Toutes les formes du groupe, solides seulement, sans calcul (aperçu immédiat). */
function previewGeometry(shape: Shape, leafGeometry: LeafGeometry): THREE.BufferGeometry {
  const positions: number[] = [];
  const visit = (s: Shape, parent: THREE.Matrix4) => {
    if (s.hole) return;
    const m = parent.clone().multiply(toMatrix4(s));
    if (s.kind === 'groupe') {
      // shapeMatrix d'un groupe place directement ses enfants (repère du cadre).
      for (const child of s.enfants ?? []) visit(child, m);
      return;
    }
    const source = leafGeometry(s);
    const geometry = (source.index ? source.toNonIndexed() : source.clone()).applyMatrix4(m);
    const points = geometry.getAttribute('position').array as Float32Array;
    if (m.determinant() < 0) {
      // Miroir : on remet les triangles dans le bon sens (faces vers l'extérieur).
      for (let i = 0; i < points.length; i += 9) for (let k = 0; k < 3; k++) [points[i + 3 + k], points[i + 6 + k]] = [points[i + 6 + k], points[i + 3 + k]];
    }
    // Pas de push(...points) : un gros maillage dépasse la pile d'appels.
    for (const value of points) positions.push(value);
    geometry.dispose();
  };
  const root = normalization(shape);
  for (const child of shape.enfants ?? []) visit(child, root);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** Géométrie Three.js → solide manifold (sommets fusionnés), ou null s'il n'est pas étanche. */
function toManifold(wasm: Wasm, source: THREE.BufferGeometry): Manifold | null {
  const onlyPositions = new THREE.BufferGeometry();
  onlyPositions.setAttribute('position', source.getAttribute('position'));
  if (source.index) onlyPositions.setIndex(source.index);
  const merged = mergeVertices(onlyPositions.index ? onlyPositions.toNonIndexed() : onlyPositions, 1e-5);
  const positions = merged.getAttribute('position').array as Float32Array;
  const index = merged.index!.array;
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

async function evaluateGroup(shape: Shape, leafGeometry: LeafGeometry): Promise<THREE.BufferGeometry> {
  const wasm = await loadWasm();
  const garbage: Manifold[] = [];
  const keep = (m: Manifold): Manifold => {
    garbage.push(m);
    return m;
  };
  // Couleur de chaque morceau d'origine (identifiant manifold → couleur).
  const colors = new Map<number, string>();
  const groupColor = shape.color;
  const leafSolids: THREE.BufferGeometry[] = [];

  /** Forme dans le repère de son parent ; color : couleur imposée par un groupe d'une seule couleur. */
  const evaluate = (s: Shape, color: string | null): Manifold | null => {
    let local: Manifold | null;
    if (s.kind === 'groupe') {
      const imposed = color ?? (s.multicolore ? null : s.color);
      const solids: Manifold[] = [];
      const holes: Manifold[] = [];
      for (const child of s.enfants ?? []) {
        const m = evaluate(child, imposed);
        if (m) (child.hole ? holes : solids).push(m);
      }
      if (solids.length === 0) local = holes.length ? keep(wasm.Manifold.union(holes)) : null;
      else {
        local = keep(wasm.Manifold.union(solids));
        if (holes.length) local = keep(local.subtract(keep(wasm.Manifold.union(holes))));
      }
    } else {
      const geometry = leafGeometry(s);
      const raw = toManifold(wasm, geometry);
      if (!raw) {
        // Maillage non étanche : il ne peut pas entrer dans le calcul, on le montre tel quel.
        if (!s.hole) leafSolids.push(geometry.clone().applyMatrix4(toMatrix4(s)));
        return null;
      }
      local = keep(keep(raw).asOriginal());
      // Les faces creusées par un perçage prennent la couleur du groupe, comme dans Tinkercad.
      colors.set(local.originalID(), s.hole ? (color ?? groupColor) : (color ?? s.color));
    }
    return local ? keep(local.transform(shapeMatrix(s) as never)) : null;
  };

  try {
    const solids: Manifold[] = [];
    const holes: Manifold[] = [];
    const imposed = shape.multicolore ? null : shape.color;
    for (const child of shape.enfants ?? []) {
      // Lot : les perçages ne creusent rien et ne s'impriment pas.
      if (shape.lot && child.hole) continue;
      const m = evaluate(child, imposed);
      if (m) (child.hole ? holes : solids).push(m);
    }
    let result: Manifold | null = solids.length ? keep(wasm.Manifold.union(solids)) : holes.length ? keep(wasm.Manifold.union(holes)) : null;
    if (result && solids.length && holes.length) result = keep(result.subtract(keep(wasm.Manifold.union(holes))));
    const geometry = new THREE.BufferGeometry();
    const positions: number[] = [];
    const vertexColors: number[] = [];
    const color = new THREE.Color();
    if (result && !result.isEmpty()) {
      const mesh = result.getMesh();
      const runIndex = mesh.runIndex ?? new Uint32Array([0, mesh.triVerts.length]);
      const runIds = mesh.runOriginalID ?? new Uint32Array([0]);
      for (let run = 0; run < runIds.length; run++) {
        color.set(colors.get(runIds[run]) ?? groupColor);
        for (let i = runIndex[run]; i < runIndex[run + 1]; i++) {
          const v = mesh.triVerts[i] * mesh.numProp;
          positions.push(mesh.vertProperties[v], mesh.vertProperties[v + 1], mesh.vertProperties[v + 2]);
          vertexColors.push(color.r, color.g, color.b);
        }
      }
    }
    for (const extra of leafSolids) {
      const flat = extra.index ? extra.toNonIndexed() : extra;
      const p = flat.getAttribute('position').array as Float32Array;
      for (const value of p) positions.push(value);
      color.set(groupColor);
      for (let i = 0; i < p.length / 3; i++) vertexColors.push(color.r, color.g, color.b);
    }
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(vertexColors, 3));
    geometry.applyMatrix4(normalization(shape));
    geometry.computeVertexNormals();
    return geometry;
  } finally {
    for (const m of garbage) m.delete();
  }
}
