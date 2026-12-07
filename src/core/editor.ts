import { AddShape, DuplicateShapes, KIND_NAMES, MoveShapes, RemoveShapes, ReplaceScene, UpdateShapes, defaultShape } from './commands';
import { newDesignId, type DesignStore, type PageOp } from './designs';
import { SceneDocument, type Shape, type ShapeKind, type Vec3 } from './document';
import { History } from './history';
import { HELP_TEXT, parse, type Action, type LibraryTab, type Projection, type TinkercadOp, type ViewName } from './parser';
import { sizeFromDims } from './shapes';

/** Ce que l'éditeur demande à la vue 3D, sans dépendre de Three.js. */
export interface CameraControl {
  setView(view: ViewName): void;
  zoom(direction: 'in' | 'out'): void;
  readonly projection: Projection;
  setProjection(mode: Projection): void;
  /** Cadre toutes les formes de la scène (ouverture d'un design). */
  frameAll?(): void;
  /** Centre la vue et le zoom sur ces formes (toutes si la liste est vide). */
  frame?(ids: number[]): void;
}

/** Ce que l'éditeur demande à la visionneuse Tinkercad (lecture seule, hors historique). */
export interface TinkercadControl {
  /** Vrai quand un design Tinkercad remplace la scène de l'éditeur. */
  readonly active: boolean;
  /** Nom du design Tinkercad affiché (null hors de la visionneuse). */
  readonly title: string | null;
  run(op: TinkercadOp): Feedback;
  /** Sélection des objets du design affiché (numéros, tous, ou aucun). */
  select(ids: number[] | 'all' | 'none'): Feedback;
  /** Objets sélectionnés, convertis en formes Babiole (objets importés). */
  copySelection(): { ok: true; shapes: Shape[]; message: string } | { ok: false; message: string };
}

/** Ce que l'éditeur demande à l'interface (panneaux), sans dépendre du DOM. */
export interface PanelControl {
  showLibrary(visible: boolean | 'toggle', tab?: LibraryTab): Feedback;
}

/** Ce que l'éditeur demande à la page des designs (plein écran). */
export interface PageControl {
  readonly isOpen: boolean;
  run(op: PageOp): Feedback;
}

export interface Feedback {
  ok: boolean;
  message: string;
}

/**
 * Point d'entrée unique pour toutes les actions : barre de commande,
 * boutons et raccourcis passent tous par ici.
 */
/** Actions qui modifient la scène : refusées pendant l'aperçu d'un design Tinkercad. */
const READ_ONLY_BLOCKED = new Set<Action['type']>(['create', 'move', 'delete', 'duplicate', 'hole', 'resize', 'rename', 'undo', 'redo']);

export class Editor {
  readonly doc = new SceneDocument();
  readonly history = new History(this.doc);
  private selection = new Set<number>();
  private selectionListeners = new Set<() => void>();
  camera: CameraControl | null = null;
  tinkercad: TinkercadControl | null = null;
  panels: PanelControl | null = null;
  pages: PageControl | null = null;
  /** Où sont enregistrés les designs Babiole. */
  store: DesignStore | null = null;
  /** Formes copiées, en attente de « coller ». */
  clipboard: Shape[] = [];
  /** Design ouvert (null tant que la scène n'a jamais été enregistrée). */
  current: { id: string; nom: string } | null = null;
  private currentListeners = new Set<() => void>();

  /** Exécute une phrase. Si une partie est incomprise, rien n'est exécuté. */
  runText(text: string): Feedback {
    const parsed = parse(text);
    if (!parsed.ok) return { ok: false, message: parsed.error };
    const messages: string[] = [];
    for (const action of parsed.actions) {
      const feedback = this.run(action);
      messages.push(feedback.message);
      if (!feedback.ok) return { ok: false, message: messages.join(' · ') };
    }
    return { ok: true, message: messages.join(' · ') };
  }

