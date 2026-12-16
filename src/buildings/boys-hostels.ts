/**
 * Boys' hostels (item #11): the Men's Hall of Residence (wings A–H) and the New Men's HoR (Block L & M), in the
 * north-west of campus.
 *
 * OSM: A w339734686, B w1416058068, C w339734689, D w339734690, E w339734694, F w339734695, G w339734687,
 * H w396444114 (all height 10.5 → 3 storeys); connectors w339734692 (A–B), w1416058067 (C–D) and the stair block
 * w1416058066 on C; Block L & M w765614364 (2102 m², height 10).
 *
 * Layout comes straight from the footprints: A, B, C, D are ~37 × 14 m slabs set diagonally around a garden, forming
 * the "diamond" (A–B and C–D are joined by open stair-lobby connectors); E and F continue the diagonals south and G / H
 * are long north–south slabs closing the southern loop. Per the DAU site each wing has ~60 rooms (twin sharing) on
 * 3 floors, i.e. a double-loaded corridor, so both long faces carry room windows.
 *
 * Old wings (photos HOR-image_1): plain beige plaster, punched windows in projecting box surrounds, a balcony alcove
 * mid-way along each long face (ground-floor entrance below, railed balconies with drying clothes above), corner
 * downpipes, a roof mumty with the wing letter painted on it plus black tanks, and a clothesline on the roof.
 * Connectors (HOR-image_1 right): open lobbies with corner pillars, dark openings and rails on every floor and the roof.
 * Block L & M (HOR-image_2): newer cream block with stacked balconies, dark horizontal-bar railings and piers.
 *
 * Draw calls: ONE solid mesh + ONE glass mesh + ONE sign-atlas mesh (every wing board, every painted letter and the
 * "Men's Hall of Residence" board share one canvas texture) = 3.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, pointInRing, type Ring, type Vec2 } from '../world/geo';
import type { Edge, GeoBag } from './kit';
import type { Props } from './props';
import type { ItemModule } from './types';

type KitT = typeof import('./kit');

// ---------------------------------------------------------------- dimensions
const PL = 0.45;                  // plinth
const FH = 3.35;                  // old wings floor-to-floor → roof 10.5 (OSM)
const ROOF = PL + FH * 3;
const PAR = 0.9;
const FH_LM = (10 - PL) / 3;      // Block L & M: height 10
const ROOF_LM = 10;

const WINGS: { id: string; L: string }[] = [
  { id: 'w339734686', L: 'A' }, { id: 'w1416058068', L: 'B' }, { id: 'w339734689', L: 'C' }, { id: 'w339734690', L: 'D' },
  { id: 'w339734694', L: 'E' }, { id: 'w339734695', L: 'F' }, { id: 'w339734687', L: 'G' }, { id: 'w396444114', L: 'H' },
];
const CONNECTORS = ['w339734692', 'w1416058067'];
const STAIR_BLOCK = 'w1416058066';
const LM = 'w765614364';

const CLOTHES = ['#c0392b', '#2e86c1', '#f1c40f', '#27ae60', '#ecf0f1', '#8e44ad', '#e67e22', '#34495e', '#d35400', '#16a085', '#f5b7b1'];
const NAVY = '#1f3b5c';

export const item: ItemModule = {
  slug: 'boys-hostels',
  claims: { buildings: [...WINGS.map((w) => w.id), ...CONNECTORS, STAIR_BLOCK, LM] },
  front: Math.PI / 2, // the complex is approached from the service road to the east (path to G's east door)
  build({ building, kit, props }) {
    const bag = new kit.GeoBag();
    const signs = new SignAtlas();
    const rand = mulberry32(1107);
    const fps = new Map<string, Ring>();
    for (const id of item.claims.buildings!) fps.set(id, building(id).footprint);
    const othersOf = (id: string) => [...fps].filter(([k]) => k !== id).map(([, r]) => r);
    const H: Helpers = { bag, kit, props, signs, rand };

    const doors: { name: string; pos: Vec2 }[] = [];
    for (const w of WINGS) doors.push(...wing(H, fps.get(w.id)!, w.L, othersOf(w.id)));
    for (const id of CONNECTORS) connector(H, fps.get(id)!, othersOf(id));
    stairBlock(H, fps.get(STAIR_BLOCK)!, othersOf(STAIR_BLOCK));
    doors.push(...blockLM(H, fps.get(LM)!));

    courtyard(H);

    const group = bag.toGroup('boys-hostels');
    group.add(signs.toMesh());
    return { group, colliders: [...fps.values()], cameraBlockers: [group], doors };
  },
};

// ---------------------------------------------------------------- shared helpers
interface Helpers { bag: GeoBag; kit: KitT; props: Props; signs: SignAtlas; rand: () => number }

/** Yaw that turns a plane/box's local +z to face the given outward normal. */
const yawN = (n: Vec2) => Math.atan2(n[0], n[1]);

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

