import type { Campus } from '../world/types';
import type { Collision } from '../world/collision';
import { closestOnSegment, distToPolyline, pointInRing, ringCentroid, type Ring, type Vec2 } from '../world/geo';
import { WINGS } from '../content/quests';

/**
 * Named spots that quests and shops point at. Buildings count as "reached" when you are within
 * DOOR_M of the footprint, since you can't walk inside a solid footprint.
 */
export interface Place {
  id: string;
  name: string;
  /** Footprint (buildings) or outline (areas). Point places have none. */
  ring?: Ring;
  center: Vec2;
  /** A walkable spot just outside the place, used for markers and waypoints. */
  door: Vec2;
  /** For point places (and as the extra margin around rings). */
  radius: number;
  /** Yaw (rad) whoever stands here faces; set for club spots. */
  face?: number;
}

const DOOR_M = 6;

/** Place id → OSM building/area name. */
const NAMED: Record<string, string> = {
  lt1: 'Lecture Theatre 1', lt2: 'Lecture Theatre 2', lt3: 'Lecture Theatre 3',
  cafeteria: 'Cafeteria Building', nescafe: 'NesCafe', rc: 'Resource Centre',
  fb1: 'Faculty Block 1', fb2: 'Faculty Block 2', fb3: 'Faculty Block 3', fb4: 'Faculty Block 4',
  oat: 'OAT', sac1: 'Student Activity Center 1', sac2: 'Student Activity Center 2', admin: 'Admin',
  cep: 'CEP Block', lab: 'Lab Building', clinic: 'DAU General Clinic',
  ground: 'Ground', pond: 'Lotus Pond', tulip: 'Tulip Garden', ltparking: 'LT Parking',
};
for (const w of WINGS) NAMED[`wing-${w.id}`] = w.building;

export const LT_IDS = ['lt1', 'lt2', 'lt3'];
export const FB_IDS = ['fb1', 'fb2', 'fb3', 'fb4'];

export class Places {
  readonly all = new Map<string, Place>();

  constructor(private campus: Campus, private collision: Collision) {
    for (const [id, name] of Object.entries(NAMED)) {
      const b = campus.buildings.find((x) => x.name === name);
      const a = b ? null : campus.areas.find((x) => x.name === name);
      const ring = b?.footprint ?? a?.ring;
      if (!ring) continue;
      const center = ringCentroid(ring);
      this.all.set(id, { id, name: name === 'Cafeteria Building' ? 'Cafeteria' : name, ring, center, door: b ? this.doorOf(ring, center) : this.freeNear(this.edgePoint(ring, center), 3), radius: b ? DOOR_M : 3 });
    }
    const g = campus.gate?.points;
    if (g) {
      const mid = g[Math.floor(g.length / 2)];
      const inside: Vec2 = this.freeNear([mid[0] - 8, mid[1]], 2);
      this.all.set('gate', { id: 'gate', name: 'Main Gate', center: inside, door: inside, radius: 12 });
    }
  }

  get(id: string) { return this.all.get(id); }

  /** Add a point place (shops). */
  addPoint(id: string, name: string, at: Vec2, radius: number) {
    const p = this.freeNear(at, 2);
    const place: Place = { id, name, center: p, door: p, radius };
    this.all.set(id, place);
    return place;
  }

  inside(p: Place, x: number, z: number): boolean {
    if (!p.ring) return Math.hypot(p.center[0] - x, p.center[1] - z) <= p.radius;
    if (Math.abs(p.center[0] - x) > 400 || Math.abs(p.center[1] - z) > 400) return false;
    return pointInRing(x, z, p.ring) || distToPolyline(x, z, [...p.ring, p.ring[0]]) <= p.radius;
  }

  /** The closest of several places to (x, z), by door distance. */
  nearest(ids: string[], x: number, z: number): Place | null {
    let best: Place | null = null, bd = Infinity;
    for (const id of ids) {
      const p = this.all.get(id);
      if (!p) continue;
      const d = Math.hypot(p.door[0] - x, p.door[1] - z);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  /** A walkable spot at most `max` metres from `at`, searching outward in a spiral. */
  freeNear(at: Vec2, max = 30): Vec2 {
    if (!this.collision.isBlocked(at[0], at[1], 0.8)) return at;
    for (let r = 1; r <= Math.max(max, 30); r += 1)
      for (let a = 0; a < 16; a++) {
        const x = at[0] + Math.cos((a / 16) * Math.PI * 2) * r, z = at[1] + Math.sin((a / 16) * Math.PI * 2) * r;
        if (!this.collision.isBlocked(x, z, 0.8)) return [x, z];
      }
    return at;
  }

  /** The footprint edge point facing the nearest footpath, pushed 2.5 m out: a believable "front door". */
  doorOf(ring: Ring, center: Vec2 = ringCentroid(ring)): Vec2 {
    let near: Vec2 = center, nd = Infinity;
    for (const path of this.campus.paths)
      for (let i = 1; i < path.points.length; i++) {
        const c = closestOnSegment(center[0], center[1], path.points[i - 1], path.points[i]);
        if (c.d2 < nd && !pointInRing(c.x, c.z, ring)) { nd = c.d2; near = [c.x, c.z]; }
      }
    return this.freeNear(this.edgePoint(ring, near, 2.5), 8);
  }

  /** Closest point on `ring` to `toward`, pushed `out` metres away from the ring's centre. */
  edgePoint(ring: Ring, toward: Vec2, out = 0): Vec2 {
    let best = { x: ring[0][0], z: ring[0][1], d2: Infinity };
    for (let i = 0; i < ring.length; i++) {
      const c = closestOnSegment(toward[0], toward[1], ring[i], ring[(i + 1) % ring.length]);
      if (c.d2 < best.d2) best = c;
    }
    const [cx, cz] = ringCentroid(ring);
    const dx = best.x - cx, dz = best.z - cz, len = Math.hypot(dx, dz) || 1;
    return [best.x + (dx / len) * out, best.z + (dz / len) * out];
  }
}
