/**
 * Sweep (item #15): the structures no other item claims, built in one module so that the whole campus has
 * hand-made geometry instead of default OSM extrusions.
 *
 * - Faculty Residences 1–4 (w397263472/74/77/79, 120 m², height 6 → 2 low storeys): one shared house design. Each
 *   footprint is a ≈11.5 m square with a notch on its east side. The front door sits on the wall that faces the
 *   service road 1200989832 to the east. Each house gets a porch, chajjas, a first-floor band, a parapet, a stair mumty
 *   with black tanks, a tulsi planter, a parked bike and cycle, and a rooftop clothesline.
 * - Substation w1416039840 (8.5 × 21 m, height 7): a tall single-volume HT room with high louvre bands, two rolling
 *   shutters and a door facing east, a "Substation / DANGER 11 kV" board, and a fenced transformer yard on the east side.
 * - DG Room w1416039839 (5.4 × 7.9 m, height 7): a louvred generator room with a rolling shutter, an exhaust stack
 *   with a rain cap, and a "DG Room" board.
 * - Net Houses w1416039834 / w1416039833 (3.2 m): shade-net nurseries. GI-pipe frames with green net walls and a
 *   gable roof (one translucent mesh), a door gap, and benches of potted saplings inside.
 * - w1416058011 (658 m², height 7, unnamed, beside the boys' hostels): a plain 2-storey campus block. NEEDS PHOTOS.
 * - Leftover 3.2 m sheds:
 *   - w1416058061: the LT2/LT3 foyer canopy (round plaster columns, flat slab, fascia; per lecture-theatres NOTES).
 *   - w1416058019 / w1374643668: motorcycle parking. Mono-pitch blue-grey sheet sheds, matching the LT Parking sheds.
 *   - w1416058012: open steel shed near A Wing.
 *   - w1374668681 / w1374668682: small cycle sheds by G Wing.
 *
 * Draw calls: solid + glass + net + 3 boards ("Faculty Residences", "Substation", "DG Room") = 6.
 */
import * as THREE from 'three';
import { pointInRing, type Ring, type Vec2 } from '../world/geo';
import type { Edge, GeoBag } from './kit';
import type { Props } from './props';
import type { ItemModule } from './types';

type KitT = typeof import('./kit');

const SHED_SHEET = '#5d7f8e'; // same blue-grey sheet as the LT Parking sheds (lecture-theatres.ts)
const STEEL = '#464b51';
const GALVALUME = '#a9adb0';
const NET = '#3f8a4c';

const RESIDENCES = ['w397263472', 'w397263474', 'w397263477', 'w397263479'];
const SUBSTATION = 'w1416039840', DG = 'w1416039839';
const NET_HOUSES = ['w1416039834', 'w1416039833'];
const BLOCK = 'w1416058011';
const FOYER = 'w1416058061';
const BIKE_SHEDS = ['w1416058019', 'w1374643668'];
const OPEN_SHED = 'w1416058012';
const CYCLE_SHEDS = ['w1374668681', 'w1374668682'];

