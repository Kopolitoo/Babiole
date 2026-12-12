/**
 * Conversion d'une forme Tinkercad en forme Babiole modifiable, quand c'est possible :
 * forme de base connue (avec ses propriétés : côtés, biseau, arrondi, rayons…), agrandie,
 * déplacée et tournée (sans déformation de travers).
 * Le reste (anciens générateurs, fichiers importés…) devient un objet importé
 * (maillage), calculé par la vue.
 */
import type { Shape, ShapeInit, ShapeKind, Vec3 } from './document';
import { eulerFromMatrix, isRotated } from './rotation';
import { normalizeSketch, profileBounds, profileProblem, sampleProfile, sketchProblem, type Point2 } from './profile';
import { shapeSpec } from './shapes';
import type { ParamKey } from './shapeParams';
import { decodePositions, encodePositions } from './meshData';
import { IDENTITY, multiply, type Mat4, type TcDesignFile, type TcNode } from './tinkercad';
import { boundsOf } from './transform';
import { policeOf, textAdvance, textBounds } from './text';
import { BANANA_LENGTH, BANANA_THICKNESS, GEAR_MODULES, bananaWidth, crownRadii, gearOuterDiameter, roundToothTip } from './standards';
import { tubeFootprint, tubeSectionOf } from './tubeCintre';
import { helixBox, helixSection, helixSketchPoints } from './helix';

const num = (params: Record<string, unknown>, key: string, fallback: number): number => {
  const v = typeof params[key] === 'string' ? Number(params[key]) : params[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
};

type Box3 = { min: [number, number, number]; max: [number, number, number] };

/** Encombrement local (repère Tinkercad : y vers le haut) d'une forme centrée en x et z, base en y = 0. */
const centered = (x: number, y: number, z: number): Box3 => ({ min: [-x / 2, 0, -z / 2], max: [x / 2, y, z / 2] });

const close = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));

/**
 * Forme Babiole équivalente à une forme de base Tinkercad :
 * - `box` : encombrement local exact (celui de la géométrie que Babiole met à l'échelle) ;
 * - `counts` : propriétés sans unité (côtés, étapes, segments), reprises telles quelles ;
 * - `lengths` : propriétés en mm du repère local (biseau, rayons…), mises à l'échelle de la forme.
 */
interface LocalShape {
  kind: ShapeKind;
  box: Box3;
  counts?: Partial<Record<ParamKey, number>>;
  lengths?: Partial<Record<ParamKey, number>>;
  /** Esquisse d'une extrusion ou d'un pivot (mm, déjà à la place voulue par Babiole). */
  profil?: Point2[];
  /** Lettres d'un texte. */
  texte?: string;
  /** Ancien générateur : maillage en Z vers le haut (et non Y comme les formes de base). */
  zUp?: boolean;
  /** Propriétés en mm reprises sans mise à l'échelle (la forme est étirée à sa taille). */
  raw?: Partial<Record<ParamKey, number>>;
  /** Ancien générateur : quart de tour… autour de son axe vertical (radians) pour caler la forme Babiole. */
  turn?: number;
}

/**
 * Anciens générateurs de Tinkercad (« legacy-shapegenerator ») que Babiole sait refaire, par
 * identifiant de module : engrenage à dents rondes, tiges filetées, sphère. L'encombrement est
 * donné dans le repère des formes de base (y vers le haut), voir `zUp`.
 */
