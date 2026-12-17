/**
 * The Ground's event stage: one shared spot and one shared structure for every big night on the Ground (Synapse
 * pronite, Navratri garba, i.Fest). Owner's call (2026-12-17): the stage stands at the **south goal post, in front
 * of SAC1 (behind the OAT)**, on the pitch side of the goal (the goal is hidden behind it), facing north up the pitch. Every event uses the same deck and truss and only changes
 * the decoration.
 *
 * This file lives in `src/events/shared/` so the events engine's `import.meta.glob('../events/*.ts')` never treats it
 * as an event module.
 *
 * Stage space: origin at the deck centre on the ground, +z towards the audience (north), +x is world west (the
 * crowd's right). The deck spans x ∈ [-8, 8], z ∈ [-3.5, 3.5].
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Ring, Vec2 } from '../../world/geo';

/** Shared dimensions (the Navratri v1 stage's, which every event now shares). */
export const STAGE = {
  width: 16,
  depth: 7,
  deck: 1.4,
  trussH: 9.6,
  towerX: 8.4,
  towerZ: 3.1,
  /** Lower front bar (spots, banners). */
  barY: 7.4,
  barZ: 1.4,
} as const;

/** Football pitch frame of the Ground (src/buildings/grounds-sports.ts): 96 m long, running north–south. */
const PITCH_HALF = 48;
/** Gap between the deck's back edge and the south goal line. The stage stands on the pitch side of the goal, so the
 *  goal is hidden behind the masking wall instead of standing between the stage and the crowd (owner, 2026-12-17). */
const GOAL_CLEAR = 0.8;

export interface GroundStage {
  /** Deck centre (world, ground level). */
  x: number;
  z: number;
  /** Rotation about Y that maps stage space to world (stage +z → `facing`). */
  yaw: number;
  /** Unit vector from the stage towards the audience (north). */
  facing: Vec2;
  /** Stage space → world. */
  toWorld(lx: number, lz: number): Vec2;
  /** World → stage space. */
  toLocal(x: number, z: number): Vec2;
  /** World point `d` m in front of the deck front, `side` m to stage-space +x. */
  front(d: number, side?: number): Vec2;
}

/** Area-weighted centroid, the same formula grounds-sports.ts uses to lay out the pitch. */
function centroid(ring: Ring): Vec2 {
  let a = 0, x = 0, z = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x0, z0] = ring[i], [x1, z1] = ring[(i + 1) % ring.length];
    const c = x0 * z1 - x1 * z0;
    a += c; x += (x0 + x1) * c; z += (z0 + z1) * c;
  }
  return [x / (3 * a), z / (3 * a)];
}

/** The stage pose from the Ground's OSM outline (`ctx.places.get('ground').ring`). */
export function groundStage(groundRing: Ring): GroundStage {
  const [cx, cz] = centroid(groundRing);
  // The pitch's local +x is world +z (south); the south goal line is at cz + 48. The deck sits just north of it.
  const x = cx, z = cz + PITCH_HALF - GOAL_CLEAR - STAGE.depth / 2;
  const facing: Vec2 = [0, -1];
  const yaw = Math.atan2(facing[0], facing[1]);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const toWorld = (lx: number, lz: number): Vec2 => [x + lx * c + lz * s, z - lx * s + lz * c];
  const toLocal = (wx: number, wz: number): Vec2 => { const dx = wx - x, dz = wz - z; return [dx * c - dz * s, dx * s + dz * c]; };
  return { x, z, yaw, facing, toWorld, toLocal, front: (d, side = 0) => toWorld(side, STAGE.depth / 2 + d) };
}

// ---------------------------------------------------------------- the shared structure

export interface ShellOptions {
  /** Deck top colour (Synapse black, Navratri gold, i.Fest blue). */
  carpet?: string;
  /** Deck skirt and masking wall colour. */
  skirt?: string;
  /** Lip trim colour along the deck front. */
  trim?: string;
  truss?: string;
  /** Black masking wall behind the set (default on). */
  wall?: boolean;
}

/** Vertex-colour helper: non-indexed, no uv, so the result merges with any event's own parts. */
export function paintGeo(g: THREE.BufferGeometry, color: string): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  if (out !== g) g.dispose();
  out.deleteAttribute('uv');
  const c = new THREE.Color(color), n = out.getAttribute('position').count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  out.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return out;
}

const up = new THREE.Vector3(0, 1, 0);
/** A thin box from a to b (truss chords and rungs). */
export function rodGeo(a: THREE.Vector3, b: THREE.Vector3, t: number): THREE.BufferGeometry {
  const len = a.distanceTo(b);
  const q = new THREE.Quaternion().setFromUnitVectors(up, b.clone().sub(a).normalize());
  return new THREE.BoxGeometry(t, len, t).applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)));
}

