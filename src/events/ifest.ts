/**
 * D6 · i.Fest, the tech fest. Loaded by the events engine (src/systems/events.ts) only while i.Fest is live.
 *
 * A stall walk along the footways from the CEP Block's east door up to the Lab Building:
 *  - three stalls by CEP (two on the east door path, one on the north–south walk) and three on the walk east of the
 *    Lab Building. Each is a pop-up booth: four poles, a sloped canopy in the club colour, a back banner, a counter
 *    with a skirt, a demo monitor facing the path and (where there's room) a roll-up standee.
 *  - an "i.FEST" arch over each end of the walk (CEP door path, and the walk just south of the Lab stalls),
 *  - a floating icon over every stall that flips to ✅ once you've visited it,
 *  - a tiny line-follower robot rolling up and down the IEEE counter,
 *  - "i.Fest stall crawl" quest: visit all six stalls in any order (each stall is a point place, `ifest-<id>`).
 *    Every visit gives a toast with that stall's line. Progress is kept in localStorage (`daiict-verse:ifest`).
 *
 * Stall spots were solved offline against the OSM paths, building footprints and the seeded tree scatter in
 * src/world/campus.ts, so no canopy pokes into a tree crown and nothing sits on a path. If the tree scatter or the
 * paths change, re-check them.
 *
 * Plus the shared Ground stage (src/events/shared/ground-stage.ts: south goal, in front of SAC1; owner's call
 * 2026-12-17) in i.Fest blue: a talk set with a podium, two chairs and a coffee table, an LED screen and a banner.
 *
 * Draw calls: 5 (solid frames + stage, fabric, text atlas, robot, stage screen). Nothing is built while i.Fest isn't live.
 * Debug: `?event=ifest` (engine flag) forces the fest; `?ifest=cep` / `?ifest=lab` (dev only) walk you to either end
 * of the stall walk; `?ifest=reset` forgets which stalls you've visited.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { QUESTS } from '../systems/quests';
import { load } from '../systems/save';
import type { EventContext, EventStage } from '../systems/events';
import type { Vec2 } from '../world/geo';
import { STAGE, groundStage, stageShell } from './shared/ground-stage';
import { STALL_THEMES, groundStalls } from './shared/ground-stalls';

// ---------------------------------------------------------------- text (Hinglish, same tone as lines.ts)
// Club names and stall themes are UNVERIFIED guesses (see docs/IDEAS.md, "Fests and clubs").
interface StallText { id: string; club: string; tag: string; icon: string; color: string; line: string }
const STALLS_TEXT: StallText[] = [
  { id: 'hack', club: 'Hackathon HQ', tag: '36 HRS · REGISTER NOW', icon: '⚡', color: '#e8590c', line: 'Team ka naam "404 Sleep Not Found". Registered!' },
  { id: 'pclub', club: 'Programming Club', tag: 'DEBUG IN 60 SEC', icon: '🐞', color: '#1c7ed6', line: '"Mere laptop pe toh chalta tha." Senior ne dekha: semicolon.' },
  { id: 'dsc', club: 'Developer Student Club', tag: 'FREE STICKERS!', icon: '🧑‍💻', color: '#2f9e44', line: 'Teen stickers mile! Laptop ab 60% sticker, 40% laptop.' },
  { id: 'ieee', club: 'IEEE Student Branch', tag: 'LINE-FOLLOWER DEMO', icon: '🤖', color: '#0b7285', line: 'Robot line follow kar raha hai. Meri life koi line follow nahi karti.' },
  { id: 'mstc', club: 'Microsoft Student Tech Club', tag: 'TRY THE VR DEMO', icon: '🥽', color: '#5f3dc4', line: 'VR pehna, LT3 mein pahunch gaya. Wahan bhi attendance lag rahi thi.' },
  { id: 'quiz', club: 'Tech Quiz', tag: 'WIN A FEST TEE', icon: '❓', color: '#c2255c', line: '"Linux kisne banaya?" Maine bola Bill Gates. Tee nahi mili.' },
];
const TEXT = {
  arch: 'i.FEST',
  archSub: 'DA-IICT TECH FEST',
  quest: {
    title: 'i.Fest stall crawl',
    blurb: 'Six stalls between CEP and the Lab Building. Goodies khatam hone se pehle pahunch!',
    steps: STALLS_TEXT.map((_, i) => `Visit the i.Fest stalls (${i}/${STALLS_TEXT.length})`),
  },
  done: 'Saare stalls done! Bag bhar gaya stickers se.',
  /** Where the stalls you haven't visited are, appended to the quest step and toasted when one end is finished. */
  where: { cep: 'by the CEP Block', lab: 'up north by the Lab Building', both: 'at CEP and the Lab Building' },
  nextEnd: (n: number, where: string) => `${n} more stall${n > 1 ? 's' : ''} ${where}. Follow the marker!`,
  again: 'Already visited. Goodies wapas nahi milenge 😅',
};

