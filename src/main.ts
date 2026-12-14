import { disposeMaterials, shapesObject, thumbnailRenderer } from './view/thumbnails';
import { groupsReady } from './view/groupGeometry';
import { geometryOf } from './view/shapeGeometry';
import './styles.css';
import { registerSW } from 'virtual:pwa-register';
import { Editor } from './core/editor';
import { Actions } from './ui/actions';
import { DesignsPage } from './ui/designsPage';
import { Inspector } from './ui/inspector';
import { FORME_GLISSEE, Library } from './ui/library';
import { createDesignStore } from './ui/storage';
import { TinkercadPanel } from './ui/tinkercadPanel';
import { ToolPanel } from './ui/toolPanel';
import { buildTopbar } from './ui/topbar';
import { findShortcut } from './ui/shortcuts';
import { buildSavePrompt } from './ui/savePrompt';
import { buildViewNav } from './ui/viewNav';
import { SketchEditor } from './ui/sketchEditor';
import { Viewport } from './view/viewport';

/*
 * Disposition inspirée de Tinkercad : barre d'outils en haut, caméra à gauche
 * de la vue 3D, inspecteur en haut à droite, bibliothèque à droite. Tout se fait
 * par des boutons (visés du regard) ou des raccourcis clavier.
 */
const editor = new Editor();
const store = createDesignStore();
editor.store = store;
const actions = new Actions(editor);

// Un clic sur une forme passe par le moteur d'actions, avec le même retour qu'un bouton.
const viewportRoot = document.querySelector<HTMLElement>('#viewport')!;
const viewport = new Viewport(viewportRoot, editor, (id, additive) => {
  if (id === null) return actions.runPhrase('aucun');
  if (!additive) return actions.runPhrase(`sélectionner ${id}`);
  editor.toggleSelection(id);
  actions.releaseFocus();
});

const topbar = buildTopbar(document.querySelector<HTMLElement>('#topbar')!, editor, actions);
const tinkercadSlot = topbar.slot;
buildViewNav(viewportRoot, actions, viewport);
buildSavePrompt(viewportRoot, editor, actions);

const library = new Library(document.querySelector<HTMLElement>('#library')!, actions);
const tools = new ToolPanel(viewportRoot, editor, actions);
const sketch = new SketchEditor(editor, actions);
// Signe de vie pour le serveur local (Lancer-Babiole.bat, ou version installée) : il s'arrête
// quand la fenêtre est fermée. Sans serveur Babiole (site web), le premier essai suffit.
void fetch('/__babiole/vie', { cache: 'no-store' })
  .then(async (reponse) => {
    if (!reponse.ok || (await reponse.text()) !== 'ok') return;
    setInterval(() => void fetch('/__babiole/vie', { cache: 'no-store' }).catch(() => undefined), 20_000);
  })
  .catch(() => undefined);
