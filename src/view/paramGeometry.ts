import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Shape } from '../core/document';
import { customParams, paramValue } from '../core/shapeParams';
import { GEAR_MODULES, THREADS, bananaOffset, crownRadii, roundToothPitchRadius, threadDepth, type CrownGear } from '../core/standards';
import { DEFAULT_PIVOT_PROFILE, DEFAULT_PROFILE, sampleProfile, signedArea, type Point2 } from '../core/profile';
import { presetGeometry } from './tinkercadPrimitives';
import { DEFAULT_TEXT, textContours, textNaturalSize } from '../core/text';
import { tubePath } from '../core/tubeCintre';
import { DEFAULT_HELIX_PROFILE, helixPoint, helixSection } from '../core/helix';
import { helixOf } from '../core/shapeParams';

/**
 * Géométrie d'une forme dont les propriétés sont réglées (biseau, côtés…), construite à sa
 * vraie taille (le biseau reste rond), puis ramenée à 1 × 1 × 1 comme les autres.
 * Mise en cache, la taille et les propriétés faisant la clé.
 */
const cache = new Map<string, THREE.BufferGeometry>();
const CACHE_LIMIT = 300;

export function paramGeometry(shape: Shape): THREE.BufferGeometry | null {
  // La boîte arrondie n'a pas de géométrie de bibliothèque : toujours construite.
  const params = customParams(shape) ?? (['boitearrondie', 'engrenage', 'filetage', 'extrusion', 'pivot', 'tore', 'texte', 'engrenagetc', 'filetagetc', 'tubecintre', 'tubeconique', 'helice', 'engrenageconique', 'engrenagecouronne', 'banane'].includes(shape.kind) ? {} : undefined);
  if (!params) return null;
  const key = `${shape.kind}|${shape.size.x}|${shape.size.y}|${shape.size.z}|${JSON.stringify(params)}|${shape.profil ? JSON.stringify(shape.profil) : ''}|${shape.kind === 'texte' ? (shape.texte ?? DEFAULT_TEXT) : ''}`;
  let geometry = cache.get(key);
  if (!geometry) {
    const built = build(shape);
    if (!built) return null;
    // Engrenage et filetage : ramenés d'après leur diamètre nominal (la boîte englobante des
    // dents dépend de leur position), pour garder les cotes de la norme.
    if (shape.kind === 'engrenage' || shape.kind === 'filetage' || shape.kind === 'engrenagetc' || shape.kind === 'filetagetc') {
      built.translate(0, 0, -shape.size.z / 2).scale(1 / shape.size.x, 1 / shape.size.y, 1 / shape.size.z);
      built.computeVertexNormals();
    } else if (shape.kind === 'engrenagecouronne') {
      // Couronne : ramenée d'après son diamètre et sa hauteur de réglage (comme Tinkercad, qui
      // l'étire ensuite à la taille voulue).
      const g = crownOf((key) => paramValue(shape, key));
      const d = crownRadii(g).diametre;
      built.translate(0, 0, -g.hauteur / 2).scale(1 / d, 1 / d, 1 / g.hauteur);
      built.computeVertexNormals();
    } else if (shape.kind === 'pivot') {
      // Pivot : ramené d'après le tour complet (axe au centre), même si le balayage est partiel,
      // pour que changer le balayage ne déforme pas la pièce.
      built.computeBoundingBox();
      const box = built.boundingBox!;
      const radius = Math.max(0.001, ...sampleProfile(shape.profil ?? DEFAULT_PIVOT_PROFILE, paramValue(shape, 'qualite')).map((p) => p.x));
      const height = Math.max(0.001, box.max.z - box.min.z);
      built.translate(0, 0, -box.min.z - height / 2).scale(1 / (2 * radius), 1 / (2 * radius), 1 / height);
      built.computeVertexNormals();
    } else unitize(built);
    if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value!);
    cache.set(key, built);
    geometry = built;
  }
  return geometry;
}

const edgeCache = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();

/** Arêtes vives d'une géométrie de propriétés (pour le cadre de sélection). */
export function paramEdges(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  let edges = edgeCache.get(geometry);
  if (!edges) {
    edges = new THREE.EdgesGeometry(geometry, 30);
    edgeCache.set(geometry, edges);
  }
  return edges;
}

