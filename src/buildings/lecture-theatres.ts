/**
 * Lecture Theatres (item #9): LT1, LT2, LT3 and the LT Parking with its two two-wheeler sheds, at the south end of the
 * academic zone, opposite the Lab Building.
 *
 * OSM: LT1 w399907863 (586 m²), LT2 w399907308 (725 m²), LT3 w1416058002 (599 m²), all height 7 / 2 levels;
 * LT Parking area w1416039841 with sheds w1416039842 / w1416039843 (5 × 49 m, height 3.2).
 *
 * Reading the footprints:
 * - LT1 is a 16.6 m wide rectangular front block (north, facing the Lab and footway 1416058062) that opens into a fan
 *   widening south to a curved back wall. Two 1.6 m bump-outs on its east/west sides meet footways 1416058023 / 1416058024:
 *   side exits. The brief says LT1 has a gabled metal roof (roof:angle 10): one ridge along the fan's axis, walls rising
 *   to meet the slope (gable triangles on the north face and on the curved back).
 * - LT2 and LT3 are two quarter-circle fans sharing a diagonal wall. Their apexes (the stage ends) meet at the NW corner,
 *   where the 3.2 m roof shed w1416058061 (owned by the `sweep` item) covers the shared foyer. Their curved backs (where
 *   the raked seating is highest) face SE and E. Footway 1416058023 ends at a notch on LT2's west face (a side door);
 *   footway 1416058022 ends on LT3's north face (a second door).
 * - Flat roofs on LT2/LT3: parapet, stair mumty + black tanks, rooftop AC condensers (the halls are air-conditioned).
 * - Curved hall walls: plaster with full-height pilaster fins and tall slit windows set high (raked seating inside),
 *   split-AC condensers at their feet.
 *
 * Draw calls: ONE merged solid mesh + ONE glass mesh for everything + 3 name boards = 5.
 */
import * as THREE from 'three';
import { pointInRing, type Ring, type Vec2 } from '../world/geo';
import type { Edge, GeoBag } from './kit';
import type { Props } from './props';
import type { ItemModule } from './types';

type KitT = typeof import('./kit');
type V3 = [number, number, number];

const LT1 = 'w399907863', LT2 = 'w399907308', LT3 = 'w1416058002';
const PARK = 'w1416039841', SHEDS = ['w1416039842', 'w1416039843'];

const PL = 0.45;              // plinth
const FLAT_TOP = 7.0;         // LT2 / LT3 roof (OSM height 7)
const PAR = 0.9;              // parapet
const EAVE1 = 5.0;            // LT1 eave at the lowest corners of the gable roof
const PITCH = Math.tan((10 * Math.PI) / 180); // roof:angle 10
const OH = 0.6;               // LT1 roof overhang
const SHEET = '#8e989d';      // galvalume sheet roof
const SHED_SHEET = '#5d7f8e'; // blue-grey sheet on the parking sheds
const STEEL = '#464b51';

export const item: ItemModule = {
  slug: 'lecture-theatres',
  claims: { buildings: [LT1, LT2, LT3, ...SHEDS], areas: [PARK] },
  front: Math.PI, // the entrances face north (-z), towards the Lab Building
  build({ building, area, kit, props }) {
    const bag = new kit.GeoBag();
    const colliders: Ring[] = [];
    const doors: { name: string; pos: Vec2 }[] = [];
    const signs: { text: string; e: Edge; t: number; y: number; out: number; w: number }[] = [];

    const f1 = building(LT1).footprint, f2 = building(LT2).footprint, f3 = building(LT3).footprint;
    lt1(bag, kit, props, f1, doors, signs, colliders);
    flatHall(bag, kit, props, f2, f3, 'Lecture Theatre 2', doors, signs, colliders);
    flatHall(bag, kit, props, f3, f2, 'Lecture Theatre 3', doors, signs, colliders);
    colliders.push(f1, f2, f3);

    // ------------------------------------------------------------ LT Parking + sheds
    const park = area(PARK).ring;
    bag.addColor('#a7a195', kit.flat(park, [], 0.09));
    for (const e of kit.edges(park, 0.5)) {
      const [x, z] = kit.onEdge(e, e.len / 2, -0.1);
      bag.add('kerb', kit.box(e.len, 0.16, 0.2, x, 0.08, z, e.rotY));
    }
    SHEDS.forEach((id, k) => shed(bag, kit, props, building(id).footprint, k));
    // lamps at the parking corners, a sign post at the north mouth
    for (const p of [[-23.2, 279], [-4.6, 279], [-23.6, 324], [-5, 324]] as Vec2[]) props.add('lampPost', p[0], p[1], 0);
    props.add('signPost', -13.5, 272.5, Math.PI);
    props.add('dustbin', -3.9, 272.5, 0);

    const group = bag.toGroup('lecture-theatres');
    for (const s of signs) {
      const m = kit.signBoard(s.text, { w: s.w, h: 0.62, bg: '#f4efe3', fg: '#1f3b5c' });
      group.add(kit.mountOnEdge(m, s.e, s.t, s.y, s.out));
    }
    // (the claimed LT Parking area keeps its default label; campus.ts adds it)
    return { group, colliders, cameraBlockers: [group], doors };
  },
};

