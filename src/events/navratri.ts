/**
 * Tarang: Navratri garba on the Ground (D3 / V4). Loaded by the events engine (src/systems/events.ts) only while the
 * `navratri` event is live, so it costs nothing the rest of the year.
 *
 * Reference photos: refs/events/navratri/web/ (DAU news, "Tarang 2025", 30 Sep – 1 Oct 2025). They show:
 *  - a wooden *mandvi* with red posts and cross beams in the middle of the circle, under a tent of cream / yellow /
 *    red fabric strips and dense warm-white fairy-light strings that radiate from a tall centre out to a pole ring,
 *  - a red-and-yellow shamiana valance round the edge with fairy-light curtains hanging under it,
 *  - a big stage: gold/yellow carpeted deck, a two-level black truss rig with par cans and blinders, blue and amber
 *    beams in haze, an LED screen with the artist's name, flanked by stepped stained-glass mandala panels in blue
 *    LED frames, speaker stacks on the grass,
 *  - dancers on dark grass with confetti: lots of white/cream kurtas, colourful chaniya cholis, loose circles,
 *  - an aarti with a red thali before the garba.
 *
 * Builds, around the event spot:
 *  - the mandvi (plinth, red frame, small fabric roof, mataji picture, *garbo* lamp, aarti thali) and the centre mast,
 *  - 24 fabric ribbons + 24 bulb strings from the mast to 12 poles, the valance and the fairy curtain,
 *  - three rings of dancers going anticlockwise: 3-step garba bob, a spin every 8 beats, *teen taali* claps,
 *  - the stage opposite the Ground's door, facing the circle, with a band (2 singers, 2 dhol players, a drummer) and
 *    sweeping beams at night. The LED screen alternates between the two artists named in the DAU report.
 * Spectators (the engine's NPC crowd) are moved to the side of the circle that faces the Ground's door.
 *
 * Entry point for the E2 garba minigame: inside the circle a "Join the garba" prompt shows (tap, or I).
 * It fires a cancelable `verse:minigame` window event `{ id: 'garba', from: 'navratri', handled: false }`. Whoever
 * starts the game calls `preventDefault()` or sets `detail.handled = true` (the same contract as concours.ts).
 * If nobody does (E2 not built yet), the player gets a toast and +XP once a night.
 *
 * Budget: 7 draw calls (solid, atlas, bulbs, beams, dancer bodies, heads, arms); no shadow casters.
 * Dancer and beam matrices only update while the player is within ~160 m.
 * Debug: `?event=navratri&hour=21` (engine). `?navratri=circle|stage|wide` puts the player there (dev only).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { EventContext, EventStage } from '../systems/events';
import type { Vec2 } from '../world/geo';

// ---------------------------------------------------------------- text
const TEXT = {
  prompt: 'Join the garba',
  joined: [
    'Teen taali! Tame pan ramo cho? 💃',
    'Circle mein aa gaye, ab nikalna mushkil hai.',
    'Ek taali, be taali, tran taali… ghoomo!',
    'Dholi taro dhol baaje… aur tu bhi.',
    'Aarti ho gayi, ab subah tak garba.',
  ],
  xpReason: 'Tarang night',
  banner: 'TARANG',
  bannerSub: 'NAVRATRI · DAU',
  // Both named in the DAU news report on Tarang 2025 (refs/events/navratri/web/SOURCES.md).
  artists: ['Rishikesh Gadhvi', 'Ishani Dave'],
  screenTop: 'TARANG · LIVE',
};
const JOIN_KEY = 'daiict-verse:garba-joined';
const params = new URLSearchParams(location.search);
const DEBUG = params.get('navratri');

// ---------------------------------------------------------------- layout (metres)
const BPM = 112;
const RINGS = [{ r: 5.0, n: 14, speed: 0.15 }, { r: 7.7, n: 22, speed: 0.11 }, { r: 10.4, n: 30, speed: 0.085 }];
const CIRCLE_R = 11.6; // "inside the circle" test
const POLE_R = 13.2;
const POLES = 12;
const POLE_H = 4.6;
const MAST_H = 7.6;
const STRING_BULBS = 30; // per radial string
const CURTAIN_STRANDS = 10; // per sector
const CURTAIN_BULBS = 5;
const STAGE_R = 25; // stage centre, from the circle centre
const DECK = 1.4;
const TRUSS_H = 9.6;
const FAR = 160;
/** Musicians in stage space (x across, z towards the circle). */
const MUSICIANS: { x: number; z: number; kind: 'dhol' | 'singer' | 'drums'; outfit: string }[] = [
  { x: -0.9, z: 1.7, kind: 'singer', outfit: '#e8590c' },
  { x: 1.0, z: 1.7, kind: 'singer', outfit: '#f4efe4' },
  { x: -3.6, z: -1.0, kind: 'dhol', outfit: '#f1e3c6' },
  { x: -2.4, z: -1.2, kind: 'dhol', outfit: '#c92a2a' },
  { x: 3.2, z: -1.6, kind: 'drums', outfit: '#1d1d1f' },
];

const CHANIYA = ['#d6336c', '#f08c00', '#e8590c', '#ae3ec9', '#2b8a3e', '#f6c445', '#1c7ed6', '#c2255c', '#0ca678', '#fd7e14', '#7048e8', '#e64980', '#f783ac'];
const KURTA = ['#f6f3ec', '#ffffff', '#efe3c8', '#f5d0dc', '#dbe7f3', '#e9dcc0', '#f4efe4'];
const SKINS = ['#8d5a3c', '#a86f4c', '#c08a64', '#d4a27c', '#7a4a30', '#b87d56'];
const FABRIC = ['#f3e6c4', '#f2c230', '#c92a2a', '#f3e6c4', '#e8a317', '#9c1c2e'];
const WARM = new THREE.Color('#ffe3a6');
const PARS = ['#4d7cff', '#ffffff', '#ff9a3c', '#c04dff', '#4d7cff', '#ffcf66'];
const BEAMS = ['#3b6cff', '#ff9a3c'];
const COL = {
  post: '#a3221f', beam: '#8a1c1a', plinth: '#efe2c4', plinthTop: '#c92a2a', mast: '#6b4a2f', pole: '#6b4a2f',
  valance: '#c62828', valanceHem: '#f2c230', carpet: '#d4a53a', skirt: '#141414', truss: '#2b2d31', wall: '#0d0d10',
  speaker: '#1a1b1e', cone: '#3d3f44', dhol: '#a0522d', drum: '#e9ecef', cymbal: '#d4a53a',
};

