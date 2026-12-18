/**
 * Cafeteria, NesCafe, DAU General Clinic and the shop row (item #10).
 *
 * OSM: Cafeteria Building w398143926 (814 m², height 7 → 2 storeys), NesCafe w1432594581 (97 m², 4 m), DAU General Clinic
 * w1432594588 (91 m², 4 m), and the three unnamed 4 m shops w1416058000 / w1416057999 / w1416057998 that stand in a row
 * by the south perimeter wall, south of the hostels. (w1374932457, the 4th "4 m shop" in the brief, is the hut at the
 * Main Gate and is already claimed and built by main-gate.ts, so it is left alone here.)
 *
 * What the owner photos show: the Cafeteria opens onto a gravel courtyard on its north side, between the building and
 * the OAT, shaded by
 * trees with bougainvillea. The open gravel is furnished with salmon-pink faux-wood concrete table-and-bench sets set
 * down loosely; a white sheet shelter with pale timber tables stands on the west side; a curtain fountain in a
 * kidney-shaped pond (owner-04) sits to the east. The Cafeteria's own entrance is no glazed door but a double-height open
 * passage through the building under a cantilevered porch slab on two round columns, with raked fins under its ends.
 *
 * The plan is a chevron: a flat middle (the porch) and two arms angled back south-west and south-east. Kaka's Shop is at
 * the foot of the external steel stair, and the Amul counter (owner-02) is right beside it, under a blue-grey chajja.
 * The kitchen side (south) has high ventilators, a rear door, ACs and exhausts.
 *
 * The four food stalls (owner-05), west → east Non-Veg, Shinestar, Padma Kamal, Veg, are built into the back of the OAT:
 * a curved counter band with glazed hatches, a cream dado with yellow stripes and a dark green
 * fascia; above it a curved cream wall rises to the promenade with a pipe railing on top. A flat green translucent
 * lean-to on white posts covers the western half of the front, with long timber tables under it. The arc is computed
 * from the SAC1/OAT footprints exactly as sac-oat.ts places the bowl.
 *
 * NesCafe (owner-03) is a kiosk with a wide hipped corrugated-metal roof, a wood-panelled front with a big glass
 * counter full of snack packets, "NESCAFÉ" letters standing on the roof, and gravel all round.
 *
 * Shop row by the south wall (which shop is in which OSM box is a guess, see NOTES): west box = K++ and Laxmi Bakery,
 * middle = Juice Centre, east box = shuttered. Labels this module returns are picked up by src/systems/shops.ts (it
 * matches /kaka/, /amul/, /juice/, /laxmi/, /k\+\+/), so the in-game shops sit at these counters.
 *
 * Draw calls: 1 merged solid + 1 glass + 1 translucent mesh (lean-to sheets + fountain water) + 1 sign atlas = 4.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { closestOnSegment, pointInRing, type Ring, type Vec2 } from '../world/geo';
import type { Campus } from '../world/types';
import type { Edge, GeoBag } from './kit';
import type { Props } from './props';
import type { ItemModule, Label } from './types';

type KitT = typeof import('./kit');

const CAFE = 'w398143926';
const NES = 'w1432594581';
const CLINIC = 'w1432594588';
const SAC1 = 'w396823923', OAT = 'w396824075'; // read-only: their footprints place the stall block under the OAT berm

const FASCIA = '#3a5570';   // blue-grey counter fascia (photo naac-cafeteria-seating-2)
const FRAME = '#3d2a1f';    // dark timber frames of the long tables under the green lean-to
const GRAVEL = '#bcae96';
const LEAF = '#4f7d3a';
const BOUG = '#c8407e';     // bougainvillea

interface Front { name: string; text: string; sub?: string; bg: string; fg: string; awn: string }
/** The shop row by the south wall, west → east. Assignment of names to boxes is a guess (NEEDS PHOTOS). */
const ROW: { id: string; fronts: Front[] }[] = [
  { id: 'w1416058000', fronts: [
    { name: 'K++', text: 'K++', sub: 'Stationery · Xerox · Snacks', bg: '#1f3b5c', fg: '#ffffff', awn: '#2f6fa8' },
    { name: 'Laxmi Bakery', text: 'Laxmi Bakery', sub: 'Cakes · Puffs · Khari', bg: '#f3d27a', fg: '#7a1f1f', awn: '#d8a33a' },
  ] },
  { id: 'w1416057999', fronts: [
    { name: 'Juice Centre', text: 'Juice Centre', sub: 'Mosambi · Ganna', bg: '#3d8a3a', fg: '#ffffff', awn: '#4e9a3a' },
  ] },
  // Kaka's and Amul moved to the Cafeteria front (owner, 2026-12-17); what this box sells is unknown, so it's shuttered.
  { id: 'w1416057998', fronts: [] },
];

/**
 * Food stalls. 'oat' = in the curved block under the OAT berm, west → east (owner-05); 'e' = on the Cafeteria's east-arm
 * wall by the steel stair (t0/t1 in metres from its notch end). Colours and subtitles are UNVERIFIED.
 */
interface Stall { name: string; text: string; sub?: string; bg: string; fg: string; wall: 'oat' | 'e'; t0: number; t1: number; kind?: 'amul' | 'kaka' }
const STALLS: Stall[] = [
  { name: 'Non-Veg counter', text: 'NON-VEG', sub: 'Egg · Chicken', bg: '#a8231c', fg: '#ffffff', wall: 'oat', t0: 0, t1: 0 },
  { name: 'Shinestar', text: 'Shinestar', bg: '#1d2f6f', fg: '#f2c230', wall: 'oat', t0: 0, t1: 0 },
  { name: 'Padma Kamal', text: 'Padma Kamal', bg: '#c2306b', fg: '#ffffff', wall: 'oat', t0: 0, t1: 0 },
  { name: 'Veg counter', text: 'VEG', sub: 'Pure veg', bg: '#2e7d32', fg: '#ffffff', wall: 'oat', t0: 0, t1: 0 },
  { name: 'Amul Parlour', text: 'Amul', sub: 'Ice cream · Lassi · Milk', bg: '#ffffff', fg: '#d0202a', wall: 'e', t0: 3.0, t1: 8.0, kind: 'amul' },
  { name: "Kaka's Shop", text: "Kaka's", sub: 'Chai · Maggi · Bun maska', bg: '#8b2f1e', fg: '#fff4dc', wall: 'e', t0: 9.0, t1: 14.4, kind: 'kaka' },
];

interface SignSpec { text: string; sub?: string; w: number; h: number; bg: string; fg: string; pos: Vec2; y: number; yaw: number }
interface Out { colliders: Ring[]; signs: SignSpec[]; labels: Label[]; doors: { name: string; pos: Vec2 }[] }

export const item: ItemModule = {
  slug: 'cafeteria-shops',
  claims: { buildings: [CAFE, NES, CLINIC, ...ROW.map((r) => r.id)] },
  front: Math.PI, // the counters and the canopy courtyard face north (-z)
  build({ campus, building, kit, props }) {
    const bag = new kit.GeoBag();
    const out: Out = { colliders: [], signs: [], labels: [], doors: [] };
    const clear = clearance(campus);

    const cafeFp = building(CAFE).footprint;
    cafeteria(bag, kit, props, cafeFp, out);
    const trans: Trans = { pos: [], col: [] };
    const leanTo = oatStalls(bag, kit, building(SAC1).footprint, building(OAT).footprint, out, trans, clear);
    courtyard(bag, kit, props, clear, out, leanTo);
    fountain(bag, kit, clear, out, trans);
    nescafe(bag, kit, props, building(NES).footprint, out);
    clinic(bag, kit, props, building(CLINIC).footprint, out);
    shopRow(bag, kit, props, ROW.map((r) => ({ fp: building(r.id).footprint, fronts: r.fronts })), out);
    // Shade trees (with bougainvillea) all over the gravel courtyard, around NesCafe and by the shop row.
    for (const [x, z, b] of TREES) {
      if (!clear(x, z, 1.6) || pointInRing(x, z, leanTo)) continue;
      tree(bag, kit, x, z, b, 0.85 + ((x * 7 + z * 3) % 5 + 5) % 5 * 0.06);
    }

    const group = bag.toGroup('cafeteria-shops');
    const blockers = [...group.children];
    group.add(transMesh(trans));
    group.add(signAtlas(out.signs));
    out.colliders.unshift(cafeFp, building(NES).footprint, building(CLINIC).footprint, ...ROW.map((r) => building(r.id).footprint));
    return { group, colliders: out.colliders, cameraBlockers: blockers, labels: out.labels, doors: out.doors };
  },
};

