import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import type { Shape } from '../core/document';
import type { Feedback } from '../core/editor';
import { IDENTITY, generatorsUsed, multiply, type TcDesignFile, type TcNode, type ViewerMode } from '../core/tinkercad';
import { convertNode, designSource } from '../core/tinkercadImport';
import { presetGeometry } from '../view/tinkercadPrimitives';
import { TinkercadViewer, type TinkercadDisplay } from '../core/tinkercadViewer';
import { encodePositions } from '../core/meshData';
import { buildDesignObject, disposeObject } from '../view/tinkercadView';
import type { Viewport } from '../view/viewport';
import { phraseButton } from './buttons';
import type { CommandBar } from './commandBar';
import type { IconName } from './icons';
import { importLibrary, restoreLibrary } from './tinkercadLibrary';

/**
 * Interface de la visionneuse Tinkercad : boutons dans la barre du haut et bandeau
 * d'information sur la vue 3D. La liste des designs est dans la page des designs.
 * Chaque bouton envoie la phrase que l'on dirait à voix haute.
 */
export class TinkercadPanel implements TinkercadDisplay {
  readonly viewer = new TinkercadViewer(this);
  private readonly picker: HTMLInputElement;
  private readonly info: HTMLElement;
  private shown: THREE.Object3D | null = null;
  /** Objets du design affiché : le numéro dit est l'indice + 1. */
  private objects: THREE.Group[] = [];
  private badges: HTMLElement[] = [];
  private readonly selected = new Set<number>();

  get hasSelection(): boolean {
    return this.selected.size > 0;
  }
  private ready: Promise<unknown> = Promise.resolve();
  private design: TcDesignFile | null = null;
  private readonly navigation = document.createElement('div');
  private readonly modeButtons = new Map<ViewerMode, HTMLButtonElement>();

  constructor(
    private readonly viewport: Viewport,
    private readonly commandBar: CommandBar,
    topbarSlot: HTMLElement,
    viewportRoot: HTMLElement,
    private readonly openList: () => void,
    private readonly onChanged: () => void,
  ) {
    this.picker = document.createElement('input');
    this.picker.type = 'file';
    this.picker.multiple = true;
    this.picker.webkitdirectory = true;
    this.picker.hidden = true;
    this.picker.addEventListener('change', () => this.readPicked());
    document.body.append(this.picker);

    this.info = document.createElement('section');
    this.info.className = 'tc-info';
    this.info.hidden = true;
    viewportRoot.append(this.info);

    // La sauvegarde importée lors d'un lancement précédent est reprise sans rouvrir le dossier.
    void restoreLibrary().then((library) => {
      if (library && !this.viewer.library) this.viewer.setLibrary(library, true);
    });

    const b = (text: string, icon: IconName, phrase: string) => phraseButton(commandBar, { text, icon, phrase });
    this.navigation.className = 'top-group';
    this.navigation.hidden = true;
    const modes: [ViewerMode, string, IconName, string][] = [
      ['pieces', 'Pièces', 'pieces', 'mode pièces'],
      ['final', 'Final', 'final', 'mode final'],
      ['calcule', 'Calculé', 'gear', 'mode calculé'],
    ];
    this.navigation.append(b('Modifier', 'edit', 'modifier'), b('Liste', 'list', 'liste'), b('Précédent', 'previous', 'précédent'), b('Suivant', 'next', 'suivant'));
    for (const [mode, text, icon, phrase] of modes) {
      const button = b(text, icon, phrase);
      this.modeButtons.set(mode, button);
      this.navigation.append(button);
    }
    this.navigation.append(b('Fermer', 'close', 'fermer tinkercad'));
    topbarSlot.append(this.navigation);
  }

  // --- TinkercadDisplay ---

