/**
 * Main Gate (item #1). DA-IICT / Dhirubhai Ambani University main entrance on the campus's east edge.
 *
 * Everything is built in a LOCAL gate frame and the group is rotated onto the OSM gate line:
 *   local +x = outward (east, towards the approach road), local +z ("s") = along the gate line, north -> south.
 *   Origin = the OSM gate node where the service road crosses (≈ 75.45, 8.07).
 * Arriving from the east facing west, the visitor's RIGHT is north (-s): logo wall, then the guard cabin.
 * See refs/buildings/main-gate/NOTES.md.
 */
import * as THREE from 'three';
import type { Ring, Vec2 } from '../world/geo';
import type { ItemModule } from './types';
import type { Campus } from '../world/types';

const OSM_HUT = 'w1374932457'; // 48 m² block straddling the boundary at the gate's south end

export const item: ItemModule = {
  slug: 'main-gate',
  claims: { gate: true, buildings: [OSM_HUT] },
  front: Math.PI / 2, // camera at +x, looking at the gate from outside
  build({ campus, building, kit, props }) {
    const gate = campus.gate!;
    const pts = gate.points;
    const first = pts[0], last = pts[pts.length - 1];
    const O: Vec2 = pts.length > 2 ? pts[1] : [(first[0] + last[0]) / 2, (first[1] + last[1]) / 2];
    const dl = Math.hypot(last[0] - first[0], last[1] - first[1]);
    const dir: Vec2 = [(last[0] - first[0]) / dl, (last[1] - first[1]) / dl];
    const th = Math.atan2(dir[0], dir[1]);
    const c = Math.cos(th), s = Math.sin(th);
    const toWorld = ([x, z]: Vec2): Vec2 => [O[0] + x * c + z * s, O[1] - x * s + z * c];
    const toLocal = ([wx, wz]: Vec2): Vec2 => {
      const dx = wx - O[0], dz = wz - O[1];
      return [dx * c - dz * s, dx * s + dz * c];
    };
    const rect = (x0: number, x1: number, z0: number, z1: number): Ring =>
      ([[x0, z0], [x1, z0], [x1, z1], [x0, z1]] as Vec2[]).map(toWorld);
    const prop = (kind: Parameters<typeof props.add>[0], x: number, z: number, yaw = 0, sc = 1) => {
      const [wx, wz] = toWorld([x, z]);
      props.add(kind, wx, wz, yaw + th, sc);
    };

    const sN = toLocal(first)[1]; // ≈ -11.2 (north end of the gate line)
    const sS = toLocal(last)[1];  // ≈ +3.2  (south end, corner of the OSM hut)
    const bag = new kit.GeoBag();
    const B = kit.box;
    const colliders: Ring[] = [];
    const GATE_METAL = '#3b3f45';

    // ------------------------------------------------------------ layout (local s)
    const cab = { s0: sN + 0.1, s1: sN + 2.7, x0: -1.6, x1: 1.6, h: 2.8 };      // guard cabin (right side)
    const PN = { s: cab.s1 + 0.85, w: 1.4 };                                      // north gate pillar
    const PS = { s: sS - 0.65, w: 1.3 };                                          // south gate pillar
    const exitLane = { s0: PN.s + PN.w / 2, s1: -2.9 };                           // outbound (north, keep-left)
    const median = { s0: -2.9, s1: -1.5 };
    const entryLane = { s0: -1.5, s1: PS.s - PS.w / 2 };                          // inbound (south)
    const beamY0 = 5.5, beamY1 = 6.5, pillarH = 6.8;

    // ------------------------------------------------------------ apron (paved forecourt + lanes)
    const w26 = campus.boundary.find((p) => Math.hypot(p[0] - (first[0] + 5.2), p[1] - (first[1] - 4.3)) < 3);
    const splayEnd: Vec2 = w26 ? toLocal(w26) : [5.4, sN - 4.1];
    const outer: Vec2[] = [[0, sN], splayEnd, [12, splayEnd[1] + 5], [12, sS], [0, sS]];
    bag.add('paver', kit.flat(outer, [], 0.035));
    bag.add('paver', kit.flat([[-8, sN], [0, sN], [0, sS], [-8, sS]], [], 0.035));
    for (const L of [exitLane, entryLane]) bag.add('asphalt', B(20, 0.02, L.s1 - L.s0, 2, 0.05, (L.s0 + L.s1) / 2));
    // Median island (kerb + grass) between the lanes, with a nose outside.
    const mz = (median.s0 + median.s1) / 2, mw = median.s1 - median.s0;
    bag.add('kerb', B(13, 0.18, mw, -0.5, 0.09, mz));
    bag.add('grass', B(12.6, 0.02, mw - 0.3, -0.5, 0.19, mz));
    colliders.push(rect(5.5, 6.0, median.s0, median.s1));
    // Lane markings: stop lines + arrows (entry points west, exit points east).
    const arrow = (x: number, z: number, sign: number) => {
      bag.add('white', B(2.2, 0.01, 0.22, x, 0.065, z));
      const hx = x - sign * 1.1;
      bag.add('white', B(0.9, 0.01, 0.2, hx + sign * 0.3, 0.065, z + 0.25, sign * 0.6));
      bag.add('white', B(0.9, 0.01, 0.2, hx + sign * 0.3, 0.065, z - 0.25, -sign * 0.6));
    };
    arrow(4.5, (entryLane.s0 + entryLane.s1) / 2, 1);
    arrow(-3, (exitLane.s0 + exitLane.s1) / 2, -1);
    bag.add('white', B(0.3, 0.01, entryLane.s1 - entryLane.s0, 2.2, 0.065, (entryLane.s0 + entryLane.s1) / 2));
    bag.add('white', B(0.3, 0.01, exitLane.s1 - exitLane.s0, -6.6, 0.065, (exitLane.s0 + exitLane.s1) / 2));
    // Speed breaker outside, yellow/black stripes across both lanes.
    {
      const z0 = exitLane.s0, z1 = entryLane.s1, n = 16, step = (z1 - z0) / n;
      for (let i = 0; i < n; i++) bag.addColor(i % 2 ? '#222222' : '#e2b33c', B(0.7, 0.09, step, 8.5, 0.07, z0 + step * (i + 0.5)));
    }

    // ------------------------------------------------------------ gate pillars + arch beam with name board
    const pillar = (z: number, w: number) => {
      bag.add('stone', B(w + 0.3, 0.6, w + 0.3, 0, 0.3, z));
      bag.add('plaster', B(w, pillarH - 0.6, w, 0, 0.6 + (pillarH - 0.6) / 2, z));
      for (const y of [2.2, 4.2]) bag.add('band', B(w + 0.1, 0.14, w + 0.1, 0, y, z));
      bag.add('band', B(w + 0.35, 0.3, w + 0.35, 0, pillarH + 0.15, z));
      bag.add('concrete', B(w * 0.6, 0.35, w * 0.6, 0, pillarH + 0.47, z));
      colliders.push(rect(-w / 2, w / 2, z - w / 2, z + w / 2));
      // Wall-mounted lanterns on both faces (glass glows at night).
      for (const sx of [1, -1]) {
        const lx = sx * (w / 2 + 0.22);
        bag.add('metal', B(0.4, 0.06, 0.08, sx * (w / 2 + 0.1), 3.55, z));
        bag.add('glass', B(0.3, 0.45, 0.3, lx, 3.8, z));
        bag.add('dark', B(0.38, 0.08, 0.38, lx, 4.06, z));
      }
    };
    pillar(PN.s, PN.w);
    pillar(PS.s, PS.w);
    const beamLen = PS.s - PN.s, beamZ = (PN.s + PS.s) / 2;
    bag.add('plaster', B(1.0, beamY1 - beamY0, beamLen, 0, (beamY0 + beamY1) / 2, beamZ));
    bag.add('band', B(1.25, 0.18, beamLen + 0.2, 0, beamY1 + 0.09, beamZ));
    bag.add('band', B(1.1, 0.12, beamLen, 0, beamY0 - 0.06, beamZ));
    for (const z of [exitLane.s0 + 1.6, mz, entryLane.s1 - 1.4]) bag.add('glass', B(0.5, 0.05, 0.5, 0, beamY0 - 0.14, z)); // downlights

    // ------------------------------------------------------------ gate leaves (swing, open inward) + wicket rails
    const leaf = (hingeZ: number, len: number, side: number) => {
      const z = hingeZ + side * 0.12, x0 = -0.45, h = 2.0;
      for (const y of [0.15, 1.0, h]) bag.addColor(GATE_METAL, B(len, 0.08, 0.06, x0 - len / 2, y, z));
      const n = Math.round(len / 0.28);
      for (let i = 0; i <= n; i++) bag.addColor(GATE_METAL, B(0.04, h - 0.1, 0.04, x0 - (i * len) / n, 0.15 + (h - 0.1) / 2, z));
      for (let i = 0; i <= n; i += 2) bag.addColor(GATE_METAL, B(0.06, 0.18, 0.06, x0 - (i * len) / n, h + 0.12, z)); // spear tips
      bag.addColor('#1d1d1d', B(0.08, 0.2, 0.08, x0 - len + 0.1, 0.1, z)); // castor
      colliders.push(rect(x0 - len, x0, z - 0.1, z + 0.1));
    };
    leaf(exitLane.s0, exitLane.s1 - exitLane.s0, 1);
    leaf(entryLane.s1, entryLane.s1 - entryLane.s0, -1);

    // ------------------------------------------------------------ boom barriers: posts here; the red/white arms are
    // separate meshes that src/systems/gateCheck.ts raises after the ID check (layout shared via gateLayout()).
    for (const bm of gateLayout(campus)!.booms) {
      bag.addColor('#d9d4c8', B(0.35, 1.0, 0.35, bm.x, 0.5 + 0.18, bm.s));
      bag.add('yellow', B(0.38, 0.12, 0.38, bm.x, 1.12, bm.s));
      bag.addColor('#d9d4c8', B(0.06, 1.0, 0.06, bm.x, 0.5, bm.s + bm.len - 0.1)); // rest post
      colliders.push(rect(bm.x - 0.2, bm.x + 0.2, bm.s - 0.2, bm.s + 0.2));
    }

    // ------------------------------------------------------------ guard cabin (right side, straddles the gate line)
    {
      const { s0, s1, x0, x1, h } = cab;
      const cx = (x0 + x1) / 2, cz = (s0 + s1) / 2, w = x1 - x0, d = s1 - s0;
      bag.add('stone', B(w + 0.2, 0.3, d + 0.2, cx, 0.15, cz));
      bag.add('cream', B(w, h - 0.3, d, cx, 0.3 + (h - 0.3) / 2, cz));
      bag.add('band', B(w + 0.06, 0.15, d + 0.06, cx, 0.95, cz));
      bag.add('concrete', B(w + 0.8, 0.2, d + 0.8, cx, h + 0.1, cz));
      bag.add('band', B(w + 0.9, 0.08, d + 0.9, cx, h + 0.24, cz));
      // Big window facing the approach (+x), one facing the exit lane (+s), small one facing inside (-x).
      bag.add('glass', B(0.06, 1.1, 2.0, x1 + 0.02, 1.6, cz));
      bag.add('frame', B(0.16, 0.08, 2.2, x1 + 0.06, 1.02, cz));
      bag.add('glass', B(2.0, 1.1, 0.06, cx, 1.6, s1 + 0.02));
      bag.add('frame', B(2.2, 0.08, 0.16, cx, 1.02, s1 + 0.06));
      bag.add('glass', B(0.06, 0.8, 0.9, x0 - 0.02, 1.75, cz + 0.7));
      // Door on the inside face (-x).
      bag.add('dark', B(0.08, 2.1, 0.9, x0 - 0.03, 0.3 + 1.05, cz - 0.6));
      bag.add('frame', B(0.12, 0.12, 1.1, x0 - 0.05, 2.46, cz - 0.6));
      bag.add('concrete', B(0.6, 0.15, 1.2, x0 - 0.3, 0.075, cz - 0.6));
      colliders.push(rect(x0, x1, s0, s1));
    }

    // ------------------------------------------------------------ logo wall on the north splay (visitor's right)
    const [ax, az] = splayEnd, [bx, bz] = [0, sN];
    const wl = Math.hypot(bx - ax, bz - az);
    const wd: Vec2 = [(bx - ax) / wl, (bz - az) / wl];
    let wn: Vec2 = [wd[1], -wd[0]];
    if (wn[0] < 0) wn = [-wn[0], -wn[1]]; // face the approach (+x)
    const wYaw = kit.yawAlong([ax, az], [bx, bz]);
    const wallH = 3.2, wallT = 0.7, wcx = (ax + bx) / 2, wcz = (az + bz) / 2;
    bag.add('stone', B(wl + 0.5, 0.5, wallT + 0.2, wcx, 0.25, wcz, wYaw));
    bag.add('cream', B(wl + 0.3, wallH - 0.5, wallT, wcx, 0.5 + (wallH - 0.5) / 2, wcz, wYaw));
    bag.add('band', B(wl + 0.6, 0.22, wallT + 0.3, wcx, wallH + 0.11, wcz, wYaw));
    bag.add('band', B(wl + 0.32, 0.12, wallT + 0.04, wcx, 0.95, wcz, wYaw));
    colliders.push(([[-1, -1], [1, -1], [1, 1], [-1, 1]] as Vec2[]).map(([u, v]) => toWorld([
      wcx + wd[0] * u * (wl + 0.5) / 2 + wn[0] * v * (wallT + 0.2) / 2,
      wcz + wd[1] * u * (wl + 0.5) / 2 + wn[1] * v * (wallT + 0.2) / 2,
    ])));
    const along = (t: number, out: number): Vec2 => [ax + wd[0] * t + wn[0] * out, az + wd[1] * t + wn[1] * out];
    const plaqueYaw = Math.atan2(wn[0], wn[1]);
    const face = wallT / 2;
    // White plaques behind the logos.
    const dauT = wl * 0.36, sealT = wl * 0.78;
    const [px1, pz1] = along(dauT, face + 0.03);
    bag.add('white', B(3.1, 2.1, 0.06, px1, 1.75, pz1, wYaw));
    const [px2, pz2] = along(sealT, face + 0.03);
    bag.add('white', B(1.9, 1.9, 0.06, px2, 1.8, pz2, wYaw));
    // Planters at both ends of the wall.
    for (const t of [-0.6, wl + 0.2]) { const [x, z] = along(t, face + 0.9); prop('planter', x, z); }

    // ------------------------------------------------------------ OSM hut at the south end (security / visitor office)
    const hut = building(OSM_HUT);
    const hutRing = hut.footprint.map(toLocal);
    const hutH = 3.3;
    bag.add('stone', kit.prism(hutRing, [], 0, 0.45));
    bag.add('plaster', kit.prism(kit.offsetRing(hutRing, 0.05), [], 0.45, hutH - 0.45));
    kit.parapet(bag, hutRing, hutH, 0.6, 0.2, 'band');
    bag.add('roof', kit.flat(hutRing, [], hutH + 0.02));
    const hutEdges = kit.edges(hutRing, 1);
    for (const e of hutEdges) {
      kit.bandAlong(bag, e, hutH - 0.1, 0.25, 0.2);
      if (e.len >= 4) kit.windowRow(bag, e, { floors: 1, floorH: hutH, spacing: 2.6, w: 1.2, h: 1.2, sill: 1.0, margin: 1.0, chajja: 0.45 });
    }
    const hutRoof = hutRing.reduce((a, p) => [a[0] + p[0] / hutRing.length, a[1] + p[1] / hutRing.length], [0, 0]);
    kit.waterTank(bag, hutRoof[0] - 1, hutH, hutRoof[1] + 1.2, 0.6, 1.1);
    // Door on the long north edge (faces the entry lane, inside the campus).
    const north = hutEdges.filter((e) => e.normal[1] < -0.7).sort((a, b) => b.len - a.len)[0];
    let hutDoor: Vec2 | null = null;
    if (north) {
      const t = Math.min(1.4, north.len / 2);
      kit.door(bag, north, t, 1.1, 2.2);
      hutDoor = toWorld(kit.onEdge(north, t, 0.6));
    }
    colliders.push(hut.footprint);

    // ------------------------------------------------------------ props (instanced, world coords)
    prop('streetLight', 10, splayEnd[1] - 1.8, 0);
    prop('streetLight', 10.5, sS + 1.8, Math.PI);
    prop('lampPost', -7.6, sN + 0.6);
    prop('lampPost', -7.6, sS - 0.4);
    for (const z of [median.s0 + 0.35, median.s1 - 0.35]) prop('bollard', 6.5, z);
    for (const z of [cab.s0 + 0.4, cab.s1 - 0.4]) prop('bollard', cab.x1 + 0.6, z);
    for (const t of [1.2, wl / 2, wl - 1.2]) { const [x, z] = along(t, face + 1.6); prop('bollard', x, z); }
    prop('bollard', 1.2, sS - 0.2);
    prop('planter', 4.6, mz);
    prop('planter', -6.8, mz);
    prop('dustbin', cab.x0 - 0.5, cab.s0 + 0.4);
    prop('parkedBike', -3.2, cab.s0 + 0.9, Math.PI / 2);
    prop('parkedCycle', -3.2, cab.s0 + 2.0, Math.PI / 2);

    // ------------------------------------------------------------ assemble
    const group = bag.toGroup('main-gate');
    const solid = group.children[0];
    group.position.set(O[0], 0, O[1]);
    group.rotation.y = th;

    // Signs and logos (each its own draw call): arch board, DAU logo, DA-IICT seal, cabin sign.
    const arch = kit.signBoard('DHIRUBHAI AMBANI UNIVERSITY', { w: 9.6, h: 0.95, bg: '#1d3266', fg: '#ffffff', sub: 'Formerly DA-IICT · Gandhinagar' });
    arch.position.set(0.52, (beamY0 + beamY1) / 2, beamZ);
    arch.rotation.y = Math.PI / 2;
    const dau = kit.logoPlate('/textures/logos/dau.png', 2.9, 1.86);
    dau.position.set(px1 + wn[0] * 0.1, 1.75, pz1 + wn[1] * 0.1);
    dau.rotation.y = plaqueYaw;
    const seal = kit.logoPlate('/textures/logos/daiict.png', 1.7, 1.7);
    seal.position.set(px2 + wn[0] * 0.1, 1.8, pz2 + wn[1] * 0.1);
    seal.rotation.y = plaqueYaw;
    const cabSign = kit.signBoard('SECURITY', { w: 2.0, h: 0.4, bg: '#1d3266', fg: '#ffffff' });
    cabSign.position.set(cab.x1 + 0.03, 2.47, (cab.s0 + cab.s1) / 2);
    cabSign.rotation.y = Math.PI / 2;
    for (const m of [arch, dau, seal, cabSign]) {
      const mm = m.material as THREE.Material;
      mm.polygonOffset = true; mm.polygonOffsetFactor = -2; mm.polygonOffsetUnits = -2;
    }
    group.add(arch, dau, seal, cabSign);

    const doors = [
      { name: 'Main Gate', pos: O },
      { name: 'Security cabin', pos: toWorld([cab.x0 - 0.8, (cab.s0 + cab.s1) / 2 - 0.6]) },
    ];
    if (hutDoor) doors.push({ name: 'Security office', pos: hutDoor });

    return {
      group,
      colliders,
      cameraBlockers: [solid],
      labels: [{ name: 'Main Gate · DA-IICT', pos: new THREE.Vector3(O[0], 0, O[1]), height: 7.5 }],
      doors,
    };
  },
};

