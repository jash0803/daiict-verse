/**
 * 🛵 Campus Round (`?game=campus-round`, or the 🛵 ring on the boulevard just inside the Main Gate).
 * Owner request, 2026-12-18: start at the Main Gate, ride the whole loop road on a scooter, and come back to the gate,
 * with obstacles on the way. Route map: refs/features/campus-round/web/owner-route-map.png.
 *
 * Route (real geometry, the same ways roads-paths.ts draws): in on the entry lane of the divided boulevard, clockwise
 * round the Lotus Pond roundabout (keep-left, as in India), south down the connector, the whole loop road (LTs → Lab →
 * CEP → Admin → Faculty Blocks → Resource Centre), clockwise off the roundabout again, and out on the exit lane to the gate.
 *
 * It's a time trial, so lower is better. The scooter throttles itself. ◀ ▶ (A/D or arrows) steer, ● (S, ↓ or Space) brakes.
 * Obstacles sit in one lane at a time, so there is always a way past: cows, traffic cones, a sleeping dog, peacocks
 * crossing, and slow cyclists keeping left. A hit costs speed and +2 s. The 8 real speed breakers (6 on the loop and
 * one on each boulevard lane) must be crossed under 25 km/h, or you bounce and lose speed and +1 s.
 * Riding over the kerb caps your speed. Debug: `?game=campus-round` (+ `&cr-at=<metres>` to start mid-lap).
 */
import { BREAKER_SAFE } from '../world/breakers';
import * as THREE from 'three';
import campusData from '../data/campus.json';
import type { Campus } from '../world/types';
import type { Vec2 } from '../world/geo';
import { makeCharacter } from '../player/character';
import type { Minigame, MinigameContext } from './types';

const TEXT = {
  name: 'Campus Round',
  intro: 'Gate se poora chakkar! ◀ ▶ steer, ● brake. Speed breakers pe dhire.',
  go: 'GO!',
  finish: 'FINISH 🏁',
  breakerAhead: '⚠ Speed breaker! ● brake',
  bump: 'Speed breaker pe uchhle! 🫨 +1 s',
  smooth: 'Smooth ✔',
  kerb: 'Kerb pe mat chadho! 🚧',
  hit: {
    cow: ['Gaay ne rasta roka 🐄 +2 s', 'Moo! Gaay mata ko side do 🐄 +2 s'],
    cones: ['Cones ud gaye 🚧 +2 s', 'Road work hai, bhai 🚧 +2 s'],
    dog: ['Kalu so raha tha! 🐕 +2 s', 'Bhow! 🐕 +2 s'],
    peacock: ['Mor naraz ho gaya 🦚 +2 s', 'Peacock ka right of way hai 🦚 +2 s'],
    cyclist: ['Cycle waale ko thok diya 🚲 +2 s', 'Oye! Dekh ke chala 🚲 +2 s'],
  } as Record<Kind, string[]>,
  detail: (hits: number, bumps: number) => hits + bumps === 0 ? 'Clean lap! Zero hits 🧼' : `${hits} hit${hits === 1 ? '' : 's'} · ${bumps} breaker bump${bumps === 1 ? '' : 's'}`,
};

type Kind = 'cow' | 'cones' | 'dog' | 'peacock' | 'cyclist';

const VMAX = 15, ACCEL = 5, BRAKE = 14, KERB_VMAX = 6.5;
const STEER = 5.5, DRIFT = 1; // drift: share of the corner's v²·k that pushes you outward
const HIT_PENALTY = 2, BUMP_PENALTY = 1;
const Y = 0.12; // asphalt top (roads-paths Y_ROAD)
const COUNT_S = 3;
const START_S = 9; // the start line sits this far in, so the chase camera has road behind it
/** Dev: `&cr-at=<metres>` starts the lap that far along, already riding (for screenshots). */
const AT = import.meta.env.DEV ? Number(new URLSearchParams(location.search).get('cr-at')) || 0 : 0;
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const damp = (cur: number, to: number, rate: number, dt: number) => cur + (to - cur) * (1 - Math.exp(-rate * dt));

