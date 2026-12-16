/**
 * D7 · Uttarayan (14 Jan), the kite festival. Loaded by the events engine (src/systems/events.ts) only while the
 * `uttarayan` event is live, so it costs nothing the rest of the year.
 *
 * Builds:
 *  - **Terrace flyers.** Two kite flyers on the roof of every hostel (wings A–H, Block L & M, HoR Women) and a few
 *    on the Ground where the engine gathers the crowd. Each faces downwind, one arm raised on the string, the other
 *    holding the *firki* (spool).
 *  - **Kites** on strings for every flyer, swaying in the wind, plus a sky full of far-off kites from the city
 *    (no strings). At night they glow faintly, like *tukkal* lanterns.
 *  - **Kite fights.** Every 10–18 s one kite near you gets cut: a "Kai po che!" toast from the winning terrace, and
 *    the *kati patang* drifts down to land somewhere close to you, with a pulsing ring under its landing spot.
 *  - **Kite-catch collectible.** Walk or cycle into a falling (below head height) or landed kite to catch it:
 *    +10 XP and ₹5 for the first 10 catches each IST day, and a lifetime count kept in localStorage
 *    (`daiict-verse:uttarayan`). Landed kites blow away after 45 s.
 *  - Walking under a hostel for the first time gives one shouted terrace line (once per hostel per load).
 *
 * Kites here are self-contained, so this doesn't wait for C2 (festive-dressing). If C2 lands its own date-driven
 * kites later, it can skip them while this event is live.
 *
 * Draw calls: 5 (flyer clothes, flyer skin, kites, strings, landing rings). No shadow casters.
 * Per frame: ~60 instance matrices and ~30 string segments. Debug: `?event=uttarayan` (engine flag) forces it;
 * `?uttarayan=hostels` (dev only) puts you under the A–B wing terraces; `?uttarayan=cut` cuts a kite near you every
 * 4 s (and drops it in 4 s); `?uttarayan=reset` forgets your catch count.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { EventContext, EventStage } from '../systems/events';
import { istDay } from '../systems/save';
import { mulberry32, pointInRing, ringCentroid, type Ring, type Vec2 } from '../world/geo';

// ---------------------------------------------------------------- text (Hinglish/Gujarati, same tone as lines.ts)
// UNVERIFIED tone check for the owner: Gujarati phrases below are everyday Uttarayan shouts, spelt in Roman.
const TEXT = {
  /** Shouted by the terrace that cut a kite. */
  win: [
    'Kai po che!',
    'Kaaaai po che!! 🎉',
    'Lapet, lapet! … Kai po che!',
    'E kaapyo! Kai po che!',
    'Khambhat no manjo, bhai. Kai po che!',
  ],
  /** And the one that lost it. */
  lose: [
    'Arre, manjo dhilo hato…',
    'Meri patang! Baar rupiya ni hati 😭',
    'Dheel kem aapi? Have jo.',
    'Chalo, navi patang kaado.',
  ],
  falling: 'Ek kati patang neeche aavi rahi che. Pakad le! 🪁',
  caught: (n: number) => `Patang pakdi! Total ${n} ${n === 1 ? 'kite' : 'kites'} caught.`,
  caughtNoPay: (n: number) => `Patang pakdi! (${n} caught.) Aaj na inaam puraa, pan shaan to che.`,
  milestone: { 5: 'Paanch patang! Terrace waale tane bulaave che.', 20: 'Vees patang! Asli patang-baaz.' } as Record<number, string>,
  blownAway: 'Patang udi gayi… aavti vakhte jaldi.',
  /** Shouted down from a hostel terrace the first time you walk under it. */
  terrace: [
    'Upar aavi ja! Undhiyu ane jalebi che.',
    'Dheel de, dheel de!',
    'Firki pakad ne, mara haath dukhe che.',
    'Chashma pehri le, taddko bahu che.',
    'Aa vakhte terrace pe speaker pan che. Kai po che!',
    'Chikki khaavi che? Til ni ke shing ni?',
  ],
};

