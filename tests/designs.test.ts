import { describe, expect, it } from 'vitest';
import { MemoryDesignStore, type PageOp } from '../src/core/designs';
import { Editor, type PageControl } from '../src/core/editor';
import { parse, type Action } from '../src/core/parser';

function actions(text: string): Action[] {
  const result = parse(text);
  if (!result.ok) throw new Error(result.error);
  return result.actions;
}

function editorWithStore(): Editor {
  const editor = new Editor();
  editor.store = new MemoryDesignStore();
  return editor;
}

describe('enregistrer et ouvrir', () => {
  it('comprend les phrases, en gardant accents et majuscules du nom', () => {
    expect(actions('Enregistrer')).toEqual([{ type: 'save' }]);
    expect(actions('Enregistrer sous Support téléphone.')).toEqual([{ type: 'save', name: 'Support téléphone' }]);
    expect(actions('sauvegarder « Boîte à bruit »')).toEqual([{ type: 'save', name: 'Boîte à bruit' }]);
    expect(actions('nouveau design')).toEqual([{ type: 'newDesign' }]);
  });

  it('enregistre, écrase, puis crée un autre design avec « enregistrer sous »', () => {
    const editor = editorWithStore();
    expect(editor.runText('enregistrer').ok).toBe(false); // scène vide
    editor.runText('cube');
    expect(editor.runText('enregistrer').message).toContain('Sans titre 1');
    const first = editor.current!.id;
    editor.runText('sphère puis enregistrer');
    expect(editor.store!.list()).toHaveLength(1);
    expect(editor.store!.load(first)!.formes).toHaveLength(2);
    editor.runText('enregistrer sous Copie');
    expect(editor.store!.list().map((d) => d.nom).sort()).toEqual(['Copie', 'Sans titre 1']);
    expect(editor.current!.nom).toBe('Copie');
  });

  it('ouvre un design à la place de la scène, avec un historique à lui', () => {
    const editor = editorWithStore();
    editor.runText('cube puis cône puis enregistrer sous Deux formes');
    const id = editor.current!.id;
    expect(editor.dirty).toBe(false);
    editor.runText('nouveau design');
    expect(editor.doc.all()).toHaveLength(0);
    expect(editor.current).toBeNull();
    expect(editor.history.canUndo).toBe(false);
    editor.runText('tore');
    expect(editor.dirty).toBe(true);
    // Modifications non enregistrées : on demande d'abord.
    expect(editor.openSaved(id).message).toContain('non enregistrées');
    expect(editor.pendingSwitch).not.toBeNull();
    expect(editor.doc.all().map((s) => s.kind)).toEqual(['tore']);
    editor.runText('ne pas enregistrer');
    expect(editor.doc.all().map((s) => s.kind)).toEqual(['boite', 'cone']);
    expect(editor.current!.nom).toBe('Deux formes');
    // L'historique enregistré avec le design revient (ajout du cube, puis du cône).
    expect(editor.history.canUndo).toBe(true);
    // Les numéros ne sont jamais réutilisés, même après une ouverture.
    editor.runText('sphère');
    expect(editor.doc.all().map((s) => s.id)).toEqual([1, 2, 4]);
  });
});

describe('page des designs', () => {
  it('comprend les phrases', () => {
    const op = (text: string) => (actions(text)[0] as { op: PageOp }).op;
    expect(op('designs')).toEqual({ kind: 'open' });
    expect(op('mes designs')).toEqual({ kind: 'open', tab: 'babiole' });
    expect(op('onglet tinkercad')).toEqual({ kind: 'open', tab: 'tinkercad' });
    expect(op('page suivante')).toEqual({ kind: 'next' });
    expect(op('page précédente')).toEqual({ kind: 'previous' });
    expect(op('chercher fauteuil vis')).toEqual({ kind: 'search', query: 'fauteuil vis' });
    expect(op('effacer la recherche')).toEqual({ kind: 'search', query: '' });
    expect(op('tout afficher')).toEqual({ kind: 'search', query: '' });
    expect(op('ouvrir douze')).toEqual({ kind: 'pick', number: 12 });
    expect(op('retour à l’éditeur')).toEqual({ kind: 'close' });
    // « retour » seul reste « annuler », « ouvrir tinkercad » ouvre toujours un dossier.
    expect(actions('retour')).toEqual([{ type: 'undo' }]);
    expect(actions('ouvrir tinkercad')).toEqual([{ type: 'tinkercad', op: { kind: 'open' } }]);
  });

  it('quand la page est ouverte, « suivant », « fermer » et « design 3 » la visent', () => {
    const editor = new Editor();
    const received: PageOp[] = [];
    const page: PageControl = {
      isOpen: true,
      run(op) {
        received.push(op);
        return { ok: true, message: 'ok' };
      },
    };
    editor.pages = page;
    editor.runText('suivant puis précédent puis design 3 puis fermer');
    expect(received).toEqual([{ kind: 'next' }, { kind: 'previous' }, { kind: 'pick', number: 3 }, { kind: 'close' }]);
  });
});

