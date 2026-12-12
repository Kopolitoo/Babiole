import * as THREE from 'three';
import type { Shape, ShapeKind } from '../core/document';
import { SHAPES } from '../core/shapes';
import { geometryOf } from './shapeGeometry';

const VIEW = new THREE.Vector3(1, -1.35, 0.95).normalize();

/**
 * Petit rendu hors écran pour les vignettes (bibliothèque, page des designs).
 * Un seul contexte WebGL, partagé ; sans WebGL, render renvoie null.
 */
export class ThumbnailRenderer {
  private renderer: THREE.WebGLRenderer | null = null;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100000);

  constructor() {
    this.camera.up.set(0, 0, 1);
    this.scene.add(new THREE.HemisphereLight('#ffffff', '#8a96a8', 1.7));
    const sun = new THREE.DirectionalLight('#ffffff', 1.7);
    sun.position.copy(new THREE.Vector3(80, -120, 200));
    this.scene.add(sun);
  }

  render(object: THREE.Object3D, size: number): string | null {
    if (!this.renderer) {
      try {
        this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
        this.renderer.setClearColor(0x000000, 0);
      } catch {
        return null;
      }
    }
    this.renderer.setSize(size, size, false);
    this.scene.add(object);
    object.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(object);
    if (box.isEmpty()) {
      this.scene.remove(object);
      return null;
    }
    const center = box.getCenter(new THREE.Vector3());
    const radius = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 1);
    const distance = (radius / Math.sin(THREE.MathUtils.degToRad(this.camera.fov / 2))) * 1.02;
    this.camera.position.copy(center).addScaledVector(VIEW, distance);
    this.camera.near = distance / 100;
    this.camera.far = distance * 4;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(center);
    this.renderer.render(this.scene, this.camera);
    this.scene.remove(object);
    return this.renderer.domElement.toDataURL('image/png');
  }
}

let shared: ThumbnailRenderer | null = null;
export function thumbnailRenderer(): ThumbnailRenderer {
  shared ??= new ThumbnailRenderer();
  return shared;
}

/** Objet Three.js des formes d'un design Babiole (pour une vignette). */
export function shapesObject(shapes: readonly Shape[]): THREE.Group {
  const group = new THREE.Group();
  for (const shape of shapes) {
    if (shape.masque) continue;
    const geometry = geometryOf(shape);
    const colored = shape.kind === 'groupe' && !shape.hole && geometry.hasAttribute('color');
    const material = new THREE.MeshStandardMaterial({
      color: colored ? '#ffffff' : shape.hole ? '#9aa4b1' : shape.color,
      vertexColors: colored,
      roughness: 0.55,
      transparent: shape.hole || !!shape.transparent,
      opacity: shape.hole ? 0.45 : shape.transparent ? 0.5 : 1,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.scale.set(shape.miroir ? -shape.size.x : shape.size.x, shape.size.y, shape.size.z);
    const r = shape.rotation ?? { x: 0, y: 0, z: 0 };
    const D = THREE.MathUtils.DEG2RAD;
    mesh.rotation.set(r.x * D, r.y * D, r.z * D, 'XYZ');
    mesh.position.set(shape.position.x, shape.position.y, shape.position.z + shape.size.z / 2);
    group.add(mesh);
  }
  return group;
}

/** Libère les matériaux (les géométries unitaires sont partagées et gardées). */
export function disposeMaterials(object: THREE.Object3D): void {
  object.traverse((child) => {
    if (child instanceof THREE.Mesh) (child.material as THREE.Material).dispose();
  });
}

/** Vignettes des formes de la bibliothèque. */
export function shapeThumbnails(size = 160): Map<ShapeKind, string> {
  const images = new Map<ShapeKind, string>();
  const renderer = thumbnailRenderer();
  for (const spec of SHAPES) {
    const object = shapesObject([{ id: 0, kind: spec.kind, size: spec.size, position: { x: 0, y: 0, z: 0 }, color: spec.color, hole: false }]);
    const image = renderer.render(object, size);
    disposeMaterials(object);
    if (image) images.set(spec.kind, image);
  }
  return images;
}