// ------------------------------------------------------------------ route
/** OSM way 119753637 (the roundabout), as in roads-paths.ts. Index order runs clockwise on the map (north up). */
const ROUNDABOUT: Vec2[] = [
  [7.92, -6.29], [12.03, -1.41], [14.45, 4.46], [14.63, 10.66], [14.15, 12.39], [13.03, 16.56], [9.67, 21.69], [4.88, 25.55],
  [-0.87, 27.75], [-7.03, 28.11], [-12.98, 26.55], [-18.67, 22.8], [-22.74, 17.36], [-24.69, 10.87], [-24.31, 4.11],
  [-21.65, -2.13], [-17.02, -7.1], [-10.96, -10.2], [-4.18, -11.09], [2.47, -9.63], [5.67, -7.68],
];
const LOOP = 119753633, CONNECTOR = 1416039837;
/** Real speed breakers (roads-paths.ts breakerSpots + one on each boulevard lane, 14 m from the roundabout). */
const BREAKERS: Vec2[] = [[10.5, -40], [-77, -130], [-161, -25], [-127, 120], [-50, 277.6], [27.2, 185], [27.6, 12.5], [27.6, 4.45]];

interface Route { x: Float32Array; z: Float32Array; tx: Float32Array; tz: Float32Array; w: Float32Array; k: Float32Array; n: number; L: number }

/** Boulevard lane centreline: z at the roundabout end, easing onto the gate lane over the last ~30 m (as roads-paths.ts does). */
function lane(zWest: number, zGate: number, xGate: number, inbound: boolean): [Vec2, number][] {
  const pts: [Vec2, number][] = [];
  for (let x = 14; x <= xGate; x += 3) {
    const t = Math.min(1, Math.max(0, (x - 32) / (xGate - 4 - 32)));
    pts.push([[x, zWest + (zGate - zWest) * t * t * (3 - 2 * t)], 4]);
  }
  return inbound ? pts.reverse() : pts;
}

function buildRoute(): Route {
  const campus = campusData as unknown as Campus;
  const way = (id: number) => campus.paths.find((p) => p.id === id)?.points ?? [];
  const XG = 71; // just inside the gate apron
  const raw: [Vec2, number][] = [
    ...lane(12.5, 8.2, XG, true),                                           // in on the entry lane
    ...ROUNDABOUT.slice(4, 11).map((p) => [p, 7] as [Vec2, number]),        // roundabout: east → south-west (clockwise)
    ...[...way(CONNECTOR)].reverse().map((p) => [p, 6] as [Vec2, number]),  // connector south to the loop
    ...[...way(LOOP)].reverse().map((p) => [p, 6] as [Vec2, number]),       // the whole loop road
    ...[ROUNDABOUT[20], ROUNDABOUT[0], ROUNDABOUT[1], ROUNDABOUT[2]].map((p) => [p, 7] as [Vec2, number]), // north-east → east
    ...lane(4.45, 2.4, XG, false),                                          // out on the exit lane
  ];
  // Drop near-duplicates where ways join, then smooth corners (Chaikin, endpoints kept).
  let pts = raw.filter((p, i) => i === 0 || Math.hypot(p[0][0] - raw[i - 1][0][0], p[0][1] - raw[i - 1][0][1]) > 0.8);
  for (let it = 0; it < 3; it++) {
    const out: [Vec2, number][] = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, wa] = pts[i], [b, wb] = pts[i + 1];
      out.push([[a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], wa * 0.75 + wb * 0.25]);
      out.push([[a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75], wa * 0.25 + wb * 0.75]);
    }
    out.push(pts[pts.length - 1]);
    pts = out;
  }
  // Resample every 1 m.
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0][0] - pts[i - 1][0][0], pts[i][0][1] - pts[i - 1][0][1]));
  const L = cum[cum.length - 1], n = Math.floor(L) + 1;
  const r: Route = { x: new Float32Array(n), z: new Float32Array(n), tx: new Float32Array(n), tz: new Float32Array(n), w: new Float32Array(n), k: new Float32Array(n), n, L };
  let j = 0;
  for (let i = 0; i < n; i++) {
    const s = Math.min(i, L);
    while (j < cum.length - 2 && cum[j + 1] < s) j++;
    const f = cum[j + 1] > cum[j] ? (s - cum[j]) / (cum[j + 1] - cum[j]) : 0;
    r.x[i] = pts[j][0][0] + (pts[j + 1][0][0] - pts[j][0][0]) * f;
    r.z[i] = pts[j][0][1] + (pts[j + 1][0][1] - pts[j][0][1]) * f;
    r.w[i] = pts[j][1] + (pts[j + 1][1] - pts[j][1]) * f;
  }
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2);
    const dx = r.x[b] - r.x[a], dz = r.z[b] - r.z[a], l = Math.hypot(dx, dz) || 1;
    r.tx[i] = dx / l; r.tz[i] = dz / l;
  }
  // Signed curvature, positive = bending to the rider's right (right = (-tz, tx)).
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 3), b = Math.min(n - 1, i + 3);
    r.k[i] = ((r.tx[b] - r.tx[a]) * -r.tz[i] + (r.tz[b] - r.tz[a]) * r.tx[i]) / Math.max(1, b - a);
  }
  return r;
}

