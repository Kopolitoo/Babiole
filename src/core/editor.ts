import { isProfileKind, normalizeSketch, sketchProblem, type Point2 } from './profile';
import { encodeStl, fileName } from './stl';
import { encodeObj, meshShape, parseMeshFile } from './meshFiles';
import { AddShape, DuplicateShapes, GroupShapes, KIND_NAMES, MoveShapes, RemoveShapes, ReplaceScene, UngroupShapes, UpdateShapes, defaultShape } from './commands';
import { newDesignId, type DesignStore, type PageOp, type SavedDesign } from './designs';
import { SceneDocument, cloneShape, type Shape, type ShapeInit, type ShapeKind, type Vec3 } from './document';
import { History, type Command } from './history';
import { HELP_TEXT, parse, type Action, type AlignTo, type Axis, type LibraryTab, type Projection, type TinkercadOp, type ToolName, type ViewName, type ColorOp, type ColorChannel, type SketchOp } from './parser';
import { alignShapes, boundsOf, distributeShapes, centerOf, mirrorShape } from './transform';
import { colorName, hexToRgb, hsbToRgb, rgbToHex, rgbToHsb } from './colors';
import { decodeHistory, encodeHistory, HISTORY_LIMIT, shapeKey, SnapshotStep, type SavedHistory } from './designHistory';
import { clampParam, customParams, paramText, paramsOf, paramValue, type ParamKey } from './shapeParams';
import { isRotated, rotateAbout } from './rotation';
import { SHAPES, sizeFromDims } from './shapes';
import { DEFAULT_TEXT, textNaturalSize } from './text';

/** Ce que l'éditeur demande à la vue 3D, sans dépendre de Three.js. */
export interface CameraControl {
  setView(view: ViewName): void;
  /** Regarde la scène depuis cette direction (composantes −1, 0 ou 1). */
  setDirection?(direction: Vec3): void;
  zoom(direction: 'in' | 'out'): void;
  readonly projection: Projection;
  setProjection(mode: Projection): void;
  /** Cadre toutes les formes de la scène (ouverture d'un design). */
  frameAll?(): void;
  /** Centre la vue et le zoom sur ces formes (toutes si la liste est vide). */
  frame?(ids: number[]): void;
  /** « Clic pour poser » : montre la forme sous le pointeur jusqu'au clic (null : arrête). */
  startPlacement?(shape: ShapeInit | null, phrase: string): void;
  /** Forme en cours de pose, s'il y en a une. */
  readonly placing?: string | null;
  /** Triangles de ces formes en millimètres, dans le repère de la scène (export STL). */
  triangles?(ids: number[]): Float32Array;
}

/** Enregistre un fichier produit par l'éditeur (téléchargement du navigateur). */
export interface FileSaver {
  download(name: string, data: Uint8Array, type: string): void;
  /** Ouvre le sélecteur de fichiers à importer (STL, OBJ, .babiole). */
  pick?(): void;
  /** Image PNG (data URL) de ces formes, pour la vignette du fichier .babiole. */
  preview?(shapes: readonly Shape[]): string | null;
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
  /** Ouvre un panneau d'outil (null : le ferme) ; toggle : le ferme s'il est déjà ouvert. */
  showTool?(tool: ToolName | null, toggle?: boolean, tab?: ColorOp): Feedback;
  /** Met le curseur dans un champ de dimension de l'inspecteur. */
  focusField?(field: 'longueur' | 'largeur' | 'hauteur'): Feedback;
  /** Éditeur d'esquisse de l'extrusion sélectionnée. */
  sketch?(op: SketchOp, shape: Shape | null): Feedback;
  /** Met le curseur dans le champ du texte de la forme Texte sélectionnée (touche K). */
  focusText?(): Feedback;
  /** Bascule le plein écran de la fenêtre. */
  fullscreen?(): Feedback;
}

/** Ce que l'éditeur demande à la page des designs (plein écran). */
export interface PageControl {
  readonly isOpen: boolean;
  run(op: PageOp): Feedback;
  /** Redessine la page (après une suppression). */
  refresh?(): void;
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
/** Phrase de création de chaque forme (« cube », « cylindre »…). */
const SHAPE_PHRASE = Object.fromEntries(SHAPES.map((s) => [s.kind, s.phrase])) as Record<ShapeKind, string>;

const READ_ONLY_BLOCKED = new Set<Action['type']>([
  'create', 'move', 'rotate', 'resetRotation', 'group', 'ungroup', 'delete', 'duplicate', 'hole', 'resize', 'rename', 'undo', 'redo',
  'color', 'colorAdjust', 'shapeParam', 'focusField', 'transparent', 'multicolor', 'mirror', 'align', 'distribute', 'tool', 'lock', 'hide', 'showAll',
  'exportStl', 'exportObj', 'exportDesign', 'profile', 'sketch', 'write',
]);

/** Actions refusées sur une forme verrouillée (comme dans Tinkercad). */
const LOCK_BLOCKED = new Set<Action['type']>([
  'move', 'rotate', 'resetRotation', 'group', 'ungroup', 'delete', 'hole', 'resize', 'color', 'colorAdjust', 'shapeParam', 'transparent', 'multicolor', 'mirror', 'align', 'distribute', 'write',
]);

export class Editor {
  readonly doc = new SceneDocument();
  readonly history = new History(this.doc);
  private selection = new Set<number>();
  private selectionListeners = new Set<() => void>();
  camera: CameraControl | null = null;
  tinkercad: TinkercadControl | null = null;
  panels: PanelControl | null = null;
  pages: PageControl | null = null;
  files: FileSaver | null = null;
  /** Où sont enregistrés les designs Babiole. */
  store: DesignStore | null = null;
  /** Formes copiées, en attente de « coller ». */
  clipboard: Shape[] = [];
  /** Design ouvert (null tant que la scène n'a jamais été enregistrée). */
  current: { id: string; nom: string } | null = null;
  private currentListeners = new Set<() => void>();
  /** Dernière commande au moment de l'enregistrement ou de l'ouverture. */
  private cleanAt: Command | null = null;
  /**
   * Changement de design en attente d'une réponse : enregistrer, ne pas enregistrer, rester.
   * label complète « avant… » : « d’ouvrir « Support » », « de commencer un nouveau design ».
   */
  pendingSwitch: { label: string; run: () => Feedback } | null = null;
  /** Suppression d'un design demandée : étape 1 (première confirmation) puis 2 (définitive). */
  pendingDelete: { id: string; nom: string; stage: 1 | 2 } | null = null;
  /**
   * Sauvegarde automatique (réglée par l'interface) : on enregistre au lieu de demander
   * « enregistrer / ne pas enregistrer » avant de changer de design.
   */
  autoSave = false;
  private pendingListeners = new Set<() => void>();

