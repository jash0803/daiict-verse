import { closestOnSegment, distToPolyline, pointInRing, ringBounds, type Ring, type Vec2 } from './geo';

interface Solid { ring: Ring; minX: number; maxX: number; minZ: number; maxZ: number; footOpen?: boolean }

const CELL = 16;

/**
 * 2D circle-vs-polygon collision against building footprints, bucketed in a
 * uniform grid. No physics engine.
 */
export class Collision {
  private grid = new Map<string, Solid[]>();
  /** The perimeter wall as solid segments, with the gate opening left clear (matches the rendered wall). */
  private walls: { a: Vec2; b: Vec2; minX: number; maxX: number; minZ: number; maxZ: number }[] = [];
  /** How far the player may roam outside the wall. */
  private outer: Ring;
  constructor(solids: Ring[], private boundary: Ring, gateLine?: Vec2[], outsideMargin = 140, footOpen: Ring[] = []) {
    for (let i = 0; i < boundary.length; i++) {
      const A = boundary[i], B = boundary[(i + 1) % boundary.length];
      const n = Math.max(1, Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1]) / 2));
      let start = -1;
      const lerp = (t: number): Vec2 => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t];
      for (let k = 0; k <= n; k++) {
        const mid = lerp((k + 0.5) / n);
        const keep = k < n && !(gateLine && distToPolyline(mid[0], mid[1], gateLine) < 1.5);
        if (keep && start < 0) start = k;
        if (!keep && start >= 0) {
          const a = lerp(start / n), b = lerp(k / n);
          this.walls.push({ a, b, minX: Math.min(a[0], b[0]), maxX: Math.max(a[0], b[0]), minZ: Math.min(a[1], b[1]), maxZ: Math.max(a[1], b[1]) });
          start = -1;
        }
      }
    }
    const bb = ringBounds(boundary), m = outsideMargin;
    this.outer = [[bb.minX - m, bb.minZ - m], [bb.maxX + m, bb.minZ - m], [bb.maxX + m, bb.maxZ + m], [bb.minX - m, bb.maxZ + m]];
    const open = new Set(footOpen);
    for (const ring of [...solids, ...footOpen]) {
      const s = { ring, ...ringBounds(ring), footOpen: open.has(ring) };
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

  /** Add a temporary solid (for example an event stage). Returns a function that removes it again. */
  addSolid(ring: Ring): () => void {
    const s: Solid = { ring, ...ringBounds(ring) }, keys: string[] = [];
    for (let cx = Math.floor(s.minX / CELL); cx <= Math.floor(s.maxX / CELL); cx++)
      for (let cz = Math.floor(s.minZ / CELL); cz <= Math.floor(s.maxZ / CELL); cz++) {
        const k = cx + ',' + cz;
        (this.grid.get(k) ?? this.grid.set(k, []).get(k)!).push(s);
        keys.push(k);
      }
    return () => { for (const k of keys) { const l = this.grid.get(k), i = l ? l.indexOf(s) : -1; if (i >= 0) l!.splice(i, 1); } };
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

  /**
   * Push a circle out of any overlapping footprint; returns the corrected position.
   * `outside` lets it roam beyond the campus wall (the player); otherwise it is kept inside (NPCs).
   * The wall itself is always solid, so the gate is the only way through.
   */
  resolve(x: number, z: number, r: number, outside = false, onFoot = false): Vec2 {
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;
      for (const s of this.near(x, z, r)) {
        if (onFoot && s.footOpen) continue;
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
      const wr = r + 0.15; // wall is 0.3 m thick
      for (const w of this.walls) {
        if (x < w.minX - wr || x > w.maxX + wr || z < w.minZ - wr || z > w.maxZ + wr) continue;
        const c = closestOnSegment(x, z, w.a, w.b);
        if (c.d2 >= wr * wr) continue;
        const d = Math.sqrt(c.d2) || 1e-6;
        x = c.x + ((x - c.x) / d) * wr;
        z = c.z + ((z - c.z) / d) * wr;
        moved = true;
      }
      if (!moved) break;
    }
    // Stay inside the campus wall (NPCs) or the outside play area (player).
    const limit = outside ? this.outer : this.boundary;
    if (!pointInRing(x, z, limit)) {
      let best = { x, z, d2: Infinity };
      const b = limit;
      for (let i = 0, j = b.length - 1; i < b.length; j = i++) {
        const c = closestOnSegment(x, z, b[j], b[i]);
        if (c.d2 < best.d2) best = c;
      }
      x = best.x; z = best.z;
    }
    return [x, z];
  }
}