// ================================================================ geometry helpers
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Triangles (3 points each) as a geometry, every face turned to face `out`. */
function tris(pts: V3[], out: V3): THREE.BufferGeometry {
  const v: number[] = [];
  for (let i = 0; i + 2 < pts.length; i += 3) {
    const a = pts[i];
    let b = pts[i + 1], c = pts[i + 2];
    if (dot(cross(sub(b, a), sub(c, a)), out) < 0) [b, c] = [c, b];
    v.push(...a, ...b, ...c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
}

function centroid(r: Ring): Vec2 {
  return r.reduce<Vec2>((s, p) => [s[0] + p[0] / r.length, s[1] + p[1] / r.length], [0, 0]);
}

/** Keep the part of a polygon where f(p) >= 0 (Sutherland–Hodgman against a half-plane). */
function clipHalf(ring: Ring, f: (p: Vec2) => number): Ring {
  const out: Ring = [];
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length];
    const fp = f(p), fq = f(q);
    if (fp >= 0) out.push(p);
    if ((fp >= 0) !== (fq >= 0)) {
      const t = fp / (fp - fq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}

/** Evenly spaced positions along a length, kept `margin` from both ends. */
function bays(len: number, spacing: number, margin: number): number[] {
  const usable = len - margin * 2;
  if (usable < 0.5) return len > 1.5 ? [len / 2] : [];
  const n = Math.max(1, Math.round(usable / spacing) + 1);
  if (n === 1) return [len / 2];
  return Array.from({ length: n }, (_, i) => margin + (i * usable) / (n - 1));
}

const yawOut = (e: Edge) => Math.atan2(e.normal[0], e.normal[1]);
const sq = ([x, z]: Vec2, r: number): Ring => [[x - r, z - r], [x + r, z - r], [x + r, z + r], [x - r, z + r]];

// ================================================================ shared parts
/** Window with a box chajja and sill, on edge e at t. */
function win(bag: GeoBag, kit: KitT, e: Edge, t: number, y: number, w: number, h: number, chajja = 0.5) {
  let [x, z] = kit.onEdge(e, t, 0.02);
  bag.add('glass', kit.box(w, h, 0.06, x, y + h / 2, z, e.rotY));
  [x, z] = kit.onEdge(e, t, 0.06);
  bag.add('frame', kit.box(0.06, h, 0.06, x, y + h / 2, z, e.rotY));
  [x, z] = kit.onEdge(e, t, 0.12);
  bag.add('band', kit.box(w + 0.2, 0.1, 0.24, x, y - 0.05, z, e.rotY));
  if (chajja > 0) {
    [x, z] = kit.onEdge(e, t, chajja / 2);
    bag.add('band', kit.box(w + 0.4, 0.12, chajja, x, y + h + 0.18, z, e.rotY));
  }
}

/** Full-height pilaster fin standing proud of a curved hall wall. */
function fin(bag: GeoBag, kit: KitT, e: Edge, t: number, top: number) {
  const [x, z] = kit.onEdge(e, t, 0.22);
  bag.add('cream', kit.box(0.32, top, 0.44, x, top / 2, z, e.rotY));
}

/**
 * Entrance on edge e at t: double door with fanlight, a porch landing, 3 steps, and (optionally) a canopy on two round
 * columns. Returns the column colliders and the spot just outside the steps (the `doors[]` position).
 */
function entrance(bag: GeoBag, kit: KitT, e: Edge, t: number, o: { w?: number; canopy?: boolean } = {}) {
  const w = o.w ?? 1.9, B = kit.box, rot = e.rotY;
  const P = (tt: number, out: number) => kit.onEdge(e, tt, out);
  let [x, z] = P(t, 0.03);
  bag.add('dark', B(w, 2.4, 0.08, x, PL + 1.2, z, rot));
  bag.add('glass', B(w - 0.2, 0.5, 0.08, x, PL + 2.72, z, rot));
  [x, z] = P(t, 0.08);
  bag.add('frame', B(w + 0.3, 0.15, 0.14, x, PL + 3.04, z, rot));
  for (const s of [-1, 1]) { [x, z] = P(t + (s * (w + 0.15)) / 2, 0.08); bag.add('frame', B(0.12, 2.95, 0.14, x, PL + 1.48, z, rot)); }
  // landing + steps
  const LD = 1.4, LW = w + 1.6;
  [x, z] = P(t, LD / 2);
  bag.add('stone', B(LW, PL, LD, x, PL / 2, z, rot));
  const [sx, sz] = P(t, LD + 0.9);
  kit.stairs(bag, { x: sx, z: sz, up: [-e.normal[0], -e.normal[1]], width: LW, steps: 3, rise: PL / 3, run: 0.3, key: 'stone' });
  const cols: Ring[] = [];
  if (o.canopy !== false) {
    const CD = 2.6, cy = PL + 3.1, CW = LW + 0.8;
    [x, z] = P(t, CD / 2);
    bag.add('cream', B(CW, 0.2, CD, x, cy, z, rot));
    [x, z] = P(t, CD);
    bag.add('band', B(CW, 0.6, 0.16, x, cy - 0.2, z, rot));
    for (const s of [-1, 1]) {
      const p = P(t + s * (CW / 2 - 0.4), CD - 0.35);
      bag.add('cream', kit.cylinder(0.18, 0.18, cy - 0.1, p[0], (cy - 0.1) / 2, p[1], 10));
      cols.push(sq(p, 0.25));
    }
  }
  return { cols, pos: P(t, LD + 2.2) };
}

// ================================================================ LT1: fan hall with a 10° gabled metal roof
function lt1(
  bag: GeoBag, kit: KitT, props: Props, fp: Ring,
  doors: { name: string; pos: Vec2 }[], signs: { text: string; e: Edge; t: number; y: number; out: number; w: number }[], colliders: Ring[],
) {
  const B = kit.box;
  const all = kit.edges(fp, 0.3);
  // Ridge along the fan's axis: from the middle of the fan's narrow neck to the middle of the arc's chord.
  const r0: Vec2 = [-46.27, 249.44], r1: Vec2 = [-45.1, 262.8];
  const ul = Math.hypot(r1[0] - r0[0], r1[1] - r0[1]);
  const u: Vec2 = [(r1[0] - r0[0]) / ul, (r1[1] - r0[1]) / ul];
  const n: Vec2 = [u[1], -u[0]];
  const sd = (p: Vec2) => (p[0] - r0[0]) * n[0] + (p[1] - r0[1]) * n[1];
  const D = Math.max(...fp.map((p) => Math.abs(sd(p))));
  const roofY = (p: Vec2) => EAVE1 + PITCH * (D - Math.abs(sd(p)));

  // ---- masses: plinth, walls up to the eave, then gable infill strips that follow the roof slope
  bag.add('concrete', kit.prism(kit.offsetRing(fp, -0.15), [], 0, PL));
  bag.add('plaster', kit.prism(fp, [], PL, EAVE1 - PL));
  const slopeStrip = (key: 'plaster' | 'band', a: Vec2, b: Vec2, normal: Vec2, bot: (p: Vec2) => number, top: (p: Vec2) => number, out = 0) => {
    const pts: Vec2[] = [a];
    const da = sd(a), db = sd(b);
    if (da * db < 0) { const t = da / (da - db); pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    pts.push(b);
    const off = (p: Vec2): Vec2 => [p[0] + normal[0] * out, p[1] + normal[1] * out];
    const tri: V3[] = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const p = off(pts[i]), q = off(pts[i + 1]);
      const p0: V3 = [p[0], bot(pts[i]), p[1]], p1: V3 = [p[0], top(pts[i]), p[1]];
      const q0: V3 = [q[0], bot(pts[i + 1]), q[1]], q1: V3 = [q[0], top(pts[i + 1]), q[1]];
      tri.push(p0, q0, q1, p0, q1, p1);
    }
    bag.add(key, tris(tri, [normal[0], 0, normal[1]]));
  };
  for (const e of all) slopeStrip('plaster', e.a, e.b, e.normal, () => EAVE1 - 0.01, roofY);

  // ---- roof: two sheet planes split along the ridge, a soffit underneath, fascia all round, ridge cap
  const rr = kit.offsetRing(fp, -OH);
  for (const s of [1, -1]) {
    const half = clipHalf(rr, (p) => s * sd(p));
    if (half.length < 3) continue;
    const top = kit.flat(half, [], 0).toNonIndexed();
    const pos = top.getAttribute('position');
    for (let i = 0; i < pos.count; i++) pos.setY(i, roofY([pos.getX(i), pos.getZ(i)]) + 0.12);
    top.computeVertexNormals();
    bag.addColor(SHEET, top);
    // soffit: same plane, lower, faces down
    const under = top.clone();
    const up = under.getAttribute('position');
    for (let i = 0; i < up.count; i++) up.setY(i, up.getY(i) - 0.14);
    for (let i = 0; i < up.count; i += 3) {
      const x = up.getX(i + 1), y = up.getY(i + 1), z = up.getZ(i + 1);
      up.setXYZ(i + 1, up.getX(i + 2), up.getY(i + 2), up.getZ(i + 2));
      up.setXYZ(i + 2, x, y, z);
    }
    under.computeVertexNormals();
    bag.add('band', under);
  }
  for (const e of kit.edges(rr, 0.2)) slopeStrip('band', e.a, e.b, e.normal, (p) => roofY(p) - 0.12, (p) => roofY(p) + 0.16, 0.01);
  {
    const ts = rr.map((p) => (p[0] - r0[0]) * u[0] + (p[1] - r0[1]) * u[1]);
    const t0 = Math.min(...ts), t1 = Math.max(...ts) - 0.4, L = t1 - t0;
    const mid: Vec2 = [r0[0] + u[0] * (t0 + L / 2), r0[1] + u[1] * (t0 + L / 2)];
    bag.addColor('#737c82', B(L, 0.18, 0.5, mid[0], EAVE1 + PITCH * D + 0.2, mid[1], kit.yawAlong(r0, r1)));
  }

  // ---- facades
  const north = all.find((e) => e.normal[1] < -0.95 && e.len > 12)!;
  const isArc = (e: Edge) => e.mid[1] > 258 && e.len > 3;
  const isFan = (e: Edge) => e.mid[1] > 249.5 && e.mid[1] < 258 && e.len > 10;
  for (const e of all) {
    if (e.len < 1) continue;
    kit.bandAlong(bag, e, PL + 3.3, 0.2, 0.28, 'band');
    if (e === north) continue;
    if (isArc(e) || isFan(e)) {
      // hall walls: fins at the vertices + mid, tall slit windows set high, AC condensers at the foot
      const ts = isArc(e) ? [0, e.len / 2] : bays(e.len, 4, 0.4);
      for (const t of ts) fin(bag, kit, e, t, roofY(kit.onEdge(e, t)) - 0.05);
      const slots = isArc(e) ? [e.len / 4, (3 * e.len) / 4] : bays(e.len, 4, 2.4).filter((t) => t < e.len - 2);
      for (const t of slots) win(bag, kit, e, t, PL + 3.8, 0.7, 1.1, 0.35);
      for (const t of isArc(e) ? [e.len / 4] : slots.slice(0, 2)) {
        const [x, z] = kit.onEdge(e, t, 0.45);
        props.add('acUnit', x, z, yawOut(e), 1, 0.25);
      }
    } else if (e.len > 5) {
      // straight side walls of the front block: ground-floor windows
      for (const t of bays(e.len, 3, 1.4)) win(bag, kit, e, t, PL + 0.9, 1.4, 1.5);
    }
  }
  // north face: main entrance in the middle, windows either side, clerestory band above
  {
    const e = north, mid = e.len / 2;
    for (const t of bays(e.len, 3, 1.4)) {
      if (Math.abs(t - mid) < 2.6) continue;
      win(bag, kit, e, t, PL + 0.9, 1.4, 1.5);
      win(bag, kit, e, t, PL + 3.7, 1.4, 0.8, 0.35);
    }
    const ent = entrance(bag, kit, e, mid, { w: 2.2 });
    colliders.push(...ent.cols);
    doors.push({ name: 'Lecture Theatre 1', pos: ent.pos });
    signs.push({ text: 'Lecture Theatre 1', e, t: mid, y: PL + 2.62, out: 2.7, w: 3.8 });
    for (const s of [-1, 1]) { const [x, z] = kit.onEdge(e, mid + s * 2.6, 3.6); props.add('planter', x, z, 0); }
    { const [x, z] = kit.onEdge(e, mid - 6.2, 4.2); props.add('lampPost', x, z, 0); }
    { const [x, z] = kit.onEdge(e, mid + 3.8, 2.0); props.add('dustbin', x, z, 0); }
    // cycle parking along the west half of the north face
    { const [x, z] = kit.onEdge(e, 3.0, 2.2); props.add('cycleStand', x, z, yawOut(e)); }
    [-1, -0.33, 0.33, 1].forEach((o, k) => { const [x, z] = kit.onEdge(e, 3.0 + o, 2.2); props.add('parkedCycle', x, z, yawOut(e) + (k - 1.5) * 0.05); });
  }
  // side exits on the two bump-outs (east and west), facing footways 1416058023 / 1416058024
  for (const e of all) {
    if (Math.abs(e.normal[0]) < 0.95 || e.len < 6 || e.len > 7.5) continue;
    const ent = entrance(bag, kit, e, e.len / 2, { w: 1.6 });
    colliders.push(...ent.cols);
    doors.push({ name: `Lecture Theatre 1 (${e.normal[0] > 0 ? 'east' : 'west'} exit)`, pos: ent.pos });
  }
  // benches in the gap between LT1 and LT2, against LT1's east wall
  for (const z of [235.5, 239.5]) props.add('bench', -37.6, z, Math.PI / 2);
}

// ================================================================ LT2 / LT3: flat-roofed fan halls
function flatHall(
  bag: GeoBag, kit: KitT, props: Props, fp: Ring, other: Ring, name: string,
  doors: { name: string; pos: Vec2 }[], signs: { text: string; e: Edge; t: number; y: number; out: number; w: number }[], colliders: Ring[],
) {
  const B = kit.box;
  const all = kit.edges(fp, 0.3);
  const shared = (p: Vec2) => other.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.05);
  const isShared = (e: Edge) => shared(e.a) && shared(e.b);
  const c = centroid(fp);
  const apex: Vec2 = [-23.43, 222.04]; // shared stage-end vertex, under the foyer shed w1416058061
  // Arc edges: both ends on the curved back, i.e. > 30 m from the apex (arc radius ≈ 33–36 m; straight walls end ≤ 25 m).
  const far = (p: Vec2) => Math.hypot(p[0] - apex[0], p[1] - apex[1]) > 30;
  const isArc = (e: Edge) => !isShared(e) && far(e.a) && far(e.b);
  const nearApex = (e: Edge) => Math.hypot(e.mid[0] - apex[0], e.mid[1] - apex[1]) < 9 && !isShared(e);

  bag.add('concrete', kit.prism(kit.offsetRing(fp, -0.15), [], 0, PL));
  bag.add('plaster', kit.prism(fp, [], PL, FLAT_TOP - PL));
  bag.add('roof', kit.flat(fp, [], FLAT_TOP + 0.02));
  kit.parapet(bag, fp, FLAT_TOP, PAR, 0.22, 'cream');
  for (const e of all) {
    if (isShared(e) || e.len < 0.5) continue;
    kit.bandAlong(bag, e, PL + 3.3, 0.2, 0.28, 'band');
    kit.bandAlong(bag, e, FLAT_TOP + PAR + 0.04, 0.28, 0.1, 'band');
  }

  let apexDoor: Edge | undefined;
  for (const e of all) {
    if (isShared(e) || e.len < 1) continue;
    if (isArc(e)) {
      fin(bag, kit, e, 0, FLAT_TOP + PAR);
      if (e.len < 3) continue; // the short segments where LT2 and LT3 meet: one fin, nothing else
      fin(bag, kit, e, e.len / 2, FLAT_TOP + PAR);
      for (const t of [e.len / 4, (3 * e.len) / 4]) win(bag, kit, e, t, PL + 3.9, 0.7, 2.0, 0.35);
      const [x, z] = kit.onEdge(e, e.len / 4, 0.45);
      props.add('acUnit', x, z, yawOut(e), 1, 0.25);
      continue;
    }
    if (nearApex(e)) {
      if (!apexDoor || e.len > apexDoor.len) apexDoor = e;
      continue;
    }
    // straight walls: windows on both floors
    const doorWall = name.endsWith('3') && e.normal[1] < -0.95 && e.len > 9; // LT3 north door sits at t = 1.6
    if (e.len > 3.5) for (const t of bays(e.len, 3.2, 1.3)) for (const f of [0, 1]) if (!(doorWall && f === 0 && t < 3.4)) win(bag, kit, e, t, PL + 0.9 + f * 3.3, 1.4, 1.4);
  }

  // stage-end door under the foyer shed (no canopy of its own: the shed covers it), and the name board above the shed
  if (apexDoor) {
    const ent = entrance(bag, kit, apexDoor, apexDoor.len / 2, { w: 2.2, canopy: false });
    doors.push({ name, pos: ent.pos });
    signs.push({ text: name, e: apexDoor, t: apexDoor.len / 2, y: 3.75, out: 0.08, w: Math.min(3.8, apexDoor.len - 0.6) });
    for (const s of [-1, 1]) {
      if (apexDoor.len < 7) continue;
      win(bag, kit, apexDoor, apexDoor.len / 2 + s * 3.2, PL + 0.9, 1.4, 1.4, 0);
    }
  }

  // second door: LT2's west notch (end of footway 1416058023) / LT3's north face (end of footway 1416058022)
  if (name.endsWith('2')) {
    const e = all.find((x) => x.normal[0] < -0.95 && x.len > 3 && x.len < 4)!;
    const ent = entrance(bag, kit, e, e.len / 2, { w: 1.6, canopy: false });
    doors.push({ name: `${name} (west door)`, pos: ent.pos });
    const [x, z] = kit.onEdge(e, e.len / 2, 0.5);
    bag.add('cream', B(e.len + 0.4, 0.18, 1.0, x, PL + 2.9, z, e.rotY)); // small hood
  } else {
    const e = all.find((x) => x.normal[1] < -0.95 && x.len > 9)!;
    const ent = entrance(bag, kit, e, 1.6, { w: 1.9 });
    colliders.push(...ent.cols);
    doors.push({ name: `${name} (north door)`, pos: ent.pos });
    { const [x, z] = kit.onEdge(e, 6.6, 2.0); props.add('cycleStand', x, z, yawOut(e)); }
    [-1, -0.33, 0.33, 1].forEach((o, k) => { const [x, z] = kit.onEdge(e, 6.6 + o, 2.0); props.add('parkedCycle', x, z, yawOut(e) + (k - 1.5) * 0.05); });
    { const [x, z] = kit.onEdge(e, 4.3, 3.4); props.add('planter', x, z, 0); }
    { const [x, z] = kit.onEdge(e, 9.2, 3.6); props.add('lampPost', x, z, 0); }
  }

  // ---- roof: stair mumty near the stage end with two black tanks, a row of AC condensers towards the back
  const inside = (p: Vec2, m = 2.5) => pointInRing(p[0], p[1], fp) && kit.edges(fp).every((e) => {
    const t = (p[0] - e.a[0]) * e.dir[0] + (p[1] - e.a[1]) * e.dir[1];
    if (t < 0 || t > e.len) return true;
    return Math.abs((p[0] - e.a[0]) * e.normal[0] + (p[1] - e.a[1]) * e.normal[1]) > m;
  });
  const toward = (k: number): Vec2 => [apex[0] + (c[0] - apex[0]) * k, apex[1] + (c[1] - apex[1]) * k];
  const m = toward(0.75);
  const rot = kit.yawAlong(apex, c);
  if (inside(m, 3)) {
    kit.stairTower(bag, m[0], m[1], FLAT_TOP, 3.6, 4.2, 2.8, rot);
    const [dx, dz] = [Math.cos(rot), -Math.sin(rot)];
    kit.waterTank(bag, m[0] + dx * 0.9, FLAT_TOP + 3.0, m[1] + dz * 0.9, 0.7, 1.2);
    kit.waterTank(bag, m[0] - dx * 0.9, FLAT_TOP + 3.0, m[1] - dz * 0.9, 0.7, 1.2);
  }
  for (const k of [1.35, 1.55, 1.75]) {
    const p = toward(k);
    const side: Vec2 = [Math.sin(rot) * 1.4, Math.cos(rot) * 1.4];
    for (const s of [-1, 1]) {
      const q: Vec2 = [p[0] + side[0] * s, p[1] + side[1] * s];
      if (inside(q)) props.add('acUnit', q[0], q[1], rot, 1.4, FLAT_TOP + 0.02);
    }
  }
}

// ================================================================ two-wheeler parking shed
function shed(bag: GeoBag, kit: KitT, props: Props, ring: Ring, idx: number) {
  const es = kit.edges(ring, 0.5);
  const long = es.reduce((a, b) => (b.len > a.len ? b : a));
  const short = es.reduce((a, b) => (b.len < a.len ? b : a));
  const c = centroid(ring);
  const u = long.dir, v: Vec2 = [-u[1], u[0]];
  const L = long.len, W = short.len, rot = long.rotY;
  const H = 3.2, LOW = 2.75, tilt = Math.atan2(H - LOW, W);
  const P = (a: number, b: number): Vec2 => [c[0] + u[0] * a + v[0] * b, c[1] + u[1] * a + v[1] * b];
  // which way does v point in the box's local frame after rotY? local +z maps to (sin rot, cos rot)
  const vSign = Math.sign(Math.sin(rot) * v[0] + Math.cos(rot) * v[1]) || 1;

  // sloping sheet roof (mono-pitch, high side towards +v), with a thin fascia
  const sheet = new THREE.BoxGeometry(L + 0.4, 0.05, W + 0.7).rotateX(-vSign * tilt).rotateY(rot).translate(c[0], (H + LOW) / 2 + 0.05, c[1]);
  bag.addColor(SHED_SHEET, sheet);
  // posts + longitudinal beams on both long sides
  const n = Math.max(2, Math.round(L / 4.1) + 1);
  for (const s of [-1, 1]) {
    const hh = s > 0 ? H : LOW, off = s * (W / 2 - 0.25);
    for (let i = 0; i < n; i++) {
      const [x, z] = P(-L / 2 + 0.3 + (i * (L - 0.6)) / (n - 1), off);
      bag.addColor(STEEL, kit.box(0.12, hh, 0.12, x, hh / 2, z, rot));
    }
    const [bx, bz] = P(0, off);
    bag.addColor(STEEL, kit.box(L - 0.4, 0.16, 0.1, bx, hh - 0.08, bz, rot));
  }
  // cross rafters at every post pair
  for (let i = 0; i < n; i++) {
    const a = -L / 2 + 0.3 + (i * (L - 0.6)) / (n - 1);
    const [x, z] = P(a, 0);
    const g = new THREE.BoxGeometry(0.08, 0.12, W - 0.3).rotateX(-vSign * tilt).rotateY(rot).translate(x, (H + LOW) / 2 - 0.06, z);
    bag.addColor(STEEL, g);
  }
  // concrete floor strip
  bag.addColor('#b3aea4', kit.box(L, 0.08, W, c[0], 0.1, c[1], rot));

  // parked two-wheelers in two rows facing out, with gaps (deterministic)
  const rowRot = (s: number) => Math.atan2(v[0] * s, v[1] * s);
  for (const s of [-1, 1]) {
    for (let i = 0; ; i++) {
      const a = -L / 2 + 0.8 + i * 0.95;
      if (a > L / 2 - 0.6) break;
      const h = Math.sin((i + 1) * 12.9898 + s * 78.233 + idx * 37.719) * 43758.5453;
      const r = h - Math.floor(h);
      if (r < 0.28) continue;
      const [x, z] = P(a, s * 1.25);
      props.add(r < 0.82 ? 'parkedBike' : 'parkedCycle', x, z, rowRot(s) + (r - 0.55) * 0.25);
    }
  }
}