// ---------------------------------------------------------------- layout (world metres, solved offline)
/** Stall centre, the direction it faces (towards its footway), and which side the standee goes (+1 right, -1 left, 0 none). */
interface StallSpot { at: Vec2; face: Vec2; standee: 1 | -1 | 0; robot?: boolean; screen: number }
const SPOTS: StallSpot[] = [
  { at: [-80.7, 25.02], face: [0, -1], standee: 1, screen: 3 },              // CEP east door path, north side
  { at: [-73.7, 24.99], face: [0, -1], standee: 1, screen: 0 },
  { at: [-62.35, 37.9], face: [1, 0], standee: -1, screen: 1 },               // N–S walk, west side
  { at: [-60.98, 186.02], face: [0.999, -0.052], standee: 1, robot: true, screen: 2 }, // Lab Building, west side
  { at: [-54.26, 179.05], face: [-0.975, -0.221], standee: -1, screen: 3 },   // east side
  { at: [-57.3, 167.93], face: [0.967, 0.256], standee: 0, screen: 0 },      // west side
];
/** Arch centre on the footway and the footway's direction there. */
const ARCHES: { at: Vec2; dir: Vec2 }[] = [
  { at: [-63.21, 21.85], dir: [-1, 0.004] },
  { at: [-51.48, 158.09], dir: [0.256, -0.967] },
];
const CROWD: Vec2 = [-77, 21.9];
const SW = 3.2, SD = 2.4;   // stall width (along the path) and depth
const VISIT_R = 3;          // arrival radius round the stall's front
const ARCH_HALF = 2.1;
const KEY = 'daiict-verse:ifest';
/** Which end of the stall walk each stall sits at (first three by CEP, last three by the Lab Building). */
const END = (i: number): 'cep' | 'lab' => (i < 3 ? 'cep' : 'lab');

const params = new URLSearchParams(location.search);
const FLAG = params.get('ifest');
const QUEST_ID = 'ifest';

const COL = { pole: '#d9d6cf', leg: '#9aa0a6', counter: '#f1ede4', dark: '#2b2f36', truss: '#c9ced6' };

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
const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const pole = (r: number, h: number, x: number, z: number, y0 = 0) => new THREE.CylinderGeometry(r, r, h, 6).translate(x, y0 + h / 2, z);
/** A textured quad using atlas cell `uv` = [u0, v0, u1, v1], facing local +z. */
function quad(w: number, h: number, uv: [number, number, number, number], x: number, y: number, z: number, yaw = 0) {
  const g = new THREE.PlaneGeometry(w, h);
  const a = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i) ? uv[2] : uv[0], a.getY(i) ? uv[3] : uv[1]);
  return g.rotateY(yaw).translate(x, y, z);
}

// ---------------------------------------------------------------- text atlas (1024 × 1024)
// Rows: arch (0–256), stall banners 2 × 3 of 512 × 192 (256–832), standees 6 × 80 × 192 (832–1024, x 0–480),
// demo screens 4 × 128 × 77 (x 480–992, y 832–909), stall icons 6 × 88 × 88 (x 484–1024, y 922–1010).
const ATLAS = 1024;
const cell = (x: number, y: number, w: number, h: number): [number, number, number, number] =>
  [x / ATLAS, 1 - (y + h) / ATLAS, (x + w) / ATLAS, 1 - y / ATLAS];
