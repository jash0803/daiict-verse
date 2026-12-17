/**
 * D7 · Uttarayan (14 Jan), the kite festival. Loaded by the events engine (src/systems/events.ts) only while the
 * `uttarayan` event is live, so it costs nothing the rest of the year.
 *
 * References: refs/events/uttarayan/web/ (no DA-IICT photos exist; the 2017-18 annual report only says "students
 * enthusiastically flew kites". The look comes from Ahmedabad/Gujarat Uttarayan photos, see NOTES.md there).
 *
 * Builds:
 *  - **Terrace pairs.** On every hostel roof (wings A–H, Block L & M, HoR Women) two pairs: a flyer with **both arms
 *    up** on the string, and a partner behind holding the pink *firki* (spool), as in refs 01/05. A few more pairs
 *    stand in the Ground crowd.
 *  - **Patangs** on strings for every flyer: a square kite flown as a diamond, dark spine and a **bowed** cross spar,
 *    and a small tail in a contrasting colour (refs 03/04). The sky is full of far-off city kites at every height (02).
 *  - **Tukkal.** After dark every kite carries a chain of three glowing lanterns below it, so the sky fills with warm
 *    points like ref 09. The window runs into the evening for it.
 *  - **Patang bazaar** on the Ground (refs 06–08): a shamiyana stall with a red table cloth, kites stacked on it,
 *    bunches of firkis hanging from the bar, two manja reel stands, and pink manja stretched between posts beside it.
 *  - **Buy and fly.** At the stall (I key or tap) a patang + firki costs ₹20. Your kite then flies over you wherever
 *    you go, and you're in the kite fights: win a *pech* for XP ("Kai po che!"), or lose your kite and buy another.
 *  - **Kite fights.** Every 10–18 s one kite near you gets cut: a "Kai po che!" toast from the winning terrace, and
 *    the *kati patang* drifts down to land somewhere close to you, with a pulsing ring under its landing spot.
 *  - **Kite-catch collectible.** Walk or cycle into a falling (below head height) or landed kite to catch it:
 *    +10 XP and ₹5 for the first 10 catches each IST day, and a lifetime count kept in localStorage
 *    (`daiict-verse:uttarayan`). Landed kites blow away after 45 s.
 *  - Walking under a hostel for the first time gives one shouted terrace line (once per hostel per load).
 *
 * Draw calls: 8 (people clothes, flyer skin, firki-holder skin, kites, kite trims + tukkal, strings, landing rings,
 * bazaar). No shadow casters. Per frame: ~120 instance matrices × 2 and ~45 string segments.
 * Debug: `?event=uttarayan` (engine flag) forces it; `?uttarayan=hostels` (dev only) puts you under the A–B wing
 * terraces; `?uttarayan=stall` (dev only) at the bazaar; `?uttarayan=cut` cuts a kite near you every 4 s (and drops
 * it in 4 s); `?uttarayan=reset` forgets your catch count. Flags combine: `?uttarayan=stall,cut`.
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
  // ---- bazaar + your own kite
  prompt: 'Patang + firki lo · ₹20',
  bought: 'Patang tari! Have pech lagaav. Dheel ane khench, baaki manjo sambhaalse. 🪁',
  broke: 'Khissa khaali? ₹20 joie, bhai.',
  youWin: ['Kai po che! Tame kaapyo! 🎉', 'Tari pech jeeti! Kai po che!', 'Lapet ne kaapi! Terrace waala taali paade che.'],
  youLose: ['Tari patang kapaai gayi… 😭 Bazaar ma navi male che.', 'Pech haari gayo. Manjo dhilo hato, pakka.'],
  xpPech: 'Pech won',
  pricePaid: 'Patang + firki',
};

// ---------------------------------------------------------------- tuning
const HOSTELS: { id: string; roof: number }[] = [
  ...'ABCDEFGH'.split('').map((L) => ({ id: `wing-${L}`, roof: 10.5 })), // boys-hostels.ts: PL + 3 × 3.35
  { id: 'wing-LM', roof: 10 },
  { id: 'wing-HORW', roof: 7 },
];
const GROUND_PAIRS = 5;
const CITY_KITES = 56;
const LOOSE = 3;                        // cut kites in the air or on the ground at once
const WIND: Vec2 = [-0.55, 0.835];      // kites fly downwind of their flyer (normalised)
const KITE_SCALE = 2.2;                 // game exaggeration so they read from the ground
const FALL_S = 13, LANDED_S = 45, RELAUNCH_DELAY = 5, RELAUNCH_S = 7;
const CATCH_R = 2.4, CATCH_Y = 3.2;
const CUT_NEAR = 170;                   // only cut kites whose flyer is this close to you
const PAID_PER_DAY = 10;
const PRICE = 20, STALL_R = 4.5, PECH_CHANCE = 0.45, PECH_WIN = 0.65, PECH_XP = 15;
const KEY = 'daiict-verse:uttarayan';
const SHIRTS = ['#e03131', '#1971c2', '#f08c00', '#2f9e44', '#f8f9fa', '#7048e8', '#e64980', '#0c8599', '#fab005', '#495057'];
// Flat, saturated paper colours (refs 03/04/05): pink, lime, red, lilac, orange, yellow, green, sky, white, magenta.
const KITES = ['#f03e9a', '#94d82d', '#e03131', '#b197fc', '#fd7e14', '#fcc419', '#2b8a3e', '#4dabf7', '#f8f9fa', '#cc5de8'];

const params = new URLSearchParams(location.search);
const FLAGS = new Set((params.get('uttarayan') ?? '').split(','));
const FALL = FLAGS.has('cut') ? 4 : FALL_S; // the debug flag also speeds up the fall for screenshots

// ---------------------------------------------------------------- geometry helpers
const tmpC = new THREE.Color();
function paint(g: THREE.BufferGeometry, color: string | number, glow = 0): THREE.BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(ng.attributes)) if (k !== 'position' && k !== 'normal') ng.deleteAttribute(k);
  if (typeof color === 'number') tmpC.setScalar(color); else tmpC.set(color);
  const n = ng.getAttribute('position').count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c[i * 3] = tmpC.r; c[i * 3 + 1] = tmpC.g; c[i * 3 + 2] = tmpC.b; }
  ng.setAttribute('color', new THREE.BufferAttribute(c, 3));
  ng.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(n).fill(glow), 1));
  return ng;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const _up = new THREE.Vector3(0, 1, 0), _dir = new THREE.Vector3(), _qq = new THREE.Quaternion();
/** A square-section rod from a to b. */
function rod(a: THREE.Vector3, b: THREE.Vector3, w: number) {
  _dir.subVectors(b, a);
  const len = _dir.length();
  _qq.setFromUnitVectors(_up, _dir.normalize());
  return new THREE.BoxGeometry(w, len, w).translate(0, len / 2, 0).applyQuaternion(_qq).translate(a.x, a.y, a.z);
}
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// ---- people. Local frame: feet at the origin, facing +z (towards the kite).
const SHOULDERS = [V(-0.27, 1.42, 0.02), V(0.27, 1.42, 0.02)];
/** Flyer: both hands together up and forward on the string (ref 01). */
const HAND = V(0, 2.02, 0.4);
/** Firki-holder: the spool held at the chest in both hands. */
const FIRKI = V(0, 1.18, 0.4);

