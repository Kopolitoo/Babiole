import { describe, expect, it } from 'vitest';
import { Editor } from '../src/core/editor';
import { editableShape } from '../src/core/tinkercadImport';
import { roundToothTip } from '../src/core/standards';

const gen = (pluginId: string, params: Record<string, unknown>) =>
  ({ $id: 'g', dataType: 'legacy-shapegenerator', params: { id: `${pluginId}0`, geom: { pluginId, params } } }) as never;
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

describe('générateurs repris de Tinkercad', () => {
  it('engrenage à dents rondes : diamètre de tête mesuré sur Tinkercad (20 dents, pas 2)', () => {
    expect(2 * roundToothTip(2, 20, 0.01)).toBeCloseTo(27.42, 1);
    expect(2 * roundToothTip(2, 10, 0.01)).toBeCloseTo(14.68, 1);
    const editor = new Editor();
    editor.runText('engrenage rond');
    const shape = editor.doc.all()[0];
    expect(shape.kind).toBe('engrenagetc');
    editor.runText('propriété dents 10');
    expect(editor.doc.all()[0].size.x).toBeCloseTo(14.7, 1);
  });

  it('les anciens générateurs Tinkercad deviennent des formes modifiables (repère z vers le haut)', () => {
    const gear = editableShape(gen('bBdT0Osw6nY', { pitch: 2, clr: 0.01, teeth: 20, ht: 20, holeD: 10.4 }), IDENTITY)!;
    expect(gear).toMatchObject({ kind: 'engrenagetc', size: { z: 20 }, position: { x: 0, y: 0, z: 0 }, parametres: { dents: 20, pas: 2, alesage: 10.4 } });
    expect(gear.size.x).toBeCloseTo(27.44, 1);
    expect(gear.rotation).toBeUndefined();

    const rod = editableShape(gen('8hxRPsH2Xbz', { diameter: 14, pitch: 2, segments: 30, rotations: 10, threadScale: 1 }), IDENTITY)!;
    // Maillage Tinkercad : z de −0,75 à 20,75.
    expect(rod).toMatchObject({ kind: 'filetagetc', size: { x: 14, y: 14, z: 21.5 }, position: { z: -0.75 }, parametres: { pas: 2, cotes: 30 } });
    expect(rod.parametres?.profondeur).toBeUndefined();

    // Tige écrasée de moitié en hauteur : pas divisé par deux, filet aussi profond (200 %).
    const squashed = editableShape(gen('6tHPPEXCqTB', { diameter: 12, pitch: 1.75, rotations: 8, segments: 18, threadScale: 1 }), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0.5, 0, 0, 0, 0, 1])!;
    expect(squashed.parametres).toMatchObject({ pas: 0.875, profondeur: 200 });

    expect(editableShape(gen('7nrhDsXHmig', { r: 10, res: 1 }), IDENTITY)).toMatchObject({ kind: 'sphere', size: { x: 20, y: 20, z: 20 }, position: { z: 0 } });
    expect(editableShape(gen('inconnu', {}), IDENTITY)).toBeNull();
  });
});

describe('groupes de la bibliothèque', () => {
  it('phrases du menu et de Maj+B', async () => {
    const { parse } = await import('../src/core/parser');
    expect(parse('groupe de formes suivant')).toMatchObject({ actions: [{ type: 'library', tab: 'suivant' }] });
    expect(parse('générateurs Tinkercad')).toMatchObject({ actions: [{ type: 'library', tab: 'tinkercad' }] });
    expect(parse('générateurs Babiole')).toMatchObject({ actions: [{ type: 'library', tab: 'babiole' }] });
    expect(parse('formes de base')).toMatchObject({ actions: [{ type: 'library', tab: 'formes' }] });
    expect(parse('toutes les formes')).toMatchObject({ actions: [{ type: 'library', tab: 'tout' }] });
  });
});
