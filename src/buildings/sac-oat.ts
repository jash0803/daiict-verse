/**
 * SAC1 + SAC2 + OAT (item #13): the Student Activity Centre, its annexe, and the Open Air Theatre.
 *
 * OSM: SAC1 w396823923 (1179 m², height 7), SAC2 w397264159 (645 m², height 7), OAT w396824075 (1258 m²,
 * amenity=theatre, height 7). SAC1 sits on the south edge of the Ground; the OAT is the fan-shaped polygon directly
 * south of it, narrow end touching SAC1's 16.6 m south bump (the stage) and the wide arc ~37 m away.
 *
 * SAC1 (photos: daiict.ac.in sports-complex 02/06/08/14/20/28, NAAC 4.1.2 pp.14/27/30–34):
 * - a ~53.5 × 19.8 m rectangle (rotated ~9°) with the 3-court badminton hall (double height, ~9.6 m; the hall has a
 *   gallery and clerestory, so OSM's 7 m is only the lower east block) and a 2-storey east block (gym/offices/TT);
 * - the Ground-facing north facade: a full-length colonnade of tall round white columns carrying a deep slab that is
 *   also a first-floor balcony (steel railing), a blue steel lattice frieze between the columns, pale-green double
 *   doors behind, and a ribbon of small clerestory windows high on the hall wall;
 * - a blue spiral stair at the west end (next to the volleyball court) up to the balcony;
 * - the south bump is the OAT stage: a raised timber-topped platform framed by two tall square white pylons and a
 *   proscenium beam, dark backdrop on the SAC wall, light bar, speakers and two side flights of steps.
 * OAT: a raised bowl of 12 white concrete tiers (curved, centred on the stage front) with two aisles of half-steps,
 * white cheek walls, a paved top promenade with a steel railing and lamp posts, and a grassed berm down to the OSM
 * outline. The paved "orchestra" between the stage and the first tier stays walkable (event crowd area).
 * SAC2: no photos; a 2-storey L in the same campus language (verandah + first-floor walkway on the inner faces,
 * where the footways arrive), NEEDS PHOTOS.
 *
 * Draw calls: one merged solid mesh + one glass mesh + 3 signs = 5.
 */
import * as THREE from 'three';
import { pointInRing, type Ring, type Vec2 } from '../world/geo';
import type { Edge, GeoBag } from './kit';
import type { Props } from './props';
import type { ItemModule } from './types';

type KitT = typeof import('./kit');

const SAC1 = 'w396823923', SAC2 = 'w397264159', OAT = 'w396824075';

/** Shared OAT geometry, filled in by build(); later events (Synapse) can use it to place performers and crowds. */
export const oatLayout = {
  /** Centre of the stage front edge (ground level); the tiers are arcs around this point. */
  focus: [0, 0] as Vec2,
  /** Unit vector the stage faces (towards the seats). */
  facing: [0, 1] as Vec2,
  /** Centre of the stage top, and its height. */
  stage: [0, 0] as Vec2,
  stageHeight: 1.0,
  stageWidth: 0,
  stageDepth: 0,
  /** Tier i seat: radius firstTier + (i + 0.5) * tread, height (i + 1) * rise, angle in [angleMin, angleMax] (yaw convention). */
  firstTier: 11,
  tread: 1.25,
  rise: 0.42,
  tiers: 12,
  angleMin: 0,
  angleMax: 0,
};

let surface: (x: number, z: number) => number = () => 0;
/** Height of the OAT step, promenade or stage under (x, z); 0 anywhere else. The player stands on it. */
export const oatHeight = (x: number, z: number) => surface(x, z);

export const item: ItemModule = {
  slug: 'sac-oat',
  claims: { buildings: [SAC1, SAC2, OAT] },
  front: 2.99, // SAC1's colonnade faces north (-z, rotated ~9°) onto the Ground
  build({ building, kit, props }) {
    const bag = new kit.GeoBag();
    const s1 = sac1(bag, kit, props, building(SAC1).footprint);
    const oat = oatBowl(bag, kit, props, building(SAC1).footprint, building(OAT).footprint);
    const s2 = sac2(bag, kit, props, building(SAC2).footprint);
    const group = bag.toGroup('sac-oat');

    // ------------------------------------------------------------ signs (3 draw calls)
    const sacSign = kit.signBoard('Student Activity Centre', { w: 5.4, h: 0.95, bg: '#f4efe3', fg: '#1f3b5c', sub: 'SAC · DA-IICT' });
    group.add(kit.mountOnEdge(sacSign, s1.signEdge, s1.signT, s1.signY, 0.12));
    const sac2Sign = kit.signBoard('SAC 2', { w: 2.6, h: 0.55, bg: '#f4efe3', fg: '#1f3b5c' });
    group.add(kit.mountOnEdge(sac2Sign, s2.signEdge, s2.signT, s2.signY, s2.signOut));
    const oatSign = kit.signBoard('OPEN AIR THEATRE', { w: 8.5, h: 0.8, bg: '#f7f4ee', fg: '#7a2a22' });
    oatSign.position.set(oat.signPos[0], oat.signY + 0.4, oat.signPos[1]);
    oatSign.rotation.y = Math.atan2(oat.facing[0], oat.facing[1]);
    group.add(oatSign);

    return {
      group,
      colliders: [building(SAC1).footprint, building(SAC2).footprint, ...s1.colliders, ...oat.colliders, ...s2.colliders],
      footOpen: oat.footOpen,
      cameraBlockers: [group],
      doors: [...s1.doors, ...oat.doors, ...s2.doors],
    };
  },
};

// ================================================================ small helpers (module-local while running in parallel)
const sq = ([x, z]: Vec2, r: number): Ring => [[x - r, z - r], [x + r, z - r], [x + r, z + r], [x - r, z + r]];
const dirOf = (th: number): Vec2 => [Math.sin(th), Math.cos(th)];
const yawOf = (v: Vec2) => Math.atan2(v[0], v[1]);

type P3 = [number, number, number];
/** Push a triangle, ordered so its face normal agrees with `want`. */
function tri(out: number[], a: P3, b: P3, c: P3, want: P3) {
  const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  if (n[0] * want[0] + n[1] * want[1] + n[2] * want[2] < 0) out.push(...a, ...c, ...b);
  else out.push(...a, ...b, ...c);
}
function quad(out: number[], a: P3, b: P3, c: P3, d: P3, want: P3) {
  tri(out, a, b, c, want);
  tri(out, a, c, d, want);
}
function toGeo(v: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
}