// ---------------------------------------------------------------- tuning
const HOSTELS: { id: string; roof: number }[] = [
  ...'ABCDEFGH'.split('').map((L) => ({ id: `wing-${L}`, roof: 10.5 })), // boys-hostels.ts: PL + 3 × 3.35
  { id: 'wing-LM', roof: 10 },
  { id: 'wing-HORW', roof: 7 },
];
const GROUND_FLYERS = 6;
const CITY_KITES = 14;
const LOOSE = 3;                        // cut kites in the air or on the ground at once
const WIND: Vec2 = [-0.55, 0.835];      // kites fly downwind of their flyer (normalised)
const KITE_SCALE = 2.2;                 // game exaggeration so they read from the ground
const FALL_S = 13, LANDED_S = 45, RELAUNCH_DELAY = 5, RELAUNCH_S = 7;
const CATCH_R = 2.4, CATCH_Y = 3.2;
const CUT_NEAR = 170;                   // only cut kites whose flyer is this close to you
const PAID_PER_DAY = 10;
const KEY = 'daiict-verse:uttarayan';
const SHIRTS = ['#e03131', '#1971c2', '#f08c00', '#2f9e44', '#f8f9fa', '#7048e8', '#e64980', '#0c8599', '#fab005', '#495057'];
const KITES = ['#e03131', '#f08c00', '#fab005', '#2f9e44', '#1c7ed6', '#7048e8', '#e64980', '#f8f9fa', '#0ca678', '#d6336c'];

const params = new URLSearchParams(location.search);
const FLAG = params.get('uttarayan');
const FALL = FLAG === 'cut' ? 4 : FALL_S; // the debug flag also speeds up the fall for screenshots

// ---------------------------------------------------------------- geometry helpers
const tmpC = new THREE.Color();
function paint(g: THREE.BufferGeometry, color: string): THREE.BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(ng.attributes)) if (k !== 'position' && k !== 'normal') ng.deleteAttribute(k);
  tmpC.set(color);
  const n = ng.getAttribute('position').count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c[i * 3] = tmpC.r; c[i * 3 + 1] = tmpC.g; c[i * 3 + 2] = tmpC.b; }
  ng.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return ng;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

/** Local frame: feet at the origin, facing +z. The right arm is raised on the string; the hand is at HAND. */
const ARM_UP = 0.95; // radians above horizontal
const SHOULDER = new THREE.Vector3(-0.27, 1.42, 0.02);
const HAND = SHOULDER.clone().add(new THREE.Vector3(0, Math.sin(ARM_UP), Math.cos(ARM_UP)).multiplyScalar(0.62));

function clothesGeo() {
  return mergeGeometries([
    paint(box(0.16, 0.82, 0.2, -0.11, 0.41, 0), '#3b3f46'),   // legs (trousers stay dark under any shirt tint)
    paint(box(0.16, 0.82, 0.2, 0.11, 0.41, 0), '#3b3f46'),
    paint(box(0.46, 0.62, 0.26, 0, 1.13, 0), '#ffffff'),      // shirt: tinted per instance
    paint(box(0.48, 0.1, 0.5, 0, 1.92, 0.06), '#ffffff'),     // cap
  ]);
}
function skinGeo() {
  const arm = new THREE.BoxGeometry(0.1, 0.62, 0.1).translate(0, 0.31, 0).rotateX(Math.PI / 2 - ARM_UP).translate(SHOULDER.x, SHOULDER.y, SHOULDER.z);
  const fore = new THREE.BoxGeometry(0.1, 0.1, 0.38).translate(0.27, 1.2, 0.2);
  const firki = new THREE.CylinderGeometry(0.11, 0.11, 0.22, 10).rotateZ(Math.PI / 2).translate(0.2, 1.2, 0.42);
  return mergeGeometries([
    paint(new THREE.SphereGeometry(0.17, 10, 8).translate(0, 1.66, 0), '#b9825a'),
    paint(arm, '#b9825a'),
    paint(new THREE.BoxGeometry(0.1, 0.3, 0.1).translate(0.27, 1.25, 0), '#b9825a'),
    paint(fore, '#b9825a'),
    paint(firki, '#c92a2a'),
  ]);
}
/** A *patang*: a diamond in the XY plane (facing +z), two-tone panels, a small tail. */
function kiteGeo() {
  const T = 0.62, R = 0.48, B = -0.55, Y = 0.12;
  const pos = [
    0, T, 0, -R, Y, 0, 0, Y * 0.6, 0.02,   0, T, 0, 0, Y * 0.6, 0.02, R, Y, 0,
    -R, Y, 0, 0, B, 0, 0, Y * 0.6, 0.02,   0, Y * 0.6, 0.02, 0, B, 0, R, Y, 0,
    0, B, 0, -0.1, B - 0.2, 0, 0.1, B - 0.2, 0,
  ];
  const shade = [1, 1, 1, 0.62, 0.62, 0.62, 0.62, 0.62, 0.62, 1, 1, 1, 0.9, 0.9, 0.9];
  const col: number[] = [];
  for (const s of shade) col.push(s, s, s);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------- progress
interface Progress { total: number; day: string; today: number }
function readProgress(): Progress {
  if (FLAG === 'reset') { try { localStorage.removeItem(KEY); } catch { /* private mode */ } }
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || 'null') as Progress | null;
    if (p && typeof p.total === 'number') return { total: p.total, day: String(p.day ?? ''), today: Number(p.today) || 0 };
  } catch { /* corrupt: start over */ }
  return { total: 0, day: '', today: 0 };
}
const writeProgress = (p: Progress) => { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* private mode */ } };