/** Sample the route at arc length s with lateral offset d (+ = rider's right). */
function sample(r: Route, s: number, d: number, out: { x: number; z: number; tx: number; tz: number; w: number; k: number }) {
  const c = Math.min(r.n - 1.001, Math.max(0, s)), i = Math.floor(c), f = c - i, j = Math.min(r.n - 1, i + 1);
  const L = (a: Float32Array) => a[i] + (a[j] - a[i]) * f;
  const tx = L(r.tx), tz = L(r.tz), l = Math.hypot(tx, tz) || 1;
  out.tx = tx / l; out.tz = tz / l;
  out.x = L(r.x) - out.tz * d;
  out.z = L(r.z) + out.tx * d;
  out.w = L(r.w); out.k = L(r.k);
  return out;
}

function nearestS(r: Route, p: Vec2) {
  let best = 0, bd = Infinity;
  for (let i = 0; i < r.n; i++) { const d = Math.hypot(r.x[i] - p[0], r.z[i] - p[1]); if (d < bd) { bd = d; best = i; } }
  return { s: best, d: bd };
}

// ------------------------------------------------------------------ obstacles
interface Obstacle {
  kind: Kind;
  s: number;
  d: number;
  halfLat: number;
  halfLong: number;
  obj: THREE.Object3D;
  hit: boolean;
  hitT: number;
  phase: number;
  rider?: ReturnType<typeof makeCharacter>;
}

const CSS = `
.cr-time{position:absolute;top:58px;left:50%;transform:translateX(-50%);padding:2px 14px;border-radius:10px;background:rgba(28,20,16,.82);color:#ffd36b;font:800 28px ui-monospace,Menlo,monospace;letter-spacing:1px;pointer-events:none;font-variant-numeric:tabular-nums}
.cr-pen{display:block;text-align:center;font:600 12px system-ui,sans-serif;color:#ff8b6b;letter-spacing:0}
.cr-bar{position:absolute;top:120px;left:50%;transform:translateX(-50%);width:min(260px,60vw);height:8px;border-radius:6px;background:rgba(28,20,16,.55);overflow:hidden;pointer-events:none}
.cr-bar i{display:block;height:100%;width:0;background:linear-gradient(90deg,#f2c14e,#e2603f);border-radius:6px}
.cr-speed{position:absolute;right:18px;top:58px;padding:4px 10px;border-radius:10px;background:rgba(28,20,16,.75);color:#fff;font:700 18px ui-monospace,Menlo,monospace;pointer-events:none}
.cr-speed small{font-size:11px;opacity:.7;margin-left:3px}
.cr-count{position:absolute;top:34%;left:50%;transform:translate(-50%,-50%);font:italic 600 110px Fraunces,serif;color:#fff;text-shadow:0 6px 30px rgba(0,0,0,.5);pointer-events:none}
.cr-hint{position:absolute;top:142px;left:50%;transform:translateX(-50%);padding:5px 12px;border-radius:10px;background:#e2603f;color:#fff;font:700 14px system-ui,sans-serif;white-space:nowrap;pointer-events:none;animation:cr-blink .5s infinite alternate}
.cr-tip{position:absolute;bottom:130px;left:50%;transform:translateX(-50%);padding:6px 12px;border-radius:10px;background:rgba(28,20,16,.7);color:#fff;font:600 13px system-ui,sans-serif;text-align:center;max-width:86vw;pointer-events:none}
@keyframes cr-blink{to{opacity:.6}}
`;
const STYLE_ID = 'mg-campus-round-style';

