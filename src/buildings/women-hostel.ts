/**
 * Women's Hall of Residence (item #12): "House of Residence Women" in OSM, the J and K wings, on the south-east of the
 * academic core between SAC 2 and the east service road.
 *
 * OSM: w1375050744 (2519 m², height 7 → 2 storeys). The outline is a "V" with its tip at the east, where footway
 * 1416057996 comes in from the service road. One ~44 × 15 m bar runs south-west from the tip and ends in a ~32 × 14 m
 * head bar turned north-west; the other bar runs north-west and ends in a ~32 × 22 m head bar. Together they wrap the
 * courtyard garden w1416058018, which opens to the west; footway 1416057997 crosses it and ends at the inner corner.
 * Small bumps on the outer faces (the 2–3 m jogs) read as stair towers.
 *
 * Per the DAU site / Careers360 the hall has 2 wings, J and K, ~400 residents (twin sharing). No photos of the building
 * were found, so the facade language follows the Men's HoR wings next door (HOR-image_1): beige plaster, punched
 * windows in projecting cream surrounds on both faces of each double-loaded bar, a balcony alcove mid-way along each
 * long face with clothes drying on the rail, corner downpipes, a roof mumty with the wing letter painted on it, black
 * tanks and a roof clothesline. The wing assignment (north bar = J, south bar = K) is a guess.
 *
 * Entrances: the main entrance at the east tip (canopy porch on two columns, steps + ramp, glazed door, the
 * "Women's Hall of Residence" board) with a security cabin beside the footway (women's hostel: guarded entry), and a
 * "J Wing" / "K Wing" door pair at the courtyard's inner corner where footway 1416057997 ends.
 *
 * Draw calls: ONE solid mesh + ONE glass mesh + ONE sign-atlas mesh (all boards and painted letters) = 3.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, pointInRing, type Ring, type Vec2 } from '../world/geo';
import type { Edge, GeoBag } from './kit';
import type { Props } from './props';
import type { ItemModule } from './types';

type KitT = typeof import('./kit');

// ---------------------------------------------------------------- dimensions
const ID = 'w1375050744';
const PL = 0.45;                 // plinth
const FLOORS = 2;                // OSM height 7 → 2 storeys
const FH = (7 - PL) / FLOORS;    // 3.275
const ROOF = PL + FH * FLOORS;   // 7.0
const PAR = 0.9;

const MAIN_DOOR: Vec2 = [-42.68, -197.81];   // footway 1416057996 meets the east tip
const INNER_CORNER: Vec2 = [-58.92, -196.7]; // footway 1416057997 ends here (courtyard)
const CABIN: Vec2 = [-36.2, -202.6];         // security cabin, north side of the entry footway

const CLOTHES = ['#c0392b', '#2e86c1', '#f1c40f', '#27ae60', '#ecf0f1', '#8e44ad', '#e67e22', '#e84393', '#d35400', '#16a085', '#f5b7b1', '#fd79a8'];
const NAVY = '#1f3b5c';

export const item: ItemModule = {
  slug: 'women-hostel',
  claims: { buildings: [ID] },
  front: Math.PI / 2, // the main entrance at the V's tip faces east, towards the service road
  build({ building, kit, props }) {
    const fp = building(ID).footprint;
    const bag = new kit.GeoBag();
    const signs = new SignAtlas();
    const H: Helpers = { bag, kit, props, signs, rand: mulberry32(1207) };

    const ring = simplify(fp);
    const es = kit.edges(ring);
    const near = (p: Vec2) => es.reduce((m, e) => (distToEdge(e, p) < distToEdge(m, p) ? e : m));
    const tOn = (e: Edge, p: Vec2) => (p[0] - e.a[0]) * e.dir[0] + (p[1] - e.a[1]) * e.dir[1];

    // Openings that keep windows away: edge → list of [t, halfWidth]
    const keepOut = new Map<Edge, [number, number][]>();
    const reserve = (e: Edge, t: number, hw: number) => keepOut.set(e, [...(keepOut.get(e) ?? []), [t, hw]]);

    // main entrance at the east tip
    const mainE = near(MAIN_DOOR);
    const mainT = tOn(mainE, MAIN_DOOR);
    reserve(mainE, mainT, 2.6);
    // courtyard doors on the two inner edges either side of the inner corner
    const innerEs = es.filter((e) => e.len > 30 && (dist(e.a, INNER_CORNER) < 1 || dist(e.b, INNER_CORNER) < 1));
    const wingDoors = innerEs.map((e) => {
      const t = dist(e.a, INNER_CORNER) < 1 ? 3.6 : e.len - 3.6;
      // the bar whose far end lies further north is J, the other K
      const far = dist(e.a, INNER_CORNER) < 1 ? e.b : e.a;
      return { e, t, L: far[1] < INNER_CORNER[1] ? 'J' : 'K' };
    });
    for (const d of wingDoors) reserve(d.e, d.t, 2.0);

    // ------------------------------------------------------------ masses
    bag.add('concrete', kit.prism(kit.offsetRing(fp, -0.15), [], 0, PL));
    bag.add('plaster', kit.prism(fp, [], PL, ROOF - PL));
    bag.add('roof', kit.flat(fp, [], ROOF + 0.02));
    ringParapet(bag, kit, fp, ROOF, PAR);

    // ------------------------------------------------------------ facades
    for (const e of es) {
      if (e.len < 1.2) continue;
      const rot = yawN(e.normal);
      kit.bandAlong(bag, e, PL + FH - 0.05, 0.12, 0.22, 'band'); // first-floor slab band
      if (e.len < 4.4) {
        // stair-tower jogs: one tall stair slot window
        if (e.len >= 2.2 && !keepOut.has(e)) {
          const [x, z] = kit.onEdge(e, e.len / 2, 0.03);
          const h = ROOF - PL - 1.6;
          bag.add('glass', quad(0.8, h, x, PL + 1.0 + h / 2, z, rot));
        }
        continue;
      }
      const alcove = e.len >= 30 ? e.len / 2 : null;
      if (alcove !== null) reserve(e, alcove, 2.7);
      const blocked = (t: number) => (keepOut.get(e) ?? []).some(([c, hw]) => Math.abs(t - c) < hw);
      for (const t of bays(e.len, 3.9, 1.6)) {
        if (blocked(t)) continue;
        for (let f = 0; f < FLOORS; f++) podWindow(H, e, t, PL + f * FH);
      }
      if (e.len >= 12) for (const t of [0.3, e.len - 0.3]) {
        const [x, z] = kit.onEdge(e, t, 0.08);
        bag.add('metal', kit.box(0.12, ROOF, 0.12, x, ROOF / 2, z, rot));
      }
      if (alcove !== null) balconyAlcove(H, e, alcove);
    }

    // ------------------------------------------------------------ entrances
    const doors: { name: string; pos: Vec2 }[] = [];
    const colliders: Ring[] = [fp];
    {
      const r = mainPorch(H, mainE, mainT);
      doors.push({ name: "Women's Hall of Residence", pos: r.door });
      colliders.push(...r.colliders);
    }
    for (const d of wingDoors) doors.push(wingDoor(H, d.e, d.t, d.L));
    colliders.push(securityCabin(H, CABIN));

    // ------------------------------------------------------------ roof
    roof(H, fp);

    // ------------------------------------------------------------ courtyard garden (w1416058018) and approach
    grounds(H, fp);

    const group = bag.toGroup('women-hostel');
    group.add(signs.toMesh());
    return { group, colliders, cameraBlockers: [group], doors };
  },
};

// ---------------------------------------------------------------- shared helpers
interface Helpers { bag: GeoBag; kit: KitT; props: Props; signs: SignAtlas; rand: () => number }

const yawN = (n: Vec2) => Math.atan2(n[0], n[1]);
const dist = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function distToEdge(e: Edge, p: Vec2) {
  const t = Math.max(0, Math.min(e.len, (p[0] - e.a[0]) * e.dir[0] + (p[1] - e.a[1]) * e.dir[1]));
  return dist(p, [e.a[0] + e.dir[0] * t, e.a[1] + e.dir[1] * t]);
}

/** Drop vertices where the outline barely turns, so OSM's split long walls become one edge. */
function simplify(ring: Ring, cosTol = 0.985): Ring {
  const out = ring.filter((p, i) => {
    const a = ring[(i - 1 + ring.length) % ring.length], b = ring[(i + 1) % ring.length];
    const d1 = [p[0] - a[0], p[1] - a[1]], d2 = [b[0] - p[0], b[1] - p[1]];
    const l = Math.hypot(d1[0], d1[1]) * Math.hypot(d2[0], d2[1]);
    return l < 1e-6 || (d1[0] * d2[0] + d1[1] * d2[1]) / l < cosTol;
  });
  return out.length >= 3 ? out : ring;
}