/** Shade trees (some with bougainvillea) over the gravel court, round NesCafe and by the shop row. */
const TREES: [number, number, boolean][] = [
  [-218, -6.5, false], [-209.5, -3, false], [-222.5, -1.5, true], [-205, -9, false],
  [-235, -10, true], [-239, -3, false], [-232, -16, false], [-245, -6, false], [-198.5, -5.5, true], [-191, -13, false],
  [-180, 1, false], [-179, 10, true], [-177, -6, false], [-230, 321, false], [-243, 9, true], [-248, 2, false],
  [-238.5, 10, false], [-189.5, -1.5, false], [-186, 6, true], [-160, 6, true], [-166, -1, false], [-196, -16.5, false],
];

// ====================================================================== shared helpers
/** Drop vertices where the outline barely turns (OSM splits long walls into collinear pieces). */
function mergeCollinear(ring: Ring, maxDeg = 6): Ring {
  const out: Ring = [];
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const p = ring[(i - 1 + n) % n], c = ring[i], q = ring[(i + 1) % n];
    const a1 = Math.atan2(c[1] - p[1], c[0] - p[0]), a2 = Math.atan2(q[1] - c[1], q[0] - c[0]);
    let d = Math.abs(a2 - a1);
    if (d > Math.PI) d = 2 * Math.PI - d;
    if (d * 180 / Math.PI > maxDeg) out.push(c);
  }
  return out.length >= 3 ? out : ring;
}

/** Evenly spaced bay positions along an edge. */
function bays(len: number, spacing = 3.0, margin = 1.1): number[] {
  if (len < 2.4) return [];
  const usable = len - margin * 2;
  if (usable < spacing * 0.6) return [len / 2];
  const n = Math.max(1, Math.round(usable / spacing) + 1);
  const step = usable / (n - 1);
  return Array.from({ length: n }, (_, i) => margin + i * step);
}

/** Window with a box chajja above and a sill below. */
function win(bag: GeoBag, kit: KitT, e: Edge, t: number, y: number, w = 1.4, h = 1.4, chajja = true) {
  let [x, z] = kit.onEdge(e, t, 0.02);
  bag.add('glass', kit.box(w, h, 0.06, x, y + h / 2, z, e.rotY));
  [x, z] = kit.onEdge(e, t, 0.1);
  bag.add('band', kit.box(w + 0.2, 0.08, 0.2, x, y - 0.04, z, e.rotY));
  if (chajja) {
    [x, z] = kit.onEdge(e, t, 0.25);
    bag.add('band', kit.box(w + 0.4, 0.1, 0.5, x, y + h + 0.14, z, e.rotY));
  }
}

/** Box placed in an edge's frame: t along the wall, `out` metres in front of it. */
function onWall(bag: GeoBag, kit: KitT, key: Parameters<GeoBag['add']>[0] | string, e: Edge, t: number, out: number, w: number, h: number, d: number, y: number) {
  const [x, z] = kit.onEdge(e, t, out);
  const g = kit.box(w, h, d, x, y, z, e.rotY);
  if (key in kit.PALETTE) bag.add(key as Parameters<GeoBag['add']>[0], g);
  else bag.addColor(key, g);
}

/** Point projected onto an edge → distance along it. */
function tOn(e: Edge, p: Vec2) {
  return (p[0] - e.a[0]) * e.dir[0] + (p[1] - e.a[1]) * e.dir[1];
}

const sq = ([x, z]: Vec2, r: number): Ring => [[x - r, z - r], [x + r, z - r], [x + r, z + r], [x - r, z + r]];
const faceYaw = (n: Vec2) => Math.atan2(n[0], n[1]);

/** Returns a test: is (x, z) at least r metres from every building wall and clear of every path ribbon? */
function clearance(campus: Campus) {
  return (x: number, z: number, r: number) => {
    for (const b of campus.buildings) {
      if (pointInRing(x, z, b.footprint)) return false;
      const f = b.footprint;
      for (let i = 0; i < f.length; i++) if (closestOnSegment(x, z, f[i], f[(i + 1) % f.length]).d2 < r * r) return false;
    }
    for (const p of campus.paths) {
      const lim = (p.width ?? 2.4) / 2 + r;
      for (let i = 0; i + 1 < p.points.length; i++) if (closestOnSegment(x, z, p.points[i], p.points[i + 1]).d2 < lim * lim) return false;
    }
    return true;
  };
}

/** Timber dining table with attached benches on dark A-frames (under the green lean-to); long axis along local x. */
function picnicTable(bag: GeoBag, kit: KitT, x: number, z: number, yaw: number, len = 1.8, top: Parameters<GeoBag['add']>[0] | string = 'wood') {
  const P = (lx: number, lz: number): [number, number] => [x + lx * Math.cos(yaw) + lz * Math.sin(yaw), z - lx * Math.sin(yaw) + lz * Math.cos(yaw)];
  const add = (k: string, g: THREE.BufferGeometry) => (k in kit.PALETTE ? bag.add(k as Parameters<GeoBag['add']>[0], g) : bag.addColor(k, g));
  add(top, kit.box(len, 0.06, 0.75, x, 0.76, z, yaw));
  for (const s of [-1, 1]) {
    const [bx, bz] = P(0, s * 0.62);
    add(top, kit.box(len, 0.05, 0.28, bx, 0.45, bz, yaw));
    for (const e of len > 2 ? [-1, 0, 1] : [-1, 1]) {
      const [fx, fz] = P(e * (len / 2 - 0.22), 0);
      if (s > 0) bag.addColor(FRAME, kit.box(0.06, 0.74, 1.45, fx, 0.37, fz, yaw));
    }
  }
}

/**
 * The open court's furniture: salmon-pink faux-wood concrete — a slatted table between two
 * backed benches, set down loosely, not in rows. Long axis along local x.
 */
const PINK = '#e4b2a5', PINK_D = '#cc988c';
function pinkSet(bag: GeoBag, kit: KitT, x: number, z: number, yaw: number) {
  const P = (lx: number, lz: number): [number, number] => [x + lx * Math.cos(yaw) + lz * Math.sin(yaw), z - lx * Math.sin(yaw) + lz * Math.cos(yaw)];
  const at = (lx: number, lz: number, w: number, h: number, d: number, y: number, c = PINK) => {
    const [px, pz] = P(lx, lz);
    bag.addColor(c, kit.box(w, h, d, px, y, pz, yaw));
  };
  at(0, 0, 1.5, 0.07, 0.62, 0.72);                                  // table top
  for (const s of [-1, 1]) at(s * 0.55, 0, 0.12, 0.7, 0.5, 0.35, PINK_D);
  for (const s of [-1, 1]) {
    const lz = s * 0.85;
    at(0, lz, 1.6, 0.06, 0.4, 0.44);                                // seat slats
    at(0, lz + s * 0.24, 1.6, 0.3, 0.05, 0.75);                     // backrest (two slats read as one)
    for (const e of [-1, 1]) at(e * 0.65, lz + s * 0.05, 0.1, 0.9, 0.5, 0.45, PINK_D); // end frames
  }
}

/** Low-poly tree: tapered trunk + faceted crown (optionally with a pink bougainvillea clump). */
function tree(bag: GeoBag, kit: KitT, x: number, z: number, boug: boolean, s: number) {
  const h = 3.2 * s;
  bag.add('wood', kit.cylinder(0.14 * s, 0.22 * s, h, x, h / 2, z, 6));
  bag.addColor(LEAF, new THREE.IcosahedronGeometry(2.3 * s, 0).scale(1, 0.75, 1).translate(x, h + 1.0 * s, z));
  bag.addColor('#5f8f45', new THREE.IcosahedronGeometry(1.5 * s, 0).scale(1, 0.8, 1).translate(x + 1.1 * s, h + 0.4 * s, z - 0.8 * s));
  if (boug) bag.addColor(BOUG, new THREE.IcosahedronGeometry(1.1 * s, 0).scale(1, 0.8, 1).translate(x - 1.3 * s, h - 0.3 * s, z + 0.6 * s));
}

