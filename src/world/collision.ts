import { closestOnSegment, pointInRing, ringBounds, type Ring, type Vec2 } from './geo';

interface Solid { ring: Ring; minX: number; maxX: number; minZ: number; maxZ: number }

const CELL = 16;

/**
 * 2D circle-vs-polygon collision against building footprints, bucketed in a
 * uniform grid. No physics engine.
 */
export class Collision {
  private grid = new Map<string, Solid[]>();
  constructor(solids: Ring[], private boundary: Ring) {
    for (const ring of solids) {
      const s = { ring, ...ringBounds(ring) };
      for (let cx = Math.floor(s.minX / CELL); cx <= Math.floor(s.maxX / CELL); cx++)
        for (let cz = Math.floor(s.minZ / CELL); cz <= Math.floor(s.maxZ / CELL); cz++) {
          const k = cx + ',' + cz;
          (this.grid.get(k) ?? this.grid.set(k, []).get(k)!).push(s);
        }
    }
  }

  private near(x: number, z: number, r: number): Set<Solid> {
    const out = new Set<Solid>();
    for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++)
      for (let cz = Math.floor((z - r) / CELL); cz <= Math.floor((z + r) / CELL); cz++)
        for (const s of this.grid.get(cx + ',' + cz) ?? []) out.add(s);
    return out;
  }

  isBlocked(x: number, z: number, r: number): boolean {
    for (const s of this.near(x, z, r)) {
      if (x < s.minX - r || x > s.maxX + r || z < s.minZ - r || z > s.maxZ + r) continue;
      if (pointInRing(x, z, s.ring) || this.edgeDist2(x, z, s.ring).d2 < r * r) return true;
    }
    return false;
  }

  private edgeDist2(x: number, z: number, ring: Ring) {
    let best = { x, z, d2: Infinity };
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const c = closestOnSegment(x, z, ring[j], ring[i]);
      if (c.d2 < best.d2) best = c;
    }
    return best;
  }

  /** Push a circle out of any overlapping footprint; returns the corrected position. */
  resolve(x: number, z: number, r: number): Vec2 {
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;
      for (const s of this.near(x, z, r)) {
        if (x < s.minX - r || x > s.maxX + r || z < s.minZ - r || z > s.maxZ + r) continue;
        const insideRing = pointInRing(x, z, s.ring);
        const c = this.edgeDist2(x, z, s.ring);
        if (!insideRing && c.d2 >= r * r) continue;
        const d = Math.sqrt(c.d2) || 1e-6;
        let nx = (x - c.x) / d, nz = (z - c.z) / d;
        if (insideRing) { nx = -nx; nz = -nz; }
        x = c.x + nx * r;
        z = c.z + nz * r;
        moved = true;
      }
      if (!moved) break;
    }
    // Stay inside the campus wall.
    if (!pointInRing(x, z, this.boundary)) {
      let best = { x, z, d2: Infinity };
      const b = this.boundary;
      for (let i = 0, j = b.length - 1; i < b.length; j = i++) {
        const c = closestOnSegment(x, z, b[j], b[i]);
        if (c.d2 < best.d2) best = c;
      }
      x = best.x; z = best.z;
    }
    return [x, z];
  }
}
