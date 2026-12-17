/**
 * Youth Run: Synapse's 7 km pre-event run, which starts at the DA-IICT gate on the public road outside it.
 * Loaded by the events engine (src/systems/events.ts) only while the `youth-run` event is live.
 *
 * Reference photos: refs/events/youth-run/web/ (DA-IICT annual-events report, Youthrun'19).
 * They show white tees with a blue chest print and pinned bibs (blue "YOUTH RUN" strip, 4-digit number), a wide
 * asphalt road with a dashed centre line, black-and-white kerbs, dense neem trees on both sides, and a prize
 * podium in front of a white sponsor flex.
 *
 * Builds, on OSM road 379868358 (the public road that passes the Main Gate):
 *  - an inflatable start/finish arch across the road just north of the gate's zebra crossing, with a banner on both faces,
 *  - crowd barriers along both kerbs near the arch, a cone line splitting the out and back lanes, and a U-turn
 *    point (cones, a sign and a 💧 water table) about 265 m up the road, where the rendered road ends,
 *  - a prize podium (1-2-3 blocks) on a stage in front of a "SYNAPSE PRESENTS · YOUTH RUN" flex, plus a
 *    registration table, both on the east shoulder,
 *  - a pack of instanced runners in white tees and bibs: out on the west half, back on the east half (keep left),
 *    looping smoothly round the U-turn and the arch,
 *  - **Run it yourself**: a start ring just south of the arch. Tap or press E for a 3-2-1 flag-off, run to the U-turn,
 *    then back through the arch. The finish time maps to a position out of ~1,500 runners. Top 3 is a podium finish (₹ prize).
 *    On foot only: hopping on a cycle or scooter disqualifies you. Best time is saved locally.
 * The student NPC crowd stays inside the gate (NPCs can't leave campus) and watches from there.
 *
 * Budget: 6 draw calls (solid, inflatables, text atlas, runner tees, runner heads, runner limbs) + 1 for the
 * checkpoint ring while you run. Runner matrices update only while you're within ~380 m of the course.
 * Debug: `?event=youth-run&hour=7` (engine flag). `?youthrun=start` puts you at the start ring and `?youthrun=turn`
 * at the U-turn (both dev only).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import campusData from '../data/campus.json';
import { pick } from '../content/lines';
import type { EventContext, EventStage } from '../systems/events';
import type { Vec2 } from '../world/geo';

// ---------------------------------------------------------------- text (Hinglish, same tone as lines.ts)
const TEXT = {
  arch: 'YOUTH RUN',
  archSub: 'START · FINISH',
  flexTop: 'SYNAPSE PRESENTS',
  flex: 'YOUTH RUN',
  flexSub: 'DA-IICT · 7 KM · RUN FOR A CAUSE',
  signs: ['U-TURN', '💧 PAANI', 'REGISTRATION', 'BIB COLLECTION'],
  prompt: 'Run the Youth Run',
  hudName: (bib: number) => `YOUTH RUN · BIB #${bib}`,
  toTurn: 'Run to the U-turn',
  toFinish: 'Back to the arch!',
  flagOff: 'Flag off! 🏁',
  falseStart: 'False start! Wapas line pe aao.',
  onWheels: 'Pehle cycle stand pe chhod ke aao. Youth Run paidal hai!',
  dq: 'Disqualified! Cycle pe Youth Run? Bhai…',
  timeout: 'Time over. Sweeper van aa gayi, agle saal phir try karna.',
  lost: 'Course chhod diya? Run cancelled.',
  warp: 'Teleport? Shortcut nahi chalega. Run cancelled.',
  turned: 'U-turn done! Ab seedha gate.',
  finish: (t: string, pos: number) => `Finished in ${t} · #${pos} of 1,500`,
  podium: ['🥇 First! Prize: ek nayi cycle (aur protein ka dabba).', '🥈 Second! Sports shoes tumhare.', '🥉 Third! Podium pe photo pakki.'],
  finisher: [
    'Finisher! Free tee + refreshments. Worth it.',
    'Ho gaya! Ab Kaka ke yahan chai, deserved.',
    'Pair dukh rahe hain, par medal milega?',
    'Subah 6 baje uthna hi asli jeet thi.',
  ],
  best: (t: string) => `New best: ${t}`,
  xpReason: 'Youth Run',
};

const COL = {
  blue: '#1c8fd6', navy: '#0b3d74', white: '#f6f7f4', metal: '#b9bdc2', leg: '#8e939a', table: '#e9e3d6',
  cone: '#ff6b1a', coneBand: '#f4f4f0', stage: '#3a3f48', stageTop: '#5c6470', flexBack: '#d9d6cf',
  podium: ['#f2c14e', '#d9dde3', '#d08a4e'], speaker: '#1f2125', crate: '#2f7bd6',
};
const TEE = ['#ffffff', '#ffffff', '#ffffff', '#ffffff', '#ffffff', '#ffffff', '#f7c6d9', '#e4f28b', '#c7e6fb'];
const SKINS = ['#8d5a3b', '#a8714a', '#c48a5e', '#d9a27a', '#e6b991', '#70452b'];
const LEGS = ['#2b2f3a', '#1f2a38', '#353535']; // track pants (shorts show bare legs: a skin colour instead)

const params = new URLSearchParams(location.search);
const DEBUG = params.get('youthrun');

// ---------------------------------------------------------------- course
const ROAD_ID = 379868358;
const ROAD_W = 10.5;   // matches roads-paths' default for tertiary roads
const ARCH_Z = -16;    // just north of the zebra crossing in front of the gate (OSM footway 1416039873, z ≈ -5)
const TURN_Z = -285;   // the road is rendered only to the campus box + 30 m (z ≈ -311)
const START_BACK = 4;  // start ring, metres south of the arch
const RING_R = 2.6;
const TURN_R = 7;
const RUN_TIMEOUT_S = 360;
const LOST_M = 70;
const BEST_KEY = 'daiict-verse:youth-run-best';
const DAY_KEY = 'daiict-verse:youth-run-day';

interface Course { pts: Vec2[]; tan: Vec2[]; len: number }

/** The public road's centre line from the arch going north to the U-turn, resampled every metre. */
function buildCourse(): Course | null {
  const road = (campusData as unknown as { paths: { id: number; points: Vec2[] }[] }).paths.find((p) => p.id === ROAD_ID);
  if (!road) return null;
  // The way runs south → north as its index grows past the gate (z falls). Start at the segment that crosses ARCH_Z.
  const P = road.points;
  let i = P.findIndex((p, k) => k > 0 && P[k - 1][1] >= ARCH_Z && p[1] < ARCH_Z);
  if (i < 1) return null;
  const a = P[i - 1], b = P[i], t = (a[1] - ARCH_Z) / (a[1] - b[1]);
  const line: Vec2[] = [[a[0] + (b[0] - a[0]) * t, ARCH_Z]];
  for (; i < P.length; i++) {
    const q = P[i], last = line[line.length - 1];
    if (q[1] <= TURN_Z) { const u = (last[1] - TURN_Z) / (last[1] - q[1]); line.push([last[0] + (q[0] - last[0]) * u, TURN_Z]); break; }
    line.push(q);
  }
  const pts: Vec2[] = [], tan: Vec2[] = [];
  let len = 0;
  for (let k = 1; k < line.length; k++) {
    const [x0, z0] = line[k - 1], [x1, z1] = line[k], d = Math.hypot(x1 - x0, z1 - z0);
    for (let s = 0; s < d; s += 1) { pts.push([x0 + ((x1 - x0) * s) / d, z0 + ((z1 - z0) * s) / d]); tan.push([(x1 - x0) / d, (z1 - z0) / d]); }
    len += d;
  }
  pts.push(line[line.length - 1]); tan.push(tan[tan.length - 1]);
  return { pts, tan, len: Math.floor(len) };
}

