import { describe, expect, it } from 'vitest';
import { parse, type Action } from '../src/core/parser';
import { buildItems, csgTree, findDesign, generatorsUsed, multiply, IDENTITY, type TcDesignFile, type TcEditor3D } from '../src/core/tinkercad';
import { TinkercadViewer, type TinkercadDisplay } from '../src/core/tinkercadViewer';

const translate = (x: number, y: number, z: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];

/** Un groupe (trou) contenant une boîte, plus un cylindre seul et un fichier importé. */
const editor3d: TcEditor3D = {
  rootNode: { matrix: IDENTITY, children: { g: { $idref: 'g' }, c: { $idref: 'c' }, i: { $idref: 'i' } } },
  nodes: {
    g: { $id: 'g', dataType: 'csg', matrix: translate(10, 0, 0), children: { b: { $idref: 'b' } }, params: { groupType: 1 }, tags: { volumePolarity: -1, renderingMaterial: { color: 0xff0000 } } },
    b: { $id: 'b', dataType: 'preset', matrix: translate(0, 5, 0), params: { id: 'box', width: 20, depth: 20, height: 20 }, tags: { volumePolarity: 1, renderingMaterial: { color: 0x00ff00 } } },
    c: { $id: 'c', dataType: 'preset', matrix: IDENTITY, params: { id: 'cylinder', radiusBottom: 10, height: 20 }, tags: { volumePolarity: 1, renderingMaterial: { color: 0x0000ff } } },
    i: { $id: 'i', dataType: 'import', matrix: IDENTITY, params: { id: 'abc', fileName: 'vis.stl' }, tags: { volumePolarity: 1 } },
  },
};

const design: TcDesignFile = { id: 'd1', titre: 'Essai', editor3d, formes: { g: 'm1', i: 'm2' }, maillages: { m1: '', m2: '' } };

describe('multiply', () => {
  it('compose deux translations', () => {
    expect(multiply(translate(1, 2, 3), translate(10, 20, 30)).slice(12, 15)).toEqual([11, 22, 33]);
  });
  it('laisse une matrice inchangée avec l’identité', () => {
    const m = translate(4, 5, 6);
    expect(multiply(IDENTITY, m)).toEqual(m);
  });
});

describe('buildItems', () => {
  it('mode final : maillage final pour les objets de premier niveau qui en ont un', () => {
    const items = buildItems(design, 'final');
    expect(items.map((i) => [i.nodeId, i.source.type])).toEqual([['g', 'mesh'], ['c', 'preset'], ['i', 'mesh']]);
    expect(items[0].hole).toBe(true);
    expect(items[0].color).toBe('#ff0000');
  });
  it('mode pièces : détaille les groupes, avec la position cumulée et le trou hérité', () => {
    const items = buildItems(design, 'pieces');
    const box = items.find((i) => i.nodeId === 'b')!;
    expect(box.source).toMatchObject({ type: 'preset', id: 'box' });
    expect(box.matrix.slice(12, 15)).toEqual([10, 5, 0]);
    expect(box.hole).toBe(true);
    expect(items.map((i) => i.nodeId)).toEqual(['b', 'c', 'i']);
  });
  it('demande le calcul d’un groupe sans résultat Tinkercad, ou de tous en mode calculé', () => {
    expect(buildItems({ editor3d, formes: {} }, 'final')[0].source.type).toBe('csg');
    expect(buildItems(design, 'calcule')[0].source.type).toBe('csg');
    expect(buildItems(design, 'calcule')[2].source.type).toBe('mesh');
  });
  it('signale une forme sans géométrie connue', () => {
    const items = buildItems({ editor3d, formes: {} }, 'pieces');
    expect(items.find((i) => i.nodeId === 'i')!.source.type).toBe('missing');
  });
});

describe('csgTree', () => {
  it('garde les matrices locales et la polarité propre à chaque nœud', () => {
    const tree = csgTree(design, 'g')!;
    expect(tree.hole).toBe(true);
    expect(tree.matrix.slice(12, 15)).toEqual([10, 0, 0]);
    expect(tree.children).toHaveLength(1);
    expect(tree.children[0]).toMatchObject({ nodeId: 'b', hole: false, source: { type: 'preset', id: 'box' } });
  });
});

