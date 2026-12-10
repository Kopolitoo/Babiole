import { describe, expect, it } from 'vitest';
import { Editor } from '../src/core/editor';
import { findColor, PALETTE } from '../src/core/colors';
import { parse } from '../src/core/parser';
import { bakeInto, mirrorShape, shapeMatrix, transformPoint } from '../src/core/transform';
import type { Shape } from '../src/core/document';

const box = (id: number, x: number, extra: Partial<Shape> = {}): Shape => ({
  id, kind: 'boite', size: { x: 10, y: 10, z: 10 }, position: { x, y: 0, z: 0 }, color: '#ff0000', hole: false, ...extra,
});

function editorWith(...shapes: Shape[]): Editor {
  const editor = new Editor();
  for (const s of shapes) editor.runText(`cube ${s.size.x}`);
  editor.doc.all().forEach((s, i) => editor.doc.update(s.id, { ...shapes[i], id: undefined } as never));
  return editor;
}

describe('couleurs', () => {
  it('36 couleurs nommées, retrouvées par nom ou code', () => {
    expect(PALETTE).toHaveLength(36);
    expect(new Set(PALETTE.map((c) => c.hex)).size).toBe(36);
    expect(findColor('Bleu nuit')).toBe('#1d2b66');
    expect(findColor('#E2262F')).toBe('#e2262f');
    expect(findColor('vert d’eau')).toBe('#bfe0b8');
    expect(findColor('fuchsia')).toBeNull();
  });

  it('phrases : couleur, transparent, multicolore, panneaux', () => {
    expect(parse('couleur #e2262f')).toEqual({ ok: true, actions: [{ type: 'color', color: '#e2262f' }] });
    expect(parse('couleur orange brûlé')).toEqual({ ok: true, actions: [{ type: 'color', color: '#de5a1f' }] });
    expect(parse('couleurs')).toEqual({ ok: true, actions: [{ type: 'tool', tool: 'couleurs', toggle: true }] });
    expect(parse('basculer transparent')).toEqual({ ok: true, actions: [{ type: 'transparent', transparent: 'toggle' }] });
    expect(parse('fermer outil')).toEqual({ ok: true, actions: [{ type: 'tool', tool: null }] });
    expect(parse('couleur fuchsia').ok).toBe(false);
  });

  it('colore, rend solide, rend transparent, et annuler revient', () => {
    const editor = editorWith(box(1, 0, { hole: true }));
    editor.runText('sélectionner 1');
    expect(editor.runText('couleur bleu').ok).toBe(true);
    expect(editor.doc.get(1)).toMatchObject({ color: '#1e9ad6', hole: false });
    editor.runText('basculer transparent');
    expect(editor.doc.get(1)!.transparent).toBe(true);
    editor.runText('basculer transparent');
    expect(editor.doc.get(1)!.transparent).toBeFalsy();
    editor.runText('annuler');
    editor.runText('annuler');
    editor.runText('annuler');
    expect(editor.doc.get(1)).toMatchObject({ color: '#ff0000', hole: true });
  });

  it('colorer un groupe lui donne une seule couleur', () => {
    const editor = editorWith(box(1, 0), box(2, 30, { color: '#00ff00' }));
    editor.runText('tout sélectionner');
    editor.runText('regrouper');
    expect(editor.runText('couleur noir').ok).toBe(true);
    const group = editor.doc.all()[0];
    expect(group).toMatchObject({ kind: 'groupe', color: '#2a2b2e', multicolore: false });
    editor.runText('basculer multicolore');
    expect(editor.doc.all()[0].multicolore).toBe(true);
  });
});

