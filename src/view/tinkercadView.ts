import * as THREE from 'three';
import { buildItems, csgTree, pieceItemsOf, type CsgNode, type ItemSource, type RenderItem, type TcDesignFile, type ViewerMode } from '../core/tinkercad';
import { evaluateCsg } from './tinkercadCsg';
import { decodePositions } from '../core/meshData';
import { presetGeometry } from './tinkercadPrimitives';

const HOLE_COLOR = '#9aa4b1';

export interface DesignObject {
  object: THREE.Group;
  /** Un groupe par objet de premier niveau, dans l'ordre : le numéro affiché est l'indice + 1. */
  objects: THREE.Group[];
  /** Se termine quand les groupes à calculer sont prêts ; donne le nombre de pièces ignorées. */
  ready: Promise<{ computed: number; ignored: number; failed: number }>;
}

/** Construit l'objet Three.js d'un design Tinkercad, prêt à être affiché par la vue. */
export function buildDesignObject(design: TcDesignFile, mode: ViewerMode): DesignObject {
  const group = new THREE.Group();
  group.name = `tinkercad:${design.id}`;
  const meshCache = new Map<string, THREE.BufferGeometry>();
  const objects = new Map<string, THREE.Group>();
  const objectOf = (topId: string, label: string): THREE.Group => {
    let object = objects.get(topId);
    if (!object) {
      object = new THREE.Group();
      object.userData.objectNumber = objects.size + 1;
      object.userData.label = label;
      object.userData.topId = topId;
      objects.set(topId, object);
      group.add(object);
    }
    return object;
  };

  const geometryOf = (source: ItemSource | null): THREE.BufferGeometry | null => {
    if (!source) return null;
    if (source.type === 'preset') return presetGeometry(source.id, source.params);
    if (source.type !== 'mesh') return null;
    let geometry = meshCache.get(source.cle);
    if (!geometry) {
      const data = design.maillages[source.cle];
      if (!data) return null;
      geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(decodePositions(data), 3));
      geometry.computeVertexNormals();
      meshCache.set(source.cle, geometry);
    }
    return geometry;
  };

  const addMesh = (geometry: THREE.BufferGeometry, item: RenderItem, matrix: THREE.Matrix4) => {
    const material = new THREE.MeshStandardMaterial({
      color: item.hole ? HOLE_COLOR : item.color,
      roughness: 0.55,
      side: THREE.DoubleSide,
      transparent: item.hole || item.opacity < 1,
      opacity: item.hole ? 0.35 : item.opacity,
      depthWrite: !item.hole,
      polygonOffset: true,
      polygonOffsetFactor: 1,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(matrix);
    mesh.userData.label = item.label;
    mesh.userData.hole = item.hole;
    objectOf(item.topId, item.label).add(mesh);
  };

  const addItem = (item: RenderItem) => {
    const matrix = new THREE.Matrix4().fromArray(item.matrix);
    const geometry = geometryOf(item.source);
    if (!geometry) {
      // Forme sans géométrie connue : un repère rouge à son emplacement.
      const marker = new THREE.Mesh(new THREE.OctahedronGeometry(3), new THREE.MeshBasicMaterial({ color: '#ff3b30', wireframe: true }));
      marker.applyMatrix4(matrix);
      marker.userData.label = item.label;
      objectOf(item.topId, item.label).add(marker);
      return;
    }
    addMesh(geometry, item, matrix);
  };

  const pending: Promise<{ ignored: number; failed: boolean }>[] = [];
  for (const item of buildItems(design, mode)) {
    objectOf(item.topId, item.label); // garde l'ordre des objets même si le calcul finit plus tard
    if (item.source.type !== 'csg') {
      addItem(item);
      continue;
    }
    const tree = csgTree(design, item.nodeId);
    if (!tree) continue;
    // Le calcul part de la position absolue de l'objet.
    const placed: CsgNode = { ...tree, matrix: item.matrix };
    pending.push(
      evaluateCsg(placed, (node) => geometryOf(node.source))
        .catch(() => null)
        .then((result) => {
          if (result) {
            addMesh(result.geometry, item, new THREE.Matrix4());
            return { ignored: result.ignored, failed: false };
          }
          // Calcul impossible : on montre ses pièces.
          for (const piece of pieceItemsOf(design, item.nodeId)) addItem(piece);
          return { ignored: 0, failed: true };
        }),
    );
  }

  const ready = Promise.all(pending).then((results) => ({
    computed: results.filter((r) => !r.failed).length,
    ignored: results.reduce((n, r) => n + r.ignored, 0),
    failed: results.filter((r) => r.failed).length,
  }));
  return { object: group, objects: [...objects.values()], ready };
}

export function disposeObject(object: THREE.Object3D): void {
  object.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry.dispose();
      (child.material as THREE.Material).dispose();
    }
  });
}