/** Synthetic edge a→b with its outward normal chosen to agree with `outward`. */
function makeEdge(kit: KitT, a: Vec2, b: Vec2, outward: Vec2): Edge {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  const dir: Vec2 = [dx / len, dz / len];
  let normal: Vec2 = [dz / len, -dx / len];
  if (normal[0] * outward[0] + normal[1] * outward[1] < 0) normal = [-normal[0], -normal[1]];
  return { a, b, len, dir, normal, rotY: kit.yawAlong(a, b), mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
}

/** Footprint edges with collinear runs merged; `splits` are the interior vertices (OSM puts footway ends there = doors). */
function runs(kit: KitT, fp: Ring): { e: Edge; splits: number[]; ia: number; ib: number }[] {
  const raw = kit.edges(fp);
  if (raw.length !== fp.length) return raw.map((e, i) => ({ e, splits: [], ia: i, ib: (i + 1) % fp.length }));
  // start at a vertex that is a real corner
  let s = 0;
  for (let i = 0; i < raw.length; i++) {
    const p = raw[(i - 1 + raw.length) % raw.length], q = raw[i];
    if (p.dir[0] * q.dir[0] + p.dir[1] * q.dir[1] < 0.999) { s = i; break; }
  }
  const out: { e: Edge; splits: number[]; ia: number; ib: number }[] = [];
  let i = 0;
  while (i < raw.length) {
    const first = raw[(s + i) % raw.length];
    const ia = (s + i) % raw.length;
    const splitPts: Vec2[] = [];
    let j = i + 1;
    while (j < raw.length) {
      const q = raw[(s + j) % raw.length];
      if (first.dir[0] * q.dir[0] + first.dir[1] * q.dir[1] < 0.999) break;
      splitPts.push(q.a);
      j++;
    }
    const ib = (s + j) % raw.length;
    const e = makeEdge(kit, fp[ia], fp[ib], first.normal);
    out.push({ e, splits: splitPts.map((p) => (p[0] - e.a[0]) * e.dir[0] + (p[1] - e.a[1]) * e.dir[1]), ia, ib });
    i = j;
  }
  return out;
}

/** Evenly spaced bay positions along a length. */
function bays(len: number, spacing: number, margin: number): number[] {
  const usable = len - margin * 2;
  if (usable < 0.5) return len > 2.2 ? [len / 2] : [];
  const n = Math.max(1, Math.round(usable / spacing) + 1);
  if (n === 1) return [len / 2];
  return Array.from({ length: n }, (_, i) => margin + (i * usable) / (n - 1));
}

/** Window with chajja + sill, set into edge e at distance t, sill at y. */
function win(bag: GeoBag, kit: KitT, e: Edge, t: number, y: number, w: number, h: number, chajja = 0.45) {
  let [x, z] = kit.onEdge(e, t, 0.02);
  bag.add('glass', kit.box(w, h, 0.06, x, y + h / 2, z, e.rotY));
  [x, z] = kit.onEdge(e, t, 0.1);
  bag.add('band', kit.box(w + 0.2, 0.09, 0.2, x, y - 0.05, z, e.rotY));
  if (chajja > 0) {
    [x, z] = kit.onEdge(e, t, chajja / 2);
    bag.add('band', kit.box(w + 0.4, 0.1, chajja, x, y + h + 0.22, z, e.rotY));
  }
}

/** Door opening (dark or coloured leaves) with a frame, bottom at y. */
function doorAt(bag: GeoBag, kit: KitT, e: Edge, t: number, y: number, w = 1.8, h = 2.4, leaf = '#2d2925') {
  let [x, z] = kit.onEdge(e, t, 0.04);
  bag.addColor(leaf, kit.box(w, h, 0.08, x, y + h / 2, z, e.rotY));
  [x, z] = kit.onEdge(e, t, 0.08);
  bag.add('frame', kit.box(w + 0.24, 0.14, 0.12, x, y + h + 0.07, z, e.rotY));
  bag.add('frame', kit.box(0.06, h, 0.12, x, y + h / 2, z, e.rotY));
}

// ================================================================ SAC1
const S1 = {
  PL: 0.3,        // plinth
  BASE: 4.5,      // single-storey parts (lower rooms, west annexe, stage block)
  HALL: 9.6,      // badminton hall
  EAST: 7.0,      // two-storey east block (OSM height 7)
  HALL_U: 46.4,   // hall runs from the west end to here (local u)
  COL_H: 6.2,     // colonnade column height / balcony slab level
  COL_V: -3.3,    // colonnade line, in front of the north wall
};

function sac1(bag: GeoBag, kit: KitT, props: Props, fp: Ring) {
  const B = kit.box;
  // Local frame: u along the straight north edge (west → east), v into the building (southwards).
  const P0 = fp[0], P1 = fp[1];
  const L0 = Math.hypot(P1[0] - P0[0], P1[1] - P0[1]);
  const U: Vec2 = [(P1[0] - P0[0]) / L0, (P1[1] - P0[1]) / L0];
  let V: Vec2 = [-U[1], U[0]];
  if (!pointInRing(P0[0] + U[0] * 5 + V[0] * 5, P0[1] + U[1] * 5 + V[1] * 5, fp)) V = [-V[0], -V[1]];
  // Extent in the local frame.
  const LEN = L0;
  let DEP = 0;
  { // depth of the main rectangle = v of the east edge's far corner (vertex 3)
    const vs = fp.map((p) => (p[0] - P0[0]) * V[0] + (p[1] - P0[1]) * V[1]);
    const us = fp.map((p) => (p[0] - P0[0]) * U[0] + (p[1] - P0[1]) * U[1]);
    DEP = Math.min(...vs.filter((v, i) => v > 15 && us[i] > S1.HALL_U - 1));
  }
  const at = (u: number, v: number): Vec2 => [P0[0] + U[0] * u + V[0] * v, P0[1] + U[1] * u + V[1] * v];
  const yaw = kit.yawAlong([0, 0], U);
  const bx = (key: Parameters<GeoBag['add']>[0], u: number, v: number, y: number, w: number, h: number, d: number) => {
    const [x, z] = at(u, v);
    bag.add(key, B(w, h, d, x, y, z, yaw));
  };
  const bxc = (color: string, u: number, v: number, y: number, w: number, h: number, d: number) => {
    const [x, z] = at(u, v);
    bag.addColor(color, B(w, h, d, x, y, z, yaw));
  };
  const rect = (u0: number, v0: number, u1: number, v1: number): Ring => [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)];
  const north = makeEdge(kit, at(0, 0), at(LEN, 0), [-V[0], -V[1]]);
  const faceN = yawOf([-V[0], -V[1]]);

  // ------------------------------------------------------------ masses
  bag.add('concrete', kit.prism(kit.offsetRing(fp, -0.15), [], 0, S1.PL));
  bag.add('plaster', kit.prism(fp, [], S1.PL, S1.BASE - S1.PL));
  bag.add('roof', kit.flat(fp, [], S1.BASE + 0.02));
  kit.parapet(bag, fp, S1.BASE, 0.7, 0.2, 'cream');
  const hall = rect(0, 0, S1.HALL_U, DEP), east = rect(S1.HALL_U, 0, LEN, DEP);
  bag.add('plaster', kit.prism(hall, [], S1.BASE, S1.HALL - S1.BASE));
  bag.add('roof', kit.flat(hall, [], S1.HALL + 0.02));
  kit.parapet(bag, hall, S1.HALL, 0.6, 0.22, 'cream');
  bag.add('plaster', kit.prism(east, [], S1.BASE, S1.EAST - S1.BASE));
  bag.add('roof', kit.flat(east, [], S1.EAST + 0.02));
  kit.parapet(bag, east, S1.EAST, 0.8, 0.22, 'cream');
  for (const e of kit.edges(fp)) if (e.len > 0.5) kit.bandAlong(bag, e, S1.BASE + 0.74, 0.26, 0.1, 'band');
  for (const e of kit.edges(hall)) {
    kit.bandAlong(bag, e, S1.HALL + 0.64, 0.3, 0.1, 'band');
    kit.bandAlong(bag, e, S1.HALL - 2.6, 0.12, 0.12, 'band'); // groove under the clerestory
  }
  for (const e of kit.edges(east)) {
    kit.bandAlong(bag, e, S1.EAST + 0.84, 0.3, 0.1, 'band');
    kit.bandAlong(bag, e, S1.PL + 3.3, 0.2, 0.25, 'band');
  }

  // ------------------------------------------------------------ clerestory ribbons (hall, north + south)
  for (const [v, sgn] of [[0, -1], [DEP, 1]] as [number, number][]) {
    const y0 = S1.HALL - 2.2, h = 1.0;
    bag.add('glass', B(S1.HALL_U - 2, h, 0.06, ...xyz(at(S1.HALL_U / 2, v + sgn * 0.03), y0 + h / 2), yaw));
    for (let u = 1; u <= S1.HALL_U - 1 + 0.01; u += 1.8) bx('frame', u, v + sgn * 0.06, y0 + h / 2, 0.12, h, 0.06);
    bx('band', S1.HALL_U / 2, v + sgn * 0.2, y0 + h + 0.2, S1.HALL_U - 1.4, 0.1, 0.4); // drip chajja
  }

  // ------------------------------------------------------------ north colonnade + balcony (faces the Ground)
  {
    bx('stone', LEN / 2, -2.15, S1.PL / 2, LEN + 1.2, S1.PL, 4.3);                       // raised colonnade floor
    const n = Math.max(2, Math.round((LEN - 1.2) / 5.3) + 1);
    const step = (LEN - 1.2) / (n - 1);
    const cols: number[] = Array.from({ length: n }, (_, i) => 0.6 + i * step);
    for (const u of cols) {
      const [x, z] = at(u, S1.COL_V);
      bag.add('white', kit.cylinder(0.34, 0.36, S1.COL_H - S1.PL, x, S1.PL + (S1.COL_H - S1.PL) / 2, z, 12));
    }
    bx('cream', LEN / 2, -1.85, S1.COL_H + 0.15, LEN + 1.2, 0.3, 3.9);                   // balcony slab
    bx('band', LEN / 2, -3.82, S1.COL_H + 0.08, LEN + 1.2, 0.5, 0.14);                   // slab fascia
    // balcony railing
    bx('metal', LEN / 2, -3.66, S1.COL_H + 1.3, LEN + 1.0, 0.06, 0.06);
    bx('metal', LEN / 2, -3.66, S1.COL_H + 0.8, LEN + 1.0, 0.04, 0.04);
    for (let u = 0; u <= LEN + 0.01; u += LEN / 20) bx('metal', u, -3.66, S1.COL_H + 0.8, 0.05, 1.0, 0.05);
    // blue steel lattice frieze between the columns, just under the slab
    const blue = '#3f6f9f', fy0 = S1.COL_H - 0.85, fh = 0.75;
    for (let i = 0; i + 1 < cols.length; i++) {
      const u0 = cols[i] + 0.36, u1 = cols[i + 1] - 0.36, w = u1 - u0, um = (u0 + u1) / 2;
      bxc(blue, um, S1.COL_V, fy0, w, 0.08, 0.08);
      bxc(blue, um, S1.COL_V, fy0 + fh, w, 0.08, 0.08);
      const k = Math.max(2, Math.round(w / 0.9));
      const seg = w / k, len = Math.hypot(seg, fh), ang = Math.atan2(fh, seg);
      for (let j = 0; j < k; j++) {
        const [x, z] = at(u0 + seg * (j + 0.5), S1.COL_V);
        const g = new THREE.BoxGeometry(len, 0.06, 0.06).rotateZ(j % 2 ? -ang : ang).rotateY(yaw).translate(x, fy0 + fh / 2, z);
        bag.addColor(blue, g);
      }
    }
    // ground-floor wall behind: pale-green double doors and windows, alternating bays
    for (let i = 0; i + 1 < cols.length; i++) {
      const um = (cols[i] + cols[i + 1]) / 2;
      if (um > S1.HALL_U + 1) { win(bag, kit, north, um, S1.PL + 0.9, 1.6, 1.4); continue; }
      if (i % 2 === 0) {
        doorAt(bag, kit, north, um - 1.15, S1.PL, 1.9, 2.6, '#9db58f');
        doorAt(bag, kit, north, um + 1.15, S1.PL, 1.9, 2.6, '#9db58f');
      } else win(bag, kit, north, um, S1.PL + 1.0, 2.4, 1.3, 0);
    }
    // benches under the colonnade, facing the Ground
    for (let i = 1; i + 1 < cols.length; i += 2) {
      const [x, z] = at((cols[i] + cols[i + 1]) / 2, -1.0);
      props.add('bench', x, z, faceN);
    }
  }

  // ------------------------------------------------------------ blue spiral stair at the west end (sc-02, NAAC p.30)
  const spiral = at(-1.5, -1.9);
  {
    const steel = '#3d6a86', steps = 22, rise = (S1.COL_H + 0.3) / steps;
    bag.addColor(steel, kit.cylinder(0.09, 0.09, S1.COL_H + 1.4, spiral[0], (S1.COL_H + 1.4) / 2, spiral[1], 8));
    for (let i = 0; i < steps; i++) {
      const a = i * (Math.PI / 6) + 1.2;
      const d = dirOf(a);
      bag.addColor(steel, B(1.05, 0.05, 0.38, spiral[0] + d[0] * 0.6, rise * (i + 1), spiral[1] + d[1] * 0.6, kit.yawAlong([0, 0], d)));
      if (i % 3 === 0) bag.addColor(steel, B(0.04, 1.0, 0.04, spiral[0] + d[0] * 1.08, rise * (i + 1) + 0.5, spiral[1] + d[1] * 1.08));
    }
    // landing onto the balcony end
    bx('cream', -0.6, -1.9, S1.COL_H + 0.15, 1.2, 0.3, 1.6);
  }

  // ------------------------------------------------------------ other facades
  const doors: { name: string; pos: Vec2 }[] = [];
  const rs = runs(kit, fp);
  let signEdge = north, signT = LEN / 2, signY = 3.4;
  for (const r of rs) {
    const e = r.e;
    const nv = e.normal[0] * V[0] + e.normal[1] * V[1], nu = e.normal[0] * U[0] + e.normal[1] * U[1];
    if (nv < -0.9) continue; // north: done by the colonnade
    if (nu > 0.9 && e.len > 15) {
      // East face (two storeys): main entrance at the footway vertex.
      const tD = r.splits[0] ?? e.len / 2;
      const [px, pz] = kit.onEdge(e, tD, 1.6);
      bag.add('stone', B(4.2, S1.PL, 2.6, ...xyz(kit.onEdge(e, tD, 1.3), S1.PL / 2), e.rotY));
      kit.stairs(bag, { x: kit.onEdge(e, tD, 2.9)[0], z: kit.onEdge(e, tD, 2.9)[1], up: [-e.normal[0], -e.normal[1]], width: 3.0, steps: 2, rise: S1.PL / 2, run: 0.3, key: 'stone' });
      doorAt(bag, kit, e, tD, S1.PL, 2.2, 2.5);
      bag.add('glass', B(2.0, 0.45, 0.06, ...xyz(kit.onEdge(e, tD, 0.03), S1.PL + 2.8), e.rotY));
      bag.add('cream', B(4.8, 0.2, 2.8, ...xyz(kit.onEdge(e, tD, 1.4), S1.PL + 3.15), e.rotY)); // canopy
      bag.add('band', B(4.8, 0.45, 0.14, ...xyz(kit.onEdge(e, tD, 2.8), S1.PL + 3.0), e.rotY));
      for (const s of [-1, 1]) {
        const [cx, cz] = kit.onEdge(e, tD + s * 2.1, 2.5);
        bag.add('white', kit.cylinder(0.16, 0.16, 3.05, cx, S1.PL + 1.52, cz, 10));
      }
      for (const f of [0, 1]) for (const t of bays(e.len, 3.0, 1.4)) {
        if (f === 0 && Math.abs(t - tD) < 3.0) continue;
        if (f === 1 && Math.abs(t - tD) < 1.0) continue;
        win(bag, kit, e, t, S1.PL + f * 3.3 + 0.9, 1.5, 1.4);
      }
      win(bag, kit, e, tD, S1.PL + 3.3 + 0.9, 1.5, 1.4);
      signEdge = e; signT = tD; signY = S1.PL + 3.55;
      doors.push({ name: 'Student Activity Centre', pos: [px, pz] });
      // cycles + bikes along the east wall, planters at the door
      for (const s of [-1, 1]) { const [x, z] = kit.onEdge(e, tD + s * 2.8, 1.0); props.add('planter', x, z, 0); }
      { const [x, z] = kit.onEdge(e, tD + 6.5, 2.2); props.add('cycleStand', x, z, e.rotY + Math.PI / 2); }
      [-1, -0.33, 0.33, 1].forEach((o, k) => { const [x, z] = kit.onEdge(e, tD + 6.5 + o * 1.1, 2.2); props.add('parkedCycle', x, z, yawOf(e.normal) + (k - 1.5) * 0.05); });
      for (const o of [-6.0, -7.0, -8.0]) { const [x, z] = kit.onEdge(e, tD + o, 2.2); props.add('parkedBike', x, z, yawOf(e.normal) + 0.1); }
      { const [x, z] = kit.onEdge(e, tD - 3.4, 4.2); props.add('lampPost', x, z, 0); }
      { const [x, z] = kit.onEdge(e, tD + 3.4, 1.2); props.add('dustbin', x, z, 0); }
      for (const t of [4, 10, 15]) if (t < e.len - 1) { const [x, z] = kit.onEdge(e, t, 0.2); props.add('acUnit', x, z, yawOf(e.normal), 1, S1.PL + 3.3 + 2.4); }
      continue;
    }
    // Stage bump (south, 16.6 m): handled by the OAT builder.
    const isStage = nv > 0.9 && e.len > 14 && e.len < 19 && Math.abs((e.mid[0] - P0[0]) * V[0] + (e.mid[1] - P0[1]) * V[1] - DEP - 1.9) < 1.0;
    if (isStage) continue;
    // South / west / annexe faces: lower-floor windows (TT, carrom, club rooms), a door at any footway vertex.
    for (const tD of r.splits) {
      doorAt(bag, kit, e, tD, S1.PL, 1.8, 2.4);
      bag.add('cream', B(2.8, 0.16, 1.4, ...xyz(kit.onEdge(e, tD, 0.7), S1.PL + 2.75), e.rotY));
      bag.add('stone', B(2.6, S1.PL, 1.4, ...xyz(kit.onEdge(e, tD, 0.7), S1.PL / 2), e.rotY));
      const [px, pz] = kit.onEdge(e, tD, 1.6);
      doors.push({ name: 'SAC (south entrance)', pos: [px, pz] });
      { const [x, z] = kit.onEdge(e, tD + 2.0, 0.9); props.add('planter', x, z, 0); }
    }
    const eastPart = nv > 0.9 && (e.mid[0] - P0[0]) * U[0] + (e.mid[1] - P0[1]) * U[1] > S1.HALL_U;
    for (const t of bays(e.len, 3.4, 1.3)) {
      if (r.splits.some((s) => Math.abs(t - s) < 2.0)) continue;
      win(bag, kit, e, t, S1.PL + 1.0, 2.2, 1.3);
      if (eastPart) win(bag, kit, e, t, S1.PL + 3.3 + 0.9, 1.5, 1.4);
    }
  }

  // ------------------------------------------------------------ roof: east-block mumty + tanks, ACs on the low roof
  {
    const [mx, mz] = at(LEN - 3.6, DEP / 2 + 2);
    kit.stairTower(bag, mx, mz, S1.EAST, 4.2, 4.6, 2.6, yaw);
    kit.waterTank(bag, mx + U[0] * 1.0, S1.EAST + 2.8, mz + U[1] * 1.0, 0.75, 1.3);
    kit.waterTank(bag, mx - U[0] * 1.0, S1.EAST + 2.8, mz - U[1] * 1.0, 0.75, 1.3);
    const [tx, tz] = at(LEN - 3.6, 3.0);
    kit.waterTank(bag, tx, S1.EAST, tz, 0.9, 1.5);
    for (const u of [6, 12, 18]) { const [x, z] = at(u, DEP + 2.2); props.add('acUnit', x, z, yawOf(V), 1, S1.BASE + 0.02); }
    // roof vents on the hall
    for (const u of [8, 23, 38]) bx('metal', u, DEP / 2, S1.HALL + 0.45, 1.4, 0.9, 1.4);
  }
  // lamp posts along the colonnade lawn edge
  for (const u of [2, LEN / 2, LEN - 2]) { const [x, z] = at(u, -6.5); props.add('lampPost', x, z, 0); }
  { const [x, z] = at(LEN + 1.0, -1.0); props.add('dustbin', x, z, 0); }

  // colliders: colonnade columns + spiral stair
  const colliders: Ring[] = [sq(spiral, 1.2)];
  {
    const n = Math.max(2, Math.round((LEN - 1.2) / 5.3) + 1), step = (LEN - 1.2) / (n - 1);
    for (let i = 0; i < n; i++) colliders.push(sq(at(0.6 + i * step, S1.COL_V), 0.4));
  }
  return { colliders, doors, signEdge, signT, signY };
}