export const item: ItemModule = {
  slug: 'sweep',
  claims: {
    buildings: [...RESIDENCES, SUBSTATION, DG, ...NET_HOUSES, BLOCK, FOYER, ...BIKE_SHEDS, OPEN_SHED, ...CYCLE_SHEDS],
  },
  front: -Math.PI / 2, // the residences (the most-visited part) face east (+x) towards the service road
  build({ building, kit, props }) {
    const bag = new kit.GeoBag();
    const net = new kit.GeoBag();
    const colliders: Ring[] = [];
    const doors: { name: string; pos: Vec2 }[] = [];
    const fp = (id: string) => building(id).footprint;

    RESIDENCES.forEach((id, i) => {
      const d = residence(bag, kit, props, fp(id), i);
      colliders.push(fp(id));
      doors.push({ name: `Faculty Residence ${i + 1}`, pos: d });
    });
    const sub = substation(bag, kit, props, fp(SUBSTATION));
    colliders.push(fp(SUBSTATION), ...sub.colliders);
    doors.push({ name: 'Substation', pos: sub.door });
    const dg = dgRoom(bag, kit, props, fp(DG));
    colliders.push(fp(DG));
    doors.push({ name: 'DG Room', pos: dg.door });
    for (const id of NET_HOUSES) {
      netHouse(bag, net, kit, props, fp(id));
      colliders.push(fp(id));
    }
    doors.push({ name: 'Hostel-side block', pos: plainBlock(bag, kit, props, fp(BLOCK), [-200.6, 94.4]) });
    colliders.push(fp(BLOCK));

    colliders.push(...canopy(bag, kit, fp(FOYER), 'concrete', [0, 1, 2]));     // edges 0–2 lie against LT2/LT3
    colliders.push(...canopy(bag, kit, fp(OPEN_SHED), 'steel'));
    CYCLE_SHEDS.forEach((id) => { colliders.push(...canopy(bag, kit, fp(id), 'steel')); parkUnder(props, fp(id), 'parkedCycle'); });
    BIKE_SHEDS.forEach((id, i) => colliders.push(...bikeShed(bag, kit, props, fp(id), i)));

    for (const dz of [-1.5, 1.5]) bag.add('metal', kit.box(0.07, 1.9, 0.07, 36.25, 0.95, -153.5 + dz)); // FR board posts
    const group = bag.toGroup('sweep');
    // shade net: one translucent mesh (its own material so the shared opaque one stays untouched)
    for (const m of [...net.toGroup('sweep-net', { castShadow: false }).children] as THREE.Mesh[]) {
      m.material = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false });
      group.add(m);
    }

    // ---------------- boards (3 draw calls)
    const frSign = kit.signBoard('Faculty Residences', { w: 3.2, h: 0.7, bg: '#f4efe3', fg: '#1f3b5c', sub: 'Residents only · Drive slow' });
    frSign.position.set(36.2, 1.35, -153.5);
    frSign.rotation.y = Math.PI / 2; // faces the road (+x)
    group.add(frSign);
    group.add(kit.mountOnEdge(kit.signBoard('Substation', { w: 2.6, h: 0.9, bg: '#f7f4ee', fg: '#b2362b', sub: 'DANGER · 11000 V' }), sub.front, sub.signT, 3.1));
    group.add(kit.mountOnEdge(kit.signBoard('DG Room', { w: 1.8, h: 0.55, bg: '#f7f4ee', fg: '#1f3b5c' }), dg.front, dg.signT, 3.0));
    return { group, colliders, cameraBlockers: [group], doors };
  },
};

// =====================================================================================================================
// shared helpers

function centroid(r: Ring): Vec2 {
  return r.reduce<Vec2>((s, p) => [s[0] + p[0] / r.length, s[1] + p[1] / r.length], [0, 0]);
}
const sq = ([x, z]: Vec2, r: number): Ring => [[x - r, z - r], [x + r, z - r], [x + r, z + r], [x - r, z + r]];
const yawOf = (n: Vec2) => Math.atan2(n[0], n[1]);
/** Edge whose outward normal best matches `want` (ties → longer edge). */
function facing(es: Edge[], want: Vec2, minLen = 2): Edge {
  let best = es[0], score = -Infinity;
  for (const e of es) {
    if (e.len < minLen) continue;
    const s = e.normal[0] * want[0] + e.normal[1] * want[1] + e.len * 0.01;
    if (s > score) { score = s; best = e; }
  }
  return best;
}
/** Window with a box chajja and sill (the faculty-block idiom, scaled down). */
function win(bag: GeoBag, kit: KitT, e: Edge, t: number, floorY: number, w = 1.2, h = 1.3) {
  const y = floorY + 0.85;
  let [x, z] = kit.onEdge(e, t, 0.02);
  bag.add('glass', kit.box(w, h, 0.06, x, y + h / 2, z, e.rotY));
  [x, z] = kit.onEdge(e, t, 0.22);
  bag.add('band', kit.box(w + 0.35, 0.1, 0.45, x, y + h + 0.12, z, e.rotY));
  [x, z] = kit.onEdge(e, t, 0.1);
  bag.add('band', kit.box(w + 0.15, 0.08, 0.2, x, y - 0.04, z, e.rotY));
}
function bays(len: number, spacing: number, margin: number): number[] {
  const usable = len - margin * 2;
  if (usable < 0) return [];
  const n = Math.max(1, Math.floor(usable / spacing) + 1);
  if (n === 1) return [len / 2];
  return Array.from({ length: n }, (_, i) => margin + (i * usable) / (n - 1));
}
/** Louvre panel: dark recess with horizontal slats. */
function louvre(bag: GeoBag, kit: KitT, e: Edge, t: number, y: number, w: number, h: number) {
  let [x, z] = kit.onEdge(e, t, 0.02);
  bag.add('dark', kit.box(w, h, 0.05, x, y + h / 2, z, e.rotY));
  [x, z] = kit.onEdge(e, t, 0.07);
  for (let k = 0; k < 3; k++) bag.add('concrete', kit.box(w, 0.06, 0.1, x, y + 0.2 + (k * (h - 0.4)) / 2, z, e.rotY));
}
/** Rolling shutter: ribbed metal panel with a roll box on top. */
function shutter(bag: GeoBag, kit: KitT, e: Edge, t: number, w: number, h: number) {
  let [x, z] = kit.onEdge(e, t, 0.03);
  bag.add('metal', kit.box(w, h, 0.06, x, h / 2, z, e.rotY));
  [x, z] = kit.onEdge(e, t, 0.07);
  for (let k = 1; k < 5; k++) bag.addColor('#6d7378', kit.box(w, 0.04, 0.04, x, (k * h) / 5, z, e.rotY));
  [x, z] = kit.onEdge(e, t, 0.2);
  bag.add('metal', kit.box(w + 0.2, 0.4, 0.35, x, h + 0.2, z, e.rotY));
}