/** All name boards drawn into ONE canvas texture and merged into ONE mesh (one draw call for every sign). */
function signAtlas(signs: SignSpec[]): THREE.Mesh {
  const W = 1024, GAP = 4;
  const rows = signs.map((s) => Math.round((W * s.h) / s.w));
  const H = rows.reduce((a, r) => a + r + GAP, 0);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  const geos: THREE.BufferGeometry[] = [];
  let y0 = 0;
  signs.forEach((s, i) => {
    const rh = rows[i];
    g.fillStyle = s.bg;
    g.fillRect(0, y0, W, rh);
    g.strokeStyle = s.fg;
    g.lineWidth = Math.max(3, rh * 0.035);
    g.strokeRect(rh * 0.07, y0 + rh * 0.07, W - rh * 0.14, rh * 0.86);
    g.fillStyle = s.fg;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `800 ${rh * (s.sub ? 0.44 : 0.56)}px "DM Sans", system-ui, sans-serif`;
    g.fillText(s.text, W / 2, y0 + rh * (s.sub ? 0.4 : 0.53), W * 0.88);
    if (s.sub) {
      g.font = `600 ${rh * 0.22}px "DM Sans", system-ui, sans-serif`;
      g.fillText(s.sub, W / 2, y0 + rh * 0.77, W * 0.88);
    }
    const geo = new THREE.PlaneGeometry(s.w, s.h);
    const uv = geo.getAttribute('uv');
    const vTop = 1 - y0 / H, vBot = 1 - (y0 + rh) / H;
    for (let k = 0; k < uv.count; k++) uv.setY(k, vBot + uv.getY(k) * (vTop - vBot));
    geo.rotateY(s.yaw).translate(s.pos[0], s.y + s.h / 2, s.pos[1]);
    geos.push(geo);
    y0 += rh + GAP;
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mesh = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshLambertMaterial({ map: tex }));
  mesh.name = 'cafeteria-shops:signs';
  return mesh;
}

/** Sign spec mounted flat on an edge (like kit.mountOnEdge, but baked into the atlas). */
function signOn(kit: KitT, e: Edge, t: number, y: number, out: number, s: Omit<SignSpec, 'pos' | 'y' | 'yaw'>): SignSpec {
  return { ...s, pos: kit.onEdge(e, t, out), y, yaw: faceYaw(e.normal) };
}

// ====================================================================== Cafeteria Building
const PL = 0.3, FH = 3.35, ROOF = PL + FH * 2; // roof at 7.0 m (OSM height 7)

function cafeteria(bag: GeoBag, kit: KitT, props: Props, fp: Ring, out: Out) {
  const B = kit.box;
  const S = mergeCollinear(fp);
  const all = kit.edges(S, 0.5);
  const isFront = (e: Edge) => e.normal[1] < -0.45 && e.mid[1] < 12;
  const entrance = all.find((e) => isFront(e) && Math.hypot(e.mid[0] + 215.6, e.mid[1] - 4.3) < 2.5);
  // The long north-east wall carries the external steel stair at its far (east) end.
  const ne = all.filter((e) => isFront(e) && e.normal[0] > 0.4).sort((a, b) => b.len - a.len)[0];

  // ---------------- masses
  bag.add('concrete', kit.prism(kit.offsetRing(S, -0.15), [], 0, PL));
  bag.add('plaster', kit.prism(fp, [], PL, ROOF - PL));
  bag.add('roof', kit.flat(fp, [], ROOF + 0.02));
  kit.parapet(bag, fp, ROOF, 0.8, 0.22, 'cream');
  for (const e of all) {
    kit.bandAlong(bag, e, PL + FH, 0.2, 0.3, 'band');
    kit.bandAlong(bag, e, ROOF + 0.84, 0.28, 0.1, 'band');
  }
  // corner pilasters on convex corners
  S.forEach((p) => {
    const e1 = all.find((e) => e.b === p), e2 = all.find((e) => e.a === p);
    if (!e1 || !e2) return;
    const mx = e1.normal[0] + e2.normal[0], mz = e1.normal[1] + e2.normal[1];
    if (!pointInRing(p[0] - mx * 0.3, p[1] - mz * 0.3, fp)) return;
    bag.add('band', B(0.45, ROOF + 0.75, 0.45, p[0], (ROOF + 0.75) / 2, p[1], e2.rotY));
  });

  // ---------------- facades
  for (const e of all) {
    const front = isFront(e);
    const isEnt = e === entrance, isNe = e === ne;
    // first floor: dining-hall windows all round
    for (const t of bays(e.len, 3.0, 1.2)) {
      if (isEnt && Math.abs(t - e.len / 2) < 5.4) continue;
      if (isNe && t > e.len - 3.6 && t < e.len - 1.2) continue;
      win(bag, kit, e, t, PL + FH + 0.9, 1.5, 1.5);
    }
    if (front) {
      if (isEnt) {
        // No doors: a double-height open passage straight through
        // the building (dining hall inside), under a cantilevered porch slab on two round columns, with raked fins
        // fanning under the slab ends
        const c = e.len / 2, PH = PL + 4.6;
        onWall(bag, kit, 'dark', e, c, 0.04, 6.6, PH - PL, 0.08, PL + (PH - PL) / 2);
        onWall(bag, kit, 'cream', e, c, 1.9, 10.0, 0.5, 3.8, PH + 0.25);
        onWall(bag, kit, 'band', e, c, 3.75, 10.1, 0.12, 0.1, PH + 0.44);
        for (const sgn of [-1, 1]) {
          const [cx, cz] = kit.onEdge(e, c + sgn * 2.7, 3.0);
          bag.add('cream', kit.cylinder(0.28, 0.3, PH, cx, PH / 2, cz, 10));
          out.colliders.push(sq([cx, cz], 0.3));
          for (let j = 0; j < 6; j++) {
            const [fx, fz] = kit.onEdge(e, c + sgn * (4.4 - j * 0.12), 0.45 + j * 0.6);
            const g = new THREE.BoxGeometry(0.12, 1.5, 0.3).rotateZ(-sgn * (0.25 + j * 0.13)).rotateY(e.rotY).translate(fx, PH - 0.7, fz);
            bag.add('cream', g);
          }
        }
        { const [px, pz] = kit.onEdge(e, c, 1.9); bag.add('concrete', kit.box(10.0, PL, 3.8, px, PL / 2, pz, e.rotY)); } // porch floor
        out.doors.push({ name: 'Cafeteria', pos: kit.onEdge(e, c, 2.5) });
        // The only lettering in the photos is a small white "Cafeteria" plate on a post at the path
        const [sx, sz] = kit.onEdge(e, c + 5.6, 4.6);
        bag.add('metal', kit.cylinder(0.04, 0.04, 2.2, sx, 1.1, sz, 6));
        out.signs.push({ text: 'Cafeteria', w: 1.3, h: 0.32, bg: '#f7f7f2', fg: '#1f2a33', pos: [sx, sz], y: 2.15, yaw: faceYaw(e.normal) });
      } else if (isNe) {
        // Kaka's + Amul keep their deep chajja with the blue-grey fascia (owner photos)
        onWall(bag, kit, 'concrete', e, e.len / 2, 0.55, e.len, 0.15, 1.1, PL + 2.95);
        onWall(bag, kit, FASCIA, e, e.len / 2, 1.1, e.len, 0.5, 0.08, PL + 2.8);
        onWall(bag, kit, FASCIA, e, e.len / 2, 0.04, e.len, 0.55, 0.08, PL + 2.72);
        for (const s of STALLS) if (s.wall === 'e') stall(bag, kit, props, e, s, out);
        for (const t of bays(e.len, 3.0, 1.2)) if (t < 2.2) win(bag, kit, e, t, PL + 0.9, 1.5, 1.4, false);
      } else {
        for (const t of bays(e.len, 3.0, 1.2)) win(bag, kit, e, t, PL + 0.9, 1.5, 1.4, false); // ground-floor dining windows
      }
    } else {
      // kitchen side: high ventilators, ACs
      const ts = bays(e.len, 3.4, 1.2);
      ts.forEach((t, k) => {
        win(bag, kit, e, t, PL + 1.75, 1.1, 0.7, false);
        if (k % 3 === 1 && e.len > 6) { const [x, z] = kit.onEdge(e, t + 1.6, 0.2); props.add('acUnit', x, z, faceYaw(e.normal), 1, PL + FH + 0.3); }
      });
    }
  }
  // rear (kitchen) door where footway 1432594579 meets the south wall
  {
    const rp: Vec2 = [-215.39, 16.64];
    let best: Edge | undefined, bd = Infinity;
    for (const e of all) { const d = closestOnSegment(rp[0], rp[1], e.a, e.b).d2; if (d < bd) { bd = d; best = e; } }
    if (best) {
      const t = Math.min(Math.max(tOn(best, rp), 1.2), best.len - 1.2);
      kit.door(bag, best, t, 1.6, 2.4);
      onWall(bag, kit, 'concrete', best, t, 0.6, 2.4, 0.12, 1.2, PL + 2.6);
      out.doors.push({ name: 'Cafeteria kitchen', pos: kit.onEdge(best, t, 1.5) });
    }
  }

  // ---------------- external steel stair up to the first-floor dining hall
  if (ne) {
    const up: Vec2 = ne.dir, rise = PL + FH, steps = 20, run = 0.3;
    const RW = 1.2, OUT = 0.15 + RW / 2;
    const tBot = ne.len - 3.6 - steps * run; // bottom step; the landing spans [len-3.6, len-1.2]
    const [sx, sz] = kit.onEdge(ne, tBot, OUT);
    kit.stairs(bag, { x: sx, z: sz, up, width: RW, steps, rise: rise / steps, run, key: 'metal' });
    // landing + posts + door
    onWall(bag, kit, 'metal', ne, ne.len - 2.4, OUT, 2.4, 0.18, RW + 0.3, rise - 0.09);
    for (const t of [ne.len - 3.5, ne.len - 1.3]) onWall(bag, kit, 'metal', ne, t, 0.15 + RW + 0.1, 0.1, rise, 0.1, rise / 2);
    onWall(bag, kit, 'dark', ne, ne.len - 2.4, 0.04, 1.1, 2.2, 0.08, rise + 1.1);
    // handrail along the outer side + landing rail
    {
      const L = Math.hypot(steps * run, rise), ang = Math.atan2(rise, steps * run);
      const [hx, hz] = kit.onEdge(ne, tBot + (steps * run) / 2, 0.15 + RW + 0.05);
      const g = new THREE.BoxGeometry(L, 0.05, 0.05).rotateZ(ang).rotateY(ne.rotY).translate(hx, rise / 2 + 0.9, hz);
      bag.add('metal', g);
      onWall(bag, kit, 'metal', ne, ne.len - 2.4, 0.15 + RW + 0.1, 2.4, 0.05, 0.05, rise + 0.95);
      for (let k = 1; k < 4; k++) {
        const tt = tBot + (steps * run * k) / 4;
        onWall(bag, kit, 'metal', ne, tt, 0.15 + RW + 0.05, 0.05, 0.9, 0.05, (rise * k) / 4 + 0.45 + 0.1);
      }
    }
    const a = kit.onEdge(ne, tBot - 0.1, 0.1), b = kit.onEdge(ne, ne.len - 1.1, 0.1);
    const c = kit.onEdge(ne, ne.len - 1.1, 0.15 + RW + 0.15), d = kit.onEdge(ne, tBot - 0.1, 0.15 + RW + 0.15);
    out.colliders.push([a, b, c, d]);
  }

  // ---------------- roof: stair mumty, black tanks, kitchen exhausts, ACs
  kit.stairTower(bag, -215.5, 10.5, ROOF, 3.4, 3.8, 2.7, 0);
  kit.waterTank(bag, -216.3, ROOF + 2.9, 10.5, 0.75, 1.3);
  kit.waterTank(bag, -214.7, ROOF + 2.9, 10.5, 0.75, 1.3);
  kit.waterTank(bag, -229, ROOF, 15, 0.8, 1.4);
  for (const [x, z] of [[-201, 19], [-204, 16.5], [-226.5, 18.5]] as Vec2[]) {
    if (!pointInRing(x, z, fp)) continue;
    bag.add('metal', B(0.9, 1.4, 0.9, x, ROOF + 0.7, z));
    bag.add('metal', B(1.2, 0.12, 1.2, x, ROOF + 1.5, z));
  }
  for (const [x, z] of [[-208, 9], [-221, 9], [-196, 15]] as Vec2[]) if (pointInRing(x, z, fp)) props.add('acUnit', x, z, Math.PI, 1, ROOF + 0.02);
  // a few planters + bins along the counter apron
  for (const [x, z] of [[-228, -1.2], [-200.5, -0.5], [-186, 13]] as Vec2[]) props.add('planter', x, z, 0);
  props.add('dustbin', -223.4, -0.6, 0);
  props.add('dustbin', -207, -0.8, 0);
}

/** One named stall on the Cafeteria front: its serving hatches, a name board on the chajja lip, a label and a door. */
function stall(bag: GeoBag, kit: KitT, props: Props, e: Edge, s: Stall, out: Out) {
  const t1 = Math.min(s.t1, e.len - 0.6), w = t1 - s.t0, mid = (s.t0 + t1) / 2;
  if (w < 1.5) return;
  if (s.kind === 'amul') {
    // owner-02: a door-sized opening in the cream wall, an "Amul" board over a red-and-white fridge, tiled apron
    onWall(bag, kit, 'dark', e, mid, 0.03, 2.0, 2.4, 0.08, PL + 1.2);
    onWall(bag, kit, 'frame', e, mid, 0.07, 2.3, 0.14, 0.12, PL + 2.47);
    onWall(bag, kit, '#d0202a', e, mid - 0.45, 0.35, 0.85, 1.9, 0.55, PL + 0.95);
    onWall(bag, kit, 'glass', e, mid - 0.45, 0.64, 0.7, 1.3, 0.03, PL + 1.15);
    onWall(bag, kit, '#ffffff', e, mid - 0.45, 0.64, 0.75, 0.32, 0.03, PL + 1.98);
    onWall(bag, kit, 'stone', e, mid + 0.55, 0.3, 0.9, 0.95, 0.5, PL + 0.48); // small counter beside the fridge
    onWall(bag, kit, '#b9b2a2', e, mid, 1.2, w, 0.04, 2.2, PL + 0.02);          // grey tiled apron
  } else {
    const n = Math.max(1, Math.round(w / 2.7));
    for (let k = 0; k < n; k++) counter(bag, kit, e, s.t0 + (w * (k + 0.5)) / n, Math.min(2.1, w / n - 0.4));
    if (s.kind === 'kaka') {
      // chai kettle + stack of glasses on the counter, a bench for the regulars
      const [x, z] = kit.onEdge(e, mid - 0.6, 0.3);
      bag.add('metal', kit.cylinder(0.16, 0.2, 0.34, x, PL + 1.21, z, 8));
      const [gx, gz] = kit.onEdge(e, mid + 0.5, 0.3);
      bag.addColor('#d9e4e8', kit.cylinder(0.12, 0.1, 0.22, gx, PL + 1.15, gz, 6));
      const [bx, bz] = kit.onEdge(e, mid, 2.6);
      props.add('bench', bx, bz, faceYaw(e.normal) + Math.PI / 2);
    }
  }
  out.signs.push(signOn(kit, e, mid, PL + 3.02, 1.17, { text: s.text, sub: s.sub, w: Math.min(w - 0.3, 5.2), h: 0.72, bg: s.bg, fg: s.fg }));
  const front = kit.onEdge(e, mid, 2.2);
  out.labels.push({ name: s.name, pos: new THREE.Vector3(front[0], 0, front[1]), height: 4 });
  out.doors.push({ name: s.name, pos: front });
}

/** One food counter: dark serving hatch, stone counter slab, tiled dado, rolled-up shutter box. */
function counter(bag: GeoBag, kit: KitT, e: Edge, t: number, w: number) {
  onWall(bag, kit, 'dark', e, t, 0.03, w, 1.25, 0.08, PL + 1.0 + 0.62);
  onWall(bag, kit, 'stone', e, t, 0.25, w + 0.2, 0.08, 0.5, PL + 1.0);
  onWall(bag, kit, '#d9d3c4', e, t, 0.03, w + 0.2, 0.95, 0.06, PL + 0.5);
  onWall(bag, kit, 'metal', e, t, 0.12, w + 0.1, 0.22, 0.22, PL + 2.42);
}

// ====================================================================== courtyard: canopy + picnic tables
/** Translucent geometry (canopy sheets + fountain water) collected into ONE vertex-coloured mesh. */
interface Trans { pos: number[]; col: number[] }
function triT(tr: Trans, c: THREE.Color, a: number, ...v: number[]) {
  tr.pos.push(...v);
  for (let k = 0; k < v.length / 3; k++) tr.col.push(c.r, c.g, c.b, a);
}
function transMesh(tr: Trans): THREE.Mesh {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tr.pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(tr.col, 4));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
  m.name = 'cafeteria-shops:canopy+water';
  m.receiveShadow = true;
  return m;
}