// ---------------------------------------------------------------- state
interface Flyer { at: THREE.Vector3; yaw: number; hostel: number; hand: THREE.Vector3; kite: number }
type KiteState = 'fly' | 'gone' | 'relaunch';
interface Kite { flyer: number; base: THREE.Vector3; phase: number; state: KiteState; t: number }
interface Loose { on: boolean; from: THREE.Vector3; land: Vec2; t: number; landed: boolean; spin: number; color: THREE.Color }

/** Two roof spots along a footprint's long axis, kept inside it and off the middle (mumty and tanks). */
function roofSpots(ring: Ring): Vec2[] {
  const c = ringCentroid(ring);
  let far = ring[0], fd = 0;
  for (const p of ring) { const d = Math.hypot(p[0] - c[0], p[1] - c[1]); if (d > fd) { fd = d; far = p; } }
  const out: Vec2[] = [];
  for (const s of [0.38, -0.38]) {
    let p: Vec2 = [c[0] + (far[0] - c[0]) * s, c[1] + (far[1] - c[1]) * s];
    if (!pointInRing(p[0], p[1], ring)) p = [c[0] + (far[0] - c[0]) * s * 0.4, c[1] + (far[1] - c[1]) * s * 0.4];
    if (pointInRing(p[0], p[1], ring)) out.push(p);
  }
  return out.length ? out : [c];
}