/** Construit la forme en Z vers le haut, à sa taille réelle (rond de diamètre x, étiré en y). */
function build(shape: Shape): THREE.BufferGeometry | null {
  const { x, y, z } = shape.size;
  const p = (key: Parameters<typeof paramValue>[1]) => paramValue(shape, key);
  const r = x / 2;
  const stretchY = (g: THREE.BufferGeometry) => g.scale(1, y / x, 1);
  switch (shape.kind) {
    case 'boite': {
      const radius = p('rayon');
      if (radius <= 0) return new THREE.BoxGeometry(x, y, z);
      // Le rayon ne peut pas atteindre la demi-épaisseur exacte (géométrie dégénérée).
      const safe = Math.min(radius, Math.min(x, y, z) / 2 - 0.001);
      return new RoundedBoxGeometry(x, y, z, p('etapes'), safe);
    }
    case 'texte':
      return textGeometry(shape, p('police'), z, p('biseau'), p('segments'));
    case 'extrusion':
      return extrude(sampleProfile(shape.profil ?? DEFAULT_PROFILE, p('qualite')), z, p('echellebas') / 100, p('echellehaut') / 100, p('torsion'));
    case 'pivot':
      return revolve(sampleProfile(shape.profil ?? DEFAULT_PIVOT_PROFILE, p('qualite')), p('debut'), p('balayage'), p('cotes'));
    case 'engrenage':
      return gear(GEAR_MODULES[p('module')].module, p('dents'), z, p('alesage'));
    case 'filetage': {
      const size = THREADS[p('taille')];
      return thread(size.diameter / 2 - p('jeu'), size.pitch, z, p('cotes'));
    }
    case 'engrenagetc':
      return roundToothGear(p('pas'), p('dents'), p('jeu'), p('alesage'), z);
    case 'filetagetc': {
      // Profondeur : 0,866 × pas (filet triangulaire plein) × le pourcentage ; le filet commence
      // 3/8 de pas sous la crête, comme dans Tinkercad.
      const pitch = p('pas');
      return thread(r, pitch, z, p('cotes'), 0.866 * pitch * (p('profondeur') / 100), -3 / 8);
    }
    case 'helice':
      return helix(shape);
    case 'banane':
      return banana(p('courbure'), p('etapes'));
    case 'engrenagecouronne':
      return crownGear(crownOf(p));
    case 'engrenageconique':
      return bevelGear(p('module'), p('dents'), p('pression'), p('angle'), p('epaisseur'));
    case 'tubeconique':
      return taperedTube(p('bas') / 2, p('sommet') / 2, z, p('epaisseur'), p('cotes'));
    case 'tubecintre':
      return bentTube(z, p('courbure'), p('angle'), p('entree'), p('sortie'), p('epaisseur'), p('exterieur'), p('interieur'));
    case 'boitearrondie': {
      const radius = p('rayon');
      const edges = p('bords');
      if (radius <= 0 && edges <= 0) return new THREE.BoxGeometry(x, y, z);
      return roundedBox(x, y, z, radius, edges, p('etapes'));
    }
    case 'cylindre':
    case 'prisme':
      return stretchY(bevelledPrism(r, z, p('cotes'), p('biseau'), p('segments')));
    case 'cone':
      return stretchY(toZUp(presetGeometry('cone', { radiusBottom: Math.min(p('bas'), r), radiusTop: Math.min(p('sommet'), r), height: z, radialSegments: p('cotes') })));
    case 'paraboloide': {
      // Rayon r × √(1 − hauteur relative), tranches régulières en hauteur.
      const steps = p('etapes');
      const points = Array.from({ length: steps + 1 }, (_, i) => new THREE.Vector2(10 * Math.sqrt(Math.max(0, 1 - i / steps)), (20 * i) / steps));
      points.unshift(new THREE.Vector2(0, 0));
      return toZUp(new THREE.LatheGeometry(points, p('cotes')));
    }
    case 'sphere':
      return toZUp(presetGeometry('sphere', { radius: 10, verticalSegments: p('etapes') }));
    case 'tore': {
      // Encombrement : diamètre extérieur x, épaisseur du tube z.
      const tube = z / 2;
      const ring = Math.max(0.01, r - tube);
      return stretchY(torus(ring, tube, p('cotes'), p('etapes'), p('plat') === 1));
    }
    case 'tube':
      return stretchY(toZUp(presetGeometry('tube2', { radius: r, thickness: Math.min(p('epaisseur'), r), height: z, segments: p('cotes') })));
    default:
      return null;
  }
}

/**
 * Extrusion d'un contour sur la hauteur `h`, comme « Extruder » de Tinkercad : le contour est
 * mis à l'échelle `base` en bas et `top` en haut (autour du centre de son encombrement) et
 * tourne de `twist` degrés en montant (une tranche tous les 5° de torsion).
 */
