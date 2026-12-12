import { onGroupGeometryReady } from './groupGeometry';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import type { Shape, ShapeInit, Vec3 } from '../core/document';
import type { CameraControl, Editor } from '../core/editor';
import type { Projection, ViewName } from '../core/parser';
import { edgesOf, geometryOf, unitEdges } from './shapeGeometry';
import { ToolHandles } from './toolHandles';
import type { ToolName } from '../core/parser';

const WORKPLANE_SIZE = 200; // mm
const HOME_TARGET = new THREE.Vector3(0, 0, 0);

const VIEW_DIRECTIONS: Record<ViewName, THREE.Vector3> = {
  dessus: new THREE.Vector3(0, -0.001, 1),
  dessous: new THREE.Vector3(0, -0.001, -1),
  face: new THREE.Vector3(0, -1, 0),
  arriere: new THREE.Vector3(0, 1, 0),
  gauche: new THREE.Vector3(-1, 0, 0),
  droite: new THREE.Vector3(1, 0, 0),
  iso: new THREE.Vector3(1, -1.4, 1.1),
};

/** Fantôme des poignées Aligner / Miroir : le résultat, translucide. */
const GHOST_MATERIAL = new THREE.MeshBasicMaterial({ color: '#2f80ed', transparent: true, opacity: 0.3, depthWrite: false });

interface ShapeView {
  group: THREE.Group;
  mesh: THREE.Mesh;
  edges: THREE.LineSegments;
  label: CSS2DObject;
}

