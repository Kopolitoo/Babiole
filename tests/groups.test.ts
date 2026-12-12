import { describe, expect, it } from 'vitest';
import { Editor } from '../src/core/editor';
import { bakeInto, boundsOf, shapeMatrix, transformPoint, worldBox } from '../src/core/transform';
import type { Shape } from '../src/core/document';

const box = (id: number, x: number, extra: Partial<Shape> = {}): Shape => ({
  id, kind: 'boite', size: { x: 10, y: 10, z: 10 }, position: { x, y: 0, z: 0 }, color: '#ff0000', hole: false, ...extra,
});

describe('matrices des formes', () => {
  it('place la boîte unitaire sur la forme, rotation autour du centre', () => {
    const m = shapeMatrix(box(1, 5, { rotation: { x: 0, y: 0, z: 90 } }));
    expect(transformPoint(m, { x: 0, y: 0, z: 0 })).toEqual({ x: 5, y: 0, z: 5 });
    const corner = transformPoint(m, { x: 0.5, y: 0, z: 0 });
    expect(corner.x).toBeCloseTo(5);
    expect(corner.y).toBeCloseTo(5);
  });

  it('encombrement d’une forme tournée et de plusieurs formes', () => {
    const turned = worldBox(box(1, 0, { size: { x: 20, y: 10, z: 10 }, rotation: { x: 0, y: 0, z: 90 } }));
    expect(turned.max.x).toBeCloseTo(5);
    expect(turned.max.y).toBeCloseTo(10);
    expect(boundsOf([box(1, 0), box(2, 30)])).toEqual({ position: { x: 15, y: 0, z: 0 }, size: { x: 40, y: 10, z: 10 } });
  });

  it('remet un enfant dans le monde, groupe agrandi et tourné', () => {
    const group: Shape = {
      ...box(9, 15), kind: 'groupe', size: { x: 80, y: 10, z: 10 },
      enfants: [box(1, 0), box(2, 30)], cadre: { position: { x: 15, y: 0, z: 0 }, size: { x: 40, y: 10, z: 10 } },
    };
    const right = bakeInto(shapeMatrix(group), group.enfants![1]);
    expect(right.size).toEqual({ x: 20, y: 10, z: 10 });
    expect(right.position).toEqual({ x: 45, y: 0, z: 0 });
    const turned = bakeInto(shapeMatrix({ ...group, size: { x: 40, y: 10, z: 10 }, rotation: { x: 0, y: 0, z: 90 } }), group.enfants![1]);
    expect(turned.position.x).toBeCloseTo(15);
    expect(turned.position.y).toBeCloseTo(15);
    expect(turned.rotation).toEqual({ x: 0, y: 0, z: 90 });
  });
});

