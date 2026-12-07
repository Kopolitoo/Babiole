import type { Editor } from '../core/editor';
import { group, phraseButton, setIdle } from './buttons';
import type { CommandBar } from './commandBar';

/**
 * Barre d'outils du haut : actions d'édition à gauche, visionneuse Tinkercad,
 * bibliothèque et aide à droite. Renvoie l'emplacement réservé à la visionneuse.
 */
export function buildTopbar(root: HTMLElement, editor: Editor, commandBar: CommandBar): { slot: HTMLElement; refresh: () => void } {
  const viewerActive = () => editor.tinkercad?.active === true;
  const b = (text: string, icon: Parameters<typeof phraseButton>[1]['icon'], phrase: string) =>
    phraseButton(commandBar, { text, icon, phrase });

  const brand = document.createElement('div');
  brand.className = 'brand';
  brand.textContent = 'Babiole';
  // Nom du design ouvert, comme le titre en haut de Tinkercad.
  // Champ éditable : cliquer, dicter le nom, puis Entrée (ou « renommer » à la voix).
  const name = document.createElement('input');
  name.type = 'text';
  name.className = 'design-name';
  name.setAttribute('aria-label', 'Nom du design');
  name.spellcheck = false;
  name.addEventListener('change', () => {
    const value = name.value.trim();
    if (value && value !== editor.current?.nom) commandBar.runPhrase(`renommer ${value}`);
    else refreshName();
  });
  name.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') name.blur();
    if (event.key === 'Escape') {
      refreshName();
      commandBar.focus();
    }
  });
  const save = b('Enregistrer', 'save', 'enregistrer');

  const undo = b('Annuler', 'undo', 'annuler');
  const redo = b('Rétablir', 'redo', 'rétablir');
  const copy = b('Copier', 'copy', 'copier');
  const paste = b('Coller', 'paste', 'coller');
  const duplicate = b('Dupliquer', 'duplicate', 'dupliquer');
  const remove = b('Supprimer', 'trash', 'supprimer');
  const all = b('Tout', 'selectAll', 'tout sélectionner');
  const groupButton = b('Regrouper', 'group', 'regrouper');
  const ungroupButton = b('Dissocier', 'ungroup', 'dissocier');
  const none = b('Aucun', 'deselect', 'aucun');

  const tinkercad = document.createElement('div');
  tinkercad.className = 'top-group';
  const spacer = document.createElement('div');
  spacer.className = 'spacer';

  root.append(
    brand,
    name,
    group('top-group', b('Designs', 'grid', 'designs'), b('Nouveau', 'file', 'nouveau design'), save),
    group('top-group', undo, redo),
    group('top-group', copy, paste, duplicate, remove),
    group('top-group', all, none),
    group('top-group', groupButton, ungroupButton),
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
    setIdle(ungroupButton, viewer || !shapes.some((s) => s.kind === 'groupe'));
    refreshName();
  };
  function refreshName(): void {
    const preview = editor.tinkercad?.title ?? null;
    name.readOnly = preview !== null;
    if (preview !== null) {
      name.value = `Tinkercad · ${preview}`;
      name.title = 'Design Tinkercad en lecture seule : « modifier » ou « enregistrer » en fait un design Babiole';
      return;
    }
    name.value = editor.current?.nom ?? '';
    name.placeholder = 'Design sans nom';
    name.title = 'Cliquer pour renommer, ou dire « renommer » suivi du nom';
  }
  editor.doc.onChange(refresh);
  editor.history.onChange(refresh);
  editor.onSelectionChange(refresh);
  editor.onCurrentChange(refreshName);
  refresh();
  refreshName();
  return { slot: tinkercad, refresh };
}
