import { describe, expect, it } from 'vitest';
import { encodePositions } from '../src/core/meshData';
import type { Shape } from '../src/core/document';
import { geometryOf } from '../src/view/shapeGeometry';

describe('géométrie des groupes', () => {
  it('affiche un groupe contenant un gros maillage sans dépasser la pile', () => {
    // Environ 70 000 triangles : « push(...points) » dépassait la pile d'appels.
    const n = 70_000 * 9;
    const positions = new Float32Array(n);
    for (let i = 0; i < n; i += 9) {
      const x = (i / 9) % 300;
      const y = Math.floor(i / 9 / 300);
      positions.set([x, y, 0, x + 1, y, 0, x, y + 1, 1], i);
    }
    const mesh: Shape = {
      id: 2, kind: 'maillage', name: 'gros', position: { x: 0, y: 0, z: 0 }, size: { x: 300, y: 240, z: 1 },
      rotation: { x: 0, y: 0, z: 0 }, color: '#3080c0', hole: false, maillage: encodePositions(positions),
    } as Shape;
    const group = { ...mesh, id: 1, kind: 'groupe', name: 'groupe', enfants: [mesh], maillage: undefined } as Shape;
    const geometry = geometryOf(group);
    expect(geometry.getAttribute('position').count).toBe(70_000 * 3);
  });
});
