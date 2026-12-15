/**
 * Faculty Blocks 1–4 (item #6): four near-identical two-storey faculty-office blocks in the academic core,
 * strung along the curving footway 1416058047 between the Resource Centre and the Admin building.
 *
 * OSM: FB1 w1374828111, FB2 w1416039870, FB3 w1374932452, FB4 w1374932456 (≈343–348 m² each, height 7 m,
 * no levels tag → 2 storeys). Each outline is a ≈26 × 15 m block with small corner jogs. A short spur footway
 * (1416058041/43/44/42) ends at a collinear vertex on one long side of each block: that's the entrance. FB2/FB3 face
 * north onto the footway, FB1 faces west and FB4 faces east, so the four entrances all look at the same path.
 *
 * One shared design, `facultyBlock()`, is applied to every footprint and orients itself from the entrance edge:
 * - per the DA-IICT site each block has 18 faculty cabins + 2 TA rooms, i.e. a double-loaded corridor along the long
 *   axis with ~5 cabins per side per floor → a regular window rhythm with vertical bay fins (gallery photo Campus 32),
 *   box chajjas and sills, a first-floor band, plinth, parapet with coping, corner pilasters;
 * - the corridor ends on the two short faces as glazed slots (with a small balcony upstairs);
 * - the stair core sits behind the entrance: a tall stair window above the porch and a roof mumty with black tanks;
 * - entrance porch: raised slab, 3 steps, a railed ramp along the wall, a canopy on two round columns, glazed door
 *   with fanlight, and the "Faculty Block N" name board on the canopy fascia;
 * - split-AC units on the rear walls and roof, plus planters, benches, a lamp post and cycle/bike parking.
 *
 * Draw calls: ONE merged solid mesh + ONE glass mesh for all four blocks + 4 name boards = 6.
 */
import { pointInRing, type Ring, type Vec2 } from '../world/geo';
import type { Edge, GeoBag } from './kit';
import type { Props } from './props';
import type { ItemModule } from './types';

type KitT = typeof import('./kit');

const PL = 0.45;           // plinth / ground-floor level
const FH = 3.3;            // floor-to-floor
const ROOF = PL + FH * 2;  // 7.05 m (OSM height 7)
const PAR = 0.8;           // parapet

/** The four blocks and the point where each one's spur footway meets its wall (the entrance). */
const BLOCKS: { id: string; n: number; entrance: Vec2 }[] = [
  { id: 'w1374828111', n: 1, entrance: [-23.9, -66.83] },
  { id: 'w1416039870', n: 2, entrance: [-45.1, -73.09] },
  { id: 'w1374932452', n: 3, entrance: [-82.84, -92.22] },
  { id: 'w1374932456', n: 4, entrance: [-106.37, -79.3] },
];

export const item: ItemModule = {
  slug: 'faculty-blocks',
  claims: { buildings: BLOCKS.map((b) => b.id) },
  front: Math.PI, // FB2/FB3 (the middle of the row) face north (-z) onto the footway
  build({ building, kit, props }) {
    const bag = new kit.GeoBag();
    const plans = BLOCKS.map((blk) => facultyBlock(bag, kit, props, building(blk.id).footprint, blk.entrance));
    const group = bag.toGroup('faculty-blocks');

    const colliders: Ring[] = [];
    const doors: { name: string; pos: Vec2 }[] = [];
    BLOCKS.forEach((blk, i) => {
      const p = plans[i];
      const sign = kit.signBoard(`Faculty Block ${blk.n}`, { w: 3.6, h: 0.62, bg: '#f4efe3', fg: '#1f3b5c' });
      group.add(kit.mountOnEdge(sign, p.front, p.t0, p.signY, p.signOut));
      colliders.push(building(blk.id).footprint, ...p.colliders);
      doors.push({ name: `Faculty Block ${blk.n}`, pos: p.door });
    });
    return { group, colliders, cameraBlockers: [group], doors };
  },
};