function extrude(given: Point2[], h: number, base: number, top: number, twist: number): THREE.BufferGeometry {
  // Sens direct (inverse des aiguilles d'une montre) pour des faces tournées vers l'extérieur.
  const points = signedArea(given) < 0 ? [...given].reverse() : given;
  const n = points.length;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const layers = Math.max(1, Math.ceil(Math.abs(twist) / 5));
  const positions: number[] = [];
  for (let k = 0; k <= layers; k++) {
    const t = k / layers;
    const scale = Math.max(0.001, base + (top - base) * t);
    const angle = (twist * t * Math.PI) / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    for (const p of points) {
      const x = (p.x - cx) * scale;
      const y = (p.y - cy) * scale;
      positions.push(x * cos - y * sin, x * sin + y * cos, h * t);
    }
  }
  const index: number[] = [];
  for (let k = 0; k < layers; k++) {
    for (let i = 0; i < n; i++) {
      const a = k * n + i;
      const b = k * n + ((i + 1) % n);
      const c = (k + 1) * n + i;
      const d = (k + 1) * n + ((i + 1) % n);
      index.push(a, b, d, a, d, c);
    }
  }
  const caps = THREE.ShapeUtils.triangulateShape(points.map((p) => new THREE.Vector2(p.x, p.y)), []).map(([a, b, c]) => ccw(points, a, b, c));
  for (const [a, b, c] of caps) {
    index.push(a, c, b);
    index.push(layers * n + a, layers * n + b, layers * n + c);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  const flat = geometry.toNonIndexed();
  flat.computeVertexNormals();
  return flat;
}

/** Triangle du contour remis en sens direct (inverse des aiguilles d'une montre). */
function ccw(points: Point2[], a: number, b: number, c: number): [number, number, number] {
  const [p, q, r] = [points[a], points[b], points[c]];
  return (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x) < 0 ? [a, c, b] : [a, b, c];
}

/**
 * Pivot : profil (x = rayon, y = hauteur) tourné autour de l'axe vertical, de `start` degrés
 * sur `sweep` degrés, en `sides` côtés pour un tour complet. Bouché aux deux bouts quand le
 * tour n'est pas complet.
 */
function revolve(given: Point2[], start: number, sweep: number, sides: number): THREE.BufferGeometry {
  // Sens direct dans le plan (rayon, hauteur) : les côtés s'orientent alors comme ci-dessous.
  const profile = signedArea(given) < 0 ? [...given].reverse() : given;
  const n = profile.length;
  const full = sweep >= 360;
  const segments = Math.max(1, Math.round((sides * Math.min(360, sweep)) / 360));
  const rings = full ? segments : segments + 1;
  const positions: number[] = [];
  for (let k = 0; k < rings; k++) {
    const angle = ((start + (Math.min(360, sweep) * k) / segments) * Math.PI) / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    for (const p of profile) positions.push(p.x * cos, p.x * sin, p.y);
  }
  const index: number[] = [];
  for (let k = 0; k < segments; k++) {
    const k2 = (k + 1) % rings;
    for (let i = 0; i < n; i++) {
      const i2 = (i + 1) % n;
      // Côté posé sur l'axe : rien à tourner.
      if (profile[i].x <= 1e-9 && profile[i2].x <= 1e-9) continue;
      const a = k * n + i;
      const b = k * n + i2;
      const c = k2 * n + i;
      const d = k2 * n + i2;
      if (profile[i].x > 1e-9) index.push(a, c, b);
      if (profile[i2].x > 1e-9) index.push(b, c, d);
    }
  }
  if (!full) {
    const caps = THREE.ShapeUtils.triangulateShape(profile.map((p) => new THREE.Vector2(p.x, p.y)), []);
    const last = segments * n;
    // Bouchon de départ tourné vers les angles décroissants (triangles en sens direct dans le
    // plan du profil), bouchon de fin à l'inverse.
    for (const [a, b, c] of caps) {
      const [p, q, r] = ccw(profile, a, b, c);
      index.push(p, q, r);
      index.push(last + p, last + r, last + q);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  const flat = geometry.toNonIndexed();
  flat.computeVertexNormals();
  return flat;
}

/**
 * Engrenage droit à denture en développante de cercle, angle de pression 20° (ISO 53) :
 * diamètre primitif m·z, tête à +m, pied à −1,25·m. Trou central de diamètre `bore` (0 : plein).
 */
/**
 * Engrenage à dents rondes (générateur Tinkercad) : sur le cercle primitif, alternance de
 * demi-cercles de diamètre « pas » : bosse (dent, rayon diminué du jeu) puis creux (rayon
 * augmenté du jeu). Dent centrée sur l'angle 0. Alésage : trou rond s'il dépasse 0,1 mm.
 */
function roundToothGear(pitch: number, teeth: number, clearance: number, bore: number, h: number): THREE.BufferGeometry {
  const rp = roundToothPitchRadius(pitch, teeth);
  const step = (2 * Math.PI) / teeth;
  const tooth = Math.max(0.05, pitch / 2 - clearance);
  const gap = pitch / 2 + clearance;
  const outline = new THREE.Shape();
  let first = true;
  const add = (x: number, y: number) => {
    if (first) outline.moveTo(x, y);
    else outline.lineTo(x, y);
    first = false;
  };
  const arcs = 12;
  for (let k = 0; k < teeth; k++) {
    // Bosse : demi-cercle tourné vers l'extérieur, autour du point du cercle primitif.
    for (const [center, radius, outward] of [[k * step, tooth, 1], [k * step + step / 2, gap, -1]] as const) {
      const cx = rp * Math.cos(center), cy = rp * Math.sin(center);
      for (let i = 0; i <= arcs; i++) {
        // De −90° à +90° autour de la direction radiale (dent), ou de +90° à −90° par l'intérieur (creux).
        const t = -Math.PI / 2 + (Math.PI * i) / arcs;
        const a = outward > 0 ? center + t : center + Math.PI - t;
        add(cx + radius * Math.cos(a), cy + radius * Math.sin(a));
      }
    }
  }
  if (bore > 0.1 && bore / 2 < rp - gap - 0.2) outline.holes.push(new THREE.Path().absarc(0, 0, bore / 2, 0, Math.PI * 2, true));
  const geometry = new THREE.ExtrudeGeometry(outline, { depth: h, bevelEnabled: false, curveSegments: 48 });
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Contour d'un engrenage droit à développante (module, dents, angle de pression en degrés) :
 * points (x, y) dans le sens direct, et rayon de pied. Une dent centrée sur chaque angle k × pas.
 */
function gearOutline(module: number, teeth: number, pressureDeg = 20): { points: [number, number][]; root: number } {
  const pressure = (pressureDeg * Math.PI) / 180;
  const pitch = (module * teeth) / 2;
  const base = pitch * Math.cos(pressure);
  const tip = pitch + module;
  const root = Math.max(0.1, pitch - 1.25 * module);
  const step = (2 * Math.PI) / teeth;
  const inv = (a: number) => Math.tan(a) - a;
  // Demi-épaisseur angulaire de la dent au rayon r (développante à partir du cercle de base).
  const half = (r: number) => Math.PI / (2 * teeth) + inv(pressure) - inv(Math.acos(Math.min(1, base / r)));
  const flank: number[] = [];
  const start = Math.max(root, base);
  for (let i = 0; i <= 8; i++) flank.push(start + ((tip - start) * i) / 8);
  const points: [number, number][] = [];
  const point = (r: number, a: number) => points.push([r * Math.cos(a), r * Math.sin(a)]);
  for (let k = 0; k < teeth; k++) {
    const c = k * step;
    // Flanc gauche (montant), sommet, flanc droit (descendant), puis fond jusqu'à la dent suivante.
    if (root < base) point(root, c - half(base));
    for (const r of flank) point(r, c - half(r));
    for (const r of [...flank].reverse()) point(r, c + half(r));
    if (root < base) point(root, c + half(base));
    const from = c + half(start);
    const to = c + step - half(start);
    for (let i = 1; i < 4; i++) point(root, from + ((to - from) * i) / 4);
  }
  return { points, root };
}

function gear(module: number, teeth: number, h: number, bore: number): THREE.BufferGeometry {
  const { points, root } = gearOutline(module, teeth);
  const outline = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  if (bore > 0 && bore / 2 < root - 0.3) outline.holes.push(new THREE.Path().absarc(0, 0, bore / 2, 0, Math.PI * 2, true));
  const geometry = new THREE.ExtrudeGeometry(outline, { depth: h, bevelEnabled: false, curveSegments: 48 });
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Tige filetée (filet à droite) au profil de base ISO 68 : filet à 60°, profondeur 5H/8,
 * plat de P/8 au sommet et de P/4 au fond. `outer` : rayon extérieur (nominal moins le jeu).
 * Fermée par deux disques : prête pour l'impression.
 */
function thread(outer: number, pitch: number, h: number, sides: number, depth = threadDepth(pitch), phase = 0): THREE.BufferGeometry {
  const core = Math.max(0.2, outer - depth);
  const rows = Math.min(1200, Math.max(8, Math.ceil((h / pitch) * 16)));
  // Position u dans un pas (0 à 1) → hauteur relative du filet (1 au sommet, 0 au fond).
  const profile = (u: number) => {
    if (u < 1 / 16) return 1;
    if (u < 1 / 16 + 5 / 16) return 1 - (u - 1 / 16) / (5 / 16);
    if (u < 1 / 16 + 5 / 16 + 1 / 4) return 0;
    if (u < 15 / 16) return (u - 10 / 16) / (5 / 16);
    return 1;
  };
  const radius = (angle: number, z: number) => {
    const u = (((z / pitch + phase - angle / (2 * Math.PI)) % 1) + 1) % 1;
    return core + (outer - core) * profile(u);
  };
  const positions: number[] = [];
  const ring = (j: number) => j * sides;
  for (let j = 0; j <= rows; j++) {
    const z = (h * j) / rows;
    for (let i = 0; i < sides; i++) {
      const angle = (2 * Math.PI * i) / sides;
      const r = radius(angle, z);
      positions.push(r * Math.cos(angle), r * Math.sin(angle), z);
    }
  }
  const bottom = positions.length / 3;
  positions.push(0, 0, 0, 0, 0, h);
  const top = bottom + 1;
  const index: number[] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < sides; i++) {
      const a = ring(j) + i, b = ring(j) + ((i + 1) % sides);
      const c = ring(j + 1) + i, d = ring(j + 1) + ((i + 1) % sides);
      index.push(a, b, d, a, d, c);
    }
  }
  for (let i = 0; i < sides; i++) {
    index.push(bottom, ring(0) + ((i + 1) % sides), ring(0) + i);
    index.push(top, ring(rows) + i, ring(rows) + ((i + 1) % sides));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  const flat = geometry.toNonIndexed();
  flat.computeVertexNormals();
  return flat;
}

/**
 * Boîte aux arêtes verticales arrondies de `vertical` et à celles du haut et du bas arrondies
 * de `edges` : contour arrondi extrudé, le biseau rond de l'extrusion faisant les bords.
 * Coins vus de dessus : rayon `vertical`, au moins `edges` dès que les deux sont arrondis.
 */
function roundedBox(x: number, y: number, z: number, vertical: number, edges: number, steps: number): THREE.BufferGeometry {
  const e = Math.max(0, Math.min(edges, Math.min(x, y, z) / 2 - 0.001));
  const w = x - 2 * e;
  const d = y - 2 * e;
  const r = Math.max(0, Math.min(vertical - e, w / 2 - 0.001, d / 2 - 0.001));
  const outline = new THREE.Shape();
  if (r > 0) {
    outline.moveTo(-w / 2 + r, -d / 2);
    outline.lineTo(w / 2 - r, -d / 2);
    outline.absarc(w / 2 - r, -d / 2 + r, r, -Math.PI / 2, 0, false);
    outline.lineTo(w / 2, d / 2 - r);
    outline.absarc(w / 2 - r, d / 2 - r, r, 0, Math.PI / 2, false);
    outline.lineTo(-w / 2 + r, d / 2);
    outline.absarc(-w / 2 + r, d / 2 - r, r, Math.PI / 2, Math.PI, false);
    outline.lineTo(-w / 2, -d / 2 + r);
    outline.absarc(-w / 2 + r, -d / 2 + r, r, Math.PI, Math.PI * 1.5, false);
  } else {
    outline.moveTo(-w / 2, -d / 2).lineTo(w / 2, -d / 2).lineTo(w / 2, d / 2).lineTo(-w / 2, d / 2).lineTo(-w / 2, -d / 2);
  }
  const geometry = new THREE.ExtrudeGeometry(outline, {
    depth: Math.max(0.001, z - 2 * e),
    curveSegments: Math.max(2, steps),
    bevelEnabled: e > 0,
    bevelThickness: e,
    bevelSize: e,
    bevelSegments: Math.max(1, steps),
  });
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Tore à `sides` côtés autour de l'anneau et `steps` côtés de section. Section commencée sur
 * l'équateur extérieur (comme Tinkercad), ou tournée d'un demi-pas pour qu'une face soit en
 * bas et une en haut (`flat`) : le tore se pose alors à plat.
 */
function torus(ring: number, tube: number, sides: number, steps: number, flat: boolean): THREE.BufferGeometry {
  const start = flat ? Math.PI / 2 - Math.PI / steps : 0;
  const points: THREE.Vector2[] = [];
  for (let k = 0; k <= steps; k++) {
    const a = start + (k * 2 * Math.PI) / steps;
    points.push(new THREE.Vector2(ring + tube * Math.cos(a), tube * Math.sin(a)));
  }
  // Lathe tourne le profil autour de Y ; Y → Z.
  let geometry: THREE.BufferGeometry = new THREE.LatheGeometry(points, sides).rotateX(Math.PI / 2);
  if (steps < 12 || sides < 16) geometry = geometry.toNonIndexed();
  geometry.computeVertexNormals();
  return geometry;
}

function toZUp(geometry: THREE.BufferGeometry | null): THREE.BufferGeometry {
  return (geometry ?? new THREE.BoxGeometry(1, 1, 1)).rotateX(Math.PI / 2);
}

/**
 * Cylindre (ou prisme) à `sides` côtés, arêtes du haut et du bas biseautées : un chanfrein avec
 * un segment, un arrondi avec plusieurs. Tourné autour de l'axe vertical (profil en Z).
 */
function bevelledPrism(r: number, h: number, sides: number, bevel: number, segments: number): THREE.BufferGeometry {
  const b = Math.min(bevel, r - 0.01, h / 2 - 0.01);
  const points: THREE.Vector2[] = [new THREE.Vector2(0, 0)];
  if (b > 0) {
    for (let i = 0; i <= segments; i++) {
      const a = -Math.PI / 2 + (Math.PI / 2) * (i / segments);
      points.push(new THREE.Vector2(r - b + b * Math.cos(a), b + b * Math.sin(a)));
    }
    for (let i = 0; i <= segments; i++) {
      const a = (Math.PI / 2) * (i / segments);
      points.push(new THREE.Vector2(r - b + b * Math.cos(a), h - b + b * Math.sin(a)));
    }
  } else {
    points.push(new THREE.Vector2(r, 0), new THREE.Vector2(r, h));
  }
  points.push(new THREE.Vector2(0, h));
  // Lathe tourne autour de Y : on remet ensuite Y (hauteur) vers Z.
  let geometry: THREE.BufferGeometry = new THREE.LatheGeometry(points, sides).rotateX(Math.PI / 2);
  // Peu de côtés : faces planes (sinon l'éclairage arrondit le prisme).
  if (sides < 16 || segments === 1) geometry = geometry.toNonIndexed();
  geometry.computeVertexNormals();
  return geometry;
}

/** Centre la géométrie et la ramène à un encombrement 1 × 1 × 1. */
/**
 * Lettres en relief : contours de la police (core/text.ts), pleins et trous retrouvés par
 * leur imbrication (three.js), puis extrudés sur l'épaisseur.
 */
function textGeometry(shape: Shape, police: number, depth: number, bevel: number, segments: number): THREE.BufferGeometry | null {
  const text = shape.texte ?? DEFAULT_TEXT;
  const path = new THREE.ShapePath();
  for (const contour of textContours(text, police)) {
    path.moveTo(contour[0].x, contour[0].y);
    for (const p of contour.slice(1)) path.lineTo(p.x, p.y);
    path.lineTo(contour[0].x, contour[0].y);
  }
  const shapes = path.toShapes();
  if (shapes.length === 0) return null;
  if (bevel <= 0) return new THREE.ExtrudeGeometry(shapes, { depth, bevelEnabled: false, curveSegments: 1 });
  // Les lettres sont dessinées à leur taille naturelle puis étirées à la taille de la forme :
  // le biseau (en mm de la forme) est ramené à cette taille naturelle. Le biseau rentre dans
  // le contour (décalage négatif) et dans l'épaisseur : la forme garde ses dimensions.
  const natural = textNaturalSize(text, police);
  const stretch = natural ? (shape.size.x / natural.x + shape.size.y / natural.y) / 2 : 1;
  const inset = bevel / stretch;
  const thickness = Math.min(bevel, depth / 2 - 0.001);
  return new THREE.ExtrudeGeometry(shapes, {
    depth: Math.max(0.001, depth - 2 * thickness),
    curveSegments: 1,
    bevelEnabled: true,
    bevelThickness: thickness,
    bevelSize: inset,
    bevelOffset: -inset,
    bevelSegments: segments,
  });
}

function crownOf(p: (key: Parameters<typeof paramValue>[1]) => number): CrownGear {
  return {
    hauteur: p('hauteur'), dents: p('dents'), largeurBase: p('largeurbase'), hauteurBase: p('hauteurbase'),
    largeurCorps: p('largeurcorps'), hauteurCorps: p('hauteurcorps'), largeurSommet: p('largeursommet'),
    largeurEspace: p('largeurespace'), evasement: p('evasement'), helicoidal: p('helicoidal'),
  };
}

/**
 * Engrenage couronne (« ProGear » de Tinkercad, mesuré sur ses maillages) : chaque dent va de
 * la largeur de base (au pied) à la largeur principale (à la hauteur de base), puis à celle du
 * sommet ; les largeurs sont des arcs mesurés à leur rayon en bas. En montant, tout le profil s'éloigne
 * de l'axe de h × tan(biseau) (mêmes angles) et tourne de h × tan(hélice) / rayon de pied.
 */
function crownGear(g: CrownGear): THREE.BufferGeometry {
  const { pied } = crownRadii(g);
  const rb = pied + g.hauteurBase, rt = rb + g.hauteurCorps;
  const step = (2 * Math.PI) / g.dents;
  const ab = g.largeurBase / 2 / pied, ac = g.largeurCorps / 2 / rb, at = g.largeurSommet / 2 / rt;
  // Profil d'une dent : [décalage de rayon depuis le pied, angle depuis le centre de la dent].
  const tooth: [number, number][] = [
    [0, -ab], [g.hauteurBase, -ac], [g.hauteurBase + g.hauteurCorps, -at],
    [g.hauteurBase + g.hauteurCorps, at], [g.hauteurBase, ac], [0, ab],
  ].filter((p, i, all) => i === 0 || p[0] !== all[i - 1][0] || p[1] !== all[i - 1][1]) as [number, number][];
  const flare = Math.tan((g.evasement * Math.PI) / 180), twist = Math.tan((g.helicoidal * Math.PI) / 180) / pied;
  const ring = (z: number): [number, number][] => {
    const out: [number, number][] = [];
    for (let k = 0; k < g.dents; k++) {
      // Phase mesurée sur Tinkercad : centre de la dent à −¼ de la demi-base.
      const c = k * step - ab / 4 - z * twist;
      for (const [dr, a] of tooth) {
        const r = pied + dr + z * flare;
        out.push([r * Math.cos(c + a), r * Math.sin(c + a)]);
      }
    }
    return out;
  };
  const levels = g.helicoidal === 0 ? 1 : 10;
  const rings = Array.from({ length: levels + 1 }, (_, j) => ring((g.hauteur * j) / levels));
  const n = rings[0].length;
  const positions: number[] = [];
  const indices: number[] = [];
  rings.forEach((pts, j) => pts.forEach(([x, y]) => positions.push(x, y, (g.hauteur * j) / levels)));
  for (let j = 0; j < levels; j++) {
    for (let i = 0; i < n; i++) {
      const a = j * n + i, b = j * n + ((i + 1) % n), c = a + n, d = b + n;
      indices.push(a, b, c, b, d, c);
    }
  }
  for (const [j, reverse] of [[0, true], [levels, false]] as const) {
    const pts = rings[j];
    const faces = THREE.ShapeUtils.triangulateShape(pts.map(([x, y]) => new THREE.Vector2(x, y)), []);
    const base = positions.length / 3;
    for (const [x, y] of pts) positions.push(x, y, (g.hauteur * j) / levels);
    for (const [a, b, c] of faces) indices.push(base + a, ...(reverse ? [base + c, base + b] : [base + b, base + c]));
  }
  return outward(positions, indices);
}

/** Banane : ellipsoïde 40 × 10 × 10 dont l'axe se courbe (voir bananaOffset). */
function banana(courbure: number, steps: number): THREE.BufferGeometry {
  const geometry = new THREE.SphereGeometry(1, 2 * steps, steps);
  geometry.rotateZ(Math.PI / 2);
  geometry.scale(20, 5, 5);
  const pos = geometry.getAttribute('position');
  for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) + bananaOffset(courbure, pos.getX(i)));
  return geometry;
}

/**
 * Engrenage conique (comme « cone metric gear » de Tinkercad, en approché) : contour à
 * développante en bas, réduit en montant vers la pointe du cône primitif (angle `cone`, en
 * degrés depuis l'axe) sur une largeur de denture `width` ; dessus plat. Construit sur 1 mm de
 * haut, puis mis à la taille de la forme.
 */
function bevelGear(module: number, teeth: number, pressure: number, cone: number, width: number): THREE.BufferGeometry {
  const { points } = gearOutline(module, teeth, pressure);
  const pitch = (module * teeth) / 2;
  const k = Math.max(0.1, 1 - (width * Math.sin((cone * Math.PI) / 180)) / pitch);
  const n = points.length;
  const positions: number[] = [];
  const indices: number[] = [];
  const levels = 6;
  for (let j = 0; j <= levels; j++) {
    const s = 1 + ((k - 1) * j) / levels;
    for (const [x, y] of points) positions.push(x * s, y * s, j / levels);
  }
  for (let j = 0; j < levels; j++) {
    for (let i = 0; i < n; i++) {
      const a = j * n + i, b = j * n + ((i + 1) % n), c = a + n, d = b + n;
      indices.push(a, b, c, b, d, c);
    }
  }
  const faces = THREE.ShapeUtils.triangulateShape(points.map(([x, y]) => new THREE.Vector2(x, y)), []);
  for (const [z, s, reverse] of [[0, 1, true], [1, k, false]] as const) {
    const base = positions.length / 3;
    for (const [x, y] of points) positions.push(x * s, y * s, z);
    for (const [a, b, c] of faces) indices.push(base + a, ...(reverse ? [base + c, base + b] : [base + b, base + c]));
  }
  return outward(positions, indices);
}

/**
 * Hélice : la section (esquisse posée, voir helix.ts) balayée le long de l'hélice, `cotes`
 * tranches par tour ; bouts fermés. Les angles vifs de la section (plus de 30°) séparent les
 * faces pour rester nets.
 */
function helix(shape: Shape): THREE.BufferGeometry {
  const h = helixOf(shape);
  const section = helixSection(shape.profil ?? DEFAULT_HELIX_PROFILE, h.esquisse, paramValue(shape, 'qualite'));
  // Section dans le sens direct (aire positive) ; le sens des faces est vérifié à la fin.
  const pts = signedArea(section) < 0 ? [...section].reverse() : section;
  const n = pts.length;
  const steps = Math.max(2, Math.ceil(h.tours * paramValue(shape, 'cotes')));
  const total = 2 * Math.PI * h.tours;
  const positions: number[] = [];
  const indices: number[] = [];
  // Coins : virage de plus de 30° entre les deux côtés voisins.
  const corner = pts.map((p, i) => {
    const a = pts[(i - 1 + n) % n], c = pts[(i + 1) % n];
    const u = { x: p.x - a.x, y: p.y - a.y }, v = { x: c.x - p.x, y: c.y - p.y };
    const cos = (u.x * v.x + u.y * v.y) / ((Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y)) || 1);
    return cos < Math.cos(Math.PI / 6);
  });
  // Suites de points entre deux coins (tout le tour s'il n'y en a pas).
  const runs: number[][] = [];
  const first = corner.indexOf(true);
  if (first < 0) runs.push([...Array(n).keys(), 0]);
  else {
    let run = [first];
    for (let k = 1; k <= n; k++) {
      const i = (first + k) % n;
      run.push(i);
      if (corner[i]) {
        runs.push(run);
        run = [i];
      }
    }
  }
  for (const run of runs) {
    const base = positions.length / 3;
    const m = run.length;
    for (let j = 0; j <= steps; j++) {
      const theta = (total * j) / steps;
      for (const i of run) positions.push(...helixPoint(h, theta, pts[i].x, pts[i].y));
    }
    for (let j = 0; j < steps; j++) {
      for (let i = 0; i < m - 1; i++) {
        const a = base + j * m + i, b = a + 1, c = a + m, d = b + m;
        indices.push(a, b, c, b, d, c);
      }
    }
  }
  const faces = THREE.ShapeUtils.triangulateShape(pts.map((p) => new THREE.Vector2(p.x, p.y)), []);
  for (const [theta, reverse] of [[0, true], [total, false]] as const) {
    const base = positions.length / 3;
    for (const p of pts) positions.push(...helixPoint(h, theta, p.x, p.y));
    for (const [a, b, c] of faces) indices.push(base + a, ...(reverse ? [base + c, base + b] : [base + b, base + c]));
  }
  return outward(positions, indices);
}

/**
 * Tube conique : profil (paroi mesurée à l'horizontale) tourné autour de l'axe vertical, coins
 * doublés pour garder des arêtes nettes. Plein (cône tronqué) si la paroi atteint un rayon.
 */
function taperedTube(bottom: number, top: number, h: number, wall: number, sides: number): THREE.BufferGeometry {
  const ib = bottom - wall, it = top - wall;
  const hollow = ib > 0.01 && it > 0.01;
  // Profil fermé (r, z), chaque coin répété pour séparer les faces.
  const corners: [number, number][] = hollow
    ? [[ib, 0], [bottom, 0], [top, h], [it, h]]
    : [[0, 0], [bottom, 0], [top, h], [0, h]];
  const profile = corners.flatMap((c) => [c, c]);
  profile.push(profile.shift()!);
  const m = profile.length;
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < sides; i++) {
    const a = (2 * Math.PI * i) / sides;
    for (const [r, zz] of profile) positions.push(r * Math.cos(a), r * Math.sin(a), zz);
  }
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    for (let k = 0; k < m; k++) {
      const k2 = (k + 1) % m;
      indices.push(i * m + k, j * m + k, i * m + k2, i * m + k2, j * m + k, j * m + k2);
    }
  }
  return outward(positions, indices);
}

