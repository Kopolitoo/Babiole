import { describe, expect, it } from 'vitest';
import { encodeStl } from '../src/core/stl';
import { encodeObj, meshShape, parseObj, parseStl } from '../src/core/meshFiles';
import { decodePositions } from '../src/core/meshData';
import { Editor } from '../src/core/editor';
import { MemoryDesignStore } from '../src/core/designs';

// Tétraèdre de 10 mm, posé à x = 100.
const TETRA = new Float32Array([
  100, 0, 0, 110, 0, 0, 100, 10, 0,
  100, 0, 0, 100, 0, 10, 110, 0, 0,
  100, 0, 0, 100, 10, 0, 100, 0, 10,
  110, 0, 0, 100, 0, 10, 100, 10, 0,
]);

describe('fichiers STL et OBJ', () => {
  it('relit un STL binaire et un STL texte', () => {
    expect([...parseStl(encodeStl(TETRA))]).toEqual([...TETRA]);
    const ascii = `solid essai\n facet normal 0 0 1\n  outer loop\n   vertex 0 0 0\n   vertex 1e1 0 0\n   vertex 0 10 0\n  endloop\n endfacet\nendsolid essai\n`;
    expect([...parseStl(new TextEncoder().encode(ascii))]).toEqual([0, 0, 0, 10, 0, 0, 0, 10, 0]);
    expect(() => parseStl(new TextEncoder().encode('rien'))).toThrow();
  });

  it('OBJ : écrit en fusionnant les sommets, relit les polygones et les indices négatifs', () => {
    const text = encodeObj(TETRA);
    expect(text.split('\n').filter((l) => l.startsWith('v ')).length).toBe(4);
    expect([...parseObj(text)]).toEqual([...TETRA]);
    const quad = parseObj('v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nf 1/1/1 2/2/2 3/3/3 4/4/4\nf -4 -3 -2\n');
    expect(quad.length).toBe(27);
  });

  it('ramène le maillage à la boîte unitaire, avec ses dimensions', () => {
    const shape = meshShape(TETRA, 'piece.stl');
    expect(shape.size).toEqual({ x: 10, y: 10, z: 10 });
    expect(shape.nom).toBe('piece');
    const unit = decodePositions(shape.maillage!);
    expect(Math.min(...unit)).toBeCloseTo(-0.5);
    expect(Math.max(...unit)).toBeCloseTo(0.5);
  });
});

describe('import et export dans l’éditeur', () => {
  it('importe un STL à côté des formes ; « annuler » le retire', () => {
    const editor = new Editor();
    editor.runText('cube');
    const feedback = editor.importFile('piece.stl', encodeStl(TETRA));
    expect(feedback.ok).toBe(true);
    const shapes = editor.doc.all();
    expect(shapes).toHaveLength(2);
    const imported = shapes[1];
    expect(imported.kind).toBe('maillage');
    expect(imported.position.z).toBe(0);
    expect(imported.position.x - imported.size.x / 2).toBeGreaterThan(shapes[0].position.x + shapes[0].size.x / 2);
    expect(editor.selectedIds()).toEqual([imported.id]);
    editor.runText('annuler');
    expect(editor.doc.all()).toHaveLength(1);
    expect(editor.importFile('rien.obj', new TextEncoder().encode('# vide')).ok).toBe(false);
  });

  it('exporte en OBJ et en fichier .babiole, puis rouvre le design', () => {
    const editor = new Editor();
    editor.store = new MemoryDesignStore();
    const files: { name: string; data: Uint8Array }[] = [];
    editor.camera = {
      setView() {}, zoom() {}, projection: 'perspective', setProjection() {},
      triangles: () => TETRA,
    };
    editor.files = { download: (name, data) => files.push({ name, data }), preview: () => 'data:image/png;base64,AAAA' };
    editor.runText('cube puis cylindre puis droite 30 puis couleur bleu');
    editor.runText('renommer Support');
    expect(editor.runText('exporter obj').message).toContain('Export OBJ');
    expect(files[0].name).toBe('Support.obj');
    expect(new TextDecoder().decode(files[0].data)).toContain('f 1 2 3');
    expect(editor.runText('exporter babiole').ok).toBe(true);
    expect(files[1].name).toBe('Support.babiole');
    // L'aperçu en tête du fichier, là où la vignette de l'Explorateur le cherche.
    expect(new TextDecoder().decode(files[1].data)).toMatch(/^\{"format":"babiole-design","version":1,"apercu":"data:image\/png;base64,AAAA"/);
    const before = editor.doc.all().map(({ id: _id, ...rest }) => rest);
    editor.autoSave = true;
    // Ouvert sur un autre Babiole (rien dans « Mes designs ») : il devient un design.
    const other = new Editor();
    other.store = new MemoryDesignStore();
    expect(other.importFile('Support.babiole', files[1].data).ok).toBe(true);
    expect(other.current?.nom).toBe('Support');
    expect(other.doc.all().map(({ id: _id, ...rest }) => rest)).toEqual(before);
    expect(other.store.list()).toHaveLength(1);
    // Rouvert ici, où il est déjà enregistré : pas de doublon.
    editor.runText('nouveau design');
    expect(editor.store!.list()).toHaveLength(1);
    expect(editor.importFile('Support.babiole', files[1].data).message).toContain('ouvert');
    expect(editor.current?.nom).toBe('Support');
    expect(editor.doc.all().map(({ id: _id, ...rest }) => rest)).toEqual(before);
    expect(editor.store!.list()).toHaveLength(1);
    expect(editor.importFile('faux.babiole', new TextEncoder().encode('{"a":1}')).ok).toBe(false);
  });
});