describe('generatorsUsed', () => {
  it('compte les formes et ignore les groupes', () => {
    expect(generatorsUsed(editor3d).map((g) => `${g.nom}:${g.nombre}`)).toEqual(['boîte:1', 'cylindre:1', 'fichier importé:1']);
  });
});

describe('findDesign', () => {
  const index = [{ titre: 'Boîte à bruit' }, { titre: 'Copy of Boîte à bruit' }, { titre: 'Le pommeau de vitesse' }];
  it('par numéro', () => {
    expect(findDesign(index, '3')).toBe(2);
    expect(findDesign(index, '9')).toBe(-1);
  });
  it('par nom dicté, sans accents ni ordre', () => {
    expect(findDesign(index, 'boite a bruit')).toBe(0);
    expect(findDesign(index, 'copy boite')).toBe(1);
    expect(findDesign(index, 'pommeau')).toBe(2);
    expect(findDesign(index, 'girafe')).toBe(-1);
  });
});

describe('commandes Tinkercad', () => {
  const one = (text: string): Action => {
    const r = parse(text);
    if (!r.ok) throw new Error(r.error);
    return r.actions[0];
  };
  it('reconnaît les phrases de la visionneuse', () => {
    expect(one('Ouvrir Tinkercad')).toEqual({ type: 'tinkercad', op: { kind: 'open' } });
    expect(one('design douze')).toEqual({ type: 'tinkercad', op: { kind: 'show', query: '12' } });
    expect(one('Design Boîte à bruit.')).toEqual({ type: 'tinkercad', op: { kind: 'show', query: 'boite a bruit' } });
    expect(one('suivant')).toEqual({ type: 'tinkercad', op: { kind: 'next' } });
    expect(one('design précédent')).toEqual({ type: 'tinkercad', op: { kind: 'previous' } });
    expect(one('mode pièces')).toEqual({ type: 'tinkercad', op: { kind: 'mode', mode: 'pieces' } });
    expect(one('mode final')).toEqual({ type: 'tinkercad', op: { kind: 'mode', mode: 'final' } });
    expect(one('mode calculé')).toEqual({ type: 'tinkercad', op: { kind: 'mode', mode: 'calcule' } });
    expect(one('liste')).toEqual({ type: 'tinkercad', op: { kind: 'list' } });
    expect(one('fermer tinkercad')).toEqual({ type: 'tinkercad', op: { kind: 'close' } });
  });
  it('ne casse pas les commandes existantes', () => {
    expect(one('avant 5')).toEqual({ type: 'move', axis: 'y', amount: -5 });
    expect(one('retour')).toEqual({ type: 'undo' });
  });
});

describe('TinkercadViewer', () => {
  function setup() {
    const calls: string[] = [];
    const display: TinkercadDisplay = {
      show: (d, mode) => calls.push(`show ${d.id} ${mode}`),
      hide: () => calls.push('hide'),
      requestLibrary: () => calls.push('picker'),
      showList: (v) => calls.push(`list ${v}`),
      notify: (f) => calls.push(`notify ${f.ok}`),
      changed: () => undefined,
    };
    const viewer = new TinkercadViewer(display);
    const index = [
      { id: 'a', titre: 'Alpha', fichier: 'a', nbNoeuds: 1 },
      { id: 'b', titre: 'Bêta', fichier: 'b', nbNoeuds: 1 },
    ];
    viewer.setLibrary({ index, load: async (e) => ({ ...design, id: e.id, titre: e.titre }) });
    calls.length = 0;
    return { viewer, calls };
  }

  it('refuse de naviguer sans bibliothèque', () => {
    const viewer = new TinkercadViewer({ show() {}, hide() {}, requestLibrary() {}, showList() {}, notify() {}, changed() {} });
    expect(viewer.run({ kind: 'next' }).ok).toBe(false);
  });

  it('charge, navigue en boucle et change de mode', async () => {
    const { viewer, calls } = setup();
    expect(viewer.run({ kind: 'show', query: 'beta' }).ok).toBe(true);
    await Promise.resolve();
    await Promise.resolve();
    expect(calls).toContain('show b final');
    viewer.run({ kind: 'next' });
    expect(viewer.position).toBe(0);
    viewer.run({ kind: 'mode', mode: 'pieces' });
    expect(viewer.mode).toBe('pieces');
    expect(viewer.run({ kind: 'close' }).ok).toBe(true);
    expect(calls).toContain('hide');
  });
});