function generatorShape(node: TcNode, positions?: () => Float32Array | null): LocalShape | null {
  const geom = (node.params?.geom ?? {}) as { pluginId?: unknown; params?: Record<string, unknown> };
  const params = geom.params ?? {};
  switch (String(geom.pluginId ?? '')) {
    case 'bBdT0Osw6nY': {
      const pitch = num(params, 'pitch', 2), teeth = Math.round(num(params, 'teeth', 20)), clr = num(params, 'clr', 0.01);
      const h = num(params, 'ht', 20), hole = num(params, 'holeD', 0);
      if (pitch <= 0 || teeth < 4 || h <= 0) return null;
      const r = roundToothTip(pitch, teeth, clr);
      return {
        kind: 'engrenagetc',
        box: { min: [-r, 0, -r], max: [r, h, r] },
        counts: { dents: teeth },
        lengths: { pas: pitch, jeu: clr, ...(hole > 0.1 ? { alesage: hole } : {}) },
        zUp: true,
      };
    }
    case '8hxRPsH2Xbz':
    case '6tHPPEXCqTB': {
      const d = num(params, 'diameter', 10), pitch = num(params, 'pitch', 2), turns = num(params, 'rotations', 5);
      if (d <= 0 || pitch <= 0 || turns <= 0) return null;
      // Profondeur en % de 0,866 × pas (corrigée dans editableShape si la forme est étirée).
      const depth = Math.round(num(params, 'threadScale', 1) * 100);
      return {
        kind: 'filetagetc',
        // Le filet déborde de 3/8 de pas sous la première crête et au-dessus de la dernière.
        box: { min: [-d / 2, (-3 * pitch) / 8, -d / 2], max: [d / 2, turns * pitch + (3 * pitch) / 8, d / 2] },
        counts: { cotes: Math.min(240, Math.max(8, Math.round(num(params, 'segments', 30)))), profondeur: depth },
        lengths: { pas: pitch },
        zUp: true,
      };
    }
    case '1nuPowLvX76': {
      // Tube cintré : section « height », coude de diamètre intérieur « diameter ».
      const h = num(params, 'height', 10), bend = num(params, 'diameter', 20), angle = num(params, 'angle', 90);
      const leadIn = num(params, 'leadIn', 0), leadOut = num(params, 'leadOut', 0), wall = num(params, 'wall', 2);
      const outer = tubeSectionOf(params.outerShape), inner = tubeSectionOf(params.innerShape);
      if (h <= 0 || bend < 0 || angle < 1 || angle > 180 || leadIn < 0 || leadOut < 0 || outer === null || inner === null) return null;
      const box = tubeFootprint({ hauteur: h, courbure: bend, angle, entree: leadIn, sortie: leadOut });
      return {
        kind: 'tubecintre',
        // Repère y vers le haut : la hauteur du maillage (z) devient y, et son y devient −z.
        box: { min: [box.minX, 0, -box.maxY], max: [box.maxX, h, -box.minY] },
        counts: { angle: Math.round(angle), ...(outer ? { exterieur: outer } : {}), ...(inner ? { interieur: inner } : {}) },
        lengths: { courbure: bend, entree: leadIn, sortie: leadOut, epaisseur: Math.min(wall, h / 2) },
        zUp: true,
      };
    }
    case '0zmvt87nK8h':
    case 'hkItnwQsNLU': {
      // Hélice (et corne en spirale, dont la section finit à l'échelle « tip ») : esquisse
      // (section) mise à la largeur d, balayée en hélice (voir helix.ts).
      const pointe = Math.round(num(params, 'tip', 1) * 100);
      if (pointe < 0 || pointe > 400) return null;
      const tours = num(params, 'n', 2), r1 = num(params, 'r1', 10), r2 = num(params, 'r2', 2), pas = num(params, 't', 5), d = num(params, 'd', 3);
      if (tours < 1 || Math.round(tours) !== tours || r1 < 0 || r2 < 0 || pas < 0 || d <= 0) return null;
      const raw = helixSketchPoints(params.sketch, 1);
      if (!raw || profileProblem(raw, 12)) return null;
      const { min, max } = profileBounds(sampleProfile(raw, 12));
      const profil = helixSketchPoints(params.sketch, d / Math.max(1e-6, max.x - min.x));
      if (!profil) return null;
      const helix = { tours, rayonBas: r1, rayonHaut: r2, pas, esquisse: d, pointe: pointe / 100 };
      const box = helixBox(helix, helixSection(profil, d, 12));
      return {
        kind: 'helice',
        // Repère y vers le haut : z du maillage → y, y du maillage → −z.
        box: { min: [box.min[0], box.min[2], -box.max[1]], max: [box.max[0], box.max[2], -box.min[1]] },
        counts: { tours, ...(pointe !== 100 ? { pointe } : {}) },
        lengths: { rayonbas: r1, rayonhaut: r2, pas, esquisse: d },
        profil,
        zUp: true,
      };
    }
    case '5w48mpyyUdO': {
      // Dôme : demi-sphère de rayon thickness / 2 + radius (seul l'angle de 90° est repris).
      const r = num(params, 'thickness', 20) / 2 + num(params, 'radius', 0);
      if (num(params, 'angle', 90) !== 90 || r <= 0) return null;
      return { kind: 'demisphere', box: centered(2 * r, r, 2 * r), zUp: true };
    }
    case 'dcucndJwxZy': {
      // Engrenage conique : refait en approché ; il garde l'encombrement du maillage Tinkercad
      // quand on l'a (sinon diamètre de tête et 5 mm de haut).
      const module = num(params, 'module', 1), teeth = Math.round(num(params, 'nTeeth', 18));
      const pression = Math.round(num(params, 'pitchAngle', 20)), angle = Math.round(num(params, 'Angle', 50)), width = num(params, 'Height', 3);
      if (module <= 0 || teeth < 6 || teeth > 150 || pression < 10 || pression > 30 || angle < 5 || angle > 85 || width < 0) return null;
      const mesh = positions?.();
      let box: Box3 = centered(module * (teeth + 2), 5, module * (teeth + 2));
      if (mesh && mesh.length >= 9) {
        const b = boundsOf3(mesh);
        // Maillage en z vers le haut → repère y vers le haut ; la forme Babiole est tournée d'un
        // demi-pas (voir turn) : ses longueur et largeur sont celles du maillage échangées.
        box = { min: [b.min[1], b.min[2], b.min[0]], max: [b.max[1], b.max[2], b.max[0]] };
      }
      return { kind: 'engrenageconique', box, counts: { dents: teeth, pression, angle }, lengths: { module, epaisseur: width }, zUp: true, turn: Math.PI / teeth };
    }
    case 'lneZSOzi63U': {
      // Engrenage couronne (« ProGear ») : boîte d'après ses réglages (voir crownRadii).
      const g = {
        hauteur: num(params, 'height', 5), dents: Math.round(num(params, 'teeth', 33)),
        largeurBase: num(params, 'toothbasewidth', 2), hauteurBase: num(params, 'toothbaseheight', 1),
        largeurCorps: num(params, 'toothcorewidth', 1), hauteurCorps: num(params, 'toothcoreheight', 2),
        largeurSommet: num(params, 'toothtipwidth', 1), largeurEspace: num(params, 'toothgapwidth', 1),
        evasement: Math.round(num(params, 'bevelangle', 0)), helicoidal: Math.round(num(params, 'helicalangle', 0)),
      };
      if (g.hauteur <= 0 || g.dents < 6 || g.dents > 200 || g.largeurBase <= 0 || g.largeurCorps <= 0 || g.largeurSommet < 0 || g.largeurEspace < 0
        || g.hauteurBase < 0 || g.hauteurCorps < 0 || g.evasement < 0 || g.evasement > 80 || Math.abs(g.helicoidal) > 60) return null;
      const d = crownRadii(g).diametre;
      return {
        kind: 'engrenagecouronne',
        box: centered(d, g.hauteur, d),
        counts: { dents: g.dents, evasement: g.evasement, helicoidal: g.helicoidal },
        // Réglages en mm gardés tels quels : la forme est ensuite étirée comme dans Tinkercad.
        raw: { hauteur: g.hauteur, largeurbase: g.largeurBase, hauteurbase: g.hauteurBase, largeurcorps: g.largeurCorps, hauteurcorps: g.hauteurCorps, largeursommet: g.largeurSommet, largeurespace: g.largeurEspace },
        zUp: true,
      };
    }
    case '2OyI3SNMnda': {
      // Banane : ellipsoïde 40 × 10 × 10 courbé ; « curve » est l'angle de l'arc en radians.
      const courbure = Math.round((num(params, 'curve', -1.5) * 180) / Math.PI);
      if (Math.abs(courbure) > 180) return null;
      const { largeur } = bananaWidth(courbure);
      return {
        kind: 'banane',
        box: { min: [-BANANA_LENGTH / 2, 0, -largeur / 2], max: [BANANA_LENGTH / 2, BANANA_THICKNESS, largeur / 2] },
        counts: { courbure, etapes: Math.min(64, Math.max(6, 6 * 2 ** Math.round(num(params, 'lod', 2)))) },
        zUp: true,
      };
    }
    case 'j45mOqvd6j4': {
      // Anneau fin : un tore de rayon extérieur r2 et de tube r1.
      const r2 = num(params, 'r2', 70), r1 = num(params, 'r1', 3);
      if (r1 <= 0 || r2 <= r1) return null;
      return {
        kind: 'tore',
        box: centered(2 * r2, 2 * r1, 2 * r2),
        counts: { cotes: sides(num(params, 'step2', 64)), etapes: Math.min(64, Math.max(3, Math.round(num(params, 'step1', 64)))) },
        zUp: true,
      };
    }
    case 'ccmirIlxE8s': {
      // Engrenage droit (module, dents, angle de pression 20°) : l'engrenage Babiole aux normes,
      // 20 mm de haut, sans alésage.
      const module = GEAR_MODULES.findIndex((g) => Math.abs(g.module - num(params, 'module', 1)) < 1e-9);
      const teeth = Math.round(num(params, 'nTeeth', 18));
      if (module < 0 || num(params, 'pitchAngle', 20) !== 20 || teeth < 6 || teeth > 150) return null;
      const d = gearOuterDiameter(GEAR_MODULES[module].module, teeth);
      // Tinkercad met un creux (et non une dent) sur l'axe x : demi-pas de décalage.
      return { kind: 'engrenage', box: centered(d, 20, d), counts: { module, dents: teeth, alesage: 0 }, zUp: true, turn: Math.PI / teeth };
    }
    case 'b18gpbq5Llk': {
      // Came : enveloppe d'un cercle r1 (au centre) et d'un cercle r2 à la distance « length »,
      // extrudée sur 20 mm.
      const r1 = num(params, 'r1', 15), r2 = num(params, 'r2', 10), length = num(params, 'length', 20);
      if (r1 <= 0 || r2 <= 0 || length <= Math.abs(r1 - r2)) return null;
      const profil = camProfile(r1, r2, length);
      const { min, max } = profileBounds(sampleProfile(profil, 12));
      return { kind: 'extrusion', box: { min: [min.x, 0, -max.y], max: [max.x, 20, -min.y] }, profil: normalizeSketch('extrusion', profil, 12).profil, zUp: true };
    }
    case '3nFea92ElrR': {
      // Double cône : rayon (identique en x et y), pointes en haut et en bas, tourné autour de l'axe.
      const a = num(params, 'radius_a', 10), b = num(params, 'radius_b', 10), top = num(params, 'top_height', 10), bottom = num(params, 'bottom_height', -10);
      if (a <= 0 || Math.abs(a - b) > 1e-9 || top <= bottom || top < 0 || bottom > 0) return null;
      const points: Point2[] = [{ x: 0, y: bottom }, { x: a, y: 0 }, { x: 0, y: top }].filter((p, i) => i === 1 || p.y !== 0);
      if (points.length < 3) return null;
      return {
        kind: 'pivot',
        box: { min: [-a, bottom, -a], max: [a, top, a] },
        counts: { cotes: sides(num(params, 'numberOfPoints', 32)) },
        profil: normalizeSketch('pivot', points, 12).profil,
        zUp: true,
      };
    }
    case 'l0yg0QmpwJs': {
      // Tube conique : diameter2 en bas, diameter1 en haut (mesuré sur les maillages).
      const h = num(params, 'height', 20), top = num(params, 'diameter1', 8), bottom = num(params, 'diameter2', 10), wall = num(params, 'thickness', 1.2);
      const d = Math.max(top, bottom);
      if (h <= 0 || d <= 0 || top < 0 || bottom < 0 || wall < 0) return null;
      return {
        kind: 'tubeconique',
        box: { min: [-d / 2, 0, -d / 2], max: [d / 2, h, d / 2] },
        lengths: { bas: bottom, sommet: top, epaisseur: wall },
        zUp: true,
      };
    }
    case 'jPnUtdqHoWM': {
      // Œuf : un paraboloïde de rayon r et de hauteur 2r (profil mesuré sur les maillages).
      const r = num(params, 'r', 10);
      return r > 0 ? { kind: 'paraboloide', box: { min: [-r, 0, -r], max: [r, 2 * r, r] }, zUp: true } : null;
    }
    case '7nrhDsXHmig': {
      const r = num(params, 'r', 10);
      return r > 0 ? { kind: 'sphere', box: centered(2 * r, 2 * r, 2 * r), zUp: true } : null;
    }
    default:
      return null;
  }
}