export function create(ctx: MinigameContext): Minigame {
  const route = buildRoute();
  const group = new THREE.Group();
  group.name = 'campus-round';
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const G = <T extends THREE.BufferGeometry>(g: T) => { geos.push(g); return g; };
  const M = (color: string, glow = 0.18) => { const m = new THREE.MeshLambertMaterial({ color, emissive: new THREE.Color(color).multiplyScalar(glow) }); mats.push(m); return m; };
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; return o; };
  const tmp = { x: 0, z: 0, tx: 0, tz: 1, w: 6, k: 0 };

  // ---- the player's scooter
  const me = makeCharacter(ctx.look());
  me.setVehicle('scooter');
  group.add(me.root);

  // ---- start / finish lines: chequered strips across the boulevard lanes
  const checker = (() => {
    const c = Object.assign(document.createElement('canvas'), { width: 64, height: 16 });
    const g = c.getContext('2d')!;
    for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#111' : '#f4f1e8'; g.fillRect(i * 4, j * 4, 4, 4); }
    const t = new THREE.CanvasTexture(c);
    t.magFilter = THREE.NearestFilter;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const lineMat = new THREE.MeshBasicMaterial({ map: checker });
  mats.push(lineMat);
  const lineAt = (s: number) => {
    sample(route, s, 0, tmp);
    const m = new THREE.Mesh(G(new THREE.PlaneGeometry(tmp.w + 0.4, 1.0).rotateX(-Math.PI / 2)), lineMat);
    m.position.set(tmp.x, Y + 0.04, tmp.z);
    m.rotation.y = Math.atan2(tmp.tx, tmp.tz) + Math.PI / 2;
    group.add(m);
  };
  lineAt(START_S + 1.2);
  lineAt(route.L - 4);

  // ---- shared obstacle parts
  const cowM = M('#ece6da'), cowSpotM = M('#3b302a'), hornM = M('#d8cdb2'), coneM = M('#ff7a1a', 0.35), stripeM = M('#f8f6ef', 0.3);
  const dogM = M('#b07a45'), peaBodyM = M('#1f5fb0', 0.3), peaTailM = M('#2f8f5a', 0.3), peaEyeM = M('#e8c34a', 0.4);
  peaTailM.side = THREE.DoubleSide;
  const box = (w: number, h: number, d: number) => G(new THREE.BoxGeometry(w, h, d));

  /** Obstacles are built with local +z along the road (rotation.y = the road's yaw). */
  function cow() {
    const g = new THREE.Group(), body = new THREE.Group();
    // Standing across the lane, facing the kerb: long axis along local x.
    body.add(mesh(box(1.5, 0.75, 0.6), cowM, 0, 1.05, 0));
    body.add(mesh(box(0.42, 0.32, 0.62), cowSpotM, -0.25, 1.22, 0));
    body.add(mesh(box(0.45, 0.42, 0.38), cowM, 0.9, 1.3, 0));
    body.add(mesh(G(new THREE.ConeGeometry(0.05, 0.22, 5)), hornM, 0.95, 1.6, 0.14), mesh(G(new THREE.ConeGeometry(0.05, 0.22, 5)), hornM, 0.95, 1.6, -0.14));
    for (const [x, z] of [[-0.6, -0.22], [-0.6, 0.22], [0.55, -0.22], [0.55, 0.22]]) body.add(mesh(box(0.14, 0.7, 0.14), cowM, x, 0.35, z));
    body.add(mesh(box(0.06, 0.5, 0.06), cowSpotM, -0.78, 0.9, 0));
    g.add(body);
    return g;
  }
  function cones() {
    const g = new THREE.Group();
    for (const x of [-0.8, 0, 0.8]) {
      const c = new THREE.Group();
      c.add(mesh(box(0.42, 0.05, 0.42), coneM, 0, 0.025, 0));
      c.add(mesh(G(new THREE.ConeGeometry(0.2, 0.7, 10)), coneM, 0, 0.38, 0));
      c.add(mesh(G(new THREE.CylinderGeometry(0.1, 0.13, 0.12, 10)), stripeM, 0, 0.42, 0));
      c.position.x = x;
      g.add(c);
    }
    return g;
  }
  function dog() {
    const g = new THREE.Group();
    g.add(mesh(box(0.3, 0.26, 0.75), dogM, 0, 0.14, 0));
    g.add(mesh(box(0.24, 0.22, 0.28), dogM, 0.05, 0.13, 0.48));
    g.add(mesh(box(0.06, 0.1, 0.06), dogM, 0.12, 0.28, 0.48), mesh(box(0.06, 0.1, 0.06), dogM, -0.02, 0.28, 0.48));
    g.add(mesh(box(0.06, 0.06, 0.35), dogM, 0.12, 0.1, -0.5));
    g.rotation.y = 0.5;
    return g;
  }
  function peacock() {
    const g = new THREE.Group();
    const body = mesh(G(new THREE.SphereGeometry(0.22, 10, 8)), peaBodyM, 0, 0.55, 0);
    body.scale.set(1, 1, 1.4);
    g.add(body);
    g.add(mesh(G(new THREE.CylinderGeometry(0.05, 0.08, 0.45, 6)), peaBodyM, 0, 0.85, 0.16));
    g.add(mesh(G(new THREE.SphereGeometry(0.08, 8, 6)), peaBodyM, 0, 1.08, 0.2));
    g.add(mesh(G(new THREE.ConeGeometry(0.02, 0.1, 4).rotateX(Math.PI / 2)), peaEyeM, 0, 1.08, 0.3));
    const tail = mesh(G(new THREE.CircleGeometry(0.75, 14, Math.PI * 0.15, Math.PI * 0.7)), peaTailM, 0, 0.5, -0.25);
    tail.rotation.x = -0.35;
    g.add(tail);
    for (const x of [-0.07, 0.07]) g.add(mesh(box(0.03, 0.42, 0.03), hornM, x, 0.21, 0));
    return g;
  }
  const SHIRTS = ['#c0392b', '#2e86ab', '#f1c40f', '#27ae60', '#8e44ad', '#e67e22', '#ecf0f1'];

  // ---- lay the obstacles out along the route (one lane at a time, never on a breaker)
  const breakerS = BREAKERS.map((p) => nearestS(route, p)).filter((b) => b.d < 9).map((b) => b.s).sort((a, b) => a - b);
  const obstacles: Obstacle[] = [];
  let cyclists = 0;
  for (let s = 70; s < route.L - 60; s += 26 + Math.random() * 22) {
    if (breakerS.some((b) => Math.abs(b - s) < 14)) continue;
    sample(route, s, 0, tmp);
    if (tmp.w < 5) continue; // keep the narrow boulevard lanes clear
    const roll = Math.random();
    let kind: Kind = roll < 0.26 ? 'cones' : roll < 0.48 ? 'cow' : roll < 0.62 ? 'dog' : roll < 0.78 ? 'peacock' : 'cyclist';
    if (kind === 'cyclist' && cyclists >= 4) kind = 'cones';
    const side = Math.random() < 0.5 ? -1 : 1;
    const laneD = side * tmp.w / 4;
    let o: Obstacle;
    if (kind === 'cow') o = { kind, s, d: laneD, halfLat: 1.0, halfLong: 0.4, obj: cow(), hit: false, hitT: 0, phase: 0 };
    else if (kind === 'cones') o = { kind, s, d: laneD, halfLat: 1.05, halfLong: 0.3, obj: cones(), hit: false, hitT: 0, phase: 0 };
    else if (kind === 'dog') o = { kind, s, d: laneD * 0.9, halfLat: 0.45, halfLong: 0.45, obj: dog(), hit: false, hitT: 0, phase: 0 };
    else if (kind === 'peacock') o = { kind, s, d: 0, halfLat: 0.35, halfLong: 0.35, obj: peacock(), hit: false, hitT: 0, phase: Math.random() * Math.PI * 2 };
    else {
      cyclists++;
      const rider = makeCharacter({ shirt: pick(SHIRTS), skin: pick(['#c99b77', '#a8774f', '#8d5a3b', '#e0b48f']), pants: pick(['#1f2a38', '#3a3a3a', '#5b4a3a']) });
      rider.setVehicle('cycle');
      rider.setBikeColor(pick(['#2b2b2b', '#1d4e89', '#8a1c1c', '#3f6f3f']));
      // Keeps left (Indian roads): you overtake on the right.
      o = { kind, s, d: -tmp.w / 4, halfLat: 0.4, halfLong: 0.9, obj: rider.root, hit: false, hitT: 0, phase: 0, rider };
    }
    group.add(o.obj);
    obstacles.push(o);
  }

  // ---- DOM
  const ui = document.createElement('div');
  ui.innerHTML = `<div class="cr-time">0:00.0<span class="cr-pen"></span></div><div class="cr-bar"><i></i></div><div class="cr-speed">0<small>km/h</small></div><div class="cr-count"></div><div class="cr-hint" hidden></div><div class="cr-tip">${TEXT.intro}</div>`;
  const timeEl = ui.querySelector<HTMLDivElement>('.cr-time')!;
  const barEl = ui.querySelector<HTMLElement>('.cr-bar i')!;
  const speedEl = ui.querySelector<HTMLDivElement>('.cr-speed')!;
  const countEl = ui.querySelector<HTMLDivElement>('.cr-count')!;
  const hintEl = ui.querySelector<HTMLDivElement>('.cr-hint')!;
  const tipEl = ui.querySelector<HTMLDivElement>('.cr-tip')!;

  // ---- state
  let phase: 'count' | 'ride' | 'done' = 'count';
  let count = COUNT_S, t = 0, doneT = 0;
  let s = START_S, d = 0, v = 0, latV = 0, prevHeading = 0, turnRate = 0, wobble = 0, hop = 0, hopV = 0;
  let hits = 0, bumps = 0, penalty = 0, kerbToastT = 0, nextBreaker = 0, final = 0, sent = false;
  const hidden: THREE.Object3D[] = [];
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
  let camInit = false;

  const fmt = (sec: number) => { const m = Math.floor(sec / 60); return `${m}:${(sec - m * 60).toFixed(1).padStart(4, '0')}`; };
  const par = Math.round(route.L / 12.5 + 8);

  function hitObstacle(o: Obstacle) {
    o.hit = true;
    o.hitT = 0;
    hits++;
    penalty += HIT_PENALTY;
    v *= 0.2;
    latV = -Math.sign(o.d - d || 1) * 3; // bounced away from it
    wobble = 1;
    ctx.toast(pick(TEXT.hit[o.kind]), '💥');
    navigator.vibrate?.(120);
  }

  function placeObstacle(o: Obstacle, dt: number) {
    if (o.kind === 'cyclist' && !o.hit) o.s += 4.2 * dt;
    if (o.kind === 'peacock' && !o.hit) {
      const half = route.w[Math.min(route.n - 1, Math.floor(o.s))] / 2 - 0.6;
      const prev = o.d;
      o.d = half * Math.sin(t * 0.7 + o.phase);
      o.obj.userData.dir = Math.sign(o.d - prev) || o.obj.userData.dir || 1;
    }
    const knock = o.hit ? Math.min(1, o.hitT / 0.5) : 0;
    const shove = o.hit && o.kind !== 'cones' ? (o.d >= d ? 1 : -1) * knock * 2.2 : 0;
    sample(route, o.s, o.d + shove, tmp);
    o.obj.position.set(tmp.x, Y, tmp.z);
    const yaw = Math.atan2(tmp.tx, tmp.tz);
    if (o.kind === 'cyclist') {
      o.obj.rotation.y = yaw + Math.PI; // character forward is −z
      o.rider!.animate(dt, o.hit ? 0 : 4.2, 0);
    } else if (o.kind === 'peacock') o.obj.rotation.y = yaw + (o.obj.userData.dir > 0 ? Math.PI / 2 : -Math.PI / 2);
    else o.obj.rotation.y = yaw;
    if (o.kind === 'cones' && o.hit) for (const [i, c] of o.obj.children.entries()) { c.rotation.z = knock * (i - 1 || 1) * 1.5; c.position.y = 0; }
    if (o.kind === 'peacock' && o.hit) o.obj.position.y = Y + Math.sin(knock * Math.PI) * 1.4;
  }

  return {
    name: TEXT.name,
    icon: '🛵',
    unit: 's',
    lowerIsBetter: true,

    enter() {
      if (!document.getElementById(STYLE_ID)) document.head.appendChild(Object.assign(document.createElement('style'), { id: STYLE_ID, textContent: CSS }));
      ctx.root.appendChild(ui);
      ctx.scene.add(group);
      // A fixed course: hide festival props and quest/shop beams so nothing else sits on the road.
      for (const name of ['events', 'systems-markers']) {
        const o = ctx.scene.getObjectByName(name);
        if (o && o.visible) { o.visible = false; hidden.push(o); }
      }
      ctx.pad(['left', 'right', 'action']);
      ctx.hud(`🛵 0% · par ${fmt(par)}`);
      if (AT) { s = Math.min(route.L - 10, AT); v = VMAX * 0.8; phase = 'ride'; countEl.textContent = ''; nextBreaker = breakerS.findIndex((b) => b > s); if (nextBreaker < 0) nextBreaker = breakerS.length; }
      if (import.meta.env.DEV) console.info(`[campus-round] route ${route.L.toFixed(0)} m, ${obstacles.length} obstacles, ${breakerS.length} breakers, par ${par}s`);
    },

    update(dt, _time, input) {
      dt = Math.min(dt, 0.05);
      // ---- countdown
      if (phase === 'count') {
        count -= dt;
        countEl.textContent = count > 0 ? String(Math.ceil(count)) : TEXT.go;
        if (count <= 0) { phase = 'ride'; setTimeout(() => { if (countEl.textContent === TEXT.go) countEl.textContent = ''; }, 700); setTimeout(() => tipEl.remove(), 3500); }
      }
      if (phase === 'ride') t += dt;

      // ---- rider
      sample(route, s, d, tmp);
      const half = tmp.w / 2;
      const steer = (input.held('right') ? 1 : 0) - (input.held('left') ? 1 : 0);
      const braking = input.held('action') || input.held('down');
      const onKerb = Math.abs(d) > half - 0.35;
      if (phase === 'ride') {
        const cap = onKerb ? KERB_VMAX : VMAX;
        if (braking) v = Math.max(0, v - BRAKE * dt);
        else if (v < cap) v = Math.min(cap, v + ACCEL * dt * (1 - v / (cap * 1.15)));
        else v = damp(v, cap, 3, dt);
        if (onKerb && v > KERB_VMAX + 0.5 && (kerbToastT -= dt) <= 0) { kerbToastT = 4; ctx.toast(TEXT.kerb, '⚠️'); }
      } else if (phase === 'done') v = damp(v, 0, 2, dt);
      latV = damp(latV, steer * STEER * Math.min(1, 0.3 + v / 6), 9, dt);
      latV -= tmp.k * v * v * DRIFT * dt; // corners push you outward; brake for the roundabout
      d += latV * dt;
      const lim = half + 0.9;
      if (Math.abs(d) > lim) { d = Math.sign(d) * lim; latV *= -0.3; }
      const sPrev = s;
      s = Math.min(route.L, s + v * dt);

      // ---- speed breakers
      while (nextBreaker < breakerS.length && breakerS[nextBreaker] <= sPrev) nextBreaker++;
      const nb = breakerS[nextBreaker];
      if (nb !== undefined && s >= nb) {
        nextBreaker++;
        if (v > BREAKER_SAFE) { bumps++; penalty += BUMP_PENALTY; v *= 0.45; hopV = 3.2; wobble = 0.7; ctx.toast(TEXT.bump, '🫨'); navigator.vibrate?.(80); }
        else { hopV = 1.2; ctx.toast(TEXT.smooth, '✔️'); }
      }
      const warn = phase === 'ride' && nb !== undefined && nb - s < 35 && nb - s > 0 && v > BREAKER_SAFE;
      if (hintEl.hidden === warn) { hintEl.hidden = !warn; hintEl.textContent = TEXT.breakerAhead; }
      hopV -= 14 * dt; hop = Math.max(0, hop + hopV * dt); if (hop === 0 && hopV < 0) hopV = 0;

      // ---- obstacles
      for (const o of obstacles) {
        const near = Math.abs(o.s - s) < 160;
        o.obj.visible = near;
        if (!near) continue;
        if (o.hit) o.hitT += dt;
        placeObstacle(o, dt);
        if (!o.hit && phase === 'ride' && Math.abs(o.s - s) < o.halfLong + 0.85 && Math.abs(o.d - d) < o.halfLat + 0.35) hitObstacle(o);
      }

      // ---- pose the scooter
      sample(route, s, d, tmp);
      const fwdX = tmp.tx * Math.max(v, 1) + -tmp.tz * latV, fwdZ = tmp.tz * Math.max(v, 1) + tmp.tx * latV;
      const heading = Math.atan2(-fwdX, -fwdZ);
      const dh = Math.atan2(Math.sin(heading - prevHeading), Math.cos(heading - prevHeading));
      turnRate = damp(turnRate, dt > 0 ? dh / dt : 0, 10, dt);
      prevHeading = heading;
      wobble = Math.max(0, wobble - dt * 1.4);
      me.root.position.set(tmp.x, Y + hop, tmp.z);
      me.root.rotation.y = heading + Math.sin(t * 30) * 0.15 * wobble;
      me.animate(dt, v, turnRate + Math.sin(t * 22) * 2 * wobble);

      // ---- HUD
      const total = t + penalty;
      if (phase !== 'done') {
        timeEl.firstChild!.textContent = fmt(total);
        (timeEl.lastChild as HTMLElement).textContent = penalty ? `incl. +${penalty} s penalties` : '';
      }
      const prog = Math.max(0, (s - START_S) / (route.L - 4 - START_S));
      barEl.style.width = `${prog * 100}%`;
      speedEl.firstChild!.textContent = String(Math.round(v * 3.6));
      ctx.hud(`🛵 ${Math.round(prog * 100)}% · 💥 ${hits + bumps} · par ${fmt(par)}`);

      // ---- finish
      if (phase === 'ride' && s >= route.L - 4) {
        phase = 'done';
        final = Math.round(total * 10) / 10;
        countEl.textContent = TEXT.finish;
        hintEl.hidden = true;
      }
      if (phase === 'done' && !sent && (doneT += dt) > 1.6) { sent = true; ctx.finish(); }
    },

    camera(cam, dt) {
      sample(route, s - 7.5, d * 0.6, tmp);
      const want = new THREE.Vector3(tmp.x, Y + 3.3 + hop * 0.5, tmp.z);
      sample(route, s + 9, d * 0.5, tmp);
      const look = new THREE.Vector3(tmp.x, Y + 1.1, tmp.z);
      if (!camInit) { camPos.copy(want); camLook.copy(look); camInit = true; }
      camPos.lerp(want, 1 - Math.exp(-7 * dt));
      camLook.lerp(look, 1 - Math.exp(-9 * dt));
      cam.position.copy(camPos);
      if (wobble > 0) cam.position.x += Math.sin(t * 47) * 0.12 * wobble;
      cam.lookAt(camLook);
      return true;
    },

    exit() {
      ctx.scene.remove(group);
      for (const o of hidden) o.visible = true;
      group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) { m.geometry.dispose(); for (const mt of ([] as THREE.Material[]).concat(m.material)) mt.dispose(); }
      });
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
      checker.dispose();
      ui.remove();
    },

    score() {
      return { score: final || Math.round((t + penalty) * 10) / 10, detail: TEXT.detail(hits, bumps) };
    },

    reward(score) {
      return { rupees: Math.max(5, Math.min(60, Math.round((par + 40 - score) * 0.8))), xp: 20 + Math.max(0, Math.min(40, Math.round((par + 40 - score) / 2))) };
    },
  };
}