  run(action: Action): Feedback {
    // Sur la page des designs, « suivant », « fermer » et « design 3 » visent la page.
    if (this.pages?.isOpen && action.type === 'tinkercad') {
      const { op } = action;
      if (op.kind === 'next') return this.pages.run({ kind: 'next' });
      if (op.kind === 'previous') return this.pages.run({ kind: 'previous' });
      if (op.kind === 'close') return this.pages.run({ kind: 'close' });
      if (op.kind === 'show' && /^\d+$/.test(op.query)) return this.pages.run({ kind: 'pick', number: Number(op.query) });
    }
    // Pendant la visionneuse, « éditeur » la ferme et la sélection vise les objets du design Tinkercad.
    if (this.tinkercad?.active) {
      if (action.type === 'page' && action.op.kind === 'close' && !this.pages?.isOpen) return this.tinkercad.run({ kind: 'close' });
      if (action.type === 'select') return this.tinkercad.select(action.ids);
      if (action.type === 'selectAll') return this.tinkercad.select('all');
      if (action.type === 'deselect') return this.tinkercad.select('none');
      // « enregistrer » un design Tinkercad = le convertir en design Babiole enregistré.
      if (action.type === 'save') return this.tinkercad.run({ kind: 'edit' });
      if (READ_ONLY_BLOCKED.has(action.type)) {
        return {
          ok: false,
          message: 'Ceci est l’aperçu d’un design Tinkercad, en lecture seule : dites « modifier » pour en faire un design Babiole, ou « fermer » pour revenir à votre design',
        };
      }
    }
    switch (action.type) {
      case 'create':
        return this.create(action.kind, action.dims);
      case 'move':
        return this.move(action.axis, action.amount);
      case 'select': {
        const missing = action.ids.filter((id) => !this.doc.has(id));
        if (missing.length > 0) return { ok: false, message: `Pas de forme numéro ${missing.join(', ')}` };
        this.setSelection(action.ids);
        return { ok: true, message: `Sélection : ${action.ids.join(', ')}` };
      }
      case 'selectAll': {
        const ids = this.doc.all().map((s) => s.id);
        this.setSelection(ids);
        return { ok: true, message: ids.length ? `${ids.length} formes sélectionnées` : 'La scène est vide' };
      }
      case 'deselect':
        this.setSelection([]);
        return { ok: true, message: 'Plus rien de sélectionné' };
      case 'delete': {
        const ids = this.selectedIds();
        if (ids.length === 0) return { ok: false, message: 'Rien à supprimer : sélectionnez une forme' };
        const command = new RemoveShapes(ids);
        this.history.run(command);
        this.setSelection([]);
        return { ok: true, message: command.label };
      }
      case 'undo': {
        const command = this.history.undo();
        this.pruneSelection();
        if (!command) return { ok: false, message: 'Rien à annuler' };
        const back = command instanceof ReplaceScene ? ` · de retour sur « ${this.current?.nom ?? 'Design sans nom'} » : « enregistrer » le garde` : '';
        return { ok: true, message: `Annulé : ${command.label}${back}` };
      }
      case 'redo': {
        const command = this.history.redo();
        this.pruneSelection();
        return command ? { ok: true, message: `Rétabli : ${command.label}` } : { ok: false, message: 'Rien à rétablir' };
      }
      case 'view':
        this.camera?.setView(action.view);
        return { ok: true, message: `Vue ${action.view === 'iso' ? 'en perspective' : action.view}` };
      case 'zoom':
        this.camera?.zoom(action.direction);
        return { ok: true, message: action.direction === 'in' ? 'Zoom avant' : 'Zoom arrière' };
      case 'help':
        return { ok: true, message: HELP_TEXT.join('\n') };
      case 'duplicate':
        return this.duplicate();
      case 'copy':
        return this.copy();
      case 'paste':
        return this.paste();
      case 'hole':
        return this.setHole(action.hole);
      case 'resize':
        return this.resize(action.size);
      case 'library':
        return this.panels ? this.panels.showLibrary(action.visible, action.tab) : { ok: false, message: 'Bibliothèque indisponible' };
      case 'page':
        return this.pages ? this.pages.run(action.op) : { ok: false, message: 'Page des designs indisponible' };
      case 'save':
        return this.save(action.name);
      case 'newDesign':
        return this.newDesign();
      case 'rename':
        return this.rename(action.name);
      case 'frame': {
        if (!this.camera?.frame) return { ok: false, message: 'Vue 3D indisponible' };
        const ids = this.tinkercad?.active ? [] : this.selectedIds();
        this.camera.frame(ids);
        if (this.tinkercad?.active) return { ok: true, message: 'Vue centrée sur le design Tinkercad' };
        return { ok: true, message: ids.length ? `Vue centrée sur la sélection (${ids.length} forme${ids.length > 1 ? 's' : ''})` : 'Vue centrée sur toute la scène' };
      }
      case 'projection': {
        if (!this.camera) return { ok: false, message: 'Vue 3D indisponible' };
        const mode = action.mode === 'toggle' ? (this.camera.projection === 'perspective' ? 'orthogonale' : 'perspective') : action.mode;
        this.camera.setProjection(mode);
        return { ok: true, message: mode === 'perspective' ? 'Vue en perspective' : 'Vue 2D (orthogonale) : les distances ne déforment plus les formes' };
      }
      case 'tinkercad':
        return this.tinkercad ? this.tinkercad.run(action.op) : { ok: false, message: 'Visionneuse Tinkercad indisponible' };
    }
  }

