/**
 * Grounds & sports (item #14): the big oval Ground, the two outdoor basketball courts and the volleyball courts,
 * all in the south-west corner of campus, with SAC1 just south of the Ground and SAC2 to its east. See refs/buildings/grounds-sports/NOTES.md.
 *
 * OSM: Ground w339734739 (≈14,000 m² oval, ≈135 m across), basketball w396824081 / w396824082 (two ≈19 × 33 m
 * slabs, staggered), volleyball w1416039825 (≈20 × 34 m murram patch west of SAC1, with a notch towards SAC1).
 *
 * - Ground: grass with a dirt walking track round the edge and a white boundary line. A football pitch runs
 *   north–south (gallery Campus 27_2: goal in front of SAC1), with full markings and two white goals with nets.
 *   The bare cricket square sits in the middle with a clay 22-yard strip, creases and stumps (NAAC sports photos).
 *   Four floodlight masts and lamp posts stand on the track; benches face the field.
 * - Basketball: green surround, dark green court, light-blue 3-point zone, red key and centre circle, white lines
 *   (gallery Campus 27_1, NAAC basketball photos). White gooseneck hoops with clear boards, orange rims and nets.
 *   Concrete spectator steps on the east side, floodlight masts along the outer long sides.
 * - Volleyball: two murram courts side by side with their nets in one line, chalk lines, white posts, and a low
 *   rubble-stone wall along the west edge (NAAC volleyball photos).
 *
 * Floodlight lamp faces use the shared 'glass' material, so they glow at night with the windows.
 * Draw calls: one merged solid mesh + one glass mesh (lamp faces) = 2. No signs.
 */
import * as THREE from 'three';
import type { Ring, Vec2 } from '../world/geo';
import type { GeoBag } from './kit';
import type { Props } from './props';
import type { ItemModule, Label } from './types';

type KitT = typeof import('./kit');

const GROUND = 'w339734739';
const BASKET = ['w396824081', 'w396824082'];
const VOLLEY = 'w1416039825';

const COL = {
  grass: '#7aab4c',
  square: '#a8a46a',   // worn cricket square
  clay: '#c09a6c',     // the 22-yard strip
  track: '#bd9f78',
  line: '#f3f0e8',
  bbOuter: '#4f8a63',
  bbCourt: '#2f6b55',
  bbArc: '#8fb2c2',
  bbKey: '#b04f3e',
  murram: '#cdb48e',
  chalk: '#eeeae0',
  rubble: '#837c70',
  coping: '#a39c90',
  post: '#f1f1ec',
  board: '#dde7ec',
  rim: '#e0622a',
  net: '#e6e6e2',
  mast: '#8a9096',
  stump: '#e8dcc0',
} as const;

// ---------------------------------------------------------------- local frames
/** A local 2D frame: local x runs along the long axis (length L), local z across (width W). */
interface Frame { cx: number; cz: number; yaw: number; L: number; W: number }

/** Local (lx, lz) → world [x, z]. Matches THREE rotateY(yaw) followed by translate(cx, 0, cz). */
function toWorld(f: Frame, lx: number, lz: number): Vec2 {
  const c = Math.cos(f.yaw), s = Math.sin(f.yaw);
  return [f.cx + lx * c + lz * s, f.cz - lx * s + lz * c];
}
function toLocal(f: Frame, x: number, z: number): Vec2 {
  const c = Math.cos(f.yaw), s = Math.sin(f.yaw), dx = x - f.cx, dz = z - f.cz;
  return [dx * c - dz * s, dx * s + dz * c];
}
function place(g: THREE.BufferGeometry, f: Frame) {
  return g.rotateY(f.yaw).translate(f.cx, 0, f.cz);
}

/** Minimum-area oriented rectangle of a ring (tries every edge direction); local x = the longer side. */
function obb(ring: Ring): Frame {
  let best: Frame | null = null, bestArea = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1) continue;
    let ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, z] of ring) {
      const u = x * ux + z * uz, v = -x * uz + z * ux;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const area = (u1 - u0) * (v1 - v0);
    if (area >= bestArea) continue;
    bestArea = area;
    const um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
    const cx = um * ux - vm * uz, cz = um * uz + vm * ux;
    let L = u1 - u0, W = v1 - v0;
    if (W > L) { [L, W] = [W, L]; [ux, uz] = [-uz, ux]; }
    best = { cx, cz, yaw: -Math.atan2(uz, ux), L, W };
  }
  return best!;
}