// =====================================================================================================================
// Faculty Residences

const R_PL = 0.3, R_FH = 2.85, R_ROOF = R_PL + R_FH * 2; // 6.0 m (OSM height 6)

function residence(bag: GeoBag, kit: KitT, props: Props, fp: Ring, idx: number): Vec2 {
  const B = kit.box;
  const all = kit.edges(fp);
  bag.add('concrete', kit.prism(kit.offsetRing(fp, -0.12), [], 0, R_PL));
  bag.add('cream', kit.prism(fp, [], R_PL, R_ROOF - R_PL));
  bag.add('roof', kit.flat(fp, [], R_ROOF + 0.02));
  kit.parapet(bag, fp, R_ROOF, 0.8, 0.18, 'plaster');
  for (const e of all) {
    if (e.len < 0.5) continue;
    kit.bandAlong(bag, e, R_PL + R_FH, 0.22, 0.25, 'band');
    kit.bandAlong(bag, e, R_ROOF + 0.84, 0.24, 0.08, 'band');
  }
  const front = facing(all, [1, 0], 2.2);
  const [nx, nz] = front.normal, rot = yawOf(front.normal);
  for (const e of all) {
    if (e.len < 2.2) continue;
    const ts = bays(e.len, 2.8, e.len < 4 ? e.len / 2 : 1.2);
    for (let f = 0; f < 2; f++) for (const t of ts) {
      if (e === front && f === 0 && Math.abs(t - e.len / 2) < 1.2) continue;
      win(bag, kit, e, t, R_PL + f * R_FH);
    }
  }
  // front door, porch slab, steps, canopy
  const t0 = front.len / 2;
  const P = (t: number, out: number) => kit.onEdge(front, t, out);
  let [x, z] = P(t0, 0.03);
  bag.add('wood', B(1.1, 2.15, 0.08, x, R_PL + 1.07, z, front.rotY));
  [x, z] = P(t0, 0.07);
  bag.add('frame', B(1.35, 0.12, 0.12, x, R_PL + 2.2, z, front.rotY));
  [x, z] = P(t0, 0.8);
  bag.add('stone', B(2.2, R_PL, 1.6, x, R_PL / 2, z, front.rotY));
  kit.stairs(bag, { x: P(t0, 2.2)[0], z: P(t0, 2.2)[1], up: [-nx, -nz], width: 1.6, steps: 2, rise: R_PL / 2, run: 0.3, key: 'stone' });
  [x, z] = P(t0, 0.7);
  bag.add('cream', B(2.4, 0.14, 1.4, x, R_PL + 2.55, z, front.rotY));
  // stair mumty + tanks (towards the back, away from the road)
  const c = centroid(fp);
  const [mx, mz]: Vec2 = [c[0] - nx * 1.8, c[1] - nz * 1.8];
  kit.stairTower(bag, mx, mz, R_ROOF, 2.6, 2.8, 2.4, rot);
  kit.waterTank(bag, mx + front.dir[0] * 0.6, R_ROOF + 2.6, mz + front.dir[1] * 0.6, 0.6, 1.1);
  kit.waterTank(bag, mx - front.dir[0] * 0.6, R_ROOF + 2.6, mz - front.dir[1] * 0.6, 0.6, 1.1);
  // rooftop clothesline (two poles + line) on the road side of the roof
  const L: Vec2 = [c[0] + nx * 2.2, c[1] + nz * 2.2];
  for (const s of [-1, 1]) bag.add('metal', B(0.05, 1.7, 0.05, L[0] + front.dir[0] * 2.4 * s, R_ROOF + 0.85, L[1] + front.dir[1] * 2.4 * s));
  bag.add('metal', B(4.8, 0.02, 0.02, L[0], R_ROOF + 1.65, L[1], front.rotY));
  ['#c8513f', '#3e6fa8', '#e8d36a'].forEach((col, k) => {
    const o = -1.4 + k * 1.3;
    bag.addColor(col, B(0.6, 0.7, 0.02, L[0] + front.dir[0] * o, R_ROOF + 1.28, L[1] + front.dir[1] * o, front.rotY));
  });
  // split ACs on a side wall
  const sideE = facing(all, front.dir, 3);
  for (let f = 0; f < 2; f++) { const [ax, az] = kit.onEdge(sideE, sideE.len * (0.35 + f * 0.3), 0.2); props.add('acUnit', ax, az, yawOf(sideE.normal), 1, R_PL + f * R_FH + 2.0); }
  // yard props
  { const [px, pz] = P(t0 - 1.6, 1.0); props.add('planter', px, pz, 0, 0.8); }
  { const [px, pz] = P(t0 + 1.6, 1.0); props.add('planter', px, pz, 0, 0.8); }
  { const [px, pz] = P(t0 + (idx % 2 ? -3.4 : 3.4), 2.4); props.add('parkedBike', px, pz, rot + 0.15); }
  { const [px, pz] = P(t0 + (idx % 2 ? -4.4 : 4.4), 1.6); props.add('parkedCycle', px, pz, rot - 0.1); }
  if (idx % 2 === 0) { const [px, pz] = P(t0 - 4, 5.5); props.add('lampPost', px, pz, 0); }
  return P(t0, 2.8);
}

