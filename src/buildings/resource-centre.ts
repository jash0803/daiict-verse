/**
 * Resource Centre (item #5): DA-IICT's library. OSM w378474613 (amenity=library, ~938 m², tagged 1 level / 3.5 m).
 *
 * The OSM outline is a dumbbell: a west block (≈22 × 22 m) and an east block (≈19 × 19 m) joined by an
 * 11 × 7.5 m link. Footway 1416058040 (from the Lotus Pond) ends at the link's south face and 1416058039 runs
 * straight through it, so the link is an open ground-floor **passage** under a glazed first-floor bridge, which
 * is exactly what the 2006 Wikimedia Commons photo shows (refs/buildings/resource-centre/web/commons-resource-centre-2006.jpg):
 * pale cream plaster, two storeys (OSM's 1 level / 3.5 m is wrong), lower single-height volumes pushed forward on
 * the south side, a long ribbon window on the upper floor under a thick flat roof slab, a raised planter with bamboo
 * seen through the passage, and round exhaust-fan ports in square plaques on the east block's front.
 *
 * Draw calls: merged solid mesh + glass mesh + 1 sign = 3.
 */
import type { Ring, Vec2 } from '../world/geo';
import type { Edge, GeoBag } from './kit';
import type { ItemModule } from './types';

const ID = 'w378474613';
const PL = 0.45;          // plinth / floor level
const GF = 4.4;           // first-floor slab
const FRONT_TOP = 5.0;    // roof of the forward single-height volumes
const ROOF = 8.2;         // main roof slab underside
const SLAB = 0.55;        // thick roof slab / fascia
const BEAM = 3.9;         // underside of the bridge over the passage

// Passage (the link between the two blocks).
const PX0 = -39.93, PX1 = -28.72, PZS = -27.1, PZN = -34.64;
const PCX = -33.8;        // footway line through the passage

