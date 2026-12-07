import type { Viewport } from '../view/viewport';
import { phraseButton } from './buttons';
import type { Actions } from './actions';
import { ICONS } from './icons';

/** Colonne de boutons de caméra, posée sur le bord gauche de la vue 3D. */
export function buildViewNav(viewportRoot: HTMLElement, actions: Actions, viewport: Viewport): void {
  const nav = document.createElement('nav');
  nav.className = 'view-nav';
  nav.setAttribute('aria-label', 'Caméra');
  nav.append(
    phraseButton(actions, { text: 'Accueil', icon: 'home', phrase: 'vue iso' }),
    phraseButton(actions, { text: 'Cadrer', icon: 'frame', phrase: 'cadrer' }),
    phraseButton(actions, { text: 'Zoom +', icon: 'zoomIn', phrase: 'zoom avant' }),
    phraseButton(actions, { text: 'Zoom −', icon: 'zoomOut', phrase: 'zoom arrière' }),
    phraseButton(actions, { text: 'Dessus', icon: 'viewTop', phrase: 'vue dessus' }),
    phraseButton(actions, { text: 'Face', icon: 'viewFront', phrase: 'vue face' }),
    phraseButton(actions, { text: 'Côté', icon: 'viewSide', phrase: 'vue droite' }),
    projectionButton(actions, viewport),
  );
  viewportRoot.append(nav);
}

/** Bascule perspective / vue 2D : le bouton montre le mode où il mène. */
function projectionButton(actions: Actions, viewport: Viewport): HTMLButtonElement {
  const toOrtho = () => viewport.projection === 'perspective';
  const button = phraseButton(actions, { text: '', icon: 'ortho', phrase: () => (toOrtho() ? 'vue 2D' : 'perspective') });
  const refresh = () => {
    button.querySelector('.text')!.textContent = toOrtho() ? 'Vue 2D' : 'Perspective';
    button.querySelector('.icon')!.innerHTML = toOrtho() ? ICONS.ortho : ICONS.perspective;
    button.title = `${toOrtho() ? 'Vue 2D' : 'Perspective'} · Touche : 5`;
  };
  viewport.onProjectionChange(refresh);
  refresh();
  return button;
}