/** Evenly spaced bay positions along an edge. */
function bays(len: number, spacing: number, margin: number): number[] {
  const usable = len - margin * 2;
  if (usable < 0.5) return len > 2.4 ? [len / 2] : [];
  const n = Math.max(1, Math.round(usable / spacing) + 1);
  if (n === 1) return [len / 2];
  return Array.from({ length: n }, (_, i) => margin + (i * usable) / (n - 1));
}

/** Vertical quad facing yaw rotY (2 triangles). */
function quad(w: number, h: number, x: number, y: number, z: number, rotY: number) {
  return new THREE.PlaneGeometry(w, h).rotateY(rotY).translate(x, y, z);
}

/** Railing bar as a thin dark outward-facing quad. */
function rail(bag: GeoBag, w: number, h: number, x: number, y: number, z: number, rot: number) {
  bag.add('dark', quad(w, h, x, y, z, rot));
}

/** Cheap black Sintex tank (7 sides) on a concrete pad. */
function tank(bag: GeoBag, kit: KitT, x: number, y: number, z: number, r = 0.75, h = 1.3) {
  bag.add('tank', kit.cylinder(r, r, h, x, y + 0.3 + h / 2, z, 7));
  bag.add('concrete', kit.box(r * 2.2, 0.3, r * 2.2, x, y + 0.15, z));
}

