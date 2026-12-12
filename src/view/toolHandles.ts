import * as THREE from 'three';
import type { Shape, Vec3 } from '../core/document';
import type { Editor } from '../core/editor';
import type { ToolName } from '../core/parser';
import { alignShapes, boundsOf, centerOf, mirrorShape, type AlignTo } from '../core/transform';
import { rotateAbout } from '../core/rotation';
import { ALIGN_BUTTONS, MIRROR_BUTTONS } from '../ui/toolKeys';

type Axis = 'x' | 'y' | 'z';
const AXES: Axis[] = ['x', 'y', 'z'];
const SIDES: AlignTo[] = ['min', 'centre', 'max'];

/** Poignées de rotation : touche de chaque axe (comme R, T, G) et angles proposés en cercle. */
const ROTATE_KEYS: Record<Axis, string> = { z: 'R', x: 'T', y: 'G' };
const ROTATE_ANGLES = [15, 45, 90, 180, -90, -45, -15];
/** Plan de rotation de chaque axe : un angle positif va de u vers v (main droite). */
const ROTATE_PLANE: Record<Axis, [Axis, Axis]> = { z: ['x', 'y'], x: ['y', 'z'], y: ['z', 'x'] };

/** Écart minimal entre deux poignées, et entre les poignées et les formes, en pixels. */
const HANDLE_SPACING_PX = 60;
const HANDLE_OFFSET_PX = 44;

/** Côté d'une poignée, et marge à garder libre à droite (inspecteur) et à gauche (boutons de vue). */
const HANDLE_SIZE_PX = 44;
const FREE_LEFT_PX = 80;
const FREE_RIGHT_PX = 300;

interface Handle {
  element: HTMLElement;
  /** Position de la poignée, recalculée à chaque image (côté visible, écart en pixels). */
  place: (frame: Frame) => THREE.Vector3;
}

/** Encombrement de la sélection, côté de la caméra et taille d'un pixel, pour placer les poignées. */
interface Frame {
  min: THREE.Vector3;
  max: THREE.Vector3;
  center: THREE.Vector3;
  /** Côté choisi pour chaque axe : -1 (côté min) ou 1 (côté max). */
  near: Record<Axis, number>;
  /** Millimètres par pixel au centre de la sélection. */
  mmPerPx: number;
  /** Millimètres par pixel le long de chaque axe à l'écran (un axe fuyant en compte plus). */
  mmPerPxAlong: Record<Axis, number>;
  /** Coin (côtés x et y) de l'arête verticale des poignées Z. */
  zCorner: { x: number; y: number };
}

/**
 * Poignées dans la vue 3D, comme dans Tinkercad : rotation (sans outil ouvert), Aligner et
 * Miroir. De grosses cibles autour de la sélection, qui envoient la même phrase que les boutons du panneau.
 * Au survol (ou au regard), un fantôme montre le résultat avant de cliquer.
 */
export class ToolHandles {
  readonly root = new THREE.Group();
  private readonly ghost = new THREE.Group();
  /** Calque HTML des poignées, par-dessus la vue (placées à la main pour ne pas se chevaucher). */
  private readonly layer = document.createElement('div');
  private handles: Handle[] = [];
  private tool: ToolName | null = null;
  private bounds: { min: THREE.Vector3; max: THREE.Vector3 } | null = null;
  private hidden = false;
  /** Axe dont les angles sont montrés en cercle (après un clic sur sa flèche de rotation). */
  private rotateAxis: Axis | null = null;

  constructor(
    container: HTMLElement,
    private readonly editor: Editor,
    private readonly run: (phrase: string) => void,
    /** Construit l'objet 3D translucide d'une forme (fantôme). */
    private readonly ghostOf: (shape: Shape) => THREE.Object3D,
  ) {
    this.root.add(this.ghost);
    this.layer.className = 'handle-layer';
    container.append(this.layer);
    editor.onSelectionChange(() => {
      this.resetRotate();
      this.rebuild();
    });
    editor.doc.onChange(() => this.rebuild());
  }

  /** Outil ouvert dans le panneau (seuls Aligner et Miroir ont des poignées). */
  setTool(tool: ToolName | null): void {
    if (tool === this.tool) return;
    this.tool = tool;
    this.resetRotate();
    this.rebuild();
  }