function centroid(ring: Ring): Vec2 {
  let a = 0, x = 0, z = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x0, z0] = ring[i], [x1, z1] = ring[(i + 1) % ring.length];
    const c = x0 * z1 - x1 * z0;
    a += c; x += (x0 + x1) * c; z += (z0 + z1) * c;
  }
  return [x / (3 * a), z / (3 * a)];
}

/** Small square collider around a post. */
function sq(p: Vec2, r = 0.25): Ring {
  return [[p[0] - r, p[1] - r], [p[0] + r, p[1] - r], [p[0] + r, p[1] + r], [p[0] - r, p[1] + r]];
}

// ---------------------------------------------------------------- flat markings (all in a local frame)
class Painter {
  constructor(private bag: GeoBag, private f: Frame) {}
  private add(c: string, g: THREE.BufferGeometry) { this.bag.addColor(c, place(g, this.f)); }
  /** Filled rectangle centred at (x, z). */
  rect(c: string, x: number, z: number, len: number, wid: number, y: number) {
    this.add(c, new THREE.PlaneGeometry(len, wid).rotateX(-Math.PI / 2).translate(x, y, z));
  }
  /** Straight line from (x0, z0) to (x1, z1). */
  seg(c: string, x0: number, z0: number, x1: number, z1: number, w: number, y: number) {
    const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
    this.add(c, new THREE.PlaneGeometry(len + w, w).rotateX(-Math.PI / 2).rotateY(-Math.atan2(dz, dx)).translate((x0 + x1) / 2, y, (z0 + z1) / 2));
  }
  outline(c: string, x: number, z: number, len: number, wid: number, w: number, y: number) {
    const a = len / 2, b = wid / 2;
    this.seg(c, x - a, z - b, x + a, z - b, w, y);
    this.seg(c, x - a, z + b, x + a, z + b, w, y);
    this.seg(c, x - a, z - b, x - a, z + b, w, y);
    this.seg(c, x + a, z - b, x + a, z + b, w, y);
  }
  /** Arc line of radius r from local angle a0 to a1 (angle 0 = +x, π/2 = +z). */
  arc(c: string, x: number, z: number, r: number, a0: number, a1: number, w: number, y: number, seg = 24) {
    this.add(c, new THREE.RingGeometry(r - w / 2, r + w / 2, seg, 1, -a1, a1 - a0).rotateX(-Math.PI / 2).translate(x, y, z));
  }
  /** Filled disc sector. */
  disc(c: string, x: number, z: number, r: number, y: number, a0 = 0, a1 = Math.PI * 2, seg = 24) {
    this.add(c, new THREE.CircleGeometry(r, seg, -a1, a1 - a0).rotateX(-Math.PI / 2).translate(x, y, z));
  }
  /** Box (in local frame) between two points in the local x–y plane at depth z: posts, beams, goosenecks. */
  beam(c: string, x0: number, y0: number, x1: number, y1: number, z: number, t: number, d = t) {
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy);
    this.add(c, new THREE.BoxGeometry(len + t * 0.5, t, d).rotateZ(Math.atan2(dy, dx)).translate((x0 + x1) / 2, (y0 + y1) / 2, z));
  }
  /** Same in the local z–y plane at x (for crossbars, net strings running across). */
  beamZ(c: string, z0: number, y0: number, z1: number, y1: number, x: number, t: number) {
    const dz = z1 - z0, dy = y1 - y0, len = Math.hypot(dz, dy);
    this.add(c, new THREE.BoxGeometry(t, t, len + t * 0.5).rotateX(-Math.atan2(dy, dz)).translate(x, (y0 + y1) / 2, (z0 + z1) / 2));
  }
  box(c: string, w: number, h: number, d: number, x: number, y: number, z: number) {
    this.add(c, new THREE.BoxGeometry(w, h, d).translate(x, y, z));
  }
  geo(c: string, g: THREE.BufferGeometry) { this.add(c, g); }
}

