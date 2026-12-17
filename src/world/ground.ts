import type { Campus } from './types';
import { distToPolyline, pointInRing } from './geo';

/**
 * Height of the walkable surface under (x, z), matching the flat layers campus.ts draws: footpath / road ribbons at
 * 0.12–0.13, then the area patches (pitch 0.08, parking 0.07, garden 0.06, wood 0.04) over the 0.02 lawn.
 * Cached on a 1 m grid, so the per-frame lookup is a Map hit.
 */
const AREA_Y: Record<string, number> = { pitch: 0.08, parking: 0.07, garden: 0.06, wood: 0.04 };
const LAWN_Y = 0.02;

export function makeGround(campus: Campus) {
  const paths = campus.paths.map((p) => {
    const pad = p.width / 2;
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    for (const [x, z] of p.points) { a = Math.min(a, x - pad); b = Math.min(b, z - pad); c = Math.max(c, x + pad); d = Math.max(d, z + pad); }
    return { p, box: [a, b, c, d] as const, y: p.kind === 'service' ? 0.12 : 0.13 };
  });
  const areas = campus.areas.filter((a) => a.kind in AREA_Y);
  const cache = new Map<number, number>();

  const compute = (x: number, z: number) => {
    let y = LAWN_Y;
    for (const { p, box, y: py } of paths) {
      if (py <= y || x < box[0] || x > box[2] || z < box[1] || z > box[3]) continue;
      if (distToPolyline(x, z, p.points) <= p.width / 2) y = py;
    }
    if (y > LAWN_Y) return y;
    for (const a of areas) {
      const ay = AREA_Y[a.kind];
      if (ay > y && pointInRing(x, z, a.ring) && !a.holes.some((h) => pointInRing(x, z, h))) y = ay;
    }
    return y;
  };

  return (x: number, z: number) => {
    const key = (Math.round(x) + 5000) * 10000 + Math.round(z) + 5000;
    let y = cache.get(key);
    if (y === undefined) { y = compute(Math.round(x), Math.round(z)); cache.set(key, y); }
    return y;
  };
}