/**
 * Where a fresh entry starts: on the approach road outside the gate, facing in.
 * Uses the same local frame as the build above (+x outward, s along the gate line).
 */
/**
 * The gate's local frame and boom-barrier layout, shared with src/systems/gateCheck.ts. Same numbers as build() above
 * (local +x = outward, +s = along the gate line north -> south, origin = the OSM gate node).
 */
export function gateLayout(campus: Campus) {
  const pts = campus.gate?.points;
  if (!pts || pts.length < 2) return null;
  const first = pts[0], last = pts[pts.length - 1];
  const O: Vec2 = pts.length > 2 ? pts[1] : [(first[0] + last[0]) / 2, (first[1] + last[1]) / 2];
  const dl = Math.hypot(last[0] - first[0], last[1] - first[1]);
  const th = Math.atan2((last[0] - first[0]) / dl, (last[1] - first[1]) / dl);
  const c = Math.cos(th), s = Math.sin(th);
  const toWorld = ([x, z]: Vec2): Vec2 => [O[0] + x * c + z * s, O[1] - x * s + z * c];
  const toLocal = ([wx, wz]: Vec2): Vec2 => { const dx = wx - O[0], dz = wz - O[1]; return [dx * c - dz * s, dx * s + dz * c]; };
  const sN = toLocal(first)[1], sS = toLocal(last)[1];
  const cabS1 = sN + 2.7, PN = { s: cabS1 + 0.85, w: 1.4 }, PS = { s: sS - 0.65, w: 1.3 };
  const exitLane = { s0: PN.s + PN.w / 2, s1: -2.9 }, median = { s0: -2.9, s1: -1.5 }, entryLane = { s0: -1.5, s1: PS.s - PS.w / 2 };
  const mz = (median.s0 + median.s1) / 2;
  /** Boom arms: pivot at local (x, 1.05, s), arm runs `len` m towards +s. */
  const booms = [
    { x: -5.4, s: mz, len: entryLane.s1 - mz - 0.2 },
    { x: -5.4, s: exitLane.s0 + 0.15, len: median.s0 - exitLane.s0 - 0.3 },
  ];
  return { O, th, toWorld, toLocal, sN, sS, booms };
}

