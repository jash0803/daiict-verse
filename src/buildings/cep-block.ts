/**
 * CEP Block (item #7): the two-storey classroom block ("Continuing Education Program, Seminar Room, Class Rooms,
 * Class Rooms & Workshops") wrapped around a long, narrow courtyard garden.
 *
 * OSM: r5968838 (height 7, 2837 m², a ring of wings ≈ 60 × 67 m) whose hole is the courtyard garden w397269934
 * (≈ 14 × 32 m, rotated ≈ 2° from the outer walls). Three footways end on the outer walls: north (-107.43, -6.01),
 * the east recess (-90.46, 21.96) and the west wing (-140.86, 23.01). NAAC geotagged photos put an open, ramped
 * ground-floor passage at the west entrance and a see-through entrance at the east, so each of the three is modelled
 * as a pilotis passage under the first floor that leads into the courtyard. You can walk in from any of them and all
 * the way round the courtyard on the ground-floor verandah, or across the lawn.
 *
 * Courtyard (gallery photo "Campus 18_1"): verandah corridors on both floors with round white columns, sloping red
 * clay-tile eaves on each floor edge, steel railings upstairs, a lawn with shrub beds and frangipani trees.
 *
 * Construction: everything is laid out in the courtyard's own frame (s along its north edge, t along its west edge).
 * The ground floor is the OSM outline minus the verandah ring minus the three passages, cut into convex-clipped pieces
 * (Sutherland-Hodgman). Those pieces are both the ground-floor masses and the colliders. The first floor is the outline
 * minus the verandah ring, so it bridges over the passages.
 *
 * Draw calls: ONE merged solid mesh + ONE glass mesh + the "CEP" name board + the 4-line signpost = 4.
 */
import { pointInRing, type Ring, type Vec2 } from '../world/geo';
import type { Edge, GeoBag } from './kit';
import type { Props } from './props';
import type { ItemModule } from './types';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

type KitT = typeof import('./kit');

const FLOOR = 0.15;          // verandah / passage floor (kept low: the player walks at y = 0)
const FL1 = 3.75;            // first-floor level
const ROOF = 7.05;           // OSM height 7
const PAR = 0.8;             // parapet
const V = 2.6;               // verandah depth around the courtyard
const PW = 4.0;              // passage width
const TILE = '#a5523a';      // red clay-tile eaves (photo)
const TEAL = '#2f8a82';      // teal glazed stair screen (photo)
const LEAF = '#4f7d3a', LEAF2 = '#6e9a48';

const ID = 'r5968838', GARDEN = 'w397269934';
const CANOPY = 'w1416058038'; // OSM 3.2 m "shed" = the porch canopy in front of the north passage
const ENT = { north: [-107.43, -6.01] as Vec2, east: [-90.46, 21.96] as Vec2, west: [-140.86, 23.01] as Vec2 };