function clothesGeo() {
  return mergeGeometries([
    paint(box(0.16, 0.82, 0.2, -0.11, 0.41, 0), '#3b3f46'),   // legs (trousers stay dark under any shirt tint)
    paint(box(0.16, 0.82, 0.2, 0.11, 0.41, 0), '#3b3f46'),
    paint(box(0.46, 0.62, 0.26, 0, 1.13, 0), '#ffffff'),      // shirt: tinted per instance
    paint(box(0.48, 0.1, 0.5, 0, 1.92, 0.06), '#ffffff'),     // cap
  ]);
}
const SKIN = '#b9825a';
function flyerSkinGeo() {
  return mergeGeometries([
    paint(new THREE.SphereGeometry(0.17, 10, 8).translate(0, 1.66, 0), SKIN),
    ...SHOULDERS.map((s) => paint(rod(s, V(s.x * 0.15, HAND.y - 0.04, HAND.z), 0.1), SKIN)),
  ]);
}
function helperSkinGeo() {
  return mergeGeometries([
    paint(new THREE.SphereGeometry(0.17, 10, 8).translate(0, 1.66, 0), SKIN),
    ...SHOULDERS.map((s) => paint(rod(s, V(s.x * 0.55, FIRKI.y, FIRKI.z - 0.02), 0.1), SKIN)),
    // the firki (ref 05/08): a pink drum with lime flanges and a short handle
    paint(new THREE.CylinderGeometry(0.075, 0.075, 0.2, 10).rotateZ(Math.PI / 2).translate(FIRKI.x, FIRKI.y, FIRKI.z), '#f03e9a'),
    paint(new THREE.CylinderGeometry(0.13, 0.13, 0.025, 10).rotateZ(Math.PI / 2).translate(FIRKI.x - 0.11, FIRKI.y, FIRKI.z), '#94d82d'),
    paint(new THREE.CylinderGeometry(0.13, 0.13, 0.025, 10).rotateZ(Math.PI / 2).translate(FIRKI.x + 0.11, FIRKI.y, FIRKI.z), '#94d82d'),
    paint(new THREE.CylinderGeometry(0.022, 0.022, 0.2, 6).rotateZ(Math.PI / 2).translate(FIRKI.x + 0.22, FIRKI.y, FIRKI.z), '#e9d8a6'),
  ]);
}

