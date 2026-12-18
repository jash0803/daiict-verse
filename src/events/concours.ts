/**
 * D5 / V3 · Concours, DA-IICT's inter-university sports fest. Loaded by the events engine (src/systems/events.ts)
 * only while Concours is live.
 *
 * Built from refs/events/concours/web (annual-events report 2019 + daiict.ac.in "Concours 2025" news photos):
 *  - **Athlete banner row on SAC1's colonnade** (web/01, 02): seven tall duotone banners hung from the balcony
 *    railing over the Ground: maroon footballer, sepia badminton, "WHERE GLORY LASTS FOREVER", the charcoal
 *    CONCOURS crest banner (winged shield + diagonal stripes) in the middle bay, blue cricketer, green tennis,
 *    navy volleyball. Figures are generic silhouettes, not real players.
 *  - **Inauguration (07:00–10:00)** (web/03, 04): an army pipe band (red turbans, white tunics, tartan, drums)
 *    marching a loop on the Ground in front of SAC1, students seated on the grass, confetti scattered on the pitch.
 *  - **Day matches (10:00–18:00)** (web/07, 08, 10, 13): football (red vs DAU navy, neon keeper, neon referee) or
 *    cricket in whites with a blue-shirt, red-cap umpire, matching the scoreboard fixture. Tall white poles with yellow
 *    flags round the boundary, orange corner flags. Volleyball on the murram court by SAC1.
 *  - **Night games (18:00–23:00)** (web/05, 12, 13): warm floodlight pools on the Ground, volleyball and basketball
 *    courts, a packed standing crowd round the volleyball court, football on the Ground, and the final at the end.
 *  - Tents on the west touchline: the shared Ground stalls (src/events/shared/ground-stalls.ts, Concours theme: white
 *    canopies, navy valances, the printed kanat cloth of web/11), a navy/gold scoreboard on the east touchline with inter-university fixtures.
 *  - Two "play" spots, the entry point for E4: the batting crease (🏏 cricket) and the penalty spot (⚽ penalty).
 *    Standing on one shows an I / tap prompt that fires `window` CustomEvent `verse:minigame`
 *    ({ id: 'cricket' | 'penalty', from: 'concours', handled: false }). The minigame harness sets
 *    `detail.handled = true` and starts the game. If nobody handles it, a "coming soon" toast shows instead.
 *
 * Draw calls: 6 (solid, fabric, text atlas, play rings, instanced people, night light pools) + 2 for the shared stalls
 * (the pools are hidden by day, so 7 by day and 8 at night). Nothing when not live.
 * People matrices update only while you're within ~260 m of the Ground.
 * Debug: `?event=concours&hour=<h>` (engine flags). `?concours=cricket|football|volleyball|final` pins the scoreboard
 * (and the sport on the pitch); `?concours=band` forces the inauguration, `?concours=night` the night games, and
 * `?concours=play` walks you to the batting crease (dev only).
 *
 * The geometry assumes src/buildings/grounds-sports.ts: football pitch along world z (goals at centre ± 48 m, the
 * SAC1 goal at +z), touchlines at centre x ± 30, cricket strip at the centre (stumps at z ± 10.06), and the volleyball
 * courts laid out on the oriented box of the same `main` rectangle (copied here).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pick } from '../content/lines';
import type { EventContext, EventStage } from '../systems/events';
import type { Ring, Vec2 } from '../world/geo';
import { STALL_THEMES, groundStalls } from './shared/ground-stalls';

// ---------------------------------------------------------------- text (Hinglish, same tone as lines.ts)
const TEXT = {
  crest: 'CONCOURS',
  slogan: ['WHERE', 'GLORY', 'LASTS', 'FOREVER'],
  prompt: { cricket: 'Bat at Concours (6 balls)', penalty: 'Take a penalty shootout' },
  icon: { cricket: '🏏', penalty: '⚽' },
  soon: [
    'Nets abhi set ho rahe hain. Thodi der mein aana!',
    'Kit room ki chaabi kisi ke paas nahi hai. Coming soon.',
    'Umpire chai pe gaya hai. Baad mein aana.',
  ],
  sports: {
    football: { name: 'FOOTBALL', unit: 'MIN', len: 90 },
    cricket: { name: 'CRICKET T10', unit: 'OV', len: 10 },
    volleyball: { name: 'VOLLEYBALL', unit: 'SET', len: 3 },
  },
  /** Host + guest universities. Ahmedabad University and LJ University are confirmed Concours participants
   *  (ahduni.edu.in, daiict.ac.in/news/6942); who plays whom on a given day is made up. */
  teams: ['DAU', 'AHMEDABAD UNI', 'LJ UNI'],
  final: { a: 'DAU', b: 'AHMEDABAD UNI' },
};
type Game = keyof typeof TEXT.prompt;
type Sport = keyof typeof TEXT.sports;
type Mode = 'inaug' | 'day' | 'night';

const COL = {
  pole: '#ecebe6', leg: '#9aa0a6', table: '#e9e3d6', board: '#14213d', boardRim: '#f2c14e', bannerBack: '#3a3d42',
  canopy: '#f6f5f0', valance: '#1b2a4a', yellow: '#f5d90a', orange: '#ff6a13',
  feather: ['#1b2a4a', '#f2c14e', '#f6f5f0'],
  confetti: ['#ff5fa2', '#3bc9db', '#51cf66', '#fcc419', '#f03e3e', '#748ffc', '#f783ac'],
};
const SKINS = ['#8d5a3b', '#a8714a', '#c48a5e', '#d9a27a', '#e6b991', '#70452b'];
const HAIR = ['#1a1410', '#231a14', '#2e241c'];
const FAN_SHIRTS = ['#1d1d1f', '#1d1d1f', '#1b2a4a', '#f4f4f0', '#3b5bdb', '#e8590c', '#c3fa4a', '#868e96', '#b3262d', '#f783ac', '#20c997'];
const FAN_PANTS = ['#2b3a55', '#1f2430', '#4a5466', '#2d2d2d', '#c9c2b0'];
const KIT = {
  dau: '#1b2a4a', red: '#c92a2a', black: '#1d1d1f', white: '#f1f1ec', neon: '#c6f432', ref: '#9be15d',
  umpShirt: '#339af0', redCap: '#e03131', shorts: '#15171c', turban: '#e0352b', tunic: '#f3f3ef', tartan: '#7d1d25', drum: '#c0262d',
};

const params = new URLSearchParams(location.search);
const PIN = params.get('concours');
const PLAY_R = 2.4;
const TICK_S = 1;
const FIXTURE_S = 150; // a fixture lasts 2.5 min of play time
const NEAR_M = 260;
/** Just outside the corners of the two basketball courts and the volleyball courts (OSM w396824081/2, w1416039825). */
const COURT_FLAGS: Vec2[] = [[-277, -240], [-277, -203], [-254, -203], [-235.5, -256], [-235.5, -220], [-259, -256.5], [-276.5, -86.5], [-276.5, -123.5]];
/** Basketball court centres (OSM centroids), for the night light pools. */
const BASKET_C: Vec2[] = [[-263.8, -221.4], [-249.1, -238.0]];
/** The volleyball courts' main rectangle, same as grounds-sports.ts. */
const VB_MAIN: Ring = [[-274.69, -87.82], [-275.18, -122.23], [-255.17, -122.51], [-254.74, -88.09]];
const VB_COURT = -6.5; // local x of the court in use (of the two at ±6.5)