const R = {
  arch: [0, 0, 1024, 256],
  banner: (i: number) => [(i % 2) * 512, 256 + Math.floor(i / 2) * 192, 512, 192],
  standee: (i: number) => [i * 80, 832, 80, 192],
  screen: (i: number) => [480 + i * 128, 832, 128, 77],
  icon: (i: number) => [484 + i * 90, 922, 88, 88],
} as const;
const UV = (r: readonly number[]) => cell(r[0], r[1], r[2], r[3]);
const SANS = '"DM Sans", system-ui, sans-serif';
const EMOJI = 'system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif';

function drawStatic(g: CanvasRenderingContext2D) {
  g.textAlign = 'center'; g.textBaseline = 'middle';
  // arch: dark "terminal" panel with a blue glow
  const grad = g.createLinearGradient(0, 0, ATLAS, 0);
  grad.addColorStop(0, '#0b1d3a'); grad.addColorStop(0.5, '#123a6e'); grad.addColorStop(1, '#0b1d3a');
  g.fillStyle = grad; g.fillRect(0, 0, ATLAS, 256);
  g.fillStyle = '#4dabf7'; g.fillRect(0, 0, ATLAS, 10); g.fillRect(0, 246, ATLAS, 10);
  g.font = `600 34px ui-monospace, Menlo, monospace`; g.fillStyle = '#4dabf788';
  g.fillText('</>', 90, 128); g.fillText('{ }', 934, 128);
  g.fillStyle = '#fff'; g.font = `900 132px ${SANS}`; g.fillText(TEXT.arch, 512, 108);
  g.fillStyle = '#74c0fc'; g.font = `700 44px ${SANS}`; g.fillText(TEXT.archSub, 512, 206);

  STALLS_TEXT.forEach((s, i) => {
    // back banner
    const [bx, by, bw, bh] = R.banner(i);
    g.fillStyle = s.color; g.fillRect(bx, by, bw, bh);
    g.fillStyle = '#ffffff22'; g.fillRect(bx, by + bh - 50, bw, 50);
    g.font = `96px ${EMOJI}`; g.fillText(s.icon, bx + 70, by + 72);
    g.textAlign = 'left'; g.fillStyle = '#fff';
    g.font = `800 ${s.club.length > 18 ? 34 : 42}px ${SANS}`; g.fillText(s.club, bx + 130, by + 72, bw - 150);
    g.textAlign = 'center'; g.font = `800 30px ${SANS}`; g.fillText(s.tag, bx + bw / 2, by + bh - 25, bw - 30);
    // standee: tall strip with the icon, the fest name and the club's short name
    const [sx, sy, sw, sh] = R.standee(i);
    g.fillStyle = '#f8f9fa'; g.fillRect(sx, sy, sw, sh);
    g.fillStyle = s.color; g.fillRect(sx, sy, sw, 40); g.fillRect(sx, sy + sh - 22, sw, 22);
    g.fillStyle = '#fff'; g.font = `800 20px ${SANS}`; g.fillText('i.FEST', sx + sw / 2, sy + 21, sw - 6);
    g.font = `52px ${EMOJI}`; g.fillText(s.icon, sx + sw / 2, sy + 90);
    g.fillStyle = s.color; g.font = `800 15px ${SANS}`;
    const words = s.club.split(' ');
    words.slice(0, 3).forEach((w, k) => g.fillText(w.toUpperCase(), sx + sw / 2, sy + 132 + k * 17, sw - 6));
  });

  // demo screens: code, stickers, robot track, VR
  const scr = (i: number, draw: (x: number, y: number, w: number, h: number) => void) => {
    const [x, y, w, h] = R.screen(i);
    g.fillStyle = '#0d1117'; g.fillRect(x, y, w, h);
    draw(x, y, w, h);
    g.strokeStyle = '#000'; g.lineWidth = 4; g.strokeRect(x + 2, y + 2, w - 4, h - 4);
  };
  scr(0, (x, y) => {
    const cols = ['#ff7b72', '#79c0ff', '#d2a8ff', '#7ee787', '#ffa657', '#79c0ff', '#e6edf3'];
    for (let k = 0; k < 7; k++) { g.fillStyle = cols[k]; g.fillRect(x + 10 + (k % 3) * 8, y + 8 + k * 9, 30 + ((k * 37) % 70), 5); }
  });
  scr(1, (x, y, w, h) => {
    const cs = ['#4285f4', '#ea4335', '#fbbc05', '#34a853'];
    cs.forEach((c, k) => { g.fillStyle = c; g.beginPath(); g.arc(x + 22 + k * 28, y + h / 2, 11, 0, Math.PI * 2); g.fill(); });
    g.fillStyle = '#e6edf3'; g.font = `700 12px ${SANS}`; g.fillText('build · ship · repeat', x + w / 2, y + h - 12);
  });
  scr(2, (x, y, w, h) => {
    g.strokeStyle = '#e6edf3'; g.lineWidth = 5; g.beginPath();
    g.moveTo(x + 12, y + h - 18); g.bezierCurveTo(x + 40, y + 6, x + 80, y + h, x + w - 12, y + 18); g.stroke();
    g.fillStyle = '#7ee787'; g.fillRect(x + 56, y + 30, 14, 10);
  });
  scr(3, (x, y, w, h) => {
    const gg = g.createLinearGradient(x, y, x + w, y + h);
    gg.addColorStop(0, '#5f3dc4'); gg.addColorStop(1, '#1c7ed6');
    g.fillStyle = gg; g.fillRect(x + 4, y + 4, w - 8, h - 8);
    g.fillStyle = '#fff'; g.font = `800 22px ${SANS}`; g.fillText('DEMO', x + w / 2, y + h / 2);
  });
}

