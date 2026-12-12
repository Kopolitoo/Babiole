import type { Feedback, PanelControl } from '../core/editor';
import type { LibraryTab } from '../core/parser';
import { SHAPES } from '../core/shapes';
import { shapeThumbnails } from '../view/thumbnails';
import type { Actions } from './actions';

/**
 * Bibliothèque, à droite de l'écran : formes de base et générateurs, par groupe (menu en haut).
 * Une tuile envoie la phrase que l'on dirait à voix haute.
 * Les designs se parcourent dans la page des designs.
 */
/** Type des données glissées depuis la bibliothèque. */
export const FORME_GLISSEE = 'application/x-babiole-forme';

/** Phrase envoyée par le menu pour chaque groupe. */
const PHRASES: Record<Exclude<LibraryTab, 'suivant'>, string> = {
  formes: 'formes de base',
  babiole: 'générateurs Babiole',
  tinkercad: 'générateurs Tinkercad',
  tout: 'toutes les formes',
};

export class Library implements PanelControl {
  /** Groupes de formes, dans l'ordre du menu (et de Maj+B). */
  private static readonly GROUPS: readonly { tab: Exclude<LibraryTab, 'suivant'>; label: string }[] = [
    { tab: 'formes', label: 'Formes de base' },
    { tab: 'babiole', label: 'Générateurs Babiole' },
    { tab: 'tinkercad', label: 'Générateurs Tinkercad' },
    { tab: 'tout', label: 'Toutes les formes' },
  ];
  private readonly menu = document.createElement('select');
  private readonly sections = new Map<Exclude<LibraryTab, 'suivant' | 'tout'>, HTMLElement[]>();
  private group: Exclude<LibraryTab, 'suivant'> = 'formes';

  constructor(
    private readonly root: HTMLElement,
    actions: Actions,
  ) {
    // Menu du groupe de formes (Maj+B : groupe suivant), pour ne pas avoir à faire défiler.
    this.menu.className = 'lib-menu';
    this.menu.setAttribute('aria-label', 'Groupe de formes');
    this.menu.title = 'Groupe de formes · Touche : Maj+B (groupe suivant)';
    for (const g of Library.GROUPS) this.menu.append(new Option(g.label, g.tab));
    this.menu.addEventListener('change', () => {
      actions.runPhrase(PHRASES[this.menu.value as Exclude<LibraryTab, 'suivant'>]);
      this.menu.blur();
    });
    root.append(this.menu);

    const thumbnails = shapeThumbnails();
    for (const g of Library.GROUPS) {
      if (g.tab === 'tout') continue;
      const heading = document.createElement('h2');
      heading.className = 'lib-heading';
      heading.textContent = g.label;
      const grid = document.createElement('div');
      grid.className = 'lib-grid';
      for (const spec of SHAPES.filter((s) => (s.rangee ?? 'formes') === g.tab)) grid.append(this.tile(spec, thumbnails.get(spec.kind), actions));
      this.sections.set(g.tab, [heading, grid]);
      root.append(heading, grid);
    }
    const saved = localStorage.getItem('babiole.bibliotheque') as Exclude<LibraryTab, 'suivant'> | null;
    this.choose(saved && Library.GROUPS.some((g) => g.tab === saved) ? saved : 'formes');
  }

  /** Tuile d'une forme : clic = phrase ; glisser-déposer = pose à l'endroit voulu. */
  private tile(spec: (typeof SHAPES)[number], image: string | undefined, actions: Actions): HTMLButtonElement {
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'lib-tile';
    tile.title = `Ajouter : ${spec.name}`;
    if (image) {
      const img = document.createElement('img');
      img.src = image;
      img.alt = '';
      tile.append(img);
    }
    const name = document.createElement('span');
    name.textContent = spec.name[0].toUpperCase() + spec.name.slice(1);
    tile.append(name);
    tile.addEventListener('click', () => actions.runPhrase(spec.phrase));
    // Glisser-déposer classique : la forme suit le pointeur dans la scène, et se pose au lâcher.
    tile.draggable = true;
    tile.addEventListener('dragstart', (event) => {
      event.dataTransfer?.setData('text/plain', spec.phrase);
      // Marque d'une forme de la bibliothèque : le navigateur joint aussi l'image de la
      // vignette comme « fichier », qu'il ne faut pas prendre pour un fichier à importer.
      event.dataTransfer?.setData(FORME_GLISSEE, spec.phrase);
      if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copy';
      actions.runPhrase(`placer ${spec.phrase}`);
    });
    tile.addEventListener('dragend', () => {
      if (this.onDragEnd) this.onDragEnd();
    });
    return tile;
  }

  /** Montre un groupe (ou tous, avec leurs titres) ; le choix est gardé d'une séance à l'autre. */
  private choose(tab: Exclude<LibraryTab, 'suivant'>): void {
    this.group = tab;
    this.menu.value = tab;
    for (const [key, [heading, grid]] of this.sections) {
      heading.hidden = tab !== 'tout';
      grid.hidden = tab !== 'tout' && tab !== key;
    }
    this.root.scrollTop = 0;
    localStorage.setItem('babiole.bibliotheque', tab);
  }

  /** Fin du glisser (lâché ou non) : la pose s'arrête. */
  onDragEnd: (() => void) | null = null;

  get visible(): boolean {
    return !this.root.hidden;
  }

  showLibrary(visible: boolean | 'toggle', tab?: LibraryTab): Feedback {
    const show = visible === 'toggle' ? !this.visible : visible;
    this.root.hidden = !show;
    if (tab) {
      const groups = Library.GROUPS;
      const next = tab === 'suivant' ? groups[(groups.findIndex((g) => g.tab === this.group) + 1) % groups.length].tab : tab;
      this.choose(next);
      return { ok: true, message: `Bibliothèque : ${groups.find((g) => g.tab === next)!.label}` };
    }
    return { ok: true, message: show ? 'Bibliothèque affichée' : 'Bibliothèque masquée' };
  }
}