/** A hanging garment: a coloured double-sided quad whose top edge is at y. */
function cloth(H: Helpers, x: number, y: number, z: number, rotY: number) {
  const w = 0.35 + H.rand() * 0.35, h = 0.45 + H.rand() * 0.55;
  const c = CLOTHES[Math.floor(H.rand() * CLOTHES.length)];
  H.bag.addColor(c, quad(w, h, x, y - h / 2, z, rotY));
  H.bag.addColor(c, quad(w, h, x, y - h / 2, z, rotY + Math.PI));
}

/** Clothesline between two T-posts at a and b (posts standing on y0), with clothes pegged along both lines. */
function clothesline(H: Helpers, a: Vec2, b: Vec2, y0: number, n = 5) {
  const { bag, kit } = H;
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  const ux = dx / len, uz = dz / len, rot = kit.yawAlong(a, b), across = rot + Math.PI / 2;
  const PH = 1.9;
  for (const p of [a, b]) {
    bag.add('metal', kit.box(0.07, PH, 0.07, p[0], y0 + PH / 2, p[1]));
    bag.add('metal', kit.box(0.9, 0.06, 0.06, p[0], y0 + PH, p[1], across));
  }
  for (const s of [-0.4, 0.4]) {
    const ox = -uz * s, oz = ux * s;
    bag.add('white', kit.box(len, 0.025, 0.025, (a[0] + b[0]) / 2 + ox, y0 + PH - 0.02, (a[1] + b[1]) / 2 + oz, rot));
    for (let i = 0; i < n; i++) {
      if (H.rand() < 0.2) continue;
      const t = ((i + 0.5 + (H.rand() - 0.5) * 0.4) / n) * len;
      cloth(H, a[0] + ux * t + ox, y0 + PH - 0.03, a[1] + uz * t + oz, rot);
    }
  }
}