// ---------------------------------------------------------------- floodlight mast
/** Lattice-free tubular floodlight mast at p, its lamp head aimed at `target`. Lamp faces are 'glass' (night glow). */
function floodlight(bag: GeoBag, kit: KitT, p: Vec2, target: Vec2, h = 13, lamps = 4) {
  bag.addColor(COL.mast, kit.cylinder(0.11, 0.18, h, p[0], h / 2, p[1], 8));
  bag.addColor(COL.mast, kit.box(0.6, 0.25, 0.6, p[0], 0.12, p[1]));
  const yaw = kit.yawAlong(p, target), tilt = -0.5;
  const cols = lamps / 2;
  const head = (g: THREE.BufferGeometry) => g.rotateZ(tilt).translate(0.35, h + 0.2, 0).rotateY(yaw).translate(p[0], 0, p[1]);
  bag.addColor(COL.mast, head(new THREE.BoxGeometry(0.14, 1.3, 0.75 * cols + 0.3)));
  bag.addColor(COL.mast, new THREE.BoxGeometry(0.5, 0.1, 0.1).translate(0.2, h + 0.2, 0).rotateY(yaw).translate(p[0], 0, p[1]));
  for (let r = 0; r < 2; r++) for (let c = 0; c < cols; c++) {
    const g = new THREE.BoxGeometry(0.08, 0.5, 0.6).translate(0.1, (r - 0.5) * 0.6, (c - (cols - 1) / 2) * 0.75);
    bag.add('glass', head(g));
  }
}