describe('miroir', () => {
  it('retourne une forme : même encombrement, axe x propre inversé', () => {
    const shape = box(1, 20, { kind: 'coin', rotation: { x: 0, y: 0, z: 30 } });
    const patch = mirrorShape(shape, 'x', { x: 0, y: 0, z: 5 });
    const mirrored = { ...shape, ...patch };
    expect(mirrored.position).toEqual({ x: -20, y: 0, z: 0 });
    expect(mirrored.miroir).toBe(true);
    // Chaque coin de la forme est l'image du coin d'origine par le miroir.
    for (const p of [{ x: 0.5, y: 0.5, z: 0.5 }, { x: -0.5, y: 0.2, z: -0.5 }]) {
      const before = transformPoint(shapeMatrix(shape), p);
      const after = transformPoint(shapeMatrix(mirrored), p);
      expect(after.x).toBeCloseTo(-before.x);
      expect(after.y).toBeCloseTo(before.y);
      expect(after.z).toBeCloseTo(before.z);
    }
    // Deux miroirs : retour à l'état d'origine.
    const back = { ...mirrored, ...mirrorShape(mirrored, 'x', { x: 0, y: 0, z: 5 }) };
    expect(back.miroir).toBeUndefined();
    expect(back.rotation).toEqual({ x: 0, y: 0, z: 30 });
  });

  it('miroir de la sélection autour de son centre, et dissocier garde le miroir', () => {
    const editor = editorWith(box(1, 0, { kind: 'coin' }), box(2, 30));
    editor.runText('tout sélectionner');
    expect(editor.runText('miroir x').ok).toBe(true);
    expect(editor.doc.get(1)!.position.x).toBe(30);
    expect(editor.doc.get(2)!.position.x).toBe(0);
    expect(editor.doc.get(1)!.miroir).toBe(true);
    editor.runText('annuler');
    expect(editor.doc.get(1)!.miroir).toBeFalsy();
    expect(editor.doc.get(1)!.position.x).toBe(0);
  });

  it('un groupe retourné rend des enfants en miroir', () => {
    const group: Shape = {
      ...box(9, 15), kind: 'groupe', size: { x: 40, y: 10, z: 10 }, miroir: true,
      enfants: [box(1, 0, { kind: 'coin' }), box(2, 30)], cadre: { position: { x: 15, y: 0, z: 0 }, size: { x: 40, y: 10, z: 10 } },
    };
    const left = bakeInto(shapeMatrix(group), group.enfants![0]);
    expect(left.position).toEqual({ x: 30, y: 0, z: 0 });
    expect(left.miroir).toBe(true);
    expect(left.rotation).toBeUndefined();
  });
});

describe('aligner', () => {
  it('aligne sur l’encombrement commun, selon chaque axe', () => {
    const editor = editorWith(box(1, 0), box(2, 30, { size: { x: 20, y: 10, z: 20 } }));
    editor.runText('tout sélectionner');
    expect(editor.runText('aligner droite').ok).toBe(true);
    expect(editor.doc.get(1)!.position.x).toBe(35);
    editor.runText('annuler');
    editor.runText('aligner centre z');
    expect(editor.doc.get(1)!.position.z).toBe(5);
    expect(editor.doc.get(2)!.position.z).toBe(0);
    expect(parse('aligner arrière')).toEqual({ ok: true, actions: [{ type: 'align', axis: 'y', to: 'max' }] });
  });

  it('demande au moins deux formes', () => {
    const editor = editorWith(box(1, 0));
    editor.runText('sélectionner 1');
    expect(editor.runText('aligner gauche').ok).toBe(false);
  });
});

describe('verrou et visibilité', () => {
  it('une forme verrouillée refuse déplacement, couleur et suppression', () => {
    const editor = editorWith(box(1, 0), box(2, 30));
    editor.runText('sélectionner 1');
    expect(parse('verrouiller')).toEqual({ ok: true, actions: [{ type: 'lock' }] });
    expect(editor.runText('verrouiller').ok).toBe(true);
    expect(editor.doc.get(1)!.verrouille).toBe(true);
    expect(editor.runText('droite 5').ok).toBe(false);
    expect(editor.runText('couleur noir').ok).toBe(false);
    expect(editor.runText('supprimer').ok).toBe(false);
    expect(editor.doc.get(1)!.position.x).toBe(0);
    editor.runText('verrouiller');
    expect(editor.doc.get(1)!.verrouille).toBeFalsy();
    expect(editor.runText('droite 5').ok).toBe(true);
  });

  it('masquer retire de la vue et de la sélection ; afficher les formes masquées les rend', () => {
    const editor = editorWith(box(1, 0), box(2, 30));
    editor.runText('sélectionner 2');
    expect(editor.runText('masquer').ok).toBe(true);
    expect(editor.doc.get(2)!.masque).toBe(true);
    expect(editor.selectedIds()).toEqual([]);
    editor.runText('tout sélectionner');
    expect(editor.selectedIds()).toEqual([1]);
    expect(editor.runText('sélectionner 2').ok).toBe(false);
    expect(editor.runText('afficher les formes masquées').ok).toBe(true);
    expect(editor.doc.get(2)!.masque).toBeFalsy();
    expect(editor.selectedIds()).toEqual([2]);
  });
});