const insideAny = (p: Vec2, rings: Ring[]) => rings.some((r) => pointInRing(p[0], p[1], r));

/** Evenly spaced bay positions along an edge. */
function bays(len: number, spacing: number, margin: number): number[] {
  const usable = len - margin * 2;
  if (usable < 0.5) return len > 2.4 ? [len / 2] : [];
  const n = Math.max(1, Math.round(usable / spacing) + 1);
  if (n === 1) return [len / 2];
  return Array.from({ length: n }, (_, i) => margin + (i * usable) / (n - 1));
}

/** Box without its back (-z) and bottom faces: 8 triangles instead of 12. */
function openBox(w: number, h: number, d: number, x: number, y: number, z: number, rotY: number) {
  const g = new THREE.BoxGeometry(w, h, d);
  const idx = Array.from(g.index!.array);
  g.setIndex([...idx.slice(0, 18), ...idx.slice(24, 30)]);
  return g.rotateY(rotY).translate(x, y, z);
}

/** Vertical quad facing yaw rotY (2 triangles). */
function quad(w: number, h: number, x: number, y: number, z: number, rotY: number) {
  return new THREE.PlaneGeometry(w, h).rotateY(rotY).translate(x, y, z);
}

/** Railing bar: a thin dark quad facing outward (2 triangles; the balconies are only seen from outside). */
function rail(bag: GeoBag, w: number, h: number, x: number, y: number, z: number, rot: number) {
  bag.add('dark', quad(w, h, x, y, z, rot));
}

/** Cheap black Sintex tank (8 sides) on a concrete pad. */
function tank(bag: GeoBag, kit: KitT, x: number, y: number, z: number, r = 0.75, h = 1.3) {
  bag.add('tank', kit.cylinder(r, r, h, x, y + 0.3 + h / 2, z, 7));
  bag.add('concrete', kit.box(r * 2.2, 0.3, r * 2.2, x, y + 0.15, z));
}

/** A hanging garment: a coloured double-sided quad whose top edge is at y. */
function cloth(H: Helpers, x: number, y: number, z: number, rotY: number) {
  const w = 0.35 + H.rand() * 0.35, h = 0.45 + H.rand() * 0.45;
  const c = CLOTHES[Math.floor(H.rand() * CLOTHES.length)];
  H.bag.addColor(c, quad(w, h, x, y - h / 2, z, rotY));
  H.bag.addColor(c, quad(w, h, x, y - h / 2, z, rotY + Math.PI));
}