/** Géométrie indexée, faces retournées si besoin pour être tournées vers l'extérieur. */
function outward(positions: number[], indices: number[]): THREE.BufferGeometry {
  let volume = 0;
  const v = (i: number) => new THREE.Vector3(positions[3 * i], positions[3 * i + 1], positions[3 * i + 2]);
  for (let i = 0; i < indices.length; i += 3) volume += v(indices[i]).dot(v(indices[i + 1]).cross(v(indices[i + 2])));
  if (volume < 0) for (let i = 0; i < indices.length; i += 3) [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return geometry;
}

/**
 * Tube cintré : la section (ronde ou carrée, percée d'un trou rond ou carré si la paroi le
 * permet) suit le chemin de `tubePath`. Section décrite par des rayons à angles réguliers (32,
 * multiple de 8 pour garder les coins du carré) ; faces des côtés carrés séparées pour rester
 * nettes ; bouts fermés par triangulation de la section.
 */
function bentTube(h: number, bend: number, angle: number, leadIn: number, leadOut: number, wall: number, outer: number, inner: number): THREE.BufferGeometry {
  const path = tubePath({ hauteur: h, courbure: bend, angle, entree: leadIn, sortie: leadOut });
  const n = 32;
  // Points (u le long de la normale au chemin, w en hauteur) d'un contour de demi-côté r.
  const contour = (r: number, square: boolean): THREE.Vector2[] => Array.from({ length: n }, (_, i) => {
    const a = (2 * Math.PI * i) / n;
    const c = Math.cos(a), s = Math.sin(a);
    const k = square ? r / Math.max(Math.abs(c), Math.abs(s)) : r;
    return new THREE.Vector2(k * c, k * s);
  });
  const outerPts = contour(h / 2, outer === 1);
  const holeR = h / 2 - wall;
  const innerPts = holeR > 0.01 ? contour(holeR, inner === 1) : null;
  const positions: number[] = [];
  const indices: number[] = [];
  const at = (station: (typeof path)[number], p: THREE.Vector2): [number, number, number] =>
    [station.x + station.ty * p.x, station.y - station.tx * p.x, h / 2 + p.y];
  // Bande le long du chemin pour une suite de points (fermée ou non) ; `flip` pour le trou.
  const strip = (pts: THREE.Vector2[], closed: boolean, flip: boolean) => {
    const base = positions.length / 3;
    const m = pts.length;
    for (const station of path) for (const p of pts) positions.push(...at(station, p));
    const segs = closed ? m : m - 1;
    for (let j = 0; j < path.length - 1; j++) {
      for (let i = 0; i < segs; i++) {
        const a = base + j * m + i, b = base + j * m + ((i + 1) % m);
        const c = a + m, d = b + m;
        if (flip) indices.push(a, c, b, b, c, d);
        else indices.push(a, b, c, b, d, c);
      }
    }
  };
  const sides = (pts: THREE.Vector2[], square: boolean, flip: boolean) => {
    if (!square) return strip(pts, true, flip);
    // Carré : un côté par bande (de coin à coin, coins aux rangs n/8, 3n/8…).
    for (let side = 0; side < 4; side++) {
      const from = n / 8 + (side * n) / 4;
      strip(Array.from({ length: n / 4 + 1 }, (_, i) => pts[(from + i) % n]), false, flip);
    }
  };
  sides(outerPts, outer === 1, false);
  if (innerPts) sides(innerPts, inner === 1, true);
  // Bouts : la section triangulée, au début (vers l'arrière) et à la fin.
  const holes = innerPts ? [innerPts] : [];
  const faces = THREE.ShapeUtils.triangulateShape(outerPts, holes);
  const all = [...outerPts, ...(innerPts ?? [])];
  for (const [station, reverse] of [[path[0], true], [path[path.length - 1], false]] as const) {
    const base = positions.length / 3;
    for (const p of all) positions.push(...at(station, p));
    for (const [a, b, c] of faces) indices.push(base + a, ...(reverse ? [base + c, base + b] : [base + b, base + c]));
  }
  return outward(positions, indices);
}

function unitize(geometry: THREE.BufferGeometry): void {
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  geometry.translate(-center.x, -center.y, -center.z).scale(1 / (size.x || 1), 1 / (size.y || 1), 1 / (size.z || 1));
  geometry.computeVertexNormals();
}