describe('renommer, vue 2D', () => {
  it('comprend les phrases', () => {
    expect(actions('Renommer Boîte à vis.')).toEqual([{ type: 'rename', name: 'Boîte à vis' }]);
    expect(actions('renommer le design en Support')).toEqual([{ type: 'rename', name: 'Support' }]);
    expect(parse('renommer').ok).toBe(false);
    expect(actions('vue 2D')).toEqual([{ type: 'projection', mode: 'orthogonale' }]);
    expect(actions('mode orthogonal')).toEqual([{ type: 'projection', mode: 'orthogonale' }]);
    expect(actions('perspective')).toEqual([{ type: 'projection', mode: 'perspective' }]);
    expect(actions('vue 3D')).toEqual([{ type: 'projection', mode: 'perspective' }]);
    expect(actions('projection')).toEqual([{ type: 'projection', mode: 'toggle' }]);
    expect(actions('vue iso')).toEqual([{ type: 'view', view: 'iso' }]);
  });

  it('renomme un design enregistré, ou nomme la scène avant le premier enregistrement', () => {
    const editor = editorWithStore();
    editor.runText('cube puis renommer Boîte');
    expect(editor.current!.nom).toBe('Boîte');
    expect(editor.store!.list()).toHaveLength(0);
    editor.runText('enregistrer');
    expect(editor.store!.list().map((d) => d.nom)).toEqual(['Boîte']);
    editor.runText('renommer Boîte à vis');
    expect(editor.store!.list().map((d) => d.nom)).toEqual(['Boîte à vis']);
  });
});

describe('annuler une ouverture, aperçu Tinkercad, cadrer', () => {
  it('avant d’ouvrir un autre design : enregistrer, ne pas enregistrer ou rester', () => {
    const editor = editorWithStore();
    editor.runText('cube puis enregistrer sous Premier');
    const premier = editor.current!.id;
    editor.runText('nouveau design puis sphère puis enregistrer sous Second');
    const second = editor.current!.id;
    editor.openSaved(premier);
    editor.runText('cône'); // modifié, pas enregistré
    expect(editor.openSaved(second).message).toContain('« Premier » a des modifications non enregistrées');
    expect(editor.runText('rester').message).toContain('On reste sur « Premier »');
    expect(editor.current!.nom).toBe('Premier');
    expect(editor.history.canUndo).toBe(true); // l'historique du design est intact
    editor.openSaved(second);
    editor.runText('enregistrer');
    expect(editor.current!.nom).toBe('Second');
    expect(editor.store!.load(premier)!.formes.map((s) => s.kind)).toEqual(['boite', 'cone']);
    expect(editor.store!.load(second)!.formes.map((s) => s.kind)).toEqual(['sphere']);
    expect(editor.dirty).toBe(false);
    expect(actions('non')).toEqual([{ type: 'confirm', answer: 'discard' }]);
    expect(actions('oui')).toEqual([{ type: 'save' }]);
  });

  it('pendant l’aperçu Tinkercad, la scène est en lecture seule et « enregistrer » convertit', () => {
    const editor = editorWithStore();
    const ops: string[] = [];
    editor.tinkercad = {
      active: true,
      title: 'Fauteuil',
      run: (op) => (ops.push(op.kind), { ok: true, message: op.kind }),
      select: () => ({ ok: true, message: '' }),
      copySelection: () => ({ ok: false, message: '' }),
    };
    expect(editor.runText('cube').ok).toBe(false);
    expect(editor.runText('annuler').message).toContain('lecture seule');
    editor.runText('enregistrer');
    expect(ops).toEqual(['edit']);
    expect(editor.doc.all()).toHaveLength(0);
  });

  it('« cadrer » vise la sélection, ou toute la scène', () => {
    const editor = new Editor();
    const framed: number[][] = [];
    editor.camera = { setView() {}, zoom() {}, projection: 'perspective', setProjection() {}, frame: (ids) => framed.push(ids) };
    editor.runText('cube puis sphère');
    expect(actions('centrer la vue')).toEqual([{ type: 'frame' }]);
    expect(editor.runText('cadrer').message).toContain('sélection');
    editor.runText('aucun puis tout voir');
    expect(framed).toEqual([[2], []]);
  });
});
