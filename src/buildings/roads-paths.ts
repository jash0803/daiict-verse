/**
 * Roads & paths (item #2). Every way in campus.paths, rebuilt with real widths:
 *  - asphalt service roads with raised grey kerbs, faint white edge lines, mitred joins and round ends;
 *  - the divided entry boulevard from the Main Gate to the roundabout (OSM twin one-ways 1416039827/28),
 *    lined up with the gate's exit/entry lanes and median;
 *  - the roundabout (OSM 119753637, junction=roundabout). fetch-osm drops it because it's a closed way, so it is hardcoded below;
 *  - salmon paver footways with concrete edge strips, zebra stripes on the two footway=crossing ways;
 *  - speed breakers on the loop road, streetlights along service roads, lamp posts along footways,
 *    and a few benches, dustbins and sign posts at walkway junctions near the academic blocks.
 * Kerbs and edge strips are clipped wherever another road or path joins, so junctions stay open.
 * Everything is merged into one GeoBag (one draw call). Roads are walkable, so there are no colliders.
 * See refs/buildings/roads-paths/NOTES.md.
 */
import * as THREE from 'three';
import { closestOnSegment, pointInRing, ringCentroid, type Ring, type Vec2 } from '../world/geo';
import type { ItemModule } from './types';
import type { PropKind } from './props';
import { addGroundAO } from '../world/ao';
import { addSurfaceDetail } from '../world/groundDetail';
import { addBreaker } from '../world/breakers';

// ------------------------------------------------------------------ heights (avoid z-fighting: ≥ 2 cm apart)

const Y_ROAD = 0.12, Y_MARK = 0.145, Y_ZEBRA = 0.15, Y_KERB = 0.27, Y_PAVER = 0.14, Y_EDGE = 0.18, Y_MEDIAN = 0.22;

// ------------------------------------------------------------------ colours (from the gallery photos)
const C_ASPHALT = '#64615c';
const C_KERB = '#a9a59d';        // grey stone/concrete kerb (gallery-12, -29)
const C_MARK = '#e9e6dc';
const C_PAVER = '#c9a58f';        // salmon/pink pavers (gallery-19, -33); PALETTE.paver is a touch too yellow
const C_PAVER_EDGE = '#9f9b93';
const C_SHOULDER = '#a89a7c';     // dusty shoulder on roads outside the wall

/** OSM way 119753637 (junction=roundabout), projected with the same origin as campus.json. */
const ROUNDABOUT: Vec2[] = [
  [7.92, -6.29], [12.03, -1.41], [14.45, 4.46], [14.63, 10.66], [14.15, 12.39], [13.03, 16.56], [9.67, 21.69], [4.88, 25.55],
  [-0.87, 27.75], [-7.03, 28.11], [-12.98, 26.55], [-18.67, 22.8], [-22.74, 17.36], [-24.69, 10.87], [-24.31, 4.11],
  [-21.65, -2.13], [-17.02, -7.1], [-10.96, -10.2], [-4.18, -11.09], [2.47, -9.63], [5.67, -7.68],
];
const LOOP = 119753633;                         // main campus loop road
const BOULEVARD = [1416039827, 1416039828, 133549790]; // replaced by the custom divided boulevard + gate approach
const WIDTH: Record<number, number> = { [LOOP]: 6, 1416039837: 6 };
const ACADEMIC = /lecture theatre|faculty block|cep|lab building|resource centre|admin/i;

type Kind = 'road' | 'foot';
interface Way {
  id: number;
  kind: Kind;
  pts: Vec2[];
  closed: boolean;
  w: number;
  inside: boolean;       // inside the campus wall (kerbs, lights)
  kerb: [boolean, boolean]; // [side -1, side +1]
  cum: number[];
  miter: Vec2[];
  L: number;
  box: [number, number, number, number];
}