// ---------------------------------------------------------------- the Ground
function buildGround(bag: GeoBag, kit: KitT, props: Props, ring: Ring, colliders: Ring[]): Frame {
  const [cx, cz] = centroid(ring);
  // Football pitch runs north–south: local +x = world +z (south).
  const f: Frame = { cx, cz, yaw: -Math.PI / 2, L: 96, W: 60 };
  const P = new Painter(bag, f);

  const trackIn = kit.offsetRing(ring, 3.2);
  bag.addColor(COL.track, kit.flat(ring, [trackIn], 0.09));
  bag.addColor(COL.grass, kit.flat(trackIn, [], 0.09));
  bag.addColor(COL.line, kit.flat(kit.offsetRing(ring, 3.3), [kit.offsetRing(ring, 3.55)], 0.1)); // boundary line

  // Football markings (96 × 60).
  const Y = 0.102, w = 0.12, hl = f.L / 2, hw = f.W / 2;
  P.outline(COL.line, 0, 0, f.L, f.W, w, Y);
  P.seg(COL.line, 0, -hw, 0, hw, w, Y);
  P.arc(COL.line, 0, 0, 9.15, 0, Math.PI * 2, w, Y, 40);
  for (const s of [-1, 1]) {
    const gx = s * hl;
    P.outline(COL.line, gx - s * 8.25, 0, 16.5, 40.3, w, Y);           // penalty area
    P.outline(COL.line, gx - s * 2.75, 0, 5.5, 18.32, w, Y);           // goal area
    P.disc(COL.line, gx - s * 11, 0, 0.15, Y, 0, Math.PI * 2, 8);     // penalty spot
    const a = Math.acos(5.5 / 9.15);                                    // penalty arc outside the box
    const mid = s > 0 ? Math.PI : 0;
    P.arc(COL.line, gx - s * 11, 0, 9.15, mid - a, mid + a, w, Y, 12);
    for (const t of [-1, 1]) { // corner arcs, quarter circles pointing into the field
      const a0 = s > 0 ? Math.PI : 0, a1 = t > 0 ? Math.PI * 1.5 : Math.PI / 2;
      const lo = s < 0 && t > 0 ? Math.PI * 1.5 : Math.min(a0, a1), hi = s < 0 && t > 0 ? Math.PI * 2 : Math.max(a0, a1);
      P.arc(COL.line, gx, t * hw, 1, lo, hi, w, Y, 4);
    }
    // Goal: 7.32 × 2.44 white frame with a sloping net behind it.
    const gz = 3.66, gh = 2.44, back = s * 2.0;
    P.beam(COL.post, gx, 0, gx, gh, -gz, 0.12);
    P.beam(COL.post, gx, 0, gx, gh, gz, 0.12);
    P.beamZ(COL.post, -gz, gh, gz, gh, gx, 0.12);
    for (const z of [-gz, gz]) {
      P.beam(COL.net, gx, gh, gx + back * 0.4, gh, z, 0.05);                // top return
      P.beam(COL.net, gx + back * 0.4, gh, gx + back, 0, z, 0.05);           // sloping back
      P.beam(COL.net, gx, 0.03, gx + back, 0.03, z, 0.05);                   // ground bar
      for (let k = 1; k < 4; k++) { const t = k / 4; P.beam(COL.net, gx, gh * (1 - t), gx + back * (0.4 + 0.6 * t), gh * (1 - t), z, 0.025); }
    }
    P.beamZ(COL.net, -gz, gh, gz, gh, gx + back * 0.4, 0.05);
    P.beamZ(COL.net, -gz, 0.03, gz, 0.03, gx + back, 0.05);
    for (let k = 1; k < 4; k++) { const t = k / 4; P.beamZ(COL.net, -gz, gh * (1 - t), gz, gh * (1 - t), gx + back * (0.4 + 0.6 * t), 0.025); }
    for (let k = -3; k <= 3; k++) {
      const z = (k / 3.5) * gz;
      P.beam(COL.net, gx + back * 0.4, gh, gx + back, 0, z, 0.025);
    }
    colliders.push(sq(toWorld(f, gx, -gz), 0.2), sq(toWorld(f, gx, gz), 0.2));
  }

  // Cricket: worn square, clay 22-yard strip, creases, stumps (strip runs along the same axis).
  P.rect(COL.square, 0, 0, 30, 14, 0.098);
  P.rect(COL.clay, 0, 0, 24, 3.05, 0.106);
  const CY = 0.11;
  for (const s of [-1, 1]) {
    const sx = s * 10.06;
    P.seg(COL.line, sx, -1.32, sx, 1.32, 0.06, CY);                  // bowling crease
    P.seg(COL.line, sx - s * 1.22, -1.83, sx - s * 1.22, 1.83, 0.06, CY); // popping crease
    for (const z of [-1.32, 1.32]) P.seg(COL.line, sx + s * 1.0, z, sx - s * 1.22, z, 0.05, CY); // return creases
    for (const z of [-0.115, 0, 0.115]) P.geo(COL.stump, new THREE.CylinderGeometry(0.02, 0.02, 0.71, 5).translate(sx, 0.106 + 0.355, z));
    P.box(COL.stump, 0.03, 0.03, 0.25, sx, 0.106 + 0.72, 0);         // bails
  }
  // 30-yard fielding circle, dashed.
  for (let k = 0; k < 40; k += 2) P.arc(COL.line, 0, 0, 27.4, (k / 40) * Math.PI * 2, ((k + 1) / 40) * Math.PI * 2, 0.1, Y, 3);

  // Floodlight masts on the track at the four diagonals, aimed at the centre.
  const outer = kit.offsetRing(ring, 1.6);
  for (const dir of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
    const d = toWorld(f, dir[0], dir[1]), ux = d[0] - cx, uz = d[1] - cz;
    let bestP = outer[0], best = -Infinity;
    for (const p of outer) { const dot = ((p[0] - cx) * ux + (p[1] - cz) * uz) / Math.hypot(p[0] - cx, p[1] - cz); if (dot > best) { best = dot; bestP = p; } }
    floodlight(bag, kit, bestP, [cx, cz], 16, 6);
    colliders.push(sq(bestP, 0.35));
  }

  // Lamp posts and benches round the track edge (every other vertex), facing the field.
  const edge = kit.offsetRing(ring, 0.7), benchRing = kit.offsetRing(ring, 1.4);
  edge.forEach((p, i) => {
    const face = Math.atan2(cx - p[0], cz - p[1]);
    if (i % 2 === 0) props.add('lampPost', p[0], p[1], face);
    else if (i % 4 === 1) {
      const b = benchRing[i];
      props.add('bench', b[0], b[1], face);
    } else if (i % 8 === 3) props.add('dustbin', p[0], p[1], 0);
  });
  return f;
}