editor.panels = {
  sketch: (op, shape) => sketch.run(op, shape),
  showLibrary: (visible, tab) => library.showLibrary(visible, tab),
  showTool: (tool, toggle, tab) => tools.show(tool, toggle, tab),
  focusField: (field) => inspector?.focusField(field) ?? { ok: false, message: 'Inspecteur indisponible' },
  focusText: () => inspector?.focusText() ?? { ok: false, message: 'Inspecteur indisponible' },
  fullscreen: () => {
    // Appelé depuis un clic ou une touche : le navigateur accepte alors le plein écran.
    if (document.fullscreenElement) {
      void document.exitFullscreen();
      return { ok: true, message: 'Plein écran quitté' };
    }
    if (!document.fullscreenEnabled) return { ok: false, message: 'Plein écran indisponible dans ce navigateur' };
    document.documentElement.requestFullscreen().catch(() => actions.notify({ ok: false, message: 'Le navigateur a refusé le plein écran' }));
    return { ok: true, message: 'Plein écran (F11 ou Échap pour quitter)' };
  },
};
// Fichiers à importer (STL, OBJ, .babiole) : bouton Importer (Ctrl+I) ou glissés sur la fenêtre.
const filePicker = document.createElement('input');
filePicker.type = 'file';
filePicker.multiple = true;
filePicker.accept = '.stl,.obj,.babiole';
filePicker.hidden = true;
document.body.append(filePicker);
async function importFiles(files: Iterable<File>): Promise<void> {
  for (const file of files) {
    actions.notify({ ok: true, message: `Lecture de « ${file.name} »…` });
    actions.notify(editor.importFile(file.name, new Uint8Array(await file.arrayBuffer())));
  }
}
filePicker.addEventListener('change', () => void importFiles(filePicker.files ?? []));
// Fichier ouvert d'un double-clic dans l'Explorateur : le lanceur le passe dans l'adresse (?ouvrir=chemin).
const aOuvrir = new URLSearchParams(location.search).get('ouvrir');
if (aOuvrir) {
  history.replaceState(null, '', location.pathname);
  const nom = aOuvrir.split(/[\\/]/).pop() ?? aOuvrir;
  void fetch(`/__babiole/fichier?chemin=${encodeURIComponent(aOuvrir)}`)
    .then(async (response) => {
      if (!response.ok) throw new Error(await response.text());
      actions.notify(editor.importFile(nom, new Uint8Array(await response.arrayBuffer())));
    })
    .catch((error: unknown) => actions.notify({ ok: false, message: `Ouverture de « ${nom} » impossible : ${error instanceof Error ? error.message : String(error)}` }));
}
const carriesFiles = (e: DragEvent) => {
  const types = [...(e.dataTransfer?.types ?? [])];
  return types.includes('Files') && !types.includes(FORME_GLISSEE);
};
window.addEventListener('dragover', (e) => {
  if (!carriesFiles(e)) return;
  e.preventDefault();
  e.dataTransfer!.dropEffect = 'copy';
});
window.addEventListener('drop', (e) => {
  if (!carriesFiles(e)) return;
  e.preventDefault();
  void importFiles(e.dataTransfer!.files);
});
// Fichiers produits par l'éditeur (export STL) : téléchargement du navigateur.
editor.files = {
  download(name, data, type) {
    const url = URL.createObjectURL(new Blob([data as BlobPart], { type }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  },
  preview: (shapes) => {
    const object = shapesObject(shapes);
    const image = thumbnailRenderer().render(object, 256);
    disposeMaterials(object);
    return image;
  },
  pick: () => {
    filePicker.value = '';
    filePicker.click();
  },
};
// Fin d'un glisser depuis la bibliothèque : si la forme n'a pas été lâchée dans la scène, on arrête.
library.onDragEnd = () => {
  if (viewport.placing) viewport.startPlacement(null, '');
};
// Poignées Aligner / Miroir dans la vue 3D : elles suivent le panneau ouvert.
viewport.onHandle = (phrase) => actions.runPhrase(phrase);
// Plus rien de sélectionné : les modes Miroir et Aligner n'ont plus d'objet, on revient au mode normal.
editor.onSelectionChange(() => {
  if (editor.selectedIds().length === 0 && (tools.open === 'miroir' || tools.open === 'aligner' || tools.open === 'couleurs')) tools.show(null);
});
tools.onChange(() => {
  viewport.setTool(tools.open);
  inspector?.setParamKeysActive(tools.open === 'proprietes');
});

// Visionneuse des designs Tinkercad sauvegardés (lecture seule).
let inspector: Inspector | null = null;
let page: DesignsPage | null = null;
const tinkercad = new TinkercadPanel(
  viewport,
  actions,
  tinkercadSlot,
  viewportRoot,
  () => page?.run({ kind: 'open', tab: 'tinkercad' }),
  () => {
    if (editor.tinkercad?.active && tools.open && tools.open !== 'vue') tools.show(null);
    inspector?.refresh();
    page?.refresh();
    topbar.refresh();
  },
);
editor.tinkercad = tinkercad.viewer;
tinkercad.viewer.importer = (nom, shapes) => editor.importDesign(nom, shapes);
viewport.onOverlayPick = (number, additive) => tinkercad.pick(number, additive);
inspector = new Inspector(viewportRoot, editor, actions, () => tinkercad.viewer.active);

// Page plein écran des designs (Babiole et sauvegarde Tinkercad).
page = new DesignsPage(document.querySelector<HTMLElement>('.app')!, editor, tinkercad.viewer, actions);
editor.pages = page;
page.library = store;
// Au lancement, on arrive sur « Mes designs » ; le bouton Nouveau design commence une scène vide.
void (store.ready ?? Promise.resolve()).then(() => {
  void addMissingPreviews();
  page?.refresh();
  if (editor.doc.all().length === 0 && !page?.isOpen) page?.run({ kind: 'open', tab: 'babiole' });
});

/**
 * Les designs du dossier sans image d'aperçu (recopiés du navigateur, plus anciens) la reçoivent
 * en arrière-plan, pour la vignette de l'Explorateur. Leur date de modification ne change pas.
 */
async function addMissingPreviews(): Promise<void> {
  if (!store.folder) return;
  for (const summary of store.list()) {
    const design = store.load(summary.id);
    if (!design || design.apercu || design.formes.length === 0) continue;
    await groupsReady(design.formes, geometryOf);
    const object = shapesObject(design.formes.filter((s) => !s.masque));
    const apercu = thumbnailRenderer().render(object, 256);
    disposeMaterials(object);
    if (!apercu) continue;
    const { format, version, ...rest } = store.load(summary.id) ?? design;
    store.save({ format, version, apercu, ...rest });
    await new Promise((resolve) => setTimeout(resolve, 50)); // laisse respirer l'interface
  }
}

// Sauvegarde automatique : un instant après chaque modification, sans rien demander.
editor.autoSave = true;
let autoSaveTimer: ReturnType<typeof setTimeout> | undefined;
const autoSaveNow = () => {
  clearTimeout(autoSaveTimer);
  if (editor.dirty && !editor.pendingSwitch && !tinkercad.viewer.active) editor.save();
};
editor.history.onChange(() => {
  clearTimeout(autoSaveTimer);
  autoSaveTimer = setTimeout(autoSaveNow, 1500);
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') autoSaveNow();
});
if ('onError' in store) store.onError = (message) => actions.notify({ ok: false, message });

// Flèches : déplacer la sélection du pas choisi dans l'inspecteur (Ctrl+haut / bas : monter, descendre).
/** Un champ de saisie a le focus (nom du design, recherche, dimensions) : les touches y écrivent. */
function typingInField(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return true;
  return target instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'file'].includes(target.type);
}

// Flèches : déplacer la sélection du pas choisi ; Ctrl+haut / bas pour monter ou descendre.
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
    if (!words || event.altKey || event.shiftKey || page?.isOpen || sketch.open) return;
    if (typingInField(event.target) || editor.selectedIds().length === 0) return;
    const ctrl = event.ctrlKey || event.metaKey;
    const word = ctrl ? words[1] : words[0];
    if (!word) return;
    event.preventDefault();
    event.stopPropagation();
    actions.runPhrase(`${word} ${inspector?.step ?? 5}`);
  },
  { capture: true },
);