function boundsOf3(p: Float32Array): { min: number[]; max: number[] } {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) {
    min[k] = Math.min(min[k], p[i + k]);
    max[k] = Math.max(max[k], p[i + k]);
  }
  return { min, max };
}

/**
 * Contour d'une came (vu de dessus) : grand cercle r1 en (0, 0), petit cercle r2 en (0, L),
 * reliés par leurs tangentes extérieures. Arcs en courbes de Bézier (au plus 90° chacune).
 */
function camProfile(r1: number, r2: number, length: number): Point2[] {
  const alpha = Math.asin((r1 - r2) / length);
  const round = (v: number) => Math.round(v * 10000) / 10000 + 0;
  const out: Point2[] = [];
  // Arc de centre (cx, cy), rayon r, de a0 à a1 (sens direct), points avec poignées.
  const arc = (cy: number, r: number, a0: number, a1: number) => {
    const n = Math.max(1, Math.ceil((a1 - a0) / (Math.PI / 2) - 1e-9));
    const step = (a1 - a0) / n;
    const k = (4 / 3) * Math.tan(step / 4) * r;
    for (let i = 0; i <= n; i++) {
      const a = a0 + i * step;
      const t = { x: -Math.sin(a), y: Math.cos(a) };
      out.push({
        x: round(r * Math.cos(a)),
        y: round(cy + r * Math.sin(a)),
        lisse: true,
        libre: true,
        // Aux bouts de l'arc, la poignée côté tangente droite est nulle (côté droit).
        entree: i === 0 ? { x: 0, y: 0 } : { x: round(-k * t.x), y: round(-k * t.y) },
        sortie: i === n ? { x: 0, y: 0 } : { x: round(k * t.x), y: round(k * t.y) },
      });
    }
  };
  arc(0, r1, Math.PI - alpha, 2 * Math.PI + alpha);
  arc(length, r2, alpha, Math.PI - alpha);
  return out;
}