export const item: ItemModule = {
  slug: 'cep-block',
  claims: { buildings: [ID, CANOPY], areas: [GARDEN] },
  front: Math.PI / 2, // the east entrance (footway from the academic core) faces +x
  build({ building, area, kit, props }) {
    const b = building(ID);
    const fp = b.footprint;
    const C = area(GARDEN).ring; // courtyard = the OSM hole
    const bag = new kit.GeoBag();
    const B = kit.box;

    // ------------------------------------------------------------ courtyard frame
    const a = C[0];
    const ul = Math.hypot(C[1][0] - a[0], C[1][1] - a[1]);
    const u: Vec2 = [(C[1][0] - a[0]) / ul, (C[1][1] - a[1]) / ul];
    const v: Vec2 = [-u[1], u[0]]; // points "south" towards C[3]
    const Ls = ul, Lt = Math.hypot(C[3][0] - a[0], C[3][1] - a[1]);
    const toST = (p: Vec2): Vec2 => [(p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1], (p[0] - a[0]) * v[0] + (p[1] - a[1]) * v[1]];
    const W = (s: number, t: number): Vec2 => [a[0] + u[0] * s + v[0] * t, a[1] + u[1] * s + v[1] * t];
    const S0 = -V, S1 = Ls + V, T0 = -V, T1 = Lt + V, BIG = 500;
    const G: Ring = [W(S0, T0), W(S1, T0), W(S1, T1), W(S0, T1)]; // courtyard + verandah
    const sN = toST(ENT.north)[0], tW = toST(ENT.west)[1], tE = toST(ENT.east)[1];

    const fpST = fp.map(toST);
    const clip = (s0: number, s1: number, t0: number, t1: number): Ring | null => {
      const r = clipRect(fpST, s0, s1, t0, t1);
      return r ? r.map(([s, t]) => W(s, t)) : null;
    };
    const pieces = [
      clip(-BIG, sN - PW / 2, -BIG, T0),
      clip(sN + PW / 2, BIG, -BIG, T0),
      clip(-BIG, S0, T0, tW - PW / 2),
      clip(-BIG, S0, tW + PW / 2, BIG),
      clip(S0, BIG, T1, BIG),
      clip(S1, BIG, T0, tE - PW / 2),
      clip(S1, BIG, tE + PW / 2, T1),
    ].filter((r): r is Ring => !!r);
    const passages = [
      { name: 'north', r: clip(sN - PW / 2, sN + PW / 2, -BIG, T0) },
      { name: 'west', r: clip(-BIG, S0, tW - PW / 2, tW + PW / 2) },
      { name: 'east', r: clip(S1, BIG, tE - PW / 2, tE + PW / 2) },
    ];

    // ------------------------------------------------------------ masses
    for (const p of pieces) {
      bag.add('concrete', kit.prism(p, [], 0, 0.45));
      bag.add('plaster', kit.prism(p, [], 0.45, FL1 - 0.45));
    }
    bag.add('plaster', kit.prism(fp, [G], FL1, ROOF - FL1));                // first floor (bridges the passages)
    bag.add('roof', kit.flat(fp, [C], ROOF + 0.02));
    bag.add('stone', kit.prism(G, [C], 0, FLOOR));                          // ground verandah floor
    for (const ps of passages) if (ps.r) bag.add('stone', kit.prism(ps.r, [], 0, FLOOR));
    bag.add('cream', kit.prism(G, [C], FL1 - 0.3, 0.3));                    // first-floor gallery slab
    bag.add('cream', kit.prism(G, [C], ROOF - 0.3, 0.3));                   // gallery roof slab
    kit.parapet(bag, fp, ROOF, PAR, 0.22, 'cream');
    const outer = kit.edges(fp, 0.3);
    for (const e of outer) {
      kit.bandAlong(bag, e, FL1, 0.25, 0.3, 'band');                        // first-floor slab band
      kit.bandAlong(bag, e, ROOF + PAR + 0.04, 0.3, 0.1, 'band');          // coping
    }
    // corner pilasters on convex corners
    fp.forEach((p) => {
      const e1 = outer.find((e) => e.b === p), e2 = outer.find((e) => e.a === p);
      if (!e1 || !e2 || e1.len < 1.5 || e2.len < 1.5) return;
      const mx = e1.normal[0] + e2.normal[0], mz = e1.normal[1] + e2.normal[1];
      if (!pointInRing(p[0] - mx * 0.3, p[1] - mz * 0.3, fp)) return;
      bag.add('band', B(0.5, ROOF + PAR, 0.5, p[0], (ROOF + PAR) / 2, p[1], e2.rotY));
    });

    // ------------------------------------------------------------ outer facades
    // the SW teal stair screen replaces the windows in its span (both floors)
    const TEAL_AT: Vec2 = [-125.3, 47.0];
    const nearTeal = (e: Edge, t: number) => { const [x, z] = kit.onEdge(e, t, 0); return Math.hypot(x - TEAL_AT[0], z - TEAL_AT[1]) < 3.4; };
    const inPassage = (x: number, z: number) => passages.some((ps) => ps.r && pointInRing(x, z, ps.r));
    // ground floor: only the piece edges that lie on the outer wall
    for (const p of pieces) {
      for (const e of kit.edges(p, 0.3)) {
        const [px, pz] = kit.onEdge(e, e.len / 2, 0.4);
        const kind = !pointInRing(px, pz, fp) ? 'outer'
          : pointInRing(px, pz, G) ? 'inner'
          : inPassage(px, pz) ? 'passage' : 'internal';
        if (kind === 'outer') {
          for (const t of bays(e.len, 3.4, 1.3)) if (!nearTeal(e, t)) classWindow(bag, kit, e, t, FLOOR + 0.9);
          if (e.len > 3) kit.bandAlong(bag, e, FLOOR + 2.75, 0.6, 0.1, 'band'); // continuous chajja
        } else if (kind === 'inner') {
          verandahWall(bag, kit, e, FLOOR);
        } else if (kind === 'passage' && e.len > 4) {
          // one classroom door + a notice board per passage wall
          let [x, z] = kit.onEdge(e, e.len / 2, 0.04);
          bag.add('wood', B(1.3, 2.2, 0.08, x, FLOOR + 1.1, z, e.rotY));
          [x, z] = kit.onEdge(e, Math.min(e.len - 1.2, e.len / 2 + 2.2), 0.04);
          bag.add('wood', B(1.2, 0.9, 0.06, x, 1.6, z, e.rotY));
          bag.add('cream', B(1.05, 0.75, 0.08, x, 1.6, z, e.rotY));
        }
      }
    }
    // first floor: every outer edge, plus split ACs between some bays
    const acs: [Edge, number][] = [];
    outer.forEach((e, i) => {
      const ts = bays(e.len, 3.4, 1.3);
      for (const t of ts) if (!nearTeal(e, t)) classWindow(bag, kit, e, t, FL1 + 0.9);
      if (e.len > 3) kit.bandAlong(bag, e, FL1 + 2.75, 0.6, 0.1, 'band');
      if (e.len > 10 && i % 2 === 0) acs.push([e, (ts[1] + ts[2]) / 2]);
    });
    for (const [e, t] of acs) {
      const [x, z] = kit.onEdge(e, t, 0.2);
      props.add('acUnit', x, z, Math.atan2(e.normal[0], e.normal[1]), 1, FL1 + 1.0);
    }

    // ------------------------------------------------------------ courtyard: verandahs, columns, tile eaves, railings
    const gEdges = kit.edges(G).map(flipEdge); // normals point into the courtyard
    for (const e of gEdges) verandahWall(bag, kit, e, FL1);
    const cEdges = kit.edges(C); // normals point out of the courtyard, into the verandah
    const colliders: Ring[] = [...pieces];
    cEdges.forEach((e, i) => {
      const prev = cEdges[(i - 1 + cEdges.length) % cEdges.length];
      const n = Math.max(2, Math.round(e.len / 4.2));
      for (let k = 0; k < n; k++) {
        const t = (k * e.len) / n;
        let x: number, z: number;
        if (k === 0) { x = e.a[0] + (e.normal[0] + prev.normal[0]) * 0.35; z = e.a[1] + (e.normal[1] + prev.normal[1]) * 0.35; }
        else [x, z] = kit.onEdge(e, t, 0.35);
        bag.add('white', kit.cylinder(0.22, 0.22, FL1 - 0.3 - FLOOR, x, FLOOR + (FL1 - 0.3 - FLOOR) / 2, z, 8));
        bag.add('white', kit.cylinder(0.2, 0.2, ROOF - 0.3 - FL1, x, FL1 + (ROOF - 0.3 - FL1) / 2, z, 8));
        colliders.push(sq([x, z], 0.25));
      }
      // sloping red-tile eaves on both floor edges + the cream fascia under them
      for (const y of [FL1 - 0.15, ROOF - 0.1]) bag.addColor(TILE, tileEave(e, y));
      // first-floor railing and roof railing
      for (const y0 of [FL1, ROOF]) {
        const [x, z] = kit.onEdge(e, e.len / 2, 0.2);
        bag.add('metal', B(e.len, 0.05, 0.05, x, y0 + 1.0, z, e.rotY));
        bag.add('metal', B(e.len, 0.04, 0.04, x, y0 + 0.5, z, e.rotY));
      }
    });

    // ------------------------------------------------------------ courtyard garden
    bag.add('grass', kit.flat(C, [], 0.05));
    for (const e of cEdges) { // low kerb + drain edge
      const [x, z] = kit.onEdge(e, e.len / 2, -0.1);
      bag.add('kerb', B(e.len, 0.2, 0.2, x, 0.1, z, e.rotY));
    }
    // shrub beds along the long sides (leaving the middle third open to cross), frangipani trees
    const shrub = (s: number, t: number, w: number, d: number, h: number, col: string) => {
      const [x, z] = W(s, t);
      bag.addColor(col, B(w, h, d, x, h / 2 + 0.05, z, kit.yawAlong([0, 0], u)));
    };
    for (const [t0, t1] of [[1.5, Lt * 0.38], [Lt * 0.62, Lt - 1.5]]) {
      const tm = (t0 + t1) / 2, len = t1 - t0;
      shrub(1.3, tm, 1.6, len, 0.9, LEAF);
      shrub(Ls - 1.3, tm, 1.6, len, 1.0, LEAF);
      shrub(3.0, tm - len * 0.2, 1.4, len * 0.35, 0.6, LEAF2);
    }
    shrub(Ls / 2, 1.6, Ls - 4, 1.4, 0.7, LEAF2);
    shrub(Ls / 2, Lt - 1.6, Ls - 4, 1.4, 0.7, LEAF2);
    // stepping-stone path across the middle (east verandah to west verandah)
    for (let s = 0.6; s < Ls; s += 1.1) { const [x, z] = W(s, Lt / 2); bag.add('paver', B(0.8, 0.06, 1.0, x, 0.07, z, kit.yawAlong([0, 0], u))); }
    const trees: Vec2[] = [[4.5, 5.5], [10.0, 9.5], [5.0, 16.0], [9.5, 22.5], [4.2, 27.0]].map(([s, t]) => W(s, t));
    trees.forEach(([x, z], k) => {
      const h = 2.4 + (k % 2) * 0.6;
      bag.add('wood', kit.cylinder(0.12, 0.17, h, x, h / 2, z, 6));
      bag.addColor(k % 2 ? LEAF2 : LEAF, new THREE.IcosahedronGeometry(1.9, 0).scale(1, 0.55, 1).translate(x, h + 0.6, z));
      for (const [dx, dz] of [[0.8, 0.3], [-0.6, 0.7], [0.1, -0.9]]) bag.add('white', B(0.3, 0.2, 0.3, x + dx, h + 1.05, z + dz));
      colliders.push(sq([x, z], 0.2));
    });

    // ------------------------------------------------------------ entrances: steps + ramps at the passage mouths
    const mouth = (p: Vec2) => {
      const e = outer.reduce((best, e) => (distToEdge(p, e) < distToEdge(p, best) ? e : best));
      return e;
    };
    const doors: { name: string; pos: Vec2 }[] = [];
    for (const [name, p] of Object.entries(ENT) as [keyof typeof ENT, Vec2][]) {
      const e = mouth(p);
      const t = (p[0] - e.a[0]) * e.dir[0] + (p[1] - e.a[1]) * e.dir[1];
      const [nx, nz] = e.normal;
      const P = (dt: number, out: number) => kit.onEdge(e, t + dt, out);
      // landing + one step across the mouth
      bag.add('stone', B(PW + 0.6, FLOOR, 1.2, ...at3(P(0, 0.6), FLOOR / 2), e.rotY));
      kit.stairs(bag, { x: P(-0.6, 1.5)[0], z: P(-0.6, 1.5)[1], up: [-nx, -nz], width: 2.6, steps: 1, rise: FLOOR, run: 0.3, key: 'stone' });
      // railed ramp alongside (west photo), climbing to the landing
      const [rx, rz] = P(PW / 2 - 0.5, 3.4);
      kit.ramp(bag, { x: rx, z: rz, up: [-nx, -nz], width: 1.2, length: 2.2, rise: FLOOR, key: 'stone' });
      for (const side of [-0.6, 0.6]) {
        const [hx, hz] = P(PW / 2 - 0.5 + side, 2.3);
        bag.add('metal', B(0.05, 0.05, 2.2, hx, 0.95, hz, e.rotY));
        for (const o of [1.2, 3.3]) { const [qx, qz] = P(PW / 2 - 0.5 + side, o); bag.add('metal', B(0.05, 0.9, 0.05, qx, 0.47, qz)); }
      }
      // square piers either side of the mouth, carrying the first-floor bridge
      for (const s of [-1, 1]) { const [x, z] = P(s * (PW / 2 + 0.3), 0.2); bag.add('band', B(0.6, FL1, 0.6, x, FL1 / 2, z, e.rotY)); }
      // surroundings
      const rotOut = Math.atan2(nx, nz);
      { const [x, z] = P(-PW / 2 - 1.2, 2.2); props.add('planter', x, z, 0); }
      { const [x, z] = P(PW / 2 + 1.6, 1.8); props.add('planter', x, z, 0); }
      { const [x, z] = P(-PW / 2 - 2.8, 4.0); props.add('lampPost', x, z, 0); }
      { const [x, z] = P(-PW / 2 - 1.6, 1.0); props.add('dustbin', x, z, 0); }
      for (const o of [6.0, 8.0]) { const [x, z] = P(-o, 5.5); props.add('bench', x, z, rotOut); }
      doors.push({ name: `CEP Block (${name} entrance)`, pos: P(0, 2.4) });
    }
    // cycle parking along the north wall (towards the Resource Centre)
    {
      const e = mouth(ENT.north);
      const t = (ENT.north[0] - e.a[0]) * e.dir[0] + (ENT.north[1] - e.a[1]) * e.dir[1];
      const rot = Math.atan2(e.normal[0], e.normal[1]);
      for (const k of [7, 10.5]) {
        const [x, z] = kit.onEdge(e, t + k, 2.0); props.add('cycleStand', x, z, rot);
        [-1, -0.33, 0.33, 1].forEach((o, j) => { const [cx, cz] = kit.onEdge(e, t + k + o, 2.0); props.add('parkedCycle', cx, cz, rot + (j - 1.5) * 0.05); });
      }
      for (const o of [14, 15]) { const [x, z] = kit.onEdge(e, t + o, 2.0); props.add('parkedBike', x, z, rot + 0.08); }
    }
    // red benches on the east lawn (east-approach photo)
    for (const dz of [-5.5, 5.5]) props.add('bench', ENT.east[0] + 7, ENT.east[1] + dz, Math.PI / 2);
    // verandah benches, planters at the courtyard corners
    for (const [s, t, r] of [[-1.3, Lt * 0.3, -Math.PI / 2], [Ls + 1.3, Lt * 0.7, Math.PI / 2]] as [number, number, number][]) {
      const [x, z] = W(s, t); props.add('bench', x, z, kit.yawAlong([0, 0], u) + r + Math.PI / 2);
    }
    for (const [s, t] of [[-1.6, -1.6], [Ls + 1.6, -1.6], [Ls + 1.6, Lt + 1.6], [-1.6, Lt + 1.6]]) { const [x, z] = W(s, t); props.add('planter', x, z, 0); }
    doors.push({ name: 'CEP courtyard', pos: W(Ls / 2, Lt / 2) });

    // ------------------------------------------------------------ stair cores: mumties, tanks, the teal glazed stair
    const mumty = (s: number, t: number, w: number, d: number) => {
      const [x, z] = W(s, t), rot = kit.yawAlong([0, 0], u);
      kit.stairTower(bag, x, z, ROOF, w, d, 2.8, rot);
      kit.waterTank(bag, x + u[0] * 0.9, ROOF + 3.0, z + u[1] * 0.9, 0.75, 1.3);
      kit.waterTank(bag, x - u[0] * 0.9, ROOF + 3.0, z - u[1] * 0.9, 0.75, 1.3);
    };
    mumty(S0 - 3.0, tW + PW / 2 + 3.0, 4.0, 5.0);  // beside the west passage (photo shows a stair there)
    mumty(S1 + 4.0, T0 - 4.0, 4.0, 5.0);           // north-east corner
    // SW teal stair: the south face of the west wing, two-storey glazed screen + ramp (photo)
    {
      const e = outer.reduce((best, e) => (distToEdge(TEAL_AT, e) < distToEdge(TEAL_AT, best) ? e : best));
      const t = (TEAL_AT[0] - e.a[0]) * e.dir[0] + (TEAL_AT[1] - e.a[1]) * e.dir[1];
      const sw = 4.6, sh = ROOF - 0.8;
      let [x, z] = kit.onEdge(e, t, 0.05);
      bag.addColor(TEAL, B(sw, sh - 0.4, 0.08, x, 0.4 + (sh - 0.4) / 2 + 0.2, z, e.rotY));
      [x, z] = kit.onEdge(e, t, 0.1);
      for (let k = 0; k <= 4; k++) { const [mx, mz] = kit.onEdge(e, t - sw / 2 + (k * sw) / 4, 0.1); bag.add('dark', B(0.08, sh, 0.08, mx, sh / 2 + 0.2, mz, e.rotY)); }
      for (let y = 1.2; y < sh; y += 0.9) bag.add('dark', B(sw, 0.05, 0.06, x, y, z, e.rotY));
      // dark doorway in the middle + ramp with blue-green rails
      bag.add('dark', B(1.2, 2.2, 0.1, x, 1.1, z, e.rotY));
      const [rx, rz] = kit.onEdge(e, t, 4.2);
      kit.ramp(bag, { x: rx, z: rz, up: [-e.normal[0], -e.normal[1]], width: 1.4, length: 4.0, rise: 0.45, key: 'stone' });
      for (const s of [-0.75, 0.75]) {
        const [hx, hz] = kit.onEdge(e, t + s, 2.2);
        bag.addColor('#3f8f9a', B(0.05, 0.05, 4.0, hx, 0.95, hz, e.rotY));
      }
      const [mx, mz] = kit.onEdge(e, t, -2.6);
      kit.stairTower(bag, mx, mz, ROOF, 5.0, 4.0, 2.8, e.rotY);
      kit.waterTank(bag, mx, ROOF + 2.8, mz, 0.75, 1.3);
      { const [px, pz] = kit.onEdge(e, t + 3.2, 2.0); props.add('planter', px, pz, 0); }
    }
    // roof ACs
    for (const [s, t] of [[S0 - 6, 8], [S1 + 6, 30], [Ls / 2, T1 + 4]]) { const [x, z] = W(s, t); props.add('acUnit', x, z, 0, 1, ROOF + 0.02); }
    // lamp posts in the courtyard corners of the lawn
    for (const [s, t] of [[1.0, Lt / 2 - 1.5], [Ls - 1.0, Lt / 2 + 1.5]]) { const [x, z] = W(s, t); props.add('lampPost', x, z, 0); }

    // north porch canopy on the OSM canopy outline: flat slab on 2 outer posts, so the passage stays clear
    {
      const ring = building(CANOPY).footprint;
      bag.add('cream', kit.prism(ring, [], 3.0, 0.22));
      bag.add('band', kit.prism(ring, [], 3.22, 0.08));
      const zs = ring.map((q) => q[1]), xs = ring.map((q) => q[0]);
      const zOut = Math.min(...zs), x0 = Math.min(...xs) + 0.3, x1 = Math.max(...xs) - 0.3;
      for (const x of [x0, x1]) {
        bag.add('white', kit.cylinder(0.16, 0.16, 3.0, x, 1.5, zOut + 0.3));
        colliders.push(sq([x, zOut + 0.3], 0.2));
      }
    }

    const group = bag.toGroup('cep-block');

    // ------------------------------------------------------------ signs (2 draw calls)
    {
      const e = mouth(ENT.east);
      const t = (ENT.east[0] - e.a[0]) * e.dir[0] + (ENT.east[1] - e.a[1]) * e.dir[1];
      const sign = kit.signBoard('CEP', { w: 3.4, h: 0.9, bg: '#f4efe3', fg: '#1f3b5c', sub: 'Class Rooms · Seminar Room' });
      group.add(kit.mountOnEdge(sign, e, t, FL1 + 0.35, 0.32));
    }
    {
      const sp = signPostPanel(['Continuing Education Program', 'Seminar Room', 'Class Rooms', 'Class Rooms & Workshops']);
      const [x, z] = [-147.6, 46.2];
      const rot = Math.atan2(0.55, -0.83); // faces up the footway (north-east)
      sp.position.set(x, 1.05 + 0.7, z);
      sp.rotation.y = rot;
      group.add(sp);
    }

    return { group, colliders, cameraBlockers: [group], doors };
  },
};