export class Viewport implements CameraControl {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly labels = new CSS2DRenderer();
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(45, 1, 1, 5000);
  /** Caméra de la vue 2D ; la caméra en perspective garde la position de référence. */
  private readonly ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, -50000, 50000);
  private active: THREE.PerspectiveCamera | THREE.OrthographicCamera = this.camera;
  /** Distance qui donne, en vue 2D au zoom 1, la même taille qu'en perspective. */
  private orthoDistance = 200;
  private readonly controls: OrbitControls;
  private readonly views = new Map<number, ShapeView>();
  private readonly raycaster = new THREE.Raycaster();
  private pointerDown: { x: number; y: number } | null = null;
  /** Clic sur un objet de la visionneuse (numéro, ou null pour le vide). */
  onOverlayPick: ((number: number | null, additive: boolean) => void) | null = null;
  /** Objet affiché à la place de la scène de l'éditeur (visionneuse Tinkercad). */
  private overlay: THREE.Object3D | null = null;
  /** Poignées des outils Aligner et Miroir ; `onHandle` reçoit leur phrase. */
  private readonly handles: ToolHandles;
  onHandle: ((phrase: string) => void) | null = null;
  /** Forme en cours de pose (glisser-déposer depuis la bibliothèque, ou « placer cube »). */
  private placement: { shape: ShapeInit; phrase: string; ghost: THREE.Object3D; at: Vec3 | null; rotation: Vec3 | null } | null = null;
  /** Face visée pendant la pose, éclairée pour montrer où la forme va se coller. */
  private readonly faceLight = new THREE.Mesh(
    new THREE.BufferGeometry(),
    new THREE.MeshBasicMaterial({
      color: '#ffe14d', transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }),
  );
  /** Contour de la face éclairée, pour la distinguer même sur une forme jaune. */
  private readonly faceOutline = new THREE.LineSegments(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color: '#1f5bd6', depthTest: false, transparent: true }),
  );
  private faceLightKey = '';

  /**
   * @param onPick appelé quand l'utilisateur vise une forme (ou le vide, avec null).
   *   `additive` vaut true avec Maj ou Ctrl enfoncé.
   */
  constructor(
    private readonly container: HTMLElement,
    private readonly editor: Editor,
    private readonly onPick: (id: number | null, additive: boolean) => void,
  ) {
    THREE.Object3D.DEFAULT_UP.set(0, 0, 1);
    this.camera.up.set(0, 0, 1);
    this.ortho.up.set(0, 0, 1);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(window.devicePixelRatio);
    container.appendChild(this.renderer.domElement);

    this.labels.domElement.className = 'labels-layer';
    container.appendChild(this.labels.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.addEventListener('change', () => {
      for (const listener of this.cameraListeners) listener();
    });
    this.controls.enableDamping = true;
    this.controls.target.copy(HOME_TARGET);

    this.buildEnvironment();
    this.setView('iso');
    this.handles = new ToolHandles(container, editor, (phrase) => this.onHandle?.(phrase), (shape) => this.ghostOf(shape));
    this.scene.add(this.handles.root);

    editor.doc.onChange(() => this.syncShapes());
    // Un groupe calculé (trous creusés) remplace son aperçu.
    onGroupGeometryReady(() => this.syncShapes());
    editor.onSelectionChange(() => this.syncSelection());
    editor.camera = this;

    this.renderer.domElement.addEventListener('pointerdown', (e) => {
      this.pointerDown = { x: e.clientX, y: e.clientY };
    });
    this.renderer.domElement.addEventListener('pointerup', (e) => this.handleClick(e));
    // Pose d'une forme : elle suit le pointeur (le regard) ; glisser-déposer depuis la bibliothèque.
    this.renderer.domElement.addEventListener('pointermove', (e) => this.followPointer(e.clientX, e.clientY));
    container.addEventListener('dragover', (e) => {
      if (!this.placement) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      this.followPointer(e.clientX, e.clientY);
    });
    container.addEventListener('dragleave', (e) => {
      if (this.placement && !container.contains(e.relatedTarget as Node | null)) {
        this.placement.ghost.visible = false;
        this.faceLight.visible = false;
      }
    });
    container.addEventListener('drop', (e) => {
      if (!this.placement) return;
      e.preventDefault();
      // La forme est posée : le dépôt ne doit pas aussi passer pour un fichier à importer.
      e.stopPropagation();
      this.followPointer(e.clientX, e.clientY);
      this.commitPlacement();
    });

    new ResizeObserver(() => this.resize()).observe(container);
    this.resize();
    this.renderer.setAnimationLoop(() => {
      this.controls.update();
      this.handles.update(this.active, this.container.clientWidth || 1, this.container.clientHeight || 1);
      this.renderer.render(this.scene, this.active);
      this.labels.render(this.scene, this.active);
    });
  }

  get projection(): Projection {
    return this.active === this.ortho ? 'orthogonale' : 'perspective';
  }

  setProjection(mode: Projection): void {
    if (mode === this.projection) return;
    if (mode === 'orthogonale') {
      this.active = this.ortho;
      this.pushToOrtho();
    } else {
      this.pullFromOrtho();
      this.active = this.camera;
    }
    this.controls.object = this.active;
    this.controls.update();
    for (const listener of this.projectionListeners) listener();
  }

  /** Appelé à chaque mouvement de caméra (cube de vue). */
  onCameraChange(listener: () => void): void {
    this.cameraListeners.add(listener);
  }

  private readonly cameraListeners = new Set<() => void>();

  /** Rotation monde → caméra active (matrice 4 × 4 rangée par colonnes, sans translation). */
  cameraRotation(): number[] {
    this.active.updateMatrixWorld();
    const m = new THREE.Matrix4().extractRotation(this.active.matrixWorldInverse);
    return m.toArray();
  }

  setDirection(direction: Vec3): void {
    const d = new THREE.Vector3(direction.x, direction.y, direction.z);
    // Tout droit au-dessus ou au-dessous : un soupçon d'avant, pour garder le haut de l'écran.
    if (direction.x === 0 && direction.y === 0) d.y = -0.001;
    this.pullFromOrtho();
    const distance = Math.max(this.camera.position.distanceTo(this.controls.target), this.overlay ? 20 : 150);
    this.camera.position.copy(this.controls.target).addScaledVector(d.normalize(), distance);
    this.pushToOrtho();
    this.controls.update();
  }

  onProjectionChange(listener: () => void): void {
    this.projectionListeners.add(listener);
  }

  private readonly projectionListeners = new Set<() => void>();

  /** En vue 2D : reporte la position et le zoom de la caméra orthogonale sur celle en perspective. */
  private pullFromOrtho(): void {
    if (this.active !== this.ortho) return;
    const direction = this.ortho.position.clone().sub(this.controls.target).normalize();
    this.camera.position.copy(this.controls.target).addScaledVector(direction, this.orthoDistance / this.ortho.zoom);
    this.camera.updateMatrixWorld();
  }

  /** En vue 2D : place la caméra orthogonale comme celle en perspective, à taille égale. */
  private pushToOrtho(): void {
    if (this.active !== this.ortho) return;
    this.orthoDistance = this.camera.position.distanceTo(this.controls.target);
    this.ortho.position.copy(this.camera.position);
    this.ortho.zoom = 1;
    this.updateOrthoFrustum();
    this.ortho.lookAt(this.controls.target);
  }

  private updateOrthoFrustum(): void {
    const half = this.orthoDistance * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    this.ortho.top = half;
    this.ortho.bottom = -half;
    this.ortho.left = -half * this.camera.aspect;
    this.ortho.right = half * this.camera.aspect;
    this.ortho.updateProjectionMatrix();
  }

  setView(view: ViewName): void {
    this.pullFromOrtho();
    const distance = Math.max(this.camera.position.distanceTo(this.controls.target), this.overlay ? 20 : 150);
    const direction = VIEW_DIRECTIONS[view].clone().normalize();
    this.camera.position.copy(this.controls.target).addScaledVector(direction, view === 'iso' && !this.overlay ? 200 : distance);
    this.pushToOrtho();
    this.controls.update();
  }

  zoom(direction: 'in' | 'out'): void {
    this.pullFromOrtho();
    const factor = direction === 'in' ? 0.7 : 1 / 0.7;
    const offset = this.camera.position.clone().sub(this.controls.target).multiplyScalar(factor);
    const length = THREE.MathUtils.clamp(offset.length(), 5, Math.max(3000, this.camera.far / 2));
    this.camera.position.copy(this.controls.target).add(offset.setLength(length));
    this.pushToOrtho();
    this.controls.update();
  }

  /**
   * Affiche un objet à la place des formes de l'éditeur (ou revient à l'éditeur avec null)
   * et cadre la caméra dessus.
   */
  setOverlay(object: THREE.Object3D | null): void {
    if (this.overlay) this.scene.remove(this.overlay);
    this.overlay = object;
    this.handles.setHidden(object !== null);
    for (const view of this.views.values()) {
      view.group.visible = object === null;
      view.label.visible = object === null;
    }
    if (!object) {
      this.controls.target.copy(HOME_TARGET);
      this.setView('iso');
      return;
    }
    this.scene.add(object);
    object.updateMatrixWorld(true);
    this.frameBox(new THREE.Box3().setFromObject(object));
  }

  /** Cadre toutes les formes de l'éditeur (après l'ouverture d'un design). */
  frameAll(): void {
    if (this.overlay) return;
    const box = new THREE.Box3();
    for (const view of this.views.values()) {
      view.group.updateMatrixWorld(true);
      box.expandByObject(view.group);
    }
    if (box.isEmpty()) {
      this.controls.target.copy(HOME_TARGET);
      this.setView('iso');
      return;
    }
    // Petits designs : la vue habituelle suffit et garde le plan de travail en entier.
    if (box.max.length() < 100 && box.min.length() < 100) {
      this.controls.target.copy(HOME_TARGET);
      this.setView('iso');
      return;
    }
    this.frameBox(box);
  }

  /** Bouton « Cadrer » : la sélection, ou toute la scène, remplit la vue. */
  frame(ids: number[]): void {
    if (this.overlay) {
      this.frameBox(new THREE.Box3().setFromObject(this.overlay), true);
      return;
    }
    const box = new THREE.Box3();
    for (const [id, view] of this.views) {
      if (ids.length > 0 && !ids.includes(id)) continue;
      view.group.updateMatrixWorld(true);
      box.expandByObject(view.group);
    }
    if (box.isEmpty()) {
      this.controls.target.copy(HOME_TARGET);
      this.setView('iso');
      return;
    }
    this.frameBox(box, true);
  }

  /** @param keepDirection garde l'angle de vue actuel (sinon vue iso). */
  private frameBox(box: THREE.Box3, keepDirection = false): void {
    if (box.isEmpty()) return;
    this.pullFromOrtho();
    const current = this.camera.position.clone().sub(this.controls.target);
    const center = box.getCenter(new THREE.Vector3());
    const radius = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 10);
    // « Cadrer » rapproche 1,6 fois plus qu'avant (demande de Kopolito) : l'objet remplit la vue sans passer sous l'inspecteur.
    const distance = radius / Math.sin(THREE.MathUtils.degToRad(this.camera.fov / 2)) * (keepDirection ? 1.0 : 1.1);
    this.camera.far = Math.max(5000, distance * 4);
    this.camera.updateProjectionMatrix();
    this.controls.target.copy(center);
    const direction = keepDirection && current.lengthSq() > 1e-9 ? current.normalize() : VIEW_DIRECTIONS.iso.clone().normalize();
    this.camera.position.copy(center).addScaledVector(direction, distance);
    this.pushToOrtho();
    this.controls.update();
  }

  private buildEnvironment(): void {
    this.scene.background = new THREE.Color('#eef2f6');

    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(WORKPLANE_SIZE, WORKPLANE_SIZE),
      new THREE.MeshBasicMaterial({ color: '#2b74c9', transparent: true, opacity: 0.12, depthWrite: false }),
    );
    plane.renderOrder = -1;
    this.scene.add(plane);

    const fine = new THREE.GridHelper(WORKPLANE_SIZE, WORKPLANE_SIZE / 5, '#9db3cc', '#9db3cc');
    const coarse = new THREE.GridHelper(WORKPLANE_SIZE, WORKPLANE_SIZE / 50, '#4a6c93', '#4a6c93');
    for (const grid of [fine, coarse]) {
      grid.rotateX(Math.PI / 2); // GridHelper est horizontal en Y-up ; on le couche sur XY
      this.scene.add(grid);
    }

    const axes = new THREE.AxesHelper(30);
    axes.position.z = 0.05;
    this.scene.add(axes);

    this.scene.add(new THREE.HemisphereLight('#ffffff', '#8a96a8', 1.6));
    const sun = new THREE.DirectionalLight('#ffffff', 1.6);
    sun.position.set(80, -120, 200);
    this.scene.add(sun);
  }

  private syncShapes(): void {
    const shapes = this.editor.doc.all();
    const alive = new Set(shapes.map((s) => s.id));
    for (const [id, view] of this.views) {
      if (!alive.has(id)) {
        view.label.element.remove();
        this.scene.remove(view.group);
        (view.mesh.material as THREE.Material).dispose();
        this.views.delete(id);
      }
    }
    for (const shape of shapes) {
      const view = this.views.get(shape.id) ?? this.createView(shape);
      this.applyShape(view, shape);
      view.group.visible = this.overlay === null && !shape.masque;
      view.label.visible = this.overlay === null && !shape.masque;
      view.label.element.classList.toggle('locked', !!shape.verrouille);
      view.label.element.title = shape.verrouille ? `Forme ${shape.id}, verrouillée` : '';
    }
    this.syncSelection();
  }

  private createView(shape: Shape): ShapeView {
    const mesh = new THREE.Mesh(geometryOf(shape), new THREE.MeshStandardMaterial({ roughness: 0.55 }));
    mesh.userData.shapeId = shape.id;
    const edges = new THREE.LineSegments(unitEdges(shape.kind), new THREE.LineBasicMaterial({ color: '#0b2c5c' }));

    // Grosse étiquette numérotée, cliquable : cible facile au regard et nom pour la voix.
    const badge = document.createElement('button');
    badge.type = 'button';
    badge.className = 'shape-badge';
    badge.textContent = String(shape.id);
    badge.setAttribute('aria-label', `Forme ${shape.id}`);
    badge.addEventListener('click', (e) => this.onPick(shape.id, e.shiftKey || e.ctrlKey));
    const label = new CSS2DObject(badge);

    const group = new THREE.Group();
    group.add(mesh, edges, label);
    this.scene.add(group);
    const view = { group, mesh, edges, label };
    this.views.set(shape.id, view);
    return view;
  }

  get placing(): string | null {
    return this.placement?.phrase ?? null;
  }

  startPlacement(shape: ShapeInit | null, phrase: string): void {
    if (this.placement) this.scene.remove(this.placement.ghost);
    this.placement = null;
    this.faceLight.visible = false;
    if (!this.faceLight.parent) {
      this.faceLight.renderOrder = 2;
      this.faceOutline.renderOrder = 3;
      this.faceLight.add(this.faceOutline);
      this.scene.add(this.faceLight);
    }
    this.renderer.domElement.classList.remove('placing');
    if (!shape) return;
    const ghost = this.ghostOf({ ...shape, id: 0 });
    ghost.visible = false;
    this.scene.add(ghost);
    this.placement = { shape, phrase, ghost, at: null, rotation: null };
    this.renderer.domElement.classList.add('placing');
  }

  /**
   * Place le fantôme sous le pointeur : sur la face d'une forme visée (le dessous de la
   * forme collé à la face, son axe vertical selon la normale), sinon sur le plan de
   * travail, au millimètre près.
   */
  private followPointer(clientX: number, clientY: number): void {
    const placement = this.placement;
    if (!placement || this.overlay) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const pointer = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(pointer, this.active);
    const meshes = [...this.views.values()].filter((v) => v.group.visible).map((v) => v.mesh);
    const hit = this.raycaster.intersectObjects(meshes, false)[0];
    this.lightFace(hit);
    if (hit?.face) {
      const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize();
      if (normal.z < 0.999) {
        this.showGhost(placement, ...onFace(hit.point, normal, placement.shape.size.z));
        return;
      }
      const p = hit.point;
      this.showGhost(placement, { x: Math.round(p.x), y: Math.round(p.y), z: Math.max(0, Math.round(p.z * 10) / 10) }, null);
      return;
    }
    const point = this.raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), new THREE.Vector3());
    if (!point) {
      this.faceLight.visible = false;
      placement.ghost.visible = false;
      placement.at = null;
      return;
    }
    this.showGhost(placement, { x: Math.round(point.x), y: Math.round(point.y), z: 0 }, null);
  }

  /**
   * Éclaire la face visée : tous les triangles de la forme dans le même plan que le
   * triangle sous le pointeur (une facette seulement sur une surface courbe).
   */
  private lightFace(hit: THREE.Intersection | undefined): void {
    if (!hit?.face || hit.faceIndex == null || !(hit.object instanceof THREE.Mesh)) {
      this.faceLight.visible = false;
      this.faceLightKey = '';
      return;
    }
    const mesh = hit.object;
    const key = `${mesh.uuid}:${mesh.geometry.uuid}:${hit.faceIndex}:${mesh.matrixWorld.elements.join(',')}`;
    if (key === this.faceLightKey) {
      this.faceLight.visible = true;
      return;
    }
    this.faceLightKey = key;
    const matrix = mesh.matrixWorld;
    const normal = hit.face.normal.clone().transformDirection(matrix).normalize();
    const offset = normal.dot(hit.point);
    const position = mesh.geometry.getAttribute('position');
    const index = mesh.geometry.getIndex();
    const count = index ? index.count : position.count;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), e = new THREE.Vector3();
    const out: number[] = [];
    // Tolérance du plan : 0,05 mm, ou un millième de la taille de la forme.
    const radius = mesh.geometry.boundingSphere?.radius ?? 1;
    const tolerance = Math.max(0.05, radius * 1e-3);
    for (let i = 0; i + 2 < count; i += 3) {
      const at = (k: number) => (index ? index.getX(i + k) : i + k);
      a.fromBufferAttribute(position, at(0)).applyMatrix4(matrix);
      b.fromBufferAttribute(position, at(1)).applyMatrix4(matrix);
      c.fromBufferAttribute(position, at(2)).applyMatrix4(matrix);
      n.subVectors(c, b).cross(e.subVectors(a, b));
      if (n.lengthSq() < 1e-12) continue;
      n.normalize();
      if (Math.abs(n.dot(normal)) < 0.9995) continue;
      if (Math.abs(normal.dot(a) - offset) > tolerance || Math.abs(normal.dot(b) - offset) > tolerance || Math.abs(normal.dot(c) - offset) > tolerance) continue;
      out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    }
    this.faceLight.geometry.dispose();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
    this.faceLight.geometry = geometry;
    // Contour : les arêtes qui n'appartiennent qu'à un seul triangle de la face.
    const edges = new Map<string, number[]>();
    const round = (i: number) => `${out[i].toFixed(3)},${out[i + 1].toFixed(3)},${out[i + 2].toFixed(3)}`;
    for (let t = 0; t < out.length; t += 9) {
      for (const [i, j] of [[0, 3], [3, 6], [6, 0]]) {
        const ka = round(t + i), kb = round(t + j);
        const key = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
        if (edges.has(key)) edges.delete(key);
        else edges.set(key, [out[t + i], out[t + i + 1], out[t + i + 2], out[t + j], out[t + j + 1], out[t + j + 2]]);
      }
    }
    this.faceOutline.geometry.dispose();
    const outline = new THREE.BufferGeometry();
    outline.setAttribute('position', new THREE.Float32BufferAttribute([...edges.values()].flat(), 3));
    this.faceOutline.geometry = outline;
    this.faceLight.visible = out.length > 0;
  }

  private showGhost(placement: NonNullable<Viewport['placement']>, at: Vec3, rotation: Vec3 | null): void {
    placement.at = at;
    placement.rotation = rotation;
    const shape: Shape = { ...placement.shape, id: 0, position: at };
    if (rotation) shape.rotation = rotation;
    this.place(placement.ghost, placement.ghost.children[0], shape);
    placement.ghost.visible = true;
  }

  /** Triangles de ces formes, en millimètres dans le repère de la scène (export STL). */
  triangles(ids: number[]): Float32Array {
    const out: number[] = [];
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (const id of ids) {
      const view = this.views.get(id);
      if (!view) continue;
      view.mesh.updateWorldMatrix(true, false);
      const matrix = view.mesh.matrixWorld;
      // Miroir (échelle négative) : on inverse l'ordre des sommets pour garder les faces dehors.
      const flip = matrix.determinant() < 0;
      const position = view.mesh.geometry.getAttribute('position');
      const index = view.mesh.geometry.getIndex();
      const count = index ? index.count : position.count;
      for (let i = 0; i + 2 < count; i += 3) {
        const at = (k: number) => (index ? index.getX(i + k) : i + k);
        a.fromBufferAttribute(position, at(0)).applyMatrix4(matrix);
        b.fromBufferAttribute(position, at(1)).applyMatrix4(matrix);
        c.fromBufferAttribute(position, at(2)).applyMatrix4(matrix);
        if (flip) out.push(a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z);
        else out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      }
    }
    return new Float32Array(out);
  }

  /** Pose la forme où est le fantôme (phrase « placer cube en x y z », donc annulable). */
  private commitPlacement(): boolean {
    const placement = this.placement;
    if (!placement?.at) return false;
    const { x, y, z } = placement.at;
    const r = placement.rotation;
    this.onHandle?.(`placer ${placement.phrase} en ${x} ${y} ${z}${r ? ` rotation ${r.x} ${r.y} ${r.z}` : ''}`);
    return true;
  }

  /** Outil ouvert : Aligner et Miroir montrent leurs poignées autour de la sélection. */
  setTool(tool: ToolName | null): void {
    this.handles.setTool(tool);
  }

  /** Forme translucide, pour l'aperçu des poignées. */
  private ghostOf(shape: Shape): THREE.Object3D {
    const group = new THREE.Group();
    const mesh = new THREE.Mesh(geometryOf(shape), GHOST_MATERIAL);
    mesh.renderOrder = 2;
    group.add(mesh);
    this.place(group, mesh, shape);
    return group;
  }

  /** Position, taille, rotation et miroir d'une forme sur son objet 3D. */
  private place(group: THREE.Object3D, mesh: THREE.Object3D, shape: Shape): void {
    const { x, y, z } = shape.size;
    group.position.set(shape.position.x, shape.position.y, shape.position.z + z / 2);
    // Miroir : x propre inversé ; Three.js retourne alors les faces de lui-même.
    mesh.scale.set(shape.miroir ? -x : x, y, z);
    const r = shape.rotation ?? { x: 0, y: 0, z: 0 };
    const D = THREE.MathUtils.DEG2RAD;
    mesh.rotation.set(r.x * D, r.y * D, r.z * D, 'XYZ');
  }

  private applyShape(view: ShapeView, shape: Shape): void {
    const { z } = shape.size;
    // Un même numéro peut changer de forme (ouverture d'un autre design) : géométrie à jour.
    view.mesh.geometry = geometryOf(shape);
    view.edges.geometry = edgesOf(shape);
    this.place(view.group, view.mesh, shape);
    view.edges.scale.copy(view.mesh.scale);
    view.edges.rotation.copy(view.mesh.rotation);
    view.label.position.set(0, 0, z / 2 + 4);
    const material = view.mesh.material as THREE.MeshStandardMaterial;
    // Groupe : chaque face a sa couleur (couleurs des formes, ou celle du groupe).
    const colored = shape.kind === 'groupe' && !shape.hole && view.mesh.geometry.hasAttribute('color');
    if (material.vertexColors !== colored) {
      material.vertexColors = colored;
      material.needsUpdate = true;
    }
    material.color.set(colored ? '#ffffff' : shape.hole ? '#9aa4b1' : shape.color);
    const seeThrough = shape.hole || !!shape.transparent;
    if (material.transparent !== seeThrough) material.needsUpdate = true;
    material.transparent = seeThrough;
    material.opacity = shape.hole ? 0.45 : shape.transparent ? 0.5 : 1;
    material.depthWrite = !seeThrough;
  }

  private syncSelection(): void {
    for (const [id, view] of this.views) {
      const selected = this.editor.isSelected(id);
      view.edges.visible = selected;
      (view.mesh.material as THREE.MeshStandardMaterial).emissive.set(selected ? '#1f4f8f' : '#000000');
      view.label.element.classList.toggle('selected', selected);
    }
  }

  private handleClick(event: PointerEvent): void {
    const start = this.pointerDown;
    this.pointerDown = null;
    // Un glissé fait tourner la caméra : ce n'est pas un clic de sélection.
    if (!start || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6) return;
    if (this.placement) {
      this.followPointer(event.clientX, event.clientY);
      this.commitPlacement();
      return;
    }
    const rect = this.renderer.domElement.getBoundingClientRect();
    const pointer = new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(pointer, this.active);
    if (this.overlay) {
      // Visionneuse : on vise un objet du design (numéro porté par son groupe).
      let hit: THREE.Object3D | null = this.raycaster.intersectObject(this.overlay, true)[0]?.object ?? null;
      while (hit && hit.userData.objectNumber === undefined) hit = hit.parent;
      this.onOverlayPick?.((hit?.userData.objectNumber as number | undefined) ?? null, event.shiftKey || event.ctrlKey);
      return;
    }
    const meshes = [...this.views.values()].filter((v) => v.group.visible).map((v) => v.mesh);
    const hit = this.raycaster.intersectObjects(meshes, false)[0];
    const id = hit?.object.userData.shapeId as number | undefined;
    this.onPick(id ?? null, event.shiftKey || event.ctrlKey);
  }

  private resize(): void {
    const { clientWidth: width, clientHeight: height } = this.container;
    if (width === 0 || height === 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.updateOrthoFrustum();
    this.renderer.setSize(width, height);
    this.labels.setSize(width, height);
  }
}

