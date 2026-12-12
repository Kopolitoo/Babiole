import { describe, expect, it } from 'vitest';
import { Editor } from '../src/core/editor';
import { editableShape } from '../src/core/tinkercadImport';
import { bananaOffset, bananaWidth, crownRadii, roundToothTip } from '../src/core/standards';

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

describe('tube cintré', () => {
  // Encombrements des maillages Tinkercad (x min, x max, y min, y max), mesurés.
  const MESURES: [Record<string, unknown>, number[]][] = [
    [{ height: 20, wall: 15, diameter: 72.286, angle: 90, leadIn: 0, leadOut: 20 }, [0, 76.14, 0, 56.14]],
    [{ outerShape: 'square.svg', height: 10, wall: 2, diameter: 10, angle: 90, leadIn: 8, leadOut: 10 }, [0, 25, -8, 15]],
    [{ height: 6, wall: 3, diameter: 8, angle: 180, leadIn: 1, leadOut: 15 }, [0, 20, -15, 10]],
    [{ height: 10, wall: 5, diameter: 20, angle: 90, leadIn: 49, leadOut: 9 }, [0, 29, -49, 20]],
    [{ height: 8, wall: 5, diameter: 6, angle: 90, leadIn: 0, leadOut: 0 }, [0, 11, 0, 11]],
  ];

  it('les tubes cintrés Tinkercad gardent leur encombrement et leur place', () => {
    for (const [params, [x0, x1, y0, y1]] of MESURES) {
      const tube = editableShape(gen('1nuPowLvX76', { outerShape: 'circle.svg', innerShape: 'circle.svg', ...params }), IDENTITY)!;
      expect(tube.kind).toBe('tubecintre');
      expect(tube.size.x).toBeCloseTo(x1 - x0, 2);
      expect(tube.size.y).toBeCloseTo(y1 - y0, 2);
      expect(tube.size.z).toBe(params.height);
      expect(tube.position.x).toBeCloseTo((x0 + x1) / 2, 2);
      expect(tube.position.y).toBeCloseTo((y0 + y1) / 2, 2);
      expect(tube.position.z).toBeCloseTo(0, 6);
    }
    const square = editableShape(gen('1nuPowLvX76', { outerShape: 'square.svg', height: 10, wall: 2, diameter: 10, angle: 90, leadIn: 8, leadOut: 10 }), IDENTITY)!;
    expect(square.parametres).toMatchObject({ exterieur: 1, courbure: 10, entree: 8, sortie: 10, epaisseur: 2, angle: 90 });
    expect(editableShape(gen('1nuPowLvX76', { outerShape: 'star.svg', height: 10 }), IDENTITY)).toBeNull();
  });

  it('la longueur et la largeur suivent les réglages', () => {
    const editor = new Editor();
    editor.runText('tube cintré');
    const shape = editor.doc.all()[0];
    expect(shape).toMatchObject({ kind: 'tubecintre', size: { x: 30, y: 30, z: 10 } });
    editor.runText('propriété sortie 25');
    expect(editor.doc.all()[0].size).toMatchObject({ x: 45, y: 30 });
    editor.runText('propriété angle 180');
    // Demi-tour : largeur = 2 × (10 + 10), longueur = 25 en dessous (sortie) + 20 au-dessus.
    expect(editor.doc.all()[0].size).toMatchObject({ x: 40, y: 45 });
  });
});

