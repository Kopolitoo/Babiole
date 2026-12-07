import * as THREE from 'three';
import { buildItems, type RenderItem, type TcDesignFile, type ViewerMode } from '../core/tinkercad';
import { presetGeometry } from './tinkercadPrimitives';

const HOLE_COLOR = '#9aa4b1';

function decodePositions(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Float32Array(bytes.buffer);
}

/** Construit l'objet Three.js d'un design Tinkercad, prêt à être affiché par la vue. */
export function buildDesignObject(design: TcDesignFile, mode: ViewerMode): { object: THREE.Group; missing: number } {
  const group = new THREE.Group();
  group.name = `tinkercad:${design.id}`;
  const meshCache = new Map<string, THREE.BufferGeometry>();
  let missing = 0;

  const geometryFor = (item: RenderItem): THREE.BufferGeometry | null => {
    const source = item.source;
    if (source.type === 'preset') return presetGeometry(source.id, source.params);
    if (source.type === 'missing') return null;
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

  for (const item of buildItems(design, mode)) {
    const geometry = geometryFor(item);
    const matrix = new THREE.Matrix4().fromArray(item.matrix);
    if (!geometry) {
      // Forme sans géométrie connue : un repère rouge à son emplacement.
      missing++;
      const marker = new THREE.Mesh(new THREE.OctahedronGeometry(3), new THREE.MeshBasicMaterial({ color: '#ff3b30', wireframe: true }));
      marker.applyMatrix4(matrix);
      marker.userData.label = item.label;
      group.add(marker);
      continue;
    }
    const material = new THREE.MeshStandardMaterial({
      color: item.hole ? HOLE_COLOR : item.color,
      roughness: 0.55,
      side: THREE.DoubleSide,
      transparent: item.hole || item.opacity < 1,
      opacity: item.hole ? 0.35 : item.opacity,
      depthWrite: !item.hole,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(matrix);
    mesh.userData.label = item.label;
    group.add(mesh);
  }
  return { object: group, missing };
}

export function disposeObject(object: THREE.Object3D): void {
  object.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry.dispose();
      (child.material as THREE.Material).dispose();
    }
  });
}
