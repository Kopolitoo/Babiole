import { describe, expect, it } from 'vitest';
import { Editor } from '../src/core/editor';
import { parse } from '../src/core/parser';
import { eulerFromMatrix, rotateAbout, rotationMatrix } from '../src/core/rotation';

describe('rotation', () => {
  it('passe des angles à la matrice et retour', () => {
    for (const r of [{ x: 10, y: 20, z: 30 }, { x: -90, y: 0, z: 45 }, { x: 0, y: 0, z: 180 }]) {
      expect(eulerFromMatrix(rotationMatrix(r))).toEqual(r);
    }
  });

  it('ajoute une rotation autour d’un axe du monde', () => {
    expect(rotateAbout(undefined, 'z', 45)).toEqual({ x: 0, y: 0, z: 45 });
    expect(rotateAbout({ x: 0, y: 0, z: 45 }, 'z', 45)).toEqual({ x: 0, y: 0, z: 90 });
    expect(rotateAbout({ x: 0, y: 0, z: 90 }, 'z', -90)).toEqual({ x: 0, y: 0, z: 0 });
  });

  it('comprend les phrases', () => {
    const one = (t: string) => {
      const r = parse(t);
      return r.ok ? r.actions[0] : r.error;
    };
    expect(one('tourner')).toEqual({ type: 'rotate', axis: 'z', degrees: 90 });
    expect(one('tourner 45')).toEqual({ type: 'rotate', axis: 'z', degrees: 45 });
    expect(one('tourner x 90')).toEqual({ type: 'rotate', axis: 'x', degrees: 90 });
    expect(one('pivoter de moins 15 degrés autour de igrec')).toEqual({ type: 'rotate', axis: 'y', degrees: -15 });
    expect(one('redresser')).toEqual({ type: 'resetRotation' });
  });

  it('tourne la sélection, et « annuler » la remet droite', () => {
    const editor = new Editor();
    editor.runText('cube puis tourner 30 puis tourner 15');
    expect(editor.doc.get(1)!.rotation).toEqual({ x: 0, y: 0, z: 45 });
    editor.runText('annuler puis annuler');
    expect(editor.doc.get(1)!.rotation ?? { x: 0, y: 0, z: 0 }).toEqual({ x: 0, y: 0, z: 0 });
    editor.runText('tourner x 90 puis redresser');
    expect(editor.doc.get(1)!.rotation).toEqual({ x: 0, y: 0, z: 0 });
  });
});