  /** Modifications depuis l'ouverture ou le dernier enregistrement ? */
  get dirty(): boolean {
    return this.history.last !== this.cleanAt && this.doc.all().length > 0;
  }

  onPendingChange(listener: () => void): () => void {
    this.pendingListeners.add(listener);
    return () => this.pendingListeners.delete(listener);
  }

  /** Exécute une phrase. Si une partie est incomprise, rien n'est exécuté. */
  runText(text: string): Feedback {
    const parsed = parse(text);
    if (!parsed.ok) return { ok: false, message: parsed.error };
    const messages: string[] = [];
    for (const action of parsed.actions) {
      const feedback = this.run(action);
      messages.push(feedback.message);
      if (!feedback.ok) return { ok: false, message: messages.join(' · ') };
      // Une question attend sa réponse : la suite de la phrase n'est pas exécutée.
      if (this.pendingSwitch) break;
    }
    return { ok: true, message: messages.join(' · ') };
  }

  run(action: Action): Feedback {
    // Suppression d'un design en attente : on confirme, on annule, ou toute autre action l'abandonne.
    if (action.type === 'deleteDesign') return this.answerDelete(action.confirm);
    if (this.pendingDelete && !(action.type === 'page' && action.op.kind === 'delete')) this.setPendingDelete(null);
    // Question en cours (modifications non enregistrées avant de changer de design).
    const pending = this.pendingSwitch;
    if (pending) {
      if (action.type === 'save') {
        const saved = this.save(action.name);
        if (!saved.ok) return saved;
        this.setPending(null);
        return { ok: true, message: `${saved.message} · ${pending.run().message}` };
      }
      if (action.type === 'confirm' && action.answer === 'discard') {
        this.setPending(null);
        return pending.run();
      }
      if ((action.type === 'confirm' && action.answer === 'cancel') || action.type === 'undo') {
        this.setPending(null);
        return { ok: true, message: `On reste sur « ${this.current?.nom ?? 'Design sans nom'} »` };
      }
      // Toute autre commande : la question est abandonnée, on reste sur ce design.
      this.setPending(null);
    }
    if (action.type === 'confirm') return { ok: false, message: 'Aucune question en attente' };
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
      const cameraPanel = action.type === 'tool' && (action.tool === 'vue' || action.tool === null);
      if (READ_ONLY_BLOCKED.has(action.type) && !cameraPanel) {
        return {
          ok: false,
          message: 'Ceci est l’aperçu d’un design Tinkercad, en lecture seule : bouton Modifier (E) pour en faire un design Babiole, ou Fermer (Échap) pour revenir à votre design',
        };
      }
    }
    if (LOCK_BLOCKED.has(action.type)) {
      const locked = this.selectedShapes().filter((s) => s.verrouille);
      if (locked.length > 0) {
        const which = locked.length === 1 ? `La forme ${locked[0].id} est verrouillée` : `Les formes ${locked.map((s) => s.id).join(', ')} sont verrouillées`;
        return { ok: false, message: `${which} : Ctrl+L pour déverrouiller` };
      }
    }
    switch (action.type) {
      case 'lock':
        return this.toggleLock();
      case 'hide':
        return this.hideSelection();
      case 'showAll':
        return this.showHidden();
      case 'exportStl':
        return this.exportStl();
      case 'exportObj':
        return this.exportStl('obj');
      case 'exportDesign':
        return this.exportDesign();
      case 'importFile':
        if (!this.files?.pick) return { ok: false, message: 'Import indisponible' };
        this.files.pick();
        return { ok: true, message: 'Choisissez un fichier STL, OBJ ou .babiole' };
      case 'profile':
        return this.setProfile(action.points);
      case 'write':
        return this.setText(action.text);
      case 'sketch': {
        const selected = this.selectedShapes();
        if (action.op === 'ouvrir' && selected.length === 1 && selected[0].kind === 'texte') {
          return this.panels?.focusText ? this.panels.focusText() : { ok: false, message: 'Champ du texte indisponible' };
        }
        if (!this.panels?.sketch) return { ok: false, message: 'Esquisse indisponible' };
        const shape = this.selectedShapes().filter((s) => isProfileKind(s.kind));
        if (action.op === 'ouvrir' && shape.length !== 1) return { ok: false, message: 'Sélectionnez une extrusion, un pivot ou une hélice (un seul) pour modifier son esquisse' };
        return this.panels.sketch(action.op, shape[0] ?? null);
      }
      case 'create':
        this.camera?.startPlacement?.(null, '');
        return this.create(action.kind, action.dims, action.at, action.rotation);
      case 'place':
        return this.startPlace(action.kind, action.dims);
      case 'cancelPlace':
        if (!this.camera?.placing) return { ok: false, message: 'Aucune forme en cours de pose' };
        this.camera.startPlacement?.(null, '');
        return { ok: true, message: 'Pose annulée' };
      case 'move':
        return this.move(action.axis, action.amount);
      case 'rotate':
        return this.rotate(action.axis, action.degrees);
      case 'resetRotation':
        return this.resetRotation();
      case 'color':
        return this.setColor(action.color);
      case 'colorAdjust':
        return this.adjustColor(action.channel, action.delta);
      case 'focusField':
        if (this.selectedIds().length === 0) return { ok: false, message: 'Sélectionnez d’abord une forme' };
        return this.panels?.focusField ? this.panels.focusField(action.field) : { ok: false, message: 'Champ indisponible' };
      case 'shapeParam':
        return this.setParam(action.key, action.delta, action.value);
      case 'transparent':
        return this.setTransparent(action.transparent);
      case 'multicolor':
        return this.setMulticolor(action.multicolor);
      case 'mirror':
        return this.mirror(action.axis);
      case 'align':
        return this.align(action.axis, action.to);
      case 'distribute':
        return this.distribute(action.axis);
      case 'tool':
        return this.panels?.showTool ? this.panels.showTool(action.tool, action.toggle, action.tab) : { ok: false, message: 'Outils indisponibles' };
      case 'group':
        return this.group(action.lot);
      case 'ungroup':
        return this.ungroup();
      case 'select': {
        const missing = action.ids.filter((id) => !this.doc.has(id));
        if (missing.length > 0) return { ok: false, message: `Pas de forme numéro ${missing.join(', ')}` };
        const hidden = action.ids.filter((id) => this.doc.get(id)?.masque);
        if (hidden.length > 0) return { ok: false, message: `Forme ${hidden.join(', ')} masquée : Ctrl+Maj+H pour afficher les formes masquées` };
        this.setSelection(action.ids);
        return { ok: true, message: `Sélection : ${action.ids.join(', ')}` };
      }
      case 'selectAll': {
        const ids = this.doc.all().filter((s) => !s.masque).map((s) => s.id);
        this.setSelection(ids);
        return { ok: true, message: ids.length ? (ids.length > 1 ? `${ids.length} formes sélectionnées` : "1 forme sélectionnée") : 'La scène est vide' };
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
        return { ok: true, message: `Annulé : ${command.label}` };
      }
      case 'redo': {
        const command = this.history.redo();
        this.pruneSelection();
        return command ? { ok: true, message: `Rétabli : ${command.label}` } : { ok: false, message: 'Rien à rétablir' };
      }
      case 'view':
        this.camera?.setView(action.view);
        return { ok: true, message: `Vue ${action.view === 'iso' ? 'en perspective' : action.view}` };
      case 'viewDirection': {
        if (!this.camera?.setDirection) return { ok: false, message: 'Vue 3D indisponible' };
        this.camera.setDirection(action.direction);
        return { ok: true, message: `Vue ${directionName(action.direction)}` };
      }
      case 'zoom':
        this.camera?.zoom(action.direction);
        return { ok: true, message: action.direction === 'in' ? 'Zoom avant' : 'Zoom arrière' };
      case 'help':
        return { ok: true, message: HELP_TEXT.join('\n') };
      case 'fullscreen':
        return this.panels?.fullscreen?.() ?? { ok: false, message: 'Plein écran indisponible' };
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

  /**
   * « Clic pour poser » : la forme suit le pointeur dans la vue ; un clic la pose (phrase
   * « placer cube en x y z »), Entrée la pose à une place libre, Échap annule.
   */
  startPlace(kind: ShapeKind, dims: number[]): Feedback {
    const size = sizeFromDims(kind, dims);
    if (!size) return { ok: false, message: `Trop de dimensions pour : ${KIND_NAMES[kind]}` };
    if (this.tinkercad?.active) this.tinkercad.run({ kind: 'close' });
    if (this.pages?.isOpen) this.pages.run({ kind: 'close' });
    const phrase = [SHAPE_PHRASE[kind], ...dims].join(' ');
    if (!this.camera?.startPlacement) return this.create(kind, dims);
    this.camera.startPlacement(defaultShape(kind, size), phrase);
    return { ok: true, message: `${KIND_NAMES[kind][0].toUpperCase()}${KIND_NAMES[kind].slice(1)} : glissez ou visez l'endroit puis cliquez (sur le plan ou sur une forme) · Entrée : à une place libre · Échap : annuler` };
  }

  /**
   * Nouvelle esquisse de l'extrusion ou du pivot sélectionné (annulable) : vérifiée (pas de
   * croisement ; à droite de l'axe pour un pivot), ramenée à sa place (voir normalizeSketch) ;
   * l'encombrement de la forme suit l'esquisse.
   */
  setProfile(points: Point2[]): Feedback {
    const shapes = this.selectedShapes().filter((s) => isProfileKind(s.kind));
    if (shapes.length !== 1) return { ok: false, message: 'Sélectionnez une extrusion, un pivot ou une hélice (un seul)' };
    const shape = shapes[0];
    const kind = shape.kind as 'extrusion' | 'pivot' | 'helice';
    if (shape.verrouille) return { ok: false, message: 'Forme verrouillée : Ctrl+L pour la déverrouiller' };
    const quality = paramValue(shape, 'qualite');
    const problem = sketchProblem(kind, points, quality);
    if (problem) return { ok: false, message: problem };
    const { profil, size: measured } = normalizeSketch(kind, points, quality);
    const fr = (n: number) => String(n).replace('.', ',');
    if (kind === 'helice') {
      // Hélice : la section garde la taille dessinée (diamètre de l'esquisse = sa largeur) ;
      // l'encombrement de l'hélice est recalculé par le document.
      const parametres = { ...shape.parametres, esquisse: measured.x };
      this.history.run(new UpdateShapes('Section de l’hélice', [{ id: shape.id, patch: { profil, parametres } }]));
      return { ok: true, message: `Section de ${points.length} points : ${fr(measured.x)} × ${fr(measured.y)} mm` };
    }
    const size = { ...shape.size, ...measured };
    const label = kind === 'pivot' ? 'Profil du pivot' : 'Profil de l’extrusion';
    this.history.run(new UpdateShapes(label, [{ id: shape.id, patch: { profil, size } }]));
    const dims = kind === 'pivot' ? `Ø ${fr(size.x)} × ${fr(size.z)} mm` : `${fr(size.x)} × ${fr(size.y)} mm`;
    return { ok: true, message: `Profil de ${points.length} points : ${dims}` };
  }

  /**
   * Texte des formes Texte sélectionnées (annulable). Les lettres gardent leur hauteur : la
   * longueur suit le nouveau texte, comme dans Tinkercad.
   */
  setText(text: string): Feedback {
    const shapes = this.selectedShapes().filter((s) => s.kind === 'texte');
    if (shapes.length === 0) return { ok: false, message: 'Sélectionnez une forme Texte (bibliothèque : Texte)' };
    const wanted = text.replace(/[\r\n\t]+/g, ' ');
    if (!textNaturalSize(wanted)) return { ok: false, message: 'Écrivez au moins une lettre ou un chiffre' };
    const locked = shapes.find((s) => s.verrouille);
    if (locked) return { ok: false, message: `Forme ${locked.id} verrouillée : Ctrl+L pour la déverrouiller` };
    const patches = shapes
      .filter((s) => (s.texte ?? DEFAULT_TEXT) !== wanted)
      .map((s) => ({ id: s.id, patch: { texte: wanted, size: resizedText(s, wanted, paramValue(s, 'police')) } }));
    if (patches.length === 0) return { ok: true, message: `Le texte est déjà « ${wanted} »` };
    this.history.run(new UpdateShapes('Texte', patches));
    return { ok: true, message: `Texte : « ${wanted} »` };
  }

  /**
   * Export STL, comme « Exporter » de Tinkercad : formes sélectionnées, sinon toute la scène.
   * Les perçages hors groupe et les formes masquées n'y sont pas (rien à imprimer).
   */
  exportStl(format: 'stl' | 'obj' = 'stl'): Feedback {
    if (!this.camera?.triangles || !this.files) return { ok: false, message: 'Export indisponible' };
    const selected = this.selectedShapes();
    const pool = selected.length > 0 ? selected : this.doc.all();
    const shapes = pool.filter((s) => !s.hole && !s.masque);
    if (shapes.length === 0) return { ok: false, message: 'Rien à exporter : aucune forme solide visible' };
    const triangles = this.camera.triangles(shapes.map((s) => s.id));
    const title = this.current?.nom ?? 'Design sans nom';
    const name = fileName(title, format);
    if (format === 'obj') this.files.download(name, new TextEncoder().encode(encodeObj(triangles, title)), 'model/obj');
    else this.files.download(name, encodeStl(triangles, title), 'model/stl');
    const what = selected.length > 0 ? `${shapes.length} forme${shapes.length > 1 ? 's' : ''} sélectionnée${shapes.length > 1 ? 's' : ''}` : 'toute la scène';
    return { ok: true, message: `Export ${format.toUpperCase()} (${what}, ${triangles.length / 9} triangles) : ${name}` };
  }

  /** Le design entier (formes et propriétés, modifiables) dans un fichier .babiole. */
  exportDesign(): Feedback {
    if (!this.files) return { ok: false, message: 'Export indisponible' };
    const shapes = this.doc.all();
    if (shapes.length === 0) return { ok: false, message: 'Rien à enregistrer : la scène est vide' };
    const nom = this.current?.nom ?? 'Design sans nom';
    // L'aperçu vient en tête du fichier : la vignette de l'Explorateur le trouve sans tout lire.
    const apercu = this.files.preview?.(shapes.filter((s) => !s.masque)) ?? undefined;
    const design: SavedDesign = {
      format: 'babiole-design', version: 1, ...(apercu ? { apercu } : {}), id: this.current?.id ?? newDesignId(), nom, modifie: new Date().toISOString(),
      formes: shapes.map(cloneShape),
    };
    const name = fileName(nom, 'babiole');
    this.files.download(name, new TextEncoder().encode(JSON.stringify(design)), 'application/json');
    return { ok: true, message: `Design enregistré sur le disque : ${name} (Ctrl+I pour le rouvrir)` };
  }

  /**
   * Importe un fichier : un STL ou un OBJ devient un objet importé à côté des formes
   * (« annuler » le retire) ; un fichier .babiole s'ouvre comme un design.
   */
  importFile(name: string, bytes: Uint8Array): Feedback {
    if (/\.(babiole|json)$/i.test(name)) {
      let design: Partial<SavedDesign>;
      try {
        design = JSON.parse(new TextDecoder().decode(bytes)) as Partial<SavedDesign>;
      } catch {
        return { ok: false, message: `« ${name} » n’est pas un fichier Babiole lisible` };
      }
      if (design.format !== 'babiole-design' || !Array.isArray(design.formes)) return { ok: false, message: `« ${name} » n’est pas un design Babiole` };
      const nom = design.nom || name.replace(/\.(babiole|json)$/i, '');
      // Déjà dans « Mes designs », pas plus ancien que le fichier : on rouvre celui-là (pas de doublon).
      const stored = design.id ? this.store?.load(design.id) : null;
      if (stored && (!design.modifie || stored.modifie >= design.modifie)) return this.openSaved(stored.id);
      return this.importDesign(nom, design.formes.map(({ id: _id, ...rest }) => rest));
    }
    let positions: Float32Array;
    try {
      positions = parseMeshFile(name, bytes);
    } catch (error) {
      return { ok: false, message: `Import de « ${name} » impossible : ${error instanceof Error ? error.message : String(error)}` };
    }
    if (this.tinkercad?.active) this.tinkercad.run({ kind: 'close' });
    if (this.pages?.isOpen) this.pages.run({ kind: 'close' });
    const shape = meshShape(positions, name);
    const command = new DuplicateShapes([shape], this.besideScene([shape]), `Import de ${name}`);
    this.history.run(command);
    this.setSelection(command.copyIds);
    const { x, y, z } = shape.size;
    return { ok: true, message: `« ${shape.nom} » importé : forme ${command.copyIds[0]}, ${positions.length / 9} triangles, ${x} × ${y} × ${z} mm` };
  }

  /** Décalage qui pose ces formes à droite de la scène (ou au centre d'une scène vide). */
  private besideScene(shapes: readonly Shape[]): Vec3 {
    const minX = Math.min(...shapes.map((s) => s.position.x - s.size.x / 2));
    const maxX = Math.max(...shapes.map((s) => s.position.x + s.size.x / 2));
    const minY = Math.min(...shapes.map((s) => s.position.y - s.size.y / 2));
    const maxY = Math.max(...shapes.map((s) => s.position.y + s.size.y / 2));
    const existing = this.doc.all();
    return existing.length === 0
      ? { x: Math.round(-(minX + maxX) / 2), y: Math.round(-(minY + maxY) / 2), z: 0 }
      : { x: Math.round(Math.max(...existing.map((s) => s.position.x + s.size.x / 2)) + 10 - minX), y: Math.round(-(minY + maxY) / 2), z: 0 };
  }

  create(kind: ShapeKind, dims: number[], at?: Vec3, rotation?: Vec3): Feedback {
    const size = sizeFromDims(kind, dims);
    if (!size) return { ok: false, message: `Trop de dimensions pour : ${KIND_NAMES[kind]}` };
    // Une forme ajoutée pendant la visionneuse serait invisible : on revient à l'éditeur.
    if (this.tinkercad?.active) this.tinkercad.run({ kind: 'close' });
    const init = defaultShape(kind, size, at ?? this.freeSpot(size));
    if (rotation && (rotation.x || rotation.y || rotation.z)) init.rotation = rotation;
    const command = new AddShape(init);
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
      return { ok: true, message: `${result.message}. Fermez l’aperçu (Échap), puis collez (Ctrl+V)` };
    }
    const shapes = this.selectedShapes();
    if (shapes.length === 0) return { ok: false, message: 'Rien à copier : sélectionnez une forme' };
    this.clipboard = shapes;
    return { ok: true, message: `${shapes.length > 1 ? `${shapes.length} formes copiées` : `Forme ${shapes[0].id} copiée`} : collez-les avec Ctrl+V` };
  }