// ---------------------------------------------------------------- helpers (module-local)

/** Sutherland-Hodgman clip of a (possibly concave) ring against an axis-aligned rectangle in its own coordinates. */
function clipRect(ring: Ring, s0: number, s1: number, t0: number, t1: number): Ring | null {
  let poly = ring;
  const planes: [(p: Vec2) => number][] = [[(p) => p[0] - s0], [(p) => s1 - p[0]], [(p) => p[1] - t0], [(p) => t1 - p[1]]];
  for (const [f] of planes) {
    const out: Ring = [];
    for (let i = 0; i < poly.length; i++) {
      const A = poly[i], Bp = poly[(i + 1) % poly.length];
      const fa = f(A), fb = f(Bp);
      if (fa >= 0) out.push(A);
      if ((fa >= 0) !== (fb >= 0)) {
        const k = fa / (fa - fb);
        out.push([A[0] + (Bp[0] - A[0]) * k, A[1] + (Bp[1] - A[1]) * k]);
      }
    }
    poly = out;
    if (poly.length < 3) return null;
  }
  // drop near-duplicate points
  const clean: Ring = [];
  for (const p of poly) { const q = clean[clean.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.02) clean.push(p); }
  if (clean.length > 2 && Math.hypot(clean[0][0] - clean[clean.length - 1][0], clean[0][1] - clean[clean.length - 1][1]) < 0.02) clean.pop();
  let area = 0;
  for (let i = 0; i < clean.length; i++) { const p = clean[i], q = clean[(i + 1) % clean.length]; area += p[0] * q[1] - q[0] * p[1]; }
  return clean.length >= 3 && Math.abs(area) / 2 > 1 ? clean : null;
}