// ---------------------------------------------------------------- geometry helpers
const tmpC = new THREE.Color();
function paint(g: THREE.BufferGeometry, color: string): THREE.BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(ng.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') ng.deleteAttribute(k);
  if (!ng.getAttribute('uv')) ng.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(ng.getAttribute('position').count * 2), 2));
  tmpC.set(color);
  const n = ng.getAttribute('position').count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c[i * 3] = tmpC.r; c[i * 3 + 1] = tmpC.g; c[i * 3 + 2] = tmpC.b; }
  ng.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return ng;
}
/** Box centred at (x, y, z), turned by yaw. */
const box = (w: number, h: number, d: number, x: number, y: number, z: number, yaw = 0) =>
  new THREE.BoxGeometry(w, h, d).rotateY(yaw).translate(x, y, z);
const pole = (r: number, h: number, x: number, z: number, y0 = 0) =>
  new THREE.CylinderGeometry(r, r, h, 6).translate(x, y0 + h / 2, z);

/** A textured quad using atlas cell `uv` = [u0, v0, u1, v1], width w and height h, centred at (x, y, z), facing yaw. */
function quad(w: number, h: number, uv: [number, number, number, number], x: number, y: number, z: number, yaw: number) {
  const g = new THREE.PlaneGeometry(w, h);
  const a = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i) ? uv[2] : uv[0], a.getY(i) ? uv[3] : uv[1]);
  return g.rotateY(yaw).translate(x, y, z);
}

interface Frame { cx: number; cz: number; yaw: number; L: number; W: number }
/** Minimum-area oriented rectangle (copied from grounds-sports.ts so the courts line up); local x = the longer side. */
function obb(ring: Ring): Frame {
  let best: Frame | null = null, bestArea = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1) continue;
    let ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, z] of ring) {
      const u = x * ux + z * uz, v = -x * uz + z * ux;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const area = (u1 - u0) * (v1 - v0);
    if (area >= bestArea) continue;
    bestArea = area;
    const um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
    const cx = um * ux - vm * uz, cz = um * uz + vm * ux;
    let L = u1 - u0, W = v1 - v0;
    if (W > L) { [L, W] = [W, L]; [ux, uz] = [-uz, ux]; }
    best = { cx, cz, yaw: -Math.atan2(uz, ux), L, W };
  }
  return best!;
}
function toWorld(f: Frame, lx: number, lz: number): Vec2 {
  const c = Math.cos(f.yaw), s = Math.sin(f.yaw);
  return [f.cx + lx * c + lz * s, f.cz - lx * s + lz * c];
}
function toLocal(f: Frame, x: number, z: number): Vec2 {
  const c = Math.cos(f.yaw), s = Math.sin(f.yaw), dx = x - f.cx, dz = z - f.cz;
  return [dx * c - dz * s, dx * s + dz * c];
}

// ---------------------------------------------------------------- text atlas (2048 × 1024)
// Banners 7 × (256 × 512) along the top; play icons at the top right; scoreboard (1024 × 384) below;
// the printed kanat cloth (512 × 256) to its right.
const AW = 2048, AH = 1024;
const cell = (x: number, y: number, w: number, h: number): [number, number, number, number] =>
  [x / AW, 1 - (y + h) / AH, (x + w) / AW, 1 - y / AH];
const UV = {
  banner: (i: number) => cell(i * 256 + 2, 2, 252, 508),
  icon: (i: number) => cell(1792, i * 256, 256, 256),
  board: cell(0, 512, 1024, 384),
  kanat: cell(1024, 640, 512, 256),
};
const FONT = '"DM Sans", system-ui, sans-serif';

type Pose = 'football' | 'badminton' | 'cricket' | 'tennis' | 'volleyball';
/** Banner order along the SAC1 colonnade as seen from the Ground, left → right (east → west). The crest sits in the middle bay (as in web/02). */
const BANNERS: ({ pose: Pose; dark: string; light: string } | 'slogan' | 'crest')[] = [
  { pose: 'football', dark: '#4a2e2e', light: '#d9cdc4' },
  { pose: 'badminton', dark: '#5b4a39', light: '#ece3d3' },
  'slogan',
  'crest',
  { pose: 'cricket', dark: '#1d4f91', light: '#e3eefa' },
  { pose: 'tennis', dark: '#24594a', light: '#d5ebe1' },
  { pose: 'volleyball', dark: '#1b2a4a', light: '#dfe4ee' },
];