// ---------------------------------------------------------------- scratch
const _m = new THREE.Matrix4(), _root = new THREE.Matrix4(), _a = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler();
const _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _one = new THREE.Vector3(1, 1, 1), _c = new THREE.Color();
const _up = new THREE.Vector3(0, 1, 0), _d = new THREE.Vector3();

// ---------------------------------------------------------------- geometry helpers
/** Non-indexed, uv dropped, painted one colour: for the solid (Lambert, vertex-colour) mesh. */
function paint(g: THREE.BufferGeometry, color: string): THREE.BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  if (geo.getAttribute('uv')) geo.deleteAttribute('uv');
  const c = new THREE.Color(color), n = geo.attributes.position.count, arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(arr, i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
/** A square rod from a to b (thickness t). */
function rod(a: THREE.Vector3, b: THREE.Vector3, t: number): THREE.BufferGeometry {
  _d.subVectors(b, a);
  const len = _d.length();
  const g = new THREE.BoxGeometry(t, len, t);
  g.applyQuaternion(_q.setFromUnitVectors(_up, _d.normalize()));
  return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}
/** Box truss from a to b: 4 chords and zigzag diagonals on two faces. u, v: unit vectors across the truss. */
function truss(out: THREE.BufferGeometry[], a: THREE.Vector3, b: THREE.Vector3, u: THREE.Vector3, v: THREE.Vector3, size = 0.4) {
  const h = size / 2, len = a.distanceTo(b), steps = Math.max(2, Math.round(len / 0.55));
  const corner = (p: THREE.Vector3, su: number, sv: number) => p.clone().addScaledVector(u, su * h).addScaledVector(v, sv * h);
  for (const [su, sv] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) out.push(paint(rod(corner(a, su, sv), corner(b, su, sv), 0.06), COL.truss));
  const at = (t: number) => a.clone().lerp(b, t);
  for (const su of [-1, 1]) {
    for (let i = 0; i < steps; i++) {
      const p0 = corner(at(i / steps), su, i % 2 ? 1 : -1), p1 = corner(at((i + 1) / steps), su, i % 2 ? -1 : 1);
      out.push(paint(rod(p0, p1, 0.035), COL.truss));
    }
  }
}
/** A ribbon (strip of quads) along a sagging line from a to b, width w0 → w1, lying flat-ish. */
function ribbon(a: THREE.Vector3, b: THREE.Vector3, w0: number, w1: number, sag: number, color: string, segs = 10): THREE.BufferGeometry {
  const lx = -(b.z - a.z), lz = b.x - a.x, ll = Math.hypot(lx, lz) || 1;
  const pts: number[] = [];
  const P = (t: number, side: number) => {
    const w = (w0 + (w1 - w0) * t) / 2 * side;
    return [a.x + (b.x - a.x) * t + (lx / ll) * w, a.y + (b.y - a.y) * t - Math.sin(t * Math.PI) * sag, a.z + (b.z - a.z) * t + (lz / ll) * w];
  };
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs, t1 = (i + 1) / segs;
    const A = P(t0, -1), B = P(t0, 1), C = P(t1, -1), D = P(t1, 1);
    pts.push(...A, ...C, ...B, ...B, ...C, ...D);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  g.computeVertexNormals();
  return paint(g, color);
}
/** A vertical band hanging from a sagging top line between a and b (height h). */
function band(a: Vec2, b: Vec2, top: number, sag: number, h: number, color: string, segs = 6): THREE.BufferGeometry {
  const pts: number[] = [];
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs, t1 = (i + 1) / segs;
    const x0 = a[0] + (b[0] - a[0]) * t0, z0 = a[1] + (b[1] - a[1]) * t0, y0 = top - Math.sin(t0 * Math.PI) * sag;
    const x1 = a[0] + (b[0] - a[0]) * t1, z1 = a[1] + (b[1] - a[1]) * t1, y1 = top - Math.sin(t1 * Math.PI) * sag;
    pts.push(x0, y0, z0, x0, y0 - h, z0, x1, y1, z1, x1, y1, z1, x0, y0 - h, z0, x1, y1 - h, z1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  g.computeVertexNormals();
  return paint(g, color);
}

// ---------------------------------------------------------------- atlas (1024 × 1024): screen, panels, banner, picture
const ATLAS = 1024;
type Cell = [number, number, number, number];
const cell = (x: number, y: number, w: number, h: number): Cell => [x / ATLAS, 1 - (y + h) / ATLAS, (x + w) / ATLAS, 1 - y / ATLAS];
const UV = {
  screen: [cell(0, 0, 512, 288), cell(512, 0, 512, 288)],
  panel: cell(0, 288, 256, 512),
  banner: cell(256, 288, 512, 128),
  picture: cell(768, 288, 256, 320),
  white: cell(264, 424, 48, 48),
  pool: cell(320, 416, 256, 256),
};
const FONT = '"DM Sans", system-ui, sans-serif';

function mandala(g: CanvasRenderingContext2D, x: number, y: number, r: number, cols: string[]) {
  for (let ring = cols.length - 1; ring >= 0; ring--) {
    const rr = r * (ring + 1) / cols.length, petals = 8 + ring * 4;
    g.fillStyle = cols[ring];
    for (let i = 0; i < petals; i++) {
      const a = (i / petals) * Math.PI * 2;
      g.beginPath();
      g.ellipse(x + Math.cos(a) * rr * 0.62, y + Math.sin(a) * rr * 0.62, rr * 0.42, rr * 0.16, a, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.fillStyle = '#ffd43b';
  g.beginPath(); g.arc(x, y, r * 0.14, 0, Math.PI * 2); g.fill();
}
function ledFrame(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  g.strokeStyle = '#4d8dff'; g.lineWidth = 10; g.strokeRect(x + 5, y + 5, w - 10, h - 10);
  g.strokeStyle = '#bcd4ff'; g.lineWidth = 3; g.strokeRect(x + 5, y + 5, w - 10, h - 10);
}
function temple(g: CanvasRenderingContext2D, x: number, base: number, s: number) {
  g.beginPath();
  g.moveTo(x - 60 * s, base); g.lineTo(x - 60 * s, base - 50 * s); g.lineTo(x - 34 * s, base - 70 * s);
  g.lineTo(x - 12 * s, base - 140 * s); g.lineTo(x, base - 162 * s); g.lineTo(x + 12 * s, base - 140 * s);
  g.lineTo(x + 34 * s, base - 70 * s); g.lineTo(x + 60 * s, base - 50 * s); g.lineTo(x + 60 * s, base);
  g.fill();
}

function drawAtlas(g: CanvasRenderingContext2D) {
  g.textAlign = 'center'; g.textBaseline = 'middle';
  // Screen A (blue, mandala, script-ish name) as in photo 06.
  let gr = g.createLinearGradient(0, 0, 0, 288);
  gr.addColorStop(0, '#0b1b4a'); gr.addColorStop(1, '#1d3d8f');
  g.fillStyle = gr; g.fillRect(0, 0, 512, 288);
  g.globalAlpha = 0.35; mandala(g, 256, 150, 150, ['#3b6cff', '#7aa2ff', '#c04dff', '#ffd43b']); g.globalAlpha = 1;
  g.fillStyle = '#ffffff'; g.font = `italic 700 54px Georgia, serif`; g.fillText(TEXT.artists[0], 256, 150);
  g.fillStyle = '#ffd43b'; g.font = `800 24px ${FONT}`; g.fillText(TEXT.screenTop, 256, 44);
  // Screen B (orange, temple silhouettes, name) as in photo 05.
  gr = g.createLinearGradient(512, 0, 512, 288);
  gr.addColorStop(0, '#ff6a1a'); gr.addColorStop(1, '#b3200e');
  g.fillStyle = gr; g.fillRect(512, 0, 512, 288);
  g.fillStyle = '#5a1208';
  temple(g, 640, 288, 1.2); temple(g, 900, 288, 0.9); temple(g, 770, 288, 0.6);
  g.fillStyle = '#ffffff'; g.font = `900 62px ${FONT}`; g.fillText(TEXT.artists[1].toUpperCase(), 768, 120);
  g.fillStyle = '#ffe3a6'; g.font = `800 24px ${FONT}`; g.fillText(TEXT.screenTop, 768, 44);
  // Mandala panel (stained glass, red/teal/orange) in a blue LED frame.
  g.fillStyle = '#0d3b3b'; g.fillRect(0, 288, 256, 512);
  for (const [cy, r] of [[400, 100], [544, 118], [690, 100]]) mandala(g, 128, cy, r, ['#c92a2a', '#0ca678', '#f08c00', '#e64980', '#ffd43b']);
  ledFrame(g, 0, 288, 256, 512);
  // Banner hanging from the truss.
  g.fillStyle = '#1b1035'; g.fillRect(256, 288, 512, 128);
  g.fillStyle = '#f2c230'; g.fillRect(256, 288, 512, 8); g.fillRect(256, 408, 512, 8);
  g.font = `900 66px ${FONT}`; g.fillText(TEXT.banner, 512, 340);
  g.fillStyle = '#ffffff'; g.font = `700 22px ${FONT}`; g.fillText(TEXT.bannerSub, 512, 390);
  // Mataji picture: red, gold frame, halo, trishul, lotus.
  g.fillStyle = '#b3141b'; g.fillRect(768, 288, 256, 320);
  g.strokeStyle = '#f2c230'; g.lineWidth = 16; g.strokeRect(776, 296, 240, 304);
  g.fillStyle = '#ff9a3c'; g.beginPath(); g.arc(896, 420, 78, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#ffd43b'; g.beginPath(); g.arc(896, 420, 52, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#8a1c1a'; g.lineWidth = 9; g.lineCap = 'round';
  g.beginPath(); g.moveTo(896, 360); g.lineTo(896, 520); g.stroke();
  g.beginPath(); g.moveTo(868, 372); g.quadraticCurveTo(870, 410, 896, 412); g.quadraticCurveTo(922, 410, 924, 372); g.stroke();
  g.fillStyle = '#f783ac';
  for (let i = -2; i <= 2; i++) { g.beginPath(); g.ellipse(896 + i * 18, 556, 12, 30, i * 0.35, 0, Math.PI * 2); g.fill(); }
  // White (for vertex-coloured unlit parts) and the warm light pool.
  g.fillStyle = '#ffffff'; g.fillRect(256, 416, 64, 64);
  const pool = g.createRadialGradient(448, 544, 0, 448, 544, 128);
  pool.addColorStop(0, 'rgba(255,200,120,0.4)'); pool.addColorStop(0.7, 'rgba(255,170,90,0.16)'); pool.addColorStop(1, 'rgba(255,160,80,0)');
  g.clearRect(320, 480, 256, 192); g.fillStyle = pool; g.fillRect(320, 416, 256, 256);
}

/** Non-indexed, uv remapped into an atlas cell (or flat white), vertex colour `color`: for the unlit atlas mesh. */
function atlasPart(g: THREE.BufferGeometry, uv: Cell | null, color = '#ffffff'): THREE.BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  const n = geo.attributes.position.count;
  let a = geo.getAttribute('uv') as THREE.BufferAttribute | undefined;
  if (!a) { a = new THREE.BufferAttribute(new Float32Array(n * 2), 2); geo.setAttribute('uv', a); }
  const c = uv ?? UV.white, flat = !uv;
  for (let i = 0; i < n; i++) {
    const u = flat ? 0.5 : a.getX(i), v = flat ? 0.5 : a.getY(i);
    a.setXY(i, c[0] + (c[2] - c[0]) * u, c[1] + (c[3] - c[1]) * v);
  }
  return paint(geo, color).setAttribute('uv', a);
}
function quad(w: number, h: number, uv: Cell, x: number, y: number, z: number, yaw = 0) {
  return atlasPart(new THREE.PlaneGeometry(w, h).rotateY(yaw).translate(x, y, z), uv);
}

// ---------------------------------------------------------------- figures (same proportions as People)
function bodyGeometry() {
  return mergeGeometries([
    new THREE.BoxGeometry(0.46, 0.55, 0.26).translate(0, 1.17, 0),
    new THREE.CylinderGeometry(0.26, 0.58, 0.92, 12, 1, true).translate(0, 0.46, 0),
    new THREE.CylinderGeometry(0.2, 0.26, 0.08, 12).translate(0, 0.92, 0),
  ].map((g) => (g.deleteAttribute('uv'), g.index ? g.toNonIndexed() : g)))!;
}
function headGeometry() {
  return mergeGeometries([
    paint(new THREE.SphereGeometry(0.17, 10, 8).translate(0, 1.62, 0), '#ffffff'),
    paint(new THREE.SphereGeometry(0.18, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 1.66, -0.01), '#2a1d16'),
    paint(new THREE.SphereGeometry(0.08, 6, 5).translate(0, 1.6, -0.17), '#2a1d16'),
  ])!;
}

// ---------------------------------------------------------------- build
export function build(ctx: EventContext): EventStage {
  const [cx, cz] = ctx.spot;
  const group = new THREE.Group();
  group.name = 'event-navratri';
  group.position.set(cx, 0, cz);
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T) => (disposables.push(x), x);

  // ---- orientation: the stage stands opposite the Ground's door (the spectators' side), facing the circle.
  const dx = ctx.place.door[0] - cx, dz = ctx.place.door[1] - cz, dl = Math.hypot(dx, dz) || 1;
  const [sx, sz] = ctx.places.freeNear([cx - (dx / dl) * STAGE_R, cz - (dz / dl) * STAGE_R], 4);
  const stage = { x: sx - cx, z: sz - cz, yaw: 0 };
  stage.yaw = Math.atan2(-stage.x, -stage.z); // stage +z points at the circle centre
  const stageCos = Math.cos(stage.yaw), stageSin = Math.sin(stage.yaw);
  const stageQ = new THREE.Quaternion().setFromAxisAngle(_up, stage.yaw);
  /** Stage space → group space (rotate about Y by stage.yaw, then move to the stage centre). */
  const toGroup = (x: number, z: number): [number, number] => [stage.x + x * stageCos + z * stageSin, stage.z - x * stageSin + z * stageCos];
  const doorYaw = Math.atan2(dx, dz); // mandvi space +z → towards the door

  const solid: THREE.BufferGeometry[] = [];
  const unlit: THREE.BufferGeometry[] = [];
  const toStage = (g: THREE.BufferGeometry) => g.rotateY(stage.yaw).translate(stage.x, 0, stage.z);

  // ---- stage (solid)
  {
    const s: THREE.BufferGeometry[] = [];
    s.push(paint(box(16, DECK - 0.04, 7, 0, (DECK - 0.04) / 2, 0), COL.skirt));
    s.push(paint(box(16, 0.04, 7, 0, DECK - 0.02, 0), COL.carpet));
    s.push(paint(box(16.1, 0.08, 0.1, 0, DECK - 0.04, 3.52), '#f2c230'));
    // steps on the left
    for (let i = 0; i < 3; i++) s.push(paint(box(1.6, (i + 1) * (DECK / 4), 0.45, -6.8, ((i + 1) * DECK) / 8, 3.5 + (2 - i) * 0.45 + 0.22), COL.skirt));
    // black masking wall behind the screen
    s.push(paint(box(16, 6, 0.15, 0, DECK + 3, -3.4), COL.wall));
    // truss: 4 towers, top frame, a second (lower) front bar
    const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
    for (const tx of [-8.4, 8.4]) for (const tz of [-3.1, 3.1]) truss(s, new THREE.Vector3(tx, 0, tz), new THREE.Vector3(tx, TRUSS_H, tz), X, Z);
    for (const tz of [-3.1, 3.1]) truss(s, new THREE.Vector3(-8.6, TRUSS_H, tz), new THREE.Vector3(8.6, TRUSS_H, tz), Y, Z);
    for (const tx of [-8.4, 8.4]) truss(s, new THREE.Vector3(tx, TRUSS_H, -3.1), new THREE.Vector3(tx, TRUSS_H, 3.1), Y, X);
    truss(s, new THREE.Vector3(-8.2, 7.4, 1.4), new THREE.Vector3(8.2, 7.4, 1.4), Y, Z, 0.3);
    for (const tx of [-8.2, 8.2]) s.push(paint(rod(new THREE.Vector3(tx, 7.4, 1.4), new THREE.Vector3(tx, TRUSS_H, 1.4), 0.03), COL.truss));
    // par-can bodies under both front bars, blinder housings on top
    for (let i = 0; i < 10; i++) {
      const x = -7 + i * (14 / 9);
      s.push(paint(new THREE.CylinderGeometry(0.16, 0.13, 0.4, 8).translate(x, TRUSS_H - 0.45, 3.1), '#111'));
      s.push(paint(new THREE.CylinderGeometry(0.14, 0.11, 0.34, 8).translate(x + 0.4, 7.4 - 0.38, 1.4), '#111'));
    }
    for (const x of [-6, -2, 2, 6]) s.push(paint(box(0.7, 0.55, 0.3, x, TRUSS_H + 0.5, 3.1), '#111'));
    // speaker stacks on the grass either side
    for (const x of [-9.6, 9.6]) {
      s.push(paint(box(1.3, 3.2, 1.1, x, 1.6, 2.2), COL.speaker));
      for (const y of [0.7, 1.6, 2.5]) s.push(paint(new THREE.CylinderGeometry(0.34, 0.34, 0.04, 14).rotateX(Math.PI / 2).translate(x, y, 2.77), COL.cone));
    }
    // band gear: dhols (horizontal barrels), a drum kit with cymbals
    for (const m of MUSICIANS) {
      if (m.kind === 'dhol') {
        s.push(paint(new THREE.CylinderGeometry(0.24, 0.24, 0.62, 12).rotateZ(Math.PI / 2).translate(m.x, DECK + 0.95, m.z + 0.32), COL.dhol));
        for (const e of [-1, 1]) s.push(paint(new THREE.CylinderGeometry(0.245, 0.245, 0.03, 12).rotateZ(Math.PI / 2).translate(m.x + e * 0.32, DECK + 0.95, m.z + 0.32), '#f1e3c6'));
      } else if (m.kind === 'drums') {
        s.push(paint(new THREE.CylinderGeometry(0.32, 0.32, 0.45, 14).rotateX(Math.PI / 2).translate(m.x, DECK + 0.35, m.z + 0.75), COL.drum));
        for (const [ox, oy, r] of [[-0.45, 0.75, 0.18], [0.45, 0.75, 0.2], [0.15, 0.8, 0.15]]) s.push(paint(new THREE.CylinderGeometry(r, r, 0.22, 12).translate(m.x + ox, DECK + oy, m.z + 0.55), COL.drum));
        for (const ox of [-0.75, 0.8]) {
          s.push(paint(new THREE.CylinderGeometry(0.015, 0.015, 1.2, 5).translate(m.x + ox, DECK + 0.6, m.z + 0.5), '#777'));
          s.push(paint(new THREE.CylinderGeometry(0.3, 0.3, 0.02, 14).translate(m.x + ox, DECK + 1.2, m.z + 0.5), COL.cymbal));
        }
      }
    }
    for (const g of s) solid.push(toStage(g));

    // stage (unlit atlas): LED screen first (its 6 vertices are swapped between artists), panels, banner
    const u: THREE.BufferGeometry[] = [];
    u.push(quad(6.4, 3.6, UV.screen[0], 0, DECK + 2.6, -3.3));
    for (const side of [-1, 1]) {
      let x = 3.2;
      for (const [w, h] of [[1.7, 3.6], [1.3, 2.9], [1.0, 2.2]]) {
        x += 0.25 + w / 2;
        u.push(quad(w, h, UV.panel, side * x, DECK + 2.6, -3.3));
        x += w / 2;
      }
    }
    u.push(quad(4.6, 1.15, UV.banner, 0, TRUSS_H - 0.95, 3.3));
    for (const g of u) unlit.push(toStage(g));
  }

  // ---- mandvi (in "door space": +z faces the door), centre mast, poles, ribbons, valance
  {
    const m: THREE.BufferGeometry[] = [];
    m.push(paint(box(3.6, 0.35, 3.6, 0, 0.175, 0), COL.plinth));
    m.push(paint(box(3.2, 0.1, 3.2, 0, 0.4, 0), COL.plinthTop));
    for (const [x, z] of [[-1.5, -1.5], [1.5, -1.5], [1.5, 1.5], [-1.5, 1.5]]) m.push(paint(box(0.18, 3.9, 0.18, x, 0.35 + 1.95, z), COL.post));
    for (const y of [2.5, 4.2]) {
      for (const s of [-1.5, 1.5]) {
        m.push(paint(box(3.2, 0.16, 0.16, 0, y, s), COL.beam));
        m.push(paint(box(0.16, 0.16, 3.2, s, y, 0), COL.beam));
      }
    }
    // small fabric roof: 8 panels alternating cream / yellow up to the mast
    for (let i = 0; i < 8; i++) {
      const a0 = (i / 8) * Math.PI * 2, a1 = ((i + 1) / 8) * Math.PI * 2, r = 2.2;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([0, 5.4, 0, Math.cos(a0) * r, 4.25, Math.sin(a0) * r, Math.cos(a1) * r, 4.25, Math.sin(a1) * r], 3));
      g.computeVertexNormals();
      m.push(paint(g, i % 2 ? '#f2c230' : '#f3e6c4'));
    }
    m.push(paint(new THREE.CylinderGeometry(0.09, 0.12, MAST_H, 8).translate(0, MAST_H / 2, 0), COL.mast));
    m.push(paint(new THREE.ConeGeometry(0.22, 0.5, 4).translate(0, MAST_H + 0.25, 0), '#e8590c'));
    m.push(paint(new THREE.CylinderGeometry(0.32, 0.36, 0.5, 10).translate(0, 0.7, 0), '#8a5a2b')); // stool for the garbo
    m.push(paint(box(0.9, 0.12, 0.25, 0, 1.0, -1.2), '#8a5a2b')); // picture stand
    for (const g of m) solid.push(g.rotateY(doorYaw));
    const u: THREE.BufferGeometry[] = [
      quad(0.85, 1.06, UV.picture, 0, 1.6, -1.18),
      // garbo (pierced clay pot with a lamp) and its flame
      atlasPart(new THREE.SphereGeometry(0.3, 10, 8).scale(1, 0.9, 1).translate(0, 1.22, 0), null, '#ff922b'),
      atlasPart(new THREE.CylinderGeometry(0.12, 0.18, 0.12, 10).translate(0, 1.52, 0), null, '#ffd8a8'),
      atlasPart(new THREE.ConeGeometry(0.07, 0.24, 6).translate(0, 1.7, 0), null, '#fff3bf'),
      // aarti thali with three diyas, on the plinth's door edge
      atlasPart(new THREE.CylinderGeometry(0.28, 0.24, 0.04, 14).translate(0, 0.48, 1.25), null, '#d0181f'),
    ];
    for (let i = 0; i < 3; i++) u.push(atlasPart(new THREE.ConeGeometry(0.03, 0.1, 5).translate(-0.12 + i * 0.12, 0.56, 1.25), null, '#ffe066'));
    for (const g of u) unlit.push(g.rotateY(doorYaw));
  }

  const poleSpots: Vec2[] = [];
  for (let i = 0; i < POLES; i++) {
    const ang = (i / POLES) * Math.PI * 2 + Math.PI / POLES;
    const [px, pz] = ctx.places.freeNear([cx + Math.cos(ang) * POLE_R, cz + Math.sin(ang) * POLE_R], 3);
    poleSpots.push([px - cx, pz - cz]);
    solid.push(paint(new THREE.CylinderGeometry(0.08, 0.11, POLE_H + 0.3, 6).translate(px - cx, (POLE_H + 0.3) / 2, pz - cz), COL.pole));
  }
  const VAL_SAG = 0.25;
  const rim = (i: number, t: number): THREE.Vector3 => {
    const [x, z] = poleSpots[i], [nx, nz] = poleSpots[(i + 1) % POLES];
    return new THREE.Vector3(x + (nx - x) * t, POLE_H - Math.sin(t * Math.PI) * VAL_SAG, z + (nz - z) * t);
  };
  const hub = (to: THREE.Vector3, y: number) => { const l = Math.hypot(to.x, to.z) || 1; return new THREE.Vector3((to.x / l) * 0.25, y, (to.z / l) * 0.25); };
  let fab = 0;
  for (let i = 0; i < POLES; i++) {
    const a = poleSpots[i], b = poleSpots[(i + 1) % POLES];
    solid.push(band(a, b, POLE_H, VAL_SAG, 0.45, COL.valance));
    solid.push(band(a, b, POLE_H - 0.45 - 0.01, VAL_SAG, 0.14, COL.valanceHem));
    for (const t of [0, 0.5]) {
      const end = rim(i, t);
      solid.push(ribbon(hub(end, MAST_H - 0.3), end, 0.15, 1.5, 0.55, FABRIC[fab++ % FABRIC.length]));
    }
  }

  // ---- bulbs (1 call): radial strings, fairy curtain, mandvi outline, par cans and blinders
  type Bulb = { kind: 'fairy' | 'par'; base: THREE.Color };
  const bulbList: { m: THREE.Matrix4; b: Bulb }[] = [];
  const addBulb = (x: number, y: number, z: number, b: Bulb, scale = 1) =>
    bulbList.push({ m: new THREE.Matrix4().compose(_p.set(x, y, z), _q.identity(), _s.setScalar(scale)), b });
  const fairy = (): Bulb => ({ kind: 'fairy', base: WARM.clone() });
  for (let i = 0; i < POLES; i++) {
    for (const t of [0.125, 0.25, 0.375, 0.625, 0.75, 0.875]) {
      const end = rim(i, t), a = hub(end, MAST_H - 0.25);
      for (let j = 1; j <= STRING_BULBS; j++) {
        const s = j / (STRING_BULBS + 1);
        addBulb(a.x + (end.x - a.x) * s, a.y + (end.y - a.y) * s - Math.sin(s * Math.PI) * 0.65, a.z + (end.z - a.z) * s, fairy());
      }
    }
    for (let k = 0; k < CURTAIN_STRANDS; k++) {
      const top = rim(i, (k + 0.5) / CURTAIN_STRANDS);
      for (let j = 0; j < CURTAIN_BULBS; j++) addBulb(top.x, top.y - 0.64 - j * 0.24, top.z, fairy());
    }
  }
  // the mandvi's top frame outlined in bulbs
  const corners: Vec2[] = [[-1.5, -1.5], [1.5, -1.5], [1.5, 1.5], [-1.5, 1.5]];
  for (let i = 0; i < 4; i++) {
    const [ax, az] = corners[i], [bx, bz] = corners[(i + 1) % 4];
    for (let j = 0; j < 6; j++) {
      const t = j / 6;
      _p.set(ax + (bx - ax) * t, 4.32, az + (bz - az) * t).applyAxisAngle(_up, doorYaw);
      addBulb(_p.x, _p.y, _p.z, fairy());
    }
  }
  const PAR_FROM = bulbList.length;
  for (let i = 0; i < 10; i++) {
    const x = -7 + i * (14 / 9);
    for (const [px, y, z] of [[x, TRUSS_H - 0.68, 3.1], [x + 0.4, 7.4 - 0.58, 1.4]]) {
      const [gx, gz] = toGroup(px, z);
      addBulb(gx, y, gz, { kind: 'par', base: new THREE.Color(PARS[i % PARS.length]) }, 3.4);
    }
  }
  for (const x of [-6, -2, 2, 6]) for (const [ox, oy] of [[-0.17, -0.13], [0.17, -0.13], [-0.17, 0.13], [0.17, 0.13]]) {
    const [gx, gz] = toGroup(x + ox, 3.27);
    addBulb(gx, TRUSS_H + 0.5 + oy, gz, { kind: 'par', base: new THREE.Color('#fff4d6') }, 2.2);
  }
  const BULB_N = bulbList.length;
  const bulbMat = keep(new THREE.MeshBasicMaterial({ toneMapped: false }));
  const bulbs = new THREE.InstancedMesh(keep(new THREE.OctahedronGeometry(0.045)), bulbMat, BULB_N);
  bulbList.forEach(({ m, b }, i) => { bulbs.setMatrixAt(i, m); bulbs.setColorAt(i, b.base); });
  _s.copy(_one);

  // ---- ground: warm light pool and confetti (unlit atlas)
  const poolGeo = atlasPart(new THREE.CircleGeometry(POLE_R + 1, 40).rotateX(-Math.PI / 2).translate(0, 0.13, 0), UV.pool);
  {
    let seed = 3;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const conf = ['#ff6b6b', '#ffd43b', '#69db7c', '#4dabf7', '#f783ac', '#ffffff', '#ffa94d'];
    for (let i = 0; i < 260; i++) {
      // between the circle and the stage, thickest in front of the deck
      const t = rnd(), r = 4 + rnd() * 18;
      const [ox, oz] = t < 0.55 ? toGroup((rnd() - 0.5) * 18, 3.8 + rnd() * 9) : [Math.cos(rnd() * 6.283) * r, Math.sin(rnd() * 6.283) * r];
      unlit.push(atlasPart(new THREE.PlaneGeometry(0.09, 0.05).rotateX(-Math.PI / 2).rotateY(rnd() * 3).translate(ox, 0.14, oz), null, conf[i % conf.length]));
    }
  }

  // ---- merge statics (2 calls)
  const glow = { value: 0 }, dancerGlow = { value: 0 };
  const solidMat = keep(glowing(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), glow));
  const solidMesh = new THREE.Mesh(keep(mergeGeometries(solid)!), solidMat);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = ATLAS;
  drawAtlas(canvas.getContext('2d')!);
  const tex = keep(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const atlasMat = keep(new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, transparent: true, alphaTest: 0.01, toneMapped: false }));
  const SCREEN_V = 6, POOL_V = poolGeo.attributes.position.count;
  const atlasGeo = keep(mergeGeometries([unlit[0], poolGeo, ...unlit.slice(1)])!); // screen first, then the pool
  for (const g of [...solid, ...unlit, poolGeo]) g.dispose();
  const atlasMesh = new THREE.Mesh(atlasGeo, atlasMat);
  atlasMesh.renderOrder = 1;
  const screenUv = atlasGeo.getAttribute('uv') as THREE.BufferAttribute;
  const screenBase = Array.from({ length: SCREEN_V }, (_, i) => {
    const c = UV.screen[0];
    return [(screenUv.getX(i) - c[0]) / (c[2] - c[0]), (screenUv.getY(i) - c[1]) / (c[3] - c[1])];
  });
  const poolCol = atlasGeo.getAttribute('color') as THREE.BufferAttribute;
  group.add(solidMesh, atlasMesh, bulbs);

  // ---- beams (1 call): additive cones from the top front bar, night only
  const BEAM_N = 8;
  const beamMat = keep(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  const beams = new THREE.InstancedMesh(keep(new THREE.CylinderGeometry(0.12, 1.9, 15, 12, 1, true).translate(0, -7.5, 0)), beamMat, BEAM_N);
  beams.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  beams.frustumCulled = false;
  beams.renderOrder = 3;
  const beamFrom = Array.from({ length: BEAM_N }, (_, i) => toGroup(-6.3 + i * (12.6 / (BEAM_N - 1)), 3.1));
  for (let i = 0; i < BEAM_N; i++) beams.setColorAt(i, _c.set(BEAMS[i % 2]));
  group.add(beams);

  // ---- dancers + band (3 calls: body, head, arms × 2)
  const dancers: { ring: number; phase: number; spin: number; scale: number }[] = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  RINGS.forEach((ring, ri) => { for (let i = 0; i < ring.n; i++) dancers.push({ ring: ri, phase: (i / ring.n) * Math.PI * 2 + rnd() * 0.15, spin: (i * 3) % 8, scale: 1 }); });
  const DANCERS = dancers.length;
  const N = DANCERS + MUSICIANS.length;
  const outfitMat = keep(glowing(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), dancerGlow));
  const skinMat = keep(glowing(new THREE.MeshLambertMaterial({ vertexColors: true }), dancerGlow));
  const armMat = keep(glowing(new THREE.MeshLambertMaterial(), dancerGlow));
  const mk = (geo: THREE.BufferGeometry, mat: THREE.Material, n: number) => {
    const im = new THREE.InstancedMesh(keep(geo), mat, n);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.frustumCulled = false; // moving instances; the group is small, so culling buys nothing
    group.add(im);
    return im;
  };
  const body = mk(bodyGeometry(), outfitMat, N);
  const head = mk(headGeometry(), skinMat, N);
  const arms = mk(new THREE.BoxGeometry(0.12, 0.58, 0.12).translate(0, -0.29, 0), armMat, N * 2);
  for (let i = 0; i < N; i++) {
    const kurta = i < DANCERS && rnd() < 0.45; // the photos: about half the circle in white/cream kurtas
    if (kurta) dancers[i].scale = 0.7;
    const outfit = kurta ? KURTA[Math.floor(rnd() * KURTA.length)] : i < DANCERS ? CHANIYA[Math.floor(rnd() * CHANIYA.length)] : MUSICIANS[i - DANCERS].outfit;
    const skin = SKINS[Math.floor(rnd() * SKINS.length)];
    body.setColorAt(i, _c.set(outfit));
    head.setColorAt(i, _c.set(skin));
    arms.setColorAt(i, _c.set(skin));
    arms.setColorAt(N + i, _c);
  }

  // Spectators stand on the side of the circle that faces the Ground's door (the path in).
  const side = ctx.places.freeNear([cx + (dx / dl) * (POLE_R + 6), cz + (dz / dl) * (POLE_R + 6)], 6);
  ctx.setCrowd(side, 7);

  ctx.scene.add(group);

  // ---- join prompt (entry point for E2)
  const hudPrompt = document.querySelector<HTMLElement>('.sys-prompt');
  const btn = document.createElement('button');
  btn.className = 'sys-prompt';
  btn.innerHTML = `<kbd>I</kbd> 💃 ${TEXT.prompt}`;
  btn.hidden = true;
  (hudPrompt?.parentElement ?? document.getElementById('hud') ?? document.body).appendChild(btn);
  const join = () => {
    const ev = new CustomEvent('verse:minigame', { detail: { id: 'garba', from: 'navratri', handled: false }, cancelable: true });
    if (!window.dispatchEvent(ev) || ev.detail.handled) return; // E2 took over
    const lines = TEXT.joined;
    ctx.toast(lines[Math.floor(Math.random() * lines.length)], '💃');
    const night = new Date(Date.now() + 5.5 * 3600e3 - 6 * 3600e3).toISOString().slice(0, 10); // IST, night rolls over at 6 AM
    if (localStorage.getItem(JOIN_KEY) !== night) {
      localStorage.setItem(JOIN_KEY, night);
      ctx.career.addXp(20, TEXT.xpReason);
    }
  };
  btn.addEventListener('click', join);
  const onKey = (e: KeyboardEvent) => {
    if (e.code !== 'KeyI' || btn.hidden || e.repeat) return;
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    join();
  };
  window.addEventListener('keydown', onKey);

  // ---- debug placement (dev only): ?navratri=circle|stage|wide
  let debugPending = !!DEBUG && import.meta.env.DEV;
  const debugPlace = () => {
    debugPending = false;
    const v = (window as unknown as { __verse?: { player?: { x: number; z: number; heading: number }; cam?: { yaw: number; pitch: number; dist: number } } }).__verse;
    const ux = stage.x / STAGE_R, uz = stage.z / STAGE_R; // towards the stage
    // stage: outside the pole ring, off to one side, looking at the rig; wide: from the spectators' side
    const at = DEBUG === 'stage' ? [ux * 14 + uz * 14, uz * 14 - ux * 14] : DEBUG === 'wide' ? [-ux * 26, -uz * 26] : [ux * 3.5 + uz * 3, uz * 3.5 - ux * 3];
    const lx = DEBUG === 'stage' ? stage.x - at[0] : ux, lz = DEBUG === 'stage' ? stage.z - at[1] : uz; // look direction
    if (v?.player) Object.assign(v.player, { x: cx + at[0], z: cz + at[1], heading: Math.atan2(lx, lz) });
    if (v?.cam) Object.assign(v.cam, { yaw: Math.atan2(-lx, -lz), pitch: DEBUG === 'wide' ? 0.3 : 0.16, dist: DEBUG === 'wide' ? 11 : 8 });
  };

  // ---- per frame
  const SPIN_EVERY = 8; // beats
  let chaseT = 0, chase = 0, screenI = 0, screenT = 0, lastNight = -1;
  const shoulderL = new THREE.Vector3(-0.31, 1.4, 0), shoulderR = new THREE.Vector3(0.31, 1.4, 0);
  const arm = (i: number, root: THREE.Matrix4, shoulder: THREE.Vector3, up: number, inward: number) => {
    _e.set(-up, 0, inward, 'ZXY');
    _a.compose(shoulder, _q.setFromEuler(_e), _one);
    arms.setMatrixAt(i, _m.multiplyMatrices(root, _a));
  };
  const setScreen = (k: number) => {
    const c = UV.screen[k];
    for (let i = 0; i < SCREEN_V; i++) screenUv.setXY(i, c[0] + (c[2] - c[0]) * screenBase[i][0], c[1] + (c[3] - c[1]) * screenBase[i][1]);
    screenUv.needsUpdate = true;
  };

  return {
    update(dt, time, player) {
      if (debugPending) debugPlace(); // on the first frame, after the spawn
      const night = ctx.night();
      const lit = 0.35 + night * 0.65;
      const beat = (time * BPM) / 60;
      const far = Math.hypot(player.x - cx, player.z - cz) > FAR;

      if ((screenT -= dt) <= 0) { screenT = 10; setScreen(screenI = (screenI + 1) % 2); }
      if (Math.abs(night - lastNight) > 0.04) {
        lastNight = night;
        const k = 0.15 + night * 0.85; // the pool only shows at night
        for (let i = SCREEN_V; i < SCREEN_V + POOL_V; i++) poolCol.setXYZ(i, k, k, k);
        poolCol.needsUpdate = true;
        glow.value = 0.05 + night * 0.4;
        dancerGlow.value = night * 0.3;
        beams.visible = night > 0.25;
        beamMat.opacity = 0.11 * night;
      }

      // Lights: warm fairy lights twinkle; par cans chase on the beat. Dimmer by day.
      if ((chaseT -= dt) <= 0) {
        chaseT = 0.2;
        chase++;
        for (let i = 0; i < BULB_N; i++) {
          const b = bulbList[i].b;
          if (b.kind === 'fairy') {
            const tw = ((i * 7 + chase) % 11 === 0) ? 0.55 : 1;
            bulbs.setColorAt(i, _c.copy(b.base).multiplyScalar(tw * lit));
          } else {
            const on = ((i - PAR_FROM + Math.floor(beat)) % 4 === 0) ? 1.4 : 0.7;
            bulbs.setColorAt(i, _c.copy(b.base).multiplyScalar(on * lit));
          }
        }
        bulbs.instanceColor!.needsUpdate = true;
      }

      if (!far) {
        if (beams.visible) {
          for (let i = 0; i < BEAM_N; i++) {
            const [bx, bz] = beamFrom[i];
            _e.set(-(0.5 + Math.sin(time * 0.7 + i) * 0.28), 0, Math.sin(time * 0.5 + i * 0.9) * 0.45, 'ZXY');
            _q2.copy(stageQ).multiply(_q.setFromEuler(_e));
            beams.setMatrixAt(i, _m.compose(_p.set(bx, TRUSS_H - 0.7, bz), _q2, _one));
          }
          beams.instanceMatrix.needsUpdate = true;
        }

        // Dancers: anticlockwise round the mandvi, a three-step bob, a turn every 8 beats, claps on 1-2-3.
        for (let i = 0; i < DANCERS; i++) {
          const d = dancers[i], ring = RINGS[d.ring];
          const ang = d.phase + time * ring.speed;
          const step = beat + d.ring * 0.5;
          const r = ring.r + Math.sin(step * Math.PI) * 0.18; // in and out of the ring
          const x = Math.cos(ang) * r, z = -Math.sin(ang) * r; // -sin: anticlockwise seen from above
          const yawWalk = Math.atan2(-Math.sin(ang), -Math.cos(ang)); // facing along the circle
          const sb = (step + d.spin) % SPIN_EVERY;
          const turn = sb < 1 ? sb * Math.PI * 2 : 0;
          const bob = Math.abs(Math.sin(step * Math.PI)) * 0.07;
          const lean = Math.sin(step * Math.PI) * 0.08;
          _e.set(0, yawWalk + turn, lean * 0.6, 'YXZ');
          const root = _root.compose(_p.set(x, bob, z), _q.setFromEuler(_e), _s.set(d.scale, 1, d.scale));
          body.setMatrixAt(i, root);
          head.setMatrixAt(i, _m.compose(_p, _q, _one));
          // Clap: hands come together on beats 1, 2 and 3 of each bar of 4, open on the 4th.
          const bar = step % 4;
          const clap = bar < 3 ? Math.max(0, Math.cos((bar % 1) * Math.PI * 2)) : 0;
          const up = 2.35 + Math.sin(step * Math.PI) * 0.3; // raised forward-up, over the head
          const inward = 0.1 + clap * 0.32;
          const hr = _root.compose(_p, _q, _one);
          arm(i, hr, shoulderL, up, inward);
          arm(N + i, hr, shoulderR, up, -inward);
        }
        // Band on stage: dhol players beat alternate hands, the drummer hits on the beat, singers hold a mic and sway.
        for (let j = 0; j < MUSICIANS.length; j++) {
          const m = MUSICIANS[j], i = DANCERS + j;
          const [mx, mz] = toGroup(m.x, m.z);
          const sway = Math.sin(beat * Math.PI * 0.5 + j) * 0.12;
          _e.set(0, stage.yaw + sway, 0, 'YXZ');
          const root = _root.compose(_p.set(mx, DECK + Math.abs(Math.sin(beat * Math.PI)) * 0.03, mz), _q.setFromEuler(_e), _one);
          body.setMatrixAt(i, root);
          head.setMatrixAt(i, root);
          if (m.kind === 'singer') {
            arm(i, root, shoulderL, 0.3 + Math.max(0, Math.sin(beat * Math.PI * 0.5 + j)) * 1.4, 0.15); // free hand gestures
            arm(N + i, root, shoulderR, 2.5, -0.55); // mic to the mouth
          } else {
            const hitL = Math.max(0, Math.sin(beat * Math.PI * 2)), hitR = Math.max(0, -Math.sin(beat * Math.PI * 2));
            arm(i, root, shoulderL, 0.9 + hitL * 0.6, 0.35);
            arm(N + i, root, shoulderR, 0.9 + hitR * 0.6, -0.35);
          }
        }
        body.instanceMatrix.needsUpdate = true;
        head.instanceMatrix.needsUpdate = true;
        arms.instanceMatrix.needsUpdate = true;
      }

      const inside = Math.hypot(player.x - cx, player.z - cz) < CIRCLE_R;
      btn.hidden = !inside || !!(hudPrompt && !hudPrompt.hidden) || !!document.querySelector('.sys-modal:not([hidden])');
    },
    dispose() {
      ctx.scene.remove(group);
      window.removeEventListener('keydown', onKey);
      btn.remove();
      for (const d of disposables) d.dispose();
      for (const m of [bulbs, beams, body, head, arms]) m.dispose();
    },
  };
}

/**
 * Lambert that also glows in its own colour (vertex × instance colour × `glow.value`), so the set and dancers
 * read as lit at night without a real light (which would recompile every material in the scene).
 */
function glowing(mat: THREE.MeshLambertMaterial, glow: { value: number }) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uGlow = glow;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uGlow;');
  };
  mat.customProgramCacheKey = () => 'navratri-glow';
  return mat;
}