function flipEdge(e: Edge): Edge {
  return { ...e, normal: [-e.normal[0], -e.normal[1]] };
}

function distToEdge(p: Vec2, e: Edge): number {
  const t = Math.max(0, Math.min(e.len, (p[0] - e.a[0]) * e.dir[0] + (p[1] - e.a[1]) * e.dir[1]));
  return Math.hypot(p[0] - (e.a[0] + e.dir[0] * t), p[1] - (e.a[1] + e.dir[1] * t));
}

function bays(len: number, spacing: number, margin: number): number[] {
  if (len < 2.8) return [];
  const usable = len - margin * 2;
  if (usable < spacing * 0.6) return [len / 2];
  const n = Math.max(1, Math.round(usable / spacing) + 1);
  const step = usable / (n - 1);
  return Array.from({ length: n }, (_, i) => margin + i * step);
}

/** Classroom window: recessed glass with a mullion and a sill (the chajja is one continuous band per floor). */
function classWindow(bag: GeoBag, kit: KitT, e: Edge, t: number, sillY: number, w = 1.9, h = 1.6) {
  let [x, z] = kit.onEdge(e, t, 0.02);
  bag.add('glass', kit.box(w, h, 0.06, x, sillY + h / 2, z, e.rotY));
  [x, z] = kit.onEdge(e, t, 0.1);
  bag.add('frame', kit.box(w + 0.2, 0.1, 0.2, x, sillY - 0.05, z, e.rotY));
  bag.add('frame', kit.box(0.07, h, 0.06, x, sillY + h / 2, z, e.rotY));
}