function drawIcon(g: CanvasRenderingContext2D, i: number, visited: boolean) {
  const [x, y, w, h] = R.icon(i), s = STALLS_TEXT[i];
  g.clearRect(x - 1, y - 1, w + 2, h + 2);
  const cx = x + w / 2, cy = y + h / 2;
  g.beginPath(); g.arc(cx, cy, w / 2 - 3, 0, Math.PI * 2);
  g.fillStyle = visited ? '#2f9e44' : '#ffffffee'; g.fill();
  g.lineWidth = 5; g.strokeStyle = visited ? '#ffffff' : s.color; g.stroke();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  if (visited) { g.fillStyle = '#fff'; g.font = `900 50px ${SANS}`; g.fillText('✓', cx, cy + 2); }
  else { g.font = `48px ${EMOJI}`; g.fillText(s.icon, cx, cy + 3); }
}

// ---------------------------------------------------------------- progress
function readVisited(): Set<string> {
  if (FLAG === 'reset') { localStorage.removeItem(KEY); return new Set(); }
  try { return new Set((JSON.parse(localStorage.getItem(KEY) || '[]') as string[]).filter((id) => STALLS_TEXT.some((s) => s.id === id))); }
  catch { return new Set(); }
}
const writeVisited = (v: Set<string>) => { try { localStorage.setItem(KEY, JSON.stringify([...v])); } catch { /* private mode */ } };

type Quest = (typeof QUESTS)[number];
/** The bus has no `off`, so one module-level hook forwards to whichever stage is live. */
let onQuest: ((id: string, done: boolean) => void) | null = null;
let hooked = false;