/** A generic athlete silhouette in brush-stroke duotone (no real likeness). Cell origin (x0, 0), 256 × 512. */
function drawAthlete(g: CanvasRenderingContext2D, x0: number, b: { pose: Pose; dark: string; light: string }, seed: number) {
  g.fillStyle = b.light; g.fillRect(x0, 0, 256, 512);
  // dry-brush streaks in the dark colour
  let s = seed;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  g.globalAlpha = 0.22; g.fillStyle = b.dark;
  for (let i = 0; i < 26; i++) g.fillRect(x0 + r() * 256 - 60, r() * 512, 60 + r() * 140, 3 + r() * 10);
  g.globalAlpha = 1;
  const lw = (w: number) => { g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round'; };
  const line = (pts: number[]) => { g.beginPath(); g.moveTo(x0 + pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) g.lineTo(x0 + pts[i], pts[i + 1]); g.stroke(); };
  const dot = (x: number, y: number, rr: number) => { g.beginPath(); g.arc(x0 + x, y, rr, 0, Math.PI * 2); g.fill(); };
  g.strokeStyle = b.dark; g.fillStyle = b.dark;
  // [head x, y], torso, arms, legs, prop per pose
  switch (b.pose) {
    case 'football':
      dot(128, 120, 28); lw(54); line([128, 160, 122, 290]); lw(22);
      line([110, 175, 66, 240, 58, 300]); line([146, 175, 196, 222, 214, 278]);
      lw(28); line([118, 290, 92, 380, 70, 470]); line([134, 290, 170, 370, 214, 420]);
      g.fillStyle = '#ffffff'; dot(204, 452, 26); g.strokeStyle = b.dark; lw(4); g.beginPath(); g.arc(x0 + 204, 452, 26, 0, Math.PI * 2); g.stroke();
      break;
    case 'badminton':
      dot(118, 140, 26); lw(50); line([118, 178, 128, 300]); lw(20);
      line([136, 186, 178, 130, 196, 70]); line([102, 190, 70, 250, 80, 290]);
      lw(26); line([122, 300, 104, 400, 96, 480]); line([136, 300, 168, 390, 186, 470]);
      lw(5); line([196, 70, 214, 22]); g.beginPath(); g.ellipse(x0 + 220, 18, 16, 22, 0.3, 0, Math.PI * 2); g.stroke();
      break;
    case 'cricket':
      dot(124, 110, 28); lw(56); line([124, 150, 132, 290]); lw(22);
      line([112, 166, 90, 110, 112, 62]); line([140, 166, 124, 100, 120, 64]);
      lw(16); line([116, 60, 150, 18]); lw(28); line([126, 290, 104, 390, 100, 480]); line([140, 290, 164, 380, 160, 480]);
      break;
    case 'tennis':
      dot(140, 116, 27); lw(52); line([138, 156, 126, 290]); lw(21);
      line([122, 170, 76, 128, 56, 82]); line([152, 170, 196, 210, 210, 262]);
      lw(27); line([120, 290, 100, 390, 84, 478]); line([134, 290, 160, 386, 176, 476]);
      lw(5); line([56, 82, 40, 50]); g.beginPath(); g.ellipse(x0 + 34, 30, 20, 26, -0.4, 0, Math.PI * 2); g.stroke();
      break;
    case 'volleyball':
      dot(128, 150, 26); lw(50); line([128, 186, 128, 310]); lw(20);
      line([114, 196, 104, 120, 112, 64]); line([142, 196, 152, 120, 146, 64]);
      lw(26); line([120, 310, 108, 400, 112, 486]); line([136, 310, 150, 400, 146, 486]);
      g.fillStyle = '#f2c14e'; dot(130, 40, 24);
      break;
  }
  // a darker band at the foot, like the print bleed on the real banners
  g.fillStyle = b.dark; g.globalAlpha = 0.85; g.fillRect(x0, 494, 256, 18); g.globalAlpha = 1;
}

function drawCrest(g: CanvasRenderingContext2D, x0: number) {
  g.fillStyle = '#2c3038'; g.fillRect(x0, 0, 256, 512);
  g.strokeStyle = '#e9ecef'; g.lineWidth = 5; g.lineJoin = 'round';
  const cx = x0 + 128;
  // wings
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(cx + s * 20, 92);
    g.quadraticCurveTo(cx + s * 70, 50, cx + s * 104, 64);
    g.lineTo(cx + s * 86, 84); g.lineTo(cx + s * 98, 92); g.lineTo(cx + s * 78, 108); g.lineTo(cx + s * 88, 118);
    g.quadraticCurveTo(cx + s * 60, 130, cx + s * 40, 120);
    g.stroke();
  }
  // shield
  g.beginPath();
  g.moveTo(cx - 44, 96); g.lineTo(cx + 44, 96); g.lineTo(cx + 44, 150);
  g.quadraticCurveTo(cx + 40, 190, cx, 214); g.quadraticCurveTo(cx - 40, 190, cx - 44, 150); g.closePath(); g.stroke();
  g.beginPath(); g.moveTo(cx - 22, 122); g.lineTo(cx, 168); g.lineTo(cx + 22, 122); g.moveTo(cx, 108); g.lineTo(cx, 196); g.stroke();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#f1f3f5'; g.font = `900 40px ${FONT}`; g.fillText(TEXT.crest, cx, 262, 236);
  g.font = `800 30px ${FONT}`; g.fillText(String(new Date().getFullYear()), cx, 300);
  // three diagonal stripes at the foot
  g.save(); g.beginPath(); g.rect(x0, 0, 256, 512); g.clip();
  g.fillStyle = '#e9ecef';
  for (let k = 0; k < 3; k++) {
    const y = 380 + k * 36;
    g.beginPath(); g.moveTo(x0, y + 60); g.lineTo(x0 + 256, y); g.lineTo(x0 + 256, y + 12); g.lineTo(x0, y + 72); g.closePath(); g.fill();
  }
  g.restore();
}

function drawSlogan(g: CanvasRenderingContext2D, x0: number) {
  g.fillStyle = '#3a3d42'; g.fillRect(x0, 0, 256, 512);
  g.fillStyle = '#f1f3f5'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillRect(x0 + 112, 92, 32, 5); g.fillRect(x0 + 112, 404, 32, 5);
  g.font = `800 44px ${FONT}`;
  TEXT.slogan.forEach((w, i) => g.fillText(w, x0 + 128, 160 + i * 62, 220));
}

function drawStatic(g: CanvasRenderingContext2D) {
  g.clearRect(0, 0, AW, AH);
  BANNERS.forEach((b, i) => {
    const x0 = i * 256;
    if (b === 'crest') drawCrest(g, x0);
    else if (b === 'slogan') drawSlogan(g, x0);
    else drawAthlete(g, x0, b, 97 + i * 31);
  });
  g.textAlign = 'center'; g.textBaseline = 'middle';
  // printed kanat cloth: cream with maroon borders and a row of orange suns (web/11)
  const kx = 1024, ky = 640;
  g.fillStyle = '#f3ead8'; g.fillRect(kx, ky, 512, 256);
  g.fillStyle = '#8c2f2f'; g.fillRect(kx, ky, 512, 22); g.fillRect(kx, ky + 234, 512, 22);
  g.fillStyle = '#c9883a'; g.fillRect(kx, ky + 26, 512, 6); g.fillRect(kx, ky + 224, 512, 6);
  for (let k = 0; k < 4; k++) {
    const sx = kx + 64 + k * 128, sy = ky + 128;
    g.fillStyle = '#e8590c';
    for (let r = 0; r < 12; r++) {
      const a = (r / 12) * Math.PI * 2;
      g.beginPath(); g.moveTo(sx + Math.cos(a) * 26, sy + Math.sin(a) * 26);
      g.lineTo(sx + Math.cos(a + 0.18) * 46, sy + Math.sin(a + 0.18) * 46); g.lineTo(sx + Math.cos(a - 0.18) * 46, sy + Math.sin(a - 0.18) * 46); g.fill();
    }
    g.beginPath(); g.arc(sx, sy, 26, 0, Math.PI * 2); g.fillStyle = '#f2b705'; g.fill();
    g.beginPath(); g.arc(sx, sy, 12, 0, Math.PI * 2); g.fillStyle = '#8c2f2f'; g.fill();
  }
  // play icons
  (['cricket', 'penalty'] as Game[]).forEach((k, i) => {
    const x = 1792, y = i * 256;
    g.beginPath(); g.arc(x + 128, y + 128, 116, 0, Math.PI * 2); g.fillStyle = '#ffffffe6'; g.fill();
    g.lineWidth = 10; g.strokeStyle = COL.valance; g.stroke();
    g.font = '140px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
    g.fillStyle = '#000'; g.fillText(TEXT.icon[k], x + 128, y + 136);
  });
}