/** Wall facing the verandah: classroom doors every third bay, high windows between. */
function verandahWall(bag: GeoBag, kit: KitT, e: Edge, floorY: number) {
  bays(e.len, 3.2, 1.4).forEach((t, i) => {
    if (i % 3 === 1) {
      let [x, z] = kit.onEdge(e, t, 0.04);
      bag.add('wood', kit.box(1.2, 2.2, 0.08, x, floorY + 1.1, z, e.rotY));
      [x, z] = kit.onEdge(e, t, 0.07);
      bag.add('frame', kit.box(1.45, 0.12, 0.12, x, floorY + 2.26, z, e.rotY));
    } else {
      const [x, z] = kit.onEdge(e, t, 0.02);
      bag.add('glass', kit.box(1.5, 1.1, 0.06, x, floorY + 1.5, z, e.rotY));
    }
  });
}

/** Sloping red clay-tile eave along a courtyard edge: from the slab edge down towards the courtyard. */
function tileEave(e: Edge, y: number): THREE.BufferGeometry {
  const depth = 1.0, tilt = 0.4;
  // local +z of a box rotated by e.rotY points at (sin, cos); the courtyard side is -normal (normals point into the verandah)
  const zx = Math.sin(e.rotY), zz = Math.cos(e.rotY);
  const towardCourt = zx * -e.normal[0] + zz * -e.normal[1] > 0 ? 1 : -1;
  const cx = (e.a[0] + e.b[0]) / 2 - e.normal[0] * (depth / 2 - 0.1);
  const cz = (e.a[1] + e.b[1]) / 2 - e.normal[1] * (depth / 2 - 0.1);
  return new THREE.BoxGeometry(e.len + 0.6, 0.08, depth).rotateX(tilt * towardCourt).rotateY(e.rotY).translate(cx, y - 0.15, cz);
}

