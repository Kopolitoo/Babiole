import * as THREE from 'three';
import type { ShapeKind } from '../core/document';
import { SHAPES } from '../core/shapes';
import { unitGeometry } from './shapeGeometry';

/**
 * Vignettes des formes de la bibliothèque, dessinées une fois au démarrage
 * avec le même rendu que la scène. Sans WebGL, la bibliothèque garde ses noms.
 */
export function shapeThumbnails(size = 160): Map<ShapeKind, string> {
  const images = new Map<ShapeKind, string>();
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  } catch {
    return images;
  }
  renderer.setSize(size, size, false);
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#ffffff', '#8a96a8', 1.7));
  const sun = new THREE.DirectionalLight('#ffffff', 1.7);
  sun.position.set(80, -120, 200);
  scene.add(sun);
  const camera = new THREE.PerspectiveCamera(30, 1, 1, 1000);
  camera.up.set(0, 0, 1);

  for (const spec of SHAPES) {
    const material = new THREE.MeshStandardMaterial({ color: spec.color, roughness: 0.55 });
    const mesh = new THREE.Mesh(unitGeometry(spec.kind), material);
    mesh.scale.set(spec.size.x, spec.size.y, spec.size.z);
    scene.add(mesh);
    camera.position.set(1, -1.35, 0.95).setLength(68);
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
    images.set(spec.kind, renderer.domElement.toDataURL('image/png'));
    scene.remove(mesh);
    material.dispose();
  }
  renderer.dispose();
  renderer.forceContextLoss();
  return images;
}