// ---------------------------------------------------------------- scoreboard
interface Fixture { sport: Sport; a: string; b: string }
/** Deterministic fixture list for today: pairs of universities. Day: football / cricket; night: volleyball / football. */
function fixtures(seed: number, night: boolean): Fixture[] {
  const out: Fixture[] = [];
  const T = TEXT.teams, n = T.length;
  for (let i = 0; i < 12; i++) {
    const a = (seed + i) % n, b = (a + 1 + ((seed + i * 7) % (n - 1))) % n;
    const sport: Sport = night ? (i % 2 ? 'football' : 'volleyball') : (i % 2 ? 'cricket' : 'football');
    out.push({ sport, a: T[a], b: T[b] });
  }
  return out;
}
/** Cheap deterministic hash → 0..1. */
const rnd = (k: number) => { const s = Math.sin(k * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

/** Score lines for a fixture at progress t (0..1). Same inputs always give the same score. */
function score(f: Fixture, id: number, t: number): { left: string; right: string; clock: string } {
  const s = TEXT.sports[f.sport];
  if (f.sport === 'football') {
    const clock = t >= 1 ? 'FULL TIME' : `${Math.max(1, Math.floor(t * s.len))}' ${s.unit}`;
    let ga = 0, gb = 0;
    for (let k = 0; k < 5; k++) { const at = rnd(id * 10 + k); if (at < t) (rnd(id * 20 + k) > 0.5 ? ga++ : gb++); }
    return { left: String(ga), right: String(gb), clock };
  }
  if (f.sport === 'volleyball') {
    const sets = Math.min(2, Math.floor(t * 3)), p = t >= 1 ? 1 : (t * 3) % 1;
    let sa = 0, sb = 0;
    for (let k = 0; k < sets; k++) (rnd(id * 7 + k) > 0.45 ? sa++ : sb++);
    const aWins = rnd(id * 7 + sets) > 0.45, lose = Math.floor(14 + rnd(id + sets) * 9);
    const pa = Math.floor(p * (aWins ? 25 : lose)), pb = Math.floor(p * (aWins ? lose : 25));
    return { left: String(pa), right: String(pb), clock: t >= 1 ? 'MATCH OVER' : `SET ${sets + 1} · SETS ${sa}–${sb}` };
  }
  // cricket: team A bats first half, B chases in the second.
  const runsA = 70 + Math.floor(rnd(id) * 50), wA = Math.floor(rnd(id + 1) * 8);
  if (t < 0.5) { const p = t * 2; return { left: `${Math.floor(runsA * p)}/${Math.floor(wA * p)}`, right: 'YET TO BAT', clock: `${Math.floor(p * 10)}.${Math.floor((p * 60) % 6)} ${s.unit}` }; }
  const p = (t - 0.5) * 2, runsB = Math.floor((runsA + 10 - rnd(id + 2) * 25) * p);
  return { left: `${runsA}/${wA}`, right: `${runsB}/${Math.floor(rnd(id + 3) * 9 * p)}`, clock: t >= 1 ? 'FULL TIME' : `${Math.floor(p * 10)}.${Math.floor((p * 60) % 6)} OV · NEED ${Math.max(0, runsA + 1 - runsB)}` };
}

function drawBoard(g: CanvasRenderingContext2D, f: Fixture, s: { left: string; right: string; clock: string }, final: boolean) {
  const y = 512;
  g.fillStyle = COL.board; g.fillRect(0, y, 1024, 384);
  g.strokeStyle = COL.boardRim; g.lineWidth = 12; g.strokeRect(6, y + 6, 1012, 372);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#f2c14e'; g.font = `800 44px ${FONT}`;
  g.fillText(`CONCOURS · ${final ? 'FINAL · ' : ''}${TEXT.sports[f.sport].name}`, 512, y + 52, 960);
  g.fillStyle = '#e7ecf7'; g.font = `700 46px ${FONT}`;
  g.fillText(f.a, 256, y + 130, 440); g.fillText(f.b, 768, y + 130, 440);
  g.fillStyle = '#ff8a3d';
  const big = s.right.length > 7 ? 60 : 96;
  g.font = '800 96px ui-monospace, Menlo, monospace'; g.fillText(s.left, 256, y + 230, 440);
  g.font = `800 ${big}px ui-monospace, Menlo, monospace`; g.fillText(s.right, 768, y + 230, 440);
  g.fillStyle = '#ffffff55'; g.fillRect(510, y + 100, 4, 170);
  g.fillStyle = '#a5c8ff'; g.font = '700 40px ui-monospace, Menlo, monospace';
  g.fillText(s.clock, 512, y + 330, 960);
}

// ---------------------------------------------------------------- instanced people (one InstancedMesh of boxes)
// Each person is PARTS boxes: left leg, right leg, torso, head, hat (hair / cap / turban / helmet), extra (sash / drum).
const PARTS = 6;
type Hat = 'hair' | 'cap' | 'turban' | 'helmet';
type Extra = 'none' | 'sash' | 'drum';
interface Person {
  x: number; z: number; yaw: number; on: boolean; sit: boolean;
  swing: number; lift: number; scale: number; phase: number;
  hat: Hat; extra: Extra;
  /** Home / anchor (local metres, group-specific meaning). */
  hx: number; hz: number;
}
const HATS: Record<Hat, [number, number, number, number, number]> = {
  // top y, w, h, d, forward offset
  hair: [1.79, 0.24, 0.07, 0.24, -0.01],
  cap: [1.8, 0.25, 0.07, 0.3, 0.04],
  turban: [2.0, 0.32, 0.3, 0.32, 0],
  helmet: [1.83, 0.28, 0.14, 0.29, 0],
};

// ---------------------------------------------------------------- build
export function build(ctx: EventContext): EventStage {
  const [cx, cz] = ctx.place.center;
  const at = (dx: number, dz: number): Vec2 => [cx + dx, cz + dz];
  const solid: THREE.BufferGeometry[] = [], fabric: THREE.BufferGeometry[] = [], text: THREE.BufferGeometry[] = [];
  const vf = obb(VB_MAIN);
  const vb = (lx: number, lz: number) => toWorld(vf, lx, lz);

  // ---- athlete banners on SAC1's colonnade, hung from the balcony railing (sac-oat.ts: COL_H 6.2, railing v -3.66)
  const sac = ctx.places.get('sac1')?.ring;
  if (sac && sac.length > 2) {
    const [p0, p1] = [sac[0], sac[1]];
    const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    const U: Vec2 = [(p1[0] - p0[0]) / len, (p1[1] - p0[1]) / len];
    // outward normal: the one pointing at the Ground
    let N: Vec2 = [U[1], -U[0]];
    if ((cx - p0[0]) * N[0] + (cz - p0[1]) * N[1] < 0) N = [-N[0], -N[1]];
    const yaw = Math.atan2(N[0], N[1]);
    const n = Math.max(2, Math.round((len - 1.2) / 5.3) + 1), step = (len - 1.2) / (n - 1);
    const first = Math.max(0, Math.floor((n - 1 - BANNERS.length) / 2));
    BANNERS.forEach((_, i) => {
      // the footprint edge runs west → east, so from the Ground the first banner hangs at the east (left) end
      const u = 0.6 + step * (first + (BANNERS.length - 1 - i) + 0.5);
      const bx = p0[0] + U[0] * u, bz = p0[1] + U[1] * u;
      const out = 4.0, top = 7.45, h = 5.3, w = 2.6;
      const qx = bx + N[0] * out, qz = bz + N[1] * out;
      text.push(quad(w, h, UV.banner(i), qx, top - h / 2, qz, yaw));
      solid.push(paint(box(w, h, 0.02, bx + N[0] * (out - 0.03), top - h / 2, bz + N[1] * (out - 0.03), yaw), COL.bannerBack));
      solid.push(paint(box(w + 0.1, 0.06, 0.06, bx + N[0] * (out - 0.02), top + 0.02, bz + N[1] * (out - 0.02), yaw), COL.leg)); // top batten
    });
  }

  // ---- flags: tall white poles with yellow flags round the boundary (web/10), orange corner flags (web/13)
  const flagOn = (fx: number, fz: number, yaw: number, color: string, h: number, fw: number, fh: number) => {
    solid.push(paint(pole(0.045, h, fx, fz), COL.pole));
    fabric.push(paint(new THREE.PlaneGeometry(fw, fh).translate(fw / 2, h - fh / 2 - 0.05, 0).rotateY(yaw).translate(fx, 0, fz), color));
  };
  const ring = ctx.place.ring ?? [];
  const FLAGS = 16;
  for (let i = 0; i < FLAGS && ring.length; i++) {
    const p = ring[Math.floor((i / FLAGS) * ring.length)];
    const dx = cx - p[0], dz = cz - p[1], d = Math.hypot(dx, dz) || 1;
    flagOn(p[0] + (dx / d) * 4.5, p[1] + (dz / d) * 4.5, Math.atan2(dx, dz) + Math.PI / 2, COL.yellow, 5.2, 0.55, 0.85);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const [fx, fz] = at(sx * 30, sz * 48);
    flagOn(fx, fz, sx > 0 ? 0 : Math.PI, COL.orange, 1.6, 0.45, 0.35);
  }
  // navy / gold feather flags at the courts
  const feather = (fx: number, fz: number, yaw: number, color: string) => {
    solid.push(paint(pole(0.04, 4.2, fx, fz), COL.pole));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 1.0, 0, 0.75, 1.2, 0, 0, 4.1, 0, 0.75, 1.2, 0, 0.85, 3.4, 0, 0, 4.1, 0], 3));
    g.computeVertexNormals();
    fabric.push(paint(g.rotateY(yaw).translate(fx, 0, fz), color));
  };
  COURT_FLAGS.forEach(([x, z], i) => feather(...ctx.places.freeNear([x, z], 3), i * 1.3, COL.feather[i % COL.feather.length]));
  // printed kanat cloth on the basketball court's west edge (web/11)
  for (const kz of [-230, -222.5]) text.push(quad(7, 1.7, UV.kanat, -277.8, 0.95, kz, Math.PI / 2), quad(7, 1.7, UV.kanat, -277.84, 0.95, kz, -Math.PI / 2));
  for (const kz of [-233.6, -226.2, -218.8]) solid.push(paint(pole(0.04, 1.9, -277.9, kz), COL.leg));

  // ---- confetti on the pitch where the band marched (web/03)
  {
    let s = 4242;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 320; i++) {
      const [px, pz] = at((r() - 0.5) * 40, 22 + r() * 12);
      const w = 0.09 + r() * 0.08;
      fabric.push(paint(new THREE.PlaneGeometry(w, w * 0.7).rotateX(-Math.PI / 2).rotateY(r() * 6.28).translate(px, 0.125, pz), COL.confetti[i % COL.confetti.length]));
    }
  }

  // ---- scoreboard on the east touchline, facing west (towards the tents and the crowd)
  const [bx, bz] = at(37, 0);
  for (const s of [-1, 1]) solid.push(paint(box(0.25, 6.4, 0.25, bx + 0.2, 3.2, bz + s * 3.2), COL.leg));
  solid.push(paint(box(0.3, 3.4, 7.0, bx + 0.12, 4.4, bz), COL.board));
  text.push(quad(6.6, 2.48, UV.board, bx - 0.05, 4.4, bz, -Math.PI / 2));

  // ---- play spots: behind the batting crease, and the penalty spot in front of the SAC1 goal
  const spots: { game: Game; at: Vec2; icon: number }[] = [
    { game: 'cricket', at: at(1.6, 11.6), icon: 0 },
    { game: 'penalty', at: at(0, 37), icon: 1 },
  ];
  for (const s of spots) {
    solid.push(paint(pole(0.03, 1.6, s.at[0], s.at[1]), COL.pole));
    text.push(quad(1.1, 1.1, UV.icon(s.icon), s.at[0], 2.2, s.at[1], 0), quad(1.1, 1.1, UV.icon(s.icon), s.at[0], 2.2, s.at[1], Math.PI / 2));
  }

  // ---- static meshes
  const canvas = document.createElement('canvas');
  canvas.width = AW; canvas.height = AH;
  const g2 = canvas.getContext('2d')!;
  drawStatic(g2);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const solidMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const fabricMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const textMat = new THREE.MeshLambertMaterial({ map: tex, transparent: true, alphaTest: 0.05, side: THREE.FrontSide, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.12 });
  const ringMat = new THREE.MeshBasicMaterial({ color: '#f2c14e', transparent: true, opacity: 0.7, depthWrite: false });
  const solidMesh = new THREE.Mesh(mergeGeometries(solid), solidMat);
  const fabricMesh = new THREE.Mesh(mergeGeometries(fabric), fabricMat);
  const textMesh = new THREE.Mesh(mergeGeometries(text), textMat);
  const ringGeo = mergeGeometries(spots.map((s) => new THREE.RingGeometry(PLAY_R - 0.35, PLAY_R, 32).rotateX(-Math.PI / 2).translate(s.at[0], 0.13, s.at[1])));
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  solidMesh.castShadow = fabricMesh.castShadow = true;
  for (const g of [...solid, ...fabric, ...text]) g.dispose();

  // ---- night floodlight pools: soft additive ellipses on the Ground and the courts (web/05, 12, 13)
  const pools: THREE.BufferGeometry[] = [];
  const pool = (px: number, pz: number, rx: number, rz: number, yaw: number, y: number, k: number) => {
    const g = new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2).scale(rx, 1, rz).rotateY(yaw).translate(px, y, pz);
    const n = g.getAttribute('position').count, c = new Float32Array(n * 3);
    tmpC.set('#ffe9c2').multiplyScalar(k);
    // vertex 0 is the centre; the rim fades to black (no light under additive blending)
    c[0] = tmpC.r; c[1] = tmpC.g; c[2] = tmpC.b;
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    pools.push(g);
  };
  pool(cx, cz, 44, 64, 0, 0.16, 0.42);
  { const [px, pz] = vb(VB_COURT, 0); pool(px, pz, 11, 15, vf.yaw + Math.PI / 2, 0.16, 0.55); }
  for (const [px, pz] of BASKET_C) pool(px, pz, 11, 18, 0, 0.2, 0.4);
  const poolMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const poolMesh = new THREE.Mesh(mergeGeometries(pools), poolMat);
  for (const g of pools) g.dispose();
  poolMesh.renderOrder = 1;
  poolMesh.visible = false;

  // ---- people: band, seated audience, field players, volleyball players, night spectators
  let seed = 31;
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const pk = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const people: Person[] = [];
  const mkP = (hat: Hat = 'hair', extra: Extra = 'none'): Person =>
    ({ x: 0, z: 0, yaw: 0, on: false, sit: false, swing: 0, lift: 0, scale: 0.92 + r() * 0.14, phase: r() * 6.28, hat, extra, hx: 0, hz: 0 });
  const range = (n: number, f: (i: number) => Person) => { const s = people.length; for (let i = 0; i < n; i++) people.push(f(i)); return [s, s + n] as const; };
  const BAND = range(10, (i) => mkP('turban', i === 3 || i === 6 || i === 9 ? 'drum' : 'sash'));
  const SEATED = range(48, () => mkP());
  const FIELD = range(16, () => mkP());
  const VBP = range(12, () => mkP());
  const FANS = range(64, () => mkP());
  const N = people.length;
  const BALLS = N * PARTS; // two ball instances after the people: football, volleyball
  const boxGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, -0.5, 0); // pivot at the top centre
  const peopleMat = new THREE.MeshLambertMaterial();
  const crowd = new THREE.InstancedMesh(boxGeo, peopleMat, BALLS + 2);
  crowd.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  crowd.frustumCulled = false;
  const _c = new THREE.Color();
  const color = (i: number, legs: string, torso: string, skin: string, hat: string, extra = '#000000') => {
    const k = i * PARTS;
    crowd.setColorAt(k, _c.set(legs)); crowd.setColorAt(k + 1, _c.set(legs));
    crowd.setColorAt(k + 2, _c.set(torso)); crowd.setColorAt(k + 3, _c.set(skin));
    crowd.setColorAt(k + 4, _c.set(hat)); crowd.setColorAt(k + 5, _c.set(extra));
  };
  for (let i = BAND[0]; i < BAND[1]; i++) color(i, KIT.black, KIT.tunic, pk(SKINS), KIT.turban, people[i].extra === 'drum' ? KIT.drum : KIT.tartan);
  for (let i = SEATED[0]; i < SEATED[1]; i++) color(i, pk(FAN_PANTS), pk(FAN_SHIRTS), pk(SKINS), pk(HAIR));
  for (let i = FANS[0]; i < FANS[1]; i++) color(i, pk(FAN_PANTS), pk(FAN_SHIRTS), pk(SKINS), pk(HAIR));
  for (let i = VBP[0]; i < VBP[1]; i++) { const j = i - VBP[0]; color(i, KIT.shorts, j < 6 ? KIT.dau : KIT.black, pk(SKINS), pk(HAIR)); }
  crowd.setColorAt(BALLS, _c.set('#f4f4f0'));
  crowd.setColorAt(BALLS + 1, _c.set('#f2c14e'));

  // Static layouts. Seated audience: 4 rows facing the band's loop (+z).
  for (let i = SEATED[0]; i < SEATED[1]; i++) {
    const j = i - SEATED[0], row = Math.floor(j / 12), col = j % 12;
    const [x, z] = at(-12 + col * 2.1 + (row % 2) * 0.9 + (r() - 0.5) * 0.4, 20.3 - row * 1.2);
    Object.assign(people[i], { x, z, yaw: (r() - 0.5) * 0.4, sit: true });
  }
  // Night fans round the volleyball court in use: 2 rows on the outer sideline, 2 rows at the far end from the
  // wall, a row in the gap between the two courts (web/05, 12).
  {
    // The rubble wall runs along VB_MAIN[0]→[1]; the free end (towards SAC1) is on the other local-z side.
    const wm: Vec2 = [(VB_MAIN[0][0] + VB_MAIN[1][0]) / 2, (VB_MAIN[0][1] + VB_MAIN[1][1]) / 2];
    const out = Math.sign(VB_COURT), free = -Math.sign(toLocal(vf, wm[0], wm[1])[1]) || 1;
    const spots2: [number, number][] = [];
    for (let row = 0; row < 2; row++) for (let k = 0; k < 14; k++) spots2.push([VB_COURT + out * (6.0 + row * 0.8), -8.5 + k * 1.3 + row * 0.5]);
    for (let row = 0; row < 2; row++) for (let k = 0; k < 10; k++) spots2.push([VB_COURT - 4.5 + k * 1.0 + row * 0.4, free * (10.3 + row * 0.8)]);
    for (let k = 0; k < 16; k++) spots2.push([0, -8 + k * 1.05]);
    for (let i = FANS[0]; i < FANS[1]; i++) {
      const [lx, lz] = spots2[(i - FANS[0]) % spots2.length];
      const jx = lx + (r() - 0.5) * 0.35, jz = lz + (r() - 0.5) * 0.35;
      const [x, z] = vb(jx, jz), [tx, tz] = vb(VB_COURT, jz * 0.4);
      Object.assign(people[i], { x, z, hx: x, hz: z, yaw: Math.atan2(tx - x, tz - z) + (r() - 0.5) * 0.5 });
    }
  }

  // ---- field: football (red vs DAU navy) or cricket (whites); 16 slots
  type FieldSport = 'football' | 'cricket';
  let fieldSport: FieldSport | null = null;
  const setField = (sport: FieldSport) => {
    fieldSport = sport;
    for (let k = 0; k < 16; k++) {
      const i = FIELD[0] + k, p = people[i];
      p.hat = 'hair';
      if (sport === 'football') {
        // 0–5 DAU navy (0 keeper), 6–11 red (6 keeper), 12 referee, 13–15 off
        const dau = k < 6, keeper = k === 0 || k === 6;
        if (k >= 12) { p.on = k === 12; color(i, KIT.shorts, KIT.ref, pk(SKINS), pk(HAIR)); }
        else color(i, dau ? KIT.shorts : KIT.red, keeper ? (dau ? KIT.neon : KIT.black) : dau ? KIT.dau : KIT.red, pk(SKINS), pk(HAIR));
        const side = dau ? 1 : -1, j = dau ? k : k - 6;
        const home: [number, number][] = [[0, 45], [-14, 30], [14, 30], [-10, 10], [10, 10], [0, -4]];
        if (k < 12) { p.hx = home[j][0]; p.hz = home[j][1] * side; p.on = true; }
        else { p.hx = 0; p.hz = 0; }
        if (k >= 13) p.on = false;
      } else {
        // 0 striker, 1 non-striker, 2 bowler, 3 keeper, 4–12 fielders, 13 umpire (bowler's end), 14 square-leg umpire, 15 off
        p.on = k < 15;
        const ump = k === 13 || k === 14;
        if (ump) { p.hat = 'cap'; color(i, KIT.black, KIT.umpShirt, pk(SKINS), KIT.redCap); }
        else { p.hat = k < 2 ? 'helmet' : 'hair'; color(i, KIT.white, KIT.white, pk(SKINS), k < 2 ? KIT.dau : pk(HAIR)); }
        const fixed: [number, number][] = [[-0.5, 8.6], [0.9, -8.9], [0.6, -24], [0, 14.2]];
        if (k < 4) [p.hx, p.hz] = fixed[k];
        else if (k === 13) [p.hx, p.hz] = [0.2, -11.8];
        else if (k === 14) [p.hx, p.hz] = [-21, 8.8];
        else {
          const a = ((k - 4) / 9) * Math.PI * 2 + 0.4, d = k === 4 ? 4 : 17 + ((k * 7) % 5) * 3.4;
          [p.hx, p.hz] = k === 4 ? [2.2, 13.2] : [Math.sin(a) * d, 4 + Math.cos(a) * d];
        }
      }
      p.x = cx + p.hx; p.z = cz + p.hz;
    }
    if (crowd.instanceColor) crowd.instanceColor.needsUpdate = true;
  };
  setField('football');

  // Tents on the west touchline: the shared Ground stalls, Concours theme (src/events/shared/ground-stalls.ts).
  const stalls = ctx.place.ring ? groundStalls(ctx.scene, ctx.place.ring, STALL_THEMES.concours) : null;

  const group = new THREE.Group();
  group.name = 'event-concours';
  group.add(solidMesh, fabricMesh, textMesh, ringMesh, crowd, poolMesh);
  ctx.scene.add(group);

  // ---- matrices
  const _m = new THREE.Matrix4(), _root = new THREE.Matrix4(), _a = new THREE.Matrix4();
  const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler();
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const part = (k: number, px: number, py: number, pz: number, sx: number, sy: number, sz: number, rotX = 0) => {
    _e.set(rotX, 0, 0);
    _a.compose(_p.set(px, py, pz), _q.setFromEuler(_e), _s.set(sx, sy, sz));
    crowd.setMatrixAt(k, _m.multiplyMatrices(_root, _a));
  };
  const write = (i: number) => {
    const p = people[i], k = i * PARTS;
    if (!p.on) { for (let j = 0; j < PARTS; j++) crowd.setMatrixAt(k + j, zero); return; }
    _e.set(0, p.yaw, 0);
    _root.compose(_p.set(p.x, p.lift, p.z), _q.setFromEuler(_e), _s.setScalar(p.scale));
    const dy = p.sit ? -0.52 : 0;
    if (p.sit) {
      part(k, -0.1, 0.4, 0, 0.16, 0.8, 0.18, -Math.PI / 2 + 0.15);
      part(k + 1, 0.1, 0.4, 0, 0.16, 0.8, 0.18, -Math.PI / 2 + 0.15);
    } else {
      part(k, -0.1, 0.9, 0, 0.16, 0.9, 0.18, p.swing);
      part(k + 1, 0.1, 0.9, 0, 0.16, 0.9, 0.18, -p.swing);
    }
    part(k + 2, 0, 1.5 + dy, 0, 0.44, 0.62, 0.24);
    part(k + 3, 0, 1.76 + dy, 0, 0.22, 0.24, 0.22);
    const h = HATS[p.hat];
    part(k + 4, 0, h[0] + dy, h[4], h[1], h[2], h[3]);
    if (p.extra === 'sash') part(k + 5, 0, 1.44 + dy, 0.13, 0.36, 0.42, 0.06);
    else if (p.extra === 'drum') part(k + 5, 0, 1.15 + dy, 0.3, 0.44, 0.36, 0.36);
    else crowd.setMatrixAt(k + 5, zero);
  };
  const ball = (slot: number, on: boolean, x = 0, y = 0, z = 0, size = 0.22) => {
    if (!on) { crowd.setMatrixAt(BALLS + slot, zero); return; }
    _root.identity();
    _a.compose(_p.set(x, y + size, z), _q.identity(), _s.setScalar(size));
    crowd.setMatrixAt(BALLS + slot, _a);
  };
  const setOn = (rg: readonly [number, number], on: boolean) => { for (let i = rg[0]; i < rg[1]; i++) people[i].on = on; };

  // Volleyball players: 6 a side on the court in use, facing the net (local z = 0).
  for (let i = VBP[0]; i < VBP[1]; i++) {
    const j = i - VBP[0], side = j < 6 ? 1 : -1, q = j % 6;
    people[i].hx = VB_COURT + (q % 3 - 1) * 2.8;
    people[i].hz = side * (q < 3 ? 2.2 : 6.4);
  }

  // ---- scoreboard + mode state
  const day = Math.floor(Date.now() / 864e5);
  const lists = { day: fixtures(day, false), night: fixtures(day + 3, true) };
  let boardKey = '', tickT = 0, playT = 0;
  let mode: Mode | null = null;
  const NIGHT_END = 23; // IST hour the night games wrap up; the final runs in the 90 minutes before
  const modeNow = (): Mode => {
    if (PIN === 'band') return 'inaug';
    if (PIN === 'night') return 'night';
    const h = ctx.hour();
    return h < 10 ? 'inaug' : h < 18 ? 'day' : 'night';
  };
  const crowdFor = (m: Mode) => {
    if (m === 'inaug') ctx.setCrowd(at(-21, 22), 5, ctx.def.crowd.share);
    else if (m === 'day') ctx.setCrowd(at(-35, 0), 8, ctx.def.crowd.share);
    else ctx.setCrowd(vb(VB_COURT + Math.sign(VB_COURT) * 9, 0), 6, ctx.def.crowd.share);
  };
  const refresh = () => {
    const h = ctx.hour();
    const m = modeNow();
    const pinSport = PIN === 'cricket' || PIN === 'football' || PIN === 'volleyball' ? PIN : null;
    const final = PIN === 'final' || (!pinSport && PIN !== 'band' && h >= NIGHT_END - 1.5);
    const night = m === 'night';
    const list = night ? lists.night : lists.day;
    const fx = final ? 0 : Math.floor(playT / FIXTURE_S);
    let f = list[fx % list.length];
    if (pinSport) f = [...lists.day, ...lists.night].find((x) => x.sport === pinSport)!;
    if (final) f = { sport: 'football', a: TEXT.final.a, b: TEXT.final.b };
    const t = pinSport ? 0.72 : final ? Math.min(1, Math.max(0.02, (h - (NIGHT_END - 1.5)) / 1.4)) : (playT % FIXTURE_S) / FIXTURE_S;
    const s = score(f, fx * 31 + day, t);
    const key = `${f.sport}|${f.a}|${f.b}|${s.left}|${s.right}|${s.clock}|${final}`;
    if (key !== boardKey) {
      boardKey = key;
      drawBoard(g2, f, s, final);
      tex.needsUpdate = true;
    }
    // what's on the pitch follows the board (volleyball fixtures leave football on the floodlit Ground)
    const want: FieldSport = f.sport === 'cricket' ? 'cricket' : 'football';
    if (m !== mode || want !== fieldSport) {
      mode = m;
      setOn(BAND, m === 'inaug');
      setOn(SEATED, m === 'inaug');
      setOn(VBP, m !== 'inaug');
      setOn(FANS, m === 'night');
      setField(want);
      if (m === 'inaug') setOn(FIELD, false);
      crowdFor(m);
      for (let i = 0; i < N; i++) write(i);
      crowd.instanceMatrix.needsUpdate = true;
    }
  };
  refresh();
  // ---- play prompt (reuses the systems prompt style), I or tap
  const hud = document.getElementById('hud') ?? document.body;
  const hudPrompt = document.querySelector<HTMLElement>('.sys-prompt');
  const btn = document.createElement('button');
  btn.className = 'sys-prompt';
  btn.hidden = true;
  hud.appendChild(btn);
  let here: Game | null = null;
  const launch = () => {
    if (!here) return;
    const detail = { id: here, from: 'concours', handled: false };
    window.dispatchEvent(new CustomEvent('verse:minigame', { detail }));
    if (!detail.handled) ctx.toast(pick(TEXT.soon), TEXT.icon[here]);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.code !== 'KeyE' || !here || btn.hidden || e.repeat) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    launch();
  };
  btn.addEventListener('click', launch);
  window.addEventListener('keydown', onKey);

  if (PIN === 'play' && import.meta.env.DEV) {
    const v = (window as unknown as { __verse?: { player?: { x: number; z: number; heading: number } } }).__verse;
    if (v?.player) Object.assign(v.player, { x: spots[0].at[0] - 1, z: spots[0].at[1] + 1.2, heading: Math.PI });
  }

  // ---- motion
  let bandS = 0, vbT = 0, vbFrom = 0, vbTo = 6;
  const BAND_RX = 16, BAND_RZ = 4.2, BAND_C = at(0, 29);
  const bandPer = Math.PI * Math.sqrt(2 * (BAND_RX * BAND_RX + BAND_RZ * BAND_RZ));
  const ballF: [number, number] = [0, 0];
  const moveTo = (p: Person, tx: number, tz: number, maxV: number, dt: number) => {
    const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
    const v = Math.min(maxV, d * 1.6);
    if (d > 0.05) { p.x += (dx / d) * v * dt; p.z += (dz / d) * v * dt; }
    if (d > 0.3) p.yaw = Math.atan2(dx, dz);
    p.phase += dt * (4 + v * 2);
    p.swing = Math.sin(p.phase) * Math.min(0.7, v * 0.18);
    return v;
  };

  return {
    update(dt, time, player) {
      playT += dt;
      if ((tickT -= dt) <= 0) { tickT = TICK_S; refresh(); }
      ringMat.opacity = 0.45 + Math.sin(time * 3) * 0.25;
      const night = ctx.night();
      poolMesh.visible = night > 0.05 && mode !== 'inaug';
      poolMat.color.setScalar(Math.min(1, night * 1.3));
      textMat.emissiveIntensity = 0.12 + night * 0.35;
      stalls?.update(night);

      // Prompt
      let next: Game | null = null;
      for (const s of spots) if (Math.hypot(player.x - s.at[0], player.z - s.at[1]) < PLAY_R) next = s.game;
      if (next !== here) {
        here = next;
        if (here) btn.innerHTML = `<kbd>E</kbd> ${TEXT.icon[here]} ${TEXT.prompt[here]}`;
      }
      const busy = !!(hudPrompt && !hudPrompt.hidden && hudPrompt !== btn) || !!document.querySelector('.sys-modal:not([hidden])');
      btn.hidden = !here || busy;

      // People: only animate when the player could see them.
      if (Math.hypot(player.x - cx, player.z - cz) > NEAR_M) return;
      if (mode === 'inaug') {
        bandS += dt * 1.15;
        for (let i = BAND[0]; i < BAND[1]; i++) {
          const p = people[i], s = (bandS - (i - BAND[0]) * 1.8) / bandPer * Math.PI * 2;
          p.x = BAND_C[0] + Math.cos(s) * BAND_RX; p.z = BAND_C[1] + Math.sin(s) * BAND_RZ;
          p.yaw = Math.atan2(-Math.sin(s) * BAND_RX, Math.cos(s) * BAND_RZ);
          p.phase = bandS * 4.4; p.swing = Math.sin(p.phase) * 0.42;
          write(i);
        }
      } else {
        // field
        if (fieldSport === 'football') {
          ballF[0] = 15 * Math.sin(time * 0.23) + 6 * Math.sin(time * 0.61);
          ballF[1] = 32 * Math.sin(time * 0.11) + 9 * Math.sin(time * 0.43 + 1);
          const chase = [-1, -1], best = [1e9, 1e9];
          for (let k = 0; k < 12; k++) {
            if (k === 0 || k === 6) continue;
            const p = people[FIELD[0] + k], t = k < 6 ? 0 : 1;
            const d = Math.hypot(p.x - cx - ballF[0], p.z - cz - ballF[1]);
            if (d < best[t]) { best[t] = d; chase[t] = k; }
          }
          for (let k = 0; k < 13; k++) {
            const p = people[FIELD[0] + k];
            let tx = p.hx, tz = p.hz;
            if (k === 0 || k === 6) { tx = Math.max(-3, Math.min(3, ballF[0] * 0.12)); tz = p.hz; }
            else if (k === chase[0] || k === chase[1]) { tx = ballF[0] + (k < 6 ? 0.6 : -0.6); tz = ballF[1] + (k < 6 ? 0.7 : -0.7); }
            else if (k === 12) { tx = ballF[0] * 0.6 + 8; tz = ballF[1] * 0.9; }
            else { tx = p.hx + (ballF[0] - p.hx) * 0.3; tz = p.hz + (ballF[1] - p.hz) * 0.4; }
            moveTo(p, cx + tx, cz + tz, k === chase[0] || k === chase[1] ? 5.2 : 3.4, dt);
            if (Math.hypot(tx + cx - p.x, tz + cz - p.z) < 0.5) p.yaw = Math.atan2(cx + ballF[0] - p.x, cz + ballF[1] - p.z);
            write(FIELD[0] + k);
          }
          ball(0, true, cx + ballF[0], 0, cz + ballF[1]);
        } else if (fieldSport === 'cricket') {
          // bowler: 3 s run-up from 24 m to the crease, then walk back for 7 s
          const cyc = (time % 10) / 10, b = people[FIELD[0] + 2];
          const runZ = cyc < 0.3 ? -24 + (cyc / 0.3) * 13 : -11 - ((cyc - 0.3) / 0.7) * 13;
          b.x = cx + 0.6; b.z = cz + runZ; b.yaw = cyc < 0.3 ? 0 : Math.PI;
          b.phase += dt * (cyc < 0.3 ? 11 : 6); b.swing = Math.sin(b.phase) * (cyc < 0.3 ? 0.65 : 0.3);
          for (let k = 0; k < 15; k++) {
            const p = people[FIELD[0] + k];
            if (k !== 2) {
              p.x = cx + p.hx; p.z = cz + p.hz;
              p.yaw = k === 0 || k === 3 ? Math.PI : Math.atan2(-p.hx, 8.6 - p.hz) + Math.sin(time * 0.5 + p.phase) * 0.15;
              p.swing = 0;
            }
            write(FIELD[0] + k);
          }
          ball(0, cyc > 0.27 && cyc < 0.33, cx + 0.3, 1.2, cz - 11 + ((cyc - 0.27) / 0.06) * 19, 0.09);
        }
        // volleyball rally: the ball arcs over the net every 1.5 s
        vbT += dt;
        if (vbT > 1.5) { vbT = 0; vbFrom = vbTo; vbTo = (vbFrom < 6 ? 6 : 0) + Math.floor(rnd(time) * 6); }
        const u = vbT / 1.5, A = people[VBP[0] + vbFrom], B = people[VBP[0] + vbTo];
        for (let i = VBP[0]; i < VBP[1]; i++) {
          const p = people[i], [x, z] = vb(p.hx + Math.sin(time * 1.3 + p.phase) * 0.4, p.hz);
          p.x = x; p.z = z;
          const [nx, nz] = vb(p.hx, 0);
          p.yaw = Math.atan2(nx - x, nz - z);
          p.lift = p === A && u < 0.2 ? Math.sin((u / 0.2) * Math.PI) * 0.45 : 0;
          write(i);
        }
        ball(1, true, A.x + (B.x - A.x) * u, 2.2 + Math.sin(u * Math.PI) * 4.2, A.z + (B.z - A.z) * u, 0.21);
        if (mode === 'night') {
          for (let i = FANS[0]; i < FANS[1]; i++) {
            const p = people[i];
            p.lift = (i % 3 === 0) ? Math.max(0, Math.sin(time * 6 + p.phase)) * 0.1 : 0;
            write(i);
          }
        }
      }
      if (mode === 'inaug') { ball(0, false); ball(1, false); }
      crowd.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      ctx.scene.remove(group);
      stalls?.dispose();
      for (const m of [solidMesh, fabricMesh, textMesh, ringMesh, poolMesh]) m.geometry.dispose();
      for (const m of [solidMat, fabricMat, textMat, ringMat, poolMat, peopleMat]) m.dispose();
      boxGeo.dispose();
      crowd.dispose();
      tex.dispose();
      window.removeEventListener('keydown', onKey);
      btn.remove();
    },
  };
}