// Raccourcis clavier, comme dans Tinkercad (liste dans ui/shortcuts.ts) : ils agissent tout
// de suite, sauf quand on écrit dans un champ.
window.addEventListener('keydown', (event) => {
  if (event.repeat) return;
  if (page?.isOpen && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
    event.preventDefault();
    return page.focusSearch();
  }
  const shortcut = findShortcut(event, {
    viewerActive: tinkercad.viewer.active,
    pageOpen: page?.isOpen ?? false,
    hasSelection: editor.selectedIds().length > 0 || (tinkercad.viewer.active && tinkercad.hasSelection),
    pendingQuestion: editor.pendingSwitch !== null,
    pendingDelete: editor.pendingDelete !== null,
    placing: viewport.placing,
    angle: inspector?.angle ?? 45,
    tool: tools.open,
    colorTab: tools.colorTab,
    colorMode: tools.colorMode,
    paramRows: tools.paramRows,
    sketch: sketch.open,
  });
  if (!shortcut?.phrase) return;
  if (typingInField(event.target)) {
    // Échap quitte le champ (sans autre effet), F1 ouvre l'aide ; les autres touches y écrivent.
    if (shortcut.key === 'escape') (event.target as HTMLElement).blur();
    if (shortcut.key !== 'f1') return;
  }
  event.preventDefault();
  actions.runPhrase(shortcut.phrase);
});

// Fermer l'onglet avec des modifications non enregistrées : le navigateur demande confirmation.
window.addEventListener('beforeunload', (event) => {
  if (editor.dirty) event.preventDefault();
});

// Met l'appli en cache pour qu'elle marche sans connexion.
registerSW({ immediate: true });