/** Point on the course at arc length s (s < 0 runs straight back past the arch), shifted `off` metres to the runner's left going out. */
function at(c: Course, s: number, off: number, out: Vec2 = [0, 0]): Vec2 {
  const k = Math.max(0, Math.min(c.pts.length - 1, Math.floor(s)));
  const f = s - k;
  const [tx, tz] = c.tan[k];
  const base = c.pts[k];
  // left of travel direction (tx, tz) is (tz, -tx): facing north (0,-1) that's west (-1, 0)
  out[0] = base[0] + tx * f + tz * off;
  out[1] = base[1] + tz * f - tx * off;
  return out;
}

// ---------------------------------------------------------------- geometry helpers (same approach as concours.ts)
const _c = new THREE.Color();
function paint(g: THREE.BufferGeometry, color: string): THREE.BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(ng.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') ng.deleteAttribute(k);
  if (!ng.getAttribute('uv')) ng.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(ng.getAttribute('position').count * 2), 2));
  _c.set(color);
  const n = ng.getAttribute('position').count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b; }
  ng.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return ng;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, yaw = 0) =>
  new THREE.BoxGeometry(w, h, d).rotateY(yaw).translate(x, y, z);
const post = (r: number, h: number, x: number, z: number, y0 = 0) =>
  new THREE.CylinderGeometry(r, r, h, 6).translate(x, y0 + h / 2, z);
/** Quad from atlas cell uv = [u0, v0, u1, v1], centred at (x, y, z), facing yaw (local +z → (sin yaw, cos yaw)). */
function quad(w: number, h: number, uv: [number, number, number, number], x: number, y: number, z: number, yaw: number) {
  const g = new THREE.PlaneGeometry(w, h);
  const a = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i) ? uv[2] : uv[0], a.getY(i) ? uv[3] : uv[1]);
  return g.rotateY(yaw).translate(x, y, z);
}

// ---------------------------------------------------------------- text atlas (1024 × 1024)
const ATLAS = 1024;
const cell = (x: number, y: number, w: number, h: number): [number, number, number, number] =>
  [x / ATLAS, 1 - (y + h) / ATLAS, (x + w) / ATLAS, 1 - y / ATLAS];