/** A square box truss from a to b: 4 chords and zig-zag rungs. `half` is the half-width. */
export function trussGeo(out: THREE.BufferGeometry[], a: THREE.Vector3, b: THREE.Vector3, color: string, half = 0.2) {
  const dir = b.clone().sub(a).normalize();
  const side = Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const u = side.clone().cross(dir).normalize().multiplyScalar(half), v = dir.clone().cross(u).normalize().multiplyScalar(half);
  const corners = [u.clone().add(v), u.clone().sub(v), u.clone().negate().sub(v), u.clone().negate().add(v)];
  for (const c of corners) out.push(paintGeo(rodGeo(a.clone().add(c), b.clone().add(c), 0.06), color));
  const n = Math.max(1, Math.round(a.distanceTo(b) / 0.9));
  for (let i = 0; i < n; i++) {
    const p0 = a.clone().lerp(b, i / n), p1 = a.clone().lerp(b, (i + 1) / n);
    for (let k = 0; k < 4; k++) out.push(paintGeo(rodGeo(p0.clone().add(corners[k]), p1.clone().add(corners[(k + 1) % 4]), 0.03), color));
  }
}

const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

/**
 * The shared stage in stage space: deck with skirt and lip trim, steps at stage left, the black masking wall,
 * four truss towers with the roof frame and the lower front bar, and speaker stacks on the grass.
 * Returns vertex-coloured, non-indexed, uv-less parts; merge them with the event's decoration into one mesh.
 */
export function stageShell(o: ShellOptions = {}): THREE.BufferGeometry[] {
  const { width: W, depth: D, deck: H, trussH: TH, towerX: TX, towerZ: TZ, barY, barZ } = STAGE;
  const skirt = o.skirt ?? '#151518', truss = o.truss ?? '#2a2a2e';
  const s: THREE.BufferGeometry[] = [];
  s.push(paintGeo(box(W, H - 0.04, D, 0, (H - 0.04) / 2, 0), skirt));
  s.push(paintGeo(box(W, 0.04, D, 0, H - 0.02, 0), o.carpet ?? '#1d1d22'));
  s.push(paintGeo(box(W + 0.1, 0.08, 0.1, 0, H - 0.04, D / 2 + 0.02), o.trim ?? '#3a3a40'));
  for (let i = 0; i < 3; i++) s.push(paintGeo(box(1.6, (i + 1) * (H / 4), 0.45, -6.8, ((i + 1) * H) / 8, D / 2 + (2 - i) * 0.45 + 0.22), skirt));
  if (o.wall !== false) s.push(paintGeo(box(W, 6, 0.15, 0, H + 3, -D / 2 + 0.1), '#0d0d10'));
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  for (const tx of [-TX, TX]) for (const tz of [-TZ, TZ]) trussGeo(s, V(tx, 0, tz), V(tx, TH, tz), truss);
  for (const tz of [-TZ, TZ]) trussGeo(s, V(-TX - 0.2, TH, tz), V(TX + 0.2, TH, tz), truss);
  for (const tx of [-TX, TX]) trussGeo(s, V(tx, TH, -TZ), V(tx, TH, TZ), truss);
  trussGeo(s, V(-TX + 0.2, barY, barZ), V(TX - 0.2, barY, barZ), truss, 0.15);
  for (const tx of [-TX + 0.2, TX - 0.2]) s.push(paintGeo(rodGeo(V(tx, barY, barZ), V(tx, TH, barZ), 0.03), truss));
  // ground stacks either side of the deck
  for (const x of [-9.6, 9.6]) {
    s.push(paintGeo(box(1.3, 3.2, 1.1, x, 1.6, 2.2), '#141417'));
    for (const y of [0.7, 1.6, 2.5]) s.push(paintGeo(new THREE.CylinderGeometry(0.34, 0.34, 0.04, 14).rotateX(Math.PI / 2).translate(x, y, 2.77), '#2c2c33'));
  }
  return s;
}

/** Crowd barricade across the front, `d` m from the deck front, with a centre aisle (Synapse photo 05). */
export function barricade(d = 3.9, half = 12): THREE.BufferGeometry[] {
  const s: THREE.BufferGeometry[] = [], z = STAGE.depth / 2 + d;
  for (const sx of [-1, 1]) {
    const x0 = sx * 0.9, x1 = sx * half, len = Math.abs(x1 - x0), mid = (x0 + x1) / 2, n = Math.round(len);
    s.push(paintGeo(box(len, 1.0, 0.05, mid, 0.62, z), '#7d838a'));
    s.push(paintGeo(box(len, 0.07, 0.12, mid, 1.15, z), '#a9afb6'));
    s.push(paintGeo(box(len, 0.06, 0.7, mid, 0.03, z - 0.3), '#5f656b'));
    for (let i = 0; i <= n; i++) s.push(paintGeo(box(0.06, 1.15, 0.06, x0 + (sx * i * len) / n, 0.57, z), '#a9afb6'));
  }
  return s;
}

/** Merge painted parts (all non-indexed, position/normal/color). */
export function mergePainted(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  return g;
}
