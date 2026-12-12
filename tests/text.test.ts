import { describe, expect, it } from 'vitest';
import { Editor } from '../src/core/editor';
import { parse } from '../src/core/parser';
import { textBounds, textNaturalSize, policeOf } from '../src/core/text';
import { editableShape } from '../src/core/tinkercadImport';

describe('polices du texte 3D', () => {
  it('capitales de 19,84 mm, largeurs identiques à celles de Tinkercad', () => {
    const h = textBounds('H')!;
    expect(h.max.y - h.min.y).toBeCloseTo(19.84, 2);
    // Mesures relevées sur des textes Tinkercad (Droid Sans Mono, Droid Sans).
    expect(textNaturalSize('21', 2)!.x).toBeCloseTo(24.82, 1);
    expect(textNaturalSize('Super Mini', 2)!.x).toBeCloseTo(162.78, 1);
    expect(textNaturalSize('B', 0)!.x).toBeCloseTo(13.02, 1);
    expect(policeOf('droid sans mono')).toBe(2);
    expect(policeOf('multilanguage')).toBe(0);
    expect(textBounds('   ')).toBeNull();
  });
});

describe('forme Texte', () => {
  it('écrire garde la hauteur des lettres et allonge la forme ; annulable', () => {
    const editor = new Editor();
    editor.runText('texte');
    const before = editor.doc.all()[0];
    expect(before.kind).toBe('texte');
    const result = editor.runText('écrire « Bonjour et puis voilà »');
    expect(result.ok).toBe(true);
    const after = editor.doc.all()[0];
    expect(after.texte).toBe('Bonjour et puis voilà');
    expect(after.size.x).toBeGreaterThan(before.size.x * 3);
    expect(after.size.z).toBe(before.size.z);
    editor.runText('annuler');
    expect(editor.doc.all()[0].texte).toBeUndefined();
    expect(editor.doc.all()[0].size).toEqual(before.size);
  });

  it('écrire sans guillemets, casse et accents gardés', () => {
    expect(parse('écrire Été 2026').ok && parse('écrire Été 2026')).toMatchObject({ actions: [{ type: 'write', text: 'Été 2026' }] });
  });

  it('changer de police change la longueur, pas la hauteur', () => {
    const editor = new Editor();
    editor.runText('texte puis écrire « iiii »');
    const sans = editor.doc.all()[0].size;
    editor.runText('propriété police 2');
    const mono = editor.doc.all()[0];
    expect(mono.parametres?.police).toBe(2);
    expect(mono.size.x).toBeGreaterThan(sans.x);
    expect(mono.size.z).toBe(sans.z);
  });

  it('biseau et segments, bornés par l’épaisseur', () => {
    const editor = new Editor();
    editor.runText('texte puis propriété biseau 0,8 puis propriété segments 3');
    expect(editor.doc.all()[0].parametres).toMatchObject({ biseau: 0.8, segments: 3 });
    editor.runText('propriété biseau 9');
    expect(editor.doc.all()[0].parametres?.biseau).toBe(1.5);
  });

  it('refuse d’écrire sur une autre forme', () => {
    const editor = new Editor();
    editor.runText('cube');
    expect(editor.runText('écrire « A »').ok).toBe(false);
  });
});

// Repère Tinkercad (y vers le haut) vers Babiole (z vers le haut) : x = x, z = y, y = −z.
const UPRIGHT = [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1];

describe('textes Tinkercad', () => {
  it('deviennent des formes Texte modifiables, à la taille de Tinkercad', () => {
    const node = { $id: 't', dataType: 'preset', params: { id: 'text', text: 'BOOT', font: 'droid sans mono', height: 2 } };
    const shape = editableShape(node as never, UPRIGHT)!;
    expect(shape).toMatchObject({ kind: 'texte', texte: 'BOOT', parametres: { police: 2 } });
    expect(shape.size.x).toBeCloseTo(63.44, 1);
    expect(shape.size.z).toBe(2);
    const bevelled = editableShape({ ...node, params: { ...node.params, bevel: 0.5, bevelSegments: 4 } } as never, UPRIGHT)!;
    expect(bevelled.parametres).toMatchObject({ biseau: 0.5, segments: 4 });
    // Encombrement donné par le maillage de Tinkercad : il fixe la position.
    const mesh = new Float32Array([-29.88, 0, -9.93, 33.56, 2, 10.49, 0, 1, 0]);
    const placed = editableShape(node as never, UPRIGHT, () => mesh)!;
    expect(placed.position.x).toBeCloseTo((33.56 - 29.88) / 2, 2);
    expect(placed.position.y).toBeCloseTo(-(10.49 - 9.93) / 2, 2);
  });
});