  create(kind: ShapeKind, dims: number[]): Feedback {
    const size = sizeFromDims(kind, dims);
    if (!size) return { ok: false, message: `Trop de dimensions pour : ${KIND_NAMES[kind]}` };
    // Une forme ajoutée pendant la visionneuse serait invisible : on revient à l'éditeur.
    if (this.tinkercad?.active) this.tinkercad.run({ kind: 'close' });
    const command = new AddShape(defaultShape(kind, size, this.freeSpot(size)));
    this.history.run(command);
    this.setSelection([command.shapeId]);
    return { ok: true, message: `Forme ${command.shapeId} ajoutée (${KIND_NAMES[kind]})` };
  }

  duplicate(): Feedback {
    const shapes = this.selectedShapes();
    if (shapes.length === 0) return { ok: false, message: 'Rien à dupliquer : sélectionnez une forme' };
    // Les copies vont à droite de toutes les formes, en gardant leur disposition.
    const minX = Math.min(...shapes.map((s) => s.position.x - s.size.x / 2));
    const maxX = Math.max(...this.doc.all().map((s) => s.position.x + s.size.x / 2));
    const command = new DuplicateShapes(shapes, { x: Math.round(maxX + 10 - minX), y: 0, z: 0 });
    this.history.run(command);
    this.setSelection(command.copyIds);
    return { ok: true, message: `${command.label} : ${command.copyIds.length > 1 ? 'formes' : 'forme'} ${command.copyIds.join(', ')}` };
  }

  copy(): Feedback {
    if (this.tinkercad?.active) {
      const result = this.tinkercad.copySelection();
      if (!result.ok) return result;
      this.clipboard = result.shapes;
      return { ok: true, message: `${result.message}. Dites « éditeur » ou « fermer », puis « coller »` };
    }
    const shapes = this.selectedShapes();
    if (shapes.length === 0) return { ok: false, message: 'Rien à copier : sélectionnez une forme' };
    this.clipboard = shapes;
    return { ok: true, message: `${shapes.length > 1 ? `${shapes.length} formes copiées` : `Forme ${shapes[0].id} copiée`} : dites « coller »` };
  }

  /** Colle à droite des formes existantes (ou au centre d'une scène vide) et sélectionne les copies. */
  paste(): Feedback {
    if (this.clipboard.length === 0) return { ok: false, message: 'Rien à coller : copiez d’abord une forme' };
    if (this.pages?.isOpen) this.pages.run({ kind: 'close' });
    if (this.tinkercad?.active) this.tinkercad.run({ kind: 'close' });
    const shapes = this.clipboard;
    const minX = Math.min(...shapes.map((s) => s.position.x - s.size.x / 2));
    const maxX = Math.max(...shapes.map((s) => s.position.x + s.size.x / 2));
    const minY = Math.min(...shapes.map((s) => s.position.y - s.size.y / 2));
    const maxY = Math.max(...shapes.map((s) => s.position.y + s.size.y / 2));
    const existing = this.doc.all();
    const offset: Vec3 =
      existing.length === 0
        ? { x: Math.round(-(minX + maxX) / 2), y: Math.round(-(minY + maxY) / 2), z: 0 }
        : { x: Math.round(Math.max(...existing.map((s) => s.position.x + s.size.x / 2)) + 10 - minX), y: Math.round(-(minY + maxY) / 2), z: 0 };
    const label = shapes.length === 1 ? 'Collage d’une forme' : `Collage de ${shapes.length} formes`;
    const command = new DuplicateShapes(shapes, offset, label);
    this.history.run(command);
    this.setSelection(command.copyIds);
    const ids = command.copyIds;
    return { ok: true, message: `${ids.length > 1 ? `Formes ${ids.join(', ')} collées` : `Forme ${ids[0]} collée`}` };
  }