/**
 * The whole front of the Cafeteria, from the arms out to the OAT, is gravel under trees (owner: "where the green grass
 * is" in the old build). The ring runs into the building's arms on the south side, where the building hides it.
 */
const COURT: Ring = [
  [-251, -10.5], [-241, -15.5], [-229, -21.5], [-216, -17.6], [-204.5, -19.2], [-199, -13], [-193, -8.5], [-184.5, -8.2],
  [-181, -2], [-182.5, 9], [-185.5, 15.5], [-192, 13], [-206, 5], [-224, 5], [-241, 16.5], [-249, 13],
];

function courtyard(bag: GeoBag, kit: KitT, props: Props, clear: (x: number, z: number, r: number) => boolean, out: Out, keepOut: Ring) {
  const B = kit.box;
  // gravel floor of the whole courtyard
  bag.addColor(GRAVEL, kit.flat(COURT, [], 0.05));

  // ---------------- the white sheet shelter on the west side: shallow gable on
  // slim white posts, pale timber tables under it
  const SX = -227.5, SZ = -4.2, LX = 8.4, LZ = 5.2, EAVE = 2.9, RIDGE = 3.35;
  const shelter: Ring = [[SX - LX / 2 - 0.5, SZ - LZ / 2 - 0.5], [SX + LX / 2 + 0.5, SZ - LZ / 2 - 0.5], [SX + LX / 2 + 0.5, SZ + LZ / 2 + 0.5], [SX - LX / 2 - 0.5, SZ + LZ / 2 + 0.5]];
  {
    const slope = Math.atan2(RIDGE - EAVE, LZ / 2), half = Math.hypot(LZ / 2 + 0.3, RIDGE - EAVE);
    for (const s of [-1, 1]) {
      const g = new THREE.BoxGeometry(LX + 0.6, 0.05, half).rotateX(s * slope).translate(SX, (EAVE + RIDGE) / 2 + 0.05, SZ + (s * (LZ / 2 + 0.3)) / 2);
      bag.addColor('#eceae4', g);
    }
    for (const fx of [-0.5, -1 / 6, 1 / 6, 0.5]) for (const s of [-1, 1]) {
      const x = SX + fx * LX, z = SZ + (s * LZ) / 2;
      if (!clear(x, z, 0.1)) continue;
      bag.add('white', kit.cylinder(0.05, 0.05, EAVE, x, EAVE / 2, z, 6));
      out.colliders.push(sq([x, z], 0.1));
    }
    for (const s of [-1, 1]) bag.add('white', B(LX + 0.2, 0.12, 0.08, SX, EAVE - 0.06, SZ + (s * LZ) / 2));
    bag.add('white', B(LX + 0.2, 0.1, 0.1, SX, RIDGE, SZ));
    for (const fx of [-0.3, 0, 0.3]) for (const dz of [-1.2, 1.2]) {
      const x = SX + fx * LX, z = SZ + dz;
      if (clear(x, z, 0.9)) picnicTable(bag, kit, x, z, Math.PI / 2, 1.8, '#a8835c');
    }
  }

  // ---------------- pink concrete bench-and-table sets, loosely scattered over the open gravel
  const fount = (x: number, z: number) => Math.hypot(x - FOUNT[0], z - FOUNT[1]) < 4.6;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const placed: Vec2[] = [];
  for (let z = -13; z <= 1; z += 3.1) {
    for (let x = -246; x <= -187; x += 3.4) {
      const px = x + (rnd() - 0.5) * 1.4, pz = z + (rnd() - 0.5) * 1.2, yaw = (rnd() - 0.5) * 0.9 + (rnd() < 0.3 ? Math.PI / 2 : 0);
      if (!pointInRing(px, pz, COURT) || pointInRing(px, pz, keepOut) || pointInRing(px, pz, shelter) || fount(px, pz)) continue;
      if (placed.some(([qx, qz]) => Math.hypot(qx - px, qz - pz) < 2.9) || TREES.some(([tx, tz]) => Math.hypot(tx - px, tz - pz) < 1.4)) continue;
      if (!clear(px, pz, 1.3)) continue;
      pinkSet(bag, kit, px, pz, yaw);
      placed.push([px, pz]);
    }
  }
  // lamp posts, bins (green + blue pair at the counters, as in the photo) and a cycle line
  for (const [x, z] of [[-231, -9], [-200, -9]] as Vec2[]) if (clear(x, z, 0.3)) props.add('lampPost', x, z, 0);
  props.add('dustbin', -214.5, -12.5, 0);
  props.add('dustbin', -213.7, -12.5, 0);
  for (let k = 0; k < 5; k++) { const x = -233, z = -2 + k * 0.7; if (clear(x, z, 0.2)) props.add('parkedCycle', x, z, Math.PI / 2 + (k % 2) * 0.08); }
}