/** Arrondi qui évite « -0 » dans les phrases. */
function round(value: number, step: number): number {
  return Number((Math.round(value / step) * step).toFixed(2)) + 0;
}

/**
 * Forme collée sur une face de normale `normal` au point `point` : son axe vertical suit la
 * normale et le centre de son dessous est sur le point. Renvoie sa position (centre du dessous
 * avant rotation, voir Shape) et sa rotation en degrés (ordre XYZ). Sur une face droite, les
 * coordonnées le long de la face sont arrondies au millimètre.
 */
function onFace(point: THREE.Vector3, normal: THREE.Vector3, height: number): [Vec3, Vec3] {
  const p = point.clone();
  const axes = ['x', 'y', 'z'] as const;
  const main = axes.reduce((a, b) => (Math.abs(normal[b]) > Math.abs(normal[a]) ? b : a));
  if (Math.abs(normal[main]) > 0.999) {
    for (const axis of axes) p[axis] = axis === main ? round(p[axis], 0.01) : round(p[axis], 1);
    normal = new THREE.Vector3().setComponent(axes.indexOf(main), Math.sign(normal[main]));
  }
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
  const e = new THREE.Euler().setFromQuaternion(q, 'XYZ');
  const D = THREE.MathUtils.RAD2DEG;
  const rotation = { x: round(e.x * D, 0.1), y: round(e.y * D, 0.1), z: round(e.z * D, 0.1) };
  // Centre de la forme : à une demi-hauteur du point le long de la normale.
  const center = p.addScaledVector(normal, height / 2);
  return [{ x: round(center.x, 0.01), y: round(center.y, 0.01), z: round(center.z - height / 2, 0.01) }, rotation];
}
