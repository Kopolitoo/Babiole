import { describe, expect, it } from 'vitest';
import { Editor } from '../src/core/editor';
import { profileProblem } from '../src/core/profile';

describe('extrusion', () => {
  it('refuse les contours impossibles', () => {
    expect(profileProblem([{ x: 0, y: 0 }, { x: 10, y: 0 }])).toMatch(/3 points/);
    // Nœud papillon : les côtés se croisent.
    expect(profileProblem([{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 10, y: 0 }, { x: 0, y: 10 }])).toMatch(/croise/);
    expect(profileProblem([{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 10, y: 0 }])).toMatch(/plat|croise/);
    expect(profileProblem([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 5, y: 8 }])).toBeNull();
  });

  it('change le profil de l’extrusion sélectionnée, annulable', () => {
    const editor = new Editor();
    editor.runText('extrusion');
    expect(editor.doc.get(1)!.kind).toBe('extrusion');
    const feedback = editor.runText('profil 10 10 40 10 40 45 25 30');
    expect(feedback.ok).toBe(true);
    const shape = editor.doc.get(1)!;
    expect(shape.profil).toEqual([{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 30, y: 35 }, { x: 15, y: 20 }]);
    expect(shape.size).toMatchObject({ x: 30, y: 35, z: 10 });
    editor.runText('annuler');
    expect(editor.doc.get(1)!.profil).toBeUndefined();
    expect(editor.runText('profil 0 0 10 10 10 0 0 10').ok).toBe(false);
  });

  it('refuse sans extrusion sélectionnée', () => {
    const editor = new Editor();
    editor.runText('cube');
    expect(editor.runText('profil 0 0 10 0 5 8').ok).toBe(false);
  });
});

describe('points lissés', () => {
  it('courbe passant par les points, côtés droits entre angles vifs', async () => {
    const { sampleProfile } = await import('../src/core/profile');
    const square = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }];
    expect(sampleProfile(square, 8)).toHaveLength(4);
    const rounded = sampleProfile([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10, lisse: true }, { x: 0, y: 10 }], 8);
    expect(rounded.length).toBe(4 + 2 * 7);
    expect(rounded).toContainEqual({ x: 10, y: 10 });
  });

  it('la phrase « lisse » marque le point qui précède et se garde', () => {
    const editor = new Editor();
    editor.runText('extrusion');
    expect(editor.runText('profil 0 0 20 0 10 15 lisse').ok).toBe(true);
    expect(editor.doc.get(1)!.profil![2]).toEqual({ x: 10, y: 15, lisse: true });
  });
});

describe('pivot', () => {
  it('garde l’axe en x = 0 : diamètre 2 × rayon maxi, hauteur du profil', () => {
    const editor = new Editor();
    editor.runText('pivot');
    expect(editor.doc.get(1)!.kind).toBe('pivot');
    expect(editor.runText('profil 0 5 10 5 10 25 0 25').ok).toBe(true);
    const shape = editor.doc.get(1)!;
    expect(shape.profil).toEqual([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 20 }, { x: 0, y: 20 }]);
    expect(shape.size).toMatchObject({ x: 20, y: 20, z: 20 });
  });

  it('refuse un profil à gauche de l’axe', () => {
    const editor = new Editor();
    editor.runText('pivot');
    expect(editor.runText('profil -5 0 10 0 10 20').message).toMatch(/droite de l’axe/);
  });

  it('« esquisse » s’ouvre sur un pivot', () => {
    const editor = new Editor();
    const opened: string[] = [];
    editor.panels = { showLibrary: () => ({ ok: true, message: '' }), showTool: () => ({ ok: true, message: '' }), sketch: (op: string, shape: { kind: string } | null) => (opened.push(`${op} ${shape?.kind}`), { ok: true, message: '' }) } as never;
    editor.runText('pivot');
    expect(editor.runText('modifier l’esquisse').ok).toBe(true);
    expect(opened).toEqual(['ouvrir pivot']);
  });
});

describe('poignées des points lissés', () => {
  it('poignées réglées : la courbe part dans leur direction, gardées par la phrase', async () => {
    const { sampleProfile, pointHandles } = await import('../src/core/profile');
    const pts = [{ x: 0, y: 0 }, { x: 10, y: 0, lisse: true, entree: { x: 0, y: -3 }, sortie: { x: 0, y: 3 } }, { x: 0, y: 10 }];
    expect(pointHandles(pts, 1)!.sortie).toEqual({ x: 0, y: 3 });
    const s = sampleProfile(pts, 10);
    // juste après le point 2, la courbe monte (sortie verticale)
    const after = s[s.findIndex((p) => p.x === 10 && p.y === 0) + 1];
    expect(after.x).toBeGreaterThan(9.5);
    expect(after.y).toBeGreaterThan(0);
    const editor = new Editor();
    editor.runText('extrusion');
    expect(editor.runText('profil 0 0 10 0 libre poignees -3 0 0 3 0 10').ok).toBe(true);
    expect(editor.doc.get(1)!.profil![1]).toEqual({ x: 10, y: 0, lisse: true, libre: true, entree: { x: -3, y: 0 }, sortie: { x: 0, y: 3 } });
  });

  it('sans réglage : poignées parallèles aux voisins (comme avant)', async () => {
    const { pointHandles } = await import('../src/core/profile');
    expect(pointHandles([{ x: 0, y: 0 }, { x: 10, y: 0, lisse: true }, { x: 10, y: 12 }], 1)).toEqual({ entree: { x: -10 / 6, y: -2 }, sortie: { x: 10 / 6, y: 2 } });
  });
});