  show(design: TcDesignFile, mode: ViewerMode): void {
    this.clear();
    const { object, objects, ready } = buildDesignObject(design, mode);
    this.shown = object;
    this.objects = objects;
    this.ready = ready;
    this.design = design;
    for (const n of [...this.selected]) if (n > objects.length) this.selected.delete(n);
    this.viewport.setOverlay(object);
    this.placeBadges();
    void ready.then(({ computed, ignored, failed }) => {
      if (this.shown !== object) return;
      this.placeBadges(); // les objets calculés sont arrivés
      if (computed + failed === 0) return;
      this.viewport.setOverlay(object); // recadre avec les objets calculés
      const parts = [`${computed} objet${computed > 1 ? 's' : ''} calculé${computed > 1 ? 's' : ''} par Babiole`];
      if (ignored) parts.push(`${ignored} pièce${ignored > 1 ? 's' : ''} ignorée${ignored > 1 ? 's' : ''} (maillage non étanche)`);
      if (failed) parts.push(`${failed} calcul${failed > 1 ? 's' : ''} impossible${failed > 1 ? 's' : ''}, pièces affichées`);
      this.notify({ ok: failed === 0, message: parts.join(' · ') });
    });
  }

  hide(): void {
    this.clear();
    this.viewport.setOverlay(null);
  }

  requestLibrary(): void {
    this.picker.value = '';
    this.picker.click();
  }

  showList(visible: boolean): void {
    if (visible) this.openList();
  }

  notify(feedback: Feedback): void {
    this.commandBar.notify(feedback);
  }

  changed(): void {
    this.renderInfo();
    // Pendant l'aperçu, ce qui ne concerne que l'éditeur est grisé (voir styles.css).
    document.body.classList.toggle('apercu-tinkercad', this.viewer.active);
    // Les boutons de la visionneuse n'apparaissent que pendant qu'elle est ouverte.
    this.navigation.hidden = !this.viewer.active;
    for (const [mode, button] of this.modeButtons) {
      button.setAttribute('aria-pressed', String(this.viewer.active && mode === this.viewer.mode));
    }
    this.onChanged();
  }

  // --- Interface ---

  private renderInfo(): void {
    const { viewer } = this;
    const entry = viewer.current;
    this.info.hidden = !viewer.active || !entry;
    this.info.replaceChildren();
    if (!entry || !viewer.library) return;
    const badge = document.createElement('p');
    badge.className = 'tc-badge';
    badge.textContent = 'Aperçu d’un design Tinkercad, en lecture seule';
    const actions = document.createElement('div');
    actions.className = 'tc-actions';
    actions.append(
      phraseButton(this.commandBar, { text: 'Modifier dans Babiole', icon: 'edit', phrase: 'modifier' }),
      phraseButton(this.commandBar, { text: 'Fermer l’aperçu', icon: 'close', phrase: 'fermer tinkercad' }),
    );
    this.info.append(badge, actions);
    const title = document.createElement('h2');
    title.textContent = `${viewer.position + 1} / ${viewer.library.index.length} · ${entry.titre}`;
    const mode = document.createElement('p');
    mode.className = 'tc-mode';
    mode.textContent = {
      final: 'Mode final (objets calculés par Tinkercad, ou par Babiole quand ils manquent)',
      calcule: 'Mode calculé (tout recalculé par Babiole à partir des pièces)',
      pieces: 'Mode pièces (formes, trous en gris)',
    }[viewer.mode];
    this.info.append(title, mode);
    const design = viewer.design && viewer.design.id === entry.id ? viewer.design : null;
    if (!design) {
      const loading = document.createElement('p');
      loading.textContent = 'Chargement…';
      this.info.append(loading);
      return;
    }
    const uses = generatorsUsed(design.editor3d);
    const details = document.createElement('p');
    details.className = 'tc-generators';
    details.textContent = 'Formes : ' + uses.map((u) => `${u.nom} × ${u.nombre}`).join(', ');
    this.info.append(details);
  }

  private clear(): void {
    if (this.shown) disposeObject(this.shown);
    this.shown = null;
    this.objects = [];
    for (const badge of this.badges) badge.remove();
    this.badges = [];
  }

  // --- Sélection et copie des objets du design ---