/** Clothesline between two T-posts at a and b (posts at ground level y0), with clothes pegged along it. */
function clothesline(H: Helpers, a: Vec2, b: Vec2, y0: number, n = 5) {
  const { bag, kit } = H;
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  const ux = dx / len, uz = dz / len, rot = kit.yawAlong(a, b), across = rot + Math.PI / 2;
  const PH = 1.9;
  for (const p of [a, b]) {
    bag.add('metal', kit.box(0.07, PH, 0.07, p[0], y0 + PH / 2, p[1]));
    bag.add('metal', kit.box(0.9, 0.06, 0.06, p[0], y0 + PH, p[1], across));
  }
  // two lines, one at each end of the cross-bars
  for (const s of [-0.4, 0.4]) {
    const ox = -uz * s, oz = ux * s;
    bag.add('white', kit.box(len, 0.025, 0.025, (a[0] + b[0]) / 2 + ox, y0 + PH - 0.02, (a[1] + b[1]) / 2 + oz, rot));
    for (let i = 0; i < n; i++) {
      if (H.rand() < 0.25) continue;
      const t = (i + 0.5 + (H.rand() - 0.5) * 0.4) / n * len;
      cloth(H, a[0] + ux * t + ox, y0 + PH - 0.03, a[1] + uz * t + oz, rot);
    }
  }
}

/** Long axis (unit u) and across (unit v) of a footprint, from its longest edge; plus extents along u around c. */
function axes(kit: KitT, ring: Ring) {
  const es = kit.edges(ring);
  const long = es.reduce((m, e) => (e.len > m.len ? e : m));
  const c: Vec2 = ring.reduce<Vec2>((s, p) => [s[0] + p[0] / ring.length, s[1] + p[1] / ring.length], [0, 0]);
  const u = long.dir, v = long.normal;
  let lo = Infinity, hi = -Infinity;
  for (const p of ring) { const t = (p[0] - c[0]) * u[0] + (p[1] - c[1]) * u[1]; lo = Math.min(lo, t); hi = Math.max(hi, t); }
  // recentre c along u so it sits in the middle of the slab
  const mid = (lo + hi) / 2;
  return { u, v, c: [c[0] + u[0] * mid, c[1] + u[1] * mid] as Vec2, half: (hi - lo) / 2 };
}

/**
 * Parapet as one extruded ring (footprint minus a 0.22 m inset) plus a flat coping ring on top: ~10 triangles per
 * footprint vertex instead of ~24 for a box + coping band per edge.
 */
function ringParapet(bag: GeoBag, kit: KitT, fp: Ring, top: number, h: number, key: 'plaster' | 'cream') {
  const inner = kit.offsetRing(fp, 0.22);
  bag.add(key, kit.prism(fp, [inner], top, h));
  bag.add('band', kit.flat(kit.offsetRing(fp, -0.06), [inner], top + h + 0.01));
}

/** Punched room window in a projecting surround (HOR-image_1): a cream frame plate standing 0.2 m proud of the wall with
 * a hood on top, and the glass on its face. 6 triangles, since there are ~750 of these.
 */
function podWindow(H: Helpers, e: Edge, t: number, floorY: number) {
  const rot = yawN(e.normal), y = floorY + 0.85 + 0.72, D = 0.2;
  let [x, z] = H.kit.onEdge(e, t, D);
  H.bag.add('cream', quad(1.8, 1.95, x, y, z, rot));
  [x, z] = H.kit.onEdge(e, t, D / 2);
  H.bag.add('cream', new THREE.PlaneGeometry(1.8, D).rotateX(-Math.PI / 2).rotateY(rot).translate(x, y + 0.975, z));
  [x, z] = H.kit.onEdge(e, t, D + 0.01);
  H.bag.add('glass', quad(1.2, 1.4, x, y - 0.05, z, rot));
}

