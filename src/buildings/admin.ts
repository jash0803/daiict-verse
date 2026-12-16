/**
 * Admin building (item #4). OSM w1416058048 ("Admin", office=yes, height 7 m, ~437 m²), in the academic core
 * between CEP and Faculty Blocks 1–4.
 *
 * The OSM outline is two blocks joined by a 3.8 m strip: a west block (≈19 × 13.5 m) with a small southward
 * bump, and an east block (≈13 × 11.6 m) further south-east. A mapped footway (1416058047 → 1416058054) runs
 * north–south straight through the strip at x ≈ -108.4, so the strip is modelled as an open ground-floor
 * passage (breezeway) under the first floor, like the walk-through passages with steps + ramp in the NAAC
 * photos. The main entrance doors face each other inside the passage; the south end gets a canopy porch with
 * the name board, steps and a ramp, the north end gets steps.
 *
 * Style (DA-IICT academic blocks, gallery photos 36/37/51): smooth beige plaster, two storeys, windows set in
 * deep projecting concrete box frames whose tops act as chajjas, a floor band, a parapet, a roof mumty with black
 * tanks, and split-AC units on the walls. See refs/buildings/admin/NOTES.md.
 *
 * Draw calls: merged solid mesh + glass mesh + 1 sign = 3.
 */
import type { Ring, Vec2 } from '../world/geo';
import type { Edge, GeoBag } from './kit';
import type { ItemModule } from './types';

const ID = 'w1416058048';
const PL = 0.3;            // plinth / floor level
const FH = 3.3;            // floor-to-floor
const ROOF = PL + FH * 2;  // 6.9 m (OSM height 7)
const PAR = 0.9;           // parapet

// Passage (open ground floor under the strip between the two blocks).
const PX0 = -111.84, PX1 = -104.75, PZ0 = -47.1, PZ1 = -43.3;
const PCX = -108.3;        // the footway's line through the passage