  select(ids: number[] | 'all' | 'none'): Feedback {
    if (ids === 'none') this.selected.clear();
    else if (ids === 'all') this.objects.forEach((_, i) => this.selected.add(i + 1));
    else {
      const missing = ids.filter((n) => n < 1 || n > this.objects.length);
      if (missing.length) return { ok: false, message: `Pas d'objet numéro ${missing.join(', ')} dans ce design` };
      this.selected.clear();
      for (const n of ids) this.selected.add(n);
    }
    this.highlight();
    const list = [...this.selected].sort((a, b) => a - b);
    if (list.length === 0) return { ok: true, message: 'Plus rien de sélectionné' };
    const names = list.map((n) => `${n} (${String(this.objects[n - 1].userData.label)})`);
    return { ok: true, message: `Sélection : ${names.join(', ')}. Dites « copier » pour l'emporter dans l'éditeur` };
  }

  /** Clic dans la vue : même effet que « sélectionner N » ; Maj ou Ctrl ajoute ou retire. */
  pick(number: number | null, additive: boolean): void {
    if (number === null) return this.commandBar.runPhrase('aucun');
    if (!additive) return this.commandBar.runPhrase(`sélectionner ${number}`);
    if (this.selected.has(number)) this.selected.delete(number);
    else this.selected.add(number);
    this.highlight();
  }

  /**
   * Tout le design en formes Babiole : forme de base posée droite → forme modifiable ;
   * formes de base → formes modifiables, groupes → groupes Babiole (perçages compris),
   * fichiers importés et générateurs → objets importés ; à défaut, le maillage affiché (son maillage affiché).
   */
  async convert(): Promise<Shape[]> {
    const object = this.shown;
    await this.ready;
    if (this.shown !== object || !this.design) throw new Error('le design affiché a changé');
    object?.updateMatrixWorld(true);
    return this.objects.flatMap((group) => this.shapesOf(group));
  }

  /** Formes modifiables de l'objet si possible (groupes défaits), sinon ses maillages. */
  private shapesOf(group: THREE.Object3D): Shape[] {
    if (this.design) {
      const { editor3d } = this.design;
      const topId = String(group.userData.topId);
      const node = editor3d.nodes[topId];
      const world = multiply(editor3d.rootNode.matrix ?? IDENTITY, node?.matrix ?? IDENTITY);
      const converted = node ? convertNode(designSource(this.design, presetPositions), topId, world) : null;
      if (converted) return [{ id: 0, ...converted }];
    }
    const shapes: Shape[] = [];
    group.traverse((child) => {
      if (!(child instanceof THREE.Mesh) || !(child.material instanceof THREE.MeshStandardMaterial)) return;
      const shape = meshToShape(child, String(group.userData.label));
      if (shape) shapes.push(shape);
    });
    return shapes;
  }

  copySelection(): { ok: true; shapes: Shape[]; message: string } | { ok: false; message: string } {
    const list = [...this.selected].sort((a, b) => a - b);
    if (list.length === 0) return { ok: false, message: 'Rien à copier : sélectionnez un objet (« sélectionner 2 ») ou « tout sélectionner »' };
    this.shown?.updateMatrixWorld(true);
    const shapes: Shape[] = [];
    for (const n of list) {
      shapes.push(...this.shapesOf(this.objects[n - 1]));
    }
    if (shapes.length === 0) return { ok: false, message: 'Ces objets n’ont pas de géométrie à copier' };
    return { ok: true, shapes, message: `${list.length} objet${list.length > 1 ? 's' : ''} copié${list.length > 1 ? 's' : ''} (${shapes.length} forme${shapes.length > 1 ? 's' : ''})` };
  }

  private highlight(): void {
    this.objects.forEach((object, i) => {
      const on = this.selected.has(i + 1);
      object.traverse((child) => {
        if (child instanceof THREE.Mesh && child.material instanceof THREE.MeshStandardMaterial) {
          child.material.emissive.set(on ? '#1f4f8f' : '#000000');
        }
      });
      this.badges[i]?.classList.toggle('selected', on);
    });
  }