// ---------------------------------------------------------------- a basketball court
function buildBasketball(bag: GeoBag, kit: KitT, props: Props, ring: Ring, other: Vec2, colliders: Ring[], steps: boolean): Frame {
  const f = obb(ring);
  const P = new Painter(bag, f);
  bag.addColor(COL.bbOuter, kit.flat(ring, [], 0.1));
  const L = 28, W = 15, hl = L / 2, hw = W / 2;
  P.rect(COL.bbCourt, 0, 0, L, W, 0.104);
  const LY = 0.118, w = 0.06;
  P.disc(COL.bbKey, 0, 0, 1.8, 0.112, 0, Math.PI * 2, 20);
  P.outline(COL.line, 0, 0, L, W, w, LY);
  P.seg(COL.line, 0, -hw, 0, hw, w, LY);
  P.arc(COL.line, 0, 0, 1.8, 0, Math.PI * 2, w, LY, 20);

  // Which long side faces away from the neighbouring court (for masts and steps)?
  const toOther = [other[0] - f.cx, other[1] - f.cz];
  const zAxis = toWorld(f, 0, 1), zDir = [zAxis[0] - f.cx, zAxis[1] - f.cz];
  const outSide = toOther[0] * zDir[0] + toOther[1] * zDir[1] > 0 ? -1 : 1;

  for (const s of [-1, 1]) {
    const bx = s * (hl - 1.575);              // basket centre
    // light-blue 3-point zone: straight part from the baseline to the basket line, then the arc
    const a = Math.asin((hw - 0.9) / 6.75), xa = bx - s * 6.75 * Math.cos(a); // where the arc meets the straights
    P.rect(COL.bbArc, (s * hl + xa) / 2, 0, Math.abs(s * hl - xa), (hw - 0.9) * 2, 0.108);
    const mid = s > 0 ? Math.PI : 0;
    P.disc(COL.bbArc, bx, 0, 6.75, 0.108, mid - a, mid + a, 20);
    for (const z of [-(hw - 0.9), hw - 0.9]) P.seg(COL.line, s * hl, z, xa, z, w, LY);
    P.arc(COL.line, bx, 0, 6.75, mid - a, mid + a, w, LY, 20);
    // red key 5.8 × 4.9 + free-throw circle
    P.rect(COL.bbKey, s * (hl - 2.9), 0, 5.8, 4.9, 0.113);
    P.outline(COL.line, s * (hl - 2.9), 0, 5.8, 4.9, w, LY);
    P.arc(COL.line, s * (hl - 5.8), 0, 1.8, 0, Math.PI * 2, w, LY, 20);

    // White gooseneck hoop: post 1.2 m behind the baseline, arm to a clear board, orange rim, white net.
    const px = s * (hl + 1.2), bdx = s * (hl - 1.2), armY = 3.35;
    P.beam(COL.post, px, 0, px, 2.4, 0, 0.18);
    P.beam(COL.post, px, 2.4, px - s * 0.9, armY, 0, 0.16);
    P.beam(COL.post, px - s * 0.9, armY, bdx + s * 0.05, armY, 0, 0.14);
    P.beam(COL.post, px - s * 0.6, armY - 0.75, bdx + s * 0.05, armY - 0.45, 0, 0.08); // brace
    P.box(COL.board, 0.04, 1.05, 1.8, bdx, 2.9 + 0.525, 0);
    for (const z of [-0.88, 0.88]) P.box(COL.post, 0.07, 1.09, 0.06, bdx, 2.9 + 0.525, z);
    for (const y of [2.9, 3.95]) P.box(COL.post, 0.07, 0.06, 1.84, bdx, y, 0);
    P.box(COL.line, 0.05, 0.45, 0.04, bdx - s * 0.01, 3.27, -0.29);
    P.box(COL.line, 0.05, 0.45, 0.04, bdx - s * 0.01, 3.27, 0.29);
    P.box(COL.line, 0.05, 0.04, 0.6, bdx - s * 0.01, 3.47, 0);
    P.geo(COL.rim, new THREE.TorusGeometry(0.225, 0.018, 4, 14).rotateX(Math.PI / 2).translate(bx, 3.05, 0));
    P.geo(COL.net, new THREE.CylinderGeometry(0.22, 0.14, 0.42, 8, 1, true).translate(bx, 2.83, 0));
    colliders.push(sq(toWorld(f, px, 0), 0.25));

    // Floodlight on the outer long side, at each end of the court.
    const m = toWorld(f, s * 9, outSide * (f.W / 2 + 0.4));
    floodlight(bag, kit, m, toWorld(f, s * 4, 0), 10, 4);
    colliders.push(sq(m, 0.3));
  }

  // Concrete spectator steps along the outer long side (gallery Campus 27_1, right edge).
  if (steps) {
    for (let i = 0; i < 3; i++) {
      const zc = outSide * (f.W / 2 + 1.2 + i * 0.7);
      P.box(COL.coping, 12, 0.4 * (i + 1), 0.7, 0, 0.2 * (i + 1), zc);
    }
    const c0 = toWorld(f, -6, outSide * (f.W / 2 + 0.85)), c1 = toWorld(f, 6, outSide * (f.W / 2 + 0.85));
    const c2 = toWorld(f, 6, outSide * (f.W / 2 + 3.25)), c3 = toWorld(f, -6, outSide * (f.W / 2 + 3.25));
    colliders.push([c0, c1, c2, c3]);
  } else {
    const b = toWorld(f, 0, outSide * (f.W / 2 + 1.0));
    props.add('bench', b[0], b[1], Math.atan2(f.cx - b[0], f.cz - b[1]));
  }
  return f;
}