  setHole(hole: boolean): Feedback {
    const shapes = this.selectedShapes();
    if (shapes.length === 0) return { ok: false, message: 'Sélectionnez une forme' };
    const word = hole ? 'en perçage' : 'en solide';
    const target = shapes.length === 1 ? `Forme ${shapes[0].id}` : `${shapes.length} formes`;
    this.history.run(new UpdateShapes(`${target} ${word}`, shapes.map((s) => ({ id: s.id, patch: { hole } }))));
    return { ok: true, message: `${target} ${word}` };
  }

  resize(size: Partial<Vec3>): Feedback {
    const shapes = this.selectedShapes();
    if (shapes.length === 0) return { ok: false, message: 'Rien à redimensionner : sélectionnez une forme' };
    const patches = shapes.map((s) => ({ id: s.id, patch: { size: { ...s.size, ...size } } }));
    const target = shapes.length === 1 ? `forme ${shapes[0].id}` : `${shapes.length} formes`;
    this.history.run(new UpdateShapes(`Dimensions de la ${target}`, patches));
    const names: Record<keyof Vec3, string> = { x: 'longueur', y: 'largeur', z: 'hauteur' };
    const parts = (Object.keys(size) as (keyof Vec3)[]).map((k) => `${names[k]} ${size[k]} mm`);
    return { ok: true, message: `${target[0].toUpperCase()}${target.slice(1)} : ${parts.join(', ')}` };
  }

  /** « enregistrer » écrase le design ouvert ; « enregistrer sous Nom » en crée un nouveau. */
  save(name?: string): Feedback {
    if (!this.store) return { ok: false, message: 'Enregistrement indisponible' };
    const shapes = this.doc.all();
    if (shapes.length === 0) return { ok: false, message: 'La scène est vide : rien à enregistrer' };
    const target =
      name === undefined && this.current
        ? this.current
        : { id: newDesignId(), nom: name ?? this.untitledName() };
    try {
      this.store.save({ format: 'babiole-design', version: 1, id: target.id, nom: target.nom, modifie: new Date().toISOString(), formes: shapes });
    } catch (error) {
      return { ok: false, message: `Enregistrement impossible : ${error instanceof Error ? error.message : String(error)}` };
    }
    this.setCurrent(target);
    return { ok: true, message: `Design « ${target.nom} » enregistré (${shapes.length} forme${shapes.length > 1 ? 's' : ''})` };
  }

  /** Donne un nom au design ; s'il est déjà enregistré, l'enregistrement est renommé aussi. */
  rename(name: string): Feedback {
    const nom = name.trim();
    if (!nom) return { ok: false, message: 'Le nom ne peut pas être vide' };
    if (!this.current) {
      this.setCurrent({ id: newDesignId(), nom });
      return { ok: true, message: `Design nommé « ${nom} ». Dites « enregistrer » pour le garder` };
    }
    const saved = this.store?.load(this.current.id);
    if (saved) {
      try {
        this.store!.save({ ...saved, nom, modifie: new Date().toISOString() });
      } catch (error) {
        return { ok: false, message: `Renommage impossible : ${error instanceof Error ? error.message : String(error)}` };
      }
    }
    const before = this.current.nom;
    this.setCurrent({ id: this.current.id, nom });
    return { ok: true, message: `« ${before} » renommé en « ${nom} »` };
  }

  newDesign(): Feedback {
    if (this.pages?.isOpen) this.pages.run({ kind: 'close' });
    if (this.tinkercad?.active) this.tinkercad.run({ kind: 'close' });
    if (this.doc.all().length > 0) this.history.run(new ReplaceScene('Nouveau design', [], this.switchTo(null)));
    else this.setCurrent(null);
    this.setSelection([]);
    return { ok: true, message: 'Nouveau design : la scène est vide (« annuler » rend l\'ancienne)' };
  }