export const item: ItemModule = {
  slug: 'resource-centre',
  claims: { buildings: [ID] },
  front: 0, // the passage mouth with the name board faces south (+z), towards the Lotus Pond footway
  build({ building, kit, props }) {
    building(ID); // assert the id exists; the rings below are the OSM outline split into masses
    const bag = new kit.GeoBag();
    const B = kit.box;

    // ------------------------------------------------------------ rings (OSM vertices, split at z ≈ -27.1)
    const westFull: Ring = [[-39.9, -34.58], [-39.98, -41.98], [-62.12, -41.73], [-61.88, -19.66], [-39.89, -19.9], [-39.97, -27.03]];
    const eastFull: Ring = [[-28.77, -27.15], [-28.73, -23.27], [-9.64, -23.48], [-9.85, -42.75], [-28.75, -42.54], [-28.66, -34.7]];
    const westFront: Ring = [[-61.97, -27.1], [-39.97, -27.03], [-39.89, -19.9], [-61.88, -19.66]];
    const eastFront: Ring = [[-28.77, -27.15], [-28.73, -23.27], [-9.64, -23.48], [-9.68, -27.36]];
    const link: Ring = [[-39.97, -27.03], [-28.77, -27.15], [-28.66, -34.7], [-39.9, -34.58]];
    // Upper storey: both rear blocks + the bridge, one dumbbell ring.
    const upper: Ring = [
      [-61.97, -27.1], [-39.97, -27.03], [-28.77, -27.15], [-9.68, -27.36], [-9.85, -42.75], [-28.75, -42.54],
      [-28.66, -34.7], [-39.9, -34.58], [-39.98, -41.98], [-62.12, -41.73],
    ];

    // ------------------------------------------------------------ masses
    for (const r of [westFull, eastFull]) {
      bag.add('concrete', kit.prism(kit.offsetRing(r, -0.2), [], 0, PL));
      bag.add('cream', kit.prism(r, [], PL, GF - PL));
    }
    for (const r of [westFront, eastFront]) {
      bag.add('cream', kit.prism(r, [], GF, FRONT_TOP - GF));
      bag.add('roof', kit.flat(r, [], FRONT_TOP + 0.01));
      kit.parapet(bag, r, FRONT_TOP, 0.55, 0.2, 'white');
    }
    bag.add('cream', kit.prism(upper, [], GF, ROOF - GF));
    bag.add('white', kit.prism(link, [], BEAM, GF - BEAM));                   // deep beam / soffit over the passage
    bag.add('white', kit.prism(kit.offsetRing(upper, -0.7), [], ROOF, SLAB)); // thick overhanging roof slab
    bag.add('roof', kit.flat(upper, [], ROOF + SLAB + 0.01));
    kit.parapet(bag, upper, ROOF + SLAB, 0.5, 0.2, 'white');

    const isCut = (e: Edge) => Math.abs(e.mid[1] - PZS) < 0.35 && e.mid[0] < -9 && Math.abs(e.dir[0]) > 0.9;
    const inPassage = (e: Edge) => Math.abs(e.dir[1]) > 0.9 && e.mid[1] < PZS && e.mid[1] > PZN && e.mid[0] > PX0 - 0.3 && e.mid[0] < PX1 + 0.3;

    // ------------------------------------------------------------ facades
    for (const r of [westFull, eastFull]) for (const e of kit.edges(r, 3)) {
      kit.bandAlong(bag, e, GF, 0.2, 0.25, 'band');
      if (inPassage(e)) continue;
      // the forecourt-facing short walls and the east front (with the fan ports) are handled below
      if (Math.abs(e.mid[1] - -23.5) < 4 && Math.abs(e.dir[1]) > 0.9) { tallSlit(bag, kit, e); continue; }
      if (e.mid[1] > -24 && e.mid[0] > -29) { fanFront(bag, kit, e); continue; }
      punched(bag, kit, e);
    }
    for (const r of [westFront, eastFront]) for (const e of kit.edges(r, 3)) if (!isCut(e)) kit.bandAlong(bag, e, FRONT_TOP + 0.6, 0.3, 0.1, 'band');
    for (const e of kit.edges(upper, 3)) {
      if (inPassage(e)) continue;
      const bridge = e.mid[0] > PX0 && e.mid[0] < PX1;
      ribbon(bag, kit, e, bridge ? GF + 0.75 : FRONT_TOP + 0.85, bridge ? 2.3 : 1.6);
    }

    // ------------------------------------------------------------ passage: floor, steps, ramp, doors, details
    bag.add('stone', B(PX1 - PX0, PL, PZS - PZN, (PX0 + PX1) / 2, PL / 2, (PZS + PZN) / 2));
    // south mouth (main approach from the Lotus Pond footway): 3 steps + a railed ramp along the east wall
    kit.stairs(bag, { x: -34.6, z: PZS + 0.9, up: [0, -1], width: 7.0, steps: 3, rise: PL / 3, run: 0.3, key: 'stone' });
    const rx = PX1 - 0.85, rz0 = PZS + 6.2;
    kit.ramp(bag, { x: rx, z: rz0, up: [0, -1], width: 1.5, length: rz0 - PZS, rise: PL, key: 'stone' });
    bag.add('metal', B(0.05, 0.05, rz0 - PZS, rx - 0.78, PL / 2 + 0.95, (rz0 + PZS) / 2));
    for (let z = rz0 - 0.2; z >= PZS; z -= 1.5) bag.add('metal', B(0.05, 0.95, 0.05, rx - 0.78, 0.48 + ((rz0 - z) / (rz0 - PZS)) * PL, z));
    // north mouth: steps down to the footway towards the faculty blocks
    kit.stairs(bag, { x: PCX, z: PZN - 0.9, up: [0, 1], width: 6.0, steps: 3, rise: PL / 3, run: 0.3, key: 'stone' });

    const eWall = kit.edges(eastFull).find(inPassage)!;
    const wWall = kit.edges(westFull).find(inPassage)!;
    // Main entrance: glazed double doors with a fanlight in the east block (reading halls); a second door opposite.
    glassDoor(bag, kit, eWall, eWall.len / 2, 2.6);
    glassDoor(bag, kit, wWall, wWall.len / 2, 1.8);
    // Book drop box beside the main door (steel box with a slot), on the passage floor.
    {
      const tb = eWall.len / 2 + 2.2;
      const [x, z] = kit.onEdge(eWall, tb, 0.3);
      bag.add('accent', B(0.6, 1.0, 0.45, x, PL + 0.5, z, eWall.rotY));
      const [sx, sz] = kit.onEdge(eWall, tb, 0.54);
      bag.add('dark', B(0.42, 0.05, 0.03, sx, PL + 0.82, sz, eWall.rotY));
      bag.add('white', B(0.4, 0.12, 0.03, sx, PL + 0.62, sz, eWall.rotY));
    }
    // Notice board on the west wall of the passage: timber frame, cork, pinned sheets.
    {
      const tn = wWall.len / 2 + 2.3;
      let [x, z] = kit.onEdge(wWall, tn, 0.04);
      bag.add('wood', B(2.4, 1.3, 0.06, x, PL + 1.85, z, wWall.rotY));
      [x, z] = kit.onEdge(wWall, tn, 0.075);
      bag.addColor('#b58a5a', B(2.2, 1.1, 0.02, x, PL + 1.85, z, wWall.rotY));
      const sheets: [number, number, number, number][] = [[-0.7, 0.2, 0.45, 0.6], [-0.1, 0.25, 0.4, 0.5], [0.5, 0.15, 0.5, 0.65], [-0.45, -0.3, 0.6, 0.35], [0.35, -0.3, 0.35, 0.4]];
      for (const [dt, dy, w, h] of sheets) {
        const [px, pz] = kit.onEdge(wWall, tn + dt, 0.09);
        bag.add('white', B(w, h, 0.01, px, PL + 1.85 + dy, pz, wWall.rotY));
      }
    }
    // Wall lamps either side of the main door.
    for (const dt of [-2.0, 2.0]) {
      const [x, z] = kit.onEdge(eWall, eWall.len / 2 + dt, 0.1);
      bag.add('dark', B(0.18, 0.4, 0.18, x, PL + 2.4, z, eWall.rotY));
    }

    // Raised planter with bamboo in the courtyard north of the passage (seen through it in the photo).
    const plX = -30.8, plZ = -38.6, plW = 2.6, plD = 4.2;
    bag.add('concrete', B(plW, 0.6, plD, plX, 0.3, plZ));
    bag.addColor('#5b4632', B(plW - 0.3, 0.05, plD - 0.3, plX, 0.6, plZ));
    for (let i = 0; i < 9; i++) {
      const bx = plX + ((i % 3) - 1) * 0.7, bz = plZ + (Math.floor(i / 3) - 1) * 1.2, h = 2.6 + ((i * 37) % 9) * 0.15;
      bag.addColor('#6e9a3f', kit.cylinder(0.05, 0.45, h, bx, 0.6 + h / 2, bz, 5));
    }

    // ------------------------------------------------------------ roof: mumty, tanks
    const mx = -55.0, mz = -36.5, mh = 2.8, roofTop = ROOF + SLAB;
    kit.stairTower(bag, mx, mz, roofTop, 4.4, 5.2, mh);
    bag.add('dark', B(1.0, 2.0, 0.08, mx + 0.8, roofTop + 1.0, mz + 2.62));
    kit.waterTank(bag, mx - 1.0, roofTop + mh + 0.2, mz - 0.9, 0.8, 1.4);
    kit.waterTank(bag, mx + 1.0, roofTop + mh + 0.2, mz + 0.9, 0.8, 1.4);
    kit.waterTank(bag, -14.5, roofTop, -39.0, 0.75, 1.3);
    kit.waterTank(bag, -12.8, roofTop, -39.0, 0.75, 1.3);

    // Paved pad + kerb for the big cycle stand along the east block's east wall (props placed below).
    const cyX = -4.6, cz0 = -41.0, cz1 = -25.0;
    const padL = cz1 + 5.5 - (cz0 - 0.8);
    bag.add('paver', B(6.2, 0.1, padL, cyX + 0.3, 0.05, (cz0 - 0.8 + cz1 + 5.5) / 2));
    bag.add('concrete', B(0.2, 0.18, padL, cyX + 3.4, 0.09, (cz0 - 0.8 + cz1 + 5.5) / 2));

    const group = bag.toGroup('resource-centre');

    // ------------------------------------------------------------ name board on the bridge beam over the passage
    const sign = kit.signBoard('Resource Centre', { w: 6.4, h: 0.8, bg: '#f4efe3', fg: '#1f3b5c', sub: 'Library · Dhirubhai Ambani University' });
    sign.position.set(PCX - 0.2, (BEAM + GF) / 2, -27.09 + 0.06);
    group.add(sign);

    // ------------------------------------------------------------ surroundings
    // Forecourt between the two forward volumes: benches against the west volume, planters at the steps, lamps.
    props.add('bench', PX0 + 0.75, -24.2, Math.PI / 2);
    props.add('bench', PX0 + 0.75, -21.6, Math.PI / 2);
    props.add('planter', -38.4, PZS + 1.6, 0);
    props.add('planter', -30.6, PZS + 7.0, 0);
    props.add('planter', -36.9, -20.4, 0);
    props.add('dustbin', PX0 + 0.6, -26.2, 0);
    props.add('lampPost', -37.6, -19.0, 0);
    props.add('lampPost', -30.0, -19.4, 0);
    props.add('lampPost', -36.6, PZN - 2.2, 0);
    props.add('planter', -37.6, PZN - 1.6, 0);
    // Benches on the north courtyard facing the bamboo planter.
    props.add('bench', -36.8, -39.2, Math.PI / 2);
    props.add('bench', -36.8, -37.0, Math.PI / 2);

    // Big cycle stand on the paved pad along the east block's east wall (next to the loop road).
    for (let z = cz0 + 1.2; z <= cz1 - 1.0; z += 2.5) props.add('cycleStand', cyX, z, Math.PI / 2);
    let k = 0;
    for (let z = cz0 + 0.2; z <= cz1; z += 0.62, k++) {
      if (k % 7 === 5) continue; // gaps between parked cycles
      props.add('parkedCycle', cyX + (k % 2 ? 0.08 : -0.08), z, Math.PI / 2 + ((k * 13) % 7 - 3) * 0.02);
    }
    for (const z of [cz1 + 2.2, cz1 + 3.4, cz1 + 4.6]) props.add('parkedBike', cyX + 0.2, z, Math.PI / 2 + 0.05);
    props.add('lampPost', cyX + 3.0, cz0 - 0.5, 0);
    props.add('lampPost', cyX + 3.0, cz1 + 5.8, 0);

    // Split-AC outdoor units: the library is air-conditioned; units on the north and west walls and on the roofs.
    const ac = (e: Edge, t: number, y: number) => {
      const [x, z] = kit.onEdge(e, t, 0.2);
      props.add('acUnit', x, z, Math.atan2(e.normal[0], e.normal[1]), 1, y);
    };
    for (const r of [westFull, eastFull]) for (const e of kit.edges(r, 10)) {
      if (e.normal[1] < -0.9) for (const f of [0.2, 0.5, 0.8]) ac(e, e.len * f, PL + 0.6);
      if (e.normal[0] < -0.9) for (const f of [0.3, 0.7]) ac(e, e.len * f, PL + 0.6);
    }
    for (const [x, z] of [[-20, -40.5], [-18.7, -40.5], [-17.4, -40.5], [-16.1, -40.5], [-50, -40], [-48.7, -40], [-47.4, -40]] as Vec2[]) {
      props.add('acUnit', x, z, 0, 1, ROOF + SLAB + 0.02);
    }
    for (const [x, z] of [[-60, -21.5], [-58.7, -21.5], [-14, -24.6], [-12.7, -24.6]] as Vec2[]) props.add('acUnit', x, z, Math.PI, 1, FRONT_TOP + 0.02);

    // Colliders: the two blocks (the passage stays walkable) and the bamboo planter.
    const pl: Ring = [[plX - plW / 2, plZ - plD / 2], [plX + plW / 2, plZ - plD / 2], [plX + plW / 2, plZ + plD / 2], [plX - plW / 2, plZ + plD / 2]];
    return {
      group,
      colliders: [westFull, eastFull, pl],
      cameraBlockers: [group],
      doors: [{ name: 'Resource Centre', pos: [PX1 - 1.0, (PZS + PZN) / 2] }],
    };
  },
};

