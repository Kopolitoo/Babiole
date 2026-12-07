import * as THREE from 'three';

/**
 * Géométries approchées des formes de base Tinkercad, dans leur repère local :
 * Y vers le haut, base en y = 0, centrées en x et z. La matrice du nœud fait le reste.
 * Les dimensions par défaut (20 mm) sont celles des formes de Tinkercad.
 * Approximations connues : arrondis des boîtes et biseaux ignorés ; toit, coin,
 * demi-cylindre et pyramide reconstruits d'après leur encombrement.
 */

const num = (params: Record<string, unknown>, key: string, fallback: number): number => {
  const v = params[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
};

const onFloor = (g: THREE.BufferGeometry, height: number): THREE.BufferGeometry => g.translate(0, height / 2, 0);

function prism(points: [number, number][], depth: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
}

export function presetGeometry(id: string, params: Record<string, unknown>): THREE.BufferGeometry | null {
  const segments = (key: string, fallback: number) => Math.max(3, Math.round(num(params, key, fallback)));
  switch (id) {
    case 'box': {
      const w = num(params, 'width', 20), h = num(params, 'height', 20), d = num(params, 'depth', 20);
      return onFloor(new THREE.BoxGeometry(w, h, d), h);
    }
    case 'cylinder':
    case 'cone': {
      const rb = num(params, 'radiusBottom', 10);
      const rt = num(params, 'radiusTop', id === 'cone' ? 0 : rb);
      const h = num(params, 'height', 20);
      return onFloor(new THREE.CylinderGeometry(rt, rb, h, segments('radialSegments', 32)), h);
    }
    case 'polygon': {
      const r = num(params, 'radius', 10), h = num(params, 'height', 20);
      return onFloor(new THREE.CylinderGeometry(r, r, h, segments('radialSegments', 6)), h);
    }
    case 'sphere': {
      const r = num(params, 'radius', 10), v = segments('verticalSegments', 18);
      return new THREE.SphereGeometry(r, v * 2, v).translate(0, r, 0);
    }
    case 'halfSphere': {
      // Profil fermé (quart de cercle + base) : volume étanche, utilisable pour les trous.
      const r = num(params, 'radius', 10);
      const points = [new THREE.Vector2(0, 0)];
      for (let i = 0; i <= 16; i++) {
        const a = (Math.PI / 2) * (i / 16);
        points.push(new THREE.Vector2(r * Math.cos(a), r * Math.sin(a)));
      }
      points[points.length - 1].x = 0;
      return new THREE.LatheGeometry(points, 48);
    }
    case 'halfCylinder': {
      // Demi-disque posé sur sa face plate, allongé selon z.
      const r = num(params, 'radius', 10), length = num(params, 'height', 20);
      const shape = new THREE.Shape().moveTo(r, 0).absarc(0, 0, r, 0, Math.PI, false).lineTo(r, 0);
      return new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false, curveSegments: 32 }).translate(0, 0, -length / 2);
    }
    case 'torus': {
      const R = num(params, 'radius', 7.5), t = num(params, 'tube', 2.5);
      return new THREE.TorusGeometry(R, t, segments('tubularSegments', 24), segments('radialSegments', 24) * 2)
        .rotateX(-Math.PI / 2)
        .translate(0, t, 0);
    }
    case 'tube2': {
      const r = num(params, 'radius', 10), th = num(params, 'thickness', 2), h = num(params, 'height', 20);
      const n = segments('segments', 64);
      const shape = new THREE.Shape().absarc(0, 0, r, 0, Math.PI * 2, false);
      if (th < r) shape.holes.push(new THREE.Path().absarc(0, 0, r - th, 0, Math.PI * 2, true));
      return new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false, curveSegments: n }).rotateX(-Math.PI / 2);
    }
    case 'paraboloid': {
      const r = num(params, 'radius', 10), h = num(params, 'height', 20);
      const points = Array.from({ length: 25 }, (_, i) => {
        const y = (h * i) / 24;
        return new THREE.Vector2(r * Math.sqrt(Math.max(0, 1 - y / h)), y);
      });
      points.unshift(new THREE.Vector2(0, 0));
      return new THREE.LatheGeometry(points, segments('radialSegments', 24) * 2);
    }
    case 'roof':
      // Encombrement observé : x ±10, y 0…10, z 0…20.
      return prism([[-10, 0], [10, 0], [0, 10]], 20);
    case 'wedge':
      // Rampe : pleine hauteur à l'arrière, nulle à l'avant.
      return prism([[-10, 0], [10, 0], [-10, 20]], 20).rotateY(-Math.PI / 2).translate(-10, 0, 0);
    case 'pyramid': {
      const sides = segments('side', 4);
      return onFloor(new THREE.CylinderGeometry(0, 10 / Math.cos(Math.PI / sides), 20, sides).rotateY(Math.PI / sides), 20);
    }
    default:
      return null;
  }
}