  /** Visionneuse Tinkercad affichée : pas de poignées. */
  setHidden(hidden: boolean): void {
    this.hidden = hidden;
    this.rebuild();
  }

  /** Replace les poignées selon la caméra (à chaque image). */
  update(camera: THREE.PerspectiveCamera | THREE.OrthographicCamera, widthPx: number, heightPx: number): void {
    if (this.handles.length === 0 || !this.bounds) return;
    const { min, max } = this.bounds;
    const center = min.clone().add(max).multiplyScalar(0.5);
    const eye = camera.getWorldPosition(new THREE.Vector3());
    camera.updateMatrixWorld();
    // Côtés choisis à l'écran : X le long du bord le plus bas (devant), Y et Z du côté gauche,
    // loin de l'inspecteur et de la bibliothèque qui sont à droite.
    const screen = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).project(camera);
    const lowY = screen(center.x, min.y, min.z).y <= screen(center.x, max.y, min.z).y ? -1 : 1;
    const leftX = screen(min.x, center.y, min.z).x <= screen(max.x, center.y, min.z).x ? -1 : 1;
    const near = { x: leftX, y: lowY, z: eye.z >= center.z ? 1 : -1 };
    let mmPerPx: number;
    if (camera instanceof THREE.OrthographicCamera) mmPerPx = (camera.top - camera.bottom) / camera.zoom / heightPx;
    else mmPerPx = (eye.distanceTo(center) * 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / heightPx;
    // Un axe vu en fuite est raccourci à l'écran : on écarte d'autant ses poignées (jusqu'à 4 fois).
    const c = screen(center.x, center.y, center.z);
    const along = (axis: Axis) => {
      const tip = center.clone();
      tip[axis] += 1;
      const p = tip.project(camera);
      const px = Math.hypot(((p.x - c.x) * widthPx) / 2, ((p.y - c.y) * heightPx) / 2);
      return Math.min(1 / Math.max(px, 1e-6), 4 * mmPerPx);
    };
    const mmPerPxAlong = { x: along('x'), y: along('y'), z: along('z') };
    // Z : le coin arrière opposé, loin des deux autres rangées, sauf s'il tombe sous
    // l'inspecteur (à droite) ; alors un autre coin visible.
    const corners = [
      { x: -near.x, y: -near.y },
      { x: -near.x, y: near.y },
      { x: near.x, y: -near.y },
    ];
    const pixelX = (corner: { x: number; y: number }) =>
      ((screen(corner.x > 0 ? max.x : min.x, corner.y > 0 ? max.y : min.y, center.z).x + 1) / 2) * widthPx;
    const zCorner = corners.find((corner) => pixelX(corner) > 110 && pixelX(corner) < widthPx - 420) ?? corners[2];
    const frame: Frame = { min, max, center, near, mmPerPx, mmPerPxAlong, zCorner };
    // Position voulue à l'écran, puis on écarte les poignées qui se chevauchent.
    const points = this.handles.map((handle) => {
      const p = handle.place(frame).project(camera);
      return { x: ((p.x + 1) / 2) * widthPx, y: ((1 - p.y) / 2) * heightPx, behind: p.z > 1 };
    });
    const gap = HANDLE_SIZE_PX + 8;
    for (let round = 0; round < 24; round++) {
      let moved = false;
      for (let i = 0; i < points.length; i++) {
        for (let j = i + 1; j < points.length; j++) {
          const a = points[i];
          const b = points[j];
          let dx = b.x - a.x;
          let dy = b.y - a.y;
          if (Math.abs(dx) >= gap || Math.abs(dy) >= gap) continue;
          if (dx === 0 && dy === 0) dx = 1;
          // On écarte selon l'axe où il manque le moins de place.
          if (gap - Math.abs(dx) <= gap - Math.abs(dy)) {
            const push = (gap - Math.abs(dx)) / 2 + 0.5;
            a.x -= Math.sign(dx) * push;
            b.x += Math.sign(dx) * push;
          } else {
            const push = (gap - Math.abs(dy)) / 2 + 0.5;
            a.y -= Math.sign(dy) * push;
            b.y += Math.sign(dy) * push;
          }
          moved = true;
        }
      }
      for (const p of points) {
        p.x = Math.min(Math.max(p.x, FREE_LEFT_PX + HANDLE_SIZE_PX / 2), widthPx - FREE_RIGHT_PX - HANDLE_SIZE_PX / 2);
        p.y = Math.min(Math.max(p.y, HANDLE_SIZE_PX / 2 + 4), heightPx - HANDLE_SIZE_PX / 2 - 4);
      }
      if (!moved) break;
    }
    this.handles.forEach((handle, i) => {
      const p = points[i];
      handle.element.hidden = p.behind;
      handle.element.style.transform = `translate(${Math.round(p.x - HANDLE_SIZE_PX / 2)}px, ${Math.round(p.y - HANDLE_SIZE_PX / 2)}px)`;
    });
  }