// ================================================================ OAT (stage on SAC1's south bump + tiered bowl)
function oatBowl(bag: GeoBag, kit: KitT, props: Props, fpSac: Ring, fpOat: Ring) {
  const B = kit.box;
  // Stage edge: SAC1's south edge of 14–19 m whose midpoint is closest to the OAT polygon's centroid.
  const oc: Vec2 = fpOat.reduce<Vec2>((s, p) => [s[0] + p[0] / fpOat.length, s[1] + p[1] / fpOat.length], [0, 0]);
  let se: Edge | undefined, best = Infinity;
  for (const e of kit.edges(fpSac)) {
    if (e.len < 14 || e.len > 19) continue;
    const d = Math.hypot(e.mid[0] - oc[0], e.mid[1] - oc[1]);
    if (d < best) { best = d; se = e; }
  }
  const stageEdge = se!;
  const N = stageEdge.normal;                          // towards the seats
  const T: Vec2 = [N[1], -N[0]];                       // along the stage front
  const S = stageEdge.mid;
  const W = stageEdge.len - 0.2, SD = 6.0, SH = 1.0;
  const sp = (t: number, n: number): Vec2 => [S[0] + T[0] * t + N[0] * n, S[1] + T[1] * t + N[1] * n];
  const syaw = kit.yawAlong([0, 0], T);
  const sbox = (key: Parameters<GeoBag['add']>[0], t: number, n: number, y: number, w: number, h: number, d: number) =>
    bag.add(key, B(w, h, d, ...xyz(sp(t, n), y), syaw));
  const F = sp(0, SD);
  const th0 = yawOf(N);

  // ------------------------------------------------------------ stage
  sbox('stone', 0, SD / 2, SH / 2, W, SH, SD);
  sbox('wood', 0, SD / 2, SH + 0.02, W - 0.3, 0.04, SD - 0.3);
  sbox('band', 0, SD + 0.02, SH - 0.1, W, 0.18, 0.06);
  bag.addColor('#34303a', B(W - 2.0, 5.2, 0.08, ...xyz(sp(0, 0.05), SH + 2.6), syaw)); // backdrop
  const PX = W / 2 + 0.45, PN = SD - 0.6;
  for (const s of [-1, 1]) {
    sbox('white', s * PX, PN, 4.2, 1.2, 8.4, 1.2);                       // square pylons
    sbox('cream', s * (W / 2 + 0.2), PN / 2, 3.2, 0.3, 6.4, PN);          // wing walls (proscenium sides)
    bag.addColor('#5b5f63', B(0.1, 0.8, 0.8, ...xyz(sp(s * (W / 2 + 0.03), PN * 0.4), 5.0), syaw)); // vent grille (Raaga photo)
  }
  sbox('white', 0, PN, 7.85, W + 2.1, 1.1, 1.2);                        // proscenium beam
  sbox('band', 0, PN, 8.45, W + 2.3, 0.12, 1.4);
  sbox('metal', 0, PN - 0.9, 7.0, W - 1.0, 0.12, 0.12);                 // light bar
  for (let i = 0; i < 6; i++) sbox('dark', -W / 2 + 2 + (i * (W - 4)) / 5, PN - 0.9, 6.75, 0.32, 0.34, 0.32);
  for (const s of [-1, 1]) {
    kit.stairs(bag, { ...xz(sp(s * (W / 2 - 1.4), SD + 1.5)), up: [-N[0], -N[1]], width: 1.8, steps: 5, rise: SH / 5, run: 0.3, key: 'stone' });
    sbox('dark', s * (W / 2 + 0.4), SD + 0.7, 0.8, 0.9, 1.6, 0.8);       // speakers
  }

  // ------------------------------------------------------------ bowl dimensions from the OSM outline
  let thMin = Infinity, thMax = -Infinity, rSum = 0, rN = 0;
  for (const p of fpOat) {
    const d: Vec2 = [p[0] - F[0], p[1] - F[1]], r = Math.hypot(d[0], d[1]);
    if (r < 20) continue;
    let th = Math.atan2(d[0], d[1]) - th0;
    th = Math.atan2(Math.sin(th), Math.cos(th));
    thMin = Math.min(thMin, th); thMax = Math.max(thMax, th);
    if (r > 30) { rSum += r; rN++; }
  }
  const pad = (2 * Math.PI) / 180;
  const ta = th0 + thMin + pad, tb = th0 + thMax - pad;
  const RB = rN ? rSum / rN : 37;
  const A0 = 11, NT = 12, RISE = 0.42, TREAD = 1.25;
  const aN = A0 + NT * TREAD, YT = NT * RISE, PW = 2.4, RP = aN + PW;
  const SEG = 28;
  const ang = (j: number, n = SEG) => ta + ((tb - ta) * j) / n;
  const P = (r: number, th: number, y: number): P3 => [F[0] + Math.sin(th) * r, y, F[1] + Math.cos(th) * r];

  // ------------------------------------------------------------ tiers (white treads, grey risers), promenade, berm
  const treads: number[] = [], risers: number[] = [], prom: number[] = [], berm: number[] = [];
  for (let i = 0; i < NT; i++) {
    const a = A0 + i * TREAD, b = a + TREAD, y0 = i * RISE, y1 = y0 + RISE;
    for (let j = 0; j < SEG; j++) {
      const t0 = ang(j), t1 = ang(j + 1), tm = (t0 + t1) / 2;
      quad(treads, P(a, t0, y1), P(b, t0, y1), P(b, t1, y1), P(a, t1, y1), [0, 1, 0]);
      quad(risers, P(a, t0, y0), P(a, t1, y0), P(a, t1, y1), P(a, t0, y1), [-Math.sin(tm), 0, -Math.cos(tm)]);
    }
  }
  for (let j = 0; j < SEG; j++) {
    const t0 = ang(j), t1 = ang(j + 1), tm = (t0 + t1) / 2;
    quad(prom, P(aN, t0, YT), P(RP, t0, YT), P(RP, t1, YT), P(aN, t1, YT), [0, 1, 0]);
    quad(berm, P(RP, t0, YT), P(RB, t0, 0), P(RB, t1, 0), P(RP, t1, YT), [Math.sin(tm), 1, Math.cos(tm)]);
  }
  // berm ends (vertical triangles at the two sides)
  for (const [th, s] of [[ta, -1], [tb, 1]] as [number, number][]) {
    const out: P3 = [s * Math.cos(th), 0, -s * Math.sin(th)];
    tri(berm, P(RP, th, 0), P(RP, th, YT), P(RB, th, 0), out);
  }
  bag.addColor('#e9e5dc', toGeo(treads));
  bag.addColor('#a89f90', toGeo(risers));
  bag.add('paver', toGeo(prom));
  bag.addColor('#7ea653', toGeo(berm));

  // cheek walls along the two radial sides (stepped, a low parapet above the tiers)
  for (const [th, s] of [[ta, -1], [tb, 1]] as [number, number][]) {
    const d = dirOf(th), o: Vec2 = [s * Math.cos(th) * 0.16, -s * Math.sin(th) * 0.16], ry = kit.yawAlong([0, 0], d);
    for (let i = 0; i < NT; i++) {
      const rm = A0 + (i + 0.5) * TREAD, h = (i + 1) * RISE + 0.45;
      bag.add('white', B(TREAD + 0.02, h, 0.32, F[0] + d[0] * rm + o[0], h / 2, F[1] + d[1] * rm + o[1], ry));
    }
    const rm = aN + PW / 2;
    bag.add('white', B(PW, YT + 1.0, 0.32, F[0] + d[0] * rm + o[0], (YT + 1.0) / 2, F[1] + d[1] * rm + o[1], ry));
    // coping strip on the cheek
    bag.add('band', B(aN - A0 + PW, 0.08, 0.4, F[0] + d[0] * ((A0 + RP) / 2) + o[0], 0.04, F[1] + d[1] * ((A0 + RP) / 2) + o[1], ry));
  }

  // aisles of half-steps (two, at the third points)
  for (const f of [1 / 3, 2 / 3]) {
    const th = ta + (tb - ta) * f, d = dirOf(th), tan: Vec2 = [Math.cos(th), -Math.sin(th)];
    const ry = kit.yawAlong([0, 0], tan);
    const step = (r: number, y0: number, depth: number) =>
      bag.addColor('#bdb3a1', B(1.4, RISE / 2, depth, F[0] + d[0] * r, y0 + RISE / 4, F[1] + d[1] * r, ry));
    step(A0 - 0.3, 0, 0.6);
    for (let i = 0; i < NT - 1; i++) step(A0 + i * TREAD + TREAD * 0.75, (i + 1) * RISE, TREAD / 2);
  }

  // promenade kerb + steel railing on the outer edge, lamp posts
  {
    const RS = 14, rr = RP - 0.15;
    for (let j = 0; j < RS; j++) {
      const t0 = ta + ((tb - ta) * j) / RS, t1 = ta + ((tb - ta) * (j + 1)) / RS;
      const a: Vec2 = [F[0] + Math.sin(t0) * rr, F[1] + Math.cos(t0) * rr], b: Vec2 = [F[0] + Math.sin(t1) * rr, F[1] + Math.cos(t1) * rr];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) + 0.04, m: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], ry = kit.yawAlong(a, b);
      bag.add('cream', B(len, 0.3, 0.25, m[0], YT + 0.15, m[1], ry));
      bag.add('metal', B(len, 0.06, 0.06, m[0], YT + 1.05, m[1], ry));
      bag.add('metal', B(len, 0.04, 0.04, m[0], YT + 0.65, m[1], ry));
      bag.add('metal', B(0.06, 0.8, 0.06, a[0], YT + 0.7, a[1]));
    }
    for (let k = 0; k < 5; k++) {
      const th = ta + ((tb - ta) * (k + 0.5)) / 5;
      const [x, z] = xz2(F, th, aN + 1.6);
      props.add('lampPost', x, z, 0, 1, YT);
    }
    // floodlights at the two front corners of the orchestra, aimed at the stage
    for (const th of [ta - 0.12, tb + 0.12]) {
      const [x, z] = xz2(F, th, A0 + 1.0);
      props.add('streetLight', x, z, Math.atan2(F[0] - x, F[1] - z));
    }
    for (const th of [ta - 0.2, tb + 0.2]) { const [x, z] = xz2(F, th, RB - 2); props.add('dustbin', x, z, 0); }
    for (const s of [-1, 1]) { const [x, z] = sp(s * (W / 2 + 2.2), SD + 1.0); props.add('planter', x, z, 0); }
  }

  // ------------------------------------------------------------ orchestra floor (paved, walkable)
  {
    const ring: Ring = [sp(-W / 2 - 2.2, SD), sp(W / 2 + 2.2, SD)];
    const arc: Vec2[] = [];
    for (let j = 0; j <= SEG; j++) arc.push(xz2(F, ang(j), A0));
    // arc from tb back to ta so the ring stays simple (T points the same way as increasing angle)
    const tbSide = T[0] * (arc[SEG][0] - F[0]) + T[1] * (arc[SEG][1] - F[1]) > 0;
    ring.push(...(tbSide ? arc.slice().reverse() : arc));
    bag.add('paver', kit.flat(ring, [], 0.03));
  }

  // ------------------------------------------------------------ colliders, layout for events
  // The player climbs the steps on foot; NPCs and vehicles still treat the bowl and stage as solid.
  const arcBand = (r0: number, r1: number): Ring => {
    const o: Ring = [];
    for (let j = 0; j <= SEG; j++) o.push(xz2(F, ang(j), r0));
    for (let j = SEG; j >= 0; j--) o.push(xz2(F, ang(j), r1));
    return o;
  };
  const stageRing: Ring = [sp(-W / 2 - 1.1, -0.1), sp(W / 2 + 1.1, -0.1), sp(W / 2 + 1.1, SD + 1.5), sp(-W / 2 - 1.1, SD + 1.5)];
  const rect = (t0: number, t1: number, n0: number, n1: number): Ring => [sp(t0, n0), sp(t1, n0), sp(t1, n1), sp(t0, n1)];
  const rail = RP - 0.3;                               // promenade railing: the berm behind it stays solid
  const colliders: Ring[] = [arcBand(rail, RB)];
  // cheek walls along the two radial sides, carried on down the berm ends
  for (const th of [ta, tb]) {
    const d = dirOf(th), o: Vec2 = [Math.cos(th) * 0.16, -Math.sin(th) * 0.16];
    const at = (r: number, s: number): Vec2 => [F[0] + d[0] * r + o[0] * s, F[1] + d[1] * r + o[1] * s];
    colliders.push([at(A0, 1), at(RB - 1, 1), at(RB - 1, -1), at(A0, -1)]);
  }
  // stage sides (pylons, wing walls, speakers) and the front edge either side of the two stairs
  const SI = W / 2 - 2.3, SO = W / 2 - 0.5;            // inner and outer edge of each stair
  for (const s of [-1, 1]) {
    colliders.push(rect(s * (W / 2), s * (W / 2 + 1.1), -0.1, SD + 1.1));
    colliders.push(rect(s * SO, s * (W / 2), SD - 0.1, SD + 0.05));
  }
  colliders.push(rect(-SI, SI, SD - 0.1, SD + 0.05));

  surface = (x, z) => {
    const dx = x - S[0], dz = z - S[1];
    const t = dx * T[0] + dz * T[1], n = dx * N[0] + dz * N[1];
    if (Math.abs(t) <= W / 2 && n >= 0 && n <= SD + 1.5) {
      if (n <= SD) return SH + 0.04;
      return Math.abs(t) >= SI && Math.abs(t) <= SO ? Math.ceil((SD + 1.5 - n) / 0.3) * (SH / 5) : 0;
    }
    const fx = x - F[0], fz = z - F[1], r = Math.hypot(fx, fz);
    if (r < A0 - 0.6 || r > RP) return 0;
    let th = Math.atan2(fx, fz) - th0;
    th = th0 + Math.atan2(Math.sin(th), Math.cos(th));
    if (th < ta || th > tb) return 0;
    if (r < A0) return [1 / 3, 2 / 3].some((f) => Math.abs(th - ta - (tb - ta) * f) * r < 0.7) ? RISE / 2 : 0; // aisle foot step
    return Math.min(NT, Math.floor((r - A0) / TREAD) + 1) * RISE;
  };

  Object.assign(oatLayout, {
    focus: F, facing: N, stage: sp(0, SD / 2), stageHeight: SH, stageWidth: W, stageDepth: SD,
    firstTier: A0, tread: TREAD, rise: RISE, tiers: NT, angleMin: ta, angleMax: tb,
  });
  return {
    colliders,
    footOpen: [arcBand(A0, rail), stageRing],
    doors: [{ name: 'OAT stage', pos: sp(0, SD + 3) }],
    signPos: sp(0, PN + 0.62),
    signY: 7.85 - 0.4,
    facing: N,
  };
}

