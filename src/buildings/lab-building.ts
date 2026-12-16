/**
 * Lab Building (item #8): the three-storey Laboratory Building wrapped around a near-square courtyard garden,
 * south of the academic core.
 *
 * OSM: r5968813 (height 10.5 → 3 storeys, 2641 m², a ring of wings ≈ 56 × 65 m) whose hole is the courtyard garden
 * w397268846 (≈ 20 × 25 m). Two footways end at concave corners of the outline: the NE corner (-82.9, 165), reached
 * from the main academic footway, and the SE corner (-81.8, 192.5). Both corners sit only 2–4 m from the courtyard's
 * own corners, so both are modelled as open ground-floor ways into the courtyard verandah.
 *
 * References (refs/buildings/lab-building/web):
 * - gallery "Campus 19": the 3-storey courtyard — open verandahs on every floor with slim round white columns, solid
 *   cream upstands with a blue-grey steel rail, a rounded gallery corner, lawn with curving shrub beds, frangipani
 *   trees and a date palm.
 * - NAAC geotagged photo from (-59, 135): the NE corner entrance under a flat canopy, a rounded stair drum beside it,
 *   and long wings with deep-set windows between vertical fins.
 *
 * Construction (same frame trick as cep-block): everything is laid out in the courtyard's own frame (s along its north
 * edge, t along its west edge). The ground floor is the OSM outline minus the verandah ring minus the SE passage, cut
 * into convex-clipped pieces (Sutherland-Hodgman); those pieces are also the colliders. The upper floors are the
 * outline minus the verandah ring, so they bridge both entrances.
 *
 * Draw calls: ONE merged solid mesh + ONE glass mesh + the "Laboratory Building" name board = 3.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pointInRing, type Ring, type Vec2 } from '../world/geo';
import type { Edge, GeoBag } from './kit';
import type { ItemModule } from './types';

type KitT = typeof import('./kit');

const FLOOR = 0.15;                  // verandah / passage floor (the player walks at y = 0)
const FLS = [FLOOR, 3.6, 7.05];      // floor levels (3 storeys)
const ROOF = 10.5;                   // OSM height 10.5
const PAR = 0.9;                     // parapet
const V = 2.4;                       // verandah depth around the courtyard
const PW = 3.4;                      // SE passage width
const RAIL = '#7d93a3';              // blue-grey steel railing (photo)
const LEAF = '#4f7d3a', LEAF2 = '#6e9a48', LEAF_RED = '#6e3a2e', BARK = '#7b6a55';

const ID = 'r5968813', GARDEN = 'w397268846';
const ENT_NE: Vec2 = [-82.9, 165.0];
const ENT_SE: Vec2 = [-81.8, 192.5];

export const item: ItemModule = {
  slug: 'lab-building',
  claims: { buildings: [ID], areas: [GARDEN] },
  front: (3 * Math.PI) / 4, // the NE entrance canopy faces north-east (+x, -z)
  build({ building, area, kit, props }) {
    const fp = building(ID).footprint;
    const C = area(GARDEN).ring;
    const bag = new kit.GeoBag();
    const B = kit.box;

    // ------------------------------------------------------------ courtyard frame
    const a = C[0];
    const Ls = Math.hypot(C[1][0] - a[0], C[1][1] - a[1]);
    const u: Vec2 = [(C[1][0] - a[0]) / Ls, (C[1][1] - a[1]) / Ls];
    const v: Vec2 = [-u[1], u[0]]; // "south", towards C[3]
    const Lt = Math.hypot(C[3][0] - a[0], C[3][1] - a[1]);
    const toST = (p: Vec2): Vec2 => [(p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1], (p[0] - a[0]) * v[0] + (p[1] - a[1]) * v[1]];
    const W = (s: number, t: number): Vec2 => [a[0] + u[0] * s + v[0] * t, a[1] + u[1] * s + v[1] * t];
    const S0 = -V, S1 = Ls + V, T0 = -V, T1 = Lt + V, BIG = 500;
    const G: Ring = [W(S0, T0), W(S1, T0), W(S1, T1), W(S0, T1)]; // courtyard + verandah
    const uYaw = kit.yawAlong([0, 0], u);

    const fpST = fp.map(toST);
    const clip = (s0: number, s1: number, t0: number, t1: number): Ring | null => {
      const r = clipRect(fpST, s0, s1, t0, t1);
      return r ? r.map(([s, t]) => W(s, t)) : null;
    };
    // The NE corner of the verandah already opens onto the outside (the wings only meet diagonally there).
    // The SE way is a short passage cut through the east end of the south wing.
    const pieces = [
      clip(-BIG, BIG, -BIG, T0),                 // north wing
      clip(-BIG, S0, T0, T1),                    // west wing
      clip(S1, BIG, T0, T1 + 0.8),               // east wing
      clip(-BIG, Ls, T1, BIG),                   // south wing
      clip(Ls, BIG, T1 + PW, BIG),               // south wing, east end beyond the passage
    ].filter((r): r is Ring => !!r);
    const passage = clip(Ls, BIG, T1, T1 + PW);

    // ------------------------------------------------------------ masses
    for (const p of pieces) {
      bag.add('concrete', kit.prism(p, [], 0, 0.45));
      bag.add('plaster', kit.prism(p, [], 0.45, FLS[1] - 0.45));
    }
    // Upper floors and roof are built from convex-clipped pieces too: earcut mis-triangulates the 22-vertex outline
    // with the courtyard hole (a big stray triangle across the courtyard).
    const ring4 = (s0: number, s1: number, t0: number, t1: number) =>
      [clip(-BIG, BIG, -BIG, t0), clip(-BIG, s0, t0, t1), clip(s1, BIG, t0, t1), clip(-BIG, BIG, t1, BIG)].filter((r): r is Ring => !!r);
    for (const p of ring4(S0, S1, T0, T1)) bag.add('plaster', kit.prism(p, [], FLS[1], ROOF - FLS[1])); // bridges the entrances
    for (const p of ring4(0, Ls, 0, Lt)) bag.add('roof', kit.flat(p, [], ROOF + 0.02));
    bag.add('stone', kit.prism(G, [C], 0, FLOOR));                       // ground verandah floor
    if (passage) bag.add('stone', kit.prism(passage, [], 0, FLOOR));
    for (const y of [FLS[1], FLS[2], ROOF]) bag.add('cream', kit.prism(G, [C], y - 0.3, 0.3)); // gallery slabs
    kit.parapet(bag, fp, ROOF, PAR, 0.22, 'cream');
    const outer = kit.edges(fp, 0.3);
    for (const e of outer) {
      for (const y of [FLS[1], FLS[2]]) kit.bandAlong(bag, e, y, 0.25, 0.3, 'band'); // slab bands
      kit.bandAlong(bag, e, ROOF + PAR + 0.04, 0.3, 0.1, 'band');                    // coping
    }
    // corner pilasters on convex corners
    fp.forEach((p) => {
      const e1 = outer.find((e) => e.b === p), e2 = outer.find((e) => e.a === p);
      if (!e1 || !e2 || e1.len < 1.4 || e2.len < 1.4) return;
      const mx = e1.normal[0] + e2.normal[0], mz = e1.normal[1] + e2.normal[1];
      if (!pointInRing(p[0] - mx * 0.3, p[1] - mz * 0.3, fp)) return;
      bag.add('band', B(0.5, ROOF + PAR, 0.5, p[0], (ROOF + PAR) / 2, p[1], e2.rotY));
    });

    // ------------------------------------------------------------ rounded stair drum beside the NE entrance (photo)
    // On the north wing's east face (x ≈ -83), just north of the entrance canopy.
    const eastFace = outer.reduce((best, e) => (distToEdge([-83, 156], e) < distToEdge([-83, 156], best) ? e : best));
    const DRUM: Vec2 = [-83.0, 155.9], DR = 2.2, DH = ROOF + 2.6;
    bag.add('plaster', kit.cylinder(DR, DR, DH, DRUM[0], DH / 2, DRUM[1], 16));
    bag.add('band', kit.cylinder(DR + 0.15, DR + 0.15, 0.2, DRUM[0], DH + 0.1, DRUM[1], 16));
    for (const y of [FLS[1], FLS[2]]) bag.add('band', kit.cylinder(DR + 0.12, DR + 0.12, 0.3, DRUM[0], y, DRUM[1], 16));
    {
      // tall glazed slot facing east + the high window seen in the photo, both on the drum's outer face
      const n = eastFace.normal, rot = eastFace.rotY;
      const gx = DRUM[0] + n[0] * (DR + 0.02), gz = DRUM[1] + n[1] * (DR + 0.02);
      bag.add('glass', B(0.9, ROOF - FLS[1] - 0.6, 0.06, gx, (FLS[1] + ROOF) / 2, gz, rot));
      bag.add('glass', B(1.4, 1.1, 0.06, gx, ROOF + 1.3, gz, rot));
      bag.add('glass', B(0.9, 1.6, 0.06, gx, FLOOR + 1.6, gz, rot));
    }
    const nearDrum = (x: number, z: number) => Math.hypot(x - DRUM[0], z - DRUM[1]) < DR + 1.3;

    // ------------------------------------------------------------ outer facades
    const inPassage = (x: number, z: number) => !!passage && pointInRing(x, z, passage);
    const groundOuter: Edge[] = [];
    for (const p of pieces) {
      for (const e of kit.edges(p, 0.3)) {
        const [px, pz] = kit.onEdge(e, e.len / 2, 0.4);
        if (!pointInRing(px, pz, fp)) groundOuter.push(e);
        else if (pointInRing(px, pz, G)) verandahWall(bag, kit, e, FLOOR);
        else if (inPassage(px, pz) && e.len > 3) {
          const [x, z] = kit.onEdge(e, e.len / 2, 0.04);
          bag.add('dark', B(1.3, 2.3, 0.08, x, FLOOR + 1.15, z, e.rotY));
        }
      }
    }
    for (const e of groundOuter) {
      for (const t of bays(e.len, 3.4, 1.3)) {
        const [x, z] = kit.onEdge(e, t, 0);
        if (!nearDrum(x, z)) labWindow(bag, kit, e, t, FLOOR + 0.9);
      }
      if (e.len > 3) kit.bandAlong(bag, e, FLOOR + 2.75, 0.55, 0.1, 'band');
    }
    const acs: [Edge, number, number][] = [];
    outer.forEach((e, i) => {
      const ts = bays(e.len, 3.4, 1.3);
      for (const f of [1, 2]) {
        for (const t of ts) {
          const [x, z] = kit.onEdge(e, t, 0);
          if (!nearDrum(x, z)) labWindow(bag, kit, e, t, FLS[f] + 0.9);
        }
        if (e.len > 3) kit.bandAlong(bag, e, FLS[f] + 2.75, 0.55, 0.1, 'band');
      }
      // vertical fins between bays on the upper floors (deep-set window look from the photo)
      if (e.len > 7) {
        for (let k = 0; k + 1 < ts.length; k++) {
          const t = (ts[k] + ts[k + 1]) / 2;
          const [x, z] = kit.onEdge(e, t, 0.25);
          if (nearDrum(x, z)) continue;
          const y0 = FLS[1] - 0.15, h = ROOF + PAR - y0;
          bag.add('cream', B(0.22, h, 0.5, x, y0 + h / 2, z, e.rotY));
        }
      }
      if (e.len > 12 && ts.length > 3) acs.push([e, ts[1] + 1.35, i % 2 ? FLS[2] : FLS[1]]);
    });
    for (const [e, t, y] of acs) {
      const [x, z] = kit.onEdge(e, t, 0.2);
      props.add('acUnit', x, z, Math.atan2(e.normal[0], e.normal[1]), 1, y + 0.9);
    }

    // ------------------------------------------------------------ courtyard verandahs: walls, columns, upstands, rails
    const gEdges = kit.edges(G).map(flipEdge); // normals point into the courtyard
    for (const e of gEdges) for (const f of [1, 2]) verandahWall(bag, kit, e, FLS[f]);
    const cEdges = kit.edges(C); // normals point out of the courtyard, into the verandah
    const colliders: Ring[] = [...pieces];
    cEdges.forEach((e, i) => {
      const prev = cEdges[(i - 1 + cEdges.length) % cEdges.length];
      const n = Math.max(2, Math.round(e.len / 4.6));
      for (let k = 0; k < n; k++) {
        let x: number, z: number;
        if (k === 0) { x = e.a[0] + (e.normal[0] + prev.normal[0]) * 0.3; z = e.a[1] + (e.normal[1] + prev.normal[1]) * 0.3; }
        else [x, z] = kit.onEdge(e, (k * e.len) / n, 0.3);
        const h = ROOF - 0.3 - FLOOR;
        bag.add('white', kit.cylinder(0.18, 0.18, h, x, FLOOR + h / 2, z, 8));
        colliders.push(sq([x, z], 0.22));
      }
      // solid cream upstand + blue-grey rail on each upper gallery and on the roof edge
      for (const y0 of [FLS[1], FLS[2], ROOF]) {
        let [x, z] = kit.onEdge(e, e.len / 2, 0.08);
        bag.add('cream', B(e.len + 0.16, 0.55, 0.16, x, y0 + 0.27, z, e.rotY));
        if (y0 === ROOF) continue;
        [x, z] = kit.onEdge(e, e.len / 2, 0.08);
        bag.addColor(RAIL, B(e.len, 0.05, 0.06, x, y0 + 1.0, z, e.rotY));
        const posts = Math.max(2, Math.round(e.len / 2.5));
        for (let k = 1; k < posts; k++) {
          const [px, pz] = kit.onEdge(e, (k * e.len) / posts, 0.08);
          bag.addColor(RAIL, B(0.04, 0.45, 0.04, px, y0 + 0.77, pz, e.rotY));
        }
      }
    });
    // the rounded gallery corner from the photo: a quarter-round bulge on the NW courtyard corner, every floor
    for (const y0 of [FLS[1], FLS[2], ROOF]) {
      const [cx, cz] = C[0];
      bag.add('cream', quarterRound(cx, cz, y0 - 0.3, 1.6, 0.3, uYaw, 'slab'));
      bag.add('cream', quarterRound(cx, cz, y0, 1.6, 0.55, uYaw, 'rim'));
    }

    // ------------------------------------------------------------ courtyard garden (lawn, curving beds, frangipani, a palm)
    bag.add('grass', kit.flat(C, [], 0.05));
    for (const e of cEdges) {
      const [x, z] = kit.onEdge(e, e.len / 2, -0.1);
      bag.add('kerb', B(e.len, 0.2, 0.2, x, 0.1, z, e.rotY));
    }
    const at = (s: number, t: number) => W(s, t);
    const shrub = (s: number, t: number, w: number, d: number, h: number, col: string, yaw = 0) => {
      const [x, z] = at(s, t);
      bag.addColor(col, B(w, h, d, x, h / 2 + 0.05, z, uYaw + yaw));
    };
    // beds hugging the verandah edge with a few angled pieces so the outline reads as "curving"
    shrub(1.2, Lt * 0.3, 1.6, Lt * 0.45, 0.9, LEAF);
    shrub(2.4, Lt * 0.62, 1.4, 3.0, 0.7, LEAF2, 0.5);
    shrub(Ls - 1.2, Lt * 0.62, 1.6, Lt * 0.5, 1.0, LEAF);
    shrub(Ls - 2.6, Lt * 0.3, 1.4, 3.2, 0.75, LEAF_RED, -0.45);
    shrub(Ls * 0.35, 1.2, Ls * 0.45, 1.4, 0.8, LEAF2);
    shrub(Ls * 0.62, Lt - 1.3, Ls * 0.5, 1.6, 0.9, LEAF_RED);
    shrub(Ls * 0.25, Lt - 2.4, 2.6, 1.2, 0.6, LEAF, 0.35);
    for (const [s, t, r] of [[4.5, 5.5, 2.4], [Ls - 4.5, 8.5, 2.7], [Ls - 5.2, Lt - 5.5, 2.3]] as const) frangipani(bag, at(s, t), r);
    palm(bag, at(Ls - 2.2, 2.4));
    // stepping-stone path from the NE corner (main entrance) across the lawn to the SW
    for (let k = 1; k < 9; k++) {
      const [x, z] = at(Ls - (Ls * k) / 9, (Lt * k) / 9);
      bag.add('paver', B(0.9, 0.06, 0.6, x, 0.08, z, uYaw + 0.9));
    }

    // ------------------------------------------------------------ NE entrance canopy (flat slab on one round column)
    const CAN: Ring = [[-83.0, 158.4], [-79.6, 158.4], [-76.4, 161.6], [-76.4, 165.05], [-83.0, 165.05]];
    const CY = 3.3;
    bag.add('cream', kit.prism(CAN, [], CY, 0.25));
    bag.add('paver', kit.flat(CAN, [], 0.04));
    const front = makeEdge(kit, CAN[1], CAN[2], [1, -1]);
    {
      const [x, z] = kit.onEdge(front, front.len / 2, 0.05);
      bag.add('band', B(front.len + 0.2, 0.7, 0.12, x, CY - 0.1, z, front.rotY)); // fascia
    }
    for (const e of kit.edges(CAN)) if (e.normal[0] - e.normal[1] > 0.5 && e.len < 4) {
      const [x, z] = kit.onEdge(e, e.len / 2, 0.05);
      bag.add('band', B(e.len, 0.7, 0.1, x, CY - 0.1, z, e.rotY));
    }
    const COL: Vec2 = [-78.6, 161.0];
    bag.add('white', kit.cylinder(0.25, 0.25, CY, COL[0], CY / 2, COL[1], 10));
    colliders.push(sq(COL, 0.3));
    // glazed lobby doors on the east-wing north face, just inside the canopy
    {
      const lobby = outer.reduce((best, e) => (distToEdge([-79, 165], e) < distToEdge([-79, 165], best) ? e : best));
      const t = (-79.6 - lobby.a[0]) * lobby.dir[0] + (165 - lobby.a[1]) * lobby.dir[1];
      let [x, z] = kit.onEdge(lobby, t, 0.03);
      bag.add('glass', B(2.4, 2.4, 0.06, x, FLOOR + 1.2, z, lobby.rotY));
      [x, z] = kit.onEdge(lobby, t, 0.07);
      bag.add('frame', B(2.6, 0.12, 0.1, x, FLOOR + 2.46, z, lobby.rotY));
      bag.add('frame', B(0.08, 2.4, 0.1, x, FLOOR + 1.2, z, lobby.rotY));
    }
    for (const [dx, dz] of [[-0.4, 0], [0, 0.6]] as const) props.add('planter', -76.0 + dx * 4, 157.6 + dz * 6, 0);

    // ------------------------------------------------------------ roof: drum mumty tanks, SW mumty, tanks, ACs
    kit.waterTank(bag, -90.5, ROOF, 151.0, 0.8, 1.4);
    kit.waterTank(bag, -94.0, ROOF, 151.0, 0.8, 1.4);
    {
      const [mx, mz] = [-114.0, 203.5];
      kit.stairTower(bag, mx, mz, ROOF, 4.2, 5.2, 2.8, uYaw);
      kit.waterTank(bag, mx - 1.0, ROOF + 2.8 + 0.2, mz - 1.2, 0.75, 1.3);
      kit.waterTank(bag, mx + 1.0, ROOF + 2.8 + 0.2, mz - 1.2, 0.75, 1.3);
      kit.waterTank(bag, mx, ROOF + 2.8 + 0.2, mz + 1.3, 0.75, 1.3);
    }
    {
      // lift machine room on the east wing
      const [mx, mz] = [-74.5, 178.5];
      kit.stairTower(bag, mx, mz, ROOF, 3.6, 4.0, 2.4, uYaw);
    }
    for (const [x, z] of [[-98, 151], [-101, 151], [-118.5, 178], [-118.5, 182], [-72, 170], [-72, 186], [-100, 207], [-95, 207]] as const) {
      props.add('acUnit', x, z, Math.PI, 1, ROOF + 0.02);
    }

    // ------------------------------------------------------------ surroundings
    // cycle + bike parking along the north wing, beside the entrance approach (footway 1416058064)
    props.add('cycleStand', -91.0, 143.2, Math.PI);
    [-2, -1.2, -0.4, 0.4, 1.2].forEach((o, k) => props.add('parkedCycle', -91.0 + o * 1.1, 143.2, Math.PI + (k % 2 ? 0.06 : -0.05)));
    for (const o of [0, 1, 2]) props.add('parkedBike', -100.5 + o * 1.0, 143.6, Math.PI + 0.1);
    props.add('lampPost', -74.0, 157.0, 0);
    props.add('lampPost', -79.0, 196.0, 0);
    props.add('bench', -72.0, 160.2, Math.PI);
    props.add('bench', -76.0, 199.5, Math.PI / 2);
    props.add('dustbin', -77.6, 158.0, 0);
    props.add('dustbin', -80.6, 197.0, 0);
    // benches + planters inside the courtyard verandah corners
    props.add('bench', ...at(Ls / 2, -1.2), 0);
    props.add('bench', ...at(Ls / 2, Lt + 1.2), Math.PI);
    props.add('planter', ...at(Ls + 1.2, Lt + 1.2), 0);
    props.add('planter', ...at(-1.2, -1.2), 0);

    const group = bag.toGroup('lab-building');
    const sign = kit.signBoard('Laboratory Building', { w: 3.8, h: 0.55, bg: '#f4efe3', fg: '#1f3b5c' });
    group.add(kit.mountOnEdge(sign, front, front.len / 2, CY - 0.4, 0.13));

    return {
      group,
      colliders: [...colliders, ringAround(DRUM, DR)],
      cameraBlockers: [group],
      doors: [
        { name: 'Lab Building (main entrance)', pos: [-78.0, 159.0] },
        { name: 'Lab Building (south-east)', pos: [ENT_SE[0] + 1.2, ENT_SE[1] + 1.2] },
        { name: 'Lab Building courtyard', pos: at(Ls / 2, Lt / 2) },
      ],
    };
  },
};

// ---------------------------------------------------------------- helpers (module-local)

/** Sutherland-Hodgman clip of a (possibly concave) ring against an axis-aligned rectangle in its own coordinates. */
function clipRect(ring: Ring, s0: number, s1: number, t0: number, t1: number): Ring | null {
  let poly = ring;
  const planes: ((p: Vec2) => number)[] = [(p) => p[0] - s0, (p) => s1 - p[0], (p) => p[1] - t0, (p) => t1 - p[1]];
  for (const f of planes) {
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

/** Synthetic edge from a to b with its normal on the `outward` side. */
function makeEdge(kit: KitT, a: Vec2, b: Vec2, outward: Vec2): Edge {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  const dir: Vec2 = [dx / len, dz / len];
  let normal: Vec2 = [dz / len, -dx / len];
  if (normal[0] * outward[0] + normal[1] * outward[1] < 0) normal = [-normal[0], -normal[1]];
  return { a, b, len, dir, normal, rotY: kit.yawAlong(a, b), mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
}

function bays(len: number, spacing: number, margin: number): number[] {
  if (len < 2.8) return [];
  const usable = len - margin * 2;
  if (usable < spacing * 0.6) return [len / 2];
  const n = Math.max(1, Math.round(usable / spacing) + 1);
  const step = usable / (n - 1);
  return Array.from({ length: n }, (_, i) => margin + i * step);
}

/** Lab window: recessed glass and a sill (the chajja is one continuous band per floor). */
function labWindow(bag: GeoBag, kit: KitT, e: Edge, t: number, sillY: number, w = 1.8, h = 1.55) {
  let [x, z] = kit.onEdge(e, t, 0.02);
  bag.add('glass', kit.box(w, h, 0.06, x, sillY + h / 2, z, e.rotY));
  [x, z] = kit.onEdge(e, t, 0.1);
  bag.add('frame', kit.box(w + 0.2, 0.1, 0.2, x, sillY - 0.05, z, e.rotY));
}

/** Wall facing the verandah: white lab doors with a dark vision panel every third bay, glazed windows between. */
function verandahWall(bag: GeoBag, kit: KitT, e: Edge, floorY: number) {
  bays(e.len, 3.2, 1.4).forEach((t, i) => {
    if (i % 3 === 1) {
      let [x, z] = kit.onEdge(e, t, 0.04);
      bag.add('white', kit.box(1.1, 2.2, 0.08, x, floorY + 1.1, z, e.rotY));
      [x, z] = kit.onEdge(e, t, 0.08);
      bag.add('dark', kit.box(0.5, 0.6, 0.04, x, floorY + 1.55, z, e.rotY));
      bag.add('frame', kit.box(1.35, 0.1, 0.1, x, floorY + 2.25, z, e.rotY));
    } else {
      const [x, z] = kit.onEdge(e, t, 0.02);
      bag.add('glass', kit.box(1.5, 1.2, 0.06, x, floorY + 1.55, z, e.rotY));
    }
  });
}

/**
 * Quarter-round bulge on a courtyard corner (the curved gallery from the photo), centred on the corner and spanning the
 * +u / +v quadrant (u along the north edge, `yaw` = yawAlong(u)). 'slab' is a solid quarter disc; 'rim' is its upstand,
 * built from short boxes along the arc.
 */
function quarterRound(cx: number, cz: number, y: number, r: number, h: number, yaw: number, kind: 'slab' | 'rim'): THREE.BufferGeometry {
  if (kind === 'slab') {
    return new THREE.CylinderGeometry(r, r, h, 8, 1, false, 0, Math.PI / 2).translate(0, y + h / 2, 0).rotateY(yaw).translate(cx, 0, cz);
  }
  const parts: THREE.BufferGeometry[] = [];
  const n = 4;
  for (let k = 0; k < n; k++) {
    const th = (Math.PI / 2) * ((k + 0.5) / n); // 0 → +x (u), π/2 → +z (v) in the local frame
    const seg = 2 * r * Math.sin(Math.PI / 4 / n) + 0.05;
    parts.push(new THREE.BoxGeometry(seg, h, 0.16).rotateY(Math.PI / 2 - th).translate(Math.cos(th) * (r - 0.08), y + h / 2, Math.sin(th) * (r - 0.08)).toNonIndexed());
  }
  return mergeGeometries(parts)!.rotateY(yaw).translate(cx, 0, cz);
}

/** Frangipani: short forked trunk with a flat, wide crown. */
function frangipani(bag: GeoBag, [x, z]: Vec2, r: number) {
  bag.addColor(BARK, new THREE.CylinderGeometry(0.12, 0.18, 2.0, 6).translate(x, 1.0, z));
  bag.addColor(BARK, new THREE.CylinderGeometry(0.07, 0.1, 1.4, 5).rotateZ(0.5).translate(x - 0.35, 2.3, z));
  bag.addColor(BARK, new THREE.CylinderGeometry(0.07, 0.1, 1.4, 5).rotateZ(-0.5).translate(x + 0.35, 2.3, z));
  bag.addColor(LEAF, new THREE.IcosahedronGeometry(1, 0).scale(r, 0.75, r).translate(x, 3.2, z));
  bag.addColor(LEAF2, new THREE.IcosahedronGeometry(1, 0).scale(r * 0.6, 0.55, r * 0.6).translate(x + r * 0.35, 3.6, z - r * 0.2));
}

/** Date palm: thin trunk and a spray of drooping fronds. */
function palm(bag: GeoBag, [x, z]: Vec2) {
  bag.addColor(BARK, new THREE.CylinderGeometry(0.16, 0.22, 3.2, 6).translate(x, 1.6, z));
  for (let k = 0; k < 7; k++) {
    const yaw = (k / 7) * Math.PI * 2;
    const g = new THREE.BoxGeometry(0.35, 0.05, 2.2).translate(0, 0, 1.1).rotateX(0.45).rotateY(yaw).translate(x, 3.25, z);
    bag.addColor(LEAF, g);
  }
}

function sq([x, z]: Vec2, r: number): Ring {
  return [[x - r, z - r], [x + r, z - r], [x + r, z + r], [x - r, z + r]];
}

function ringAround([x, z]: Vec2, r: number, n = 10): Ring {
  return Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * Math.PI * 2) * r, z + Math.sin((i / n) * Math.PI * 2) * r] as Vec2);
}
