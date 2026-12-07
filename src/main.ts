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
editor.store = createDesignStore();
const commandBar = new CommandBar(document.querySelector<HTMLElement>('#command-bar')!, editor);

// Un clic sur une forme passe par la même phrase qu'à la voix, avec le même retour.
const viewportRoot = document.querySelector<HTMLElement>('#viewport')!;
const viewport = new Viewport(viewportRoot, editor, (id, additive) => {
  if (id === null) return commandBar.runPhrase('aucun');
  if (!additive) return commandBar.runPhrase(`sélectionner ${id}`);
  editor.toggleSelection(id);
  commandBar.focus();
});

const tinkercadSlot = buildTopbar(document.querySelector<HTMLElement>('#topbar')!, editor, commandBar);
buildViewNav(viewportRoot, commandBar);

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
  },
);
editor.tinkercad = tinkercad.viewer;
inspector = new Inspector(viewportRoot, editor, commandBar, () => tinkercad.viewer.active);

// Page plein écran des designs (Babiole et sauvegarde Tinkercad).
page = new DesignsPage(document.querySelector<HTMLElement>('.app')!, editor, tinkercad.viewer, commandBar);
editor.pages = page;

// Raccourcis clavier, actifs quand le champ de commande est vide.
window.addEventListener('keydown', (event) => {
  if (!commandBar.isEmpty) return;
  const ctrl = event.ctrlKey || event.metaKey;
  const key = event.key.toLowerCase();
  let phrase: string | null = null;
  if (ctrl && key === 'z' && !event.shiftKey) phrase = 'annuler';
  else if (ctrl && (key === 'y' || (key === 'z' && event.shiftKey))) phrase = 'rétablir';
  else if (ctrl && key === 'd') phrase = 'dupliquer';
  else if (ctrl && key === 's') phrase = 'enregistrer';
  else if (event.key === 'Delete') phrase = 'supprimer';
  if (phrase) {
    event.preventDefault();
    commandBar.runPhrase(phrase);
  }
});

commandBar.focus();

// Met l'appli en cache pour qu'elle marche sans connexion.
registerSW({ immediate: true });