  /** Colle à droite des formes existantes (ou au centre d'une scène vide) et sélectionne les copies. */
  paste(): Feedback {
    if (this.clipboard.length === 0) return { ok: false, message: 'Rien à coller : copiez d’abord une forme' };
    if (this.pages?.isOpen) this.pages.run({ kind: 'close' });
    if (this.tinkercad?.active) this.tinkercad.run({ kind: 'close' });
    const shapes = this.clipboard;
    const offset = this.besideScene(shapes);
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
    // Engrenage, tige filetée : le diamètre suit la norme (module et dents, taille du filet).
    if (size.z === undefined && shapes.every((s) => s.kind === 'engrenage' || s.kind === 'filetage')) {
      return { ok: false, message: 'Diamètre fixé par la norme : changez le module et les dents (engrenage) ou la taille du filet ; la hauteur reste libre' };
    }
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
    // Les 100 dernières modifications partent avec le design (annuler après réouverture).
    let historique: SavedHistory | undefined;
    try {
      historique = encodeHistory(this.history.snapshots(shapes, HISTORY_LIMIT), shapes);
    } catch {
      historique = undefined;
    }
    try {
      // Aperçu en tête : la vignette de l'Explorateur le lit dans le fichier .babiole.
      let apercu: string | null | undefined;
      try {
        apercu = this.files?.preview?.(shapes.filter((s) => !s.masque));
      } catch {
        apercu = null;
      }
      this.store.save({ format: 'babiole-design', version: 1, ...(apercu ? { apercu } : {}), id: target.id, nom: target.nom, modifie: new Date().toISOString(), formes: shapes, historique });
    } catch (error) {
      return { ok: false, message: `Enregistrement impossible : ${error instanceof Error ? error.message : String(error)}` };
    }
    this.setCurrent(target);
    this.cleanAt = this.history.last;
    return { ok: true, message: `Design « ${target.nom} » enregistré (${shapes.length} forme${shapes.length > 1 ? 's' : ''})` };
  }