// ====================================================================== the four stalls under the OAT berm
/**
 * Same bowl maths as sac-oat.ts oatBowl(): focus F = 6 m in front of SAC1's stage edge, berm from radius RP (28.4 m, at
 * the top promenade, 5.04 m up) down to RB (mean radius of the OAT outline's far points, ~37 m) at the ground.
 *
 * The stall fronts are a flat-roofed counter band with a dark green fascia, a cream dado with yellow stripes and glazed
 * hatches; above them a curved cream wall rises to the promenade with
 * a pipe railing on top (no grass shows). The western half of the front carries a flat green translucent lean-to on
 * white posts, filled with long brown timber tables. Returns the canopy's footprint so trees keep out of it.
 */
const STALL_GREEN = '#2e463b';
function oatStalls(bag: GeoBag, kit: KitT, fpSac: Ring, fpOat: Ring, out: Out, trans: Trans, clear: (x: number, z: number, r: number) => boolean): Ring {
  const oc: Vec2 = fpOat.reduce<Vec2>((s, p) => [s[0] + p[0] / fpOat.length, s[1] + p[1] / fpOat.length], [0, 0]);
  let se: Edge | undefined, best = Infinity;
  for (const e of kit.edges(fpSac)) {
    if (e.len < 14 || e.len > 19) continue;
    const d = Math.hypot(e.mid[0] - oc[0], e.mid[1] - oc[1]);
    if (d < best) { best = d; se = e; }
  }
  if (!se) return [];
  const N = se.normal, F: Vec2 = [se.mid[0] + N[0] * 6, se.mid[1] + N[1] * 6], th0 = Math.atan2(N[0], N[1]);
  let rS = 0, rN = 0;
  for (const p of fpOat) { const r = Math.hypot(p[0] - F[0], p[1] - F[1]); if (r > 30) { rS += r; rN++; } }
  const RB = rN ? rS / rN : 37, RP = 28.4, YT = 12 * 0.42;
  const H = 3.4, RF = RB + 0.3, RW = RF - 0.5; // RW: the cream upper wall, set back behind the chajja
  const RIN = RP - 0.3;                         // the block fills the berm right up to the promenade
  const P = (r: number, th: number): Vec2 => [F[0] + Math.sin(th) * r, F[1] + Math.cos(th) * r];
  const B = kit.box;
  // the stalls face the canopy, between the footways that reach the OAT's corners
  const ths = STALLS.filter((s) => s.wall === 'oat');
  const TA = th0 - 0.18, TB = th0 + 0.38, n = ths.length, SEG = 4 * n;
  const thAt = (k: number) => TA + ((TB - TA) * k) / SEG;
  const arc = (r: number, k0: number, k1: number): Ring => { const o: Ring = []; for (let k = k0; k <= k1; k++) o.push(P(r, thAt(k))); return o; };
  const band = (r0: number, r1: number, k0 = 0, k1 = SEG): Ring => [...arc(r1, k0, k1), ...arc(r0, k0, k1).reverse()];
  const chord = (r: number, k: number, key: Parameters<GeoBag['add']>[0] | string, h: number, d: number, y: number) => {
    const a = P(r, thAt(k)), b = P(r, thAt(k + 1)), len = Math.hypot(b[0] - a[0], b[1] - a[1]) + 0.04;
    const g = B(len, h, d, (a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2, kit.yawAlong(a, b));
    if (key in kit.PALETTE) bag.add(key as Parameters<GeoBag['add']>[0], g); else bag.addColor(key, g);
  };

  // upper block: promenade-level top (paved, like the promenade), cream wall facing the court with a stained foot
  bag.add('paver', kit.flat(band(RIN, RW), [], YT + 0.01));
  for (let k = 0; k < SEG; k++) {
    chord(RW, k, 'cream', YT - H + 0.05, 0.3, (YT + H) / 2);
    chord(RW + 0.16, k, '#b9b29f', 0.35, 0.04, H + 0.17);
    chord(RW, k, 'cream', 0.25, 0.4, YT + 0.12);       // coping
    chord(RW, k, 'metal', 0.06, 0.06, YT + 1.05);      // pipe railing
    chord(RW, k, 'metal', 0.04, 0.04, YT + 0.65);
    const [px, pz] = P(RW, thAt(k));
    bag.add('metal', B(0.06, 0.85, 0.06, px, YT + 0.67, pz));
  }
  // flat stall roof slab (out to the chajja lip) + end walls
  bag.add('concrete', kit.prism(band(RW - 0.1, RF + 1.15), [], H - 0.05, 0.22));
  for (const th of [TA, TB]) {
    const a = P(RIN, th), b = P(RW, th), L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    bag.add('cream', B(L, YT, 0.3, (a[0] + b[0]) / 2, YT / 2, (a[1] + b[1]) / 2, kit.yawAlong(a, b)));
    const c = P(RF, th);
    bag.add('cream', B(RF - RW, H, 0.3, (b[0] + c[0]) / 2, H / 2, (b[1] + c[1]) / 2, kit.yawAlong(b, c)));
  }
  // one flat front per stall (chord of the arc): glazed hatches over a cream dado, yellow stripes, green fascia, a board
  ths.forEach((s, i) => {
    const a = P(RF, thAt(4 * i)), b = P(RF, thAt(4 * i + 4));
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), dir: Vec2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const mid: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let normal: Vec2 = [dir[1], -dir[0]];
    if (normal[0] * (mid[0] - F[0]) + normal[1] * (mid[1] - F[1]) < 0) normal = [-normal[0], -normal[1]];
    const e: Edge = { a, b, len, dir, normal, rotY: kit.yawAlong(a, b), mid };
    onWall(bag, kit, 'plaster', e, len / 2, -0.2, len + 0.1, H, 0.4, H / 2);
    onWall(bag, kit, 'concrete', e, len / 2, 0, len + 0.1, PL, 0.6, PL / 2);
    onWall(bag, kit, '#efe4c4', e, len / 2, 0.03, len, 1.05, 0.08, PL + 0.52);   // cream dado
    const nh = 3, hw = len / nh;
    for (let k = 0; k < nh; k++) {
      const t = hw * (k + 0.5);
      onWall(bag, kit, 'dark', e, t, 0.03, hw - 0.35, 1.25, 0.08, PL + 1.75);
      onWall(bag, kit, 'glass', e, t, 0.07, hw - 0.35, 1.25, 0.03, PL + 1.75);
      onWall(bag, kit, 'stone', e, t, 0.22, hw - 0.2, 0.07, 0.42, PL + 1.08);
      onWall(bag, kit, 'yellow', e, hw * k, 0.06, 0.14, 1.05, 0.04, PL + 0.52); // yellow stripe at each mullion
      onWall(bag, kit, STALL_GREEN, e, hw * k, 0.06, 0.12, 1.3, 0.1, PL + 1.75);
    }
    onWall(bag, kit, STALL_GREEN, e, len / 2, 0.55, len, 0.18, 1.1, PL + 2.6);    // soffit
    onWall(bag, kit, STALL_GREEN, e, len / 2, 1.1, len, 0.55, 0.1, PL + 2.8);     // fascia
    if (i > 0) onWall(bag, kit, STALL_GREEN, e, 0, 0.05, 0.25, H, 0.2, H / 2);    // post between stalls
    out.signs.push(signOn(kit, e, len / 2, PL + 2.72, 1.24, { text: s.text, sub: s.sub, w: Math.min(len - 0.6, 4.6), h: 0.72, bg: s.bg, fg: s.fg }));
    const front = kit.onEdge(e, len / 2, 2.0);
    out.labels.push({ name: s.name, pos: new THREE.Vector3(front[0], 0, front[1]), height: 4 });
    out.doors.push({ name: s.name, pos: front });
  });
  out.colliders.push(band(RIN, RF));

  // ---------------- the green lean-to over the western half (Non-Veg + Shinestar), long timber tables under it
  const K1 = SEG / 2, R0 = RF + 1.1, R1 = RF + 7.5, Y0 = H + 0.05, Y1 = H - 0.35;
  const green = new THREE.Color('#5fae8c');
  for (let k = 0; k < K1; k++) {
    const a0 = P(R0, thAt(k)), b0 = P(R0, thAt(k + 1)), a1 = P(R1, thAt(k)), b1 = P(R1, thAt(k + 1));
    triT(trans, green, 0.6, a0[0], Y0, a0[1], b0[0], Y0, b0[1], b1[0], Y1, b1[1], a0[0], Y0, a0[1], b1[0], Y1, b1[1], a1[0], Y1, a1[1]);
    chord(R1, k, '#3f6f5a', 0.16, 0.12, Y1 - 0.05);   // outer gutter beam
  }
  for (const f of [0.33, 0.66]) for (let k = 0; k < K1; k++) chord(R0 + (R1 - R0) * f, k, 'white', 0.07, 0.07, Y0 + (Y1 - Y0) * f - 0.08);
  for (let k = 0; k <= K1; k += 2) {
    const th = thAt(k), [ox, oz] = P(R1, th), [ix, iz] = P(R0, th), L = R1 - R0;
    const g = new THREE.BoxGeometry(0.1, 0.2, Math.hypot(L, Y0 - Y1)).rotateX(Math.atan2(Y0 - Y1, L)).rotateY(th).translate((ox + ix) / 2, (Y0 + Y1) / 2 - 0.12, (oz + iz) / 2);
    bag.add('white', g);
    if (!clear(ox, oz, 0.1)) continue;
    bag.add('white', kit.cylinder(0.07, 0.07, Y1, ox, Y1 / 2, oz, 6));
    bag.add('concrete', B(0.5, 0.3, 0.5, ox, 0.15, oz));
    out.colliders.push(sq([ox, oz], 0.12));
  }
  // separate long tables square to the counters, one per two arc segments (~2.6 m apart)
  for (let k = 1; k < K1; k += 2) {
    const th = thAt(k), [x, z] = P(RF + 4.4, th);
    if (clear(x, z, 0.9)) picnicTable(bag, kit, x, z, th + Math.PI / 2, 2.6);
  }
  return band(R0 - 1.2, R1 + 1.0, 0, K1);
}