type KitT = typeof import('./kit');

/** Ground-floor punched window in a shallow projecting frame with a chajja (reading halls get them generously). */
function punched(bag: GeoBag, kit: KitT, e: Edge) {
  const w = 1.8, h = 1.9, sill = 0.85, margin = 1.6, spacing = 3.4, D = 0.3;
  const usable = e.len - margin * 2;
  if (usable < w) return;
  const n = Math.max(1, Math.floor(usable / spacing) + 1);
  const step = n > 1 ? usable / (n - 1) : 0;
  const y = PL + sill;
  for (let i = 0; i < n; i++) {
    const t = n > 1 ? margin + i * step : e.len / 2;
    let [x, z] = kit.onEdge(e, t, 0.02);
    bag.add('glass', kit.box(w, h, 0.06, x, y + h / 2, z, e.rotY));
    [x, z] = kit.onEdge(e, t, 0.05);
    bag.add('frame', kit.box(0.06, h, 0.06, x, y + h / 2, z, e.rotY));
    [x, z] = kit.onEdge(e, t, (D + 0.25) / 2);
    bag.add('white', kit.box(w + 0.4, 0.12, D + 0.25, x, y + h + 0.06, z, e.rotY));
    [x, z] = kit.onEdge(e, t, D / 2);
    bag.add('band', kit.box(w + 0.4, 0.08, D, x, y - 0.04, z, e.rotY));
  }
}

