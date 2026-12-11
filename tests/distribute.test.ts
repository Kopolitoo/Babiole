import { describe, expect, it } from 'vitest';
import { Editor } from '../src/core/editor';
import { parse } from '../src/core/parser';

describe('répartir à espaces égaux', () => {
  it('comprend « répartir x » et refuse sans axe', () => {
    expect(parse('répartir x')).toMatchObject({ ok: true, actions: [{ type: 'distribute', axis: 'x' }] });
    expect(parse('répartir à espaces égaux selon y')).toMatchObject({ ok: true, actions: [{ type: 'distribute', axis: 'y' }] });
    expect(parse('répartir')).toMatchObject({ ok: false });
  });

  it('garde les extrémités et égalise les écarts, annulable', () => {
    const editor = new Editor();
    editor.runText('placer cube en 0 0 0');
    editor.runText('placer cube en 30 0 0');
    editor.runText('placer cube 10 en 90 0 0');
    editor.runText('placer cube en 100 0 0');
    editor.runText('tout sélectionner');
    expect(editor.runText('répartir x').ok).toBe(true);
    const xs = editor.doc.all().map((s) => s.position.x);
    // Cubes de 20, 20, 10, 20 entre -10 et 110 : 120 - 70 = 50, soit 50 / 3 entre chaque.
    const gap = 50 / 3;
    expect(xs[0]).toBe(0);
    expect(xs[1]).toBeCloseTo(10 + gap + 10, 2);
    expect(xs[2]).toBeCloseTo(-10 + 20 + gap + 20 + gap + 5, 2);
    expect(xs[3]).toBe(100);
    editor.runText('annuler');
    expect(editor.doc.all().map((s) => s.position.x)).toEqual([0, 30, 90, 100]);
  });

  it('demande trois formes', () => {
    const editor = new Editor();
    editor.runText('cube');
    editor.runText('cube');
    editor.runText('tout sélectionner');
    expect(editor.runText('répartir x').ok).toBe(false);
  });
});