// ====================================================================== courtyard fountain
/**
 * owner-04 + food-court-banner: a kidney-shaped pond with a low stone rim, a short spiked railing, brown pebbles, a
 * curtain of jets round the edge and a ring of hedges, east of the canopy (canopy behind it, steel stair to the left).
 */
const FOUNT: Vec2 = [-194.5, -1.0];
function fountain(bag: GeoBag, kit: KitT, clear: (x: number, z: number, r: number) => boolean, out: Out, trans: Trans) {
  const N = 28, RX = 2.8, RZ = 1.9;
  const ring = (s: number): Ring => Array.from({ length: N }, (_, i) => {
    const a = (i / N) * Math.PI * 2, r = s * (1 + 0.1 * Math.sin(2 * a + 0.6) - 0.08 * Math.cos(a));
    return [FOUNT[0] + Math.cos(a) * RX * r, FOUNT[1] + Math.sin(a) * RZ * r] as Vec2;
  });
  const rim = ring(1), inner = ring(0.9);
  bag.addColor('#8f7a62', kit.flat(ring(1.28), [ring(1.0)], 0.07));          // brown pebble border
  bag.add('stone', kit.prism(rim, [inner], 0, 0.38));                        // stone rim
  bag.addColor('#4f88aa', kit.flat(inner, [], 0.26));                         // water
  // short spiked railing just inside the rim's outer edge
  const rail = ring(1.03);
  for (let i = 0; i < N; i++) {
    const [ax, az] = rail[i], [bx, bz] = rail[(i + 1) % N];
    for (const f of [0, 0.5]) bag.addColor('#3a3f44', kit.box(0.04, 0.5, 0.04, ax + (bx - ax) * f, 0.63, az + (bz - az) * f));
    const L = Math.hypot(bx - ax, bz - az);
    bag.addColor('#3a3f44', kit.box(L, 0.04, 0.04, (ax + bx) / 2, 0.78, (az + bz) / 2, kit.yawAlong([ax, az], [bx, bz])));
  }
  // water curtain: jets rising off the inner edge (a translucent curved wall) + a central plume
  const water = new THREE.Color('#e4f1f7'), jets = ring(0.82);
  for (let i = 0; i < N; i++) {
    const [ax, az] = jets[i], [bx, bz] = jets[(i + 1) % N];
    const ha = 3.0 + 0.5 * Math.sin(i * 1.7), hb = 3.0 + 0.5 * Math.sin((i + 1) * 1.7);
    triT(trans, water, 0.4, ax, 0.26, az, bx, 0.26, bz, bx, hb, bz, ax, 0.26, az, bx, hb, bz, ax, ha, az);
  }
  for (const yaw of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
    const dx = Math.cos(yaw) * 0.5, dz = Math.sin(yaw) * 0.5, [cx, cz] = FOUNT;
    triT(trans, water, 0.5, cx - dx, 0.26, cz - dz, cx + dx, 0.26, cz + dz, cx, 4.2, cz);
  }
  // hedge ring (ground cover in the photo), dropped where a footway passes
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2, x = FOUNT[0] + Math.cos(a) * RX * 1.5, z = FOUNT[1] + Math.sin(a) * RZ * 1.55;
    if (!clear(x, z, 0.5)) continue;
    bag.addColor(i % 2 ? '#5c9a3c' : '#4f8a34', new THREE.IcosahedronGeometry(0.75, 0).scale(1.2, 0.55, 1.2).translate(x, 0.3, z));
  }
  out.colliders.push(ring(1.05));
}