// =====================================================================================================================
// Substation + DG Room

const SUB_H = 6.2;

function substation(bag: GeoBag, kit: KitT, props: Props, fp: Ring) {
  const all = kit.edges(fp);
  bag.add('concrete', kit.prism(kit.offsetRing(fp, -0.12), [], 0, 0.4));
  bag.add('plaster', kit.prism(fp, [], 0.4, SUB_H - 0.4));
  bag.add('roof', kit.flat(fp, [], SUB_H + 0.02));
  kit.parapet(bag, fp, SUB_H, 0.8, 0.2, 'plaster');
  for (const e of all) { kit.bandAlong(bag, e, SUB_H + 0.84, 0.24, 0.08, 'band'); kit.bandAlong(bag, e, 3.4, 0.15, 0.18, 'band'); }
  const front = facing(all, [1, 0]);
  for (const e of all) {
    for (const t of bays(e.len, 3.2, 1.4)) louvre(bag, kit, e, t, 4.2, 1.4, 1.1);
  }
  // east face: two rolling shutters for the HT panels + a steel door
  shutter(bag, kit, front, front.len * 0.25, 2.6, 3.0);
  shutter(bag, kit, front, front.len * 0.75, 2.6, 3.0);
  const tDoor = front.len * 0.5;
  let [x, z] = kit.onEdge(front, tDoor, 0.04);
  bag.add('dark', kit.box(1.1, 2.3, 0.08, x, 1.15, z, front.rotY));
  [x, z] = kit.onEdge(front, tDoor, 0.45);
  bag.add('concrete', kit.box(1.8, 0.12, 0.9, x, 2.65, z, front.rotY));
  // fenced transformer yard (east, between the building and the boundary road)
  const [nx, nz] = front.normal, [dx, dz] = front.dir;
  const Y = (t: number, out: number): Vec2 => kit.onEdge(front, t, out);
  const yard: Ring = [Y(2, 2.5), Y(front.len - 2, 2.5), Y(front.len - 2, 7.5), Y(2, 7.5)];
  bag.addColor('#9a9488', kit.flat(yard, [], 0.05)); // gravel
  for (const t of [front.len * 0.3, front.len * 0.7]) {
    const [tx, tz] = Y(t, 5);
    bag.add('concrete', kit.box(2.6, 0.4, 2.0, tx, 0.2, tz, front.rotY));
    bag.addColor('#5b6b5e', kit.box(1.8, 1.7, 1.2, tx, 1.25, tz, front.rotY));               // tank body
    for (let k = -1; k <= 1; k++) bag.addColor('#4c5a4f', kit.box(0.06, 1.3, 1.6, tx + dx * k * 0.45, 1.2, tz + dz * k * 0.45, front.rotY)); // radiator fins
    for (let k = -1; k <= 1; k++) bag.add('white', kit.cylinder(0.07, 0.1, 0.6, tx + dx * k * 0.5, 2.4, tz + dz * k * 0.5, 6)); // bushings
    bag.add('metal', kit.box(0.9, 0.45, 0.45, tx - dx * 0.5, 2.3, tz - dz * 0.5, front.rotY)); // conservator
  }
  // chain-link fence: posts + rails + a translucent-looking dark mesh band
  const fenceH = 2.1;
  for (let i = 0; i < 4; i++) {
    const a = yard[i], b = yard[(i + 1) % 4];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), rot = kit.yawAlong(a, b);
    const n = Math.max(2, Math.round(len / 2.5) + 1);
    for (let k = 0; k < n; k++) {
      const f = k / (n - 1);
      bag.add('metal', kit.box(0.06, fenceH, 0.06, a[0] + (b[0] - a[0]) * f, fenceH / 2, a[1] + (b[1] - a[1]) * f, rot));
    }
    const m: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    for (const y of [0.1, fenceH - 0.05]) bag.add('metal', kit.box(len, 0.05, 0.05, m[0], y, m[1], rot));
    for (const y of [0.7, 1.4]) bag.addColor('#6f767c', kit.box(len, 0.02, 0.02, m[0], y, m[1], rot));
  }
  // danger plate on the fence gate + yard props
  { const [px, pz] = Y(front.len / 2, 7.6); bag.add('white', kit.box(0.5, 0.4, 0.02, px, 1.4, pz, front.rotY)); bag.add('red', kit.box(0.3, 0.12, 0.025, px, 1.45, pz, front.rotY)); }
  { const [px, pz] = Y(-1.5, 3); props.add('lampPost', px, pz, 0); }
  { const [px, pz] = Y(front.len + 1.5, 3); props.add('dustbin', px, pz, 0); }
  // roof: one black tank
  const c = centroid(fp);
  kit.waterTank(bag, c[0] - nx * 2, SUB_H, c[1] - nz * 2, 0.7, 1.2);
  return { front, signT: front.len * 0.5, door: Y(tDoor, 1.2), colliders: [yard] };
}