/** Passage du repère des formes de base (y vers le haut) à celui des anciens générateurs (z vers le haut). */
const Y_UP_TO_Z_UP: Mat4 = [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1];

interface TcSketchSegment {
  point?: number[];
  handleIn?: number[];
  handleOut?: number[];
}

/**
 * Points d'une esquisse Tinkercad (un seul contour fermé, sans trou) en mm, repère de
 * l'esquisse : y vers le bas comme à l'écran, poignées relatives au point. `flip` change le
 * signe de x et de y ; null si l'esquisse n'est pas un simple contour.
 */
function sketchPoints(params: Record<string, unknown>, flipX: boolean): Point2[] | null {
  const paths = params.sketchData;
  if (!Array.isArray(paths) || paths.length !== 1) return null;
  const path = paths[0] as { pathType?: string; segments?: TcSketchSegment[]; closed?: boolean; matrix?: number[]; modifiers?: Record<string, { enabled?: boolean }> };
  if (path.pathType !== 'path' || path.closed === false || !Array.isArray(path.segments)) return null;
  if (Object.values(path.modifiers ?? {}).some((m) => m?.enabled !== false)) return null;
  const [a, b, c, d, e, f] = Array.isArray(path.matrix) && path.matrix.length === 6 ? path.matrix : [1, 0, 0, 1, 0, 0];
  const density = num(params, 'pixelDensity', 10) || 10;
  const sx = flipX ? -1 : 1;
  const round = (v: number) => Math.round(v * 10000) / 10000 + 0;
  // Esquisse → Babiole : x (signe selon le cas) et y retourné (y vers le haut), en mm.
  const toMm = (x: number, y: number, move: boolean): Point2 => {
    const tx = a * x + c * y + (move ? e : 0);
    const ty = b * x + d * y + (move ? f : 0);
    return { x: round((sx * tx) / density), y: round(-ty / density) };
  };
  const points: Point2[] = [];
  for (const segment of path.segments) {
    const [x, y] = segment.point ?? [];
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    const at = toMm(x, y, true);
    const hin = toMm(segment.handleIn?.[0] ?? 0, segment.handleIn?.[1] ?? 0, false);
    const hout = toMm(segment.handleOut?.[0] ?? 0, segment.handleOut?.[1] ?? 0, false);
    const last = points[points.length - 1];
    // Point répété (Tinkercad en garde parfois deux au même endroit) : on fusionne leurs poignées.
    if (last && last.x === at.x && last.y === at.y) {
      last.sortie = hout;
      continue;
    }
    points.push({ ...at, entree: hin, sortie: hout });
  }
  if (points.length > 1) {
    const first = points[0];
    const last = points[points.length - 1];
    if (first.x === last.x && first.y === last.y) {
      first.entree = last.entree;
      points.pop();
    }
  }
  const zero = (v: Point2 | undefined) => !v || (v.x === 0 && v.y === 0);
  return points.map(({ x, y, entree, sortie }) => {
    if (zero(entree) && zero(sortie)) return { x, y };
    // Poignées alignées (sens opposés) : liées comme dans Tinkercad ; sinon indépendantes.
    const aligned = !zero(entree) && !zero(sortie) && Math.abs(entree!.x * sortie!.y - entree!.y * sortie!.x) < 1e-6 && entree!.x * sortie!.x + entree!.y * sortie!.y < 0;
    return { x, y, lisse: true, entree: { x: entree!.x, y: entree!.y }, sortie: { x: sortie!.x, y: sortie!.y }, ...(aligned ? {} : { libre: true }) };
  });
}

/** Côtés d'un cylindre, d'un cône… : Tinkercad en met parfois plus que Babiole (128 au plus). */
const sides = (n: number) => Math.min(128, Math.max(3, Math.round(n)));

/** Encombrement d'un prisme à n côtés de rayon r (sommets en x = r·sin, z = r·cos), base en y = 0. */
function prismBox(r: number, n: number, h: number): Box3 {
  const xs: number[] = [];
  const zs: number[] = [];
  for (let k = 0; k < n; k++) {
    const a = (2 * Math.PI * k) / n;
    xs.push(r * Math.sin(a));
    zs.push(r * Math.cos(a));
  }
  return { min: [Math.min(...xs), 0, Math.min(...zs)], max: [Math.max(...xs), h, Math.max(...zs)] };
}

/**
 * Forme Babiole équivalente et ses propriétés, ou null si Babiole n'a pas cette forme : une
 * simple mise à l'échelle par axe doit suffire à passer de l'une à l'autre.
 */
