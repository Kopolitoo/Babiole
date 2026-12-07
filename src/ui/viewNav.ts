import { phraseButton } from './buttons';
import type { CommandBar } from './commandBar';

/** Colonne de boutons de caméra, posée sur le bord gauche de la vue 3D. */
export function buildViewNav(viewportRoot: HTMLElement, commandBar: CommandBar): void {
  const nav = document.createElement('nav');
  nav.className = 'view-nav';
  nav.setAttribute('aria-label', 'Caméra');
  nav.append(
    phraseButton(commandBar, { text: 'Accueil', icon: 'home', phrase: 'vue iso' }),
    phraseButton(commandBar, { text: 'Zoom +', icon: 'zoomIn', phrase: 'zoom avant' }),
    phraseButton(commandBar, { text: 'Zoom −', icon: 'zoomOut', phrase: 'zoom arrière' }),
    phraseButton(commandBar, { text: 'Dessus', icon: 'viewTop', phrase: 'vue dessus' }),
    phraseButton(commandBar, { text: 'Face', icon: 'viewFront', phrase: 'vue face' }),
    phraseButton(commandBar, { text: 'Côté', icon: 'viewSide', phrase: 'vue droite' }),
  );
  viewportRoot.append(nav);
}