/** Parapet as one extruded ring plus a flat coping ring on top. */
function ringParapet(bag: GeoBag, kit: KitT, fp: Ring, top: number, h: number) {
  const inner = kit.offsetRing(fp, 0.22);
  bag.add('plaster', kit.prism(fp, [inner], top, h));
  bag.add('band', kit.flat(kit.offsetRing(fp, -0.06), [inner], top + h + 0.01));
}

/** Punched room window in a projecting cream surround with a hood, glass on its face (6 triangles). */
function podWindow(H: Helpers, e: Edge, t: number, floorY: number) {
  const rot = yawN(e.normal), y = floorY + 0.85 + 0.72, D = 0.2;
  let [x, z] = H.kit.onEdge(e, t, D);
  H.bag.add('cream', quad(1.8, 1.95, x, y, z, rot));
  [x, z] = H.kit.onEdge(e, t, D / 2);
  H.bag.add('cream', new THREE.PlaneGeometry(1.8, D).rotateX(-Math.PI / 2).rotateY(rot).translate(x, y + 0.975, z));
  [x, z] = H.kit.onEdge(e, t, D + 0.01);
  H.bag.add('glass', quad(1.2, 1.4, x, y - 0.05, z, rot));
}

// ---------------------------------------------------------------- facade features
/** Mid-face alcove: two fins, a ground-floor side door with steps, and a railed first-floor balcony with drying clothes. */
function balconyAlcove(H: Helpers, e: Edge, t0: number) {
  const { bag, kit } = H;
  const rot = yawN(e.normal), P = (t: number, out: number) => kit.onEdge(e, t, out);
  for (const s of [-1, 1]) {
    const [x, z] = P(t0 + s * 1.75, 0.5);
    bag.add('cream', kit.box(0.35, ROOF + PAR - 0.1, 1.0, x, (ROOF + PAR - 0.1) / 2, z, rot));
  }
  // ground floor: grilled side door
  let [x, z] = P(t0, 0.03);
  bag.add('dark', quad(1.6, 2.3, x, PL + 1.15, z, rot));
  [x, z] = P(t0, 0.08);
  bag.add('frame', kit.box(1.9, 0.14, 0.16, x, PL + 2.37, z, rot));
  const [sx, sz] = P(t0, 0.95);
  kit.stairs(bag, { x: sx, z: sz, up: [-e.normal[0], -e.normal[1]], width: 2.4, steps: 3, rise: PL / 3, run: 0.3, key: 'stone' });
  // upper floor balconies
  for (let f = 1; f < FLOORS; f++) {
    const y = PL + f * FH;
    [x, z] = P(t0, 0.55);
    bag.add('concrete', kit.box(3.2, 0.16, 1.1, x, y - 0.08, z, rot));
    [x, z] = P(t0, 0.02);
    bag.add('dark', quad(3.0, 2.7, x, y + 1.38, z, rot));
    [x, z] = P(t0, 1.05);
    rail(bag, 3.15, 0.06, x, y + 1.0, z, rot);
    rail(bag, 3.15, 0.05, x, y + 0.55, z, rot);
    for (const o of [-1.0, -0.2, 0.55, 1.2]) {
      if (H.rand() < 0.25) continue;
      const [cx, cz] = P(t0 + o, 1.09);
      cloth(H, cx, y + 1.02, cz, rot);
    }
  }
  // ACs are rare in this non-AC hall; a bench and a dustbin by the side door
  { const [bx, bz] = P(t0 - 3.4, 2.4); H.props.add('bench', bx, bz, rot); }
  { const [bx, bz] = P(t0 + 2.6, 1.0); H.props.add('dustbin', bx, bz, 0); }
}