describe('tube conique et œuf', () => {
  it('tube conique : diameter2 en bas, diameter1 en haut, le plus grand donne la largeur', () => {
    const tube = editableShape(gen('l0yg0QmpwJs', { height: 15, diameter1: 5, diameter2: 8, thickness: 1.2, res: 3 }), IDENTITY)!;
    expect(tube).toMatchObject({ kind: 'tubeconique', size: { x: 8, y: 8, z: 15 }, position: { x: 0, y: 0, z: 0 }, parametres: { bas: 8, sommet: 5 } });
    const editor = new Editor();
    editor.runText('tube conique');
    expect(editor.doc.all()[0]).toMatchObject({ kind: 'tubeconique', size: { x: 10, y: 10, z: 20 } });
    editor.runText('propriété sommet 14');
    expect(editor.doc.all()[0].size).toMatchObject({ x: 14, y: 14 });
  });

  it('paraboloïde : étapes et côtés réglables', () => {
    const editor = new Editor();
    editor.runText('paraboloïde');
    editor.runText('propriété étapes 6');
    expect(editor.doc.all()[0].parametres).toMatchObject({ etapes: 6 });
  });

  it('œuf : paraboloïde de rayon r et de hauteur 2r', () => {
    expect(editableShape(gen('jPnUtdqHoWM', { r: 9, res: 50 }), IDENTITY)).toMatchObject({ kind: 'paraboloide', size: { x: 18, y: 18, z: 18 }, position: { z: 0 } });
  });
});

describe('hélice', () => {
  const CERCLE = { paths: [{ data: ['M', 0, 10, 'B', 5.52285, 10, 10, 5.52285, 10, 0, 'B', 10, -5.52285, 5.52285, -10, 0, -10, 'B', -5.52285, -10, -10, -5.52285, -10, 0, 'B', -10, 5.52285, -5.52285, 10, 0, 10], starts: [0, 3, 10, 17, 24] }] };

  it('les hélices Tinkercad gardent leur encombrement (maillage : x −9,516…11,5, y −10,512…8,521, z −1,5…11,5)', () => {
    const helix = editableShape(gen('0zmvt87nK8h', { sketch: CERCLE, n: 2, r1: 10, r2: 2, t: 5, d: 3 }), IDENTITY)!;
    expect(helix.kind).toBe('helice');
    expect(helix.size.x).toBeCloseTo(21.016, 1);
    expect(helix.size.y).toBeCloseTo(19.033, 1);
    expect(helix.size.z).toBeCloseTo(13, 3);
    expect(helix.position.x).toBeCloseTo(0.992, 1);
    expect(helix.position.y).toBeCloseTo(-0.996, 1);
    expect(helix.position.z).toBeCloseTo(-1.5, 3);
    expect(helix.parametres).toMatchObject({ tours: 2, rayonbas: 10, rayonhaut: 2, pas: 5, esquisse: 3 });
    // Cercle de rayon 10 mis à 3 mm de large.
    expect(helix.profil?.[0]).toMatchObject({ x: 0, y: 1.5, lisse: true });
  });

  it('la taille suit les réglages, la section redessinée garde sa taille', () => {
    const editor = new Editor();
    editor.runText('hélice');
    const shape = editor.doc.all()[0];
    expect(shape.kind).toBe('helice');
    expect(shape.size.z).toBeCloseTo(13, 3);
    editor.runText('propriété tours 4');
    expect(editor.doc.all()[0].size.z).toBeCloseTo(23, 3);
    // Section carrée de 4 mm : le diamètre de l'esquisse devient 4.
    editor.runText('profil -2 -2 2 -2 2 2 -2 2');
    const after = editor.doc.all()[0];
    expect(after.parametres?.esquisse).toBe(4);
    expect(after.size.z).toBeCloseTo(24, 3);
    editor.runText('annuler');
    expect(editor.doc.all()[0].size.z).toBeCloseTo(23, 3);
  });
});