// ---------------------------------------------------------------- old wings A–H
function wing(H: Helpers, fp: Ring, L: string, others: Ring[]): { name: string; pos: Vec2 }[] {
  const { bag, kit, props, signs } = H;
  const B = kit.box;
  const ring = simplify(fp);
  const es = kit.edges(ring);
  const ax = axes(kit, ring);
  const doors: { name: string; pos: Vec2 }[] = [];

  // masses
  bag.add('concrete', kit.prism(kit.offsetRing(fp, -0.15), [], 0, PL));
  bag.add('plaster', kit.prism(fp, [], PL, ROOF - PL));
  bag.add('roof', kit.flat(fp, [], ROOF + 0.02));
  ringParapet(bag, kit, fp, ROOF, PAR, 'plaster');

  for (const e of es) {
    const rot = yawN(e.normal);
    const free = (t: number) => !insideAny(kit.onEdge(e, t, 0.7), others);
    const isLong = e.len >= 18;
    const bayT = isLong && free(e.len / 2) ? e.len / 2 : null;
    for (const t of bays(e.len, 4.3, 1.7)) {
      if (!free(t) || (bayT !== null && Math.abs(t - bayT) < 2.7)) continue;
      for (let f = 0; f < 3; f++) podWindow(H, e, t, PL + f * FH);
    }
    // corner downpipes on long faces
    if (isLong) for (const t of [0.3, e.len - 0.3]) if (free(t)) {
      const [x, z] = kit.onEdge(e, t, 0.08);
      bag.add('metal', B(0.12, ROOF, 0.12, x, ROOF / 2, z, rot));
    }
    if (bayT === null) continue;

    // ---- the balcony alcove: fins, ground entrance with steps, two railed balconies with clothes
    const P = (t: number, out: number) => kit.onEdge(e, t, out);
    for (const s of [-1, 1]) {
      const [x, z] = P(bayT + s * 1.75, 0.5);
      bag.add('cream', B(0.35, ROOF + PAR - 0.1, 1.0, x, (ROOF + PAR - 0.1) / 2, z, rot));
    }
    {
      let [x, z] = P(bayT, 0.03);
      bag.add('dark', quad(1.7, 2.4, x, PL + 1.2, z, rot));
      [x, z] = P(bayT, 0.08);
      bag.add('frame', B(2.0, 0.14, 0.16, x, PL + 2.47, z, rot));
      const [sx, sz] = P(bayT, 0.95);
      kit.stairs(bag, { x: sx, z: sz, up: [-e.normal[0], -e.normal[1]], width: 2.6, steps: 3, rise: PL / 3, run: 0.3, key: 'stone' });
      signs.add(`${L} Wing`, { w: 1.5, h: 0.42, bg: '#f4efe3', fg: NAVY }, x + e.normal[0] * 0.02, PL + 2.6, z + e.normal[1] * 0.02, rot);
      doors.push({ name: `${L} Wing`, pos: P(bayT, 2.0) });
    }
    for (let f = 1; f < 3; f++) {
      const y = PL + f * FH;
      let [x, z] = P(bayT, 0.55);
      bag.add('concrete', B(3.2, 0.16, 1.1, x, y - 0.08, z, rot));
      [x, z] = P(bayT, 0.02);
      bag.add('dark', quad(3.0, 2.75, x, y + 1.4, z, rot));
      [x, z] = P(bayT, 1.05);
      rail(bag, 3.15, 0.06, x, y + 1.0, z, rot);
      rail(bag, 3.15, 0.05, x, y + 0.55, z, rot);
      // clothes drying over the railing
      for (const o of [-0.95, 0.1, 0.9]) {
        if (H.rand() < 0.3) continue;
        const [cx, cz] = P(bayT + o, 1.09);
        cloth(H, cx, y + 1.02, cz, rot);
      }
    }
    // the door's hall-side surroundings: lamp, bench, dustbin, cycles and bikes
    { const [x, z] = P(bayT - 3.2, 2.6); props.add('lampPost', x, z, 0); }
    { const [x, z] = P(bayT + 3.6, 1.0); props.add('dustbin', x, z, 0); }
    { const [x, z] = P(bayT - 5.2, 3.6); props.add('bench', x, z, rot); }
    const side = H.rand() < 0.5 ? 1 : -1;
    const ct = bayT + side * 8.5;
    if (ct > 2 && ct < e.len - 2) {
      const [x, z] = P(ct, 1.6);
      props.add('cycleStand', x, z, rot);
      [-1, -0.33, 0.33, 1].forEach((o, k) => {
        if (H.rand() < 0.2) return;
        const [cx, cz] = P(ct + o, 1.6);
        props.add('parkedCycle', cx, cz, rot + (k - 1.5) * 0.05);
      });
      const [bx, bz] = P(ct + side * 2.4, 1.8);
      props.add('parkedBike', bx, bz, rot + 0.1);
    }
  }

  // ---- roof: mumty with the painted wing letter, tanks, a clothesline
  {
    const [cx, cz] = ax.c, [ux, uz] = ax.u, [vx, vz] = ax.v;
    const rot = yawN(ax.v), mh = 2.6;
    kit.stairTower(bag, cx, cz, ROOF, 4.6, 3.4, mh, rot);
    for (const s of [-1, 1]) {
      signs.add(L, { w: 1.7, h: 1.7, bg: '#e3d3b2', fg: '#7a2f24', letter: true },
        cx + vx * s * 1.72, ROOF + 0.45, cz + vz * s * 1.72, yawN([vx * s, vz * s]));
      tank(bag, kit, cx + ux * s * 1.2, ROOF + mh + 0.2, cz + uz * s * 1.2);
    }
    const k = ax.half - 4.2;
    tank(bag, kit, cx + ux * k, ROOF, cz + uz * k, 0.8, 1.4);
    const lk = -ax.half * 0.5;
    clothesline(H, [cx + ux * lk - vx * 3.6, cz + uz * lk - vz * 3.6], [cx + ux * lk + vx * 3.6, cz + uz * lk + vz * 3.6], ROOF, 5);
    for (const s of [-1, 1]) props.add('acUnit', cx + ux * ax.half * 0.55 + vx * s * 2.5, cz + uz * ax.half * 0.55 + vz * s * 2.5, rot, 1, ROOF + 0.02);
  }
  return doors;
}