function localShape(node: TcNode, positions?: () => Float32Array | null): LocalShape | null {
  if (node.dataType === 'legacy-shapegenerator') return generatorShape(node, positions);
  if (node.dataType !== 'preset') return null;
  const params = node.params ?? {};
  const bevel = num(params, 'bevel', 0);
  const bevelParams = (bevelSegments: number): Pick<LocalShape, 'counts' | 'lengths'> =>
    bevel > 0 ? { lengths: { biseau: bevel }, counts: { segments: Math.min(10, Math.max(1, Math.round(bevelSegments))) } } : {};
  switch (String(params.id ?? '')) {
    case 'box': {
      const w = num(params, 'width', 20), h = num(params, 'height', 20), d = num(params, 'depth', 20);
      const radius = num(params, 'radius', 0);
      return {
        kind: 'boite',
        box: centered(w, h, d),
        ...(radius > 0 ? { lengths: { rayon: radius }, counts: { etapes: Math.min(20, Math.max(1, Math.round(num(params, 'step', 10)))) } } : {}),
      };
    }
    case 'cylinder': {
      const rb = num(params, 'radiusBottom', 10);
      if (!close(num(params, 'radiusTop', rb), rb)) return null;
      const b = bevelParams(num(params, 'bevelSegments', 1));
      return { kind: 'cylindre', box: centered(2 * rb, num(params, 'height', 20), 2 * rb), counts: { cotes: sides(num(params, 'radialSegments', 32)), ...b.counts }, lengths: b.lengths };
    }
    case 'cone': {
      const rb = num(params, 'radiusBottom', 10);
      const rt = num(params, 'radiusTop', 0);
      const r = Math.max(rb, rt);
      if (r <= 0) return null;
      // Le plus grand des deux rayons fait la largeur ; l'autre devient une propriété.
      const lengths: Partial<Record<ParamKey, number>> = {};
      if (rt > 0) lengths.sommet = rt;
      if (rb < r) lengths.bas = rb;
      return { kind: 'cone', box: centered(2 * r, num(params, 'height', 20), 2 * r), counts: { cotes: sides(num(params, 'radialSegments', 32)) }, lengths };
    }
    case 'polygon': {
      const n = sides(num(params, 'radialSegments', 6));
      const b = bevelParams(num(params, 'bevelSegments', 1));
      return { kind: 'prisme', box: prismBox(num(params, 'radius', 10), n, num(params, 'height', 20)), counts: { cotes: n, ...b.counts }, lengths: b.lengths };
    }
    case 'sphere': {
      const r = num(params, 'radius', 10);
      return { kind: 'sphere', box: centered(2 * r, 2 * r, 2 * r), counts: { etapes: Math.min(64, Math.max(4, Math.round(num(params, 'verticalSegments', 18)))) } };
    }
    case 'halfSphere': {
      const r = num(params, 'radius', 10);
      return { kind: 'demisphere', box: centered(2 * r, r, 2 * r) };
    }
    case 'halfCylinder': {
      const r = num(params, 'radius', 10);
      return { kind: 'demicylindre', box: centered(2 * r, r, num(params, 'height', 20)) };
    }
    case 'paraboloid': {
      const r = num(params, 'radius', 10);
      return { kind: 'paraboloide', box: centered(2 * r, num(params, 'height', 20), 2 * r), counts: { cotes: sides(num(params, 'radialSegments', 24) * 2) } };
    }
    case 'torus': {
      // Le tore de Babiole se construit d'après son encombrement : diamètre extérieur, épaisseur du tube.
      const R = num(params, 'radius', 7.5), t = num(params, 'tube', 2.5);
      if (t <= 0 || R <= 0) return null;
      return {
        kind: 'tore',
        box: centered(2 * (R + t), 2 * t, 2 * (R + t)),
        counts: { cotes: sides(num(params, 'radialSegments', 24) * 2), etapes: Math.min(64, Math.max(3, Math.round(num(params, 'tubularSegments', 24)))) },
      };
    }
    case 'tube2': {
      const r = num(params, 'radius', 10), th = num(params, 'thickness', 2);
      if (num(params, 'bevelSize', 0) > 0) return null;
      return { kind: 'tube', box: centered(2 * r, num(params, 'height', 20), 2 * r), counts: { cotes: sides(num(params, 'segments', 64)) }, lengths: { epaisseur: Math.min(th, r) } };
    }
    case 'sketch': {
      // Extrusion : esquisse dans le plan x z Tinkercad (z = y de l'esquisse), hauteur selon y.
      if (num(params, 'topScale', 100) !== 100 || num(params, 'bottomScale', 100) !== 100 || num(params, 'twistAngle', 0) !== 0) return null;
      const points = sketchPoints(params, false);
      const quality = Math.min(48, Math.max(1, Math.round(num(params, 'curveSegments', 12))));
      if (!points || sketchProblem('extrusion', points, quality)) return null;
      const { min, max } = profileBounds(sampleProfile(points, quality));
      return {
        kind: 'extrusion',
        // Babiole : y = −z Tinkercad.
        box: { min: [min.x, 0, -max.y], max: [max.x, num(params, 'height', 10), -min.y] },
        counts: quality !== 12 ? { qualite: quality } : {},
        profil: normalizeSketch('extrusion', points, quality).profil,
      };
    }
    case 'sketchRevolve': {
      // Pivot : profil du côté x < 0 de l'esquisse, tourné autour de son axe x = 0 (y Tinkercad).
      const points = sketchPoints(params, true);
      const quality = Math.min(48, Math.max(1, Math.round(num(params, 'curveSegments', 12))));
      if (!points || sketchProblem('pivot', points, quality)) return null;
      const { min, max } = profileBounds(sampleProfile(points, quality));
      const counts: Partial<Record<ParamKey, number>> = {
        // L'angle 0 de Tinkercad est à 90° de celui de Babiole.
        debut: (((Math.round(num(params, 'start', 0)) + 90) % 360) + 360) % 360,
        balayage: Math.min(360, Math.max(1, Math.round(num(params, 'sweep', 360)))),
        cotes: sides(num(params, 'segments', 32)),
      };
      if (quality !== 12) counts.qualite = quality;
      return {
        kind: 'pivot',
        // Babiole ramène le pivot d'après le tour complet : boîte centrée sur l'axe.
        box: { min: [-max.x, min.y, -max.x], max: [max.x, max.y, max.x] },
        counts,
        profil: normalizeSketch('pivot', points, quality).profil,
      };
    }
    case 'text': {
      // Texte : lettres dans le plan x z Tinkercad (le haut des lettres vers −z), épaisseur en y.
      const texte = typeof params.text === 'string' ? params.text.replace(/[\r\n\t]+/g, ' ') : '';
      const police = policeOf(params.font);
      const bounds = textBounds(texte, police);
      if (!bounds) return null;
      const height = num(params, 'height', 10);
      if (height <= 0) return null;
      // Encombrement exact : celui du maillage calculé par Tinkercad, s'il est connu (le
      // décalage des lettres de Tinkercad varie un peu selon le texte).
      const mesh = positions?.();
      let box: Box3;
      if (mesh && mesh.length >= 9) {
        const min: [number, number, number] = [Infinity, Infinity, Infinity];
        const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
        for (let i = 0; i < mesh.length; i++) {
          min[i % 3] = Math.min(min[i % 3], mesh[i]);
          max[i % 3] = Math.max(max[i % 3], mesh[i]);
        }
        box = { min, max };
      } else {
        // Sinon : centré sur la largeur d'avance, capitales centrées en z (19,84 mm de haut).
        const half = textAdvance(texte, police) / 2;
        const cap = 9.92;
        box = { min: [bounds.min.x - half, 0, cap - bounds.max.y], max: [bounds.max.x - half, height, cap - bounds.min.y] };
      }
      const b = bevelParams(num(params, 'bevelSegments', 1));
      return { kind: 'texte', box, counts: { ...(police !== 0 ? { police } : {}), ...b.counts }, lengths: b.lengths, texte };
    }
    case 'pyramid':
      return num(params, 'side', 4) === 4 ? { kind: 'pyramide', box: centered(20, 20, 20) } : null;
    // Toit et coin : géométries de la visionneuse (voir view/tinkercadPrimitives.ts).
    case 'roof':
      return { kind: 'toit', box: { min: [-10, 0, 0], max: [10, 10, 20] } };
    case 'wedge':
      return { kind: 'coin', box: { min: [-30, 0, -10], max: [-10, 20, 10] } };
    default:
      return null;
  }
}

