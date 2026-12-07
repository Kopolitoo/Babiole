import type { Feedback, PanelControl } from '../core/editor';
import type { LibraryTab } from '../core/parser';
import { SHAPES } from '../core/shapes';
import { shapeThumbnails } from '../view/thumbnails';
import type { CommandBar } from './commandBar';

/**
 * Bibliothèque, à droite de l'écran : formes de base et designs Tinkercad.
 * Une tuile envoie la phrase que l'on dirait à voix haute.
 */
export class Library implements PanelControl {
  /** Contenu de l'onglet des designs, rempli par la visionneuse Tinkercad. */
  readonly designs = document.createElement('div');
  private readonly tabs = new Map<LibraryTab, { button: HTMLButtonElement; panel: HTMLElement }>();
  private tab: LibraryTab = 'formes';

  constructor(
    private readonly root: HTMLElement,
    commandBar: CommandBar,
  ) {
    const tabBar = document.createElement('div');
    tabBar.className = 'lib-tabs';
    tabBar.setAttribute('role', 'tablist');
    root.append(tabBar);

    const shapes = document.createElement('div');
    shapes.className = 'lib-grid';
    const thumbnails = shapeThumbnails();
    for (const spec of SHAPES) {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'lib-tile';
      tile.title = `Dire : « ${spec.phrase} »`;
      const image = thumbnails.get(spec.kind);
      if (image) {
        const img = document.createElement('img');
        img.src = image;
        img.alt = '';
        tile.append(img);
      }
      const name = document.createElement('span');
      name.textContent = spec.name[0].toUpperCase() + spec.name.slice(1);
      tile.append(name);
      tile.addEventListener('click', () => commandBar.runPhrase(spec.phrase));
      shapes.append(tile);
    }

    this.designs.className = 'lib-designs';

    for (const [tab, text, phrase, panel] of [
      ['formes', 'Formes de base', 'formes', shapes],
      ['designs', 'Designs Tinkercad', 'onglet designs', this.designs],
    ] as const) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'lib-tab';
      button.setAttribute('role', 'tab');
      button.textContent = text;
      button.title = `Dire : « ${phrase} »`;
      button.addEventListener('click', () => commandBar.runPhrase(phrase));
      tabBar.append(button);
      panel.setAttribute('role', 'tabpanel');
      root.append(panel);
      this.tabs.set(tab, { button, panel });
    }
    this.select(this.tab);
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  showLibrary(visible: boolean | 'toggle', tab?: LibraryTab): Feedback {
    const show = visible === 'toggle' ? !this.visible : visible;
    this.root.hidden = !show;
    if (tab) this.select(tab);
    if (!show) return { ok: true, message: 'Bibliothèque masquée' };
    return { ok: true, message: this.tab === 'formes' ? 'Bibliothèque : formes de base' : 'Bibliothèque : designs Tinkercad' };
  }

  private select(tab: LibraryTab): void {
    this.tab = tab;
    for (const [name, { button, panel }] of this.tabs) {
      button.setAttribute('aria-selected', String(name === tab));
      panel.hidden = name !== tab;
    }
  }
}
