import { describe, expect, it } from 'vitest';
import { decodeStl, encodeStl, fileName } from '../src/core/stl';
import { Editor } from '../src/core/editor';

describe('export STL', () => {
  it('écrit un STL binaire relisible, normale comprise', () => {
    const tri = new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0]);
    const bytes = encodeStl(tri, 'Essai');
    expect(bytes.length).toBe(84 + 50);
    const { count, vertices } = decodeStl(bytes);
    expect(count).toBe(1);
    expect([...vertices]).toEqual([...tri]);
    const view = new DataView(bytes.buffer);
    expect(view.getFloat32(84 + 8, true)).toBe(1); // normale z
  });

  it('nom de fichier sans caractères interdits', () => {
    expect(fileName('Support: téléphone/v2', 'stl')).toBe('Support téléphone v2.stl');
    expect(fileName('  ', 'stl')).toBe('Design sans nom.stl');
  });

  it('exporte la sélection, sinon toute la scène, sans les perçages ni les formes masquées', () => {
    const editor = new Editor();
    const asked: number[][] = [];
    const files: { name: string; size: number }[] = [];
    editor.camera = {
      setView() {}, zoom() {}, projection: 'perspective', setProjection() {},
      triangles(ids) { asked.push(ids); return new Float32Array(9 * ids.length); },
    };
    editor.files = { download: (name, data) => files.push({ name, size: data.length }) };
    editor.runText('cube');
    editor.runText('cylindre');
    editor.runText('sphère');
    editor.runText('perçage');
    editor.runText('aucun');
    expect(editor.runText('exporter').ok).toBe(true);
    expect(asked.at(-1)).toEqual([1, 2]);
    expect(files.at(-1)).toEqual({ name: 'Design sans nom.stl', size: 84 + 100 });
    editor.runText('sélectionner 2');
    editor.runText('exporter');
    expect(asked.at(-1)).toEqual([2]);
  });
});