// ---------------------------------------------------------------- volleyball
// The main rectangle (without the notch towards SAC1) carries the two courts.
const VOLLEY_MAIN: Ring = [[-274.69, -87.82], [-275.18, -122.23], [-255.17, -122.51], [-254.74, -88.09]];
/** Volleyball court frame for minigames: court `side` (−1 south, +1 north) local (lx along the net, lz across it,
 *  lz < 0 = the SAC1/east half) → world [x, z]. Courts are 9 × 18 m with the net at lz = 0. */
export function volleyballCourt(side: -1 | 1 = 1) {
  const f = obb(VOLLEY_MAIN);
  return { yaw: f.yaw, toWorld: (lx: number, lz: number) => toWorld(f, side * 6.5 + lx, lz) };
}
function buildVolleyball(bag: GeoBag, kit: KitT, props: Props, ring: Ring, colliders: Ring[]): Frame {
  const main = VOLLEY_MAIN;
  const f = obb(main);
  const P = new Painter(bag, f);
  bag.addColor(COL.murram, kit.flat(ring, [], 0.1));
  const Y = 0.106, w = 0.07;
  // Two 9 × 18 courts side by side; their nets run in one line along the long axis (NAAC volleyball photo).
  for (const c of [-6.5, 6.5]) {
    P.outline(COL.chalk, c, 0, 9, 18, w, Y);
    for (const z of [-3, 3]) P.seg(COL.chalk, c - 4.5, z, c + 4.5, z, w, Y);
    P.seg(COL.chalk, c - 4.5, 0, c + 4.5, 0, w, Y);
    // posts 1 m outside the sidelines, net 2.43 m top, 1 m deep
    const p0 = c - 5.5, p1 = c + 5.5;
    for (const px of [p0, p1]) {
      P.geo(COL.post, new THREE.CylinderGeometry(0.06, 0.06, 2.6, 8).translate(px, 1.3, 0));
      colliders.push(sq(toWorld(f, px, 0), 0.15));
    }
    P.beam(COL.post, p0, 2.38, p1, 2.38, 0, 0.07, 0.02);       // top tape
    P.beam(COL.post, p0 + 0.5, 1.43, p1 - 0.5, 1.43, 0, 0.05, 0.02); // bottom tape
    for (const x of [p0 + 0.5, p1 - 0.5]) P.beam(COL.post, x, 1.43, x, 2.42, 0, 0.05, 0.02); // side bands
    for (let k = 1; k < 4; k++) P.beam(COL.net, p0 + 0.5, 1.43 + k * 0.25, p1 - 0.5, 1.43 + k * 0.25, 0, 0.015, 0.015);
    for (let x = p0 + 0.75; x < p1 - 0.5; x += 0.35) P.beam(COL.net, x, 1.43, x, 2.38, 0, 0.015, 0.015);
  }

  // Low rubble-stone wall with a coping along the west edge.
  const a = main[0], b = main[1];
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz), nx = -dz / len, nz = dx / len;
  const out = (nx * (a[0] - f.cx) + nz * (a[1] - f.cz)) > 0 ? 1 : -1;      // outward normal sign
  const o = 0.6 * out, mx = (a[0] + b[0]) / 2 + nx * o, mz = (a[1] + b[1]) / 2 + nz * o, yaw = kit.yawAlong(a, b);
  bag.addColor(COL.rubble, kit.box(len, 0.85, 0.45, mx, 0.425, mz, yaw));
  bag.addColor(COL.coping, kit.box(len + 0.1, 0.1, 0.55, mx, 0.9, mz, yaw));
  const hx = (dx / len) * len / 2, hz = (dz / len) * len / 2, t = 0.3;
  colliders.push([[mx - hx - nx * t, mz - hz - nz * t], [mx + hx - nx * t, mz + hz - nz * t], [mx + hx + nx * t, mz + hz + nz * t], [mx - hx + nx * t, mz - hz + nz * t]]);

  // Floodlights along the wall, benches by the notch towards SAC1.
  const wallSide = Math.sign(toLocal(f, mx, mz)[1]);
  for (const s of [-1, 1]) {
    const mp = toWorld(f, s * 7, wallSide * (f.W / 2 - 0.4));
    floodlight(bag, kit, mp, toWorld(f, s * 6.5, 0), 9, 4);
    colliders.push(sq(mp, 0.3));
  }
  props.add('bench', -251.5, -96, -Math.PI / 2);
  props.add('bench', -251.5, -104, -Math.PI / 2);
  props.add('dustbin', -250, -100, 0);
  return f;
}