/** Synthetic edge from a to b (for the entrance face, which OSM splits into two collinear edges at the entrance vertex). */
function makeEdge(kit: KitT, a: Vec2, b: Vec2, outward: Vec2): Edge {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  const dir: Vec2 = [dx / len, dz / len];
  let normal: Vec2 = [dz / len, -dx / len];
  if (normal[0] * outward[0] + normal[1] * outward[1] < 0) normal = [-normal[0], -normal[1]];
  return { a, b, len, dir, normal, rotY: kit.yawAlong(a, b), mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
}

/** Evenly spaced bay positions along an edge (window centres), or [] if the edge is too short. */
function bays(len: number, spacing = 3.0, margin = 1.1): number[] {
  if (len < 2.6) return [];
  const usable = len - margin * 2;
  if (usable < spacing * 0.6) return [len / 2];
  const n = Math.max(1, Math.round(usable / spacing) + 1);
  const step = usable / (n - 1);
  return Array.from({ length: n }, (_, i) => margin + i * step);
}

/** One cabin window: recessed glass, a box chajja above and a sill below (both band-coloured). */
function cabinWindow(bag: GeoBag, kit: KitT, e: Edge, t: number, floorY: number, w = 1.5, h = 1.5) {
  const y = floorY + 0.9;
  let [x, z] = kit.onEdge(e, t, 0.02);
  bag.add('glass', kit.box(w, h, 0.06, x, y + h / 2, z, e.rotY));
  [x, z] = kit.onEdge(e, t, 0.25);
  bag.add('band', kit.box(w + 0.4, 0.12, 0.5, x, y + h + 0.12, z, e.rotY)); // chajja
  [x, z] = kit.onEdge(e, t, 0.12);
  bag.add('band', kit.box(w + 0.2, 0.1, 0.24, x, y - 0.05, z, e.rotY));     // sill
}

/** Full-height vertical bay fin (pilaster) between windows, running up into the parapet. */
function fin(bag: GeoBag, kit: KitT, e: Edge, t: number) {
  const [x, z] = kit.onEdge(e, t, 0.2);
  const h = ROOF + PAR - PL;
  bag.add('cream', kit.box(0.2, h, 0.4, x, PL + h / 2, z, e.rotY));
}

/** A wall's window rhythm on both floors, skipping bays near the given exclusions. Returns the gap positions (for ACs). */
function facade(bag: GeoBag, kit: KitT, e: Edge, skip: (t: number, floor: number) => boolean, fins = true): number[] {
  const ts = bays(e.len);
  for (let f = 0; f < 2; f++) for (const t of ts) if (!skip(t, f)) cabinWindow(bag, kit, e, t, PL + f * FH);
  const gaps: number[] = [];
  for (let i = 0; i + 1 < ts.length; i++) gaps.push((ts[i] + ts[i + 1]) / 2);
  if (fins && e.len > 7) for (const t of gaps) if (!skip(t, -1)) fin(bag, kit, e, t);
  return gaps;
}

interface Plan { front: Edge; t0: number; signY: number; signOut: number; door: Vec2; colliders: Ring[] }

/** The shared Faculty Block design, applied to one footprint. */
function facultyBlock(bag: GeoBag, kit: KitT, props: Props, fp: Ring, entrance: Vec2): Plan {
  const B = kit.box;
  const all = kit.edges(fp);
  const ac = (e: Edge, t: number, y: number) => {
    const [x, z] = kit.onEdge(e, t, 0.2);
    props.add('acUnit', x, z, Math.atan2(e.normal[0], e.normal[1]), 1, y);
  };

  // ------------------------------------------------------------ the entrance face (two collinear OSM edges)
  let vi = 0, best = Infinity;
  fp.forEach((p, i) => { const d = Math.hypot(p[0] - entrance[0], p[1] - entrance[1]); if (d < best) { best = d; vi = i; } });
  const prev = fp[(vi - 1 + fp.length) % fp.length], next = fp[(vi + 1) % fp.length];
  const frontEdges = all.filter((e) => e.a === fp[vi] || e.b === fp[vi]);
  const front = makeEdge(kit, prev, next, frontEdges[0].normal);
  const ent = fp[vi];
  const t0 = (ent[0] - front.a[0]) * front.dir[0] + (ent[1] - front.a[1]) * front.dir[1];
  const side = front.len - t0 > t0 ? 1 : -1; // the ramp goes on the side with more wall
  const [nx, nz] = front.normal, [dx, dz] = front.dir;
  const rotFront = Math.atan2(nx, nz);
  const P = (t: number, out: number) => kit.onEdge(front, t, out);

  // ------------------------------------------------------------ masses
  bag.add('concrete', kit.prism(kit.offsetRing(fp, -0.18), [], 0, PL));
  bag.add('plaster', kit.prism(fp, [], PL, ROOF - PL));
  bag.add('roof', kit.flat(fp, [], ROOF + 0.02));
  kit.parapet(bag, fp, ROOF, PAR, 0.22, 'cream');
  for (const e of all) {
    if (e.len < 0.5) continue;
    kit.bandAlong(bag, e, PL + FH, 0.2, 0.3, 'band');        // first-floor slab band
    kit.bandAlong(bag, e, ROOF + PAR + 0.04, 0.28, 0.1, 'band'); // parapet coping
  }
  // Corner pilasters on the convex corners.
  fp.forEach((p) => {
    const e1 = all.find((e) => e.b === p), e2 = all.find((e) => e.a === p);
    if (!e1 || !e2 || e1.len < 0.9 || e2.len < 0.9) return;
    const mx = e1.normal[0] + e2.normal[0], mz = e1.normal[1] + e2.normal[1];
    if (!pointInRing(p[0] - mx * 0.3, p[1] - mz * 0.3, fp)) return; // concave corner
    bag.add('band', B(0.45, ROOF + PAR - 0.05, 0.45, p[0], (ROOF + PAR) / 2, p[1], e2.rotY));
  });

  // ------------------------------------------------------------ corridor ends (short faces through the centroid)
  const c: Vec2 = fp.reduce<Vec2>((s, p) => [s[0] + p[0] / fp.length, s[1] + p[1] / fp.length], [0, 0]);
  const ends = new Map<Edge, number>();
  for (const sgn of [1, -1]) {
    let endE: Edge | undefined, endT = 0, far = -Infinity;
    for (const e of all) {
      if (e.normal[0] * dx * sgn + e.normal[1] * dz * sgn < 0.9 || e.len < 3) continue;
      const t = (c[0] - e.a[0]) * e.dir[0] + (c[1] - e.a[1]) * e.dir[1];
      const reach = e.mid[0] * dx * sgn + e.mid[1] * dz * sgn;
      if (t > 0.9 && t < e.len - 0.9 && reach > far) { far = reach; endE = e; endT = t; }
    }
    if (!endE) continue;
    ends.set(endE, endT);
    for (let f = 0; f < 2; f++) {
      const y = PL + f * FH;
      let [x, z] = kit.onEdge(endE, endT, 0.02);
      bag.add('glass', B(1.3, 2.7, 0.06, x, y + 0.1 + 1.35, z, endE.rotY));
      [x, z] = kit.onEdge(endE, endT, 0.06);
      bag.add('frame', B(0.06, 2.7, 0.06, x, y + 0.1 + 1.35, z, endE.rotY));
      [x, z] = kit.onEdge(endE, endT, 0.35);
      bag.add('band', B(1.9, 0.14, 0.7, x, y + 2.95, z, endE.rotY));
    }
    // first-floor corridor balcony: slab + steel railing
    let [x, z] = kit.onEdge(endE, endT, 0.45);
    bag.add('concrete', B(1.9, 0.15, 0.9, x, PL + FH - 0.05, z, endE.rotY));
    [x, z] = kit.onEdge(endE, endT, 0.88);
    bag.add('metal', B(1.9, 0.9, 0.05, x, PL + FH + 0.5, z, endE.rotY));
  }

  // ------------------------------------------------------------ facades
  for (const e of all) {
    if (frontEdges.includes(e)) continue;
    const endT = ends.get(e);
    const gaps = facade(bag, kit, e, (t) => endT !== undefined && Math.abs(t - endT) < 1.6);
    // split ACs on the rear long walls (both floors, in the gaps between windows)
    const rear = e.normal[0] * -nx + e.normal[1] * -nz > 0.9;
    if (rear && e.len > 8) gaps.forEach((t, k) => ac(e, t, PL + (k % 2) * FH + 1.0));
  }
  // Entrance face: ground floor skips the porch; first floor skips the stair window.
  facade(bag, kit, front, (t, f) => (f === 0 || f === -1 ? Math.abs(t - t0) < 3.0 : Math.abs(t - t0) < 1.4));

  // ------------------------------------------------------------ stair core above the entrance
  {
    const w = 1.5, y0 = PL + FH + 0.3, h = ROOF - 0.4 - y0;
    let [x, z] = P(t0, 0.02);
    bag.add('glass', B(w, h, 0.06, x, y0 + h / 2, z, front.rotY));
    [x, z] = P(t0, 0.05);
    bag.add('frame', B(w, 0.06, 0.06, x, y0 + h / 2, z, front.rotY));
    for (const s of [-1, 1]) {
      [x, z] = P(t0 + s * (w / 2 + 0.15), 0.25);
      bag.add('band', B(0.25, h + 0.3, 0.5, x, y0 + h / 2, z, front.rotY));
    }
    // roof mumty over the stair, with two black tanks and a roof door
    const [mx, mz] = P(t0, -2.9), mh = 2.8;
    kit.stairTower(bag, mx, mz, ROOF, 4.0, 5.0, mh, front.rotY);
    kit.waterTank(bag, mx + dx * 1.0, ROOF + mh + 0.2, mz + dz * 1.0, 0.75, 1.3);
    kit.waterTank(bag, mx - dx * 1.0, ROOF + mh + 0.2, mz - dz * 1.0, 0.75, 1.3);
    [x, z] = P(t0 - side * 2.03, -2.9);
    bag.add('dark', B(0.06, 2.0, 0.95, x, ROOF + 1.0, z, front.rotY));
    // roof ACs behind the mumty
    for (const k of [-1, 1]) { const [ax, az] = P(t0 + k * 4.5, -7); props.add('acUnit', ax, az, rotFront, 1, ROOF + 0.02); }
  }

  // ------------------------------------------------------------ entrance porch
  const PW = 5.0, PD = 2.0;               // porch slab width / depth
  bag.add('stone', B(PW, PL, PD, ...at3(P(t0, PD / 2), PL / 2), front.rotY));
  kit.stairs(bag, { x: P(t0, PD + 0.9)[0], z: P(t0, PD + 0.9)[1], up: [-nx, -nz], width: 3.4, steps: 3, rise: PL / 3, run: 0.3, key: 'stone' });
  // glazed double door + fanlight
  {
    let [x, z] = P(t0, 0.03);
    bag.add('dark', B(1.9, 2.4, 0.08, x, PL + 1.2, z, front.rotY));
    bag.add('glass', B(1.7, 0.5, 0.08, x, PL + 2.72, z, front.rotY));
    [x, z] = P(t0, 0.08);
    bag.add('frame', B(2.2, 0.15, 0.14, x, PL + 3.04, z, front.rotY));
    for (const s of [-1, 0, 1]) { [x, z] = P(t0 + s * 1.0, 0.08); bag.add('frame', B(0.1, 2.95, 0.14, x, PL + 1.48, z, front.rotY)); }
  }
  // canopy slab + fascia on two round columns
  const CD = 2.6, cy = PL + FH - 0.2;
  bag.add('cream', B(PW + 0.6, 0.22, CD, ...at3(P(t0, CD / 2), cy), front.rotY));
  bag.add('band', B(PW + 0.6, 0.75, 0.16, ...at3(P(t0, CD), cy - 0.2), front.rotY));
  const cols: Vec2[] = [P(t0 - 2.2, CD - 0.4), P(t0 + 2.2, CD - 0.4)];
  for (const [x, z] of cols) bag.add('cream', kit.cylinder(0.2, 0.2, cy - 0.1, x, (cy - 0.1) / 2, z, 10));
  // ramp along the wall, climbing towards the porch, with a steel handrail
  {
    const RL = 5.4, RW = 1.4, rOut = 0.9;
    const tLow = t0 + side * (PW / 2 + RL);
    const [rx, rz] = P(tLow, rOut);
    const up: Vec2 = [-side * dx, -side * dz];
    kit.ramp(bag, { x: rx, z: rz, up, width: RW, length: RL, rise: PL, key: 'stone' });
    const [hx, hz] = P(tLow - side * RL / 2, rOut + RW / 2);
    bag.add('metal', B(RL, 0.05, 0.05, hx, PL / 2 + 0.95, hz, front.rotY));
    for (let k = 0; k <= 3; k++) {
      const tt = tLow - side * (RL * k / 3);
      const [px, pz] = P(tt, rOut + RW / 2);
      bag.add('metal', B(0.05, 0.95, 0.05, px, (PL * k) / 3 + 0.47, pz, front.rotY));
    }
  }

  // ------------------------------------------------------------ surroundings (instanced props)
  for (const s of [-1, 1]) { const [x, z] = P(t0 + s * 2.2, PD + 1.0); props.add('planter', x, z, 0); }
  { const [x, z] = P(t0 + side * 3.3, PD + 3.2); props.add('lampPost', x, z, 0); }
  for (const k of [5.2, 7.2]) { const [x, z] = P(t0 + side * k, 4.2); props.add('bench', x, z, rotFront); }
  { const [x, z] = P(t0 - side * 3.4, PD + 0.6); props.add('dustbin', x, z, 0); }
  // cycle stand + cycles and bikes along the wall on the non-ramp side
  { const [x, z] = P(t0 - side * 6.0, 2.0); props.add('cycleStand', x, z, rotFront); }
  [-1, -0.33, 0.33].forEach((o, k) => { const [x, z] = P(t0 - side * (6.0 + o), 2.0); props.add('parkedCycle', x, z, rotFront + (k - 1) * 0.06); });
  for (const o of [8.2, 9.1]) { const [x, z] = P(t0 - side * o, 2.0); props.add('parkedBike', x, z, rotFront + 0.08); }

  const sq = ([x, z]: Vec2, r: number): Ring => [[x - r, z - r], [x + r, z - r], [x + r, z + r], [x - r, z + r]];
  return {
    front, t0,
    signY: cy - 0.2 - 0.31,
    signOut: CD + 0.1,
    door: P(t0, PD + 1.4),
    colliders: cols.map((p) => sq(p, 0.28)),
  };
}

/** [x, z] + y → box centre args (x, y, z). */
function at3([x, z]: Vec2, y: number): [number, number, number] {
  return [x, y, z];
}
