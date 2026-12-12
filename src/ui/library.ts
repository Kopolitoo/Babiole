import type { Feedback, PanelControl } from '../core/editor';
import type { LibraryTab } from '../core/parser';
import { SHAPES } from '../core/shapes';
import { shapeThumbnails } from '../view/thumbnails';
import type { Actions } from './actions';

/**
 * Bibliothèque, à droite de l'écran : les formes de base (plus tard, les générateurs).
 * Une tuile envoie la phrase que l'on dirait à voix haute.
 * Les designs se parcourent dans la page des designs.
 */
/** Type des données glissées depuis la bibliothèque. */
export const FORME_GLISSEE = 'application/x-babiole-forme';

export class Library implements PanelControl {
  constructor(
    private readonly root: HTMLElement,
    actions: Actions,
  ) {
    const heading = document.createElement('h2');
    heading.className = 'lib-heading';
    heading.textContent = 'Formes de base';
    root.append(heading);

    const shapes = document.createElement('div');
    shapes.className = 'lib-grid';
    // Générateurs repris de Tinkercad : rangée à part, sous les formes de base.
    const generators = document.createElement('div');
    generators.className = 'lib-grid';
    const thumbnails = shapeThumbnails();
    for (const spec of SHAPES) {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'lib-tile';
      tile.title = `Ajouter : ${spec.name}`;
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
      (spec.rangee === 'tinkercad' ? generators : shapes).append(tile);
    }

    const generatorsHeading = document.createElement('h2');
    generatorsHeading.className = 'lib-heading';
    generatorsHeading.textContent = 'Générateurs Tinkercad';
    root.append(shapes, generatorsHeading, generators);
  }

  /** Fin du glisser (lâché ou non) : la pose s'arrête. */
  onDragEnd: (() => void) | null = null;

  get visible(): boolean {
    return !this.root.hidden;
  }

  showLibrary(visible: boolean | 'toggle', _tab?: LibraryTab): Feedback {
    const show = visible === 'toggle' ? !this.visible : visible;
    this.root.hidden = !show;
    return { ok: true, message: show ? 'Bibliothèque affichée' : 'Bibliothèque masquée' };
  }
}
