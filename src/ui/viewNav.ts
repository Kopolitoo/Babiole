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
    viewCubeButton(actions, viewport),
    phraseButton(actions, { text: 'Accueil', icon: 'home', phrase: 'vue iso' }),
    phraseButton(actions, { text: 'Cadrer', icon: 'frame', phrase: 'cadrer' }),
    phraseButton(actions, { text: 'Zoom +', icon: 'zoomIn', phrase: 'zoom avant' }),
    phraseButton(actions, { text: 'Zoom −', icon: 'zoomOut', phrase: 'zoom arrière' }),
    phraseButton(actions, { text: 'Dessus', icon: 'viewTop', phrase: 'vue dessus' }),
    phraseButton(actions, { text: 'Face', icon: 'viewFront', phrase: 'vue face' }),
    phraseButton(actions, { text: 'Côté', icon: 'viewSide', phrase: 'vue droite' }),
    projectionButton(actions, viewport),
    phraseButton(actions, { text: 'Plein écran', icon: 'fullscreen', phrase: 'plein écran' }),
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

const HALF = 19;

/**
 * Faces du cube dans le repère du monde (x droite, y arrière, z haut) : vecteurs « droite » et
 * « bas » du texte, et normale vers l'extérieur. Le conteneur applique la rotation monde → caméra.
 */
const FACES: { name: string; right: number[]; down: number[]; normal: number[] }[] = [
  { name: 'Haut', right: [1, 0, 0], down: [0, -1, 0], normal: [0, 0, 1] },
  { name: 'Bas', right: [1, 0, 0], down: [0, 1, 0], normal: [0, 0, -1] },
  { name: 'Avant', right: [1, 0, 0], down: [0, 0, -1], normal: [0, -1, 0] },
  { name: 'Arrière', right: [-1, 0, 0], down: [0, 0, -1], normal: [0, 1, 0] },
  { name: 'Droite', right: [0, 1, 0], down: [0, 0, -1], normal: [1, 0, 0] },
  { name: 'Gauche', right: [0, -1, 0], down: [0, 0, -1], normal: [-1, 0, 0] },
];

const faceMatrix = (f: (typeof FACES)[number]) =>
  `matrix3d(${[...f.right, 0, ...f.down, 0, ...f.normal, 0, ...f.normal.map((n) => n * HALF), 1].join(',')})`;

/**
 * Cube de vue, comme celui de Tinkercad : il tourne avec la caméra et montre d'où l'on regarde.
 * Le viser ouvre le panneau des 26 directions (touche V), plus facile à viser que ses coins.
 */
function viewCubeButton(actions: Actions, viewport: Viewport): HTMLButtonElement {
  const button = phraseButton(actions, { text: 'Directions', phrase: 'directions', className: 'tool view-cube-button' });
  const stage = document.createElement('span');
  stage.className = 'view-cube-stage';
  const cube = document.createElement('span');
  cube.className = 'view-cube';
  for (const face of FACES) {
    const element = document.createElement('span');
    element.className = 'view-cube-face';
    element.textContent = face.name;
    element.style.transform = faceMatrix(face);
    cube.append(element);
  }
  stage.append(cube);
  button.prepend(stage);
  const refresh = () => {
    const r = viewport.cameraRotation();
    // Caméra → écran CSS : y vers le bas, donc on retourne la ligne y.
    const m = r.map((value, i) => (i % 4 === 1 ? -value : value));
    cube.style.transform = `matrix3d(${m.map((n) => n.toFixed(5)).join(',')})`;
  };
  viewport.onCameraChange(refresh);
  viewport.onProjectionChange(refresh);
  requestAnimationFrame(refresh);
  return button;
}