  /** Sélection changée ou outil ouvert : on referme le cercle des angles. */
  private resetRotate(): void {
    this.rotateAxis = null;
  }

  private clear(): void {
    for (const handle of this.handles) handle.element.remove();
    this.handles = [];
    this.showGhost(null);
  }

  private rebuild(): void {
    this.clear();
    const shapes = this.editor.selectedShapes();
    if (this.hidden || shapes.length === 0) return;
    if (this.tool === 'aligner' && shapes.length >= 2) this.buildAlign(shapes);
    else if (this.tool === 'miroir') this.buildMirror(shapes);
    else if (this.tool === null && !shapes.some((s) => s.verrouille)) this.buildRotate(shapes);
    else return;
    const b = boundsOf(shapes);
    this.bounds = {
      min: new THREE.Vector3(b.position.x - b.size.x / 2, b.position.y - b.size.y / 2, b.position.z),
      max: new THREE.Vector3(b.position.x + b.size.x / 2, b.position.y + b.size.y / 2, b.position.z + b.size.z),
    };
  }

  /**
   * Neuf poignées : trois le long du bord avant (ou arrière) pour X, trois le long du côté
   * visible pour Y, trois sur l'arête verticale du coin visible pour Z.
   */
  private buildAlign(shapes: Shape[]): void {
    AXES.forEach((axis, a) => {
      SIDES.forEach((to, s) => {
        const button = ALIGN_BUTTONS[a * 3 + s];
        const moves = new Map(alignShapes(shapes, axis, to).map((m) => [m.id, m.delta]));
        const preview = shapes.map((shape) => ({ ...shape, position: { ...shape.position, [axis]: shape.position[axis] + (moves.get(shape.id) ?? 0) } }));
        const element = this.handleElement(button.text, `Aligner : ${button.text.toLowerCase()}`, button.key, button.phrase, preview, `align ${axis}`);
        this.add(element, (f) => {
          // Le long de l'axe : bord min, milieu, bord max, écartés d'au moins HANDLE_SPACING_PX.
          const half = Math.max((f.max[axis] - f.min[axis]) / 2, HANDLE_SPACING_PX * f.mmPerPxAlong[axis]);
          const along = f.center[axis] + (s - 1) * half;
          const off = HANDLE_OFFSET_PX * f.mmPerPx;
          const side = (other: Axis) => (f.near[other] > 0 ? f.max[other] + off : f.min[other] - off);
          const p = new THREE.Vector3();
          if (axis === 'x') p.set(along, side('y'), f.min.z);
          else if (axis === 'y') p.set(side('x'), along, f.min.z);
          // Z : arête verticale du coin arrière opposé, loin des deux autres rangées.
          else p.set(f.zCorner.x > 0 ? f.max.x + off : f.min.x - off, f.zCorner.y > 0 ? f.max.y + off : f.min.y - off, along);
          return p;
        });
      });
    });
  }

  /** Trois flèches, au milieu des faces visibles : X sur le côté, Y devant, Z au-dessus. */
  private buildMirror(shapes: Shape[]): void {
    const b = boundsOf(shapes);
    const center: Vec3 = centerOf(b);
    MIRROR_BUTTONS.forEach((button, a) => {
      const axis = AXES[a];
      const preview = shapes.map((shape) => ({ ...shape, ...mirrorShape(shape, axis, center) }));
      const arrow = axis === 'z' ? '⇅' : '⇆';
      const element = this.handleElement(arrow, `Miroir ${button.text}`, button.key, button.phrase, preview, `mirror ${axis}`);
      this.add(element, (f) => {
        const off = HANDLE_OFFSET_PX * f.mmPerPx;
        const p = f.center.clone();
        if (axis === 'z') p.z = f.max.z + off;
        else p[axis] = f.near[axis] > 0 ? f.max[axis] + off : f.min[axis] - off;
        return p;
      });
    });
  }