/** The white 4-line directional signpost from the NAAC photo, as one canvas-textured plane. */
function signPostPanel(lines: string[]): THREE.Mesh {
  const w = 2.2, h = 1.4, px = 128;
  const c = document.createElement('canvas');
  c.width = w * px; c.height = h * px;
  const g = c.getContext('2d')!;
  g.fillStyle = '#c9ccd0'; g.fillRect(0, 0, c.width, c.height);
  const rowH = c.height / lines.length;
  lines.forEach((line, i) => {
    g.fillStyle = '#f7f7f4';
    g.fillRect(6, i * rowH + 5, c.width - 12, rowH - 10);
    g.fillStyle = '#1f3b8c';
    g.font = `600 ${rowH * 0.45}px "DM Sans", system-ui, sans-serif`;
    g.textBaseline = 'middle';
    g.fillText(line, 24, i * rowH + rowH / 2, c.width - 40);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  // panel + two posts in ONE geometry (posts sample the grey border pixel), so the signpost is one draw call
  const parts = [new THREE.PlaneGeometry(w, h), ...[-1.15, 1.15].map((lx) => {
    const geo = new THREE.BoxGeometry(0.08, 2.4, 0.08).translate(lx, -0.55, -0.05);
    const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.002, 0.998);
    return geo;
  })].map((gg) => gg.toNonIndexed());
  const geo = mergeGeometries(parts)!;
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide }));
  mesh.name = 'sign:CEP signpost';
  return mesh;
}

function sq([x, z]: Vec2, r: number): Ring {
  return [[x - r, z - r], [x + r, z - r], [x + r, z + r], [x - r, z + r]];
}

function at3([x, z]: Vec2, y: number): [number, number, number] {
  return [x, y, z];
}