// ---------------------------------------------------------------- open stair-lobby connectors
function connector(H: Helpers, fp: Ring, others: Ring[]) {
  const { bag, kit } = H;
  const B = kit.box;
  bag.add('concrete', kit.prism(fp, [], 0, PL));
  bag.add('plaster', kit.prism(fp, [], PL, ROOF - PL));
  bag.add('roof', kit.flat(fp, [], ROOF + 0.02));
  for (const e of kit.edges(simplify(fp))) {
    if (e.len < 1.6 || insideAny(kit.onEdge(e, e.len / 2, 0.7), others)) continue;
    const rot = yawN(e.normal);
    const [mx, mz] = kit.onEdge(e, e.len / 2, 0.03);
    for (let f = 0; f < 3; f++) {
      const y = PL + f * FH;
      bag.addColor('#57504a', quad(e.len - 0.9, 2.4, mx, y + 1.3, mz, rot)); // open lobby: dim interior, not a void
      if (f > 0) {
        kit.bandAlong(bag, e, y - 0.05, 0.3, 0.2, 'cream');
        const [rx, rz] = kit.onEdge(e, e.len / 2, 0.28);
        rail(bag, e.len - 0.5, 0.06, rx, y + 1.0, rz, rot);
        rail(bag, e.len - 0.5, 0.05, rx, y + 0.55, rz, rot);
      }
    }
    // roof railing instead of a parapet
    kit.bandAlong(bag, e, ROOF, 0.3, 0.22, 'cream');
    const [rx, rz] = kit.onEdge(e, e.len / 2, 0.15);
    rail(bag, e.len, 0.06, rx, ROOF + 1.0, rz, rot);
    rail(bag, e.len, 0.05, rx, ROOF + 0.55, rz, rot);
    // corner pillars
    for (const p of [e.a, e.b]) bag.add('cream', B(0.45, ROOF + 1.05, 0.45, p[0] + e.normal[0] * 0.2, (ROOF + 1.05) / 2, p[1] + e.normal[1] * 0.2, rot));
  }
}