/** Short forecourt-facing walls: a pair of tall narrow slit windows (as on the west volume in the photo). */
function tallSlit(bag: GeoBag, kit: KitT, e: Edge) {
  for (const f of [0.35, 0.65]) {
    const t = e.len * f;
    const [x, z] = kit.onEdge(e, t, 0.02);
    bag.add('glass', kit.box(0.5, 3.0, 0.06, x, PL + 0.6 + 1.5, z, e.rotY));
    const [fx, fz] = kit.onEdge(e, t, 0.1);
    bag.add('band', kit.box(0.7, 0.1, 0.2, fx, PL + 3.65, fz, e.rotY));
  }
}

/** East forward volume's south face: two square plaques with round exhaust-fan ports, then a big window. */
function fanFront(bag: GeoBag, kit: KitT, e: Edge) {
  // edge runs west→east or east→west; measure from its west end
  const fromWest = (d: number) => (e.dir[0] > 0 ? d : e.len - d);
  for (const d of [3.2, 5.4]) {
    const t = fromWest(d);
    let [x, z] = kit.onEdge(e, t, 0.06);
    bag.add('white', kit.box(1.0, 1.0, 0.12, x, PL + 2.9, z, e.rotY));
    [x, z] = kit.onEdge(e, t, 0.13);
    bag.add('dark', kit.cylinder(0.3, 0.3, 0.04, 0, 0, 0, 12).rotateX(Math.PI / 2).rotateY(e.rotY).translate(x, PL + 2.9, z));
  }
  for (const d of [11.0, 15.5]) {
    const t = fromWest(d);
    let [x, z] = kit.onEdge(e, t, 0.02);
    bag.add('glass', kit.box(3.2, 2.2, 0.06, x, PL + 0.8 + 1.1, z, e.rotY));
    [x, z] = kit.onEdge(e, t, 0.05);
    bag.add('frame', kit.box(0.06, 2.2, 0.06, x, PL + 1.9, z, e.rotY));
    [x, z] = kit.onEdge(e, t, 0.25);
    bag.add('white', kit.box(3.6, 0.12, 0.5, x, PL + 3.06, z, e.rotY));
  }
}

