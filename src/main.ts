import './styles.css';
import { registerSW } from 'virtual:pwa-register';
import { Editor } from './core/editor';
import { CommandBar } from './ui/commandBar';
import { DesignsPage } from './ui/designsPage';
import { Inspector } from './ui/inspector';
import { Library } from './ui/library';
import { createDesignStore } from './ui/storage';
import { TinkercadPanel } from './ui/tinkercadPanel';
import { buildTopbar } from './ui/topbar';
import { buildViewNav } from './ui/viewNav';
import { Viewport } from './view/viewport';

/*
 * Disposition inspirée de Tinkercad : barre d'outils en haut, caméra à gauche
 * de la vue 3D, inspecteur en haut à droite, bibliothèque à droite et barre
 * de commande vocale en bas.
 */
const editor = new Editor();
const store = createDesignStore();
editor.store = store;
const commandBar = new CommandBar(document.querySelector<HTMLElement>('#command-bar')!, editor);

// Un clic sur une forme passe par la même phrase qu'à la voix, avec le même retour.
const viewportRoot = document.querySelector<HTMLElement>('#viewport')!;
const viewport = new Viewport(viewportRoot, editor, (id, additive) => {
  if (id === null) return commandBar.runPhrase('aucun');
  if (!additive) return commandBar.runPhrase(`sélectionner ${id}`);
  editor.toggleSelection(id);
  commandBar.focus();
});

const topbar = buildTopbar(document.querySelector<HTMLElement>('#topbar')!, editor, commandBar);
const tinkercadSlot = topbar.slot;
buildViewNav(viewportRoot, commandBar, viewport);

const library = new Library(document.querySelector<HTMLElement>('#library')!, commandBar);
editor.panels = library;

// Visionneuse des designs Tinkercad sauvegardés (lecture seule).
let inspector: Inspector | null = null;
let page: DesignsPage | null = null;
const tinkercad = new TinkercadPanel(
  viewport,
  commandBar,
  tinkercadSlot,
  viewportRoot,
  () => page?.run({ kind: 'open', tab: 'tinkercad' }),
  () => {
    inspector?.refresh();
    page?.refresh();
    topbar.refresh();
  },
);
editor.tinkercad = tinkercad.viewer;
tinkercad.viewer.importer = (nom, shapes) => editor.importDesign(nom, shapes);
viewport.onOverlayPick = (number, additive) => tinkercad.pick(number, additive);
inspector = new Inspector(viewportRoot, editor, commandBar, () => tinkercad.viewer.active);

// Page plein écran des designs (Babiole et sauvegarde Tinkercad).
page = new DesignsPage(document.querySelector<HTMLElement>('.app')!, editor, tinkercad.viewer, commandBar);
editor.pages = page;
void store.ready?.then(() => page?.refresh());
if ('onError' in store) store.onError = (message) => commandBar.notify({ ok: false, message });

// Flèches : déplacer la sélection du pas choisi dans l'inspecteur (Ctrl+haut / bas : monter, descendre).
// Actives quand le champ de commande est vide ; sans sélection, haut / bas rappellent les phrases dites.
const ARROWS: Record<string, [string, string?]> = {
  ArrowLeft: ['gauche'],
  ArrowRight: ['droite'],
  ArrowUp: ['arrière', 'monter'],
  ArrowDown: ['avant', 'descendre'],
};
window.addEventListener(
  'keydown',
  (event) => {
    const words = ARROWS[event.key];
    if (!words || event.altKey || event.shiftKey || page?.isOpen) return;
    const target = event.target as HTMLElement;
    const inCommand = target.id === 'command-input';
    if (target instanceof HTMLInputElement && !inCommand) return; // autre champ : on n'y touche pas
    if ((inCommand && !commandBar.isEmpty) || editor.selectedIds().length === 0) return;
    const ctrl = event.ctrlKey || event.metaKey;
    const word = ctrl ? words[1] : words[0];
    if (!word) return;
    event.preventDefault();
    event.stopPropagation();
    commandBar.runPhrase(`${word} ${inspector?.step ?? 5}`);
  },
  { capture: true },
);

// Raccourcis clavier, actifs quand le champ de commande est vide.
window.addEventListener('keydown', (event) => {
  const target = event.target as HTMLElement;
  if (target instanceof HTMLInputElement && target.id !== 'command-input') return; // saisie du nom, par exemple
  if (!commandBar.isEmpty) return;
  const ctrl = event.ctrlKey || event.metaKey;
  const key = event.key.toLowerCase();
  let phrase: string | null = null;
  if (ctrl && key === 'z' && !event.shiftKey) phrase = 'annuler';
  else if (ctrl && (key === 'y' || (key === 'z' && event.shiftKey))) phrase = 'rétablir';
  else if (ctrl && key === 'd') phrase = 'dupliquer';
  else if (ctrl && key === 's') phrase = 'enregistrer';
  else if (ctrl && key === 'c') phrase = 'copier';
  else if (ctrl && key === 'v') phrase = 'coller';
  else if (event.key === 'Delete') phrase = 'supprimer';
  if (phrase) {
    event.preventDefault();
    commandBar.runPhrase(phrase);
  }
});

commandBar.focus();

// Met l'appli en cache pour qu'elle marche sans connexion.
registerSW({ immediate: true });