function dgRoom(bag: GeoBag, kit: KitT, props: Props, fp: Ring) {
  const all = kit.edges(fp);
  const H = 5.4;
  bag.add('concrete', kit.prism(kit.offsetRing(fp, -0.1), [], 0, 0.3));
  bag.add('plaster', kit.prism(fp, [], 0.3, H - 0.3));
  bag.add('roof', kit.flat(fp, [], H + 0.02));
  kit.parapet(bag, fp, H, 0.7, 0.18, 'plaster');
  for (const e of all) kit.bandAlong(bag, e, H + 0.74, 0.22, 0.08, 'band');
  const front = facing(all, [1, 0]);
  for (const e of all) {
    if (e === front) continue;
    for (const t of bays(e.len, 2.6, 1.3)) louvre(bag, kit, e, t, 2.6, 1.6, 1.6);
  }
  shutter(bag, kit, front, front.len / 2, 3.0, 3.2);
  // exhaust stack up the back wall, above the roof, with a rain cap
  const back = facing(all, [-front.normal[0], -front.normal[1]]);
  const [sx, sz] = kit.onEdge(back, back.len * 0.3, 0.4);
  bag.add('metal', kit.cylinder(0.2, 0.2, 8.6, sx, 4.3, sz, 8));
  bag.addColor(STEEL, kit.cylinder(0.32, 0.22, 0.25, sx, 8.7, sz, 8));
  for (const y of [2.5, 5.0]) { const [bx, bz] = kit.onEdge(back, back.len * 0.3, 0.15); bag.add('metal', kit.box(0.08, 0.08, 0.4, bx, y, bz, back.rotY + Math.PI / 2)); }
  // diesel day-tank on a stand beside the room
  const side = facing(all, front.dir);
  const [tx, tz] = kit.onEdge(side, side.len / 2, 1.0);
  bag.add('metal', kit.box(1.4, 0.9, 0.8, tx, 0.95, tz, side.rotY));
  bag.add('yellow', kit.box(1.4, 0.08, 0.82, tx, 1.2, tz, side.rotY));
  bag.add('concrete', kit.box(1.6, 0.5, 1.0, tx, 0.25, tz, side.rotY));
  { const [px, pz] = kit.onEdge(front, -1.2, 2.5); props.add('lampPost', px, pz, 0); }
  return { front, signT: front.len / 2, door: kit.onEdge(front, front.len / 2, 1.2) };
}

// =====================================================================================================================
// Net Houses