/** Small stair block on C: a tower rising above the roof, with a tall stair window and a tank. */
function stairBlock(H: Helpers, fp: Ring, others: Ring[]) {
  const { bag, kit } = H;
  const top = ROOF + 2.6;
  bag.add('concrete', kit.prism(fp, [], 0, PL));
  bag.add('plaster', kit.prism(fp, [], PL, top - PL));
  bag.add('roof', kit.flat(fp, [], top + 0.02));
  kit.parapet(bag, fp, top, 0.4, 0.2, 'band');
  for (const e of kit.edges(fp)) {
    if (e.len < 3 || insideAny(kit.onEdge(e, e.len / 2, 0.7), others)) continue;
    const [x, z] = kit.onEdge(e, e.len / 2, 0.03);
    bag.add('glass', quad(0.9, top - 2.2, x, PL + 0.6 + (top - 2.2) / 2, z, yawN(e.normal)));
  }
  const c = fp.reduce<Vec2>((s, p) => [s[0] + p[0] / fp.length, s[1] + p[1] / fp.length], [0, 0]);
  tank(H.bag, kit, c[0], top, c[1], 0.7, 1.2);
}

// ---------------------------------------------------------------- Block L & M (New Men's HoR)
function blockLM(H: Helpers, fp: Ring): { name: string; pos: Vec2 }[] {
  const { bag, kit, props, signs } = H;
  const B = kit.box;
  const ring = simplify(fp);
  bag.add('concrete', kit.prism(fp, [], 0, PL));
  bag.add('cream', kit.prism(fp, [], PL, ROOF_LM - PL));
  bag.add('roof', kit.flat(fp, [], ROOF_LM + 0.02));
  ringParapet(bag, kit, fp, ROOF_LM, PAR, 'cream');

  // entrance: the long north-facing wall opposite the service road
  const es = kit.edges(ring);
  const entE = es.filter((e) => e.normal[1] < -0.9).reduce((m, e) => (e.len > m.len ? e : m));
  const entT = entE.len / 2;

  for (const e of es) {
    const rot = yawN(e.normal);
    if (e.len >= 9) {
      const ts = bays(e.len, 3.6, 1.6);
      // ground floor: punched windows (door bay kept clear on the entrance wall)
      for (const t of ts) if (!(e === entE && Math.abs(t - entT) < 2.6)) podWindow(H, e, t, PL);
      // upper floors: continuous balconies with dark railings and balcony doors behind
      for (let f = 1; f < 3; f++) {
        const y = PL + f * FH_LM;
        let [x, z] = kit.onEdge(e, e.len / 2, 0.6);
        bag.add('white', B(e.len - 0.6, 0.18, 1.2, x, y - 0.09, z, rot));
        [x, z] = kit.onEdge(e, e.len / 2, 1.17);
        rail(bag, e.len - 0.6, 0.06, x, y + 1.0, z, rot);
        rail(bag, e.len - 0.6, 0.05, x, y + 0.5, z, rot);
        for (const t of ts) {
          [x, z] = kit.onEdge(e, t, 0.03);
          bag.add('glass', quad(1.1, 2.2, x, y + 1.15, z, rot));
          if (H.rand() < 0.3) { const [cx, cz] = kit.onEdge(e, t + 0.6, 1.21); cloth(H, cx, y + 1.02, cz, rot); }
        }
      }
      // piers every other bay
      const gaps = ts.slice(1).map((t, i) => (t + ts[i]) / 2).filter((_, i) => i % 2 === 0);
      for (const t of [0.25, ...gaps, e.len - 0.25]) {
        const [x, z] = kit.onEdge(e, t, 0.62);
        bag.add('cream', B(0.3, ROOF_LM + PAR - PL, 1.25, x, PL + (ROOF_LM + PAR - PL) / 2, z, rot));
      }
    } else if (e.len >= 3) {
      for (const t of bays(e.len, 3.8, 1.4)) for (let f = 0; f < 3; f++) podWindow(H, e, t, PL + f * FH_LM);
    }
  }

  // entrance porch + board
  const P = (t: number, out: number) => kit.onEdge(entE, t, out);
  const rot = yawN(entE.normal);
  {
    let [x, z] = P(entT, 0.03);
    bag.add('dark', quad(2.0, 2.5, x, PL + 1.25, z, rot));
    const [sx, sz] = P(entT, 0.95);
    kit.stairs(bag, { x: sx, z: sz, up: [-entE.normal[0], -entE.normal[1]], width: 3.0, steps: 3, rise: PL / 3, run: 0.3, key: 'stone' });
    [x, z] = P(entT, 1.0);
    bag.add('band', B(3.6, 0.2, 2.0, x, PL + 3.0, z, rot));
    [x, z] = P(entT, 0.04);
    signs.add('Block L & M', { w: 2.6, h: 0.5, bg: '#f4efe3', fg: NAVY, sub: "New Men's HoR" }, x, PL + 2.55, z, rot);
    for (const s of [-1, 1]) { const [lx, lz] = P(entT + s * 3.0, 2.6); props.add('planter', lx, lz, 0); }
    { const [lx, lz] = P(entT + 5, 3.2); props.add('lampPost', lx, lz, 0); }
    { const [cx, cz] = P(entT - 7, 1.8); props.add('cycleStand', cx, cz, rot); }
    [-1, -0.33, 0.33, 1].forEach((o) => { const [cx, cz] = P(entT - 7 + o, 1.8); props.add('parkedCycle', cx, cz, rot); });
    for (const o of [-9.6, -10.5]) { const [bx, bz] = P(entT + o, 2.0); props.add('parkedBike', bx, bz, rot + 0.08); }
  }

  // roof: two mumtys with tanks, a clothesline, ACs
  const spots: Vec2[] = ([[-118, 276], [-78, 293], [-50, 296]] as Vec2[]).filter((p) => pointInRing(p[0], p[1], fp));
  spots.forEach(([x, z], i) => {
    if (i < 2) {
      kit.stairTower(bag, x, z, ROOF_LM, 4.0, 4.0, 2.6, 0);
      tank(bag, kit, x - 1.0, ROOF_LM + 2.8, z);
      tank(bag, kit, x + 1.0, ROOF_LM + 2.8, z);
    } else {
      clothesline(H, [x - 4, z], [x + 4, z], ROOF_LM, 6);
      tank(bag, kit, x + 6, ROOF_LM, z - 2);
    }
  });
  return [{ name: 'Block L & M', pos: P(entT, 2.4) }];
}