  /**
   * Remplace la scène par un design converti (Tinkercad) et l'enregistre dans « Mes designs ».
   * « annuler » rend la scène d'avant.
   */
  importDesign(nom: string, shapes: readonly Omit<Shape, 'id'>[]): Feedback {
    if (this.tinkercad?.active) this.tinkercad.run({ kind: 'close' });
    if (this.pages?.isOpen) this.pages.run({ kind: 'close' });
    // La scène est remplacée en entier : les numéros repartent de 1.
    const placed = shapes.map((shape, i) => ({ ...shape, id: i + 1 }));
    this.history.run(new ReplaceScene(`Ouverture de « ${nom} »`, placed, this.switchTo({ id: newDesignId(), nom })));
    this.setSelection([]);
    this.camera?.frameAll?.();
    const editable = placed.filter((s) => s.kind !== 'maillage').length;
    const imported = placed.length - editable;
    const parts = [`« ${nom} » est dans l'éditeur`];
    parts.push(`${editable} forme${editable > 1 ? 's' : ''} de base`);
    if (imported) parts.push(`${imported} objet${imported > 1 ? 's' : ''} importé${imported > 1 ? 's' : ''} (groupes, formes tournées ou générateurs)`);
    const saved = this.save();
    parts.push(saved.ok ? 'enregistré dans Mes designs' : saved.message);
    return { ok: true, message: parts.join(' · ') };
  }

  /** Ouvre un design enregistré à la place de la scène ; « annuler » rend l'ancienne. */
  openSaved(id: string): Feedback {
    const design = this.store?.load(id);
    if (!design) return { ok: false, message: 'Design introuvable' };
    if (this.tinkercad?.active) this.tinkercad.run({ kind: 'close' });
    const previous = this.current;
    this.history.run(new ReplaceScene(`Ouverture de « ${design.nom} »`, design.formes, this.switchTo({ id: design.id, nom: design.nom })));
    this.setSelection([]);
    this.camera?.frameAll?.();
    const back = previous ? ` : « annuler » revient à « ${previous.nom} », avec vos changements` : ' (« annuler » rend la scène d’avant)';
    return { ok: true, message: `Design « ${design.nom} » ouvert${back}` };
  }

  onCurrentChange(listener: () => void): () => void {
    this.currentListeners.add(listener);
    return () => this.currentListeners.delete(listener);
  }

  /** Le design ouvert suit le remplacement de scène, dans les deux sens. */
  private switchTo(after: { id: string; nom: string } | null): (applied: boolean) => void {
    const before = this.current;
    return (applied) => this.setCurrent(applied ? after : before);
  }

  private setCurrent(current: { id: string; nom: string } | null): void {
    this.current = current;
    for (const listener of this.currentListeners) listener();
  }

  private untitledName(): string {
    const names = new Set(this.store?.list().map((d) => d.nom));
    let n = 1;
    while (names.has(`Sans titre ${n}`)) n++;
    return `Sans titre ${n}`;
  }

  selectedShapes(): Shape[] {
    return this.selectedIds()
      .map((id) => this.doc.get(id))
      .filter((s): s is Shape => s !== undefined);
  }

  move(axis: 'x' | 'y' | 'z', amount: number): Feedback {
    const ids = this.selectedIds();
    if (ids.length === 0) return { ok: false, message: 'Rien à déplacer : sélectionnez une forme' };
    const delta: Vec3 = { x: 0, y: 0, z: 0 };
    delta[axis] = amount;
    this.history.run(new MoveShapes(ids, delta));
    return { ok: true, message: `Déplacé de ${amount} mm sur ${axis.toUpperCase()}` };
  }

  selectedIds(): number[] {
    return [...this.selection].sort((a, b) => a - b);
  }

  isSelected(id: number): boolean {
    return this.selection.has(id);
  }

  setSelection(ids: Iterable<number>): void {
    this.selection = new Set([...ids].filter((id) => this.doc.has(id)));
    for (const listener of this.selectionListeners) listener();
  }

  toggleSelection(id: number): void {
    const next = new Set(this.selection);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    this.setSelection(next);
  }

  onSelectionChange(listener: () => void): () => void {
    this.selectionListeners.add(listener);
    return () => this.selectionListeners.delete(listener);
  }

  /** Après un « annuler », une forme sélectionnée peut avoir disparu. */
  private pruneSelection(): void {
    this.setSelection(this.selection);
  }

  /**
   * Place une nouvelle forme à droite des autres pour qu'elles ne se
   * superposent pas : plus simple à viser au regard et à sélectionner.
   */
  private freeSpot(size: Vec3): Vec3 {
    const shapes = this.doc.all();
    if (shapes.length === 0) return { x: 0, y: 0, z: 0 };
    const maxX = Math.max(...shapes.map((s) => s.position.x + s.size.x / 2));
    return { x: Math.round(maxX + 10 + size.x / 2), y: 0, z: 0 };
  }
}