function netHouse(bag: GeoBag, net: GeoBag, kit: KitT, props: Props, fp: Ring) {
  const es = kit.edges(fp, 1);
  const long = es.reduce((a, b) => (b.len > a.len ? b : a));
  const c = centroid(fp);
  const u = long.dir, v: Vec2 = [-u[1], u[0]];
  const W = Math.min(...es.map((e) => e.len)), L = long.len;
  const EAVE = 2.7, RIDGE = 3.4;
  bag.addColor('#a39a86', kit.flat(fp, [], 0.04)); // trodden earth / brick floor
  // door on the short edge facing campus (west)
  const doorE = facing(es, [-1, 0], 1);
  for (const e of es) {
    // net wall (one quad-ish box), with a gap for the door
    if (e === doorE) {
      const gap = 1.4, side = (e.len - gap) / 2;
      for (const s of [-1, 1]) {
        const [x, z] = kit.onEdge(e, e.len / 2 + s * (gap / 2 + side / 2), 0);
        net.addColor(NET, kit.box(side, EAVE, 0.02, x, EAVE / 2, z, e.rotY));
      }
      const [x, z] = kit.onEdge(e, e.len / 2, 0);
      net.addColor(NET, kit.box(gap, EAVE - 2.2, 0.02, x, 2.2 + (EAVE - 2.2) / 2, z, e.rotY));
      for (const s of [-1, 1]) { const [px, pz] = kit.onEdge(e, e.len / 2 + s * gap / 2, 0.03); bag.addColor(GALVALUME, kit.box(0.06, 2.2, 0.06, px, 1.1, pz)); }
    } else {
      const [x, z] = kit.onEdge(e, e.len / 2, 0);
      net.addColor(NET, kit.box(e.len, EAVE, 0.02, x, EAVE / 2, z, e.rotY));
    }
    // GI posts every ~3 m + eave rail
    const n = Math.max(2, Math.round(e.len / 3) + 1);
    for (let k = 0; k < n; k++) { const [px, pz] = kit.onEdge(e, (k * e.len) / (n - 1), 0.04); bag.addColor(GALVALUME, kit.box(0.07, EAVE, 0.07, px, EAVE / 2, pz)); }
    const [rx, rz] = kit.onEdge(e, e.len / 2, 0.04);
    bag.addColor(GALVALUME, kit.box(e.len, 0.06, 0.06, rx, EAVE, rz, e.rotY));
  }
  // gable roof along the long axis (two sloped net planes) + gable triangles via thin boxes, + ridge pipe
  const slope = Math.hypot(W / 2, RIDGE - EAVE), tilt = Math.atan2(RIDGE - EAVE, W / 2);
  const sgn = Math.sign(Math.sin(long.rotY) * v[0] + Math.cos(long.rotY) * v[1]) || 1; // local +z ↔ ±v after rotY
  for (const s of [-1, 1]) {
    net.addColor(NET, new THREE.BoxGeometry(L, 0.02, slope).rotateX(s * sgn * tilt).rotateY(long.rotY)
      .translate(c[0] + v[0] * s * W / 4, (EAVE + RIDGE) / 2, c[1] + v[1] * s * W / 4));
  }
  bag.addColor(GALVALUME, kit.box(L, 0.06, 0.06, c[0], RIDGE, c[1], long.rotY));
  for (const s of [-1, 1]) {
    // gable ends: a stack of shrinking net strips
    const [gx, gz]: Vec2 = [c[0] + u[0] * s * L / 2, c[1] + u[1] * s * L / 2];
    for (let k = 0; k < 3; k++) {
      const h0 = EAVE + (k * (RIDGE - EAVE)) / 3, w = W * (1 - (k + 0.5) / 3);
      net.addColor(NET, kit.box(w, (RIDGE - EAVE) / 3, 0.02, gx, h0 + (RIDGE - EAVE) / 6, gz, long.rotY + Math.PI / 2));
    }
  }
  // benches of potted saplings: two long rows + small planters
  for (const s of [-1, 1]) {
    const [bx, bz]: Vec2 = [c[0] + v[0] * s * W * 0.25, c[1] + v[1] * s * W * 0.25];
    bag.add('concrete', kit.box(L - 3, 0.5, 1.2, bx, 0.25, bz, long.rotY));
    for (let a = -L / 2 + 2; a <= L / 2 - 2; a += 1.4) props.add('planter', bx + u[0] * a, bz + u[1] * a, a, 0.45, 0.5);
  }
  { const [px, pz] = kit.onEdge(doorE, doorE.len / 2 + 1.6, 1.0); props.add('dustbin', px, pz, 0); }
}

// =====================================================================================================================
// w1416058011: plain 2-storey block by the hostels (NEEDS PHOTOS)