  /**
   * Rotation, comme les flèches courbes de Tinkercad mais sans glisser : une flèche par axe ;
   * un clic sur une flèche montre les angles en cercle autour de la sélection (dans le plan de
   * la rotation, à leur place sur le rapporteur), un clic sur un angle tourne la sélection.
   */
  private buildRotate(shapes: Shape[]): void {
    const names: Record<Axis, string> = { z: 'autour de la verticale (Z)', x: 'autour de X', y: 'autour de Y' };
    for (const axis of AXES) {
      if (this.rotateAxis && this.rotateAxis !== axis) continue;
      const open = this.rotateAxis === axis;
      const element = this.handleElement(
        open ? '×' : axis === 'z' ? '↻' : '⟲',
        open ? 'Fermer les angles' : `Tourner ${names[axis]} : choisir l’angle`,
        ROTATE_KEYS[axis],
        null,
        null,
        `rotate ${axis}`,
        () => {
          this.rotateAxis = open ? null : axis;
          this.rebuild();
        },
      );
      element.setAttribute('aria-pressed', String(open));
      element.querySelector('.handle-key')!.textContent = axis.toUpperCase();
      this.add(element, (f) => {
        const off = HANDLE_OFFSET_PX * f.mmPerPx;
        const side = (a: Axis) => (f.near[a] > 0 ? f.max[a] + off : f.min[a] - off);
        // Z : coin bas avant ; X et Y : au-dessus, au milieu du côté visible.
        if (axis === 'z') return new THREE.Vector3(side('x'), side('y'), f.min.z);
        if (axis === 'x') return new THREE.Vector3(side('x'), f.center.y, f.max.z + off);
        return new THREE.Vector3(f.center.x, side('y'), f.max.z + off);
      });
    }
    const axis = this.rotateAxis;
    if (!axis) return;
    const [u, v] = ROTATE_PLANE[axis];
    for (const degrees of ROTATE_ANGLES) {
      const preview = shapes.map((shape) => ({ ...shape, rotation: rotateAbout(shape.rotation, axis, degrees) }));
      const label = `${degrees > 0 ? '+' : ''}${degrees}°`;
      const element = this.handleElement(label, `Tourner de ${degrees}° ${names[axis]}`, '', `tourner ${axis} ${degrees}`, preview, 'rotate-angle', undefined);
      this.add(element, (f) => {
        const off = HANDLE_OFFSET_PX * 1.5 * f.mmPerPx;
        const radius = Math.max(f.max[u] - f.min[u], f.max[v] - f.min[v]) / 2 + off;
        const t = THREE.MathUtils.degToRad(degrees);
        const p = f.center.clone();
        p[u] += radius * Math.cos(t);
        p[v] += radius * Math.sin(t);
        return p;
      });
    }
  }

  private add(element: HTMLElement, place: Handle['place']): void {
    this.layer.append(element);
    this.handles.push({ element, place });
  }

  private handleElement(
    text: string,
    name: string,
    key: string,
    phrase: string | null,
    preview: Shape[] | null,
    kind: string,
    action?: () => void,
  ): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tool-handle';
    button.dataset.kind = kind;
    const keyLabel = document.createElement('span');
    keyLabel.className = 'handle-key';
    keyLabel.textContent = key;
    const textLabel = document.createElement('span');
    textLabel.className = 'handle-text';
    textLabel.textContent = text;
    button.append(keyLabel, textLabel);
    button.title = key ? `${name} · Touche : ${key}` : name;
    button.setAttribute('aria-label', name);
    button.addEventListener('pointerenter', () => this.showGhost(preview));
    button.addEventListener('pointerleave', () => this.showGhost(null));
    button.addEventListener('focus', () => this.showGhost(preview));
    button.addEventListener('blur', () => this.showGhost(null));
    button.addEventListener('click', () => {
      this.showGhost(null);
      if (action) action();
      else if (phrase) this.run(phrase);
    });
    return button;
  }

  /** Fantôme du résultat (formes translucides), ou rien. */
  private showGhost(shapes: Shape[] | null): void {
    for (const child of [...this.ghost.children]) this.ghost.remove(child);
    if (!shapes) return;
    for (const shape of shapes) this.ghost.add(this.ghostOf(shape));
  }
}