/** Main entrance at the east tip: raised porch, steps, ramp, canopy on two columns, glazed door, name board. */
function mainPorch(H: Helpers, e: Edge, t0: number): { door: Vec2; colliders: Ring[] } {
  const { bag, kit, props, signs } = H;
  const B = kit.box;
  const rot = yawN(e.normal), [nx, nz] = e.normal, [dx, dz] = e.dir;
  const P = (t: number, out: number) => kit.onEdge(e, t, out);
  const PW = 4.4, PD = 1.8;
  { const [x, z] = P(t0, PD / 2); bag.add('stone', B(PW, PL, PD, x, PL / 2, z, e.rotY)); }
  { const [x, z] = P(t0, PD + 0.9); kit.stairs(bag, { x, z, up: [-nx, -nz], width: 3.0, steps: 3, rise: PL / 3, run: 0.3, key: 'stone' }); }
  // glazed double door + fanlight + frame
  {
    let [x, z] = P(t0, 0.03);
    bag.add('dark', B(1.9, 2.4, 0.08, x, PL + 1.2, z, e.rotY));
    bag.add('glass', B(1.7, 0.45, 0.08, x, PL + 2.7, z, e.rotY));
    [x, z] = P(t0, 0.08);
    bag.add('frame', B(2.2, 0.15, 0.14, x, PL + 3.0, z, e.rotY));
    for (const s of [-1, 0, 1]) { [x, z] = P(t0 + s * 1.0, 0.08); bag.add('frame', B(0.1, 2.9, 0.14, x, PL + 1.45, z, e.rotY)); }
  }
  // canopy slab + fascia on two round columns
  const CD = 2.5, cy = PL + FH - 0.25;
  { const [x, z] = P(t0, CD / 2); bag.add('cream', B(PW + 0.6, 0.22, CD, x, cy, z, e.rotY)); }
  { const [x, z] = P(t0, CD); bag.add('band', B(PW + 0.6, 0.7, 0.16, x, cy - 0.2, z, e.rotY)); }
  const cols: Vec2[] = [P(t0 - 2.0, CD - 0.4), P(t0 + 2.0, CD - 0.4)];
  for (const [x, z] of cols) bag.add('cream', kit.cylinder(0.2, 0.2, cy - 0.1, x, (cy - 0.1) / 2, z, 10));
  {
    const [x, z] = P(t0, CD + 0.1);
    signs.add("Women's Hall of Residence", { w: 4.6, h: 0.62, bg: '#f4efe3', fg: NAVY, sub: 'Wings J & K' }, x, cy - 0.53, z, rot);
  }
  // ramp along the wall towards the vertex-0 side, with a handrail
  {
    const side = t0 > e.len - t0 ? -1 : 1; // more wall on the low-t side → ramp there
    const RL = 3.0, RW = 1.2, rOut = 0.8;
    const tLow = t0 + side * (PW / 2 + RL);
    const [rx, rz] = P(tLow, rOut);
    kit.ramp(bag, { x: rx, z: rz, up: [-side * dx, -side * dz], width: RW, length: RL, rise: PL, key: 'stone' });
    const [hx, hz] = P(tLow - (side * RL) / 2, rOut + RW / 2);
    bag.add('metal', B(RL, 0.05, 0.05, hx, PL / 2 + 0.95, hz, e.rotY));
  }
  // surroundings
  for (const s of [-1, 1]) { const [x, z] = P(t0 + s * 2.0, PD + 1.2); props.add('planter', x, z, 0); }
  { const [x, z] = P(t0 + 3.6, PD + 3.0); props.add('lampPost', x, z, 0); }
  { const [x, z] = P(t0 - 3.6, PD + 3.0); props.add('lampPost', x, z, 0); }
  const sq = ([x, z]: Vec2, r: number): Ring => [[x - r, z - r], [x + r, z - r], [x + r, z + r], [x - r, z + r]];
  return { door: P(t0, PD + 1.6), colliders: cols.map((p) => sq(p, 0.28)) };
}