const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * Forme Babiole pour une forme Tinkercad de matrice monde donnée, ou null si elle ne
 * correspond à aucune forme Babiole (forme inconnue, ou matrice déformante).
 */
export function editableShape(node: TcNode, given: Mat4, positions?: () => Float32Array | null): ShapeInit | null {
  const local = localShape(node, positions);
  if (!local) return null;
  const turned = local.turn ? multiply(given, [Math.cos(local.turn), Math.sin(local.turn), 0, 0, -Math.sin(local.turn), Math.cos(local.turn), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]) : given;
  const world = local.zUp ? multiply(turned, Y_UP_TO_Z_UP) : turned;
  const round = (v: number) => Math.round(v * 1000) / 1000;
  const cols = [0, 1, 2].map((c) => world.slice(c * 4, c * 4 + 3));
  const lengths = cols.map((c) => Math.hypot(...c));
  if (lengths.some((l) => l < 1e-9)) return null;
  // Axes de la forme Babiole : x = x Tinkercad, y = −z Tinkercad, z (hauteur) = y Tinkercad.
  const unit = cols.map((c, i) => c.map((v) => v / lengths[i]));
  let bx = unit[0];
  const by = unit[2].map((v) => -v), bz = unit[1];
  if (Math.abs(dot(bx, by)) > 1e-4 || Math.abs(dot(bx, bz)) > 1e-4 || Math.abs(dot(by, bz)) > 1e-4) {
    // Cisaillement : impossible pour une forme Babiole, sauf la sphère (une sphère déformée de
    // travers reste un ellipsoïde, que l'on retrouve par ses axes principaux).
    return local.kind === 'sphere' ? shearedSphere(node, local, world) : null;
  }
  // Tore : Babiole le construit d'après son encombrement (tube rond) ; un tore Tinkercad étiré
  // inégalement a un tube ovale, que Babiole ne sait pas faire.
  if (local.kind === 'tore' && Math.max(...lengths) > 1.01 * Math.min(...lengths)) return null;
  // Tube cintré : Babiole recalcule longueur et largeur d'après les réglages ; étiré
  // inégalement, il ne serait plus le même.
  if ((local.kind === 'tubecintre' || local.kind === 'helice') && Math.max(...lengths) > 1.001 * Math.min(...lengths)) return null;
  // Tube conique : rond vu de dessus (la hauteur peut être étirée).
  if (local.kind === 'tubeconique' && Math.abs(lengths[0] - lengths[2]) > 1e-3 * lengths[0]) return null;
  const det = bx[0] * (by[1] * bz[2] - by[2] * bz[1]) - bx[1] * (by[0] * bz[2] - by[2] * bz[0]) + bx[2] * (by[0] * bz[1] - by[1] * bz[0]);
  // Forme retournée en miroir : on retourne son x, et la forme Babiole est marquée « miroir ».
  const mirrored = det < 0;
  if (mirrored) bx = bx.map((v) => -v);

  const { min, max } = local.box;
  const size: Vec3 = {
    x: round(lengths[0] * (max[0] - min[0])),
    y: round(lengths[2] * (max[2] - min[2])),
    z: round(lengths[1] * (max[1] - min[1])),
  };
  if (size.x <= 0 || size.y <= 0 || size.z <= 0) return null;
  // Centre de l'encombrement, dans le monde ; Babiole tourne la forme autour de ce point.
  const c = [0, 1, 2].map((i) => (min[i] + max[i]) / 2);
  const center = [0, 1, 2].map((row) => world[12 + row] + world[row] * c[0] + world[4 + row] * c[1] + world[8 + row] * c[2]);
  const rotation = eulerFromMatrix([...bx, ...by, ...bz]);
  // Propriétés : les longueurs suivent l'échelle de la forme (rayons du cône, épaisseur du tube :
  // celle de x, Babiole les construisant sur la largeur puis étirant y ; biseau et arrondi : la
  // plus petite des trois).
  const parametres: Partial<Record<ParamKey, number>> = { ...local.counts, ...local.raw };
  const flat = lengths[0];
  const least = Math.min(...lengths);
  for (const [key, value] of Object.entries(local.lengths ?? {}) as [ParamKey, number][]) {
    // Pas d'un filetage : suit la longueur ; pas, jeu et alésage d'un engrenage : le diamètre.
    const scale = local.kind === 'filetagetc' && key === 'pas' ? lengths[1]
      : key === 'sommet' || key === 'bas' || key === 'epaisseur' || local.kind === 'engrenagetc' || local.kind === 'tubecintre' || local.kind === 'tubeconique' || local.kind === 'helice' || local.kind === 'engrenageconique' ? flat : least;
    parametres[key] = round(value * scale);
  }
  // Filetage étiré en hauteur : le pas suit la hauteur mais la profondeur du filet suit le
  // diamètre ; elle est donc rapportée au nouveau pas.
  if (local.kind === 'filetagetc' && parametres.profondeur !== undefined) {
    const depth = Math.min(400, Math.max(10, Math.round((parametres.profondeur * flat) / lengths[1])));
    if (depth === 100) delete parametres.profondeur;
    else parametres.profondeur = depth;
  }
  const color = node.tags?.renderingMaterial?.color;
  return {
    kind: local.kind,
    size,
    position: { x: round(center[0]), y: round(center[1]), z: round(center[2] - size.z / 2) },
    color: typeof color === 'number' ? `#${color.toString(16).padStart(6, '0')}` : shapeSpec(local.kind).color,
    hole: node.tags?.volumePolarity === -1,
    ...(isRotated(rotation) ? { rotation } : {}),
    ...(Object.keys(parametres).length > 0 ? { parametres } : {}),
    ...(local.profil ? { profil: local.profil } : {}),
    ...(local.texte !== undefined ? { texte: local.texte } : {}),
    ...(mirrored ? { miroir: true } : {}),
    ...(isSeeThrough(node) ? { transparent: true } : {}),
    ...(node.tags?.label ? { nom: node.tags.label } : {}),
  };
}