describe('regrouper et dissocier', () => {
  it('regroupe la sélection, garde les perçages, et « annuler » rend les formes', () => {
    const editor = new Editor();
    editor.runText('cube puis cylindre puis droite 30 puis trou puis tout sélectionner');
    expect(editor.runText('regrouper').message).toContain('dont 1 perçage');
    const groups = editor.doc.all();
    expect(groups).toHaveLength(1);
    expect(groups[0].kind).toBe('groupe');
    expect(groups[0].hole).toBe(false);
    expect(groups[0].enfants!.map((s) => [s.kind, s.hole])).toEqual([['boite', false], ['cylindre', true]]);
    editor.runText('annuler');
    expect(editor.doc.all().map((s) => s.id)).toEqual([1, 2]);
    editor.runText('rétablir');
    expect(editor.doc.all().map((s) => s.kind)).toEqual(['groupe']);
  });

  it('dissocie un groupe agrandi : les formes suivent', () => {
    const editor = new Editor();
    editor.runText('cube puis cube puis droite 30 puis tout sélectionner puis regrouper');
    const id = editor.selectedIds()[0];
    const width = editor.doc.get(id)!.size.x;
    editor.runText('longueur 100');
    editor.runText('dissocier');
    const shapes = editor.doc.all();
    expect(shapes).toHaveLength(2);
    expect(shapes.map((s) => s.size.x)).toEqual([20, 20].map((w) => Math.round((w * 100000) / width) / 1000));
    expect(editor.selectedIds()).toEqual(shapes.map((s) => s.id));
    expect(editor.doc.has(id)).toBe(false);
    editor.runText('annuler');
    expect(editor.doc.get(id)!.kind).toBe('groupe');
    expect(editor.runText(`sélectionner ${id} puis dissocier`).ok).toBe(true);
  });

  it('couleurs : dissocier rend à chaque forme sa couleur, sauf si le groupe a été coloré', () => {
    const editor = new Editor();
    editor.runText('cube puis couleur rouge puis cylindre puis droite 30 puis couleur vert puis tout sélectionner puis regrouper');
    const id = editor.selectedIds()[0];
    // Un groupe importé de Tinkercad, d'une seule couleur, garde les couleurs de ses formes.
    editor.doc.update(id, { multicolore: false, color: '#009fd7' });
    editor.runText('dissocier');
    const before = editor.doc.all().map((s) => s.color);
    expect(new Set(before).size).toBe(2);
    expect(before).not.toContain('#009fd7');
    editor.runText('annuler');
    editor.runText(`sélectionner ${id} puis couleur bleu puis dissocier`);
    const after = editor.doc.all().map((s) => s.color);
    expect(new Set(after).size).toBe(1);
    expect(after[0]).not.toBe(before[0]);
    // Annuler deux fois : retour au groupe d'origine, couleurs comprises.
    editor.runText('annuler puis annuler');
    expect(editor.doc.get(id)!.color).toBe('#009fd7');
    expect(new Set(editor.doc.get(id)!.enfants!.map((s) => s.color))).toEqual(new Set(before));
  });

  it('un nouveau groupe prend la couleur de la première forme sélectionnée, sans être multicolore', () => {
    const editor = new Editor();
    editor.runText('cube puis couleur bleu puis cylindre puis droite 30 puis couleur rouge');
    editor.runText('sélectionner 2 1');
    editor.runText('regrouper');
    const group = editor.doc.all()[0];
    expect(group.multicolore).toBe(false);
    expect(group.color).toBe(editor.doc.all()[0].enfants!.find((s) => s.id === 2)!.color);
    expect(group.enfants!.map((s) => s.color)).toEqual([group.enfants![0].color, group.enfants![1].color]);
  });

  it('regroupe en lot : formes non fusionnées, chacune garde sa couleur, annulable', () => {
    const editor = new Editor();
    editor.runText('cube puis couleur bleu puis cylindre puis droite 30 puis couleur rouge');
    const colors = editor.doc.all().map((s) => s.color);
    editor.runText('tout sélectionner');
    const result = editor.runText('regrouper en lot');
    expect(result.ok).toBe(true);
    const lot = editor.doc.all()[0];
    expect(editor.doc.all()).toHaveLength(1);
    expect(lot.lot).toBe(true);
    expect(lot.multicolore).toBe(true);
    expect(lot.enfants!.map((s) => s.color)).toEqual(colors);
    editor.runText('annuler');
    expect(editor.doc.all()).toHaveLength(2);
    expect(editor.doc.all().map((s) => s.color)).toEqual(colors);
  });

  it('dissocier un lot rend les formes telles quelles', () => {
    const editor = new Editor();
    editor.runText('cube puis cylindre puis droite 30 puis trou');
    editor.runText('tout sélectionner puis regrouper en lot puis dissocier');
    const shapes = editor.doc.all();
    expect(shapes).toHaveLength(2);
    expect(shapes.filter((s) => s.hole)).toHaveLength(1);
  });

  it('refuse de regrouper une seule forme', () => {
    const editor = new Editor();
    editor.runText('cube');
    expect(editor.runText('regrouper').ok).toBe(false);
  });
});