/** Courtyard-side wing door with a small canopy, steps and a "J Wing" / "K Wing" board, plus cycle parking. */
function wingDoor(H: Helpers, e: Edge, t: number, L: string): { name: string; pos: Vec2 } {
  const { bag, kit, props, signs } = H;
  const rot = yawN(e.normal), P = (tt: number, out: number) => kit.onEdge(e, tt, out);
  let [x, z] = P(t, 0.03);
  bag.add('dark', quad(1.7, 2.4, x, PL + 1.2, z, rot));
  [x, z] = P(t, 0.08);
  bag.add('frame', kit.box(2.0, 0.14, 0.16, x, PL + 2.47, z, rot));
  [x, z] = P(t, 0.7);
  bag.add('cream', kit.box(2.8, 0.16, 1.4, x, PL + 2.75, z, rot)); // canopy
  [x, z] = P(t, 0.04);
  signs.add(`${L} Wing`, { w: 1.5, h: 0.42, bg: '#f4efe3', fg: NAVY }, x, PL + 2.85, z, rot);
  const [sx, sz] = P(t, 0.95);
  kit.stairs(bag, { x: sx, z: sz, up: [-e.normal[0], -e.normal[1]], width: 2.4, steps: 3, rise: PL / 3, run: 0.3, key: 'stone' });
  // cycles and scooties along the wall, away from the inner corner
  const dir = t < e.len / 2 ? 1 : -1;
  const ct = t + dir * 5.5;
  { const [cx, cz] = P(ct, 1.6); props.add('cycleStand', cx, cz, rot); }
  [-1, -0.33, 0.33, 1].forEach((o, k) => {
    if (H.rand() < 0.15) return;
    const [cx, cz] = P(ct + o, 1.6);
    props.add('parkedCycle', cx, cz, rot + (k - 1.5) * 0.05);
  });
  for (const o of [3.0, 3.9]) { const [bx, bz] = P(ct + dir * o, 1.8); props.add('parkedBike', bx, bz, rot + 0.08); }
  { const [lx, lz] = P(t - dir * 0.5, 3.2); props.add('lampPost', lx, lz, 0); }
  return { name: `${L} Wing`, pos: P(t, 2.0) };
}

/** Guard cabin by the entry footway (women's hostel: guarded entry), with a small "Security" board. */
function securityCabin(H: Helpers, c: Vec2): Ring {
  const { bag, kit, signs } = H;
  const [x, z] = c, W = 2.2, D = 2.2, h = 2.6;
  bag.add('cream', kit.box(W, h, D, x, h / 2, z));
  bag.add('band', kit.box(W + 0.5, 0.18, D + 0.5, x, h + 0.09, z));
  bag.add('band', kit.box(W + 0.1, 0.25, D + 0.1, x, 0.12, z));
  // faces south (+z) onto the footway: window + door
  bag.add('glass', quad(1.2, 0.9, x - 0.3, 1.5, z + D / 2 + 0.01, 0));
  bag.add('dark', quad(0.8, 2.0, x + 1.11, 1.0, z + 0.3, Math.PI / 2)); // door on the east side
  bag.add('glass', quad(1.0, 0.8, x + W / 2 + 0.01, 1.6, z - 0.5, Math.PI / 2));
  signs.add('Security', { w: 1.2, h: 0.3, bg: NAVY, fg: '#ffffff' }, x, h - 0.45, z + D / 2 + 0.02, 0);
  H.props.add('bollard', x + 2.0, z + 1.3, 0);
  H.props.add('dustbin', x - 1.6, z + 1.4, 0);
  return [[x - W / 2, z - D / 2], [x + W / 2, z - D / 2], [x + W / 2, z + D / 2], [x - W / 2, z + D / 2]];
}