function makeWay(id: number, kind: Kind, pts: Vec2[], w: number, closed = false, inside = true, kerb: [boolean, boolean] = [true, true]): Way {
  const P = closed ? [...pts, pts[0]] : pts.slice();
  const cum = [0];
  for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const n = P.length;
  const segN = (i: number): Vec2 => {
    const a = P[i], b = P[i + 1];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
  };
  const miter: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    let n0: Vec2 | null = i > 0 ? segN(i - 1) : closed ? segN(n - 2) : null;
    let n1: Vec2 | null = i < n - 1 ? segN(i) : closed ? segN(0) : null;
    if (!n0) n0 = n1!;
    if (!n1) n1 = n0;
    let mx = n0[0] + n1[0], mz = n0[1] + n1[1];
    const ml = Math.hypot(mx, mz);
    if (ml < 1e-6) { miter.push(n1); continue; }
    mx /= ml; mz /= ml;
    const cos = mx * n1[0] + mz * n1[1];
    const s = 1 / Math.max(cos, 0.4); // clamp very sharp mitres (a round disc fills the joint)
    miter.push([mx * s, mz * s]);
  }
  const xs = P.map((p) => p[0]), zs = P.map((p) => p[1]);
  return { id, kind, pts: P, closed, w, inside, kerb, cum, miter, L: cum[n - 1], box: [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)] };
}

/** Point at arc length s, offset by d along the (mitred) side normal. */
function at(wy: Way, s: number, d: number): Vec2 {
  const { cum, pts, miter } = wy;
  let i = 0;
  while (i < cum.length - 2 && cum[i + 1] < s) i++;
  const f = cum[i + 1] > cum[i] ? Math.min(1, Math.max(0, (s - cum[i]) / (cum[i + 1] - cum[i]))) : 0;
  const ax = pts[i][0] + miter[i][0] * d, az = pts[i][1] + miter[i][1] * d;
  const bx = pts[i + 1][0] + miter[i + 1][0] * d, bz = pts[i + 1][1] + miter[i + 1][1] * d;
  return [ax + (bx - ax) * f, az + (bz - az) * f];
}
function sideDir(wy: Way, s: number): Vec2 {
  const a = at(wy, s, 0), b = at(wy, s, 1);
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
}

/** Distance from p to a way; `interiorOnly` ignores points whose nearest spot is a free end (beyond the end of the way). */
function distTo(wy: Way, x: number, z: number, interiorOnly: boolean): number {
  const m = wy.w / 2 + 3;
  if (x < wy.box[0] - m || x > wy.box[1] + m || z < wy.box[2] - m || z > wy.box[3] + m) return Infinity;
  let best = Infinity, bestEnd = false;
  const P = wy.pts, n = P.length;
  for (let i = 1; i < n; i++) {
    const c = closestOnSegment(x, z, P[i - 1], P[i]);
    if (c.d2 < best) {
      best = c.d2;
      bestEnd = !wy.closed && ((i === 1 && Math.hypot(c.x - P[0][0], c.z - P[0][1]) < 1e-4) || (i === n - 1 && Math.hypot(c.x - P[n - 1][0], c.z - P[n - 1][1]) < 1e-4));
    }
  }
  return interiorOnly && bestEnd ? Infinity : Math.sqrt(best);
}

/** Arc-length runs [s0, s1] along a way (at offset d) where keep(x, z) holds. */
function runs(wy: Way, d: number, keep: (x: number, z: number) => boolean, step = 0.7): [number, number][] {
  const out: [number, number][] = [];
  const n = Math.max(2, Math.ceil(wy.L / step) + 1);
  let start = -1;
  for (let k = 0; k < n; k++) {
    const s = (wy.L * k) / (n - 1);
    const [x, z] = at(wy, s, d);
    const ok = keep(x, z);
    if (ok && start < 0) start = s;
    if ((!ok || k === n - 1) && start >= 0) {
      const end = ok ? s : (wy.L * (k - 0.5)) / (n - 1);
      if (end - start > 0.3) out.push([Math.max(0, start - (start > 0 ? step / 2 : 0)), end]);
      start = -1;
    }
  }
  return out;
}
function stations(wy: Way, s0: number, s1: number): number[] {
  const s = [s0];
  for (const c of wy.cum) if (c > s0 + 0.05 && c < s1 - 0.05) s.push(c);
  s.push(s1);
  return s;
}