describe('derniers générateurs Tinkercad', () => {
  it('anneau, engrenage droit, came, double cône et dôme deviennent des formes Babiole', () => {
    expect(editableShape(gen('j45mOqvd6j4', { r2: 43, step2: 64, r1: 3, step1: 64 }), IDENTITY)).toMatchObject({ kind: 'tore', size: { x: 86, y: 86, z: 6 }, position: { z: 0 }, parametres: { cotes: 64, etapes: 64 } });
    const gear = editableShape(gen('ccmirIlxE8s', { module: 1, nTeeth: 18, pitchAngle: 20 }), IDENTITY)!;
    expect(gear).toMatchObject({ kind: 'engrenage', size: { x: 20, y: 20, z: 20 }, parametres: { dents: 18, alesage: 0 } });
    // Un creux sur l'axe x, comme Tinkercad : demi-pas (10°) de rotation.
    expect(gear.rotation?.z).toBeCloseTo(10, 3);
    expect(editableShape(gen('ccmirIlxE8s', { module: 1.1, nTeeth: 18, pitchAngle: 20 }), IDENTITY)).toBeNull();
    // Came : maillage x −15…15, y −15…30, 20 de haut.
    const cam = editableShape(gen('b18gpbq5Llk', { r1: 15, r2: 10, length: 20 }), IDENTITY)!;
    expect(cam.kind).toBe('extrusion');
    expect(cam.size.x).toBeCloseTo(30, 0);
    expect(cam.size.y).toBeCloseTo(45, 0);
    expect(cam.position.y).toBeCloseTo(7.5, 1);
    expect(editableShape(gen('3nFea92ElrR', { numberOfPoints: 330, radius_a: 38, radius_b: 38, top_height: 38, bottom_height: -38 }), IDENTITY))
      .toMatchObject({ kind: 'pivot', size: { x: 76, y: 76, z: 76 }, position: { z: -38 } });
    expect(editableShape(gen('dcucndJwxZy', { module: 1, nTeeth: 18, pitchAngle: 20, Angle: 50, Height: 3 }), IDENTITY))
      .toMatchObject({ kind: 'engrenageconique', size: { x: 20, y: 20, z: 5 }, parametres: { dents: 18, angle: 50, module: 1, epaisseur: 3 } });
    expect(editableShape(gen('5w48mpyyUdO', { angle: 90, steps: 40, radius: 0.1, thickness: 20.7 }), IDENTITY)).toMatchObject({ kind: 'demisphere', size: { x: 20.9, y: 20.9, z: 10.45 } });
  });
});

describe('engrenage couronne et banane', () => {
  const pro = { height: 5, teeth: 33, toothbasewidth: 2, toothbaseheight: 1, toothcorewidth: 1, toothcoreheight: 2, toothtipwidth: 1, toothgapwidth: 1, bevelangle: 36, helicalangle: 5 };
  it('engrenage couronne : rayons et encombrement mesurés sur Tinkercad', () => {
    const g = { hauteur: 5, dents: 33, largeurBase: 2, hauteurBase: 1, largeurCorps: 1, hauteurCorps: 2, largeurSommet: 1, largeurEspace: 1, evasement: 36, helicoidal: 5 };
    expect(crownRadii(g).pied).toBeCloseTo(15.756, 3);
    expect(crownRadii(g).diametre / 2).toBeCloseTo(22.39, 2);
    expect(crownRadii({ ...g, evasement: 42 }).diametre / 2).toBeCloseTo(23.26, 2);
    expect(editableShape(gen('lneZSOzi63U', pro), IDENTITY)).toMatchObject({
      kind: 'engrenagecouronne', size: { x: 44.778, y: 44.778, z: 5 }, position: { z: 0 },
      parametres: { dents: 33, evasement: 36, helicoidal: 5, largeurbase: 2, hauteurcorps: 2 },
    });
    expect(editableShape(gen('lneZSOzi63U', { ...pro, teeth: 2 }), IDENTITY)).toBeNull();
  });
  it('banane : axe décalé en 1 − cos, 40 × 13,5 × 10 pour curve −1,494', () => {
    expect(bananaOffset(-85.6, 0)).toBe(0);
    expect(bananaOffset(-85.6, 20)).toBeCloseTo(7.47, 2);
    expect(bananaOffset(-85.6, 10)).toBeCloseTo(2.188, 2);
    expect(bananaWidth(-85.6).largeur).toBeCloseTo(13.494, 1);
    const b = editableShape(gen('2OyI3SNMnda', { curve: -1.494252873563, lod: 3 }), IDENTITY)!;
    expect(b).toMatchObject({ kind: 'banane', size: { x: 40, z: 10 }, parametres: { courbure: -86, etapes: 48 } });
    expect(b.size.y).toBeCloseTo(13.5, 1);
  });
  it('phrases', async () => {
    const { parse } = await import('../src/core/parser');
    expect(JSON.stringify(parse('engrenage couronne'))).toContain('engrenagecouronne');
    expect(JSON.stringify(parse('banane'))).toContain('banane');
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