// ---------------------------------------------------------------- roof
function roof(H: Helpers, fp: Ring) {
  const { bag, kit, props, signs } = H;
  const inside = (p: Vec2) => pointInRing(p[0], p[1], fp);
  // Bar axes (from the OSM outline): K bar runs from the tip to the south-west, J bar to the north-west.
  const bars: { L: string; c: Vec2; u: Vec2; head: Vec2; hu: Vec2 }[] = [
    { L: 'K', c: [-64.0, -177.4], u: [-0.6, 0.8], head: [-97.0, -160.5], hu: [-0.8, -0.6] },
    { L: 'J', c: [-68.5, -213.2], u: [-0.8, -0.6], head: [-103.5, -221.0], hu: [0.6, -0.8] },
  ];
  for (const b of bars) {
    const [cx, cz] = b.c, [ux, uz] = b.u, v: Vec2 = [uz, -ux];
    const rot = yawN(v), mh = 2.6;
    // mumty over the alcove stair with the painted wing letter on both long faces
    kit.stairTower(bag, cx, cz, ROOF, 4.6, 3.4, mh, rot);
    for (const s of [-1, 1]) {
      signs.add(b.L, { w: 1.7, h: 1.7, bg: '#e3d3b2', fg: '#8a2f4a', letter: true },
        cx + v[0] * s * 1.72, ROOF + 0.45, cz + v[1] * s * 1.72, yawN([v[0] * s, v[1] * s]));
      tank(bag, kit, cx + ux * s * 1.2, ROOF + mh + 0.2, cz + uz * s * 1.2);
    }
    // more tanks along the bar, a roof clothesline and two ACs
    for (const k of [-12, 12]) { const p: Vec2 = [cx + ux * k, cz + uz * k]; if (inside(p)) tank(bag, kit, p[0], ROOF, p[1], 0.8, 1.4); }
    {
      const k = 7.5, a: Vec2 = [cx + ux * k - v[0] * 3.4, cz + uz * k - v[1] * 3.4], bb: Vec2 = [cx + ux * k + v[0] * 3.4, cz + uz * k + v[1] * 3.4];
      if (inside(a) && inside(bb)) clothesline(H, a, bb, ROOF, 5);
    }
    // head bar: a second mumty, tanks and a long clothesline
    const [hx, hz] = b.head, [hux, huz] = b.hu, hv: Vec2 = [huz, -hux];
    kit.stairTower(bag, hx + hux * 6, hz + huz * 6, ROOF, 3.4, 4.0, mh, yawN(hv));
    tank(bag, kit, hx + hux * 6 - hv[0] * 0.9, ROOF + mh + 0.2, hz + huz * 6 - hv[1] * 0.9);
    tank(bag, kit, hx + hux * 6 + hv[0] * 0.9, ROOF + mh + 0.2, hz + huz * 6 + hv[1] * 0.9);
    {
      const a: Vec2 = [hx - hux * 6, hz - huz * 6], bb: Vec2 = [hx + hux * 1.5, hz + huz * 1.5];
      if (inside(a) && inside(bb)) clothesline(H, a, bb, ROOF, 6);
    }
    const ac: Vec2 = [hx - hux * 9 + hv[0] * 3, hz - huz * 9 + hv[1] * 3];
    if (inside(ac)) props.add('acUnit', ac[0], ac[1], yawN(hv), 1, ROOF + 0.02);
  }
}

// ---------------------------------------------------------------- grounds
function grounds(H: Helpers, fp: Ring) {
  const { props } = H;
  const clear = (p: Vec2) => !pointInRing(p[0], p[1], fp);
  // lamps and benches along footway 1416057997 through the courtyard ((-95.4,-194.5) → (-58.9,-196.7))
  for (const x of [-90, -78, -66]) {
    const z = -194.5 + ((x + 95.4) / 36.5) * -2.2;
    if (clear([x, z - 2.6])) props.add('lampPost', x, z - 2.6, 0);
    if (clear([x + 4, z + 2.4])) props.add('bench', x + 4, z + 2.4, Math.PI);
  }
  // a free-standing clothesline and planters on the courtyard lawn
  clothesline(H, [-84, -205], [-78, -200.5], 0, 6);
  for (const p of [[-72, -189], [-82, -183], [-92, -202]] as Vec2[]) if (clear(p)) props.add('planter', p[0], p[1], 0);
  // the east approach: lamps along footway 1416057996 and a cycle stand by the cabin
  for (const x of [-30, -36.5 + 8]) props.add('lampPost', x, -195.2, 0);
  props.add('cycleStand', -31, -201.2, Math.PI);
  [-1, -0.33, 0.33, 1].forEach((o) => props.add('parkedCycle', -31 + o, -201.2, Math.PI));
  for (const x of [-27.5, -26.6, -25.7]) props.add('parkedBike', x, -201.4, Math.PI + 0.08);
  props.add('bench', -38.5, -193.6, Math.PI);
}