function plainBlock(bag: GeoBag, kit: KitT, props: Props, fp: Ring, path: Vec2): Vec2 {
  const all = kit.edges(fp);
  const ROOF = 6.8, FH = 3.2, PL = 0.4;
  bag.add('concrete', kit.prism(kit.offsetRing(fp, -0.15), [], 0, PL));
  bag.add('plaster', kit.prism(fp, [], PL, ROOF - PL));
  bag.add('roof', kit.flat(fp, [], ROOF + 0.02));
  kit.parapet(bag, fp, ROOF, 0.85, 0.2, 'cream');
  const c = centroid(fp);
  const to = [path[0] - c[0], path[1] - c[1]], tl = Math.hypot(to[0], to[1]);
  const front = facing(all, [to[0] / tl, to[1] / tl], 4);
  for (const e of all) {
    if (e.len < 1) continue;
    kit.bandAlong(bag, e, PL + FH, 0.22, 0.28, 'band');
    kit.bandAlong(bag, e, ROOF + 0.9, 0.26, 0.08, 'band');
    if (e.len < 3) continue;
    for (let f = 0; f < 2; f++) for (const t of bays(e.len, 3, 1.3)) {
      if (e === front && f === 0 && Math.abs(t - e.len / 2) < 2) continue;
      win(bag, kit, e, t, PL + f * FH, 1.4, 1.5);
    }
  }
  const t0 = front.len / 2, [nx, nz] = front.normal;
  kit.door(bag, front, t0, 1.8, 2.6);
  let [x, z] = kit.onEdge(front, t0, 1.1);
  bag.add('stone', kit.box(3.6, PL, 2.2, x, PL / 2, z, front.rotY));
  kit.stairs(bag, { x: kit.onEdge(front, t0, 2.8)[0], z: kit.onEdge(front, t0, 2.8)[1], up: [-nx, -nz], width: 2.6, steps: 2, rise: PL / 2, run: 0.3, key: 'stone' });
  [x, z] = kit.onEdge(front, t0, 1.2);
  bag.add('cream', kit.box(4.2, 0.18, 2.4, x, PL + 2.9, z, front.rotY));
  kit.stairTower(bag, c[0] - nx * 3, c[1] - nz * 3, ROOF, 3.4, 4, 2.8, yawOf(front.normal));
  kit.waterTank(bag, c[0] - nx * 3 + front.dir[0], ROOF + 3, c[1] - nz * 3 + front.dir[1], 0.75, 1.3);
  kit.waterTank(bag, c[0] - nx * 3 - front.dir[0], ROOF + 3, c[1] - nz * 3 - front.dir[1], 0.75, 1.3);
  const rot = yawOf(front.normal);
  for (const s of [-1, 1]) { const [px, pz] = kit.onEdge(front, t0 + s * 2.6, 1.2); props.add('planter', px, pz, 0); }
  { const [px, pz] = kit.onEdge(front, t0 + 5, 2.0); props.add('cycleStand', px, pz, rot); }
  [-1, -0.33, 0.33, 1].forEach((o) => { const [px, pz] = kit.onEdge(front, t0 + 5 + o, 2.0); props.add('parkedCycle', px, pz, rot); });
  { const [px, pz] = kit.onEdge(front, t0 - 4.5, 3.5); props.add('lampPost', px, pz, 0); props.add('bench', ...kit.onEdge(front, t0 - 6, 2.2), rot); }
  return kit.onEdge(front, t0, 3.4);
}

// =====================================================================================================================
// Sheds

/**
 * Flat-roofed open canopy on a footprint: slab + fascia, posts at the vertices and every ~4.5 m along open edges.
 * `walls` lists edge indices that lean on another building (no posts there). Returns post colliders.
 */
function canopy(bag: GeoBag, kit: KitT, ring: Ring, style: 'concrete' | 'steel', walls: number[] = []): Ring[] {
  const H = 3.2, concrete = style === 'concrete';
  const thick = concrete ? 0.22 : 0.08;
  if (concrete) bag.add('cream', kit.prism(ring, [], H - thick, thick));
  else bag.addColor(GALVALUME, kit.prism(ring, [], H - thick, thick));
  bag.addColor('#b3aea4', kit.flat(ring, [], 0.06)); // floor
  const out: Ring[] = [];
  const es = kit.edges(ring);
  const postAt = (p: Vec2) => {
    if (out.some((r) => Math.hypot(r[0][0] + 0.2 - p[0], r[0][1] + 0.2 - p[1]) < 1.2)) return;
    if (concrete) bag.add('cream', kit.cylinder(0.2, 0.2, H - thick, p[0], (H - thick) / 2, p[1], 10));
    else bag.addColor(STEEL, kit.box(0.1, H - thick, 0.1, p[0], (H - thick) / 2, p[1]));
    out.push(sq(p, 0.2));
  };
  es.forEach((e, i) => {
    // fascia
    const [fx, fz] = kit.onEdge(e, e.len / 2, 0.02);
    if (concrete) bag.add('band', kit.box(e.len, 0.45, 0.14, fx, H - 0.3, fz, e.rotY));
    else bag.addColor(STEEL, kit.box(e.len, 0.18, 0.06, fx, H - 0.12, fz, e.rotY));
    if (walls.includes(i)) return;
    const n = Math.max(1, Math.round(e.len / 4.5));
    for (let k = 0; k < n; k++) postAt(kit.onEdge(e, (k * e.len) / n + (k === 0 ? 0.25 : 0), -0.3));
    if (!walls.includes((i + 1) % es.length)) postAt(kit.onEdge(e, e.len - 0.25, -0.3));
  });
  // keep posts inside the footprint (concave corners can push the inset point out)
  return out.filter((r) => pointInRing(r[0][0] + 0.2, r[0][1] + 0.2, ring));
}