// ---------------------------------------------------------------- grounds around the wings
function courtyard(H: Helpers) {
  const { bag, kit, props, signs } = H;
  // the round garden in the middle of the diamond (footways 1416058005/6 loop around ≈(-210.5, 154.5))
  const c: Vec2 = [-210.5, 154.5];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3, r = 9.6;
    props.add('bench', c[0] + Math.sin(a) * r, c[1] + Math.cos(a) * r, a + Math.PI);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.78, r = 10.8;
    props.add('lampPost', c[0] + Math.sin(a) * r, c[1] + Math.cos(a) * r, 0);
  }
  props.add('planter', c[0], c[1], 0, 1.6);

  // free-standing clotheslines on the lawns inside the southern loop
  clothesline(H, [-226, 90], [-218, 90.5], 0, 6);
  clothesline(H, [-194, 106], [-186, 104], 0, 6);
  clothesline(H, [-236, 112], [-230, 109], 0, 5);

  // "Men's Hall of Residence" board where the footway from the service road reaches the hostels (path 1374668679)
  {
    const x = -140, z = 101.2, rot = Math.PI / 2; // faces east, towards the road
    for (const s of [-1, 1]) bag.add('metal', kit.box(0.1, 2.4, 0.1, x, 1.2, z + s * 1.9));
    bag.add('dark', kit.box(0.06, 1.0, 4.2, x - 0.04, 2.05, z));
    signs.add("Men's Hall of Residence", { w: 4.0, h: 0.9, bg: NAVY, fg: '#ffffff', sub: 'Wings A – H' }, x + 0.01, 1.6, z, rot);
    props.add('lampPost', x + 1.5, z + 3, 0);
  }
  // lamps along the approach footway
  for (const x of [-150, -160]) props.add('lampPost', x, 100, 0);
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
    mesh.name = 'boys-hostels:signs';
    return mesh;
  }
}