// ---- kites. A patang in the XY plane facing +z (towards its flyer); wing tips bowed back (−z), as in ref 03.
const KT = 0.6, KR = 0.55, KB = -0.6, KY = 0.08, BOW = 0.14;
function kiteGeo() {
  const pos = [
    0, KT, 0, -KR, KY, -BOW, 0, KY, 0,   0, KT, 0, 0, KY, 0, KR, KY, -BOW,       // top half (lighter)
    -KR, KY, -BOW, 0, KB, 0, 0, KY, 0,   0, KY, 0, 0, KB, 0, KR, KY, -BOW,       // bottom half (darker)
  ];
  const shade = [1, 1, 1, 0.66, 0.66, 0.66, 0.7, 0.7, 0.7, 0.66, 0.66, 0.66];
  const col: number[] = [];
  for (const s of shade) col.push(s, s, s);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
/**
 * Everything on a kite that isn't the sail, tinted with a contrasting colour per instance: the spine and bowed spar
 * (dark vertex colour, so they stay dark under any tint), the small tail, and the *tukkal* chain under it.
 * `glow`: 0 always shown · 0.5 night only · 1 night only and lit.
 */
function trimGeo() {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(paint(rod(V(0, KB, 0.012), V(0, KT, 0.012), 0.025), 0.12));
  const arc = (u: number) => V(u * KR, KY + 0.01, 0.012 - BOW * u * u);
  for (let i = -2; i < 2; i++) parts.push(paint(rod(arc(i / 2), arc((i + 1) / 2), 0.022), 0.12));
  const tail = new THREE.BufferGeometry();
  tail.setAttribute('position', new THREE.Float32BufferAttribute([0, KB + 0.02, 0, -0.16, KB - 0.24, 0, 0.16, KB - 0.24, 0], 3));
  tail.computeVertexNormals();
  parts.push(paint(tail, 1));
  // tukkal: three paper lanterns on a thread hanging off the tail
  parts.push(paint(rod(V(0, KB - 0.24, 0), V(0, -3.3, 0), 0.012), 0.2, 0.5));
  for (const y of [-1.45, -2.3, -3.15]) parts.push(paint(new THREE.CylinderGeometry(0.13, 0.11, 0.26, 6).translate(0, y, 0), 0.08, 1));
  return mergeGeometries(parts);
}

/** Night uniform shared by the trims shader: tukkal vertices are collapsed by day and lit at night. */
function tukkalMaterial(night: { value: number }) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.uNight = night;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float glow;\nvarying float vGlow;\nuniform float uNight;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;\nif (glow > 0.25 && uNight < 0.05) transformed = vec3(0.0);');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlow;\nuniform float uNight;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += step(0.75, vGlow) * uNight * vec3(1.0, 0.34, 0.04);');
  };
  return m;
}

