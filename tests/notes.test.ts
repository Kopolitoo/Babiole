import { describe, expect, it } from 'vitest';
import { Editor } from '../src/core/editor';
import { MemoryDesignStore } from '../src/core/designs';
import { decodeHistory, encodeHistory } from '../src/core/designHistory';
import { parse } from '../src/core/parser';
import type { Shape } from '../src/core/document';

function editorWithStore(): Editor {
  const editor = new Editor();
  editor.store = new MemoryDesignStore();
  return editor;
}

describe('historique enregistré avec le design', () => {
  it('encode seulement ce qui change, maillages une seule fois', () => {
    const mesh: Shape = { id: 1, kind: 'maillage', size: { x: 1, y: 1, z: 1 }, position: { x: 0, y: 0, z: 0 }, color: '#fff', hole: false, maillage: 'A'.repeat(1000) };
    const moved = { ...mesh, position: { x: 5, y: 0, z: 0 } };
    const box: Shape = { id: 2, kind: 'boite', size: { x: 2, y: 2, z: 2 }, position: { x: 0, y: 0, z: 0 }, color: '#f00', hole: false };
    const saved = encodeHistory([{ label: 'a', before: [mesh] }, { label: 'b', before: [moved] }], [moved, box])!;
    expect(saved.maillages).toHaveLength(1);
    expect(saved.etapes[1].changees.map((s) => s.id)).toEqual([2]);
    const { states, labels } = decodeHistory(saved);
    expect(labels).toEqual(['a', 'b']);
    expect(states[2]).toEqual([moved, box]);
  });

  it('rouvrir un design permet encore d’annuler ses modifications', () => {
    const editor = editorWithStore();
    editor.runText('cube');
    editor.runText('sélectionner 1');
    editor.runText('droite 10');
    editor.runText('longueur 30');
    editor.runText('enregistrer sous Essai');
    const id = editor.current!.id;
    editor.runText('nouveau design');
    expect(editor.openSaved(id).message).toContain('3 modifications à annuler');
    expect(editor.dirty).toBe(false);
    editor.runText('annuler');
    expect(editor.doc.get(1)!.size.x).toBe(20);
    editor.runText('annuler');
    expect(editor.doc.get(1)!.position.x).toBe(0);
    editor.runText('rétablir');
    expect(editor.doc.get(1)!.position.x).toBe(10);
  });
});

describe('suppression d’un design', () => {
  it('phrases', () => {
    expect(parse('supprimer design 3')).toEqual({ ok: true, actions: [{ type: 'page', op: { kind: 'delete', number: 3 } }] });
    expect(parse('confirmer suppression')).toEqual({ ok: true, actions: [{ type: 'deleteDesign', confirm: true }] });
    expect(parse('supprimer')).toEqual({ ok: true, actions: [{ type: 'delete' }] });
  });

  it('il faut deux confirmations ; une autre action annule', () => {
    const editor = editorWithStore();
    editor.runText('cube');
    editor.runText('enregistrer sous A');
    const id = editor.current!.id;
    expect(editor.requestDelete(id).ok).toBe(true);
    editor.runText('confirmer suppression');
    expect(editor.store!.list()).toHaveLength(1);
    editor.runText('confirmer suppression');
    expect(editor.store!.list()).toHaveLength(0);
    // Le design ouvert a été effacé : scène vide.
    expect(editor.doc.all()).toHaveLength(0);

    editor.runText('cube');
    editor.runText('enregistrer sous B');
    editor.requestDelete(editor.current!.id);
    editor.runText('vue dessus');
    expect(editor.pendingDelete).toBeNull();
    expect(editor.runText('confirmer suppression').ok).toBe(false);
    expect(editor.store!.list()).toHaveLength(1);
  });
});

describe('sauvegarde automatique et champs', () => {
  it('avec la sauvegarde automatique, changer de design enregistre sans demander', () => {
    const editor = editorWithStore();
    editor.autoSave = true;
    editor.runText('cube');
    editor.runText('nouveau design');
    expect(editor.pendingSwitch).toBeNull();
    expect(editor.store!.list()).toHaveLength(1);
  });

  it('« saisir longueur » demande le champ à l’interface', () => {
    expect(parse('saisir hauteur')).toEqual({ ok: true, actions: [{ type: 'focusField', field: 'hauteur' }] });
    const editor = new Editor();
    editor.runText('cube');
    editor.runText('sélectionner 1');
    let asked = '';
    editor.panels = { showLibrary: () => ({ ok: true, message: '' }), focusField: (f) => ((asked = f), { ok: true, message: '' }) };
    expect(editor.runText('saisir dimensions').ok).toBe(true);
    expect(asked).toBe('longueur');
  });
});

describe('poser une forme à un endroit (glisser-déposer)', () => {
  it('phrases', () => {
    expect(parse('placer cube')).toEqual({ ok: true, actions: [{ type: 'place', kind: 'boite', dims: [] }] });
    expect(parse('placer cylindre en 10 -5 0')).toEqual({ ok: true, actions: [{ type: 'create', kind: 'cylindre', dims: [], at: { x: 10, y: -5, z: 0 } }] });
    expect(parse('placer cube 30 en -12 4 20.5')).toEqual({ ok: true, actions: [{ type: 'create', kind: 'boite', dims: [30], at: { x: -12, y: 4, z: 20.5 } }] });
    expect(parse('annuler pose')).toEqual({ ok: true, actions: [{ type: 'cancelPlace' }] });
  });

  it('la forme est posée à l’endroit donné, et annuler la retire', () => {
    const editor = new Editor();
    editor.runText('placer cube en 30 -10 20');
    expect(editor.doc.get(1)!.position).toEqual({ x: 30, y: -10, z: 20 });
    expect(editor.selectedIds()).toEqual([1]);
    editor.runText('annuler');
    expect(editor.doc.all()).toHaveLength(0);
  });

  it('collée sur une face de côté, la forme garde la rotation donnée', () => {
    expect(parse('placer cube en 10 0 0 rotation 0 90 0')).toMatchObject({ ok: true, actions: [{ type: 'create', at: { x: 10, y: 0, z: 0 }, rotation: { x: 0, y: 90, z: 0 } }] });
    expect(parse('placer cube en 10 0 0 rotation 90')).toMatchObject({ ok: false });
    const editor = new Editor();
    editor.runText('placer cylindre en 20 0 0 rotation 0 90 0');
    expect(editor.doc.get(1)!.rotation).toEqual({ x: 0, y: 90, z: 0 });
    editor.runText('placer cube en 0 0 0 rotation 0 0 0');
    expect(editor.doc.get(2)!.rotation).toBeUndefined();
  });
});