export function gateSpawn(campus: Campus): { pos: Vec2; heading: number } | null {
  const pts = campus.gate?.points;
  if (!pts || pts.length < 2) return null;
  const first = pts[0], last = pts[pts.length - 1];
  const O: Vec2 = pts.length > 2 ? pts[1] : [(first[0] + last[0]) / 2, (first[1] + last[1]) / 2];
  const dl = Math.hypot(last[0] - first[0], last[1] - first[1]);
  const th = Math.atan2((last[0] - first[0]) / dl, (last[1] - first[1]) / dl);
  const c = Math.cos(th), s = Math.sin(th);
  const toWorld = ([x, z]: Vec2): Vec2 => [O[0] + x * c + z * s, O[1] - x * s + z * c];
  const sOf = (p: Vec2) => (p[0] - O[0]) * s + (p[1] - O[1]) * c;
  const sN = sOf(first), sS = sOf(last);
  // Centre of the approach road: from the exit lane's north edge to the entry lane's south edge (see build).
  const sMid = (sN + 4.25 + sS - 1.3) / 2;
  const pos = toWorld([22, sMid]), ahead = toWorld([0, sMid]);
  return { pos, heading: Math.atan2(-(ahead[0] - pos[0]), -(ahead[1] - pos[1])) };
}