// ---- the patang bazaar (refs 06–08). Local frame: origin at the table front, customers on +z.
function bazaarGeo(rand: () => number) {
  const p: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, c: string | number) => p.push(paint(g, c));
  // shamiyana: four poles, a striped red/yellow canopy, a valance
  for (const [x, z] of [[-1.9, -1.6], [1.9, -1.6], [-1.9, 1.0], [1.9, 1.0]]) add(box(0.07, 2.6, 0.07, x, 1.3, z), '#7a5a3a');
  for (let i = 0; i < 6; i++) add(box(0.66, 0.04, 2.8, -1.65 + i * 0.66, 2.62, -0.3), i % 2 ? '#fcc419' : '#e03131');
  for (let i = 0; i < 12; i++) add(box(0.33, 0.22, 0.02, -1.82 + i * 0.33, 2.5, 1.12), i % 2 ? '#e03131' : '#fcc419');
  // table with the red cloth (ref 08)
  add(box(3.0, 0.78, 0.9, 0, 0.39, -0.55), '#c92a2a');
  add(box(3.08, 0.05, 0.98, 0, 0.8, -0.55), '#e03131');
  // stacks of patangs fanned on the table
  for (let s = 0; s < 5; s++) {
    for (let k = 0; k < 4; k++) {
      const g = new THREE.PlaneGeometry(0.5, 0.5).rotateZ(Math.PI / 4).rotateX(-Math.PI / 2 + 0.05)
        .rotateY((k - 1.5) * 0.18).translate(-1.15 + s * 0.58, 0.84 + k * 0.012, -0.5 + (k - 1.5) * 0.04);
      add(g, KITES[Math.floor(rand() * KITES.length)]);
    }
  }
  // rack at the back with firki bunches hanging off a bar (ref 08)
  add(box(0.06, 2.3, 0.06, -1.5, 1.15, -1.25), '#7a5a3a');
  add(box(0.06, 2.3, 0.06, 1.5, 1.15, -1.25), '#7a5a3a');
  add(box(3.1, 0.06, 0.06, 0, 2.2, -1.25), '#7a5a3a');
  const ends = ['#f03e9a', '#94d82d', '#fcc419', '#fd7e14', '#f03e9a'];
  for (let b = 0; b < 5; b++) {
    const bx = -1.2 + b * 0.6;
    add(box(0.015, 0.3, 0.015, bx, 2.05, -1.25), '#333');
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const f = new THREE.CylinderGeometry(0.05, 0.05, 0.16, 8).rotateZ(Math.PI / 2 - 0.5).rotateY(a).translate(bx + Math.cos(a) * 0.1, 1.8 - (i % 2) * 0.08, -1.25 + Math.sin(a) * 0.1);
      add(f, '#e9d8a6');
      add(new THREE.SphereGeometry(0.06, 6, 4).translate(bx + Math.cos(a) * 0.17, 1.75 - (i % 2) * 0.08, -1.25 + Math.sin(a) * 0.17), ends[b]);
    }
  }
  // patangs pinned to the back rack
  for (let i = 0; i < 6; i++) add(new THREE.PlaneGeometry(0.46, 0.46).rotateZ(Math.PI / 4).translate(-1.25 + i * 0.5, 1.2, -1.22), KITES[(i * 3) % KITES.length]);
  // two manja reel stands in front (the pink and red octagonal *charkhas*, ref 08)
  for (const [x, c] of [[-2.5, '#f03e9a'], [2.5, '#e03131']] as [number, string][]) {
    add(new THREE.CylinderGeometry(0.34, 0.34, 0.42, 8, 1, true).rotateZ(Math.PI / 2).translate(x, 0.75, 0.6), c);
    add(box(0.04, 0.75, 0.04, x - 0.18, 0.37, 0.6), '#6b4b2a');
    add(box(0.04, 0.75, 0.04, x + 0.18, 0.37, 0.6), '#6b4b2a');
  }
  // manja being stretched and coated between two posts beside the stall (refs 06/07)
  const M0 = 3.4, M1 = 11.4;
  for (const x of [M0, M1]) add(box(0.12, 1.25, 0.12, x, 0.62, -0.4), '#6b4b2a');
  for (let i = 0; i < 5; i++) add(box(M1 - M0, 0.018, 0.018, (M0 + M1) / 2, 0.75 + i * 0.1, -0.4 + (i % 2) * 0.03), i === 2 ? '#ff6b6b' : '#ff8cc6');
  return mergeGeometries(p);
}

// ---------------------------------------------------------------- progress
interface Progress { total: number; day: string; today: number; pech: number }
function readProgress(): Progress {
  if (FLAGS.has('reset')) { try { localStorage.removeItem(KEY); } catch { /* private mode */ } }
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || 'null') as Progress | null;
    if (p && typeof p.total === 'number') return { total: p.total, day: String(p.day ?? ''), today: Number(p.today) || 0, pech: Number(p.pech) || 0 };
  } catch { /* corrupt: start over */ }
  return { total: 0, day: '', today: 0, pech: 0 };
}
const writeProgress = (p: Progress) => { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* private mode */ } };