export const item: ItemModule = {
  slug: 'admin',
  claims: { buildings: [ID] },
  front: 0, // main (porch) side faces south (+z)
  build({ building, kit, props }) {
    const b = building(ID);
    const fp = b.footprint;
    const bag = new kit.GeoBag();
    const B = kit.box;

    // Ground-floor rings: the footprint split by the passage.
    const west: Ring = [
      [-130.33, -60.21], [-124.53, -60.24], [-124.52, -58.75], [-114.72, -58.81], [-114.71, -57.9], [-111.9, -57.91],
      [-111.84, -47.09], [PX0, -43.29], [-119.15, -43.26], [-119.17, -46.58], [-131.15, -46.51], [-131.19, -52.01], [-130.28, -52.01],
    ];
    const east: Ring = [[PX1, -47.15], [-91.76, -47.21], [-91.7, -35.67], [-104.7, -35.61]];

    // ------------------------------------------------------------ masses
    for (const r of [west, east]) {
      bag.add('concrete', kit.prism(kit.offsetRing(r, -0.25), [], 0, PL));       // plinth
      bag.add('plaster', kit.prism(r, [], PL, FH));                                 // ground floor
    }
    bag.add('plaster', kit.prism(fp, b.holes, PL + FH, FH));                        // first floor bridges the passage
    bag.add('roof', kit.flat(fp, b.holes, ROOF + 0.02));
    kit.parapet(bag, fp, ROOF, PAR, 0.22, 'cream');
    // Passage floor + soffit beam lines.
    bag.add('stone', B(PX1 - PX0, PL, PZ1 - PZ0, (PX0 + PX1) / 2, PL / 2, (PZ0 + PZ1) / 2));
    bag.add('band', B(PX1 - PX0, 0.45, 0.3, (PX0 + PX1) / 2, PL + FH - 0.22, PZ0 + 0.15));
    bag.add('band', B(PX1 - PX0, 0.45, 0.3, (PX0 + PX1) / 2, PL + FH - 0.22, PZ1 - 0.15));

    // ------------------------------------------------------------ facades
    const upper = kit.edges(fp, 4);
    for (const e of upper) {
      kit.bandAlong(bag, e, PL + FH, 0.22, 0.28, 'band');       // first-floor slab band
      kit.bandAlong(bag, e, ROOF + PAR + 0.04, 0.3, 0.1, 'band'); // parapet coping
      windows(bag, kit, e, PL + FH);
    }
    for (const r of [west, east]) for (const e of kit.edges(r, 4.5)) {
      // the bump's south face is the stair hall behind the ramp: one tall stair window instead of a row
      if (Math.abs(e.mid[1] - -43.27) < 0.1 && e.mid[0] < PX0) { stairWindow(bag, kit, e); continue; }
      windows(bag, kit, e, PL);
    }
    // Corner pilasters on the convex corners of the main masses.
    for (const [x, z] of [[-130.33, -60.21], [-131.15, -46.51], [-111.9, -57.91], [-91.76, -47.21], [-91.7, -35.67], [-104.7, -35.61]] as Vec2[]) {
      bag.add('band', B(0.5, ROOF + PAR - 0.05, 0.5, x, (ROOF + PAR) / 2, z));
    }

    // ------------------------------------------------------------ passage: doors, steps, porch, ramp
    const wWall = kit.edges(west).find((e) => Math.abs(e.mid[0] - PX0) < 0.1 && e.mid[1] > PZ0)!;
    const eWall = kit.edges(east).find((e) => Math.abs(e.mid[0] - PX1) < 0.1)!;
    for (const e of [wWall, eWall]) {
      kit.door(bag, e, e.len / 2, 2.2, PL + 2.5);
      const [gx, gz] = kit.onEdge(e, e.len / 2, 0.03);
      bag.add('glass', B(2.0, 0.5, 0.06, gx, PL + 2.75, gz, e.rotY)); // fanlight
    }
    // South porch: raised slab, steps down to the footway, canopy on two round columns.
    bag.add('stone', B(PX1 - PX0, PL, 2.3, (PX0 + PX1) / 2, PL / 2, PZ1 + 1.15));
    kit.stairs(bag, { x: PCX, z: PZ1 + 2.9, up: [0, -1], width: 6.2, steps: 2, rise: PL / 2, run: 0.3, key: 'stone' });
    const cz = PZ1 + 2.65, cw = PX1 - PX0 + 1.6;
    bag.add('cream', B(cw, 0.22, 2.75, (PX0 + PX1) / 2, PL + FH - 0.35, PZ1 + 1.37));
    bag.add('band', B(cw, 0.9, 0.18, (PX0 + PX1) / 2, PL + FH - 0.55, PZ1 + 2.75));          // fascia (sign mounts here)
    const cols: Vec2[] = [[PX0 - 0.4, cz - 0.15], [PX1 + 0.4, cz - 0.15]];
    for (const [x, z] of cols) bag.add('cream', kit.cylinder(0.22, 0.22, PL + FH - 0.45, x, (PL + FH - 0.45) / 2, z, 10));
    // Ramp along the bump's south wall, climbing east onto the porch, with a steel handrail.
    const rx0 = -118.6, rz = PZ1 + 0.65;
    kit.ramp(bag, { x: rx0, z: rz, up: [1, 0], width: 1.2, length: PX0 - rx0, rise: PL, key: 'stone' });
    bag.add('metal', B(PX0 - rx0, 0.05, 0.05, (rx0 + PX0) / 2, PL / 2 + 0.95, rz + 0.62));
    for (let x = rx0 + 0.2; x <= PX0; x += 1.6) bag.add('metal', B(0.05, 0.95, 0.05, x, 0.48 + ((x - rx0) / (PX0 - rx0)) * PL * 0.5, rz + 0.62));
    // North end: steps down to the footway from the faculty blocks.
    kit.stairs(bag, { x: PCX, z: PZ0 - 0.6, up: [0, 1], width: 5.6, steps: 2, rise: PL / 2, run: 0.3, key: 'stone' });

    // ------------------------------------------------------------ roof: mumty over the stair hall, tanks
    const mx = -115.6, mz = -46.0, mh = 3.0;
    kit.stairTower(bag, mx, mz, ROOF, 6.2, 4.4, mh);
    // roof door on the mumty's east face
    bag.add('dark', B(0.08, 2.0, 1.0, mx + 3.12, ROOF + 1.0, mz));
    kit.waterTank(bag, mx - 1.5, ROOF + mh + 0.2, mz, 0.85, 1.5);
    kit.waterTank(bag, mx + 1.3, ROOF + mh + 0.2, mz, 0.85, 1.5);
    kit.waterTank(bag, -96.0, ROOF, -44.5, 0.7, 1.2);

    const group = bag.toGroup('admin');

    // ------------------------------------------------------------ name board on the porch fascia
    const sign = kit.signBoard('Administration', { w: 6.6, h: 0.8, bg: '#f4efe3', fg: '#1f3b5c', sub: 'Dhirubhai Ambani University' });
    sign.position.set((PX0 + PX1) / 2, PL + FH - 0.55, PZ1 + 2.75 + 0.1);
    group.add(sign);

    // ------------------------------------------------------------ surroundings (instanced props)
    props.add('planter', PX0 - 1.2, PZ1 + 3.2, 0);
    props.add('planter', PX1 + 1.2, PZ1 + 3.2, 0);
    props.add('planter', PX1 + 0.9, PZ0 - 1.3, 0);
    props.add('planter', -101.0, PZ1 + 3.0, 0);
    props.add('bench', -100.5, -34.0, 0);
    props.add('bench', -95.0, -34.0, 0);
    props.add('dustbin', -102.6, PZ1 + 2.9, 0);
    props.add('lampPost', PX1 + 2.2, PZ1 + 3.6, 0);
    // Cycle stand + parked cycles and bikes against the east block's north wall.
    props.add('cycleStand', -98.0, -49.4, 0);
    for (const [x, rot] of [[-99.0, 0.05], [-98.3, -0.04], [-97.0, 0.08]] as const) props.add('parkedCycle', x, -49.4, rot);
    props.add('parkedBike', -94.8, -49.8, 0.1);
    props.add('parkedBike', -93.6, -49.8, -0.06);
    // Split-AC outdoor units: on the rear (north/west) walls and on the east block's roof.
    const ac = (e: Edge, t: number, y: number) => {
      const [x, z] = kit.onEdge(e, t, 0.2);
      props.add('acUnit', x, z, Math.atan2(e.normal[0], e.normal[1]), 1, y);
    };
    for (const e of upper) {
      if (e.normal[1] < -0.9 && e.len > 9) { ac(e, e.len * 0.3, PL + 1.0); ac(e, e.len * 0.7, PL + FH + 1.0); }
      if (e.normal[0] < -0.9 && e.len > 5) { ac(e, e.len * 0.5, PL + 1.0); ac(e, e.len * 0.5, PL + FH + 1.0); }
    }
    for (const [x, z] of [[-101.5, -38.5], [-100.2, -38.5], [-98.9, -38.5], [-128.5, -57.5], [-127.2, -57.5]] as Vec2[]) props.add('acUnit', x, z, 0, 1, ROOF + 0.02);

    // Colliders: the two ground-floor masses (the passage stays walkable) + the porch columns.
    const sq = ([x, z]: Vec2, r: number): Ring => [[x - r, z - r], [x + r, z - r], [x + r, z + r], [x - r, z + r]];
    return {
      group,
      colliders: [west, east, ...cols.map((c) => sq(c, 0.3))],
      cameraBlockers: [group],
      doors: [{ name: 'Admin', pos: [PCX, (PZ0 + PZ1) / 2] }],
    };
  },
};