// ====================================================================== NesCafe kiosk
/**
 * owner-03: a kiosk under a wide hipped corrugated-metal roof with a white soffit, a warm wood-panelled front with a
 * big glass counter stacked with snack packets, a round "NESCAFÉ freshly brewed coffee" board, the "NESCAFÉ" letters
 * standing on the front slope of the roof under a black bar, a white plinth and gravel all round, under trees.
 */
function nescafe(bag: GeoBag, kit: KitT, props: Props, fp: Ring, out: Out) {
  const pl = 0.25, wallTop = 3.05, EAVE = 3.2, PEAK = 4.35;
  const all = kit.edges(fp, 1);
  const north = all.reduce((a, e) => (e.normal[1] < a.normal[1] ? e : a));
  const east = all.reduce((a, e) => (e.normal[0] > a.normal[0] ? e : a));
  bag.addColor(GRAVEL, kit.flat(kit.offsetRing(fp, -9.5), [], 0.05));       // gravel round the kiosk and its seating
  bag.add('white', kit.prism(kit.offsetRing(fp, -0.15), [], 0, pl));        // white plinth
  bag.addColor('#8a5a36', kit.prism(fp, [], pl, wallTop - pl));             // wood-panelled walls
  for (const e of all) for (let t = 0.6; t < e.len; t += 0.6) onWall(bag, kit, '#6e4428', e, t, 0.02, 0.04, wallTop - pl - 0.1, 0.03, (wallTop + pl) / 2);

  // hipped roof: white soffit slab, sloping metal sheets, corrugation ribs, ridge cap
  const eave = kit.offsetRing(fp, -1.5), topR = kit.offsetRing(fp, 2.4);
  bag.add('white', kit.prism(eave, [], wallTop, EAVE - wallTop));
  const sheet: number[] = [], ribs: number[] = [];
  for (let i = 0; i < eave.length; i++) {
    const j = (i + 1) % eave.length, a = eave[i], b = eave[j], c = topR[j], d = topR[i];
    sheet.push(a[0], EAVE, a[1], c[0], PEAK, c[1], b[0], EAVE, b[1], a[0], EAVE, a[1], d[0], PEAK, d[1], c[0], PEAK, c[1]);
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, w = 0.035;
    for (let f = 0.45 / L; f < 1; f += 0.45 / L) {
      const p0: Vec2 = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], p1: Vec2 = [d[0] + (c[0] - d[0]) * f, d[1] + (c[1] - d[1]) * f];
      ribs.push(p0[0] - ux * w, EAVE + 0.03, p0[1] - uz * w, p1[0] + ux * w, PEAK + 0.03, p1[1] + uz * w, p0[0] + ux * w, EAVE + 0.03, p0[1] + uz * w,
        p0[0] - ux * w, EAVE + 0.03, p0[1] - uz * w, p1[0] - ux * w, PEAK + 0.03, p1[1] - uz * w, p1[0] + ux * w, PEAK + 0.03, p1[1] + uz * w);
    }
  }
  const upward = (arr: number[]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    g.computeVertexNormals();
    if (g.getAttribute('normal').getY(0) < 0) { g.index = null; for (let k = 0; k < arr.length; k += 9) for (let m = 0; m < 3; m++) [arr[k + 3 + m], arr[k + 6 + m]] = [arr[k + 6 + m], arr[k + 3 + m]]; g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); g.computeVertexNormals(); }
    return g;
  };
  bag.addColor('#b4b8bc', upward(sheet));
  bag.addColor('#9a9ea3', upward(ribs));
  bag.addColor('#b4b8bc', kit.flat(topR, [], PEAK));

  // north: big glass counter full of snack packets, wood counter, the round coffee board
  const t = north.len / 2;
  onWall(bag, kit, '#f2efe6', north, t + 0.6, 0.03, 4.6, 1.7, 0.05, pl + 1.95);   // lit interior
  for (const [y, c] of [[pl + 1.45, '#e3b437'], [pl + 1.85, '#d8572a'], [pl + 2.25, '#e3b437']] as [number, string][]) {
    onWall(bag, kit, c, north, t + 0.6, 0.09, 4.3, 0.28, 0.08, y);                   // rows of snack packets
  }
  for (const s of [-1, 1]) onWall(bag, kit, 'dark', north, t + 0.6 + s * 2.4, 0.12, 0.08, 1.8, 0.1, pl + 1.95); // window frame
  onWall(bag, kit, 'dark', north, t + 0.6, 0.12, 4.9, 0.08, 0.1, pl + 2.85);
  onWall(bag, kit, '#5a3820', north, t + 0.6, 0.22, 4.9, 1.0, 0.3, pl + 0.5);       // counter front
  onWall(bag, kit, 'stone', north, t + 0.6, 0.3, 5.0, 0.06, 0.5, pl + 1.03);
  out.signs.push(signOn(kit, north, t - 2.75, pl + 1.45, 0.06, { text: 'NESCAFÉ', sub: 'freshly brewed coffee', w: 1.25, h: 0.9, bg: '#3a2418', fg: '#ffffff' }));
  // "NESCAFÉ" letters on the front roof slope, under a black bar on two posts
  out.signs.push(signOn(kit, north, t, EAVE + 0.12, 0.55, { text: 'NESCAFÉ', w: 4.4, h: 0.72, bg: '#2b2b2b', fg: '#ffffff' }));
  onWall(bag, kit, 'dark', north, t, 0.5, 4.8, 0.1, 0.12, EAVE + 1.0);
  for (const s of [-1, 1]) onWall(bag, kit, 'dark', north, t + s * 2.2, 0.45, 0.07, 1.0, 0.07, EAVE + 0.5);
  out.doors.push({ name: 'NesCafe counter', pos: kit.onEdge(north, t, 2.4) });
  kit.door(bag, east, east.len / 2, 1.0, 2.2);                                // service door on the east
  { const [x, z] = kit.onEdge(east, 2.2, 0.2); props.add('acUnit', x, z, faceYaw(east.normal), 1, 2.2); }

  // seating out front: picnic tables, a bench, bins, a lamp, bikes
  const along = (tt: number, o: number) => kit.onEdge(north, tt, o);
  for (const [tt, o] of [[2.5, 4.6], [6.8, 4.6], [2.5, 7.8], [6.8, 7.8]] as [number, number][]) { const [x, z] = along(tt, o); picnicTable(bag, kit, x, z, north.rotY); }
  { const [x, z] = along(9.6, 2.4); props.add('dustbin', x, z, 0); }
  { const [x, z] = along(-1.2, 3.0); props.add('lampPost', x, z, 0); }
  { const [x, z] = along(-1.4, 6.0); props.add('bench', x, z, -Math.PI / 2 + north.rotY); }
  for (const k of [0, 1, 2]) { const [x, z] = along(-1.7, 9 + k * 0.8); props.add('parkedBike', x, z, Math.PI / 2 + north.rotY); }
}