  /** Première étape : la page des designs demande la suppression du design `id`. */
  requestDelete(id: string): Feedback {
    const design = this.store?.list().find((d) => d.id === id);
    if (!design) return { ok: false, message: 'Design introuvable' };
    this.setPendingDelete({ id, nom: design.nom, stage: 1 });
    return { ok: true, message: `Supprimer « ${design.nom} » ? Confirmer (Entrée) ou Annuler (Échap)` };
  }

  private answerDelete(confirm: boolean): Feedback {
    const pending = this.pendingDelete;
    if (!pending) return { ok: false, message: 'Aucune suppression en attente' };
    if (!confirm) {
      this.setPendingDelete(null);
      return { ok: true, message: `« ${pending.nom} » est gardé` };
    }
    if (pending.stage === 1) {
      this.setPendingDelete({ ...pending, stage: 2 });
      return { ok: true, message: `Dernière confirmation : « ${pending.nom} » sera effacé définitivement. Supprimer définitivement (Entrée) ou Annuler (Échap)` };
    }
    this.setPendingDelete(null);
    try {
      this.store!.remove(pending.id);
    } catch (error) {
      return { ok: false, message: `Suppression impossible : ${error instanceof Error ? error.message : String(error)}` };
    }
    // Le design ouvert vient d'être effacé : l'éditeur repart d'une scène vide.
    if (this.current?.id === pending.id) this.switchScene('Design supprimé', [], null);
    this.pages?.refresh?.();
    return { ok: true, message: `« ${pending.nom} » supprimé` };
  }

