import type { Editor } from '../core/editor';
import { group, phraseButton, setIdle } from './buttons';
import type { Actions } from './actions';

/**
 * Barre d'outils du haut : actions d'édition à gauche, visionneuse Tinkercad,
 * bibliothèque et aide à droite. Renvoie l'emplacement réservé à la visionneuse.
 */
export function buildTopbar(root: HTMLElement, editor: Editor, actions: Actions): { slot: HTMLElement; refresh: () => void } {
  const viewerActive = () => editor.tinkercad?.active === true;
  const b = (text: string, icon: Parameters<typeof phraseButton>[1]['icon'], phrase: string) =>
    phraseButton(actions, { text, icon, phrase });

  const brand = document.createElement('div');
  brand.className = 'brand';
  const logo = document.createElement('img');
  logo.src = './logo-64.png';
  logo.alt = '';
  brand.append(logo, 'Babiole');
  // Nom du design ouvert, comme le titre en haut de Tinkercad.
  // Champ éditable : cliquer, taper le nom, puis Entrée (Échap pour abandonner).
  const name = document.createElement('input');
  name.type = 'text';
  name.className = 'design-name';
  name.setAttribute('aria-label', 'Nom du design');
  name.spellcheck = false;
  name.addEventListener('change', () => {
    const value = name.value.trim();
    if (value && value !== editor.current?.nom) actions.runPhrase(`renommer ${value}`);
    else refreshName();
  });
  name.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') name.blur();
    if (event.key === 'Escape') {
      refreshName();
      name.blur();
    }
  });
  const save = b('Enregistrer', 'save', 'enregistrer');
  const exportButton = b('Exporter', 'download', 'panneau exporter');
  const importButton = b('Importer', 'upload', 'importer fichier');

  const undo = b('Annuler', 'undo', 'annuler');
  const redo = b('Rétablir', 'redo', 'rétablir');
  const copy = b('Copier', 'copy', 'copier');
  const paste = b('Coller', 'paste', 'coller');
  const duplicate = b('Dupliquer', 'duplicate', 'dupliquer');
  const remove = b('Supprimer', 'trash', 'supprimer');
  const all = b('Tout', 'selectAll', 'tout sélectionner');
  const groupButton = b('Regrouper', 'group', 'regrouper');
  const batchButton = b('En lot', 'groupBatch', 'regrouper en lot');
  const ungroupButton = b('Dissocier', 'ungroup', 'dissocier');
  const none = b('Aucun', 'deselect', 'aucun');
  const alignButton = b('Aligner', 'align', 'aligner');
  const mirrorButton = b('Miroir', 'mirror', 'miroir');
  const showAllButton = b('Afficher', 'showAll', 'afficher les formes masquées');

  const tinkercad = document.createElement('div');
  tinkercad.className = 'top-group';
  const spacer = document.createElement('div');
  spacer.className = 'spacer';

  root.append(
    brand,
    name,
    group('top-group', b('Designs', 'grid', 'designs'), b('Nouveau', 'file', 'nouveau design'), save, importButton, exportButton),
    group('top-group', undo, redo),
    group('top-group', copy, paste, duplicate, remove),
    group('top-group', all, none),
    group('top-group', groupButton, batchButton, ungroupButton, alignButton, mirrorButton, showAllButton),
    spacer,
    tinkercad,
    group('top-group', b('Biblio­thèque', 'library', 'bibliothèque'), b('Aide', 'help', 'aide')),
  );

  const refresh = () => {
    const viewer = viewerActive();
    const selected = editor.selectedIds().length > 0;
    // Pendant l'aperçu Tinkercad (lecture seule), seuls copier, sélectionner et enregistrer
    // (qui le convertit en design Babiole) restent utiles.
    setIdle(undo, viewer || !editor.history.canUndo);
    setIdle(redo, viewer || !editor.history.canRedo);
    setIdle(copy, !selected && !viewer);
    setIdle(paste, viewer || editor.clipboard.length === 0);
    setIdle(duplicate, viewer || !selected);
    setIdle(remove, viewer || !selected);
    setIdle(none, !viewer && !selected);
    const shapes = editor.selectedShapes();
    setIdle(groupButton, viewer || shapes.length < 2);
    setIdle(batchButton, viewer || shapes.length < 2);
    setIdle(ungroupButton, viewer || !shapes.some((s) => s.kind === 'groupe'));
    setIdle(alignButton, viewer || shapes.length < 2);
    setIdle(mirrorButton, viewer || shapes.length === 0);
    const hidden = editor.doc.all().filter((s) => s.masque).length;
    setIdle(showAllButton, viewer || hidden === 0);
    setIdle(exportButton, viewer || !editor.doc.all().some((s) => !s.hole && !s.masque));
    refreshName();
  };
  function refreshName(): void {
    const preview = editor.tinkercad?.title ?? null;
    name.readOnly = preview !== null;
    if (preview !== null) {
      name.value = `Tinkercad · ${preview}`;
      name.title = 'Design Tinkercad en lecture seule : Modifier (E) ou Enregistrer (Ctrl+S) en fait un design Babiole';
      return;
    }
    name.value = editor.current?.nom ?? '';
    name.placeholder = 'Design sans nom';
    name.title = 'Cliquer pour renommer, puis Entrée';
  }
  editor.doc.onChange(refresh);
  editor.history.onChange(refresh);
  editor.onSelectionChange(refresh);
  editor.onCurrentChange(refreshName);
  refresh();
  refreshName();
  return { slot: tinkercad, refresh };
}