const UV = {
  arch: cell(0, 0, 1024, 192),
  flex: cell(0, 192, 1024, 384),
  sign: (i: number) => cell(i * 256, 576, 256, 128),
  podium: (i: number) => cell(i * 128, 704, 128, 128),
  bibNo: cell(384, 704, 256, 128),
};
const FONT = '"DM Sans", system-ui, sans-serif';

/** A runner pictogram (the tee print in the photos): head, torso, arms and legs mid-stride. */
function runnerIcon(g: CanvasRenderingContext2D, x: number, y: number, s: number, color: string) {
  g.save();
  g.translate(x, y); g.scale(s, s);
  g.strokeStyle = g.fillStyle = color; g.lineWidth = 9; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath(); g.arc(8, -46, 10, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.moveTo(2, -32); g.lineTo(-6, 2); g.stroke();                   // torso
  g.beginPath(); g.moveTo(-26, -22); g.lineTo(0, -28); g.lineTo(22, -14); g.lineTo(34, -26); g.stroke(); // arms
  g.beginPath(); g.moveTo(-34, 30); g.lineTo(-18, 18); g.lineTo(-6, 2); g.lineTo(12, 20); g.lineTo(6, 44); g.stroke(); // legs
  g.restore();
}

function drawAtlas(g: CanvasRenderingContext2D) {
  g.textAlign = 'center'; g.textBaseline = 'middle';
  // arch banner
  const grad = g.createLinearGradient(0, 0, ATLAS, 0);
  grad.addColorStop(0, COL.navy); grad.addColorStop(0.5, COL.blue); grad.addColorStop(1, COL.navy);
  g.fillStyle = grad; g.fillRect(0, 0, ATLAS, 192);
  g.fillStyle = '#fff'; g.fillRect(0, 0, ATLAS, 8); g.fillRect(0, 184, ATLAS, 8);
  g.font = `900 112px ${FONT}`; g.fillText(TEXT.arch, 540, 82);
  runnerIcon(g, 110, 96, 1.25, '#fff'); runnerIcon(g, 940, 96, 1.25, '#fff');
  g.fillStyle = '#bfe6ff'; g.font = `700 40px ${FONT}`; g.fillText(TEXT.archSub, 512, 160);
  // flex backdrop (white sponsor flex, as in the podium photos)
  const y = 192;
  g.fillStyle = COL.white; g.fillRect(0, y, ATLAS, 384);
  g.fillStyle = COL.blue;
  for (let k = 0; k < 7; k++) { g.globalAlpha = 0.08; g.beginPath(); g.arc(80 + k * 150, y + 384, 120, 0, Math.PI * 2); g.fill(); }
  g.globalAlpha = 1;
  g.fillStyle = COL.navy; g.font = `800 52px ${FONT}`; g.fillText(TEXT.flexTop, 512, y + 70);
  g.fillStyle = COL.blue; g.font = `900 150px ${FONT}`; g.fillText(TEXT.flex, 560, y + 190);
  runnerIcon(g, 120, y + 200, 2.1, COL.blue);
  g.fillStyle = COL.navy; g.font = `700 40px ${FONT}`; g.fillText(TEXT.flexSub, 512, y + 310);
  g.fillStyle = COL.blue; g.fillRect(0, y + 352, ATLAS, 32);
  // signs
  TEXT.signs.forEach((t, i) => {
    g.fillStyle = i === 0 ? COL.cone : COL.blue; g.fillRect(i * 256, 576, 256, 128);
    g.strokeStyle = '#fff'; g.lineWidth = 8; g.strokeRect(i * 256 + 8, 584, 240, 112);
    g.fillStyle = '#fff'; g.font = `800 ${t.length > 10 ? 30 : 46}px ${FONT}`; g.fillText(t, i * 256 + 128, 641, 228);
  });
  // podium numbers
  ['1', '2', '3'].forEach((n, i) => {
    g.fillStyle = COL.podium[i]; g.fillRect(i * 128, 704, 128, 128);
    g.fillStyle = COL.navy; g.font = `900 96px ${FONT}`; g.fillText(n, i * 128 + 64, 772);
  });
}

// ---------------------------------------------------------------- runner figure (local +z = front; same proportions as People)
function teeGeometry() {
  return mergeGeometries([
    paint(new THREE.BoxGeometry(0.44, 0.55, 0.26).translate(0, 1.17, 0), '#ffffff'),             // tee
    paint(new THREE.BoxGeometry(0.52, 0.14, 0.24).translate(0, 1.38, 0), '#ffffff'),             // sleeves / shoulders
    paint(new THREE.BoxGeometry(0.42, 0.24, 0.27).translate(0, 0.84, 0), '#2a2e36'),             // shorts
    paint(new THREE.BoxGeometry(0.15, 0.1, 0.01).translate(0.02, 1.34, 0.135), '#1c8fd6'),       // chest print
    paint(new THREE.BoxGeometry(0.24, 0.15, 0.012).translate(0, 1.12, 0.136), '#ffffff'),        // bib
    paint(new THREE.BoxGeometry(0.24, 0.04, 0.014).translate(0, 1.18, 0.137), '#1c8fd6'),        // bib strip
    paint(new THREE.BoxGeometry(0.16, 0.035, 0.014).translate(0, 1.1, 0.138), '#30343a'),        // bib number
  ])!;
}
function headGeometry() {
  return mergeGeometries([
    paint(new THREE.SphereGeometry(0.16, 8, 6).translate(0, 1.62, 0), '#ffffff'),
    paint(new THREE.SphereGeometry(0.17, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 1.66, -0.01), '#3a2a20'),
    paint(new THREE.CylinderGeometry(0.06, 0.07, 0.1, 6).translate(0, 1.47, 0), '#ffffff'),       // neck
  ])!;
}
/** One unit-length limb hanging from its pivot (top at y = 0), scaled per instance; the last 12% is the shoe/hand. */
function limbGeometry() {
  return mergeGeometries([
    paint(new THREE.BoxGeometry(0.11, 0.88, 0.11).translate(0, -0.44, 0), '#ffffff'),
    paint(new THREE.BoxGeometry(0.12, 0.12, 0.2).translate(0, -0.94, 0.04), '#d8d8d8'),
  ])!;
}

interface Runner { lane: number; speed: number; u: number; phase: number; period: number; scale: number }

// ---------------------------------------------------------------- build
export function build(ctx: EventContext): EventStage {
  const course = buildCourse();
  if (!course) { console.warn('[youth-run] road 379868358 not found'); return { dispose() { /* nothing built */ } }; }
  const L = course.len;
  const half = ROAD_W / 2;
  const P = (s: number, off: number): Vec2 => at(course, s, off);
  /** Yaw so local +z points along the course going out (north-ish). */
  const tanAt = (s: number) => course.tan[Math.max(0, Math.min(course.tan.length - 1, Math.floor(s)))];
  const yawOut = (s: number) => { const [tx, tz] = tanAt(s); return Math.atan2(tx, tz); };

  const solid: THREE.BufferGeometry[] = [], puff: THREE.BufferGeometry[] = [], text: THREE.BufferGeometry[] = [];

  // ---- inflatable arch across the road at s = 0, banner on both faces
  {
    const [ax, az] = P(0, 0), yaw = yawOut(0);
    const span = half + 1.6, R = 0.55, H = 6.2;
    const right = (d: number): Vec2 => P(0, -d);
    for (const side of [-1, 1]) {
      const [px, pz] = right(side * span);
      puff.push(paint(new THREE.CylinderGeometry(R, R * 1.15, H, 12).translate(px, H / 2, pz), COL.blue));
      puff.push(paint(new THREE.SphereGeometry(R, 12, 8).translate(px, H, pz), COL.blue));
      solid.push(paint(new THREE.CylinderGeometry(R * 1.25, R * 1.3, 0.25, 12).translate(px, 0.12, pz), COL.navy)); // weight base
    }
    // beam across the top (local x = across the road)
    puff.push(paint(new THREE.CylinderGeometry(R * 0.95, R * 0.95, span * 2, 12).rotateZ(Math.PI / 2).rotateY(yaw).translate(ax, H, az), COL.blue));
    const bw = span * 2 - 1.4;
    text.push(quad(bw, bw * 0.1875, UV.arch, ax + Math.sin(yaw) * 0.62, H - 1.05, az + Math.cos(yaw) * 0.62, yaw));
    text.push(quad(bw, bw * 0.1875, UV.arch, ax - Math.sin(yaw) * 0.62, H - 1.05, az - Math.cos(yaw) * 0.62, yaw + Math.PI));
    // a white timing mat on the road under the arch
    solid.push(paint(new THREE.BoxGeometry(ROAD_W - 0.4, 0.04, 1.4).rotateY(yaw).translate(ax, 0.16, az), '#e9e9e4'));
  }

  // ---- crowd barriers along both kerbs, 30 m either side of the arch (not over the zebra crossing just south)
  const barrier = (s: number, off: number) => {
    const [x, z] = P(s, off), yaw = yawOut(s);
    const ex = Math.sin(yaw), ez = Math.cos(yaw); // along the road
    for (const e of [-0.95, 0.95]) {
      solid.push(paint(post(0.025, 1.05, x + ex * e, z + ez * e), COL.metal));
      solid.push(paint(box(0.06, 0.03, 0.5, x + ex * e, 0.02, z + ez * e, yaw + Math.PI / 2), COL.leg));
    }
    solid.push(paint(box(0.04, 0.04, 2.0, x, 1.04, z, yaw), COL.metal));
    solid.push(paint(box(0.04, 0.04, 2.0, x, 0.25, z, yaw), COL.metal));
    for (let k = -3; k <= 3; k++) solid.push(paint(box(0.02, 0.78, 0.02, x + ex * k * 0.26, 0.64, z + ez * k * 0.26), COL.metal));
  };
  for (let s = 2; s < 34; s += 2.1) for (const side of [-1, 1]) barrier(s, side * (half + 0.35));
  for (let s = -4; s > -8; s -= 2.1) for (const side of [-1, 1]) barrier(s, side * (half + 0.35));

  // ---- cone line down the centre (out lane / back lane), denser at the U-turn
  const cone = (x: number, z: number) => {
    solid.push(paint(new THREE.ConeGeometry(0.17, 0.62, 8).translate(x, 0.43, z), COL.cone));
    solid.push(paint(new THREE.CylinderGeometry(0.115, 0.135, 0.1, 8).translate(x, 0.48, z), COL.coneBand));
    solid.push(paint(box(0.36, 0.04, 0.36, x, 0.14, z), COL.cone));
  };
  for (let s = 6; s < L - 4; s += 9) { const [x, z] = P(s, 0); cone(x, z); }
  for (let k = -3; k <= 3; k++) { const [x, z] = P(L + 0.5, k * 1.3); cone(x, z); }

  // ---- U-turn sign and water table on the west shoulder
  {
    const s = L - 6, [x, z] = P(s, half + 1.6), yaw = yawOut(s);
    for (const e of [-0.65, 0.65]) solid.push(paint(post(0.04, 2.1, x + Math.cos(yaw) * e, z - Math.sin(yaw) * e), COL.leg));
    text.push(quad(1.7, 0.85, UV.sign(0), x, 1.75, z, yaw + Math.PI)); // faces runners coming up the road
    text.push(quad(1.7, 0.85, UV.sign(0), x, 1.75, z, yaw));
    const [wx, wz] = P(L - 14, half + 1.9);
    solid.push(paint(box(0.8, 0.75, 2.6, wx, 0.375, wz, yaw), COL.table));
    for (let k = -2; k <= 2; k++) solid.push(paint(new THREE.CylinderGeometry(0.04, 0.04, 0.24, 6).translate(wx + Math.sin(yaw) * k * 0.45, 0.87, wz + Math.cos(yaw) * k * 0.45), COL.crate));
    solid.push(paint(box(0.5, 0.35, 0.7, wx + Math.cos(yaw) * 0.7, 0.18, wz - Math.sin(yaw) * 0.7, yaw), COL.crate));
    text.push(quad(1.3, 0.65, UV.sign(1), wx - Math.cos(yaw) * 0.42, 0.45, wz + Math.sin(yaw) * 0.42, yaw - Math.PI / 2));
  }

  // ---- prize podium + flex on the east shoulder, north of the arch, facing the road (west)
  {
    const s = 16, off = -(half + 6.5), [cx, cz] = P(s, off), yaw = yawOut(s);
    const face = yaw + Math.PI / 2;               // stage front faces the road (towards +left of travel)
    const fx = Math.sin(face), fz = Math.cos(face); // towards the road
    const ax = Math.sin(yaw), az = Math.cos(yaw);   // along the road
    const deck = 0.6;
    solid.push(paint(box(8, deck, 4, cx, deck / 2, cz, yaw + Math.PI / 2), COL.stage));
    solid.push(paint(box(8.1, 0.05, 4.1, cx, deck + 0.02, cz, yaw + Math.PI / 2), COL.stageTop));
    for (let k = 0; k < 3; k++) solid.push(paint(box(1.6, 0.18, 0.4, cx + fx * (2.2 + k * 0.4), deck - 0.2 - k * 0.18, cz + fz * (2.2 + k * 0.4), face), COL.stageTop)); // steps
    // podium blocks: 2 (left) · 1 (centre) · 3 (right), seen from the road (+along the road is the viewer's left)
    const blocks = [{ i: 1, d: 1.3, h: 0.45 }, { i: 0, d: 0, h: 0.7 }, { i: 2, d: -1.3, h: 0.3 }];
    for (const b of blocks) {
      const bx = cx + ax * b.d + fx * 0.3, bz = cz + az * b.d + fz * 0.3;
      solid.push(paint(box(1.2, b.h, 1.0, bx, deck + b.h / 2, bz, face), COL.podium[b.i]));
      const nh = Math.min(0.6, b.h * 0.85);
      text.push(quad(nh, nh, UV.podium(b.i), bx + fx * 0.505, deck + b.h / 2, bz + fz * 0.505, face));
    }
    // flex backdrop on a scaffold frame, behind the stage
    const bx = cx - fx * 1.9, bz = cz - fz * 1.9, W = 8.4, Hf = W * 0.375, y0 = deck + 0.2;
    solid.push(paint(box(W + 0.2, Hf + 0.2, 0.08, bx - fx * 0.06, y0 + Hf / 2, bz - fz * 0.06, face), COL.flexBack));
    for (const e of [-1, 1]) solid.push(paint(post(0.05, y0 + Hf + 0.3, bx + ax * e * (W / 2 + 0.1) - fx * 0.15, bz + az * e * (W / 2 + 0.1) - fz * 0.15), COL.leg));
    text.push(quad(W, Hf, UV.flex, bx, y0 + Hf / 2, bz, face));
    // speaker stacks either side
    for (const e of [-1, 1]) {
      const sx = cx + ax * e * 5, sz = cz + az * e * 5;
      solid.push(paint(box(0.7, 1.6, 0.6, sx, 0.8, sz, face), COL.speaker));
      solid.push(paint(box(0.5, 0.5, 0.02, sx + fx * 0.31, 1.1, sz + fz * 0.31, face), '#3a3d42'));
    }
    // registration / bib table, south of the stage, also facing the road
    const [rx, rz] = P(-1, off + 2.2);
    solid.push(paint(box(3.0, 0.75, 0.8, rx, 0.375, rz, yaw), COL.table));
    for (const e of [-1, 1]) solid.push(paint(post(0.035, 2.0, rx + ax * e * 1.4 - fx * 0.5, rz + az * e * 1.4 - fz * 0.5), COL.leg));
    text.push(quad(2.6, 0.62, UV.sign(2), rx - fx * 0.5, 1.7, rz - fz * 0.5, face));
    text.push(quad(1.6, 0.4, UV.sign(3), rx + fx * 0.41, 0.48, rz + fz * 0.41, face));
  }

  // ---- static meshes
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = ATLAS;
  drawAtlas(canvas.getContext('2d')!);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const solidMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const puffMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#0a2a4a' });
  const textMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.05, toneMapped: false });
  const solidMesh = new THREE.Mesh(mergeGeometries(solid), solidMat);
  const puffMesh = new THREE.Mesh(mergeGeometries(puff), puffMat);
  const textMesh = new THREE.Mesh(mergeGeometries(text), textMat);
  for (const g of [...solid, ...puff, ...text]) g.dispose();
  solidMesh.castShadow = puffMesh.castShadow = true;
  const group = new THREE.Group();
  group.name = 'event-youth-run';
  group.add(solidMesh, puffMesh, textMesh);

  // ---- runners (3 draw calls: tees, heads, limbs × 4)
  const lowTier = localStorage.getItem('daiict-verse:quality') === 'low';
  const N = lowTier ? 48 : 96;
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const runners: Runner[] = [];
  for (let i = 0; i < N; i++) {
    const lane = 0.9 + rnd() * (half - 1.6);
    const period = 2 * L + 2 * Math.PI * lane;
    runners.push({ lane, speed: 2.3 + rnd() * 1.9, u: rnd() * period, phase: rnd() * 6.28, period, scale: 0.9 + rnd() * 0.16 });
  }
  const mk = (geo: THREE.BufferGeometry, count: number) => {
    const m = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }), count);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    group.add(m);
    return m;
  };
  const tees = mk(teeGeometry(), N), heads = mk(headGeometry(), N), limbs = mk(limbGeometry(), N * 4);
  for (let i = 0; i < N; i++) {
    const skin = SKINS[Math.floor(rnd() * SKINS.length)];
    const shorts = rnd() < 0.6;
    tees.setColorAt(i, _c.set(TEE[Math.floor(rnd() * TEE.length)]));
    heads.setColorAt(i, _c.set(skin));
    limbs.setColorAt(i * 4, _c.set(skin));
    limbs.setColorAt(i * 4 + 1, _c.set(skin));
    const leg = shorts ? skin : LEGS[Math.floor(rnd() * LEGS.length)];
    limbs.setColorAt(i * 4 + 2, _c.set(leg));
    limbs.setColorAt(i * 4 + 3, _c.set(leg));
  }

  // ---- checkpoint ring (only while you're running, or at the start ring)
  const ringMat = new THREE.MeshBasicMaterial({ color: '#2fb3ff', transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(1, 1.12, 40).rotateX(-Math.PI / 2), ringMat);
  ring.renderOrder = 2;
  group.add(ring);

  ctx.scene.add(group);
  // Spectators: the student crowd can't leave campus, so they line up just inside the gate and watch.
  ctx.setCrowd(ctx.spot, 7, ctx.def.crowd.share);

  // ---- run-it-yourself state
  const startAt = P(-START_BACK, half * 0.45);
  const turnAt = P(L - 1, 0);
  const archAt = P(0, 0);
  const hud = document.getElementById('hud') ?? document.body;
  const hudPrompt = document.querySelector<HTMLElement>('.sys-prompt');
  const btn = document.createElement('button');
  btn.className = 'sys-prompt';
  btn.innerHTML = `<kbd>E</kbd> 🏃 ${TEXT.prompt}`;
  btn.hidden = true;
  (hudPrompt?.parentElement ?? hud).appendChild(btn);
  const pill = document.createElement('div');
  pill.className = 'sys-race';
  pill.style.borderBottomColor = COL.blue;
  pill.hidden = true;
  hud.appendChild(pill);
  const count = document.createElement('div');
  count.className = 'sys-count';
  count.hidden = true;
  hud.appendChild(count);

  const name = localStorage.getItem('daiict-verse:name') || 'You';
  let h = 7; for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  const bib = 1000 + (h % 1500);
  type Phase = 'idle' | 'countdown' | 'out' | 'back';
  let phase: Phase = 'idle', t = 0, pillText = '';
  let prevX = 0, prevZ = 0;
  const fmt = (sec: number) => { const m = Math.floor(sec / 60); return `${m}:${(sec - m * 60).toFixed(1).padStart(4, '0')}`; };
  const onWheels = () => !!document.querySelector('#bike-btn.on, #scooter-btn.on');
  const setPill = (time: string, sub: string) => {
    const html = `<small>${TEXT.hudName(bib)}</small><strong>${time}</strong><span>${sub}</span>`;
    if (html !== pillText) { pill.innerHTML = html; pillText = html; }
  };
  const end = (msg?: string, icon = '🏃') => {
    phase = 'idle';
    pill.hidden = count.hidden = true;
    pillText = '';
    if (msg) ctx.toast(msg, icon);
  };
  const start = () => {
    if (phase !== 'idle') return;
    if (onWheels()) { ctx.toast(TEXT.onWheels, '🚲'); return; }
    phase = 'countdown'; t = 3.2;
    btn.hidden = true;
  };
  /** Position out of 1,500 from the time: a near-perfect sprint wins, a walk lands mid-pack. */
  const position = (sec: number) => {
    const best = (2 * L) / 6.0, r = sec / best;
    if (r <= 1.0) return 1;
    if (r <= 1.04) return 2;
    if (r <= 1.08) return 3;
    return 4 + Math.floor(1496 * Math.min(1, Math.pow((r - 1.08) / 1.6, 0.8)));
  };
  const finish = () => {
    const sec = t, pos = position(sec);
    end();
    ctx.toast(TEXT.finish(fmt(sec), pos), pos <= 3 ? '🏅' : '🏁');
    ctx.toast(pos <= 3 ? TEXT.podium[pos - 1] : pick(TEXT.finisher), pos <= 3 ? '🏆' : '👟');
    const prev = Number(localStorage.getItem(BEST_KEY) || 0);
    if (!prev || sec < prev) { localStorage.setItem(BEST_KEY, sec.toFixed(1)); if (prev) ctx.toast(TEXT.best(fmt(sec)), '⏱️'); }
    const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
    const first = localStorage.getItem(DAY_KEY) !== today;
    localStorage.setItem(DAY_KEY, today);
    ctx.career.addXp(first ? 40 : 10, TEXT.xpReason);
    if (first) ctx.career.earn(pos === 1 ? 150 : pos === 2 ? 100 : pos === 3 ? 75 : 20, pos <= 3 ? `Youth Run podium #${pos}` : 'Youth Run finisher');
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.code !== 'KeyE' || btn.hidden || e.repeat) return;
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    start();
  };
  btn.addEventListener('click', start);
  window.addEventListener('keydown', onKey);

  if (DEBUG && import.meta.env.DEV) {
    const v = (window as unknown as { __verse?: { player?: { x: number; z: number; heading: number }; cam?: { yaw: number } } }).__verse;
    const p = DEBUG === 'turn' ? P(L - 18, half * 0.45) : startAt;
    const heading = yawOut(0) + Math.PI; // player heading: 0 faces -z, so facing along +tangent is atan2 + π
    if (v?.player) { Object.assign(v.player, { x: p[0], z: p[1], heading }); if (v.cam) v.cam.yaw = heading; }
  }

  // ---- per frame
  const _m = new THREE.Matrix4(), _root = new THREE.Matrix4(), _a = new THREE.Matrix4();
  const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1), _e = new THREE.Euler();
  const _ls = new THREE.Vector3(), pos2: Vec2 = [0, 0], ahead: Vec2 = [0, 0];
  const mid = P(L / 2, 0);
  /** Runner path parameter u → point. Out on the left (west) half, a semicircle at the U-turn, back on the right. */
  const place = (r: Runner, u: number, out: Vec2) => {
    const turnLen = Math.PI * r.lane;
    if (u < L) return at(course, u, r.lane, out);
    if (u < L + turnLen) { const th = (u - L) / r.lane; return at(course, L + Math.sin(th) * r.lane * 0.8, r.lane * Math.cos(th), out); }
    if (u < 2 * L + turnLen) return at(course, L - (u - L - turnLen), -r.lane, out);
    const th = (u - 2 * L - turnLen) / r.lane;
    return at(course, -Math.sin(th) * r.lane * 0.8, -r.lane * Math.cos(th), out);
  };
  const limb = (k: number, root: THREE.Matrix4, px: number, py: number, swing: number, len: number, thick: number) => {
    _e.set(swing, 0, 0);
    _a.compose(_p.set(px, py, 0), _q.setFromEuler(_e), _ls.set(thick, len, thick));
    limbs.setMatrixAt(k, _m.multiplyMatrices(root, _a));
  };

  return {
    update(dt, time, player) {
      const night = ctx.night();
      puffMat.emissive.setRGB(0.04 + night * 0.12, 0.16 + night * 0.25, 0.29 + night * 0.4);

      // Runners: only animate when the player could see them.
      const near = Math.hypot(player.x - mid[0], player.z - mid[1]) < L / 2 + 380;
      group.visible = near;
      if (near) {
        for (let i = 0; i < N; i++) {
          const r = runners[i];
          r.u = (r.u + r.speed * dt) % r.period;
          r.phase += dt * r.speed * 2.7;
          place(r, r.u, pos2);
          place(r, (r.u + 0.4) % r.period, ahead);
          const yaw = Math.atan2(ahead[0] - pos2[0], ahead[1] - pos2[1]);
          const sw = Math.sin(r.phase), bob = Math.abs(Math.cos(r.phase)) * 0.06;
          _e.set(0.12, yaw, 0, 'YXZ'); // slight forward lean
          _root.compose(_p.set(pos2[0], bob, pos2[1]), _q.setFromEuler(_e), _s.setScalar(r.scale));
          tees.setMatrixAt(i, _root);
          heads.setMatrixAt(i, _root);
          limb(i * 4, _root, -0.29, 1.38, -sw * 0.5 - 0.35, 0.56, 1);
          limb(i * 4 + 1, _root, 0.29, 1.38, sw * 0.5 - 0.35, 0.56, 1);
          limb(i * 4 + 2, _root, -0.11, 0.86, sw * 0.55, 0.86, 1.15);
          limb(i * 4 + 3, _root, 0.11, 0.86, -sw * 0.55, 0.86, 1.15);
        }
        _s.set(1, 1, 1);
        tees.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = limbs.instanceMatrix.needsUpdate = true;
      }

      // You vs the course.
      const dStart = Math.hypot(player.x - startAt[0], player.z - startAt[1]);
      const busy = !!(hudPrompt && !hudPrompt.hidden) || !!document.querySelector('.sys-modal:not([hidden])');
      btn.hidden = phase !== 'idle' || dStart > RING_R || busy;
      const pulse = 1 + Math.sin(time * 4) * 0.06;
      ringMat.opacity = 0.45 + Math.sin(time * 3) * 0.25;

      if (phase === 'idle') {
        ring.visible = dStart < 60;
        ring.position.set(startAt[0], 0.2, startAt[1]);
        ring.scale.setScalar(RING_R * pulse);
        return;
      }
      // Wheels disqualify: the main loop toggles `.on` on the 🚲 / 🛵 buttons.
      if (onWheels()) { end(TEXT.dq, '🚫'); return; }
      if (phase === 'countdown') {
        if (dStart > RING_R + 0.6) { end(TEXT.falseStart, '🚩'); return; }
        t -= dt;
        count.hidden = false;
        const label = t > 0.2 ? String(Math.ceil(t - 0.2)) : 'GO!';
        if (count.textContent !== label) count.textContent = label;
        if (t <= 0) { phase = 'out'; t = 0; prevX = player.x; prevZ = player.z; count.hidden = true; pill.hidden = false; ctx.toast(TEXT.flagOff, '🏃'); }
        ring.position.set(startAt[0], 0.2, startAt[1]);
        ring.scale.setScalar(RING_R * pulse);
        return;
      }
      t += dt;
      // Teleports (full-map jump, Home) cancel the run: on foot you can't cover 15 m in one frame.
      const jump = Math.hypot(player.x - prevX, player.z - prevZ);
      prevX = player.x; prevZ = player.z;
      if (jump > 15) { end(TEXT.warp, '🚫'); return; }
      if (t > RUN_TIMEOUT_S) { end(TEXT.timeout, '⏰'); return; }
      // Off course? Distance to the nearest course sample (coarse step is enough at 70 m).
      let off = Infinity;
      for (let k = 0; k < course.pts.length; k += 4) off = Math.min(off, Math.hypot(player.x - course.pts[k][0], player.z - course.pts[k][1]));
      if (off > LOST_M && Math.hypot(player.x - archAt[0], player.z - archAt[1]) > LOST_M) { end(TEXT.lost, '🗺️'); return; }
      if (phase === 'out') {
        setPill(fmt(t), TEXT.toTurn);
        ring.position.set(turnAt[0], 0.2, turnAt[1]);
        ring.scale.setScalar(TURN_R * pulse);
        ring.visible = true;
        if (Math.hypot(player.x - turnAt[0], player.z - turnAt[1]) < TURN_R) { phase = 'back'; ctx.toast(TEXT.turned, '↩️'); }
      } else {
        setPill(fmt(t), TEXT.toFinish);
        ring.position.set(archAt[0], 0.2, archAt[1]);
        ring.scale.setScalar((half + 1) * pulse);
        // Finished once you're past the arch line going south (s < 0), anywhere across the road.
        const [tx, tz] = course.tan[0];
        const along = (player.x - archAt[0]) * tx + (player.z - archAt[1]) * tz;
        const across = Math.abs((player.x - archAt[0]) * tz - (player.z - archAt[1]) * tx);
        if (along < 0 && across < half + 2) finish();
      }
    },
    dispose() {
      ctx.scene.remove(group);
      group.traverse((o) => {
        if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); }
      });
      tees.dispose(); heads.dispose(); limbs.dispose();
      tex.dispose();
      window.removeEventListener('keydown', onKey);
      btn.remove(); pill.remove(); count.remove();
    },
  };
}