  private setPendingDelete(pending: Editor['pendingDelete']): void {
    this.pendingDelete = pending;
    for (const listener of this.pendingListeners) listener();
  }

  /** Donne un nom au design ; s'il est déjà enregistré, l'enregistrement est renommé aussi. */
  rename(name: string): Feedback {
    const nom = name.trim();
    if (!nom) return { ok: false, message: 'Le nom ne peut pas être vide' };
    if (!this.current) {
      this.setCurrent({ id: newDesignId(), nom });
      return { ok: true, message: `Design nommé « ${nom} ». Enregistrez (Ctrl+S) pour le garder` };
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
    return this.guardSwitch('de commencer un nouveau design', () => {
      if (this.pages?.isOpen) this.pages.run({ kind: 'close' });
      if (this.tinkercad?.active) this.tinkercad.run({ kind: 'close' });
      this.switchScene('Nouveau design', [], null);
      return { ok: true, message: 'Nouveau design : la scène est vide' };
    });
  }

  /**
   * Avant de quitter le design ouvert : s'il a des modifications non enregistrées, on demande
   * d'abord (« enregistrer », « ne pas enregistrer » ou « rester »).
   */
  private guardSwitch(label: string, run: () => Feedback): Feedback {
    if (!this.dirty) return run();
    if (this.autoSave) {
      const saved = this.save();
      if (saved.ok) return run();
    }
    if (this.pages?.isOpen) this.pages.run({ kind: 'close' });
    if (this.tinkercad?.active) this.tinkercad.run({ kind: 'close' });
    this.setPending({ label, run });
    const nom = this.current?.nom ?? 'Design sans nom';
    return {
      ok: true,
      message: `« ${nom} » a des modifications non enregistrées : Enregistrer, Ne pas enregistrer ou Rester`,
    };
  }

  /** Reprend l'historique enregistré s'il mène bien à la scène ouverte ; rend le nombre d'étapes. */
  private restoreHistory(saved: SavedHistory | undefined, shapes: readonly Shape[]): number {
    if (!saved) return 0;
    try {
      const { states, labels } = decodeHistory(saved);
      const last = states[states.length - 1];
      const same = last.length === shapes.length && last.every((s, i) => shapeKey(s) === shapeKey(shapes[i]));
      if (!same) return 0;
      this.history.restore(labels.map((label, i) => new SnapshotStep(label, states[i], states[i + 1])));
      this.cleanAt = this.history.last;
      return labels.length;
    } catch {
      return 0;
    }
  }

  /** Remplace la scène par un autre design, qui part avec un historique vide. */
  private switchScene(label: string, shapes: readonly Shape[], next: { id: string; nom: string } | null): void {
    if (this.doc.all().length > 0 || shapes.length > 0) this.history.run(new ReplaceScene(label, shapes));
    this.history.clear();
    this.cleanAt = null;
    this.setSelection([]);
    this.setCurrent(next);
  }

  private setPending(pending: { label: string; run: () => Feedback } | null): void {
    this.pendingSwitch = pending;
    for (const listener of this.pendingListeners) listener();
  }

  /**
   * Remplace la scène par un design converti (Tinkercad) et l'enregistre dans « Mes designs ».
   * « annuler » rend la scène d'avant.
   */
  importDesign(nom: string, shapes: readonly Omit<Shape, 'id'>[]): Feedback {
    return this.guardSwitch(`d’ouvrir « ${nom} »`, () => this.doImport(nom, shapes));
  }

  private doImport(nom: string, shapes: readonly Omit<Shape, 'id'>[]): Feedback {
    if (this.tinkercad?.active) this.tinkercad.run({ kind: 'close' });
    if (this.pages?.isOpen) this.pages.run({ kind: 'close' });
    // La scène est remplacée en entier : les numéros repartent de 1.
    const placed = shapes.map((shape, i) => ({ ...shape, id: i + 1 }));
    this.switchScene(`Ouverture de « ${nom} »`, placed, { id: newDesignId(), nom });
    this.camera?.frameAll?.();
    const groups = placed.filter((s) => s.kind === 'groupe').length;
    const meshes = placed.filter((s) => s.kind === 'maillage').length;
    const basic = placed.length - groups - meshes;
    const parts = [`« ${nom} » est dans l'éditeur`];
    if (basic) parts.push(`${basic} forme${basic > 1 ? 's' : ''} de base`);
    if (groups) parts.push(`${groups} groupe${groups > 1 ? 's' : ''}`);
    if (meshes) parts.push(`${meshes} objet${meshes > 1 ? 's' : ''} figé${meshes > 1 ? 's' : ''} (générateurs, textes…)`);
    const saved = this.save();
    parts.push(saved.ok ? 'enregistré dans Mes designs' : saved.message);
    return { ok: true, message: parts.join(' · ') };
  }

  /** Ouvre un design enregistré à la place de la scène ; « annuler » rend l'ancienne. */
  openSaved(id: string): Feedback {
    const design = this.store?.load(id);
    if (!design) return { ok: false, message: 'Design introuvable' };
    return this.guardSwitch(`d’ouvrir « ${design.nom} »`, () => {
      if (this.tinkercad?.active) this.tinkercad.run({ kind: 'close' });
      if (this.pages?.isOpen) this.pages.run({ kind: 'close' });
      this.switchScene(`Ouverture de « ${design.nom} »`, design.formes, { id: design.id, nom: design.nom });
      const steps = this.restoreHistory(design.historique, design.formes);
      this.camera?.frameAll?.();
      return { ok: true, message: `Design « ${design.nom} » ouvert${steps ? ` · ${steps} modification${steps > 1 ? 's' : ''} à annuler` : ''}` };
    });
  }

  onCurrentChange(listener: () => void): () => void {
    this.currentListeners.add(listener);
    return () => this.currentListeners.delete(listener);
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

  /** Regroupe la sélection : les solides sont réunis et les perçages les creusent. */
  group(lot = false): Feedback {
    const ids = this.selectedIds();
    if (ids.length < 2) return { ok: false, message: 'Sélectionnez au moins deux formes à regrouper (clic, Maj+clic pour en ajouter, ou Ctrl+A)' };
    const id = this.doc.allocateId();
    const order = [...this.selection].filter((n) => ids.includes(n));
    this.history.run(new GroupShapes(ids, id, order, lot));
    this.setSelection([id]);
    if (lot) return { ok: true, message: `Lot ${id} : ${ids.length} formes regroupées sans fusion, chacune garde sa couleur` };
    const holes = this.doc.get(id)?.enfants?.filter((s) => s.hole).length ?? 0;
    return { ok: true, message: `Groupe ${id} : ${ids.length} formes${holes ? `, dont ${holes} perçage${holes > 1 ? 's' : ''} creusant les autres` : ''}` };
  }

  /** Défait les groupes sélectionnés ; leurs formes sont sélectionnées. */
  ungroup(): Feedback {
    const ids = this.selectedShapes().filter((s) => s.kind === 'groupe').map((s) => s.id);
    if (ids.length === 0) return { ok: false, message: 'Sélectionnez un groupe à dissocier' };
    const command = new UngroupShapes(ids, () => this.doc.allocateId());
    this.history.run(command);
    this.setSelection(command.created);
    return { ok: true, message: `Groupe dissocié : formes ${command.created.join(', ')}` };
  }

  /** Tourne chaque forme sélectionnée autour de son centre, d'un angle autour d'un axe du monde. */
  rotate(axis: 'x' | 'y' | 'z', degrees: number): Feedback {
    const shapes = this.selectedShapes();
    if (shapes.length === 0) return { ok: false, message: 'Rien à tourner : sélectionnez une forme' };
    const patches = shapes.map((s) => ({ id: s.id, patch: { rotation: rotateAbout(s.rotation, axis, degrees) } }));
    this.history.run(new UpdateShapes(`Rotation de ${degrees}° autour de ${axis.toUpperCase()}`, patches));
    return { ok: true, message: `Tourné de ${degrees}° autour de ${axis.toUpperCase()}` };
  }

  /**
   * Couleur unie : une forme perçage redevient solide ; un groupe prend une seule couleur, et ses
   * formes solides aussi (dissocié ensuite, il les rend de cette couleur, comme dans Tinkercad).
   */
  setColor(color: string): Feedback {
    const shapes = this.selectedShapes();
    if (shapes.length === 0) return { ok: false, message: 'Rien à colorer : sélectionnez une forme' };
    const paint = (list: readonly Shape[]): Shape[] =>
      list.map((child) => ({ ...child, ...(child.hole ? {} : { color }), ...(child.enfants ? { enfants: paint(child.enfants), multicolore: false } : {}) }));
    const patches = shapes.map((s) => ({
      id: s.id,
      patch: s.kind === 'groupe' ? { color, hole: false, multicolore: false, enfants: paint(s.enfants ?? []) } : { color, hole: false },
    }));
    const name = colorName(color);
    this.history.run(new UpdateShapes(`Couleur ${name}`, patches));
    return { ok: true, message: `${this.targetText(shapes)} en ${name}` };
  }

  /**
   * Règle un canal (RGB 0–255, teinte 0–360 en boucle, saturation et luminosité 0–100)
   * en partant de la couleur de la première forme solide sélectionnée.
   */
  adjustColor(channel: ColorChannel, delta: number): Feedback {
    const shapes = this.selectedShapes();
    if (shapes.length === 0) return { ok: false, message: 'Rien à colorer : sélectionnez une forme' };
    const base = (shapes.find((s) => !s.hole) ?? shapes[0]).color;
    const rgb = hexToRgb(base);
    let color: string;
    if (channel === 'rouge' || channel === 'vert' || channel === 'bleu') {
      const key = channel === 'rouge' ? 'r' : channel === 'vert' ? 'g' : 'b';
      rgb[key] = Math.max(0, Math.min(255, rgb[key] + delta));
      color = rgbToHex(rgb);
    } else {
      const hsb = rgbToHsb(rgb);
      if (channel === 'teinte') hsb.h = (((hsb.h + delta) % 360) + 360) % 360;
      else if (channel === 'saturation') hsb.s = Math.max(0, Math.min(100, hsb.s + delta));
      else hsb.b = Math.max(0, Math.min(100, hsb.b + delta));
      color = rgbToHex(hsbToRgb(hsb));
    }
    if (color === base.toLowerCase() && shapes.every((s) => s.color.toLowerCase() === color && !s.hole)) {
      return { ok: true, message: `Couleur inchangée : ${color} (limite atteinte, ou pas trop petit : essayez ±10)` };
    }
    return this.setColor(color);
  }

  /**
   * Propriété des formes sélectionnées qui l'ont (côtés, biseau…) : ajoutée (delta) ou
   * fixée (value), dans ses bornes. Les autres formes de la sélection ne changent pas.
   */
  setParam(key: ParamKey, delta?: number, value?: number): Feedback {
    const shapes = this.selectedShapes();
    if (shapes.length === 0) return { ok: false, message: 'Sélectionnez une forme' };
    const concerned = shapes.filter((s) => paramsOf(s.kind).some((p) => p.key === key));
    if (concerned.length === 0) {
      const kinds = [...new Set(shapes.map((s) => KIND_NAMES[s.kind]))].join(', ');
      return { ok: false, message: `Pas de propriété « ${key} » pour : ${kinds}` };
    }
    const spec = paramsOf(concerned[0].kind).find((p) => p.key === key)!;
    const patches = concerned
      .map((s) => {
        const current = paramValue(s, key);
        const next = clampParam(spec, s, value ?? current + (delta ?? 0));
        return { shape: s, current, next };
      })
      .filter((c) => c.next !== c.current)
      .map(({ shape, next }) => {
        const parametres = customParams({ ...shape, parametres: { ...shape.parametres, [key]: next } });
        // Changer de police change la longueur des lettres, pas leur hauteur.
        if (shape.kind === 'texte' && key === 'police') {
          return { id: shape.id, patch: { parametres, size: resizedText(shape, shape.texte ?? DEFAULT_TEXT, next) } };
        }
        return { id: shape.id, patch: { parametres } };
      });
    const shown = (n: number) => `${paramText(spec, n)}${spec.unit ? ' mm' : ''}`;
    if (patches.length === 0) {
      return { ok: true, message: `${spec.label} déjà à ${shown(paramValue(concerned[0], key))} (bornes ${shown(spec.min)} à ${shown(Math.max(spec.min, spec.max(concerned[0])))})` };
    }
    this.history.run(new UpdateShapes(`${spec.label}`, patches));
    return { ok: true, message: `${spec.label} : ${shown(paramValue(this.doc.get(concerned[0].id)!, key))}` };
  }

  setTransparent(wanted: boolean | 'toggle'): Feedback {
    const shapes = this.selectedShapes();
    if (shapes.length === 0) return { ok: false, message: 'Sélectionnez une forme' };
    const transparent = wanted === 'toggle' ? !shapes.every((s) => s.transparent) : wanted;
    const word = transparent ? 'transparente' : 'opaque';
    this.history.run(new UpdateShapes(`Forme ${word}`, shapes.map((s) => ({ id: s.id, patch: { transparent: transparent || undefined } }))));
    return { ok: true, message: `${this.targetText(shapes)} ${word}${shapes.length > 1 ? 's' : ''}` };
  }

  setMulticolor(wanted: boolean | 'toggle'): Feedback {
    const groups = this.selectedShapes().filter((s) => s.kind === 'groupe');
    if (groups.length === 0) return { ok: false, message: 'Multicolore ne concerne que les groupes : sélectionnez un groupe' };
    const multicolor = wanted === 'toggle' ? !groups.every((s) => s.multicolore) : wanted;
    this.history.run(new UpdateShapes(multicolor ? 'Groupe multicolore' : 'Groupe d’une seule couleur', groups.map((s) => ({ id: s.id, patch: { multicolore: multicolor } }))));
    return { ok: true, message: multicolor ? 'Chaque forme du groupe garde sa couleur' : `Groupe tout en ${colorName(groups[0].color)}` };
  }

  /** Miroir de la sélection par rapport à son centre, selon un axe du monde. */
  mirror(axis: Axis): Feedback {
    const shapes = this.selectedShapes();
    if (shapes.length === 0) return { ok: false, message: 'Rien à retourner : sélectionnez une forme' };
    const bounds = boundsOf(shapes);
    const center = centerOf(bounds);
    const patches = shapes.map((s) => ({ id: s.id, patch: mirrorShape(s, axis, center) }));
    const names: Record<Axis, string> = { x: 'gauche-droite (X)', y: 'avant-arrière (Y)', z: 'haut-bas (Z)' };
    this.history.run(new UpdateShapes(`Miroir ${axis.toUpperCase()}`, patches));
    return { ok: true, message: `${this.targetText(shapes)} en miroir ${names[axis]}` };
  }

  /** Aligne les formes sélectionnées entre elles (au moins deux), comme l'outil Aligner. */
  align(axis: Axis, to: AlignTo): Feedback {
    const shapes = this.selectedShapes();
    if (shapes.length < 2) return { ok: false, message: 'Sélectionnez au moins deux formes à aligner (Maj+clic pour en ajouter)' };
    const moves = alignShapes(shapes, axis, to).filter((m) => m.delta !== 0);
    const sides: Record<Axis, Record<AlignTo, string>> = {
      x: { min: 'à gauche', centre: 'au centre gauche-droite', max: 'à droite' },
      y: { min: 'à l’avant', centre: 'au centre avant-arrière', max: 'à l’arrière' },
      z: { min: 'en bas', centre: 'au milieu de la hauteur', max: 'en haut' },
    };
    if (moves.length === 0) return { ok: true, message: `Déjà alignées ${sides[axis][to]}` };
    const byId = new Map(shapes.map((s) => [s.id, s]));
    const patches = moves.map(({ id, delta }) => {
      const position = { ...byId.get(id)!.position };
      position[axis] = Math.round((position[axis] + delta) * 1000) / 1000;
      return { id, patch: { position } };
    });
    this.history.run(new UpdateShapes(`Alignement ${sides[axis][to]}`, patches));
    return { ok: true, message: `${shapes.length} formes alignées ${sides[axis][to]}` };
  }

  /** Répartit la sélection à espaces égaux le long d'un axe (extrémités fixes). */
  distribute(axis: Axis): Feedback {
    const shapes = this.selectedShapes();
    if (shapes.length < 3) return { ok: false, message: 'Sélectionnez au moins trois formes à répartir (Maj+clic pour en ajouter)' };
    const names: Record<Axis, string> = { x: 'de gauche à droite', y: 'de l’avant à l’arrière', z: 'de bas en haut' };
    const moves = distributeShapes(shapes, axis).filter((m) => m.delta !== 0);
    if (moves.length === 0) return { ok: true, message: `Déjà réparties à espaces égaux ${names[axis]}` };
    const byId = new Map(shapes.map((s) => [s.id, s]));
    const patches = moves.map(({ id, delta }) => {
      const position = { ...byId.get(id)!.position };
      position[axis] = Math.round((position[axis] + delta) * 1000) / 1000;
      return { id, patch: { position } };
    });
    this.history.run(new UpdateShapes(`Répartition ${names[axis]}`, patches));
    return { ok: true, message: `${shapes.length} formes réparties à espaces égaux ${names[axis]}` };
  }

  /** Verrouille la sélection, ou la déverrouille si elle l'est déjà toute. */
  toggleLock(): Feedback {
    const shapes = this.selectedShapes();
    if (shapes.length === 0) return { ok: false, message: 'Rien à verrouiller : sélectionnez une forme' };
    const lock = !shapes.every((s) => s.verrouille);
    const word = lock ? 'verrouillée' : 'déverrouillée';
    this.history.run(new UpdateShapes(lock ? 'Verrouillage' : 'Déverrouillage', shapes.map((s) => ({ id: s.id, patch: { verrouille: lock || undefined } }))));
    return { ok: true, message: `${this.targetText(shapes)} ${word}${shapes.length > 1 ? 's' : ''}` };
  }

  hideSelection(): Feedback {
    const shapes = this.selectedShapes();
    if (shapes.length === 0) return { ok: false, message: 'Rien à masquer : sélectionnez une forme' };
    this.history.run(new UpdateShapes('Masquer', shapes.map((s) => ({ id: s.id, patch: { masque: true } }))));
    this.setSelection([]);
    return { ok: true, message: `${this.targetText(shapes)} masquée${shapes.length > 1 ? 's' : ''} · Ctrl+Maj+H pour ${shapes.length > 1 ? 'les' : 'la'} réafficher` };
  }

  showHidden(): Feedback {
    const hidden = this.doc.all().filter((s) => s.masque);
    if (hidden.length === 0) return { ok: true, message: 'Aucune forme masquée' };
    this.history.run(new UpdateShapes('Afficher les formes masquées', hidden.map((s) => ({ id: s.id, patch: { masque: undefined } }))));
    this.setSelection(hidden.map((s) => s.id));
    return { ok: true, message: `${this.targetText(hidden)} réaffichée${hidden.length > 1 ? 's' : ''} et sélectionnée${hidden.length > 1 ? 's' : ''}` };
  }

  private targetText(shapes: readonly Shape[]): string {
    return shapes.length === 1 ? `Forme ${shapes[0].id}` : `${shapes.length} formes`;
  }

  resetRotation(): Feedback {
    const shapes = this.selectedShapes().filter((s) => isRotated(s.rotation));
    if (shapes.length === 0) return { ok: false, message: 'Aucune forme sélectionnée n’est tournée' };
    this.history.run(new UpdateShapes('Remise droite', shapes.map((s) => ({ id: s.id, patch: { rotation: { x: 0, y: 0, z: 0 } } }))));
    return { ok: true, message: 'Remis droit' };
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

/** « depuis l’avant gauche, en plongée », « de dessus »… */
export function directionName(d: Vec3): string {
  if (d.x === 0 && d.y === 0) return d.z > 0 ? 'de dessus' : 'de dessous';
  const sides = [d.y < 0 ? 'avant' : d.y > 0 ? 'arrière' : '', d.x < 0 ? 'gauche' : d.x > 0 ? 'droite' : ''].filter(Boolean).join(' ');
  const height = d.z > 0 ? ', en plongée' : d.z < 0 ? ', par en dessous' : '';
  return `depuis ${sides === 'avant' || sides.startsWith('avant') || sides.startsWith('arrière') ? 'l’' : 'la '}${sides}${height}`;
}

/**
 * Taille d'une forme Texte après changement de texte ou de police : l'étirement de la forme
 * (taille / taille naturelle) est gardé, l'épaisseur aussi.
 */
function resizedText(shape: Shape, text: string, police: number): Vec3 {
  const before = textNaturalSize(shape.texte ?? DEFAULT_TEXT, paramValue(shape, 'police'));
  const after = textNaturalSize(text, police);
  if (!before || !after) return { ...shape.size };
  const r = (v: number) => Math.round(v * 1000) / 1000;
  return { x: r((after.x * shape.size.x) / before.x), y: r((after.y * shape.size.y) / before.y), z: shape.size.z };
}
