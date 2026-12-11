import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Shape } from '../core/document';
import { customParams, paramValue } from '../core/shapeParams';
import { presetGeometry } from './tinkercadPrimitives';

/**
 * Géométrie d'une forme dont les propriétés sont réglées (biseau, côtés…), construite à sa
 * vraie taille (le biseau reste rond), puis ramenée à 1 × 1 × 1 comme les autres.
 * Mise en cache, la taille et les propriétés faisant la clé.
 */
const cache = new Map<string, THREE.BufferGeometry>();
const CACHE_LIMIT = 300;

export function paramGeometry(shape: Shape): THREE.BufferGeometry | null {
  // La boîte arrondie n'a pas de géométrie de bibliothèque : toujours construite.
  const params = customParams(shape) ?? (shape.kind === 'boitearrondie' ? {} : undefined);
  if (!params) return null;
  const key = `${shape.kind}|${shape.size.x}|${shape.size.y}|${shape.size.z}|${JSON.stringify(params)}`;
  let geometry = cache.get(key);
  if (!geometry) {
    const built = build(shape);
    if (!built) return null;
    unitize(built);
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
      return stretchY(toZUp(presetGeometry('cone', { radiusBottom: r, radiusTop: Math.min(p('sommet'), r), height: z, radialSegments: p('cotes') })));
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
function unitize(geometry: THREE.BufferGeometry): void {
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  geometry.translate(-center.x, -center.y, -center.z).scale(1 / (size.x || 1), 1 / (size.y || 1), 1 / (size.z || 1));
  geometry.computeVertexNormals();
}
