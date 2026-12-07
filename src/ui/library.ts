import type { Feedback, PanelControl } from '../core/editor';
import type { LibraryTab } from '../core/parser';
import { SHAPES } from '../core/shapes';
import { shapeThumbnails } from '../view/thumbnails';
import type { CommandBar } from './commandBar';

/**
 * Bibliothèque, à droite de l'écran : les formes de base (plus tard, les générateurs).
 * Une tuile envoie la phrase que l'on dirait à voix haute.
 * Les designs se parcourent dans la page des designs.
 */
export class Library implements PanelControl {
  constructor(
    private readonly root: HTMLElement,
    commandBar: CommandBar,
  ) {
    const heading = document.createElement('h2');
    heading.className = 'lib-heading';
    heading.textContent = 'Formes de base';
    root.append(heading);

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

    root.append(shapes);
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  showLibrary(visible: boolean | 'toggle', _tab?: LibraryTab): Feedback {
    const show = visible === 'toggle' ? !this.visible : visible;
    this.root.hidden = !show;
    return { ok: true, message: show ? 'Bibliothèque affichée' : 'Bibliothèque masquée' };
  }
}
