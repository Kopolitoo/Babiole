import type { Viewport } from '../view/viewport';
import { phraseButton } from './buttons';
import type { CommandBar } from './commandBar';
import { ICONS } from './icons';

/** Colonne de boutons de caméra, posée sur le bord gauche de la vue 3D. */
export function buildViewNav(viewportRoot: HTMLElement, commandBar: CommandBar, viewport: Viewport): void {
  const nav = document.createElement('nav');
  nav.className = 'view-nav';
  nav.setAttribute('aria-label', 'Caméra');
  nav.append(
    phraseButton(commandBar, { text: 'Accueil', icon: 'home', phrase: 'vue iso' }),
    phraseButton(commandBar, { text: 'Cadrer', icon: 'frame', phrase: 'cadrer' }),
    phraseButton(commandBar, { text: 'Zoom +', icon: 'zoomIn', phrase: 'zoom avant' }),
    phraseButton(commandBar, { text: 'Zoom −', icon: 'zoomOut', phrase: 'zoom arrière' }),
    phraseButton(commandBar, { text: 'Dessus', icon: 'viewTop', phrase: 'vue dessus' }),
    phraseButton(commandBar, { text: 'Face', icon: 'viewFront', phrase: 'vue face' }),
    phraseButton(commandBar, { text: 'Côté', icon: 'viewSide', phrase: 'vue droite' }),
    projectionButton(commandBar, viewport),
  );
  viewportRoot.append(nav);
}

/** Bascule perspective / vue 2D : le bouton montre le mode où il mène. */
function projectionButton(commandBar: CommandBar, viewport: Viewport): HTMLButtonElement {
  const toOrtho = () => viewport.projection === 'perspective';
  const button = phraseButton(commandBar, { text: '', icon: 'ortho', phrase: () => (toOrtho() ? 'vue 2D' : 'perspective') });
  const refresh = () => {
    button.querySelector('.text')!.textContent = toOrtho() ? 'Vue 2D' : 'Perspective';
    button.querySelector('.icon')!.innerHTML = toOrtho() ? ICONS.ortho : ICONS.perspective;
    button.title = `Dire : « ${toOrtho() ? 'vue 2D' : 'perspective'} »`;
  };
  viewport.onProjectionChange(refresh);
  refresh();
  return button;
}