  /** Pastille numérotée au-dessus de chaque objet : cible au regard et numéro pour la voix. */
  private placeBadges(): void {
    for (const badge of this.badges) badge.remove();
    this.badges = this.objects.map((object, i) => {
      for (const old of object.children.filter((c) => c instanceof CSS2DObject)) object.remove(old);
      const badge = document.createElement('button');
      badge.type = 'button';
      badge.className = 'shape-badge';
      badge.textContent = String(i + 1);
      badge.title = `${String(object.userData.label)} : dire « sélectionner ${i + 1} »`;
      badge.addEventListener('click', (e) => this.pick(i + 1, e.shiftKey || e.ctrlKey));
      const label = new CSS2DObject(badge);
      const box = new THREE.Box3().setFromObject(object);
      if (!box.isEmpty()) {
        const center = box.getCenter(new THREE.Vector3());
        label.position.set(center.x, center.y, box.max.z);
      }
      object.add(label);
      return badge;
    });
    this.highlight();
  }

  private async readPicked(): Promise<void> {
    const files = [...(this.picker.files ?? [])];
    try {
      if (files.length === 0) return;
      this.notify({ ok: true, message: `Copie de la sauvegarde Tinkercad dans Babiole (${files.length} fichiers)…` });
      const { library, kept } = await importLibrary(files);
      const feedback = this.viewer.setLibrary(library);
      this.notify({
        ...feedback,
        message: kept
          ? `${feedback.message} Elle est copiée dans Babiole : inutile de rouvrir le dossier la prochaine fois.`
          : `${feedback.message} (copie dans Babiole impossible : il faudra rouvrir le dossier au prochain lancement)`,
      });
    } catch (error) {
      this.notify({ ok: false, message: error instanceof Error ? error.message : String(error) });
    }
  }
}

/**
 * Un maillage de la visionneuse devient un objet importé de Babiole : triangles dans le repère
 * du monde, ramenés dans une boîte 1 × 1 × 1 ; la taille et la position de la forme les replacent.
 */
function meshToShape(mesh: THREE.Mesh, label: string): Shape | null {
  const source = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
  const attribute = source.getAttribute('position');
  if (!attribute || attribute.count < 3) return null;
  const positions = new Float32Array(attribute.count * 3);
  const point = new THREE.Vector3();
  const box = new THREE.Box3();
  for (let i = 0; i < attribute.count; i++) {
    point.fromBufferAttribute(attribute, i).applyMatrix4(mesh.matrixWorld);
    positions.set([point.x, point.y, point.z], i * 3);
    box.expandByPoint(point);
  }
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const sx = size.x || 1, sy = size.y || 1, sz = size.z || 1;
  for (let i = 0; i < positions.length; i += 3) {
    positions[i] = (positions[i] - center.x) / sx;
    positions[i + 1] = (positions[i + 1] - center.y) / sy;
    positions[i + 2] = (positions[i + 2] - center.z) / sz;
  }
  if (source !== mesh.geometry) source.dispose();
  const round = (v: number) => Math.round(v * 1000) / 1000;
  const material = mesh.material as THREE.MeshStandardMaterial;
  const hole = mesh.userData.hole === true;
  return {
    id: 0,
    kind: 'maillage',
    size: { x: round(sx), y: round(sy), z: round(sz) },
    position: { x: round(center.x), y: round(center.y), z: round(box.min.z) },
    color: hole ? '#e8553e' : `#${material.color.getHexString()}`,
    hole,
    maillage: encodePositions(positions),
    nom: label,
  };
}

/** Triangles d'une forme de base Tinkercad (pour une forme déformée de travers par un groupe). */
function presetPositions(node: TcNode): Float32Array | null {
  if (node.dataType !== 'preset') return null;
  const geometry = presetGeometry(String(node.params?.id ?? ''), node.params ?? {});
  if (!geometry) return null;
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  const positions = new Float32Array(flat.getAttribute('position').array);
  geometry.dispose();
  flat.dispose();
  return positions;
}