type KitT = typeof import('./kit');

/** One row of windows on a floor: glass recessed in a projecting concrete box frame (top doubles as the chajja). */
function windows(bag: GeoBag, kit: KitT, e: Edge, y0: number) {
  const w = 1.7, h = 1.5, sill = 0.95, margin = 1.5, spacing = 3.2, D = 0.38;
  const usable = e.len - margin * 2;
  if (usable < w) return;
  const n = Math.max(1, Math.floor(usable / spacing) + 1);
  const step = n > 1 ? usable / (n - 1) : 0;
  const y = y0 + sill;
  for (let i = 0; i < n; i++) {
    const t = n > 1 ? margin + i * step : e.len / 2;
    const at = (dt: number, out: number) => kit.onEdge(e, t + dt, out);
    let [x, z] = at(0, 0.02);
    bag.add('glass', kit.box(w, h, 0.06, x, y + h / 2, z, e.rotY));
    [x, z] = at(0, 0.05);
    bag.add('frame', kit.box(0.06, h, 0.06, x, y + h / 2, z, e.rotY));          // mullion
    [x, z] = at(0, (D + 0.2) / 2);
    bag.add('band', kit.box(w + 0.5, 0.12, D + 0.2, x, y + h + 0.06, z, e.rotY)); // chajja / frame top
    [x, z] = at(0, D / 2);
    bag.add('band', kit.box(w + 0.5, 0.1, D, x, y - 0.05, z, e.rotY));          // sill
    for (const s of [-1, 1]) {
      [x, z] = at(s * (w / 2 + 0.19), D / 2);
      bag.add('band', kit.box(0.12, h, D, x, y + h / 2, z, e.rotY));
    }
  }
}

/** Tall stair-hall window spanning both floors, in a deep frame. */
function stairWindow(bag: GeoBag, kit: KitT, e: Edge) {
  const t = e.len / 2, w = 1.4, y0 = PL + 1.2, h = FH * 2 - 2.0;
  let [x, z] = kit.onEdge(e, t, 0.02);
  bag.add('glass', kit.box(w, h, 0.06, x, y0 + h / 2, z, e.rotY));
  for (let k = 1; k < 4; k++) {
    [x, z] = kit.onEdge(e, t, 0.05);
    bag.add('frame', kit.box(w, 0.06, 0.06, x, y0 + (h * k) / 4, z, e.rotY));
  }
  [x, z] = kit.onEdge(e, t, 0.2);
  bag.add('band', kit.box(w + 0.5, 0.12, 0.4, x, y0 + h + 0.06, z, e.rotY));
  for (const s of [-1, 1]) {
    [x, z] = kit.onEdge(e, t + s * (w / 2 + 0.19), 0.2);
    bag.add('band', kit.box(0.12, h, 0.4, x, y0 + h / 2, z, e.rotY));
  }
}
