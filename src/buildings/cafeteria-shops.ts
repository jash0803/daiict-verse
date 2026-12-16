/**
 * Cafeteria, NesCafe, DAU General Clinic and the shop row (item #10).
 *
 * OSM: Cafeteria Building w398143926 (814 m², height 7 → 2 storeys), NesCafe w1432594581 (97 m², 4 m), DAU General Clinic
 * w1432594588 (91 m², 4 m), and the three unnamed 4 m shops w1416058000 / w1416057999 / w1416057998 that stand in a row
 * by the south perimeter wall, south of the hostels. (w1374932457, the 4th "4 m shop" in the brief, is the hut at the
 * Main Gate and is already claimed and built by main-gate.ts, so it is left alone here.)
 *
 * What the photos show (refs/buildings/cafeteria-shops/web): the Cafeteria's food counters open onto a gravel courtyard on its
 * north side, between the building and the OAT. The courtyard is roofed by a big green translucent sheet canopy on steel
 * columns and trusses, and filled with timber picnic tables with attached benches and maroon frames. The counters have a
 * dark blue-grey fascia over them; there's an external steel stair up to the first floor. Trees (with bougainvillea)
 * shade the gravel around the canopy.
 *
 * The plan is a chevron: a flat middle (with a recessed entrance) and two arms angled back south-west and south-east.
 * Counters line every north-facing wall; the kitchen side (south) has high ventilators, a rear door, ACs and exhausts.
 *
 * Shop row (which shop is in which OSM box is a guess, see NOTES): west box = K++ and Laxmi Bakery, middle = Juice Centre,
 * east box = Kaka's Shop and Amul Parlour. Each front has a counter, glass display, raised shutter, coloured awning and
 * a name board. The shop labels this module returns are picked up by src/systems/shops.ts (it matches /kaka/, /amul/,
 * /juice/, /laxmi/, /k\+\+/), so the in-game shops sit at these counters.
 *
 * Draw calls: 1 merged solid + 1 glass + 1 translucent canopy roof + 1 sign atlas (all 8 boards in one texture) = 4.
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

const FASCIA = '#3a5570';   // blue-grey counter fascia (photo naac-cafeteria-seating-2)
const FRAME = '#7a2e3a';    // maroon picnic-table frames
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
  { id: 'w1416057998', fronts: [
    { name: "Kaka's Shop", text: "Kaka's Shop", sub: 'Chai · Maggi · Bun maska', bg: '#8b2f1e', fg: '#fff4dc', awn: '#c2452f' },
    { name: 'Amul Parlour', text: 'AMUL', sub: 'Ice cream · Lassi · Milk', bg: '#ffffff', fg: '#d0202a', awn: '#d0202a' },
  ] },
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
    const canopyRoof = courtyard(bag, kit, props, clear, out);
    nescafe(bag, kit, props, building(NES).footprint, out);
    clinic(bag, kit, props, building(CLINIC).footprint, out);
    shopRow(bag, kit, props, ROW.map((r) => ({ fp: building(r.id).footprint, fronts: r.fronts })), out);
    // Shade trees (with a little bougainvillea) on the gravel around the courtyard and by the shop row.
    const trees: [number, number, boolean][] = [
      [-235, -10, true], [-239, -3, false], [-232, -16, false], [-245, -6, false], [-195.5, -2.5, true], [-191, -13, false],
      [-180, 1, false], [-179, 10, true], [-177, -6, false], [-230, 321, false],
    ];
    for (const [x, z, b] of trees) if (clear(x, z, 1.6)) tree(bag, kit, x, z, b, 0.85 + ((x * 7 + z * 3) % 5 + 5) % 5 * 0.06);

    const group = bag.toGroup('cafeteria-shops');
    const blockers = [...group.children];
    group.add(canopyRoof);
    group.add(signAtlas(out.signs));
    out.colliders.unshift(cafeFp, building(NES).footprint, building(CLINIC).footprint, ...ROW.map((r) => building(r.id).footprint));
    return { group, colliders: out.colliders, cameraBlockers: blockers, labels: out.labels, doors: out.doors };
  },
};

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

/** Timber picnic table with attached benches on maroon A-frames; long axis along local x, rotated by yaw. */
function picnicTable(bag: GeoBag, kit: KitT, x: number, z: number, yaw: number) {
  const P = (lx: number, lz: number): [number, number] => [x + lx * Math.cos(yaw) + lz * Math.sin(yaw), z - lx * Math.sin(yaw) + lz * Math.cos(yaw)];
  bag.add('wood', kit.box(1.8, 0.06, 0.75, x, 0.76, z, yaw));
  for (const s of [-1, 1]) {
    const [bx, bz] = P(0, s * 0.62);
    bag.add('wood', kit.box(1.8, 0.05, 0.28, bx, 0.45, bz, yaw));
    const [fx, fz] = P(s * 0.68, 0);
    bag.addColor(FRAME, kit.box(0.06, 0.74, 1.45, fx, 0.37, fz, yaw));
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
  const stairT0 = ne ? ne.len - 10.2 : Infinity; // stair zone on that wall: [stairT0, len]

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
      if (isEnt && Math.abs(t - e.len / 2) < 3.4) continue;
      if (isNe && t > e.len - 3.6 && t < e.len - 1.2) continue;
      win(bag, kit, e, t, PL + FH + 0.9, 1.5, 1.5);
    }
    if (front) {
      // ground floor: food counters under a deep chajja with the blue-grey fascia
      onWall(bag, kit, 'concrete', e, e.len / 2, 0.55, e.len, 0.15, 1.1, PL + 2.95);
      onWall(bag, kit, FASCIA, e, e.len / 2, 1.1, e.len, 0.5, 0.08, PL + 2.8);
      onWall(bag, kit, FASCIA, e, e.len / 2, 0.04, e.len, 0.55, 0.08, PL + 2.72);
      if (isEnt) {
        // recessed main entrance: two glazed double doors with a glass screen between
        for (const s of [-1, 1]) {
          const t = e.len / 2 + s * 2.6;
          onWall(bag, kit, 'dark', e, t, 0.04, 2.0, 2.4, 0.08, PL + 1.2);
          onWall(bag, kit, 'frame', e, t, 0.08, 2.3, 0.15, 0.12, PL + 2.48);
        }
        onWall(bag, kit, 'glass', e, e.len / 2, 0.03, 2.6, 1.8, 0.06, PL + 1.5);
        out.doors.push({ name: 'Cafeteria', pos: kit.onEdge(e, e.len / 2, 2.5) });
        out.signs.push(signOn(kit, e, e.len / 2, PL + FH + 0.35, 0.08, { text: 'CAFETERIA', w: 6.0, h: 0.95, bg: '#f4efe3', fg: '#1f3b5c' }));
      } else {
        for (const t of bays(e.len, 2.8, 1.0)) {
          if (isNe && t > stairT0 - 1.2) continue;
          counter(bag, kit, e, t, 2.1);
        }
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

/** One food counter: dark serving hatch, stone counter slab, tiled dado, rolled-up shutter box. */
function counter(bag: GeoBag, kit: KitT, e: Edge, t: number, w: number) {
  onWall(bag, kit, 'dark', e, t, 0.03, w, 1.25, 0.08, PL + 1.0 + 0.62);
  onWall(bag, kit, 'stone', e, t, 0.25, w + 0.2, 0.08, 0.5, PL + 1.0);
  onWall(bag, kit, '#d9d3c4', e, t, 0.03, w + 0.2, 0.95, 0.06, PL + 0.5);
  onWall(bag, kit, 'metal', e, t, 0.12, w + 0.1, 0.22, 0.22, PL + 2.42);
}

// ====================================================================== courtyard: canopy + picnic tables
function courtyard(bag: GeoBag, kit: KitT, props: Props, clear: (x: number, z: number, r: number) => boolean, out: Out): THREE.Mesh {
  const B = kit.box;
  const X0 = -229.5, X1 = -200.5, Z0 = -15.5, Z1 = -1.2, ZC = (Z0 + Z1) / 2;
  const EAVE = 4.1, RIDGE = 5.1;
  const roofY = (z: number) => RIDGE - (RIDGE - EAVE) * (Math.abs(z - ZC) / (ZC - Z0));

  // gravel floor of the courtyard (and a strip around it)
  bag.addColor(GRAVEL, kit.flat([[X0 - 4, Z0 - 1.5], [X1 + 3, Z0 - 1.5], [X1 + 3, Z1 + 0.6], [X0 - 4, Z1 + 0.6]], [], 0.05));

  // column grid: eaves lines + ridge line; skip columns that would stand on a footway
  const NX = 5, cols: Vec2[] = [];
  const xs = Array.from({ length: NX }, (_, i) => X0 + ((X1 - X0) * i) / (NX - 1));
  for (const x of xs) {
    for (const [z, h] of [[Z0, EAVE], [ZC, RIDGE], [Z1, EAVE]] as [number, number][]) {
      if (!clear(x, z, 0.15)) continue;
      bag.add('metal', B(0.2, h, 0.2, x, h / 2, z));
      bag.add('concrete', B(0.45, 0.25, 0.45, x, 0.12, z));
      cols.push([x, z]);
    }
    // rafters (both slopes) on every column line
    for (const [za, zb] of [[Z0, ZC], [ZC, Z1]]) {
      const ya = roofY(za), yb = roofY(zb), dz = zb - za, dy = yb - ya, L = Math.hypot(dz, dy);
      const g = new THREE.BoxGeometry(0.14, 0.28, L).rotateX(Math.atan2(-dy, dz)).translate(x, (ya + yb) / 2 - 0.12, (za + zb) / 2);
      bag.add('metal', g);
    }
  }
  // purlins + eave gutters + ridge cap
  for (const f of [0, 0.33, 0.66]) for (const s of [-1, 1]) {
    const z = ZC + s * f * (ZC - Z0);
    bag.add('metal', B(X1 - X0 + 0.6, 0.09, 0.09, (X0 + X1) / 2, roofY(z) + 0.05, z));
  }
  for (const z of [Z0, Z1]) bag.addColor('#3f7a62', B(X1 - X0 + 0.8, 0.18, 0.14, (X0 + X1) / 2, EAVE + 0.06, z));
  bag.addColor('#3f7a62', B(X1 - X0 + 0.8, 0.1, 0.35, (X0 + X1) / 2, RIDGE + 0.16, ZC));

  // translucent green roof sheets (own material, double sided)
  const pos: number[] = [];
  const q = (za: number, zb: number) => {
    const ya = roofY(za) + 0.12, yb = roofY(zb) + 0.12, xa = X0 - 0.4, xb = X1 + 0.4;
    pos.push(xa, ya, za, xb, ya, za, xb, yb, zb, xa, ya, za, xb, yb, zb, xa, yb, zb);
  };
  q(Z0 - 0.3, ZC); q(ZC, Z1 + 0.3);
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  rg.computeVertexNormals();
  const roof = new THREE.Mesh(rg, new THREE.MeshLambertMaterial({ color: '#63b493', transparent: true, opacity: 0.62, side: THREE.DoubleSide, depthWrite: false }));
  roof.name = 'cafeteria-shops:canopy';
  roof.receiveShadow = true;

  // picnic tables in rows, long axis north–south (perpendicular to the counters, as in the photos)
  const rowsZ = [-13.4, -10.5, -5.8, -2.9];
  for (let x = X0 + 2.6; x < X1 - 1.4; x += 3.15) {
    for (const z of rowsZ) {
      if (cols.some(([cx, cz]) => Math.abs(cx - x) < 1.0 && Math.abs(cz - z) < 1.3)) continue;
      if (!clear(x, z, 0.9)) continue;
      picnicTable(bag, kit, x, z, Math.PI / 2);
    }
  }
  // a few tables out under the trees west of the canopy
  for (const [x, z] of [[-234.5, -6.5], [-237.5, -11.5], [-233, -1.5]] as Vec2[]) if (clear(x, z, 1.0)) picnicTable(bag, kit, x, z, 0.3);
  // lamp posts + bins at the canopy corners
  for (const [x, z] of [[X0 - 1.2, Z0 - 0.8], [X1 + 1.2, Z0 - 0.8]] as Vec2[]) if (clear(x, z, 0.3)) props.add('lampPost', x, z, 0);
  props.add('dustbin', X0 - 0.8, ZC, 0);
  for (let k = 0; k < 5; k++) { const x = X0 - 2.2, z = Z0 + 3 + k * 0.7; if (clear(x, z, 0.2)) props.add('parkedCycle', x, z, Math.PI / 2 + (k % 2) * 0.08); }

  out.colliders.push(...cols.map((p) => sq(p, 0.16)));
  return roof;
}

// ====================================================================== NesCafe kiosk
function nescafe(bag: GeoBag, kit: KitT, props: Props, fp: Ring, out: Out) {
  const B = kit.box, top = 3.55, pl = 0.25;
  const all = kit.edges(fp, 1);
  const north = all.reduce((a, e) => (e.normal[1] < a.normal[1] ? e : a));
  const east = all.reduce((a, e) => (e.normal[0] > a.normal[0] ? e : a));
  bag.add('concrete', kit.prism(kit.offsetRing(fp, -0.12), [], 0, pl));
  bag.add('cream', kit.prism(fp, [], pl, top - pl));
  bag.add('roof', kit.flat(fp, [], top + 0.02));
  kit.parapet(bag, fp, top, 0.45, 0.2, 'cream');
  for (const e of all) kit.bandAlong(bag, e, top - 0.35, 0.12, 0.7, 'red'); // NesCafe red fascia all round

  // north: wide serving counter with a glass display, under a sheet awning
  const t = north.len / 2;
  onWall(bag, kit, 'dark', north, t, 0.03, 6.0, 1.35, 0.08, pl + 1.0 + 0.68);
  onWall(bag, kit, 'stone', north, t, 0.28, 6.3, 0.08, 0.56, pl + 1.0);
  onWall(bag, kit, '#7a2a22', north, t, 0.05, 6.3, 0.98, 0.08, pl + 0.5);
  onWall(bag, kit, 'glass', north, t + 1.8, 0.3, 1.6, 0.45, 0.4, pl + 1.27);
  onWall(bag, kit, 'metal', north, t, 0.12, 6.2, 0.22, 0.22, pl + 2.45);
  onWall(bag, kit, '#9a1b2b', north, t, 0.75, 7.4, 0.08, 1.5, 2.85);
  for (const s of [-1, 1]) onWall(bag, kit, 'metal', north, t + s * 3.5, 1.4, 0.07, 2.85, 0.07, 1.42);
  out.signs.push(signOn(kit, north, t, top - 0.7, 0.14, { text: 'NESCAFÉ', sub: 'Coffee · Maggi · Snacks', w: 4.6, h: 0.7, bg: '#b3122e', fg: '#ffffff' }));
  out.doors.push({ name: 'NesCafe counter', pos: kit.onEdge(north, t, 2.0) });
  // service door on the east, small windows elsewhere
  kit.door(bag, east, east.len / 2, 1.1, 2.2);
  for (const e of all) if (e !== north && e !== east) for (const tt of bays(e.len, 3.2, 1.6)) win(bag, kit, e, tt, pl + 1.3, 1.0, 0.9);
  kit.waterTank(bag, -170.5, top, 10.5, 0.7, 1.2);
  { const [x, z] = kit.onEdge(east, 2.2, 0.2); props.add('acUnit', x, z, faceYaw(east.normal), 1, 2.2); }

  // seating out front: picnic tables + benches, bins, a lamp
  const along = (tt: number, o: number) => kit.onEdge(north, tt, o);
  for (const [tt, o] of [[2.5, 4.2], [6.5, 4.2], [2.5, 7.4], [6.5, 7.4]] as [number, number][]) { const [x, z] = along(tt, o); picnicTable(bag, kit, x, z, north.rotY); }
  { const [x, z] = along(9.6, 2.0); props.add('dustbin', x, z, 0); }
  { const [x, z] = along(-0.8, 3.0); props.add('lampPost', x, z, 0); }
  { const [x, z] = along(-1.2, 6.0); props.add('bench', x, z, -Math.PI / 2 + north.rotY); }
  for (const k of [0, 1, 2]) { const [x, z] = along(-1.5, 9 + k * 0.8); props.add('parkedBike', x, z, Math.PI / 2 + north.rotY); }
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

    const W = north.len / fronts.length;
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