// ================================================================ SAC2 (no photos: same campus language)
function sac2(bag: GeoBag, kit: KitT, props: Props, fp: Ring) {
  const B = kit.box;
  const PL = 0.45, FH = 3.2, ROOF = PL + 2 * FH, PAR = 0.8;
  bag.add('concrete', kit.prism(kit.offsetRing(fp, -0.15), [], 0, PL));
  bag.add('plaster', kit.prism(fp, [], PL, ROOF - PL));
  bag.add('roof', kit.flat(fp, [], ROOF + 0.02));
  kit.parapet(bag, fp, ROOF, PAR, 0.22, 'cream');
  const rs = runs(kit, fp);
  for (const { e } of rs) {
    kit.bandAlong(bag, e, PL + FH, 0.2, 0.3, 'band');
    kit.bandAlong(bag, e, ROOF + PAR + 0.04, 0.28, 0.1, 'band');
  }
  // the concave corner of the L
  const c: Vec2 = fp.reduce<Vec2>((s, p) => [s[0] + p[0] / fp.length, s[1] + p[1] / fp.length], [0, 0]);
  // the reflex (concave) corner of the L: the sharpest turn against the ring's winding
  let area = 0;
  fp.forEach((p, i) => { const q = fp[(i + 1) % fp.length]; area += p[0] * q[1] - q[0] * p[1]; });
  let concave = -1, sharpest = 0.3;
  fp.forEach((p, i) => {
    const a = fp[(i - 1 + fp.length) % fp.length], b = fp[(i + 1) % fp.length];
    const ux = p[0] - a[0], uz = p[1] - a[1], vx = b[0] - p[0], vz = b[1] - p[1];
    const turn = (ux * vz - uz * vx) / (Math.hypot(ux, uz) * Math.hypot(vx, vz) || 1);
    if (-turn * Math.sign(area) > sharpest) { sharpest = -turn * Math.sign(area); concave = i; }
  });
  const isInner = (r: { ia: number; ib: number }) => r.ia === concave || r.ib === concave;

  const doors: { name: string; pos: Vec2 }[] = [];
  const colliders: Ring[] = [];
  let signEdge = rs[0].e, signT = rs[0].e.len / 2, signY = PL + FH, signOut = 0.1;
  for (const r of rs) {
    const e = r.e;
    const inner = isInner(r);
    const cornerAtB = r.ib === concave;
    const tDoors = [...r.splits];
    // a side door near the outer corner on the long outer run that ends at a footway (vertex 3 in OSM)
    if (!inner && e.len > 25 && tDoors.length) tDoors.length = 0;
    for (const tD of tDoors) {
      doorAt(bag, kit, e, tD, PL, 1.8, 2.4);
      bag.add('glass', B(1.6, 0.45, 0.06, ...xyz(kit.onEdge(e, tD, 0.03), PL + 2.7), e.rotY));
      doors.push({ name: 'SAC 2', pos: kit.onEdge(e, tD, 3.4) });
    }
    for (let f = 0; f < 2; f++) {
      for (const t of bays(e.len, 3.2, 1.4)) {
        if (f === 0 && tDoors.some((d) => Math.abs(t - d) < 1.8)) continue;
        if (inner && Math.abs(t - (cornerAtB ? e.len : 0)) < 2.4) continue;
        win(bag, kit, e, t, PL + f * FH + 0.9, 1.5, 1.4, inner ? 0 : 0.45);
      }
    }
    if (inner) {
      // ground-floor verandah with a first-floor open corridor above it
      const D = 2.6, u0 = cornerAtB ? 0 : D, u1 = cornerAtB ? e.len - D : e.len;
      const um = (u0 + u1) / 2, ul = u1 - u0 + D;
      const mid = cornerAtB ? um + D / 2 : um - D / 2;
      bag.add('stone', B(ul, PL, D, ...xyz(kit.onEdge(e, mid, D / 2), PL / 2), e.rotY));
      bag.add('cream', B(ul, 0.22, D, ...xyz(kit.onEdge(e, mid, D / 2), PL + FH - 0.02), e.rotY));
      bag.add('band', B(ul, 0.55, 0.14, ...xyz(kit.onEdge(e, mid, D + 0.02), PL + FH - 0.22), e.rotY));
      bag.add('metal', B(ul, 0.06, 0.06, ...xyz(kit.onEdge(e, mid, D - 0.1), PL + FH + 1.05), e.rotY));
      for (let t = u0; t <= u1 + 0.01; t += (u1 - u0) / Math.max(1, Math.round((u1 - u0) / 1.6))) {
        bag.add('metal', B(0.05, 0.95, 0.05, ...xyz(kit.onEdge(e, t, D - 0.1), PL + FH + 0.58), e.rotY));
      }
      const n = Math.max(2, Math.round((u1 - u0 - 1) / 3.4) + 1);
      for (let i = 0; i < n; i++) {
        const t = u0 + 0.5 + (i * (u1 - u0 - 1)) / (n - 1);
        const [x, z] = kit.onEdge(e, t, D - 0.3);
        bag.add('white', kit.cylinder(0.2, 0.2, FH - 0.1, x, PL + (FH - 0.1) / 2, z, 10));
        colliders.push(sq([x, z], 0.25));
      }
      // first-floor corridor doors
      for (const t of bays(e.len - D, 6.4, 2.0)) doorAt(bag, kit, e, cornerAtB ? t : t + D, PL + FH, 1.0, 2.2, '#7a5638');
      if (tDoors.length) { signEdge = e; signT = tDoors[0]; signY = PL + FH - 0.55; signOut = D + 0.12; }
      // benches + planters along the verandah, cycles at the first door
      for (const t of bays(u1 - u0, 7, 2)) { const [x, z] = kit.onEdge(e, u0 + t, D + 1.4); props.add('bench', x, z, yawOf(e.normal)); }
      if (tDoors.length) {
        const tD = tDoors[0];
        for (const s of [-1, 1]) { const [x, z] = kit.onEdge(e, tD + s * 1.6, D + 0.8); props.add('planter', x, z, 0); }
        const dir = tD + 6 < u1 ? 1 : -1;
        { const [x, z] = kit.onEdge(e, tD + dir * 5.5, D + 2.6); props.add('cycleStand', x, z, e.rotY + Math.PI / 2); }
        [-1, 0, 1].forEach((o, k) => { const [x, z] = kit.onEdge(e, tD + dir * 5.5 + o * 1.0, D + 2.6); props.add('parkedCycle', x, z, yawOf(e.normal) + (k - 1) * 0.06); });
        { const [x, z] = kit.onEdge(e, tD - dir * 3.5, D + 3.5); props.add('lampPost', x, z, 0); }
      }
    } else if (e.len > 12) {
      // split ACs between windows on the outer long walls
      const ts = bays(e.len, 3.2, 1.4);
      for (let i = 0; i + 1 < ts.length; i += 2) {
        const [x, z] = kit.onEdge(e, (ts[i] + ts[i + 1]) / 2, 0.2);
        props.add('acUnit', x, z, yawOf(e.normal), 1, PL + (i % 4 === 0 ? 1 : FH + 1));
      }
    }
  }
  // roof: mumty with tanks over the corner of the L
  {
    const pc = concave >= 0 ? fp[concave] : c;
    const m: Vec2 = [(pc[0] * 0.55 + c[0] * 0.45), (pc[1] * 0.55 + c[1] * 0.45)];
    // push from the concave corner towards the inside of the L
    const k: Vec2 = [c[0] - pc[0], c[1] - pc[1]], kl = Math.hypot(k[0], k[1]) || 1;
    const mm: Vec2 = pointInRing(m[0], m[1], fp) ? m : [pc[0] - (k[0] / kl) * 4, pc[1] - (k[1] / kl) * 4];
    const ry = rs[0].e.rotY;
    kit.stairTower(bag, mm[0], mm[1], ROOF, 3.8, 4.2, 2.6, ry);
    kit.waterTank(bag, mm[0] + Math.cos(ry) * 0.9, ROOF + 2.8, mm[1] - Math.sin(ry) * 0.9, 0.7, 1.2);
    kit.waterTank(bag, mm[0] - Math.cos(ry) * 0.9, ROOF + 2.8, mm[1] + Math.sin(ry) * 0.9, 0.7, 1.2);
  }
  return { colliders, doors, signEdge, signT, signY, signOut };
}

// ---------------------------------------------------------------- tuple helpers
function xyz([x, z]: Vec2, y: number): [number, number, number] {
  return [x, y, z];
}
function xz([x, z]: Vec2): { x: number; z: number } {
  return { x, z };
}
function xz2(F: Vec2, th: number, r: number): Vec2 {
  return [F[0] + Math.sin(th) * r, F[1] + Math.cos(th) * r];
}
