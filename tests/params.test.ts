import { describe, expect, it } from 'vitest';
import { Editor } from '../src/core/editor';
import { parse } from '../src/core/parser';
import { customParams, paramValue } from '../src/core/shapeParams';

describe('propriétés des formes', () => {
  it('phrases', () => {
    expect(parse('propriétés')).toEqual({ ok: true, actions: [{ type: 'tool', tool: 'proprietes', toggle: true }] });
    expect(parse('propriété côtés moins 1')).toEqual({ ok: true, actions: [{ type: 'shapeParam', key: 'cotes', delta: -1 }] });
    expect(parse('propriété biseau 2,5')).toEqual({ ok: true, actions: [{ type: 'shapeParam', key: 'biseau', value: 2.5 }] });
    expect(parse('propriété couleur 2').ok).toBe(false);
  });

  it('valeurs par défaut et bornes selon la taille', () => {
    const cylinder = { kind: 'cylindre' as const, size: { x: 20, y: 20, z: 6 } };
    expect(paramValue(cylinder, 'cotes')).toBe(48);
    expect(paramValue({ ...cylinder, parametres: { biseau: 9 } }, 'biseau')).toBe(3);
    expect(customParams({ ...cylinder, parametres: { cotes: 48 } })).toBeUndefined();
    expect(customParams({ ...cylinder, parametres: { cotes: 6 } })).toEqual({ cotes: 6 });
  });

  it('règle les côtés d’un cylindre, ignore les autres formes, et annuler revient', () => {
    const editor = new Editor();
    editor.runText('cylindre');
    editor.runText('sphère');
    editor.runText('tout sélectionner');
    expect(editor.runText('propriété côtés 8').ok).toBe(true);
    expect(editor.doc.get(1)!.parametres).toEqual({ cotes: 8 });
    expect(editor.doc.get(2)!.parametres).toBeUndefined();
    editor.runText('propriété côtés moins 10');
    expect(editor.doc.get(1)!.parametres).toEqual({ cotes: 3 });
    editor.runText('annuler');
    editor.runText('annuler');
    expect(editor.doc.get(1)!.parametres).toBeUndefined();
    editor.runText('sélectionner 2');
    expect(editor.runText('propriété biseau 2').ok).toBe(false);
  });
});

describe('tore et répartition', () => {
  it('le tore a des côtés et des étapes réglables', async () => {
    const { paramsOf } = await import('../src/core/shapeParams');
    expect(paramsOf('tore').map((p) => p.key)).toEqual(['cotes', 'etapes', 'plat']);
  });
});

describe('boîte arrondie', () => {
  it('forme à part : la boîte classique garde ses propriétés Tinkercad', async () => {
    const { paramsOf } = await import('../src/core/shapeParams');
    expect(paramsOf('boite').map((p) => p.key)).toEqual(['rayon', 'etapes']);
    expect(paramsOf('boitearrondie').map((p) => p.key)).toEqual(['rayon', 'bords', 'etapes']);
  });

  it('se crée à la voix et règle ses bords séparément', async () => {
    const { Editor } = await import('../src/core/editor');
    const editor = new Editor();
    editor.runText('boîte-arrondie');
    expect(editor.doc.get(1)!.kind).toBe('boitearrondie');
    editor.runText('propriété bords 0');
    editor.runText('propriété rayon 6');
    expect(editor.doc.get(1)!.parametres).toEqual({ rayon: 6, bords: 0 });
  });
});