// ------------------------------------------------------------------ raw triangle buffers per colour
class Tris {
  map = new Map<string, number[]>();
  private arr(c: string) { return this.map.get(c) ?? this.map.set(c, []).get(c)!; }
  /** Triangle, flipped if needed so its normal points along `want`. */
  tri(c: string, a: number[], b: number[], d: number[], want: number[]) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const ok = n[0] * want[0] + n[1] * want[1] + n[2] * want[2] >= 0;
    this.arr(c).push(...a, ...(ok ? b : d), ...(ok ? d : b));
  }
  quad(c: string, a: number[], b: number[], d: number[], e: number[], want: number[]) {
    this.tri(c, a, b, d, want);
    this.tri(c, a, d, e, want);
  }
  /** Flat disc (n segments) at y. */
  disc(c: string, x: number, z: number, r: number, y: number, n = 12) {
    for (let k = 0; k < n; k++) {
      const a0 = (k / n) * Math.PI * 2, a1 = ((k + 1) / n) * Math.PI * 2;
      this.tri(c, [x, y, z], [x + Math.cos(a0) * r, y, z + Math.sin(a0) * r], [x + Math.cos(a1) * r, y, z + Math.sin(a1) * r], [0, 1, 0]);
    }
  }
  /** Flat or raised band between offsets d0 < d1 along a way, over arc range [s0, s1]. Walls go down to yLow when walls = true. */
  band(c: string, wy: Way, s0: number, s1: number, d0: number, d1: number, y: number, walls = false, yLow = 0) {
    const st = stations(wy, s0, s1);
    for (let i = 1; i < st.length; i++) {
      const a0 = at(wy, st[i - 1], d0), a1 = at(wy, st[i - 1], d1), b0 = at(wy, st[i], d0), b1 = at(wy, st[i], d1);
      this.quad(c, [a0[0], y, a0[1]], [a1[0], y, a1[1]], [b1[0], y, b1[1]], [b0[0], y, b0[1]], [0, 1, 0]);
      if (!walls) continue;
      const m = sideDir(wy, (st[i - 1] + st[i]) / 2);
      this.quad(c, [a0[0], yLow, a0[1]], [a0[0], y, a0[1]], [b0[0], y, b0[1]], [b0[0], yLow, b0[1]], [-m[0], 0, -m[1]]);
      this.quad(c, [a1[0], yLow, a1[1]], [a1[0], y, a1[1]], [b1[0], y, b1[1]], [b1[0], yLow, b1[1]], [m[0], 0, m[1]]);
    }
  }
  /** Box (w across x, d along z) rotated by yaw; only top + 4 sides. */
  box(c: string, x: number, z: number, w: number, d: number, y0: number, y1: number, yaw: number) {
    const cs = Math.cos(yaw), sn = Math.sin(yaw);
    const P = (u: number, v: number, y: number) => [x + u * cs + v * sn, y, z - u * sn + v * cs];
    const hw = w / 2, hd = d / 2;
    const top = [P(-hw, -hd, y1), P(hw, -hd, y1), P(hw, hd, y1), P(-hw, hd, y1)];
    const bot = [P(-hw, -hd, y0), P(hw, -hd, y0), P(hw, hd, y0), P(-hw, hd, y0)];
    this.quad(c, top[0], top[1], top[2], top[3], [0, 1, 0]);
    for (let k = 0; k < 4; k++) {
      const k1 = (k + 1) % 4;
      const mx = (top[k][0] + top[k1][0]) / 2 - x, mz = (top[k][2] + top[k1][2]) / 2 - z;
      this.quad(c, bot[k], bot[k1], top[k1], top[k], [mx, 0, mz]);
    }
  }
  /** Append an existing (three.js) geometry's triangles. */
  raw(c: string, g: THREE.BufferGeometry) {
    const ng = g.index ? g.toNonIndexed() : g;
    const a = this.arr(c), p = ng.getAttribute('position');
    for (let i = 0; i < p.count; i++) a.push(p.getX(i), p.getY(i), p.getZ(i));
  }
  geometry(c: string): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.map.get(c)!, 3));
    g.computeVertexNormals();
    return g;
  }
}

