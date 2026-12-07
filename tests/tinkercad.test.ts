import { describe, expect, it } from 'vitest';
import { parse, type Action } from '../src/core/parser';
import { buildItems, csgTree, findDesign, generatorsUsed, multiply, IDENTITY, type TcDesignFile, type TcEditor3D } from '../src/core/tinkercad';
import { convertNode, editableShape } from '../src/core/tinkercadImport';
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
    expect(one('importer tinkercad')).toEqual({ type: 'tinkercad', op: { kind: 'open', folder: true } });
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
      select: () => ({ ok: true, message: '' }),
      copySelection: () => ({ ok: false, message: '' }),
      convert: async () => [],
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
    const viewer = new TinkercadViewer({ show() {}, hide() {}, requestLibrary() {}, showList() {}, notify() {}, changed() {}, select: () => ({ ok: true, message: '' }), copySelection: () => ({ ok: false, message: '' }), convert: async () => [] });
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

describe('editableShape', () => {
  // Repère Tinkercad : y local vers le haut ; la matrice de nœud le couche vers z.
  const upright = (sx: number, sy: number, sz: number, tx: number, ty: number, tz: number) => [sx, 0, 0, 0, 0, 0, sy, 0, 0, -sz, 0, 0, tx, ty, tz, 1];

  it('convertit une boîte posée droite, agrandie et déplacée', () => {
    const node = { $id: 'a', dataType: 'preset', params: { id: 'box', width: 20, height: 10, depth: 30 }, tags: { renderingMaterial: { color: 0xff0000 } } };
    expect(editableShape(node, upright(2, 1, 1, 5, -3, 4))).toEqual({
      kind: 'boite',
      size: { x: 40, y: 30, z: 10 },
      position: { x: 5, y: -3, z: 4 },
      color: '#ff0000',
      hole: false,
    });
  });

  it('garde les trous et refuse les formes tournées ou inconnues', () => {
    const hole = { $id: 'h', dataType: 'preset', params: { id: 'cylinder', radiusBottom: 5, height: 8 }, tags: { volumePolarity: -1 } };
    expect(editableShape(hole, upright(1, 1, 1, 0, 0, 0))).toMatchObject({ kind: 'cylindre', size: { x: 10, y: 10, z: 8 }, hole: true });
    const c = Math.SQRT1_2;
    const turned = [c, c, 0, 0, 0, 0, 1, 0, c, -c, 0, 0, 0, 0, 0, 1];
    // Un cylindre tourné autour de la verticale reste un cylindre.
    expect(editableShape(hole, turned)).toMatchObject({ kind: 'cylindre', size: { x: 10, y: 10, z: 8 } });
    // Une boîte tournée garde sa rotation (45° autour de la verticale).
    const box = { $id: 'b', dataType: 'preset', params: { id: 'box' } };
    expect(editableShape(box, turned)).toMatchObject({ kind: 'boite', size: { x: 20, y: 20, z: 20 }, rotation: { x: 0, y: 0, z: 45 } });
    // Un miroir sur une forme symétrique ne change rien ; un cisaillement est refusé.
    expect(editableShape(box, upright(-1, 1, 1, 0, 0, 0))).toMatchObject({ kind: 'boite', size: { x: 20, y: 20, z: 20 } });
    expect(editableShape(box, upright(-1, 1, 1, 0, 0, 0))?.rotation).toBeUndefined();
    expect(editableShape(box, [1, 0, 0, 0, 0.5, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1])).toBeNull();
    // Un toit couché sur le côté (90° autour de x) : centre conservé.
    const roof = { $id: 'r', dataType: 'preset', params: { id: 'roof' } };
    const lying = editableShape(roof, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    expect(lying).toMatchObject({ kind: 'toit', size: { x: 20, y: 20, z: 10 }, rotation: { x: -90, y: 0, z: 0 } });
    expect(lying!.position).toEqual({ x: 0, y: 5, z: 5 });
    expect(editableShape({ $id: 't', dataType: 'preset', params: { id: 'text' } }, upright(1, 1, 1, 0, 0, 0))).toBeNull();
    expect(editableShape({ $id: 'g', dataType: 'csg' }, upright(1, 1, 1, 0, 0, 0))).toBeNull();
  });
});

describe('convertNode', () => {
  const upright = [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1];
  const moved = (x: number) => [...upright.slice(0, 12), x, 0, 0, 1];
  const ident = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const box = (id: string, x: number, hole = false) => ({
    $id: id, dataType: 'preset', matrix: moved(x), params: { id: 'box' },
    tags: { renderingMaterial: { color: 0x00ff00 }, ...(hole ? { volumePolarity: -1 } : {}) },
  });
  const group = (kids: string[], tags: Record<string, unknown> = {}) => ({
    $id: 'g', dataType: 'csg', matrix: [...ident.slice(0, 12), 100, 0, 0, 1],
    children: Object.fromEntries(kids.map((k, i) => [String(i), { $idref: k }])), tags,
  });

  it('garde les groupes, perçages compris, avec les matrices reportées sur les enfants', () => {
    const nodes = { a: box('a', 0), h: box('h', 5, true), g: group(['a', 'h'], { isMulticolor: false, renderingMaterial: { color: 0xff0000 }, label: 'Pied' }) };
    const shape = convertNode({ nodes }, 'g', nodes.g.matrix);
    expect(shape).toMatchObject({ kind: 'groupe', nom: 'Pied', color: '#ff0000', multicolore: false, hole: false });
    expect(shape!.enfants!.map((s) => [s.kind, s.position.x, s.hole])).toEqual([['boite', 100, false], ['boite', 105, true]]);
    expect(shape!.cadre).toEqual({ position: { x: 102.5, y: 0, z: 0 }, size: { x: 25, y: 20, z: 20 } });
  });

  it('cuit un maillage connu, refuse une forme inconnue sans maillage', () => {
    const text = { $id: 't', dataType: 'preset', params: { id: 'text' } };
    expect(convertNode({ nodes: { t: text } }, 't', upright)).toBeNull();
    const triangle = new Float32Array([0, 0, 0, 10, 0, 0, 0, 5, 0]);
    const shape = convertNode({ nodes: { t: text }, positionsOf: () => triangle }, 't', upright);
    expect(shape).toMatchObject({ kind: 'maillage', size: { x: 10, y: 0.001, z: 5 }, position: { x: 5, y: 0, z: 0 } });
  });
});