// ---------------------------------------------------------------- state
interface Flyer { at: THREE.Vector3; yaw: number; hostel: number; hand: THREE.Vector3; firki: THREE.Vector3; helper: THREE.Vector3; kite: number }
type KiteState = 'fly' | 'gone' | 'relaunch';
interface Kite { flyer: number; base: THREE.Vector3; phase: number; state: KiteState; t: number; size: number }
interface Loose { on: boolean; from: THREE.Vector3; land: Vec2; t: number; landed: boolean; spin: number; color: THREE.Color; trim: THREE.Color }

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
  const perp: Vec2 = [-WIND[1], WIND[0]];
  const yAxis = new THREE.Vector3(0, 1, 0);

  // ---- flyer pairs: hostel terraces, then the Ground crowd
  const flyers: Flyer[] = [];
  const hostelAt: Vec2[] = [];
  const addPair = (x: number, y: number, z: number, hostel: number, ring?: Ring) => {
    const yaw = yawWind + (rand() - 0.5) * 0.5;
    const at = new THREE.Vector3(x, y, z);
    const hand = HAND.clone().applyAxisAngle(yAxis, yaw).add(at);
    // the firki-holder stands a step behind (upwind) and to one side
    const side = rand() < 0.5 ? -1 : 1;
    let hx = x - WIND[0] * 1.3 + perp[0] * 0.7 * side, hz = z - WIND[1] * 1.3 + perp[1] * 0.7 * side;
    if (ring && !pointInRing(hx, hz, ring)) { hx = x + perp[0] * 0.9 * side; hz = z + perp[1] * 0.9 * side; }
    if (ring && !pointInRing(hx, hz, ring)) { hx = x - perp[0] * 0.9 * side; hz = z - perp[1] * 0.9 * side; }
    const helper = new THREE.Vector3(hx, y, hz);
    const firki = FIRKI.clone().applyAxisAngle(yAxis, yaw).add(helper);
    flyers.push({ at, yaw, hostel, hand, firki, helper, kite: -1 });
  };
  HOSTELS.forEach((h) => {
    const p = ctx.places.get(h.id);
    if (!p?.ring) return;
    hostelAt.push(p.center);
    for (const s of roofSpots(p.ring)) addPair(s[0], h.roof, s[1], hostelAt.length - 1, p.ring);
  });
  const [gx, gz] = ctx.spot, gr = Math.max(6, ctx.def.crowd.radius * 0.7);
  for (let i = 0; i < GROUND_PAIRS; i++) {
    const a = (i / GROUND_PAIRS) * Math.PI * 2 + 0.3;
    const p = ctx.places.freeNear([gx + Math.cos(a) * gr, gz + Math.sin(a) * gr], 6);
    addPair(p[0], 0, p[1], -1);
  }

  // ---- kites: one per flyer (strung) + city kites (no string) at every height and distance (ref 02)
  const kites: Kite[] = [];
  flyers.forEach((f, i) => {
    const d = 24 + rand() * 16, side = (rand() - 0.5) * 18, up = 18 + rand() * 14;
    const base = new THREE.Vector3(f.at.x + WIND[0] * d + perp[0] * side, f.at.y + up, f.at.z + WIND[1] * d + perp[1] * side);
    f.kite = kites.length;
    kites.push({ flyer: i, base, phase: rand() * 100, state: 'fly', t: 0, size: KITE_SCALE });
  });
  const flyerKites = kites.length;
  const allPts = [...hostelAt, ctx.spot];
  for (let i = 0; i < CITY_KITES; i++) {
    const c = allPts[Math.floor(rand() * allPts.length)];
    const a = rand() * Math.PI * 2, r = 35 + rand() * 230;
    kites.push({ flyer: -1, base: new THREE.Vector3(c[0] + Math.cos(a) * r, 32 + rand() * 80, c[1] + Math.sin(a) * r), phase: rand() * 100, state: 'fly', t: 0, size: KITE_SCALE * (1 + r / 160) });
  }
  const OWN = kites.length + LOOSE; // instance index of your own kite

  // ---- meshes
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T) => { disposables.push(x); return x; };
  const group = new THREE.Group();
  group.name = 'event-uttarayan';
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), sc = new THREE.Vector3();
  const v = new THREE.Vector3(), col = new THREE.Color();
  const nightU = { value: 0 };

  const nPairs = flyers.length;
  const clothes = new THREE.InstancedMesh(keep(clothesGeo()), keep(new THREE.MeshLambertMaterial({ vertexColors: true })), nPairs * 2);
  const flyerSkin = new THREE.InstancedMesh(keep(flyerSkinGeo()), keep(new THREE.MeshLambertMaterial({ vertexColors: true })), nPairs);
  const helperSkin = new THREE.InstancedMesh(keep(helperSkinGeo()), keep(new THREE.MeshLambertMaterial({ vertexColors: true })), nPairs);
  flyers.forEach((f, i) => {
    q.setFromAxisAngle(yAxis, f.yaw);
    m4.compose(f.at, q, one);
    clothes.setMatrixAt(i * 2, m4);
    flyerSkin.setMatrixAt(i, m4);
    m4.compose(f.helper, q, one);
    clothes.setMatrixAt(i * 2 + 1, m4);
    helperSkin.setMatrixAt(i, m4);
    clothes.setColorAt(i * 2, col.set(SHIRTS[Math.floor(rand() * SHIRTS.length)]));
    clothes.setColorAt(i * 2 + 1, col.set(SHIRTS[Math.floor(rand() * SHIRTS.length)]));
  });

  const nKites = OWN + 1;
  const kiteMat = keep(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: '#000000' }));
  const kiteMesh = new THREE.InstancedMesh(keep(kiteGeo()), kiteMat, nKites);
  kiteMesh.frustumCulled = false; // instances move far from the origin geometry's bounds
  const trims = new THREE.InstancedMesh(keep(trimGeo()), keep(tukkalMaterial(nightU)), nKites);
  trims.frustumCulled = false;
  const colourPair = (i: number) => {
    const a = Math.floor(Math.random() * KITES.length);
    kiteMesh.setColorAt(i, col.set(KITES[a]));
    trims.setColorAt(i, col.set(KITES[(a + 3 + Math.floor(Math.random() * 5)) % KITES.length]));
  };
  for (let i = 0; i < nKites; i++) {
    const a = Math.floor(rand() * KITES.length);
    kiteMesh.setColorAt(i, col.set(KITES[a]));
    trims.setColorAt(i, col.set(KITES[(a + 3 + Math.floor(rand() * 5)) % KITES.length]));
  }

  // strings: firki → hand, hand → sag, sag → kite (3 segments) per strung kite, + 2 for your own kite
  const strPos = new Float32Array((flyerKites * 6 + 4) * 3);
  const strGeo = keep(new THREE.BufferGeometry());
  strGeo.setAttribute('position', new THREE.BufferAttribute(strPos, 3).setUsage(THREE.DynamicDrawUsage));
  const strMat = keep(new THREE.LineBasicMaterial({ color: '#ffd6e7', transparent: true, opacity: 0.6, depthWrite: false }));
  const strings = new THREE.LineSegments(strGeo, strMat);
  strings.frustumCulled = false;
  flyers.forEach((f, i) => strPos.set([f.firki.x, f.firki.y, f.firki.z, f.hand.x, f.hand.y, f.hand.z], f.kite * 18));

  const ringMat = keep(new THREE.MeshBasicMaterial({ color: '#ffd43b', transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide }));
  const rings = new THREE.InstancedMesh(keep(new THREE.RingGeometry(0.9, 1.25, 24).rotateX(-Math.PI / 2)), ringMat, LOOSE);
  rings.frustumCulled = false;

  // ---- the patang bazaar beside the Ground crowd, facing it
  const bzA = Math.atan2(perp[1], perp[0]);
  const bzR = gr + 9;
  const bz = ctx.places.freeNear([gx + Math.cos(bzA) * bzR, gz + Math.sin(bzA) * bzR], 12);
  const bzYaw = Math.atan2(gx - bz[0], gz - bz[1]); // local +z faces the crowd
  const bazaar = new THREE.Mesh(keep(bazaarGeo(rand)), keep(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  bazaar.position.set(bz[0], 0, bz[1]);
  bazaar.rotation.y = bzYaw;
  bazaar.updateMatrixWorld();
  const counter: Vec2 = [bz[0] + Math.sin(bzYaw) * 1.6, bz[1] + Math.cos(bzYaw) * 1.6];

  group.add(clothes, flyerSkin, helperSkin, kiteMesh, trims, strings, rings, bazaar);
  ctx.scene.add(group);

  // ---- loose (cut) kites
  const colorOf = (m: THREE.InstancedMesh, i: number, out: THREE.Color) => (m.instanceColor ? out.fromArray(m.instanceColor.array, i * 3) : out);
  const loose: Loose[] = Array.from({ length: LOOSE }, (_, i) => ({
    on: false, from: new THREE.Vector3(), land: [0, 0] as Vec2, t: 0, landed: false, spin: 0,
    color: colorOf(kiteMesh, kites.length + i, new THREE.Color()), trim: colorOf(trims, kites.length + i, new THREE.Color()),
  }));
  const progress = readProgress();
  let time = 0;
  let cutT = FLAGS.has('cut') ? 2 : 6 + rand() * 6;
  const shouted = new Set<number>();
  const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

  // ---- your own kite
  let own = false;
  const ownPos = new THREE.Vector3(), ownHand = new THREE.Vector3();
  const ownPhase = Math.random() * 100;

  const kitePos = (k: Kite, time: number, out: THREE.Vector3) => {
    const s = time * 0.7 + k.phase;
    out.set(k.base.x + Math.sin(s) * 2.2 * WIND[1], k.base.y + Math.sin(s * 1.7) * 1.3, k.base.z - Math.sin(s) * 2.2 * WIND[0]);
    if (k.state === 'relaunch') {
      const f = flyers[k.flyer], u = THREE.MathUtils.smoothstep(k.t / RELAUNCH_S, 0, 1);
      out.lerpVectors(f.hand, out, u);
    }
    return out;
  };

  /** Start a falling kite from `from`, in the colours of instance `src`. Returns false if no slot is free. */
  const drop = (from: THREE.Vector3, src: number, px: number, pz: number) => {
    const slot = loose.findIndex((l) => !l.on);
    if (slot < 0) return false;
    const l = loose[slot];
    l.from.copy(from);
    const a = Math.random() * Math.PI * 2, r = 7 + Math.random() * 14;
    l.land = ctx.places.freeNear([px + Math.cos(a) * r, pz + Math.sin(a) * r], 10);
    l.on = true; l.t = 0; l.landed = false; l.spin = (Math.random() - 0.5) * 3;
    colorOf(kiteMesh, src, l.color); colorOf(trims, src, l.trim);
    kiteMesh.setColorAt(kites.length + slot, l.color);
    trims.setColorAt(kites.length + slot, l.trim);
    return true;
  };

  const cut = (px: number, pz: number) => {
    if (!loose.some((l) => !l.on)) return;
    const near: number[] = [];
    for (let i = 0; i < flyerKites; i++) {
      const k = kites[i], f = flyers[k.flyer];
      if (k.state === 'fly' && Math.hypot(f.at.x - px, f.at.z - pz) < CUT_NEAR) near.push(i);
    }
    // your kite in the fight?
    if (own && Math.random() < PECH_CHANCE) {
      if (Math.random() < PECH_WIN && near.length) {
        const ki = near[Math.floor(Math.random() * near.length)], k = kites[ki];
        drop(kitePos(k, time, v), ki, px, pz);
        k.state = 'gone'; k.t = 0;
        colourPair(ki);
        progress.pech++;
        writeProgress(progress);
        ctx.toast(`${pick(TEXT.youWin)} “${pick(TEXT.lose)}”`, '🪁');
        ctx.career.addXp(PECH_XP, TEXT.xpPech);
      } else {
        drop(ownPos, OWN, px, pz);
        own = false;
        ctx.toast(`“${pick(TEXT.win)}” … ${pick(TEXT.youLose)}`, '🪁');
      }
      if (kiteMesh.instanceColor) kiteMesh.instanceColor.needsUpdate = true;
      if (trims.instanceColor) trims.instanceColor.needsUpdate = true;
      return;
    }
    if (!near.length) return;
    const ki = near[Math.floor(Math.random() * near.length)], k = kites[ki];
    drop(kitePos(k, time, v), ki, px, pz);
    k.state = 'gone'; k.t = 0;
    colourPair(ki); // a fresh kite for the loser, in new colours
    if (kiteMesh.instanceColor) kiteMesh.instanceColor.needsUpdate = true;
    if (trims.instanceColor) trims.instanceColor.needsUpdate = true;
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

  // ---- the bazaar prompt (reuses the systems prompt look)
  const hud = document.getElementById('hud') ?? document.body;
  const hudPrompt = document.querySelector<HTMLElement>('.sys-prompt');
  const btn = document.createElement('button');
  btn.className = 'sys-prompt';
  btn.innerHTML = `<kbd>I</kbd> 🪁 ${TEXT.prompt}`;
  btn.hidden = true;
  (hudPrompt?.parentElement ?? hud).appendChild(btn);
  const buy = () => {
    if (own || btn.hidden) return;
    if (!ctx.career.spend(PRICE, TEXT.pricePaid)) { ctx.toast(TEXT.broke, '🪙'); return; }
    own = true;
    colourPair(OWN);
    if (kiteMesh.instanceColor) kiteMesh.instanceColor.needsUpdate = true;
    if (trims.instanceColor) trims.instanceColor.needsUpdate = true;
    ownPos.set(0, -1e4, 0); // launch from the hand on the next frame
    btn.hidden = true;
    ctx.toast(TEXT.bought, '🪁');
  };
  const onKey = (ev: KeyboardEvent) => {
    if (ev.code !== 'KeyI' || btn.hidden || ev.repeat) return;
    if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLTextAreaElement) return;
    buy();
  };
  btn.addEventListener('click', buy);
  window.addEventListener('keydown', onKey);

  if (FLAGS.size && import.meta.env.DEV) {
    const vv = (window as unknown as { __verse?: { player?: { x: number; z: number; heading: number }; cam?: { yaw: number } } }).__verse;
    if (FLAGS.has('hostels') && vv?.player) {
      const w = ctx.places.get('wing-A');
      if (w) {
        const [dx, dz] = w.door, [cx, cz] = w.center;
        const back = ctx.places.freeNear([dx + (dx - cx) * 0.6, dz + (dz - cz) * 0.6], 10);
        Object.assign(vv.player, { x: back[0], z: back[1], heading: Math.atan2(back[0] - cx, back[1] - cz) });
      }
    }
    if (FLAGS.has('stall') && vv?.player) {
      const p = ctx.places.freeNear([counter[0] + Math.sin(bzYaw) * 1.4, counter[1] + Math.cos(bzYaw) * 1.4], 4);
      const heading = bzYaw; // heading 0 faces −z; the stall's local +z faces out, so look back along it
      Object.assign(vv.player, { x: p[0], z: p[1], heading });
      if (vv.cam) vv.cam.yaw = heading;
    }
  }

  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  const setKite = (i: number, m: THREE.Matrix4) => { kiteMesh.setMatrixAt(i, m); trims.setMatrixAt(i, m); };

  return {
    update(dt, t, player) {
      time = t;
      const night = ctx.night();
      nightU.value = night;
      kiteMat.emissive.setRGB(0.05 * night, 0.03 * night, 0.01 * night);
      strMat.opacity = 0.6 - 0.35 * night;

      // ---- bazaar prompt
      const busy = !!(hudPrompt && !hudPrompt.hidden) || !!document.querySelector('.sys-modal:not([hidden])');
      btn.hidden = own || busy || Math.hypot(player.x - counter[0], player.z - counter[1]) > STALL_R;

      // ---- cut a kite now and then
      if ((cutT -= dt) <= 0) {
        cutT = FLAGS.has('cut') ? 4 : 10 + Math.random() * 8;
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
          setKite(i, hidden);
          if (k.flyer >= 0) { const h = flyers[k.flyer].hand; for (let s = 2; s < 6; s++) strPos.set([h.x, h.y, h.z], (i * 6 + s) * 3); }
          continue;
        }
        kitePos(k, t, v);
        const s = t * 0.7 + k.phase;
        e.set(-0.45, (k.flyer >= 0 ? flyers[k.flyer].yaw : yawWind) + Math.PI, Math.sin(s * 2.3) * 0.35);
        const size = k.state === 'relaunch' ? k.size * (0.4 + 0.6 * Math.min(1, k.t / 2)) : k.size;
        setKite(i, m4.compose(v, q.setFromEuler(e), sc.setScalar(size)));
        if (k.flyer >= 0) {
          const h = flyers[k.flyer].hand, d = h.distanceTo(v);
          const mx = (h.x + v.x) / 2, my = (h.y + v.y) / 2 - d * 0.07, mz = (h.z + v.z) / 2;
          strPos.set([h.x, h.y, h.z, mx, my, mz, mx, my, mz, v.x, v.y, v.z], i * 18 + 6);
        }
      }

      // ---- your kite, flying downwind of you wherever you go
      const so = flyerKites * 18;
      if (own) {
        ownHand.set(player.x, 1.9, player.z);
        const s = t * 0.8 + ownPhase;
        const tx = player.x + WIND[0] * 20 + Math.sin(s) * 2 * WIND[1], ty = 22 + Math.sin(s * 1.6) * 1.2, tz = player.z + WIND[1] * 20 - Math.sin(s) * 2 * WIND[0];
        if (ownPos.y < -100) ownPos.copy(ownHand);
        const f = 1 - Math.exp(-dt * 1.4); // trails behind you a little when you move or launch
        ownPos.set(ownPos.x + (tx - ownPos.x) * f, ownPos.y + (ty - ownPos.y) * f, ownPos.z + (tz - ownPos.z) * f);
        e.set(-0.45, yawWind + Math.PI, Math.sin(s * 2.3) * 0.35);
        setKite(OWN, m4.compose(ownPos, q.setFromEuler(e), sc.setScalar(KITE_SCALE)));
        const d = ownHand.distanceTo(ownPos);
        const mx = (ownHand.x + ownPos.x) / 2, my = (ownHand.y + ownPos.y) / 2 - d * 0.07, mz = (ownHand.z + ownPos.z) / 2;
        strPos.set([ownHand.x, ownHand.y, ownHand.z, mx, my, mz, mx, my, mz, ownPos.x, ownPos.y, ownPos.z], so);
      } else {
        setKite(OWN, hidden);
        strPos.fill(0, so, so + 12);
      }

      // ---- loose kites: fall, land, get caught or blow away
      for (let i = 0; i < LOOSE; i++) {
        const l = loose[i], idx = kites.length + i;
        if (!l.on) { setKite(idx, hidden); rings.setMatrixAt(i, hidden); continue; }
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
        setKite(idx, m4.compose(v, q.setFromEuler(e), sc.setScalar(KITE_SCALE * 0.8)));
        if (y < CATCH_Y && Math.hypot(player.x - v.x, player.z - v.z) < CATCH_R) { catchKite(l); rings.setMatrixAt(i, hidden); setKite(idx, hidden); continue; }
        const pulse = 1 + Math.sin(t * 4) * 0.12;
        rings.setMatrixAt(i, m4.compose(v.set(l.land[0], 0.06, l.land[1]), q.identity(), sc.setScalar(pulse)));
      }

      kiteMesh.instanceMatrix.needsUpdate = true;
      trims.instanceMatrix.needsUpdate = true;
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
      btn.removeEventListener('click', buy);
      window.removeEventListener('keydown', onKey);
      btn.remove();
      for (const d of disposables) d.dispose();
      clothes.dispose(); flyerSkin.dispose(); helperSkin.dispose(); kiteMesh.dispose(); trims.dispose(); rings.dispose();
    },
  };
}