export const item: ItemModule = {
  slug: 'roads-paths',
  claims: { paths: 'all' },
  front: 0,
  build({ campus, kit, props }) {
    const T = new Tris();
    const boundary = campus.boundary;
    const B = campus.bounds, PAD = 30;
    const inBox = ([x, z]: Vec2) => x > B.minX - PAD && x < B.maxX + PAD && z > B.minZ - PAD && z < B.maxZ + PAD;

    // ---------------------------------------------------------------- gate frame (same maths as main-gate.ts)
    const gp = campus.gate!.points;
    const g0 = gp[0], g1 = gp[gp.length - 1];
    const O: Vec2 = gp.length > 2 ? gp[1] : [(g0[0] + g1[0]) / 2, (g0[1] + g1[1]) / 2];
    const th = Math.atan2(g1[0] - g0[0], g1[1] - g0[1]);
    const gc = Math.cos(th), gs = Math.sin(th);
    const gW = ([x, s]: Vec2): Vec2 => [O[0] + x * gc + s * gs, O[1] - x * gs + s * gc];
    const gL = ([wx, wz]: Vec2): Vec2 => { const dx = wx - O[0], dz = wz - O[1]; return [dx * gc - dz * gs, dx * gs + dz * gc]; };
    const sN = gL(g0)[1], sS = gL(g1)[1];
    const exitL = { s0: sN + 2.7 + 0.85 + 0.7, s1: -2.9 }, entryL = { s0: -1.5, s1: sS - 0.65 - 0.65 };
    const APRON_IN = -7.9, APRON_OUT = 11.9;
    const inApron = (x: number, z: number) => { const [lx, ls] = gL([x, z]); return lx > APRON_IN - 0.05 && lx < APRON_OUT + 0.5 && ls > sN - 6 && ls < sS + 3; };

    // ---------------------------------------------------------------- ways
    const ways: Way[] = [];
    const inside = (pts: Vec2[]) => pts.filter((p) => pointInRing(p[0], p[1], boundary)).length > pts.length / 2;
    const clipToBox = (pts: Vec2[]) => {
      // keep the longest contiguous stretch inside the padded campus box (the public road runs for 1.3 km)
      const x0 = B.minX - PAD, x1 = B.maxX + PAD, z0 = B.minZ - PAD, z1 = B.maxZ + PAD;
      const pieces: Vec2[][] = [];
      let cur: Vec2[] = [];
      for (let i = 1; i < pts.length; i++) {
        const [ax, az] = pts[i - 1], [bx, bz] = pts[i], dx = bx - ax, dz = bz - az;
        let t0 = 0, t1 = 1;
        for (const [p, q] of [[-dx, ax - x0], [dx, x1 - ax], [-dz, az - z0], [dz, z1 - az]]) {
          if (Math.abs(p) < 1e-9) { if (q < 0) { t0 = 1; t1 = 0; } continue; }
          const r = q / p;
          if (p < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r);
        }
        if (t0 >= t1) { if (cur.length) pieces.push(cur); cur = []; continue; }
        const A: Vec2 = [ax + dx * t0, az + dz * t0], Bp: Vec2 = [ax + dx * t1, az + dz * t1];
        if (!cur.length) cur.push(A);
        cur.push(Bp);
        if (t1 < 1) { pieces.push(cur); cur = []; }
      }
      if (cur.length) pieces.push(cur);
      return pieces.sort((a, b) => b.length - a.length)[0] ?? [];
    };
    for (const p of campus.paths) {
      if (BOULEVARD.includes(p.id)) continue;
      const pts = clipToBox(p.points);
      if (pts.length < 2) continue;
      const len = pts.reduce((a, q, i) => (i ? a + Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]) : 0), 0);
      if (len < 1.5) continue;
      if (p.kind === 'footway') {
        // footway=crossing ways (both cross the public road east of the gate): flagged geometrically, they're the only footways crossing it
        ways.push(makeWay(p.id, 'foot', pts, 2.4, false, inside(pts)));
        continue;
      }
      if (p.kind === 'corridor') continue; // indoor (J/K wing); not in campus.json today anyway
      const isIn = inside(pts);
      const w = WIDTH[p.id] ?? (p.kind === 'tertiary' ? 10.5 : p.kind === 'residential' ? 6 : isIn ? 5 : 4.5);
      ways.push(makeWay(p.id, 'road', pts, w, false, isIn, isIn ? [true, true] : [false, false]));
    }
    ways.push(makeWay(119753637, 'road', ROUNDABOUT, 7, true, true));

    // Divided boulevard: two 4 m carriageways (both drawn west → east) that line up with the gate lanes.
    const exitC = (exitL.s0 + exitL.s1) / 2, entryC = (entryL.s0 + entryL.s1) / 2;
    const exitW = exitL.s1 - exitL.s0, entryW = entryL.s1 - entryL.s0;
    // OSM: exit centreline z≈4.5, entry z≈12.5 at the roundabout; they converge onto the gate lanes over the last ~30 m.
    const lane = (zWest: number, sGate: number): Vec2[] => {
      const gate = gW([APRON_IN, sGate]), xg = gate[0], x0 = 13.6, xb = 32;
      const out: Vec2[] = [];
      for (let x = x0; x < xg - 0.5; x += x < xb ? xb - x0 : 3.5) {
        const t = Math.min(1, Math.max(0, (x - xb) / (xg - 4 - xb)));
        const k = t * t * (3 - 2 * t);
        out.push([x, zWest + (gate[1] - zWest) * k]);
      }
      out.push(gate);
      return out;
    };
    const exitPts = lane(4.45, exitC), entryPts = lane(12.5, entryC);
    const exitWay = makeWay(1416039827, 'road', exitPts, exitW, false, true, [true, false]);
    const entryWay = makeWay(1416039828, 'road', entryPts, entryW, false, true, [false, true]);
    ways.push(exitWay, entryWay);
    // Approach outside the gate, from the apron to the public road.
    const appC = (exitL.s0 + entryL.s1) / 2, appW = entryL.s1 - exitL.s0 + 0.6;
    const tert = ways.find((w) => w.id === 379868358);
    let appEnd = 104;
    if (tert) { for (let x = 90; x < 140; x += 0.5) { if (distTo(tert, ...gW([x - O[0], appC]), false) < 1) { appEnd = x - O[0] + 1; break; } } }
    ways.push(makeWay(133549790, 'road', [gW([APRON_OUT, appC]), gW([Math.max(APRON_OUT + 2, appEnd), appC])], appW, false, false, [false, false]));

    const roads = ways.filter((w) => w.kind === 'road');
    const foots = ways.filter((w) => w.kind === 'foot');

    // ---------------------------------------------------------------- predicates
    const inRoad = (x: number, z: number, self: Way | null, pad: number, interiorOnly: boolean) =>
      roads.some((r) => r !== self && distTo(r, x, z, interiorOnly) < r.w / 2 + pad);
    const inFoot = (x: number, z: number, self: Way | null, pad: number, interiorOnly: boolean) =>
      foots.some((f) => f !== self && distTo(f, x, z, interiorOnly) < f.w / 2 + pad);
    const MEDIAN_X0 = 20; // west nose of the boulevard median
    const medianRing: Ring = (() => {
      const N = 14, top: Vec2[] = [], bot: Vec2[] = [];
      const xEnd = gW([APRON_IN + 0.9, 0])[0];
      const edgeAt = (wy: Way, x: number, d: number) => {
        let s = 0;
        for (let t = 0; t <= wy.L; t += 0.25) { s = t; if (at(wy, t, 0)[0] >= x) break; }
        return at(wy, s, d);
      };
      for (let k = 0; k <= N; k++) {
        const x = MEDIAN_X0 + ((xEnd - MEDIAN_X0) * k) / N;
        top.push(edgeAt(exitWay, x, exitWay.w / 2 + 0.02));
        bot.push(edgeAt(entryWay, x, -entryWay.w / 2 - 0.02));
      }
      // rounded nose at the west end, from the south edge round to the north edge
      const cN: Vec2 = [(top[0][0] + bot[0][0]) / 2, (top[0][1] + bot[0][1]) / 2], rN = Math.abs(bot[0][1] - top[0][1]) / 2;
      const nose: Vec2[] = [];
      for (let k = 1; k < 6; k++) { const a = Math.PI / 2 + (k / 6) * Math.PI; nose.push([cN[0] + Math.cos(a) * rN, cN[1] + Math.sin(a) * rN]); }
      return [...top, ...bot.reverse(), ...nose];
    })();
    const inMedianZone = (x: number, z: number) => pointInRing(x, z, medianRing);

    // ---------------------------------------------------------------- road surfaces, kerbs, edge lines
    for (const r of roads) {
      const col = C_ASPHALT;
      T.band(col, r, 0, r.L, -r.w / 2, r.w / 2, Y_ROAD);
      if (!r.closed) {
        for (const p of [r.pts[0], r.pts[r.pts.length - 1]]) if (!inApron(p[0], p[1])) T.disc(col, p[0], p[1], r.w / 2, Y_ROAD, 14);
      }
      // round joints where the mitre was clamped
      for (let i = 1; i < r.pts.length - 1; i++) if (Math.hypot(...r.miter[i]) > 2.4) T.disc(col, r.pts[i][0], r.pts[i][1], r.w / 2, Y_ROAD, 10);
      if (!r.inside) {
        // dusty shoulders on the outside roads
        for (const sg of [-1, 1]) {
          const d0 = sg < 0 ? -r.w / 2 - 1.2 : r.w / 2, d1 = sg < 0 ? -r.w / 2 : r.w / 2 + 1.2;
          for (const [s0, s1] of runs(r, sg * (r.w / 2 + 0.6), (x, z) => !inRoad(x, z, r, 0.1, false) && !inApron(x, z) && !pointInRing(x, z, boundary)))
            T.band(C_SHOULDER, r, s0, s1, d0, d1, Y_ROAD - 0.03);
        }
        continue;
      }
      for (const sg of [-1, 1] as const) {
        if (!r.kerb[sg < 0 ? 0 : 1]) continue;
        const dk0 = r.w / 2, dk1 = r.w / 2 + 0.25;
        const keep = (x: number, z: number) => !inRoad(x, z, r, 0.15, true) && !inFoot(x, z, null, 0.35, false) && !inApron(x, z);
        for (const [s0, s1] of runs(r, sg * (dk0 + 0.12), keep))
          T.band(C_KERB, r, s0, s1, sg < 0 ? -dk1 : dk0, sg < 0 ? -dk0 : dk1, Y_KERB, true, 0);
        const dl0 = r.w / 2 - 0.42, dl1 = r.w / 2 - 0.3;
        const keepL = (x: number, z: number) => !inRoad(x, z, r, -0.2, true) && !inApron(x, z);
        for (const [s0, s1] of runs(r, sg * (dl0 + 0.06), keepL))
          T.band(C_MARK, r, s0, s1, sg < 0 ? -dl1 : dl0, sg < 0 ? -dl0 : dl1, Y_MARK);
      }
    }

    // Boulevard median: kerbed grass island between the carriageways, meeting the gate's median.
    {
      const g = kit.prism(medianRing, [], Y_ROAD - 0.05, Y_MEDIAN - Y_ROAD + 0.05);
      T.raw(C_KERB, g);
      T.raw(kit.PALETTE.grass, kit.flat(kit.offsetRing(medianRing, 0.25), [], Y_MEDIAN + 0.01));
    }

    // ---------------------------------------------------------------- speed breakers (loop road + boulevard)
    const breaker = (wy: Way, s: number) => {
      const [x, z] = at(wy, s, 0), [ax, az] = at(wy, Math.min(wy.L, s + 1), 0);
      const yaw = Math.atan2(ax - x, az - z); // local +z along the road
      const n = 8, step = wy.w / n;
      addBreaker(x, z, yaw, wy.w);
      for (let i = 0; i < n; i++) {
        const u = -wy.w / 2 + step * (i + 0.5);
        const px = x + u * Math.cos(yaw), pz = z - u * Math.sin(yaw);
        const col = i % 2 ? '#26262a' : kit.PALETTE.yellow;
        T.box(col, px, pz, step, 1, Y_ROAD - 0.02, Y_ROAD + 0.06, yaw); // two steps make a rounded hump
        T.box(col, px, pz, step, 0.55, Y_ROAD + 0.06, Y_ROAD + 0.12, yaw);
      }
    };
    const loop = roads.find((r) => r.id === LOOP);
    const breakerSpots: Vec2[] = [[10.5, -40], [-77, -130], [-161, -25], [-127, 120], [-50, 277.6], [27.2, 185]];
    if (loop) for (const [bx, bz] of breakerSpots) {
      let bs = 0, bd = Infinity;
      for (let s = 0; s < loop.L; s += 1) { const [x, z] = at(loop, s, 0); const d = Math.hypot(x - bx, z - bz); if (d < bd) { bd = d; bs = s; } }
      if (bd < 8) breaker(loop, bs);
    }
    breaker(exitWay, 14); breaker(entryWay, 14);

    // ---------------------------------------------------------------- footways
    for (const f of foots) {
      const hw = f.w / 2;
      const keepS = (x: number, z: number) => !inRoad(x, z, null, -0.05, false) && !inApron(x, z) && !inMedianZone(x, z);
      for (const [s0, s1] of runs(f, 0, keepS, 0.5)) T.band(C_PAVER, f, s0, s1, -hw, hw, Y_PAVER);
      for (const [i, p] of f.pts.entries()) {
        const end = i === 0 || i === f.pts.length - 1;
        const sharp = !end && Math.hypot(...f.miter[i]) > 1.3;
        if ((end || sharp) && keepS(p[0], p[1])) T.disc(C_PAVER, p[0], p[1], hw, Y_PAVER, end ? 10 : 8);
      }
      for (const sg of [-1, 1]) {
        const keepE = (x: number, z: number) => !inRoad(x, z, null, 0.3, false) && !inFoot(x, z, f, 0.05, true) && !inApron(x, z) && !inMedianZone(x, z);
        for (const [s0, s1] of runs(f, sg * (hw + 0.07), keepE, 0.5))
          T.band(C_PAVER_EDGE, f, s0, s1, sg < 0 ? -hw - 0.14 : hw, sg < 0 ? -hw : hw + 0.14, Y_EDGE, true, 0.02);
      }
    }
    // Zebra crossings: stripes where the footway=crossing ways run across a carriageway.
    for (const id of [1416039872, 1416039873]) {
      const f = foots.find((w) => w.id === id);
      if (!f) continue;
      for (let s = 0.4; s < f.L; s += 1.0) {
        const [x, z] = at(f, s, 0);
        if (!inRoad(x, z, null, -0.4, false)) continue;
        const [ax, az] = at(f, Math.min(f.L, s + 0.5), 0);
        const yaw = Math.atan2(ax - x, az - z);
        T.box(C_MARK, x, z, 3.0, 0.5, Y_ROAD, Y_ZEBRA, yaw);
      }
    }

    // ---------------------------------------------------------------- bake into one mesh
    const bag = new kit.GeoBag();
    for (const c of T.map.keys()) bag.addColor(c, T.geometry(c));
    const group = bag.toGroup('roads-paths', { castShadow: false, receiveShadow: true });
    // Own material (still one draw call): paver bricks, asphalt grain/patches, leaf litter (world/groundDetail.ts).
    const surface = addSurfaceDetail(addGroundAO(new THREE.MeshLambertMaterial({ vertexColors: true })));
    group.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.name.endsWith(':solid')) (o as THREE.Mesh).material = surface; });

    // ---------------------------------------------------------------- street furniture (instanced props)
    const blds = campus.buildings.map((b) => b.footprint);
    const water = campus.areas.filter((a) => a.kind === 'water' || a.kind === 'pitch').map((a) => a.ring);
    const placed: Vec2[] = [];
    const free = (x: number, z: number, clear = 0.5) =>
      pointInRing(x, z, boundary) &&
      Math.hypot(x - O[0], z - O[1]) > 24 &&
      !blds.some((r) => pointInRing(x, z, r)) &&
      !water.some((r) => pointInRing(x, z, r)) &&
      !inRoad(x, z, null, clear, false) && !inFoot(x, z, null, clear, false) && !inMedianZone(x, z) &&
      !placed.some((p) => Math.hypot(p[0] - x, p[1] - z) < 1.5);
    const put = (kind: PropKind, x: number, z: number, rotY: number) => { props.add(kind, x, z, rotY); placed.push([x, z]); };
    const counts: Record<string, number> = {};
    const add = (kind: PropKind, x: number, z: number, rotY: number) => { put(kind, x, z, rotY); counts[kind] = (counts[kind] ?? 0) + 1; };

    // Streetlights along service roads inside the wall: one side, every ~27 m, arm reaching over the road.
    for (const r of roads) {
      if (!r.inside) continue;
      if (r.w < 3) continue;
      const side = r === entryWay ? 1 : r === exitWay ? -1 : -1;
      const step = 27;
      for (let s = r.closed ? 4 : 8; s < r.L - 4; s += step) {
        for (const sg of [side, -side]) {
          const off = sg * (r.w / 2 + 0.75);
          const [x, z] = at(r, s, off);
          if (!free(x, z, 0.45)) continue;
          const m = sideDir(r, s);
          const toRoad: Vec2 = [-m[0] * sg, -m[1] * sg];
          add('streetLight', x, z, Math.atan2(toRoad[0], toRoad[1]));
          break;
        }
      }
    }
    // Lamp posts along the longer footways, every ~22 m, alternating sides.
    for (const f of foots) {
      if (!f.inside || f.L < 30) continue;
      let k = 0;
      for (let s = 6; s < f.L - 3; s += 22, k++) {
        for (const sg of k % 2 ? [1, -1] : [-1, 1]) {
          const [x, z] = at(f, s, sg * (f.w / 2 + 0.6));
          if (!free(x, z, 0.4)) continue;
          add('lampPost', x, z, 0);
          break;
        }
      }
    }
    // Benches, dustbins and sign posts at walkway junctions near academic buildings.
    const acad = campus.buildings.filter((b) => ACADEMIC.test(b.name)).map((b) => ringCentroid(b.footprint));
    const junctions: Vec2[] = [];
    for (const f of foots) {
      if (!f.inside) continue;
      for (const p of [f.pts[0], f.pts[f.pts.length - 1]]) {
        if (!foots.some((g) => g !== f && distTo(g, p[0], p[1], false) < 1.5)) continue;
        if (!acad.some((c) => Math.hypot(c[0] - p[0], c[1] - p[1]) < 45)) continue;
        if (junctions.some((j) => Math.hypot(j[0] - p[0], j[1] - p[1]) < 18)) continue;
        junctions.push(p);
      }
    }
    junctions.slice(0, 9).forEach((p, i) => {
      const dirs = Array.from({ length: 12 }, (_, k) => (k / 12) * Math.PI * 2);
      const spot = (r: number, skip: number) => {
        for (const a of dirs.slice(skip).concat(dirs.slice(0, skip))) {
          const x = p[0] + Math.cos(a) * r, z = p[1] + Math.sin(a) * r;
          if (free(x, z, 0.6)) return [x, z] as Vec2;
        }
        return null;
      };
      const b = spot(2.6, i * 5 % 12);
      if (b) {
        add('bench', b[0], b[1], Math.atan2(p[0] - b[0], p[1] - b[1]));
        const d = spot(2.6, (i * 5 + 3) % 12);
        if (d) add('dustbin', d[0], d[1], 0);
      }
      if (i % 2 === 0 || i < 4) {
        const sp = spot(2.2, (i * 5 + 7) % 12) ?? spot(3.2, (i * 5 + 7) % 12) ?? spot(4.2, i % 12);
        if (sp) add('signPost', sp[0], sp[1], Math.atan2(p[0] - sp[0], p[1] - sp[1]) + Math.PI / 2);
      }
    });
    group.userData.props = counts;

    return { group, colliders: [], cameraBlockers: [] };
  },
};
