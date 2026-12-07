/**
 * Logique de la visionneuse Tinkercad : quel design est affiché, dans quel mode.
 * Sans Three.js ni DOM : la lecture des fichiers et l'affichage sont fournis de l'extérieur.
 */
import type { Feedback, TinkercadControl } from './editor';
import type { Shape } from './document';
import type { TinkercadOp } from './parser';
import { findDesign, type TcDesignFile, type TcIndexEntry, type ViewerMode } from './tinkercad';

export interface TinkercadLibrary {
  readonly index: readonly TcIndexEntry[];
  load(entry: TcIndexEntry): Promise<TcDesignFile>;
}

export interface TinkercadDisplay {
  /** Affiche un design (remplace l'éditeur dans la vue 3D). */
  show(design: TcDesignFile, mode: ViewerMode): void;
  /** Revient à l'éditeur. */
  hide(): void;
  /** Demande à l'utilisateur le dossier de la bibliothèque (sélecteur de fichiers). */
  requestLibrary(): void;
  /** Montre ou cache la liste des designs. */
  showList(visible: boolean): void;
  /** Message affiché quand un chargement se termine (succès ou échec). */
  notify(feedback: Feedback): void;
  /** Prévient l'interface que l'état a changé (design, mode, liste). */
  changed(): void;
  /** Sélectionne des objets du design affiché (numéros affichés sur les objets). */
  select(ids: number[] | 'all' | 'none'): Feedback;
  /** Convertit tout le design affiché en formes Babiole (une fois les calculs finis). */
  convert(): Promise<Shape[]>;
  /** Convertit les objets sélectionnés en formes Babiole. */
  copySelection(): { ok: true; shapes: Shape[]; message: string } | { ok: false; message: string };
}

const MODE_MESSAGES: Record<ViewerMode, string> = {
  final: 'Mode final : les objets calculés par Tinkercad (ou par Babiole quand ils manquent)',
  calcule: 'Mode calculé : tout recalculé par Babiole à partir des pièces, pour comparer',
  pieces: 'Mode pièces : chaque forme à sa place, trous en gris',
};

export class TinkercadViewer implements TinkercadControl {
  library: TinkercadLibrary | null = null;
  position = -1;
  mode: ViewerMode = 'final';
  design: TcDesignFile | null = null;
  active = false;
  private loading = 0;
  /** Reçoit un design converti pour l'éditeur (fourni par l'application). */
  importer: ((nom: string, shapes: Shape[]) => Feedback) | null = null;

  constructor(private readonly display: TinkercadDisplay) {}

  get title(): string | null {
    return this.active ? (this.current?.titre ?? null) : null;
  }

  get current(): TcIndexEntry | null {
    return this.library && this.position >= 0 ? (this.library.index[this.position] ?? null) : null;
  }

  /**
   * @param quiet au démarrage, la bibliothèque déjà importée est reprise
   *   sans quitter l'éditeur ni ouvrir la liste.
   */
  setLibrary(library: TinkercadLibrary, quiet = false): Feedback {
    this.library = library;
    this.position = -1;
    this.design = null;
    if (!quiet) this.display.showList(true);
    this.display.changed();
    return { ok: true, message: `${library.index.length} designs Tinkercad trouvés. Choisissez-en un sur la page des designs.` };
  }

  run(op: TinkercadOp): Feedback {
    if (op.kind === 'open') {
      if (this.library && !op.folder) {
        this.display.showList(true);
        return { ok: true, message: `${this.library.index.length} designs Tinkercad. Pour une autre sauvegarde : bouton Importer une sauvegarde` };
      }
      this.display.requestLibrary();
      return { ok: true, message: 'Choisissez le dossier de la bibliothèque Tinkercad' };
    }
    if (op.kind === 'close') {
      if (!this.active) return { ok: false, message: 'La visionneuse Tinkercad est déjà fermée' };
      this.active = false;
      this.display.showList(false);
      this.display.hide();
      this.display.changed();
      return { ok: true, message: "Retour à l'éditeur" };
    }
    if (op.kind === 'edit') return this.edit();
    const library = this.library;
    if (op.kind === 'list') {
      // La page des designs explique comment ouvrir une sauvegarde s'il n'y en a pas.
      this.display.showList(true);
      return { ok: true, message: library ? `${library.index.length} designs Tinkercad` : 'Aucune sauvegarde Tinkercad importée' };
    }
    if (!library) {
      return { ok: false, message: 'Aucune sauvegarde Tinkercad ouverte : importez-la depuis la page des designs (Ctrl+O)' };
    }
    switch (op.kind) {
      case 'mode':
        this.mode = op.mode;
        if (this.design) this.display.show(this.design, this.mode);
        this.display.changed();
        return { ok: true, message: MODE_MESSAGES[op.mode] };
      case 'next':
      case 'previous': {
        if (library.index.length === 0) return { ok: false, message: 'La bibliothèque est vide' };
        const step = op.kind === 'next' ? 1 : -1;
        const start = this.position < 0 ? (step === 1 ? -1 : 0) : this.position;
        return this.goTo((start + step + library.index.length) % library.index.length);
      }
      case 'show': {
        const found = findDesign(library.index, op.query);
        if (found === -1) return { ok: false, message: `Aucun design ne correspond à « ${op.query} »` };
        return this.goTo(found);
      }
    }
  }

  private edit(): Feedback {
    const design = this.design;
    const entry = this.current;
    if (!this.active || !design || !entry || design.id !== entry.id) {
      return { ok: false, message: 'Affichez d’abord un design Tinkercad (page des designs, onglet Sauvegarde Tinkercad), puis Modifier (E)' };
    }
    const importer = this.importer;
    if (!importer) return { ok: false, message: 'Conversion indisponible' };
    this.display.convert().then(
      (shapes) => {
        if (shapes.length === 0) return this.display.notify({ ok: false, message: `« ${entry.titre} » ne contient rien à convertir` });
        this.display.notify(importer(entry.titre, shapes));
      },
      (error: unknown) => this.display.notify({ ok: false, message: `Conversion impossible : ${String(error)}` }),
    );
    return { ok: true, message: `Conversion de « ${entry.titre} » en design Babiole…` };
  }

  select(ids: number[] | 'all' | 'none'): Feedback {
    if (!this.design) return { ok: false, message: 'Aucun design affiché' };
    return this.display.select(ids);
  }

  copySelection(): { ok: true; shapes: Shape[]; message: string } | { ok: false; message: string } {
    if (!this.design) return { ok: false, message: 'Aucun design affiché' };
    return this.display.copySelection();
  }

  goTo(position: number): Feedback {
    const library = this.library;
    const entry = library?.index[position];
    if (!library || !entry) return { ok: false, message: 'Design introuvable' };
    this.position = position;
    this.active = true;
    const ticket = ++this.loading;
    this.display.showList(false);
    this.display.changed();
    library.load(entry).then(
      (design) => {
        if (ticket !== this.loading) return; // un autre design a été demandé entre-temps
        this.design = design;
        this.display.show(design, this.mode);
        this.display.changed();
        const missing = design.manquants?.length ?? 0;
        this.display.notify({
          ok: true,
          message: `Design ${position + 1} : ${entry.titre}` + (missing ? ` (${missing} maillages manquants, remplacés par leurs pièces)` : ''),
        });
      },
      (error: unknown) => {
        if (ticket !== this.loading) return;
        this.display.notify({ ok: false, message: `Impossible de lire « ${entry.titre} » : ${String(error)}` });
      },
    );
    return { ok: true, message: `Chargement de « ${entry.titre} » (${position + 1} sur ${library.index.length})…` };
  }
}