// ====================================================================== DAU General Clinic
function clinic(bag: GeoBag, kit: KitT, props: Props, fp: Ring, out: Out) {
  const B = kit.box, pl = 0.45, top = 3.6;
  const S = mergeCollinear(fp, 8);
  const all = kit.edges(S, 1);
  const front = all.reduce((a, e) => (e.normal[1] > a.normal[1] ? e : a)); // faces the service road (south)
  const t0 = Math.min(Math.max(tOn(front, [-202.2, 36.3]), 2.6), front.len - 2.6);
  bag.add('concrete', kit.prism(kit.offsetRing(S, -0.12), [], 0, pl));
  bag.add('white', kit.prism(fp, [], pl, top - pl));
  bag.add('roof', kit.flat(fp, [], top + 0.02));
  kit.parapet(bag, fp, top, 0.4, 0.2, 'white');
  for (const e of all) {
    kit.bandAlong(bag, e, top - 0.15, 0.1, 0.3, 'band');
    bag.addColor('#2f7a4f', kit.box(e.len, 0.18, 0.04, ...at3(kit.onEdge(e, e.len / 2, 0.03), pl + 2.75), e.rotY)); // green stripe
  }
  for (const e of all) for (const t of bays(e.len, 2.8, 1.2)) {
    if (e === front && Math.abs(t - t0) < 2.0) continue;
    win(bag, kit, e, t, pl + 0.95, 1.2, 1.2);
  }
  // porch: slab, 3 steps, glazed double door, canopy, ramp
  const [nx, nz] = front.normal;
  bag.add('stone', B(3.2, pl, 1.6, ...at3(kit.onEdge(front, t0, 0.8), pl / 2), front.rotY));
  { const [x, z] = kit.onEdge(front, t0, 2.5); kit.stairs(bag, { x, z, up: [-nx, -nz], width: 2.4, steps: 3, rise: pl / 3, run: 0.3, key: 'stone' }); }
  onWall(bag, kit, 'dark', front, t0, 0.04, 1.6, 2.3, 0.08, pl + 1.15);
  onWall(bag, kit, 'glass', front, t0, 0.07, 1.4, 1.2, 0.04, pl + 1.4);
  onWall(bag, kit, 'concrete', front, t0, 0.9, 3.4, 0.15, 1.8, pl + 2.55);
  // green cross on the wall beside the door
  for (const [w, h] of [[0.7, 0.22], [0.22, 0.7]]) bag.addColor('#2fa05a', kit.box(w, h, 0.05, ...at3(kit.onEdge(front, t0 - 1.75, 0.05), pl + 2.0), front.rotY));
  {
    const side = front.len - t0 > t0 ? 1 : -1;
    const RL = 4.5, tLow = t0 + side * (1.6 + RL);
    const [rx, rz] = kit.onEdge(front, tLow, 0.75);
    kit.ramp(bag, { x: rx, z: rz, up: [-side * front.dir[0], -side * front.dir[1]], width: 1.2, length: RL, rise: pl, key: 'stone' });
    onWall(bag, kit, 'metal', front, tLow - side * RL / 2, 1.38, RL, 0.05, 0.05, pl / 2 + 0.9);
  }
  out.signs.push(signOn(kit, front, t0, pl + 2.65, 1.82, { text: 'DAU General Clinic', w: 3.4, h: 0.5, bg: '#ffffff', fg: '#1d6b3f' }));
  out.doors.push({ name: 'DAU General Clinic', pos: kit.onEdge(front, t0, 3.4) });
  kit.waterTank(bag, -203.5, top, 29, 0.7, 1.2);
  const back = all.reduce((a, e) => (e.normal[1] < a.normal[1] ? e : a));
  { const [x, z] = kit.onEdge(back, back.len / 2, 0.2); props.add('acUnit', x, z, faceYaw(back.normal), 1, 2.0); }
  for (const s of [-1, 1]) { const [x, z] = kit.onEdge(front, t0 + s * 1.9, 2.0); props.add('planter', x, z, 0); }
  { const [x, z] = kit.onEdge(front, t0 - 3.2, 1.3); props.add('bench', x, z, faceYaw(front.normal)); }
}

// ====================================================================== shop row by the south wall
function shopRow(bag: GeoBag, kit: KitT, props: Props, row: { fp: Ring; fronts: Front[] }[], out: Out) {
  const pl = 0.3, top = 3.5;
  // shared paved forecourt in front of the row
  bag.add('paver', kit.flat([[-227, 312], [-194, 312], [-194, 320.5], [-227, 320.5]], [], 0.06));
  bag.add('kerb', kit.flat([[-227.3, 311.7], [-193.7, 311.7], [-193.7, 312], [-227.3, 312]], [], 0.08));
  for (const { fp, fronts } of row) {
    const all = kit.edges(fp, 1);
    const north = all.reduce((a, e) => (e.normal[1] < a.normal[1] ? e : a));
    bag.add('concrete', kit.prism(kit.offsetRing(fp, -0.1), [], 0, pl));
    bag.add('plaster', kit.prism(fp, [], pl, top - pl));
    bag.add('roof', kit.flat(fp, [], top + 0.02));
    kit.parapet(bag, fp, top, 0.5, 0.18, 'cream');
    for (const e of all) kit.bandAlong(bag, e, top + 0.52, 0.24, 0.08, 'band');
    for (const e of all) if (e !== north && e.normal[1] > 0.5) for (const t of bays(e.len, 3, 1.5)) win(bag, kit, e, t, pl + 1.7, 0.9, 0.6, false);

    if (!fronts.length) {
      // shuttered: one rolled-down shutter across the front, a plain cream fascia
      onWall(bag, kit, 'metal', north, north.len / 2, 0.05, north.len - 1.2, 2.4, 0.08, pl + 1.2);
      for (let y = pl + 0.25; y < pl + 2.4; y += 0.3) onWall(bag, kit, '#6d7378', north, north.len / 2, 0.1, north.len - 1.25, 0.03, 0.02, y);
      onWall(bag, kit, 'metal', north, north.len / 2, 0.14, north.len - 1.1, 0.26, 0.26, pl + 2.5);
    }
    const W = north.len / Math.max(1, fronts.length);
    fronts.forEach((f, i) => {
      const t = W * (i + 0.5), ow = W - 0.8;
      onWall(bag, kit, 'dark', north, t, 0.03, ow, 2.35, 0.08, pl + 1.18);              // open shutter
      onWall(bag, kit, 'metal', north, t, 0.14, ow + 0.1, 0.26, 0.26, pl + 2.5);         // rolled shutter box
      onWall(bag, kit, f.awn, north, t, 0.32, ow, 0.92, 0.5, pl + 0.46);                 // counter front
      onWall(bag, kit, 'stone', north, t, 0.32, ow + 0.1, 0.06, 0.6, pl + 0.95);         // counter top
      onWall(bag, kit, 'glass', north, t - ow * 0.2, 0.36, ow * 0.45, 0.4, 0.42, pl + 1.18); // display case
      onWall(bag, kit, f.awn, north, t, 0.75, W - 0.15, 0.06, 1.5, 2.95);                 // sheet awning
      onWall(bag, kit, f.awn, north, t, 1.5, W - 0.15, 0.22, 0.04, 2.84);                 // awning lip
      if (i > 0) onWall(bag, kit, 'band', north, W * i, 0.1, 0.3, top - pl, 0.2, pl + (top - pl) / 2); // divider pilaster
      out.signs.push(signOn(kit, north, t, 3.08, 0.12, { text: f.text, sub: f.sub, w: W - 0.35, h: 0.82, bg: f.bg, fg: f.fg }));
      const front = kit.onEdge(north, t, 2.2);
      out.labels.push({ name: f.name, pos: new THREE.Vector3(front[0], 0, front[1]), height: 4 });
      out.doors.push({ name: f.name, pos: front });
      { const [x, z] = kit.onEdge(north, t + ow / 2 - 0.2, 0.9); props.add('dustbin', x, z, 0); }
    });
    { const [x, z] = kit.onEdge(all.reduce((a, e) => (e.normal[1] > a.normal[1] ? e : a)), 1.5, 0.2); props.add('acUnit', x, z, 0, 1, 2.2); }
  }
  // seating and parking on the forecourt
  for (const x of [-221, -213.5, -203.5]) picnicTable(bag, kit, x, 314.6, 0);
  for (const x of [-225.5, -198]) props.add('bench', x, 313.2, Math.PI);
  props.add('lampPost', -217.5, 312.8, 0);
  props.add('lampPost', -196, 312.8, 0);
  props.add('cycleStand', -230.5, 316, Math.PI / 2);
  [-1, -0.33, 0.33, 1].forEach((o, k) => props.add('parkedCycle', -230.5, 316 + o, Math.PI / 2 + (k - 1.5) * 0.05));
  for (const x of [-191.5, -190.5]) props.add('parkedBike', x, 316, 0.1);
}

function at3([x, z]: Vec2, y: number): [number, number, number] {
  return [x, y, z];
}