/**
 * Sphère déformée de travers : axes principaux de la matrice (décomposition en valeurs
 * singulières, par la méthode de Jacobi sur MᵀM), puis ellipsoïde tourné.
 */
function shearedSphere(node: TcNode, local: LocalShape, world: Mat4): ShapeInit | null {
  const m = [0, 1, 2].map((c) => world.slice(c * 4, c * 4 + 3)); // colonnes
  const a = [0, 1, 2].map((i) => [0, 1, 2].map((j) => dot(m[i], m[j])));
  const v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]; // v[ligne][colonne]
  for (let sweep = 0; sweep < 50; sweep++) {
    let off = 0;
    for (let p = 0; p < 3; p++) for (let q = p + 1; q < 3; q++) off += a[p][q] * a[p][q];
    if (off < 1e-20) break;
    for (let p = 0; p < 3; p++) {
      for (let q = p + 1; q < 3; q++) {
        if (Math.abs(a[p][q]) < 1e-30) continue;
        const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
        const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1);
        const sn = t * c;
        for (let k = 0; k < 3; k++) {
          const akp = a[k][p], akq = a[k][q];
          a[k][p] = c * akp - sn * akq;
          a[k][q] = sn * akp + c * akq;
        }
        for (let k = 0; k < 3; k++) {
          const apk = a[p][k], aqk = a[q][k];
          a[p][k] = c * apk - sn * aqk;
          a[q][k] = sn * apk + c * aqk;
        }
        for (let k = 0; k < 3; k++) {
          const vkp = v[k][p], vkq = v[k][q];
          v[k][p] = c * vkp - sn * vkq;
          v[k][q] = sn * vkp + c * vkq;
        }
      }
    }
  }
  const sigma = [0, 1, 2].map((i) => Math.sqrt(Math.max(0, a[i][i])));
  if (sigma.some((x) => x < 1e-9)) return null;
  // Axe principal i dans le monde : M·vᵢ / σᵢ.
  const axis = [0, 1, 2].map((i) => [0, 1, 2].map((row) => (m[0][row] * v[0][i] + m[1][row] * v[1][i] + m[2][row] * v[2][i]) / sigma[i]));
  const bx = axis[0], bz = axis[1];
  const by = [bz[1] * bx[2] - bz[2] * bx[1], bz[2] * bx[0] - bz[0] * bx[2], bz[0] * bx[1] - bz[1] * bx[0]];
  const d = local.box.max[0] - local.box.min[0]; // diamètre local
  const round = (x: number) => Math.round(x * 1000) / 1000;
  const size: Vec3 = { x: round(d * sigma[0]), y: round(d * sigma[2]), z: round(d * sigma[1]) };
  const c = [0, 1, 2].map((i) => (local.box.min[i] + local.box.max[i]) / 2);
  const center = [0, 1, 2].map((row) => world[12 + row] + world[row] * c[0] + world[4 + row] * c[1] + world[8 + row] * c[2]);
  const rotation = eulerFromMatrix([...bx, ...by, ...bz]);
  return {
    kind: 'sphere',
    size,
    position: { x: round(center[0]), y: round(center[1]), z: round(center[2] - size.z / 2) },
    color: colorText(node, shapeSpec('sphere').color),
    hole: node.tags?.volumePolarity === -1,
    ...(isRotated(rotation) ? { rotation } : {}),
    ...(local.counts && Object.keys(local.counts).length > 0 ? { parametres: { ...local.counts } } : {}),
    ...(isSeeThrough(node) ? { transparent: true } : {}),
    ...(node.tags?.label ? { nom: node.tags.label } : {}),
  };
}

