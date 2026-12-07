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
    spacer,
    tinkercad,
    group('top-group', b('Biblio­thèque', 'library', 'bibliothèque'), b('Aide', 'help', 'aide')),
  );

  const refresh = () => {
    const selected = editor.selectedIds().length > 0;
    setIdle(undo, !editor.history.canUndo);
    setIdle(redo, !editor.history.canRedo);
    setIdle(copy, !selected && !viewerActive());
    setIdle(paste, editor.clipboard.length === 0);
    setIdle(duplicate, !selected);
    setIdle(remove, !selected);
    setIdle(none, !selected);
  };
  function refreshName(): void {
    name.value = editor.current?.nom ?? '';
    name.placeholder = 'Design sans nom';
    name.title = 'Cliquer pour renommer, ou dire « renommer » suivi du nom';
  }
  editor.doc.onChange(refresh);
  editor.onSelectionChange(refresh);
  editor.onCurrentChange(refreshName);
  refresh();
  refreshName();
  return { slot: tinkercad, refresh };
}