// ---------------------------------------------------------------- build
export function build(ctx: EventContext): EventStage {
  const rand = mulberry32(1401);
  const yawWind = Math.atan2(WIND[0], WIND[1]);

  // ---- flyers: hostel terraces, then the Ground crowd
  const flyers: Flyer[] = [];
  const hostelAt: Vec2[] = [];
  const addFlyer = (x: number, y: number, z: number, hostel: number) => {
    const yaw = yawWind + (rand() - 0.5) * 0.5;
    const at = new THREE.Vector3(x, y, z);
    const hand = HAND.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw).add(at);
    flyers.push({ at, yaw, hostel, hand, kite: -1 });
  };
  HOSTELS.forEach((h) => {
    const p = ctx.places.get(h.id);
    if (!p?.ring) return;
    hostelAt.push(p.center);
    for (const s of roofSpots(p.ring)) addFlyer(s[0], h.roof, s[1], hostelAt.length - 1);
  });
  const [gx, gz] = ctx.spot, gr = Math.max(6, ctx.def.crowd.radius * 0.7);
  for (let i = 0; i < GROUND_FLYERS; i++) {
    const a = (i / GROUND_FLYERS) * Math.PI * 2 + 0.3;
    const p = ctx.places.freeNear([gx + Math.cos(a) * gr, gz + Math.sin(a) * gr], 6);
    addFlyer(p[0], 0, p[1], -1);
  }

  // ---- kites: one per flyer (strung) + city kites (no string)
  const kites: Kite[] = [];
  const perp: Vec2 = [-WIND[1], WIND[0]];
  flyers.forEach((f, i) => {
    const d = 22 + rand() * 16, side = (rand() - 0.5) * 18, up = 24 + rand() * 18;
    const base = new THREE.Vector3(f.at.x + WIND[0] * d + perp[0] * side, f.at.y + up, f.at.z + WIND[1] * d + perp[1] * side);
    f.kite = kites.length;
    kites.push({ flyer: i, base, phase: rand() * 100, state: 'fly', t: 0 });
  });
  const flyerKites = kites.length;
  const allPts = [...hostelAt, ctx.spot];
  for (let i = 0; i < CITY_KITES; i++) {
    const c = allPts[Math.floor(rand() * allPts.length)];
    const a = rand() * Math.PI * 2, r = 30 + rand() * 120;
    kites.push({ flyer: -1, base: new THREE.Vector3(c[0] + Math.cos(a) * r, 45 + rand() * 35, c[1] + Math.sin(a) * r), phase: rand() * 100, state: 'fly', t: 0 });
  }

  // ---- meshes
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T) => { disposables.push(x); return x; };
  const group = new THREE.Group();
  group.name = 'event-uttarayan';
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), sc = new THREE.Vector3();
  const v = new THREE.Vector3(), col = new THREE.Color();

  const clothes = new THREE.InstancedMesh(keep(clothesGeo()), keep(new THREE.MeshLambertMaterial({ vertexColors: true })), flyers.length);
  const skin = new THREE.InstancedMesh(keep(skinGeo()), keep(new THREE.MeshLambertMaterial({ vertexColors: true })), flyers.length);
  flyers.forEach((f, i) => {
    m4.compose(f.at, q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, f.yaw), one);
    clothes.setMatrixAt(i, m4);
    skin.setMatrixAt(i, m4);
    clothes.setColorAt(i, col.set(SHIRTS[Math.floor(rand() * SHIRTS.length)]));
  });

  const kiteMat = keep(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: '#000000' }));
  const kiteMesh = new THREE.InstancedMesh(keep(kiteGeo()), kiteMat, kites.length + LOOSE);
  kiteMesh.frustumCulled = false; // instances move far from the origin geometry's bounds
  for (let i = 0; i < kites.length + LOOSE; i++) kiteMesh.setColorAt(i, col.set(KITES[Math.floor(rand() * KITES.length)]));

  const strPos = new Float32Array(flyerKites * 4 * 3); // 2 segments (hand → sag → kite) per string
  const strGeo = keep(new THREE.BufferGeometry());
  strGeo.setAttribute('position', new THREE.BufferAttribute(strPos, 3).setUsage(THREE.DynamicDrawUsage));
  const strings = new THREE.LineSegments(strGeo, keep(new THREE.LineBasicMaterial({ color: '#f1f3f5', transparent: true, opacity: 0.55, depthWrite: false })));
  strings.frustumCulled = false;

  const ringMat = keep(new THREE.MeshBasicMaterial({ color: '#ffd43b', transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide }));
  const rings = new THREE.InstancedMesh(keep(new THREE.RingGeometry(0.9, 1.25, 24).rotateX(-Math.PI / 2)), ringMat, LOOSE);
  rings.frustumCulled = false;

  group.add(clothes, skin, kiteMesh, strings, rings);
  ctx.scene.add(group);

  // ---- loose (cut) kites
  const loose: Loose[] = Array.from({ length: LOOSE }, (_, i) => ({ on: false, from: new THREE.Vector3(), land: [0, 0] as Vec2, t: 0, landed: false, spin: 0, color: kiteMesh.instanceColor ? new THREE.Color().fromArray(kiteMesh.instanceColor.array, (kites.length + i) * 3) : new THREE.Color() }));
  const progress = readProgress();
  let time = 0;
  let cutT = FLAG === 'cut' ? 2 : 6 + rand() * 6;
  const shouted = new Set<number>();
  const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

  const kitePos = (k: Kite, time: number, out: THREE.Vector3) => {
    const s = time * 0.7 + k.phase;
    out.set(k.base.x + Math.sin(s) * 2.2 * WIND[1], k.base.y + Math.sin(s * 1.7) * 1.3, k.base.z - Math.sin(s) * 2.2 * WIND[0]);
    if (k.state === 'relaunch') {
      const f = flyers[k.flyer], u = THREE.MathUtils.smoothstep(k.t / RELAUNCH_S, 0, 1);
      out.lerpVectors(f.hand, out, u);
    }
    return out;
  };

  const cut = (px: number, pz: number) => {
    const slot = loose.findIndex((l) => !l.on);
    if (slot < 0) return;
    const near: number[] = [];
    for (let i = 0; i < flyerKites; i++) {
      const k = kites[i], f = flyers[k.flyer];
      if (k.state === 'fly' && Math.hypot(f.at.x - px, f.at.z - pz) < CUT_NEAR) near.push(i);
    }
    if (!near.length) return;
    const ki = near[Math.floor(Math.random() * near.length)], k = kites[ki];
    const l = loose[slot];
    kitePos(k, time, l.from);
    const a = Math.random() * Math.PI * 2, r = 7 + Math.random() * 14;
    l.land = ctx.places.freeNear([px + Math.cos(a) * r, pz + Math.sin(a) * r], 10);
    l.on = true; l.t = 0; l.landed = false; l.spin = (Math.random() - 0.5) * 3;
    if (kiteMesh.instanceColor) l.color.fromArray(kiteMesh.instanceColor.array, ki * 3);
    kiteMesh.setColorAt(kites.length + slot, l.color);
    k.state = 'gone'; k.t = 0;
    // a fresh kite for the loser, in a new colour
    kiteMesh.setColorAt(ki, col.set(KITES[Math.floor(Math.random() * KITES.length)]));
    if (kiteMesh.instanceColor) kiteMesh.instanceColor.needsUpdate = true;
    ctx.toast(`“${pick(TEXT.win)}” … “${pick(TEXT.lose)}” ${TEXT.falling}`, '🪁');
  };

  const catchKite = (l: Loose) => {
    l.on = false;
    const day = istDay();
    if (progress.day !== day) { progress.day = day; progress.today = 0; }
    progress.total++;
    progress.today++;
    writeProgress(progress);
    if (progress.today <= PAID_PER_DAY) {
      ctx.toast(TEXT.caught(progress.total), '🪁');
      ctx.career.addXp(10, 'Kite catch');
      ctx.career.earn(5, 'Kati patang');
    } else ctx.toast(TEXT.caughtNoPay(progress.total), '🪁');
    const ms = TEXT.milestone[progress.total];
    if (ms) ctx.toast(ms, '🏆');
  };

  if (FLAG === 'hostels' && import.meta.env.DEV) {
    const w = ctx.places.get('wing-A');
    const vv = (window as unknown as { __verse?: { player?: { x: number; z: number; heading: number } } }).__verse;
    if (w && vv?.player) {
      const [dx, dz] = w.door, [cx, cz] = w.center;
      const back = ctx.places.freeNear([dx + (dx - cx) * 0.6, dz + (dz - cz) * 0.6], 10);
      Object.assign(vv.player, { x: back[0], z: back[1], heading: Math.atan2(back[0] - cx, back[1] - cz) });
    }
  }

  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);

  return {
    update(dt, t, player) {
      time = t;
      const night = ctx.night();
      kiteMat.emissive.setRGB(0.55 * night, 0.35 * night, 0.12 * night);

      // ---- cut a kite now and then
      if ((cutT -= dt) <= 0) {
        cutT = FLAG === 'cut' ? 4 : 10 + Math.random() * 8;
        cut(player.x, player.z);
      }

      // ---- strung kites + city kites
      for (let i = 0; i < kites.length; i++) {
        const k = kites[i];
        if (k.state === 'gone') {
          k.t += dt;
          if (k.t > RELAUNCH_DELAY) { k.state = 'relaunch'; k.t = 0; }
        } else if (k.state === 'relaunch') {
          k.t += dt;
          if (k.t > RELAUNCH_S) k.state = 'fly';
        }
        if (k.state === 'gone') {
          kiteMesh.setMatrixAt(i, hidden);
          if (k.flyer >= 0) { const h = flyers[k.flyer].hand; for (let s = 0; s < 4; s++) strPos.set([h.x, h.y, h.z], (i * 4 + s) * 3); }
          continue;
        }
        kitePos(k, t, v);
        const s = t * 0.7 + k.phase;
        e.set(-0.45, (k.flyer >= 0 ? flyers[k.flyer].yaw : yawWind) + Math.PI, Math.sin(s * 2.3) * 0.35);
        const size = k.flyer >= 0 ? KITE_SCALE * (k.state === 'relaunch' ? 0.4 + 0.6 * Math.min(1, k.t / 2) : 1) : KITE_SCALE * 1.4;
        kiteMesh.setMatrixAt(i, m4.compose(v, q.setFromEuler(e), sc.setScalar(size)));
        if (k.flyer >= 0) {
          const h = flyers[k.flyer].hand, d = h.distanceTo(v);
          const mx = (h.x + v.x) / 2, my = (h.y + v.y) / 2 - d * 0.07, mz = (h.z + v.z) / 2;
          strPos.set([h.x, h.y, h.z, mx, my, mz, mx, my, mz, v.x, v.y, v.z], i * 12);
        }
      }

      // ---- loose kites: fall, land, get caught or blow away
      for (let i = 0; i < LOOSE; i++) {
        const l = loose[i], idx = kites.length + i;
        if (!l.on) { kiteMesh.setMatrixAt(idx, hidden); rings.setMatrixAt(i, hidden); continue; }
        l.t += dt;
        let y: number;
        if (!l.landed) {
          const u = Math.min(1, l.t / FALL);
          const flutter = Math.sin(l.t * 2.1) * 3 * (1 - u);
          v.set(
            THREE.MathUtils.lerp(l.from.x, l.land[0], THREE.MathUtils.smoothstep(u, 0, 1)) + flutter * WIND[1],
            0,
            THREE.MathUtils.lerp(l.from.z, l.land[1], THREE.MathUtils.smoothstep(u, 0, 1)) - flutter * WIND[0],
          );
          y = THREE.MathUtils.lerp(l.from.y, 0.12, 1 - (1 - u) * (1 - u));
          v.y = y;
          e.set(-0.3 + Math.sin(l.t * 1.3) * 0.5, l.t * l.spin, Math.sin(l.t * 2.7) * 0.6);
          if (u >= 1) { l.landed = true; l.t = 0; }
        } else {
          y = 0.12;
          v.set(l.land[0], y, l.land[1]);
          e.set(-Math.PI / 2 + 0.15, 0, Math.sin(t * 6) * 0.06); // lying on the grass, edge twitching in the wind
          if (l.t > LANDED_S) {
            l.on = false;
            if (Math.hypot(player.x - l.land[0], player.z - l.land[1]) < 60) ctx.toast(TEXT.blownAway, '🍃');
            continue;
          }
        }
        kiteMesh.setMatrixAt(idx, m4.compose(v, q.setFromEuler(e), sc.setScalar(KITE_SCALE * 0.8)));
        if (y < CATCH_Y && Math.hypot(player.x - v.x, player.z - v.z) < CATCH_R) { catchKite(l); rings.setMatrixAt(i, hidden); kiteMesh.setMatrixAt(idx, hidden); continue; }
        const pulse = 1 + Math.sin(t * 4) * 0.12;
        rings.setMatrixAt(i, m4.compose(v.set(l.land[0], 0.06, l.land[1]), q.identity(), sc.setScalar(pulse)));
      }

      kiteMesh.instanceMatrix.needsUpdate = true;
      rings.instanceMatrix.needsUpdate = true;
      (strGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      ringMat.opacity = 0.45 + Math.sin(t * 4) * 0.2;

      // ---- one terrace shout per hostel per load
      for (let h = 0; h < hostelAt.length; h++) {
        if (shouted.has(h)) continue;
        if (Math.hypot(hostelAt[h][0] - player.x, hostelAt[h][1] - player.z) < 34) { shouted.add(h); ctx.toast(`Terrace: “${pick(TEXT.terrace)}”`, '🪁'); break; }
      }
    },
    dispose() {
      ctx.scene.remove(group);
      for (const d of disposables) d.dispose();
      clothes.dispose(); skin.dispose(); kiteMesh.dispose(); rings.dispose();
    },
  };
}