// ---------------------------------------------------------------- build
export function build(ctx: EventContext): EventStage {
  const solid: THREE.BufferGeometry[] = [], fabric: THREE.BufferGeometry[] = [], text: THREE.BufferGeometry[] = [];
  const front: Vec2[] = [];
  let robotBase = new THREE.Vector3(), robotDir = new THREE.Vector3();

  SPOTS.forEach((sp, i) => {
    const s = STALLS_TEXT[i];
    const yaw = Math.atan2(sp.face[0], sp.face[1]); // local +z → face, local +x → (fz, -fx)
    const put = (g: THREE.BufferGeometry) => g.rotateY(yaw).translate(sp.at[0], 0, sp.at[1]);
    const hw = SW / 2, hd = SD / 2;
    // frame: four poles, taller at the front so the canopy slopes back
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) solid.push(put(paint(pole(0.045, sz > 0 ? 2.55 : 2.3, sx * (hw - 0.05), sz * (hd - 0.05)), COL.pole)));
    // canopy: one sloped panel plus a front valance, in the club colour
    fabric.push(put(paint(new THREE.BoxGeometry(SW + 0.3, 0.05, SD + 0.35).rotateX(Math.atan2(0.25, SD)).translate(0, 2.47, 0.05), s.color)));
    fabric.push(put(paint(new THREE.PlaneGeometry(SW + 0.3, 0.32).translate(0, 2.42, hd + 0.22), s.color)));
    // back banner (both the cloth and its printed face)
    solid.push(put(paint(box(SW - 0.2, 1.25, 0.04, 0, 1.72, -hd + 0.06), COL.dark)));
    text.push(put(quad(SW - 0.3, (SW - 0.3) * (192 / 512), UV(R.banner(i)), 0, 1.72, -hd + 0.09)));
    // counter with a skirt in the club colour
    solid.push(put(paint(box(SW - 0.5, 0.06, 0.7, 0, 0.92, 0.55), COL.counter)));
    for (const sx of [-1, 1]) solid.push(put(paint(box(0.05, 0.9, 0.6, sx * (hw - 0.35), 0.45, 0.55), COL.leg)));
    fabric.push(put(paint(new THREE.PlaneGeometry(SW - 0.45, 0.82).translate(0, 0.47, 0.91), s.color)));
    // demo monitor on the counter, facing the path
    solid.push(put(paint(box(0.06, 0.3, 0.06, -0.7, 1.1, 0.4), COL.dark)), put(paint(box(0.78, 0.48, 0.05, -0.7, 1.42, 0.4), COL.dark)));
    text.push(put(quad(0.72, 0.43, UV(R.screen(sp.screen)), -0.7, 1.42, 0.43)));
    // laptops on the other half of the counter (lids open towards the presenter)
    for (const lx of [0.25, 0.85]) {
      solid.push(put(paint(box(0.34, 0.02, 0.24, lx, 0.96, 0.6), '#8d939b')));
      solid.push(put(paint(new THREE.BoxGeometry(0.34, 0.23, 0.015).rotateX(0.25).translate(lx, 1.08, 0.75), '#8d939b')));
    }
    // roll-up standee beside the stall
    if (sp.standee) {
      const sx = sp.standee * (hw + 0.45);
      solid.push(put(paint(box(0.7, 0.08, 0.25, sx, 0.04, hd - 0.2), COL.dark)), put(paint(box(0.68, 1.75, 0.03, sx, 0.95, hd - 0.22), '#f8f9fa')));
      text.push(put(quad(0.66, 1.58, UV(R.standee(i)), sx, 0.95, hd - 0.2)));
    }
    // floating icon over the canopy: two crossed quads so it reads from any side
    text.push(put(quad(0.9, 0.9, UV(R.icon(i)), 0, 3.25, 0)), put(quad(0.9, 0.9, UV(R.icon(i)), 0, 3.25, 0, Math.PI)));
    text.push(put(quad(0.9, 0.9, UV(R.icon(i)), 0, 3.25, 0, Math.PI / 2)), put(quad(0.9, 0.9, UV(R.icon(i)), 0, 3.25, 0, -Math.PI / 2)));
    front.push([sp.at[0] + sp.face[0] * (hd + 1.2), sp.at[1] + sp.face[1] * (hd + 1.2)]);
    if (sp.robot) {
      const rx = Math.cos(yaw), rz = -Math.sin(yaw); // local +x in world
      robotBase = new THREE.Vector3(sp.at[0] + sp.face[0] * 0.55 + rx * 0.55, 0.99, sp.at[1] + sp.face[1] * 0.55 + rz * 0.55);
      robotDir = new THREE.Vector3(rx, 0, rz);
    }
  });

  // arches over the footway, readable from both ends
  for (const a of ARCHES) {
    const [dx, dz] = a.dir, nx = -dz, nz = dx;
    const yaw = Math.atan2(dx, dz);
    for (const s of [-1, 1]) solid.push(paint(pole(0.1, 4.7, a.at[0] + nx * s * ARCH_HALF, a.at[1] + nz * s * ARCH_HALF), COL.truss));
    solid.push(paint(new THREE.BoxGeometry(ARCH_HALF * 2 + 0.3, 0.14, 0.14).rotateY(yaw + Math.PI / 2).translate(a.at[0], 4.65, a.at[1]), COL.truss));
    text.push(quad(4.0, 1.0, UV(R.arch), a.at[0] + dx * 0.03, 4.05, a.at[1] + dz * 0.03, yaw));
    text.push(quad(4.0, 1.0, UV(R.arch), a.at[0] - dx * 0.03, 4.05, a.at[1] - dz * 0.03, yaw + Math.PI));
  }

  // ---- the shared Ground stage, i.Fest decoration (a talk set)
  const groundRing = ctx.places.get('ground')?.ring;
  const pose = groundRing ? groundStage(groundRing) : null;
  // Tech demo stalls next to the talk stage: the shared Ground stalls on the west touchline, i.Fest theme (+3 draw calls).
  const stalls = groundRing ? groundStalls(ctx.scene, groundRing, STALL_THEMES.ifest) : null;
  if (pose) {
    const H = STAGE.deck, D = STAGE.depth;
    const toW = (g: THREE.BufferGeometry) => g.rotateY(pose.yaw).translate(pose.x, 0, pose.z);
    for (const g of stageShell({ carpet: '#1b3a6b', skirt: '#0e1626', trim: '#4dabf7', truss: COL.truss })) {
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2)); // match paint()
      solid.push(toW(g));
    }
    solid.push(toW(paint(box(0.7, 1.1, 0.5, 5.2, H + 0.55, 1.6), '#1c7ed6')), toW(paint(box(0.8, 0.06, 0.6, 5.2, H + 1.13, 1.6), COL.dark)));
    solid.push(toW(paint(box(0.34, 0.02, 0.24, 5.2, H + 1.17, 1.55), '#8d939b')));
    for (const sx of [-1, 1]) {
      solid.push(toW(paint(box(0.75, 0.45, 0.7, sx * 1.4, H + 0.22, 0.4), '#f8f9fa')), toW(paint(box(0.75, 0.6, 0.15, sx * 1.4, H + 0.7, 0.05), '#f8f9fa')));
    }
    solid.push(toW(paint(new THREE.CylinderGeometry(0.4, 0.4, 0.4, 14).translate(0, H + 0.2, 0.6), COL.dark)));
    void D;
  }

  // ---- meshes
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = ATLAS;
  const g2 = canvas.getContext('2d')!;
  drawStatic(g2);
  const visited = readVisited();
  STALLS_TEXT.forEach((s, i) => drawIcon(g2, i, visited.has(s.id)));
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const solidMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const fabricMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const textMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.05, toneMapped: false });
  const robotMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const solidMesh = new THREE.Mesh(mergeGeometries(solid), solidMat);
  const fabricMesh = new THREE.Mesh(mergeGeometries(fabric), fabricMat);
  const textMesh = new THREE.Mesh(mergeGeometries(text), textMat);
  const robotGeo = mergeGeometries([
    paint(box(0.16, 0.06, 0.12, 0, 0.05, 0), '#e03131'),
    paint(box(0.06, 0.04, 0.08, -0.03, 0.1, 0), '#212529'),
    ...[-1, 1].map((s) => paint(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 8).rotateX(Math.PI / 2).translate(0.04, 0.03, s * 0.07), '#212529')),
  ]);
  const robot = new THREE.Mesh(robotGeo, robotMat);
  robot.visible = robotDir.lengthSq() > 0;
  solidMesh.castShadow = fabricMesh.castShadow = true;
  for (const g of [...solid, ...fabric, ...text]) g.dispose();
  const group = new THREE.Group();
  group.name = 'event-ifest';
  group.add(solidMesh, fabricMesh, textMesh, robot);
  const stageScreen = pose ? stageScreenMesh() : null;
  if (pose && stageScreen) {
    stageScreen.rotation.y = pose.yaw;
    stageScreen.position.set(pose.x, 0, pose.z);
    group.add(stageScreen);
  }
  ctx.scene.add(group);

  ctx.setCrowd(CROWD, 5, ctx.def.crowd.share);

  // ---- stalls as places + the quest
  const ids = STALLS_TEXT.map((s) => `ifest-${s.id}`);
  STALLS_TEXT.forEach((s, i) => ctx.places.addPoint(ids[i], `${s.club} stall`, front[i], VISIT_R));
  // Line the local progress up with the saved quest step (a wiped save starts the crawl over).
  const st = load().quests[QUEST_ID];
  if (!st || (!st.done && st.step === 0)) visited.clear();
  else if (st.done) STALLS_TEXT.forEach((s) => visited.add(s.id));
  writeVisited(visited);
  STALLS_TEXT.forEach((s, i) => drawIcon(g2, i, visited.has(s.id)));
  tex.needsUpdate = true;

  // Step text names where the remaining stalls are (the Lab end is ~150 m from CEP and easy to miss).
  const left = (end?: 'cep' | 'lab') => STALLS_TEXT.filter((s, i) => !visited.has(s.id) && (!end || END(i) === end)).length;
  const whereLeft = () => {
    const c = left('cep'), l = left('lab');
    return c && l ? TEXT.where.both : l ? TEXT.where.lab : TEXT.where.cep;
  };
  const refreshSteps = () => {
    TEXT.quest.steps.forEach((_, k) => { TEXT.quest.steps[k] = `Visit the i.Fest stalls (${k}/${STALLS_TEXT.length}) · ${whereLeft()}`; });
  };
  refreshSteps();

  const remaining = () => {
    const r = ids.filter((_, i) => !visited.has(STALLS_TEXT[i].id));
    return r.length ? r : ids; // never leave a step with no target (out-of-sync progress)
  };
  const quest: Quest = {
    id: QUEST_ID, text: TEXT.quest, reward: { xp: 100, rupees: 40 },
    steps: STALLS_TEXT.map(() => ({ kind: 'arrive' as const, targets: remaining })),
  } as Quest;
  if (!QUESTS.some((x) => x.id === QUEST_ID)) QUESTS.splice(Math.min(1, QUESTS.length), 0, quest); // tracked by default after first-day

  // Revisiting a done stall (or one after the crawl is over) just gets a short line, once per stall per load.
  const nagged = new Set<number>();
  let inside = -1;
  // Quests advance a step on arrival; which stall it was is settled in update() with the current position, so the
  // stall is always ticked off before the quests check again (whichever runs first in a frame).
  let pending = 0, finished = false;
  const markNearest = (px: number, pz: number) => {
    let best = -1, bd = Infinity;
    front.forEach((p, i) => {
      if (visited.has(STALLS_TEXT[i].id)) return;
      const d = Math.hypot(p[0] - px, p[1] - pz);
      if (d < bd) { bd = d; best = i; }
    });
    if (best < 0) return;
    const s = STALLS_TEXT[best];
    visited.add(s.id);
    nagged.add(best);
    writeVisited(visited);
    drawIcon(g2, best, true);
    tex.needsUpdate = true;
    refreshSteps();
    ctx.toast(s.line, s.icon);
    const end = END(best), other = end === 'cep' ? 'lab' : 'cep';
    if (!left(end) && left(other)) ctx.toast(TEXT.nextEnd(left(other), TEXT.where[other]), '📍');
  };
  onQuest = (id, done) => {
    if (id !== QUEST_ID) return;
    pending++;
    if (done) finished = true;
  };
  if (!hooked) {
    hooked = true;
    ctx.bus.on('questStep', ({ id }) => onQuest?.(id, false));
    ctx.bus.on('questDone', ({ id }) => onQuest?.(id, true));
  }

  if ((FLAG === 'cep' || FLAG === 'lab') && import.meta.env.DEV) {
    const v = (window as unknown as { __verse?: { player?: { x: number; z: number; heading: number } } }).__verse;
    const [x, z, heading] = FLAG === 'cep' ? [-60.2, 19, -Math.PI / 2 - 0.35] : [-51.2, 153, 0.15];
    if (v?.player) Object.assign(v.player, { x, z, heading });
  }

  return {
    update(_dt, time, player) {
      stalls?.update(ctx.night());
      for (; pending > 0; pending--) markNearest(player.x, player.z);
      if (finished) { finished = false; ctx.toast(TEXT.done, '💻'); }
      if (robot.visible) {
        const t = Math.sin(time * 0.9) * 0.4;
        robot.position.copy(robotBase).addScaledVector(robotDir, t);
        robot.rotation.y = Math.atan2(robotDir.x, robotDir.z) - Math.PI / 2 + (Math.cos(time * 0.9) < 0 ? Math.PI : 0);
      }
      // cheap: only the six front spots, and only a toast on entering one you've already done
      let now = -1;
      for (let i = 0; i < front.length; i++) if (Math.abs(front[i][0] - player.x) < VISIT_R && Math.abs(front[i][1] - player.z) < VISIT_R) { now = i; break; }
      if (now !== inside) {
        inside = now;
        if (now >= 0 && visited.has(STALLS_TEXT[now].id) && !nagged.has(now)) { nagged.add(now); ctx.toast(TEXT.again, STALLS_TEXT[now].icon); }
      }
    },
    dispose() {
      ctx.scene.remove(group);
      stalls?.dispose();
      for (const m of [solidMesh, fabricMesh, textMesh, robot]) m.geometry.dispose();
      for (const m of [solidMat, fabricMat, textMat, robotMat]) m.dispose();
      tex.dispose();
      if (stageScreen) { stageScreen.geometry.dispose(); (stageScreen.material as THREE.MeshBasicMaterial).map?.dispose(); (stageScreen.material as THREE.MeshBasicMaterial).dispose(); }
      for (const id of ids) ctx.places.all.delete(id);
      const i = QUESTS.indexOf(quest);
      if (i >= 0) QUESTS.splice(i, 1);
      onQuest = null;
    },
  };
}