// ---------------------------------------------------------------- module
export const item: ItemModule = {
  slug: 'grounds-sports',
  claims: { areas: [GROUND, ...BASKET, VOLLEY] },
  front: Math.PI, // camera north of the Ground looking south at SAC1, as in gallery Campus 27_2
  build({ area, kit, props }) {
    const bag = new kit.GeoBag();
    const colliders: Ring[] = [];
    const g = buildGround(bag, kit, props, area(GROUND).ring, colliders);
    const c0 = centroid(area(BASKET[0]).ring), c1 = centroid(area(BASKET[1]).ring);
    const b1 = buildBasketball(bag, kit, props, area(BASKET[0]).ring, c1, colliders, false);
    const b2 = buildBasketball(bag, kit, props, area(BASKET[1]).ring, c0, colliders, true);
    const v = buildVolleyball(bag, kit, props, area(VOLLEY).ring, colliders);

    // Cycle parking between the courts and the Ground.
    const cp = toWorld(b1, 0, 0);
    const [sx, sz] = [cp[0] + 3, cp[1] + 22];
    props.add('cycleStand', sx, sz, 0);
    for (let i = 0; i < 3; i++) props.add('parkedCycle', sx - 1 + i * 0.7, sz + 0.1, Math.PI / 2);

    const group = bag.toGroup('grounds-sports', { castShadow: true, receiveShadow: true });
    const mid: Vec2 = [(b1.cx + b2.cx) / 2, (b1.cz + b2.cz) / 2];
    const labels: Label[] = [
      { name: 'Basketball Courts', pos: new THREE.Vector3(mid[0], 0, mid[1]), height: 2 },
      { name: 'Volleyball Courts', pos: new THREE.Vector3(v.cx, 0, v.cz), height: 2 },
    ];
    const doors = [
      { name: 'Ground', pos: [g.cx, g.cz] as Vec2 },
      { name: 'Basketball Courts', pos: mid },
      { name: 'Volleyball Courts', pos: [v.cx, v.cz] as Vec2 },
    ];
    return { group, colliders, cameraBlockers: [], labels, doors };
  },
};
