import * as THREE from 'three';
import type { Shape, ShapeKind } from '../core/document';
import { decodePositions } from '../core/meshData';
import { shapeSpec } from '../core/shapes';
import { presetGeometry } from './tinkercadPrimitives';
import { groupGeometry } from './groupGeometry';
import { paramEdges, paramGeometry } from './paramGeometry';

/**
 * Géométries unitaires (encombrement 1 × 1 × 1 mm, centrées, Z vers le haut)
 * tirées des formes Tinkercad ; chaque forme les met à l'échelle de sa taille.
 */
const unit = new Map<ShapeKind, THREE.BufferGeometry>();
const edges = new Map<ShapeKind, THREE.BufferGeometry>();

export function unitGeometry(kind: ShapeKind): THREE.BufferGeometry {
  let geometry = unit.get(kind);
  if (!geometry) {
    const { id, params } = shapeSpec(kind).preset;
    geometry = (presetGeometry(id, params) ?? new THREE.BoxGeometry(20, 20, 20)).rotateX(Math.PI / 2); // Y-haut → Z-haut
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    geometry.translate(-center.x, -center.y, -center.z).scale(1 / size.x, 1 / size.y, 1 / size.z);
    geometry.computeVertexNormals();
    unit.set(kind, geometry);
  }
  return geometry;
}

const meshes = new Map<string, THREE.BufferGeometry>();

/** Géométrie unitaire d'une forme : celle de son type, ou son propre maillage (objet importé). */
/** Formes sans géométrie de bibliothèque : toujours construites d'après leurs propriétés. */
const ALWAYS_BUILT = new Set<ShapeKind>(['boitearrondie', 'engrenage', 'filetage', 'extrusion', 'pivot', 'tore', 'texte', 'engrenagetc', 'filetagetc', 'tubecintre', 'tubeconique', 'helice', 'engrenageconique', 'engrenagecouronne', 'banane']);

/**
 * Géométrie d'une forme. Une forme dont le calcul échoue s'affiche en boîte plutôt que
 * d'interrompre l'affichage (et l'import ou l'annulation en cours) de toute la scène.
 */
export function geometryOf(shape: Shape): THREE.BufferGeometry {
  try {
    return buildGeometry(shape);
  } catch (error) {
    console.error(`Géométrie de la forme ${shape.id} impossible`, error);
    return unitGeometry('boite');
  }
}

function buildGeometry(shape: Shape): THREE.BufferGeometry {
  if (shape.kind === 'groupe') return groupGeometry(shape, geometryOf);
  if (shape.kind !== 'maillage') return ((shape.parametres || ALWAYS_BUILT.has(shape.kind)) && paramGeometry(shape)) || unitGeometry(shape.kind);
  const data = shape.maillage ?? '';
  let geometry = meshes.get(data);
  if (!geometry) {
    geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(decodePositions(data), 3));
    geometry.computeVertexNormals();
    meshes.set(data, geometry);
  }
  return geometry;
}

/** Arêtes d'une forme : celles de son type, ou de sa géométrie quand ses propriétés sont réglées. */
export function edgesOf(shape: Shape): THREE.BufferGeometry {
  // Tige filetée : ses milliers de facettes donneraient des arêtes partout (et un calcul lent) ;
  // on garde le cadre comme pour les formes rondes.
  if (shape.kind === 'filetage' || shape.kind === 'filetagetc' || shape.kind === 'engrenagetc' || shape.kind === 'tubeconique' || shape.kind === 'engrenageconique' || shape.kind === 'engrenagecouronne') return unitEdges('cylindre');
  // Tube cintré : le cadre de son encombrement.
  if (shape.kind === 'tubecintre' || shape.kind === 'helice' || shape.kind === 'banane') return unitEdges('boite');
  // Texte : le cadre, pas le contour de chaque lettre.
  if (shape.kind === 'texte') return unitEdges('boite');
  if (shape.kind === 'extrusion' || shape.kind === 'pivot') {
    const built = paramGeometry(shape);
    return built ? paramEdges(built) : unitEdges('boite');
  }
  const custom = shape.parametres && shape.kind !== 'sphere' && shape.kind !== 'paraboloide' ? paramGeometry(shape) : null;
  return custom ? paramEdges(custom) : unitEdges(shape.kind);
}

/** Arêtes vives montrées autour d'une forme sélectionnée (cadre pour les formes toutes rondes). */
export function unitEdges(kind: ShapeKind): THREE.BufferGeometry {
  let geometry = edges.get(kind);
  if (!geometry) {
    if (kind === 'maillage' || kind === 'groupe') {
      geometry = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
      edges.set(kind, geometry);
      return geometry;
    }
    // Formes rondes : un simple cadre.
    const smooth = kind === 'sphere' || kind === 'paraboloide' || kind === 'tore' || kind === 'demisphere';
    geometry = new THREE.EdgesGeometry(smooth ? new THREE.BoxGeometry(1, 1, 1) : unitGeometry(kind), 30);
    edges.set(kind, geometry);
  }
  return geometry;
}