// ---------------------------------------------------------------- Ground stage screen + banner (1 draw call)
// The talk name is real: "i.Fest '25 – Open Box with Jay Vasavada" (https://events.vtools.ieee.org/m/523078).
const STAGE_TEXT = { title: 'i.FEST', sub: 'THE TECH FEST OF DA-IICT', talk: "OPEN BOX · JAY VASAVADA (i.Fest '25)", banner: 'i.FEST  ·  TALKS  ·  DEMOS  ·  HACKOUT' };
function stageScreenMesh(): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 512;
  const g = c.getContext('2d')!;
  // screen: 1024 × 400
  const grd = g.createLinearGradient(0, 0, 1024, 400);
  grd.addColorStop(0, '#0b1a3a'); grd.addColorStop(1, '#122b5c');
  g.fillStyle = grd; g.fillRect(0, 0, 1024, 400);
  g.strokeStyle = 'rgba(77,171,247,0.35)'; g.lineWidth = 2;
  for (let i = 0; i < 14; i++) { g.beginPath(); g.moveTo(0, 30 + i * 26); g.lineTo(140 + (i % 4) * 40, 30 + i * 26); g.lineTo(170 + (i % 4) * 40, 50 + i * 26); g.stroke(); } // circuit traces
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '900 150px system-ui, sans-serif'; g.fillText(STAGE_TEXT.title, 560, 150);
  g.font = '700 34px system-ui, sans-serif'; g.fillStyle = '#74c0fc'; g.fillText(STAGE_TEXT.sub, 560, 255);
  g.font = '600 30px system-ui, sans-serif'; g.fillStyle = '#e7f5ff'; g.fillText(STAGE_TEXT.talk, 560, 330);
  // banner: 1024 × 96 at y 416
  g.fillStyle = '#1c7ed6'; g.fillRect(0, 416, 1024, 96);
  g.fillStyle = '#fff'; g.font = '900 50px system-ui, sans-serif'; g.fillText(STAGE_TEXT.banner, 512, 466, 990);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const part = (w: number, h: number, v0: number, v1: number, x: number, y: number, z: number) => {
    const p = new THREE.PlaneGeometry(w, h), uv = p.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - (v0 + (1 - uv.getY(i)) * (v1 - v0)) / 512);
    return p.translate(x, y, z);
  };
  const geo = mergeGeometries([
    part(8, 8 * (400 / 1024), 0, 400, 0, STAGE.deck + 3.1, -STAGE.depth / 2 + 0.2),
    part(12, 12 * (96 / 1024), 416, 512, 0, STAGE.barY - 0.75, STAGE.barZ + 0.2),
  ])!;
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
}