/** A row of parked two-wheelers down the middle of a small shed. */
function parkUnder(props: Props, ring: Ring, kind: 'parkedCycle' | 'parkedBike') {
  const c = centroid(ring);
  let best: [Vec2, Vec2] = [ring[0], ring[1]], bl = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l > bl) { bl = l; best = [a, b]; }
  }
  const u: Vec2 = [(best[1][0] - best[0][0]) / bl, (best[1][1] - best[0][1]) / bl];
  const rot = Math.atan2(-u[1], u[0]); // wheels across the shed: local +z ⟂ u
  for (let a = -bl / 2 + 0.6; a <= bl / 2 - 0.5; a += 0.8) props.add(kind, c[0] + u[0] * a, c[1] + u[1] * a, rot);
}

/** Mono-pitch two-wheeler shed, matching the LT Parking sheds (blue-grey sheet, steel posts, two rows facing out). */
function bikeShed(bag: GeoBag, kit: KitT, props: Props, ring: Ring, idx: number): Ring[] {
  const es = kit.edges(ring, 0.5);
  const long = es.reduce((a, b) => (b.len > a.len ? b : a));
  const short = es.reduce((a, b) => (b.len < a.len ? b : a));
  const c = centroid(ring);
  const u = long.dir, v: Vec2 = [-u[1], u[0]];
  const L = long.len, W = short.len, rot = long.rotY;
  const H = 3.2, LOW = 2.75, tilt = Math.atan2(H - LOW, W);
  const P = (a: number, b: number): Vec2 => [c[0] + u[0] * a + v[0] * b, c[1] + u[1] * a + v[1] * b];
  const vSign = Math.sign(Math.sin(rot) * v[0] + Math.cos(rot) * v[1]) || 1;
  bag.addColor(SHED_SHEET, new THREE.BoxGeometry(L + 0.4, 0.05, W + 0.7).rotateX(-vSign * tilt).rotateY(rot).translate(c[0], (H + LOW) / 2 + 0.05, c[1]));
  const out: Ring[] = [];
  const n = Math.max(2, Math.round(L / 4.1) + 1);
  for (const s of [-1, 1]) {
    const hh = s > 0 ? H : LOW, off = s * (W / 2 - 0.25);
    for (let i = 0; i < n; i++) {
      const p = P(-L / 2 + 0.3 + (i * (L - 0.6)) / (n - 1), off);
      bag.addColor(STEEL, kit.box(0.12, hh, 0.12, p[0], hh / 2, p[1], rot));
      out.push(sq(p, 0.12));
    }
    const [bx, bz] = P(0, off);
    bag.addColor(STEEL, kit.box(L - 0.4, 0.16, 0.1, bx, hh - 0.08, bz, rot));
  }
  for (let i = 0; i < n; i++) {
    const [x, z] = P(-L / 2 + 0.3 + (i * (L - 0.6)) / (n - 1), 0);
    bag.addColor(STEEL, new THREE.BoxGeometry(0.08, 0.12, W - 0.3).rotateX(-vSign * tilt).rotateY(rot).translate(x, (H + LOW) / 2 - 0.06, z));
  }
  bag.addColor('#b3aea4', kit.box(L, 0.08, W, c[0], 0.1, c[1], rot));
  const rowRot = (s: number) => Math.atan2(v[0] * s, v[1] * s);
  for (const s of [-1, 1]) {
    for (let i = 0; ; i++) {
      const a = -L / 2 + 0.8 + i * 0.95;
      if (a > L / 2 - 0.6) break;
      const h = Math.sin((i + 1) * 12.9898 + s * 78.233 + idx * 37.719) * 43758.5453;
      const r = h - Math.floor(h);
      if (r < 0.28) continue;
      const [x, z] = P(a, s * (W / 2 - 1.3));
      props.add(r < 0.45 ? 'parkedCycle' : 'parkedBike', x, z, rowRot(s) + (r - 0.6) * 0.15);
    }
  }
  return out;
}