// ---------------------------------------------------------------- sign atlas (all boards in one draw call)
interface SignStyle { w: number; h: number; bg: string; fg: string; sub?: string; letter?: boolean }

/** Collects sign quads; draws each unique board once into a shared canvas and merges all quads into one mesh. */
class SignAtlas {
  private quads: { key: string; style: SignStyle; text: string; x: number; y: number; z: number; rot: number }[] = [];
  /** y is the bottom of the board; the board faces yaw rot. */
  add(text: string, style: SignStyle, x: number, y: number, z: number, rot: number) {
    this.quads.push({ key: `${text}|${style.bg}|${style.fg}|${style.sub ?? ''}|${style.w}x${style.h}`, style, text, x, y, z, rot });
  }
  toMesh(): THREE.Mesh {
    const CW = 512, CH = 128, COLS = 2;
    const keys = [...new Set(this.quads.map((q) => q.key))];
    const rows = Math.ceil(keys.length / COLS);
    const canvas = document.createElement('canvas');
    canvas.width = CW * COLS; canvas.height = CH * rows;
    const g = canvas.getContext('2d')!;
    const rects = new Map<string, { u0: number; v0: number; u1: number; v1: number }>();
    keys.forEach((key, i) => {
      const q = this.quads.find((qq) => qq.key === key)!;
      const s = q.style, aspect = s.w / s.h;
      const w = Math.min(CW, CH * aspect), h = w / aspect;
      const x0 = (i % COLS) * CW, y0 = Math.floor(i / COLS) * CH;
      g.fillStyle = s.bg; g.fillRect(x0, y0, w, h);
      g.fillStyle = s.fg; g.textAlign = 'center'; g.textBaseline = 'middle';
      const font = (px: number, wt = 700) => `${wt} ${px}px "DM Sans", system-ui, sans-serif`;
      if (s.letter) { g.font = font(h * 0.82, 800); g.fillText(q.text, x0 + w / 2, y0 + h * 0.54); }
      else if (s.sub) {
        g.font = font(h * 0.42); g.fillText(q.text, x0 + w / 2, y0 + h * 0.38, w * 0.94);
        g.font = font(h * 0.24, 500); g.fillText(s.sub, x0 + w / 2, y0 + h * 0.77, w * 0.94);
      } else { g.font = font(h * 0.58); g.fillText(q.text, x0 + w / 2, y0 + h / 2, w * 0.92); }
      if (!s.letter) { g.strokeStyle = s.fg; g.lineWidth = 3; g.strokeRect(x0 + 4, y0 + 4, w - 8, h - 8); }
      const inset = 1;
      rects.set(key, {
        u0: (x0 + inset) / canvas.width, u1: (x0 + w - inset) / canvas.width,
        v1: 1 - (y0 + inset) / canvas.height, v0: 1 - (y0 + h - inset) / canvas.height,
      });
    });
    const geos = this.quads.map((q) => {
      const geo = new THREE.PlaneGeometry(q.style.w, q.style.h);
      const r = rects.get(q.key)!;
      const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) ? r.u1 : r.u0, uv.getY(i) ? r.v1 : r.v0);
      return geo.rotateY(q.rot).translate(q.x, q.y + q.style.h / 2, q.z);
    });
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const mesh = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshLambertMaterial({ map: tex }));
    mesh.name = 'women-hostel:signs';
    return mesh;
  }
}