/** Ce qu'il faut pour convertir un design : ses nœuds, et les maillages des formes qui en ont. */
export interface ImportSource {
  nodes: Record<string, TcNode>;
  /** Triangles (x, y, z) d'une forme dans son repère local Tinkercad, s'ils sont connus. */
  positionsOf?: (nodeId: string, node: TcNode) => Float32Array | null;
}

/** Source de conversion d'un design de la bibliothèque : maillages enregistrés par la sauvegarde. */
export function designSource(design: Pick<TcDesignFile, 'editor3d' | 'formes' | 'maillages'>, presetPositions?: (node: TcNode) => Float32Array | null): ImportSource {
  return {
    nodes: design.editor3d.nodes,
    positionsOf: (nodeId, node) => {
      const key = design.formes[nodeId];
      const data = key ? design.maillages[key] : undefined;
      if (data) return decodePositions(data);
      return presetPositions?.(node) ?? null;
    },
  };
}

const isSeeThrough = (node: TcNode) => (node.tags?.renderingMaterial?.opacity ?? 1) < 1;

const colorText = (node: TcNode, fallback: string) => {
  const c = node.tags?.renderingMaterial?.color;
  return typeof c === 'number' ? `#${c.toString(16).padStart(6, '0')}` : fallback;
};

/**
 * Maillage « cuit » dans le repère du parent : triangles transformés par la matrice, puis
 * ramenés dans la boîte unitaire ; la forme garde l'encombrement. Sert aux fichiers importés,
 * textes, anciens générateurs, et aux formes déformées de travers par un groupe.
 */
export function bakedMesh(positions: Float32Array, world: Mat4): Pick<ShapeInit, 'kind' | 'size' | 'position' | 'maillage'> | null {
  if (positions.length < 9) return null;
  const out = new Float32Array(positions.length);
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  const mirrored = det3(world) < 0;
  for (let i = 0; i < positions.length; i += 3) {
    const [x, y, z] = [positions[i], positions[i + 1], positions[i + 2]];
    for (let row = 0; row < 3; row++) {
      const value = world[row] * x + world[4 + row] * y + world[8 + row] * z + world[12 + row];
      out[i + row] = value;
      min[row] = Math.min(min[row], value);
      max[row] = Math.max(max[row], value);
    }
  }
  if (mirrored) {
    // Un miroir retourne les triangles : on remet l'ordre des sommets à l'endroit.
    for (let i = 0; i < out.length; i += 9) {
      for (let k = 0; k < 3; k++) [out[i + 3 + k], out[i + 6 + k]] = [out[i + 6 + k], out[i + 3 + k]];
    }
  }
  const size = [0, 1, 2].map((a) => Math.max(max[a] - min[a], 1e-3));
  const center = [0, 1, 2].map((a) => (min[a] + max[a]) / 2);
  for (let i = 0; i < out.length; i += 3) {
    for (let a = 0; a < 3; a++) out[i + a] = (out[i + a] - center[a]) / size[a];
  }
  const round = (v: number) => Math.round(v * 1000) / 1000;
  return {
    kind: 'maillage',
    size: { x: round(size[0]), y: round(size[1]), z: round(size[2]) },
    position: { x: round(center[0]), y: round(center[1]), z: round(min[2]) },
    maillage: encodePositions(out),
  };
}

function det3(m: Mat4): number {
  return m[0] * (m[5] * m[10] - m[9] * m[6]) - m[4] * (m[1] * m[10] - m[9] * m[2]) + m[8] * (m[1] * m[6] - m[5] * m[2]);
}

/**
 * Forme Babiole pour un nœud Tinkercad, `world` étant sa matrice dans le repère du parent
 * Babiole (le monde, ou le cadre du groupe qui le contient), ou null si c'est impossible.
 *
 * - forme de base : forme Babiole modifiable (taille, position, rotation) ;
 * - maillage connu (fichier importé, texte, ancien générateur, forme déformée) : objet importé ;
 * - groupe : groupe Babiole, mêmes enfants, perçages compris (calculés par l'éditeur).
 *
 * Les matrices des groupes Tinkercad sont reportées sur leurs enfants : le groupe Babiole
 * a pour cadre l'encombrement de ses enfants, sans déformation.
 */
export function convertNode(source: ImportSource, nodeId: string, world: Mat4, depth = 0): ShapeInit | null {
  const node = source.nodes[nodeId];
  if (!node || depth > 64) return null;
  const kids = Object.values(node.children ?? {}).map((c) => c.$idref);
  const label = node.tags?.label ? { nom: node.tags.label } : {};
  const hole = node.tags?.volumePolarity === -1;
  if (kids.length === 0) {
    const simple = editableShape(node, world, () => source.positionsOf?.(nodeId, node) ?? null);
    if (simple) return simple;
    const positions = source.positionsOf?.(nodeId, node);
    const baked = positions ? bakedMesh(positions, world) : null;
    if (!baked) return null;
    return { ...baked, color: colorText(node, '#b8c2cf'), hole, ...label, ...(isSeeThrough(node) ? { transparent: true } : {}) };
  }
  if (node.dataType !== 'csg') return null;
  const enfants: Shape[] = [];
  for (const kid of kids) {
    const child = source.nodes[kid];
    const shape = convertNode(source, kid, multiply(world, child?.matrix ?? IDENTITY), depth + 1);
    if (!shape) return null;
    enfants.push({ ...shape, id: enfants.length + 1 });
  }
  if (enfants.length === 0) return null;
  const cadre = boundsOf(enfants);
  return {
    kind: 'groupe',
    size: { ...cadre.size },
    position: { ...cadre.position },
    color: colorText(node, enfants.find((s) => !s.hole)?.color ?? '#b8c2cf'),
    hole,
    enfants,
    cadre,
    multicolore: node.tags?.isMulticolor !== false,
    ...(isSeeThrough(node) ? { transparent: true } : {}),
    ...label,
  };
}