/** Upper-floor ribbon window: one long strip of glass with mullions, a sill band and a head band. */
function ribbon(bag: GeoBag, kit: KitT, e: Edge, y0: number, h: number) {
  const margin = 0.9, len = e.len - margin * 2;
  if (len < 2) return;
  let [x, z] = kit.onEdge(e, e.len / 2, 0.02);
  bag.add('glass', kit.box(len, h, 0.06, x, y0 + h / 2, z, e.rotY));
  const n = Math.max(1, Math.round(len / 1.6));
  for (let i = 1; i < n; i++) {
    [x, z] = kit.onEdge(e, margin + (len * i) / n, 0.05);
    bag.add('frame', kit.box(0.07, h, 0.07, x, y0 + h / 2, z, e.rotY));
  }
  [x, z] = kit.onEdge(e, e.len / 2, 0.12);
  bag.add('band', kit.box(len + 0.2, 0.12, 0.24, x, y0 - 0.06, z, e.rotY));
  bag.add('frame', kit.box(len, 0.08, 0.1, x, y0 + h + 0.04, z, e.rotY));
}

/** Glazed double door with a fanlight and a frame. */
function glassDoor(bag: GeoBag, kit: KitT, e: Edge, t: number, w: number) {
  const h = 2.5;
  let [x, z] = kit.onEdge(e, t, 0.03);
  bag.add('glass', kit.box(w, h + 0.6, 0.06, x, PL + (h + 0.6) / 2, z, e.rotY));
  [x, z] = kit.onEdge(e, t, 0.07);
  bag.add('frame', kit.box(0.08, h, 0.08, x, PL + h / 2, z, e.rotY));
  bag.add('frame', kit.box(w, 0.08, 0.08, x, PL + h, z, e.rotY));
  for (const s of [-1, 1]) {
    [x, z] = kit.onEdge(e, t + s * (w / 2 + 0.06), 0.07);
    bag.add('frame', kit.box(0.12, h + 0.65, 0.12, x, PL + (h + 0.65) / 2, z, e.rotY));
  }
  [x, z] = kit.onEdge(e, t, 0.07);
  bag.add('frame', kit.box(w + 0.24, 0.12, 0.12, x, PL + h + 0.66, z, e.rotY));
}
