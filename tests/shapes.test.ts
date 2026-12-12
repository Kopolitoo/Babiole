import { describe, expect, it } from 'vitest';
import { Editor } from '../src/core/editor';
import { parse, type Action } from '../src/core/parser';
import { SHAPES, sizeFromDims } from '../src/core/shapes';

function actions(text: string): Action[] {
  const result = parse(text);
  if (!result.ok) throw new Error(result.error);
  return result.actions;
}

describe('catalogue des formes', () => {
  it('reconnaît les nouvelles formes, avec ou sans trait d’union', () => {
    expect(actions('cône 30')).toEqual([{ type: 'create', kind: 'cone', dims: [30] }]);
    expect(actions('demi-sphère')).toEqual([{ type: 'create', kind: 'demisphere', dims: [] }]);
    expect(actions('ajoute un demi cylindre')).toEqual([{ type: 'create', kind: 'demicylindre', dims: [] }]);
    expect(actions('Paraboloïde')).toEqual([{ type: 'create', kind: 'paraboloide', dims: [] }]);
    expect(actions('tube 10 30')).toEqual([{ type: 'create', kind: 'tube', dims: [10, 30] }]);
  });

  it('chaque tuile envoie une phrase comprise qui crée sa forme', () => {
    for (const spec of SHAPES) {
      expect(actions(spec.phrase)).toEqual([{ type: 'create', kind: spec.kind, dims: [] }]);
    }
  });

  it('calcule la taille selon les nombres dits', () => {
    expect(sizeFromDims('tore', [40])).toEqual({ x: 40, y: 40, z: 10 });
    expect(sizeFromDims('cone', [10, 30])).toEqual({ x: 10, y: 10, z: 30 });
    expect(sizeFromDims('toit', [30, 20])).toEqual({ x: 30, y: 20, z: 10 });
    expect(sizeFromDims('cone', [1, 2, 3])).toBeNull();
    expect(sizeFromDims('sphere', [1, 2])).toBeNull();
  });
});

describe('inspecteur : trou, dimensions, copie', () => {
  it('comprend les phrases', () => {
    expect(actions('trou')).toEqual([{ type: 'hole', hole: true }]);
    expect(actions('Perçage')).toEqual([{ type: 'hole', hole: true }]);
    expect(actions('mettre en solide')).toEqual([{ type: 'hole', hole: false }]);
    expect(actions('longueur 30')).toEqual([{ type: 'resize', size: { x: 30 } }]);
    expect(actions('largeur vingt')).toEqual([{ type: 'resize', size: { y: 20 } }]);
    expect(actions('hauteur 2,5')).toEqual([{ type: 'resize', size: { z: 2.5 } }]);
    expect(actions('diamètre 12')).toEqual([{ type: 'resize', size: { x: 12, y: 12 } }]);
    expect(actions('taille 30 20 10')).toEqual([{ type: 'resize', size: { x: 30, y: 20, z: 10 } }]);
    expect(actions('dupliquer')).toEqual([{ type: 'duplicate' }]);
    expect(actions('copier')).toEqual([{ type: 'copy' }]);
    expect(actions('coller')).toEqual([{ type: 'paste' }]);
    expect(parse('hauteur').ok).toBe(false);
    expect(parse('hauteur 0').ok).toBe(false);
    expect(parse('taille 10 20').ok).toBe(false);
  });

  it('change trou et dimensions, puis annule', () => {
    const editor = new Editor();
    editor.runText('cube puis trou puis hauteur 5 puis largeur 12');
    expect(editor.doc.get(1)).toMatchObject({ hole: true, size: { x: 20, y: 12, z: 5 } });
    editor.runText('annuler puis annuler');
    expect(editor.doc.get(1)).toMatchObject({ hole: true, size: { x: 20, y: 20, z: 20 } });
    editor.runText('annuler');
    expect(editor.doc.get(1)!.hole).toBe(false);
    expect(editor.runText('aucun puis hauteur 5').ok).toBe(false);
  });

  it('duplique la sélection à droite et sélectionne les copies', () => {
    const editor = new Editor();
    editor.runText('cube puis trou puis dupliquer');
    expect(editor.doc.get(2)).toMatchObject({ kind: 'boite', hole: true, position: { x: 30, y: 0, z: 0 } });
    expect(editor.selectedIds()).toEqual([2]);
    editor.runText('annuler');
    expect(editor.doc.all()).toHaveLength(1);
    editor.runText('rétablir');
    expect(editor.doc.get(2)).toBeDefined();
  });
});

describe('bibliothèque', () => {
  it('affiche, masque et change d’onglet', () => {
    expect(actions('bibliothèque')).toEqual([{ type: 'library', visible: 'toggle' }]);
    expect(actions('masquer la bibliothèque')).toEqual([{ type: 'library', visible: false }]);
    expect(actions('afficher bibliothèque')).toEqual([{ type: 'library', visible: true }]);
    expect(actions('formes')).toEqual([{ type: 'library', visible: true, tab: 'formes' }]);
    // « fermer » seul reste la fermeture de la visionneuse.
    expect(actions('fermer')).toEqual([{ type: 'tinkercad', op: { kind: 'close' } }]);
  });
});
