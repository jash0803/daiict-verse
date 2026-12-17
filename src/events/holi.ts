/**
 * Holi (Dhuleti): colours on the Ground, a morning event. Loaded by the events engine (src/systems/events.ts) only
 * while the `holi` event is live.
 *
 * Reference photos: refs/events/holi/web/. No DA-IICT Holi photos are online, so these are the closest campus
 * analogue (IIIT Hyderabad's Holi on its football ground, 2024–25). NEEDS PHOTOS from the owner. They show a crowd
 * packed on a dusty football ground in mid-morning sun, tall clouds of gulaal (yellow, orange, pink, green) shot up
 * above the heads, white and light tees stained pink and green, faces smeared with colour, a dhol going, a live DJ,
 * and a pink-and-yellow "Holi Hai!" poster with a pichkari and a bowl of gulaal. Thandai and samosas were served.
 *
 * Builds, around the shared Ground stage (src/events/shared/ground-stage.ts: south goal, facing north):
 *  - the stage as a DJ deck in Holi colours: pink carpet, a "HOLI HAI!" backdrop in the poster's style, a "RANG BARSE"
 *    banner on the front bar, the DJ console, and pastel bunting from the truss out to poles in the field,
 *  - two dhol-walas in front of the stage,
 *  - a gulaal table (steel parats heaped with colour, sacks) on the stage's west side and a thandai + samosa counter on
 *    the east side,
 *  - a rain-dance pipe on poles with falling water and blue water drums with pichkaris (UNVERIFIED: no photo shows
 *    water at a campus Holi yet),
 *  - an instanced crowd of revellers jumping with one arm up, tees and faces tinted with gulaal (the NPC students
 *    gather round them),
 *  - soft, dusty colour splotches on the ground under the crowd,
 *  - gulaal clouds: soft instanced puffs that burst up from the crowd, grow, drift and fade,
 *  - **Gulaal udao** (G key or tap): throw a cloud of colour. Students within a few metres get coloured (shirt, arms,
 *    face), and so does your own shirt. Your shirt stays coloured for the rest of the (IST) day whenever Holi is live.
 *    The crowd also colours itself slowly over time.
 *
 * Budget: 6 draw calls (solid, text atlas, ground splotches, gulaal puffs, water drops, revellers). Puffs and drops update only
 * while the player is within ~160 m. Nothing is built when Holi isn't live (the engine lazy-loads this module).
 *
 * Flags: `?holi=throw` throws a few colours on its own after load (screenshots); `?holi=stained` colours the whole
 * crowd straight away.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pick } from '../content/lines';
import type { EventContext, EventStage } from '../systems/events';
import { istDay } from '../systems/save';
import type { Vec2 } from '../world/geo';
import { STAGE, groundStage, stageShell } from './shared/ground-stage';

// ---------------------------------------------------------------- text (Hinglish/Gujarati, same tone as lines.ts)
const TEXT = {
  banner: 'HOLI HAI!',
  bannerSub: 'BURA NA MANO · DA-IICT',
  bar: 'RANG BARSE',
  signs: ['GULAAL · ORGANIC', 'THANDAI · SAMOSA', 'RAIN DANCE', 'NO EGGS · NO PAINT'],
  prompt: 'Gulaal udao',
  first: 'Pehla rang! Ab white shirt ka koi bharosa nahi.',
  throws: [
    'Bura na mano, Holi hai!',
    'Seedha chehre pe! Sorry not sorry.',
    'Peela, gulabi, hara… sab ek saath.',
    'Rang barse! Bhiga re chunar wali.',
    'Ye rang teen din nahi jayega, bhai.',
    'Kem cho? Rang lagavi daun?',
  ],
  nobody: 'Hawa mein gulaal. Koi paas toh aao!',
  stained: 'Tera shirt ab officially Holi edition hai.',
  xpReason: 'Holi',
};

const COL = {
  carpet: '#d6336c', skirt: '#2b1830', trim: '#ffd43b', truss: '#c9ccd2',
  table: '#ece3d0', steel: '#c4c8cc', sack: '#d9c9a3', drum: '#1f6fd1', drumLid: '#174f99',
  pipe: '#9aa1a8', pole: '#7a5a3a', kurta: '#f4f1ea', pants: '#e9e4d8', dhol: '#a0522d', skin: '#b07a52',
  pagdi: '#e8590c', console: '#16161a', laptop: '#8c9096', matka: '#b5652e', leg: '#8e939a',
};
/** Gulaal colours from the photos: the yellow and orange columns, magenta-pink faces, green and blue. */
const GULAAL = ['#ffd43b', '#ff8a1f', '#e8368f', '#2fb84a', '#3b7ddd', '#c03fd6', '#ff4d6d'];
const PASTEL = ['#ffd6e7', '#fff1a8', '#c3f0ca', '#c5e3ff', '#e5d4ff', '#ffd8b5'];

const params = new URLSearchParams(location.search);
const DEBUG = params.get('holi');
const STAIN_KEY = 'daiict-verse:holi-stain';
const DAY_KEY = 'daiict-verse:holi-day';

// Where things stand, in shared-stage space (+z = north towards the crowd, +x = world west, deck front at z = 3.5).
const CROWD_Z = 17;      // crowd centre, metres in front of the deck centre
const CROWD_R = 13;
const THROW_R = 4.5;     // students within this of a throw get coloured
const NEAR_M = 160;      // animate puffs and drops only within this of the crowd

// ---------------------------------------------------------------- geometry helpers (same approach as youth-run.ts)
const _c = new THREE.Color(), _tint0 = new THREE.Color();
function paint(g: THREE.BufferGeometry, color: string): THREE.BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g;
  if (ng !== g) g.dispose();
  for (const k of Object.keys(ng.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') ng.deleteAttribute(k);
  if (!ng.getAttribute('uv')) ng.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(ng.getAttribute('position').count * 2), 2));
  _c.set(color);
  const n = ng.getAttribute('position').count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b; }
  ng.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return ng;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const cyl = (r0: number, r1: number, h: number, x: number, y: number, z: number, seg = 10) =>
  new THREE.CylinderGeometry(r0, r1, h, seg).translate(x, y + h / 2, z);
/** Quad from atlas cell uv = [u0, v0, u1, v1], centred at (x, y, z), facing local +z (stage space). */
function quad(w: number, h: number, uv: [number, number, number, number], x: number, y: number, z: number, yaw = 0) {
  const g = new THREE.PlaneGeometry(w, h);
  const a = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i) ? uv[2] : uv[0], a.getY(i) ? uv[3] : uv[1]);
  return g.rotateY(yaw).translate(x, y, z);
}
/** A flat triangle pennant hanging from (x, y, z), facing local +z after `yaw`. */
function pennant(x: number, y: number, z: number, yaw: number, color: string) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.2, 0, 0, 0.2, 0, 0, 0, -0.42, 0], 3));
  g.computeVertexNormals();
  return paint(g.rotateY(yaw).translate(x, y, z), color);
}

// ---------------------------------------------------------------- text atlas (1024 × 1024)
const ATLAS = 1024;
const cell = (x: number, y: number, w: number, h: number): [number, number, number, number] =>
  [x / ATLAS, 1 - (y + h) / ATLAS, (x + w) / ATLAS, 1 - y / ATLAS];
const UV = {
  banner: cell(0, 0, 1024, 384),
  bar: cell(0, 384, 1024, 128),
  sign: (i: number) => cell((i % 4) * 256, 512, 256, 128),
};
const FONT = '"DM Sans", system-ui, sans-serif';

function splash(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, seed: number) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  g.fillStyle = color;
  g.beginPath();
  for (let k = 0; k <= 24; k++) {
    const a = (k / 24) * Math.PI * 2, rr = r * (0.7 + rnd() * 0.5);
    if (k === 0) g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); else g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.fill();
  for (let k = 0; k < 7; k++) {
    const a = rnd() * Math.PI * 2, d = r * (1.2 + rnd() * 0.7);
    g.beginPath(); g.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, r * (0.08 + rnd() * 0.12), 0, Math.PI * 2); g.fill();
  }
}

function drawAtlas(g: CanvasRenderingContext2D) {
  g.textAlign = 'center'; g.textBaseline = 'middle';
  // backdrop: the poster's pink field, a yellow scalloped badge and purple lettering, with gulaal splashes
  const grad = g.createLinearGradient(0, 0, 0, 384);
  grad.addColorStop(0, '#f783ac'); grad.addColorStop(1, '#e64980');
  g.fillStyle = grad; g.fillRect(0, 0, ATLAS, 384);
  splash(g, 90, 300, 70, '#ffd43b', 3); splash(g, 950, 90, 60, '#2fb84a', 7); splash(g, 900, 320, 50, '#3b7ddd', 11);
  splash(g, 120, 70, 45, '#ff8a1f', 17); splash(g, 760, 340, 30, '#ffffff', 23);
  g.fillStyle = '#fff3bf';
  g.beginPath();
  for (let k = 0; k <= 64; k++) {
    const a = (k / 64) * Math.PI * 2, rr = 1 + Math.sin(a * 16) * 0.05;
    const x = 512 + Math.cos(a) * 330 * rr, y = 185 + Math.sin(a) * 150 * rr;
    if (k === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.fill();
  g.fillStyle = '#6a1b9a'; g.font = `900 150px ${FONT}`; g.fillText(TEXT.banner, 512, 165);
  g.fillStyle = '#862e9c'; g.font = `800 40px ${FONT}`; g.fillText(TEXT.bannerSub, 512, 268);
  // bunting dots along the top, as on the poster
  PASTEL.forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.moveTo(240 + i * 100, 0); g.lineTo(300 + i * 100, 0); g.lineTo(270 + i * 100, 44); g.fill(); });
  // front-bar banner
  const y = 384;
  const g2 = g.createLinearGradient(0, 0, ATLAS, 0);
  GULAAL.forEach((c, i) => g2.addColorStop(i / (GULAAL.length - 1), c));
  g.fillStyle = g2; g.fillRect(0, y, ATLAS, 128);
  g.fillStyle = 'rgba(255,255,255,0.92)'; g.fillRect(180, y + 14, 664, 100);
  g.fillStyle = '#c2255c'; g.font = `900 78px ${FONT}`; g.fillText(TEXT.bar, 512, y + 66);
  // signs
  TEXT.signs.forEach((t, i) => {
    const x = i * 256, c = ['#e8368f', '#f08c00', '#1f6fd1', '#495057'][i];
    g.fillStyle = '#fffdf6'; g.fillRect(x, 512, 256, 128);
    g.fillStyle = c; g.fillRect(x, 512, 256, 18); g.fillRect(x, 622, 256, 18);
    g.font = `800 34px ${FONT}`; g.fillText(t, x + 128, 578, 236);
  });
}

// ---------------------------------------------------------------- gulaal puffs (soft spheres, faded per instance)
const PUFF_VERT = /* glsl */ `
attribute float aFade;
varying float vFade;
varying vec3 vCol;
varying vec3 vN;
varying vec3 vV;
void main() {
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
  vV = normalize(cameraPosition - wp.xyz);
  vCol = instanceColor;
  vFade = aFade;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const PUFF_FRAG = /* glsl */ `
varying float vFade;
varying vec3 vCol;
varying vec3 vN;
varying vec3 vV;
void main() {
  float rim = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
  float a = vFade * pow(rim, 1.4) * 0.85;
  if (a < 0.01) discard;
  vec3 c = vCol * (0.82 + 0.28 * clamp(vN.y, 0.0, 1.0));
  gl_FragColor = linearToOutputTexel(vec4(c, a));
}`;

interface Puff { alive: boolean; x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; r0: number; r1: number }

// ---------------------------------------------------------------- the people meshes (src/npc/people.ts), found by name
const TINT_PARTS = ['torso', 'armL', 'armR', 'head'] as const;
interface Crowd { parts: THREE.InstancedMesh[]; saved: Float32Array[]; count: number }
function findCrowd(scene: THREE.Object3D): Crowd | null {
  let root = scene;
  while (root.parent) root = root.parent;
  const group = root.getObjectByName('people');
  if (!group) return null;
  const parts = TINT_PARTS.map((n) => group.getObjectByName(n)).filter((o): o is THREE.InstancedMesh => o instanceof THREE.InstancedMesh && !!o.instanceColor);
  if (parts.length !== TINT_PARTS.length) return null;
  return { parts, saved: parts.map((m) => (m.instanceColor!.array as Float32Array).slice()), count: parts[0].count };
}

/** The player's shirt material: the chest box of src/player/character.ts (0.5 × 0.56 × 0.28), a direct child tree of the scene. */
function findShirt(scene: THREE.Object3D): THREE.MeshLambertMaterial | null {
  let root = scene;
  while (root.parent) root = root.parent;
  let found: THREE.MeshLambertMaterial | null = null;
  for (const top of root.children) {
    if (found || top.name === 'people' || top.name === 'events') continue;
    top.traverse((o) => {
      if (found || !(o instanceof THREE.Mesh) || !(o.geometry instanceof THREE.BoxGeometry)) return;
      const p = o.geometry.parameters;
      if (p.width === 0.5 && p.height === 0.56 && p.depth === 0.28 && o.material instanceof THREE.MeshLambertMaterial) found = o.material;
    });
  }
  return found;
}

// ---------------------------------------------------------------- build
export function build(ctx: EventContext): EventStage {
  const pose = ctx.place.ring ? groundStage(ctx.place.ring) : null;
  // Fallback with no Ground outline: a stage facing north at the event spot.
  const toWorld = pose ? pose.toWorld : (lx: number, lz: number): Vec2 => [ctx.spot[0] - lx, ctx.spot[1] - lz + CROWD_Z];
  const yaw = pose ? pose.yaw : Math.PI;
  const [ox, oz] = toWorld(0, 0);
  const crowdAt = toWorld(0, CROWD_Z);
  const lowTier = localStorage.getItem('daiict-verse:quality') === 'low';

  const solid: THREE.BufferGeometry[] = [], text: THREE.BufferGeometry[] = [];
  const H = STAGE.deck;

  // ---- stage: the shared shell as a DJ deck in Holi colours
  for (const g of stageShell({ carpet: COL.carpet, skirt: COL.skirt, trim: COL.trim, truss: COL.truss })) solid.push(g);
  // DJ console + laptop + a DJ in a white kurta with colour on it
  solid.push(paint(box(2.6, 1.0, 0.8, 0, H + 0.5, 0.6), COL.console));
  solid.push(paint(box(2.7, 0.06, 0.9, 0, H + 1.03, 0.6), '#2c2c33'));
  solid.push(paint(box(0.36, 0.02, 0.26, 0.5, H + 1.07, 0.65), COL.laptop));
  solid.push(paint(box(0.36, 0.24, 0.02, 0.5, H + 1.19, 0.52), COL.laptop));
  for (const x of [-0.7, -0.15]) solid.push(paint(cyl(0.16, 0.16, 0.03, x, H + 1.06, 0.6, 14), '#3a3a42'));
  solid.push(paint(box(0.4, 0.8, 0.26, 0, H + 0.4, -0.1), COL.pants));
  solid.push(paint(box(0.5, 0.62, 0.3, 0, H + 1.12, -0.1), COL.kurta));
  solid.push(paint(box(0.32, 0.3, 0.02, 0.06, H + 1.2, 0.06), '#e8368f')); // gulaal on the kurta
  solid.push(paint(new THREE.SphereGeometry(0.17, 10, 8).translate(0, H + 1.6, -0.1), '#c2557a'));
  // backdrop and front-bar banner
  text.push(quad(12, 4.5, UV.banner, 0, H + 3.0, -STAGE.depth / 2 + 0.2));
  text.push(quad(7.2, 0.9, UV.bar, 0, STAGE.barY - 0.6, STAGE.barZ + 0.2));
  // colour stains on the deck front skirt
  for (let i = 0; i < 9; i++) solid.push(paint(box(0.5 + (i % 3) * 0.3, 0.4 + ((i * 7) % 3) * 0.2, 0.02, -7 + i * 1.7, 0.5 + ((i * 5) % 4) * 0.2, STAGE.depth / 2 + 0.01), GULAAL[i % GULAAL.length]));

  // ---- pastel bunting: from the front truss corners out to poles in the field (poster 01)
  {
    const polesAt: [number, number][] = [[-15, 12], [15, 12], [-10, 26], [10, 26]];
    const tops: [number, number, number][] = [[STAGE.towerX, STAGE.trussH, STAGE.towerZ], [-STAGE.towerX, STAGE.trussH, STAGE.towerZ]];
    for (const [x, z] of polesAt) { solid.push(paint(cyl(0.07, 0.09, 5.2, x, 0, z, 6), COL.pole)); tops.push([x, 5.1, z]); }
    const strings: [number, number][] = [[0, 2], [1, 3], [2, 4], [3, 5], [4, 5]];
    let k = 0;
    for (const [a, b] of strings) {
      const A = tops[a], B = tops[b], len = Math.hypot(B[0] - A[0], B[2] - A[2]);
      const n = Math.max(6, Math.round(len / 0.7)), fy = Math.atan2(B[0] - A[0], B[2] - A[2]) + Math.PI / 2;
      for (let f = 0; f < n; f++) {
        const t = (f + 0.5) / n, sag = Math.sin(t * Math.PI) * 0.9;
        solid.push(pennant(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t - sag, A[2] + (B[2] - A[2]) * t, fy, PASTEL[k++ % PASTEL.length]));
      }
    }
  }

  // ---- dhol-walas in front of the stage (photo 05)
  for (const [x, z, turn] of [[-3.2, 6.4, 0.3], [3.0, 6.8, -0.4]] as const) {
    const parts: THREE.BufferGeometry[] = [
      paint(box(0.16, 0.86, 0.18, -0.11, 0.43, 0), COL.pants), paint(box(0.16, 0.86, 0.18, 0.11, 0.43, 0), COL.pants),
      paint(box(0.48, 0.66, 0.28, 0, 1.18, 0), COL.kurta),
      paint(box(0.3, 0.26, 0.02, -0.05, 1.25, 0.15), GULAAL[2]), paint(box(0.2, 0.2, 0.02, 0.12, 1.0, 0.15), GULAAL[3]),
      paint(new THREE.SphereGeometry(0.16, 10, 8).translate(0, 1.64, 0), COL.skin),
      paint(new THREE.SphereGeometry(0.17, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 1.7, 0), COL.pagdi),
      paint(box(0.1, 0.5, 0.1, -0.3, 1.2, 0.18), COL.kurta), paint(box(0.1, 0.5, 0.1, 0.3, 1.2, 0.18), COL.kurta),
      paint(new THREE.CylinderGeometry(0.24, 0.24, 0.6, 12).rotateZ(Math.PI / 2).translate(0, 1.0, 0.36), COL.dhol),
      paint(new THREE.CylinderGeometry(0.25, 0.25, 0.03, 12).rotateZ(Math.PI / 2).translate(-0.31, 1.0, 0.36), '#f1e3c6'),
      paint(new THREE.CylinderGeometry(0.25, 0.25, 0.03, 12).rotateZ(Math.PI / 2).translate(0.31, 1.0, 0.36), '#f1e3c6'),
    ];
    for (const p of parts) solid.push(p.rotateY(turn).translate(x, 0, z));
  }

  // ---- gulaal table (stage-space west: +x) and thandai counter (east: -x)
  {
    const tx = 13, tz = 7;
    solid.push(paint(box(3.2, 0.08, 1.0, tx, 0.76, tz), COL.table));
    for (const ex of [-1.5, 1.5]) for (const ez of [-0.42, 0.42]) solid.push(paint(box(0.06, 0.76, 0.06, tx + ex, 0.38, tz + ez), COL.leg));
    for (let i = 0; i < 5; i++) {
      const x = tx - 1.24 + i * 0.62;
      solid.push(paint(cyl(0.27, 0.22, 0.08, x, 0.8, tz, 14), COL.steel));
      solid.push(paint(new THREE.ConeGeometry(0.24, 0.22, 12).translate(x, 0.99, tz), GULAAL[i]));
    }
    for (let i = 0; i < 3; i++) solid.push(paint(box(0.45, 0.6, 0.3, tx - 1 + i * 0.7, 0.3, tz - 1.0), COL.sack));
    for (const ex of [-1.5, 1.5]) solid.push(paint(cyl(0.035, 0.035, 2.2, tx + ex, 0, tz - 0.5, 6), COL.leg));
    text.push(quad(2.4, 0.6, UV.sign(0), tx, 1.95, tz - 0.48));
    // ground heaps of colour in front of the table
    for (let i = 0; i < 4; i++) solid.push(paint(new THREE.ConeGeometry(0.35, 0.25, 10).translate(tx - 1.2 + i * 0.8, 0.12, tz + 1.0), GULAAL[(i + 2) % GULAAL.length]));

    const cx = -13, cz = 7;
    solid.push(paint(box(3.2, 0.08, 1.0, cx, 0.76, cz), COL.table));
    for (const ex of [-1.5, 1.5]) for (const ez of [-0.42, 0.42]) solid.push(paint(box(0.06, 0.76, 0.06, cx + ex, 0.38, cz + ez), COL.leg));
    solid.push(paint(cyl(0.3, 0.26, 0.55, cx - 0.9, 0.8, cz, 14), COL.steel));            // thandai patila
    solid.push(paint(cyl(0.28, 0.28, 0.02, cx - 0.9, 1.34, cz, 14), '#efe2c4'));          // thandai inside
    for (let i = 0; i < 8; i++) solid.push(paint(cyl(0.04, 0.035, 0.12, cx - 0.2 + (i % 4) * 0.14, 0.8, cz - 0.2 + Math.floor(i / 4) * 0.16, 6), '#f3ead6'));
    solid.push(paint(box(0.9, 0.06, 0.5, cx + 0.9, 0.82, cz), '#d0a060'));                 // samosa tray
    for (let i = 0; i < 6; i++) solid.push(paint(new THREE.ConeGeometry(0.07, 0.1, 3).rotateX(Math.PI / 2).translate(cx + 0.6 + (i % 3) * 0.22, 0.9, cz - 0.1 + Math.floor(i / 3) * 0.2), '#c9893a'));
    solid.push(paint(cyl(0.3, 0.2, 0.55, cx + 1.9, 0, cz - 0.2, 10), COL.matka));
    for (const ex of [-1.5, 1.5]) solid.push(paint(cyl(0.035, 0.035, 2.2, cx + ex, 0, cz - 0.5, 6), COL.leg));
    text.push(quad(2.4, 0.6, UV.sign(1), cx, 1.95, cz - 0.48));
  }

  // ---- rain-dance pipe + water drums, stage-space east-north of the crowd
  const pipe = { x0: -20, x1: -26, z0: 18, z1: 26, y: 3.3 };
  {
    const { x0, x1, z0, z1, y } = pipe;
    const V = (x: number, yy: number, z: number) => new THREE.Vector3(x, yy, z);
    for (const [x, z] of [[x0, z0], [x1, z1]]) solid.push(paint(cyl(0.07, 0.07, y + 0.2, x, 0, z, 6), COL.pipe));
    const len = Math.hypot(x1 - x0, z1 - z0);
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), V(x1 - x0, 0, z1 - z0).normalize());
    solid.push(paint(new THREE.CylinderGeometry(0.06, 0.06, len, 8).applyQuaternion(q).translate((x0 + x1) / 2, y, (z0 + z1) / 2), COL.pipe));
    for (let i = 0; i <= 6; i++) { const t = i / 6; solid.push(paint(cyl(0.05, 0.08, 0.1, x0 + (x1 - x0) * t, y - 0.12, z0 + (z1 - z0) * t, 6), '#5c636a')); }
    solid.push(paint(cyl(0.035, 0.035, 2.0, x0 + 1.2, 0, z0 - 0.8, 6), COL.leg));
    text.push(quad(1.6, 0.8, UV.sign(2), x0 + 1.2, 1.9, z0 - 0.78));
    // water drums with pichkaris resting on them
    const drums: [number, number, string][] = [[-17.5, 15, '#2fb84a'], [-18.4, 14.2, '#3b7ddd'], [-17.2, 13.4, '#e8368f'], [-16.4, 14.3, '#ffffff']];
    drums.forEach(([x, z, water], i) => {
      solid.push(paint(cyl(0.3, 0.28, 0.88, x, 0, z, 14), COL.drum));
      solid.push(paint(new THREE.TorusGeometry(0.29, 0.03, 6, 14).rotateX(Math.PI / 2).translate(x, 0.88, z), COL.drumLid));
      solid.push(paint(cyl(0.27, 0.27, 0.02, x, 0.8, z, 14), water));
      const pc = GULAAL[(i + 4) % GULAAL.length];
      solid.push(paint(new THREE.CylinderGeometry(0.045, 0.045, 0.5, 8).rotateZ(Math.PI / 2 - 0.2).translate(x, 0.98, z + 0.05), pc));
      solid.push(paint(new THREE.CylinderGeometry(0.01, 0.02, 0.16, 6).rotateZ(Math.PI / 2 - 0.2).translate(x + 0.3, 1.04, z + 0.05), '#555'));
    });
    solid.push(paint(box(0.7, 0.03, 0.7, -16.6, 0.02, 15.6), '#3b7ddd')); // a puddle of coloured water
  }

  // ---- merge static parts into stage space, then place in the world
  const place = (g: THREE.BufferGeometry) => g.rotateY(yaw).translate(ox, 0, oz);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = ATLAS;
  drawAtlas(canvas.getContext('2d')!);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const solidMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const textMat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, side: THREE.DoubleSide });
  // stageShell parts have no uv; ours do. Strip uv so they all merge.
  for (const g of solid) g.deleteAttribute('uv');
  const solidGeo = place(mergeGeometries(solid)!);
  const textGeo = place(mergeGeometries(text)!);
  for (const g of [...solid, ...text]) g.dispose();
  const solidMesh = new THREE.Mesh(solidGeo, solidMat);
  const textMesh = new THREE.Mesh(textGeo, textMat);
  solidMesh.castShadow = true;
  solidMesh.receiveShadow = true;

  // ---- colour splotches on the ground under the crowd (one mesh, irregular discs)
  let seed = 31;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const stains: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 120; i++) {
    const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * (CROWD_R + 4);
    const lx = Math.cos(a) * d, lz = CROWD_Z + Math.sin(a) * d * 0.9;
    const r = 0.6 + rnd() * 2.0, seg = 16;
    const g = new THREE.CircleGeometry(r, seg);
    g.deleteAttribute('uv');
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    for (let k = 1; k < pos.count; k++) { const f = 0.6 + rnd() * 0.6; pos.setXY(k, pos.getX(k) * f, pos.getY(k) * f); }
    // dusty powder: solid-ish in the middle, fading to nothing at the rim
    _c.set(GULAAL[Math.floor(rnd() * GULAAL.length)]);
    const al = 0.35 + rnd() * 0.3, col = new Float32Array(pos.count * 4);
    for (let k = 0; k < pos.count; k++) { col[k * 4] = _c.r; col[k * 4 + 1] = _c.g; col[k * 4 + 2] = _c.b; col[k * 4 + 3] = k === 0 ? al : 0; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 4));
    stains.push(g.rotateX(-Math.PI / 2).translate(lx, 0.05 + i * 0.0003, lz));
  }
  const stainGeo = place(mergeGeometries(stains)!);
  for (const g of stains) g.dispose();
  const stainMat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const stainMesh = new THREE.Mesh(stainGeo, stainMat);
  stainMesh.receiveShadow = true;
  stainMesh.renderOrder = 1;

  // ---- gulaal puffs: one instanced mesh of soft spheres, each with its own colour and fade
  const NP = lowTier ? 90 : 180;
  const puffGeo = new THREE.IcosahedronGeometry(1, 2);
  const fade = new THREE.InstancedBufferAttribute(new Float32Array(NP), 1);
  fade.setUsage(THREE.DynamicDrawUsage);
  puffGeo.setAttribute('aFade', fade);
  const puffMat = new THREE.ShaderMaterial({ vertexShader: PUFF_VERT, fragmentShader: PUFF_FRAG, transparent: true, depthWrite: false });
  const puffs = new THREE.InstancedMesh(puffGeo, puffMat, NP);
  puffs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  puffs.frustumCulled = false;
  puffs.renderOrder = 3;
  const pool: Puff[] = [];
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < NP; i++) {
    pool.push({ alive: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 1, r0: 0, r1: 0 });
    puffs.setMatrixAt(i, zero);
    puffs.setColorAt(i, _c.set('#ffffff'));
  }
  let nextPuff = 0;
  /** A burst of colour at world (x, z): `n` puffs shooting up and out. `big` for the tall columns in photo 04. */
  const burst = (x: number, z: number, color: string, n: number, big = false) => {
    for (let k = 0; k < n; k++) {
      const i = nextPuff; nextPuff = (nextPuff + 1) % NP;
      const p = pool[i], a = Math.random() * Math.PI * 2, s = Math.random();
      p.alive = true; p.age = 0;
      p.life = (big ? 4.2 : 3) + Math.random() * 1.8;
      p.x = x + Math.cos(a) * s * 0.6; p.z = z + Math.sin(a) * s * 0.6; p.y = 1.6 + Math.random() * 0.4;
      const up = big ? 2.2 + Math.random() * 2.2 : 0.9 + Math.random() * 1.2, out = 0.4 + Math.random() * 0.9;
      p.vx = Math.cos(a) * out; p.vz = Math.sin(a) * out; p.vy = up;
      p.r0 = 0.35 + Math.random() * 0.25; p.r1 = (big ? 1.9 : 1.3) + Math.random() * 1.0;
      _c.set(color).offsetHSL(0, 0, (Math.random() - 0.5) * 0.12);
      puffs.setColorAt(i, _c);
    }
    puffs.instanceColor!.needsUpdate = true;
  };

  // ---- rain-dance water drops (instanced streaks)
  const ND = lowTier ? 60 : 140;
  const dropGeo = new THREE.BoxGeometry(0.025, 0.32, 0.025);
  const dropMat = new THREE.MeshBasicMaterial({ color: '#cfeeff', transparent: true, opacity: 0.65, depthWrite: false });
  const drops = new THREE.InstancedMesh(dropGeo, dropMat, ND);
  drops.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  drops.frustumCulled = false;
  const dropT = new Float32Array(ND), dropX = new Float32Array(ND), dropZ = new Float32Array(ND);
  {
    const [wx0, wz0] = toWorld(pipe.x0, pipe.z0), [wx1, wz1] = toWorld(pipe.x1, pipe.z1);
    for (let i = 0; i < ND; i++) {
      const t = Math.floor(Math.random() * 7) / 6, j = (Math.random() - 0.5) * 1.4, j2 = (Math.random() - 0.5) * 1.4;
      dropX[i] = wx0 + (wx1 - wx0) * t + j; dropZ[i] = wz0 + (wz1 - wz0) * t + j2; dropT[i] = Math.random();
    }
  }

  // ---- revellers: an instanced crowd dancing in the middle (the photos are wall-to-wall people; NPCs join around them).
  // One mesh: white tee, dark pants, skin and hair in vertex colours, multiplied by a per-instance gulaal tint,
  // so tees, arms and faces all carry colour like the photos. One arm up, as in photo 04.
  const NR = lowTier ? 40 : 72;
  const revGeo = mergeGeometries([
    paint(box(0.17, 0.85, 0.19, -0.11, 0.43, 0), '#3a3f4a'), paint(box(0.17, 0.85, 0.19, 0.11, 0.43, 0), '#3a3f4a'),
    paint(box(0.46, 0.6, 0.27, 0, 1.15, 0), '#ffffff'),
    paint(box(0.12, 0.55, 0.12, -0.3, 1.13, 0), '#ffffff'),
    paint(new THREE.BoxGeometry(0.13, 0.3, 0.13).rotateZ(-0.15).translate(0.31, 1.56, 0.02), '#ffffff'),
    paint(new THREE.BoxGeometry(0.1, 0.34, 0.1).rotateZ(-0.2).translate(0.37, 1.86, 0.02), '#d8a27a'),
    paint(new THREE.SphereGeometry(0.16, 8, 6).translate(0, 1.62, 0), '#d8a27a'),
    paint(new THREE.SphereGeometry(0.17, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 1.66, -0.01), '#2a1d16'),
  ].map((g) => { g.deleteAttribute('uv'); return g; }))!;
  const revMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const revs = new THREE.InstancedMesh(revGeo, revMat, NR);
  revs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  revs.castShadow = true;
  revs.frustumCulled = false;
  const rev = Array.from({ length: NR }, () => {
    const a = rnd() * Math.PI * 2, d = 2.5 + Math.sqrt(rnd()) * (CROWD_R * 0.8);
    const [x, z] = toWorld(Math.cos(a) * d, CROWD_Z + Math.sin(a) * d * 0.85);
    return { x, z, yaw: rnd() * Math.PI * 2, phase: rnd() * 6.28, rate: 5 + rnd() * 3, flip: rnd() < 0.5 ? -1 : 1, s: 0.9 + rnd() * 0.15 };
  });
  rev.forEach((r, i) => revs.setColorAt(i, _c.set('#ffffff').lerp(_tint0.set(GULAAL[Math.floor(rnd() * GULAAL.length)]), 0.35 + rnd() * 0.35)));
  /** Colour revellers within r of (x, z). */
  const colourRevs = (x: number, z: number, r: number, hex: string) => {
    let n = 0;
    _tint0.set(hex);
    rev.forEach((v, i) => { if (Math.hypot(v.x - x, v.z - z) < r) { revs.getColorAt(i, _c); revs.setColorAt(i, _c.lerp(_tint0, 0.4)); n++; } });
    if (n) revs.instanceColor!.needsUpdate = true;
    return n;
  };

  const group = new THREE.Group();
  group.name = 'event-holi';
  group.add(solidMesh, textMesh, stainMesh, puffs, drops, revs);
  ctx.scene.add(group);
  ctx.setCrowd(crowdAt, CROWD_R, ctx.def.crowd.share);
  if (DEBUG && import.meta.env.DEV) Object.assign(window, { __holi: { stage: [ox, oz], crowd: crowdAt, pipe: toWorld(pipe.x0, pipe.z0), table: toWorld(13, 7) } });

  // ---- colouring people
  let crowd: Crowd | null = null;
  const _mx = new THREE.Color(), _tint = new THREE.Color();
  /** Mix colour into student i (shirt and arms strongly, face less). */
  const colour = (i: number, hex: string, amt: number) => {
    if (!crowd) return;
    _tint.set(hex);
    crowd.parts.forEach((m, k) => {
      const a = m.instanceColor!.array as Float32Array, f = k === 3 ? amt * 0.6 : amt;
      _mx.setRGB(a[i * 3], a[i * 3 + 1], a[i * 3 + 2]).lerp(_tint, f);
      a[i * 3] = _mx.r; a[i * 3 + 1] = _mx.g; a[i * 3 + 2] = _mx.b;
      m.instanceColor!.needsUpdate = true;
    });
  };
  /** World position of student i from its torso matrix; null while hidden (scaled to 0). */
  const posOf = (i: number): Vec2 | null => {
    const e = crowd!.parts[0].instanceMatrix.array as Float32Array, o = i * 16;
    if (e[o] === 0 && e[o + 1] === 0 && e[o + 2] === 0) return null;
    return [e[o + 12], e[o + 14]];
  };
  const colourNear = (x: number, z: number, r: number, hex: string) => {
    if (!crowd) return 0;
    let n = 0;
    for (let i = 0; i < crowd.count; i++) {
      const p = posOf(i);
      if (p && Math.hypot(p[0] - x, p[1] - z) < r) { colour(i, hex, 0.45); n++; }
    }
    return n;
  };

  // The player's shirt: tinted for the rest of the IST day once you've played.
  const today = istDay();
  let stain: { day: string; color: string; amt: number } | null = null;
  try { stain = JSON.parse(localStorage.getItem(STAIN_KEY) || 'null'); } catch { stain = null; }
  if (stain && stain.day !== today) stain = null;
  let shirt: THREE.MeshLambertMaterial | null = null, shirtBase = '';
  const applyShirt = () => {
    const m = findShirt(ctx.scene);
    if (m !== shirt) { shirt = m; shirtBase = m ? '#' + m.color.getHexString() : ''; }
    if (shirt && stain) shirt.color.set(shirtBase).lerp(_tint.set(stain.color), Math.min(0.8, stain.amt));
  };
  const stainShirt = (hex: string) => {
    if (!stain) stain = { day: today, color: hex, amt: 0 };
    stain.color = '#' + _mx.set(stain.color).lerp(_tint.set(hex), 0.5).getHexString();
    stain.amt = Math.min(0.8, stain.amt + 0.18);
    localStorage.setItem(STAIN_KEY, JSON.stringify(stain));
    applyShirt();
  };

  // ---- prompt
  const hudPrompt = document.querySelector<HTMLElement>('.sys-prompt');
  const btn = document.createElement('button');
  btn.className = 'sys-prompt';
  btn.innerHTML = `<kbd>G</kbd> 🎨 ${TEXT.prompt}`;
  btn.hidden = true;
  (hudPrompt?.parentElement ?? document.getElementById('hud') ?? document.body).appendChild(btn);

  let px = crowdAt[0], pz = crowdAt[1], dirX = 0, dirZ = -1, throwN = 0, cooldown = 0;
  const doThrow = () => {
    if (cooldown > 0) return;
    cooldown = 0.6;
    const hex = GULAAL[throwN++ % GULAAL.length];
    const tx = px + dirX * 1.6, tz = pz + dirZ * 1.6;
    burst(tx, tz, hex, 9, true);
    const n = colourNear(tx, tz, THROW_R, hex) + colourRevs(tx, tz, THROW_R, hex);
    stainShirt(hex);
    const first = localStorage.getItem(DAY_KEY) !== today;
    if (first) {
      localStorage.setItem(DAY_KEY, today);
      ctx.career.addXp(20, TEXT.xpReason);
      ctx.toast(TEXT.first, '🎨');
    } else if (throwN % 4 === 0) ctx.toast(throwN % 8 === 0 ? TEXT.stained : n ? pick(TEXT.throws) : TEXT.nobody, '🎨');
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.code !== 'KeyG' || btn.hidden || e.repeat) return;
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    doThrow();
  };
  btn.addEventListener('click', doThrow);
  window.addEventListener('keydown', onKey);

  // ---- per frame
  const _up = new THREE.Vector3(0, 1, 0), _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
  let ambientT = 0, findT = 0, shirtT = 0, elapsed = 0, debugDone = false;
  const ambientColour = () => {
    if (!crowd) return;
    for (let tries = 0; tries < 12; tries++) {
      const i = Math.floor(Math.random() * crowd.count), p = posOf(i);
      if (p && Math.hypot(p[0] - crowdAt[0], p[1] - crowdAt[1]) < CROWD_R + 2) { colour(i, pick(GULAAL), 0.3); return; }
    }
  };

  return {
    update(dt, time, player) {
      elapsed += dt;
      // movement direction → which way you throw
      const mx = player.x - px, mz = player.z - pz, ml = Math.hypot(mx, mz);
      if (ml > 0.02 && ml < 5) { dirX = mx / ml; dirZ = mz / ml; }
      px = player.x; pz = player.z;
      cooldown = Math.max(0, cooldown - dt);

      if ((findT -= dt) <= 0) { findT = 3; if (!crowd) crowd = findCrowd(ctx.scene); }
      if ((shirtT -= dt) <= 0) { shirtT = 2; if (stain) applyShirt(); }

      const dCrowd = Math.hypot(player.x - crowdAt[0], player.z - crowdAt[1]);
      const busy = !!(hudPrompt && !hudPrompt.hidden) || !!document.querySelector('.sys-modal:not([hidden])');
      btn.hidden = dCrowd > CROWD_R + 10 || busy;

      if (DEBUG && !debugDone && crowd && elapsed > 2) {
        debugDone = true;
        if (DEBUG === 'stained') for (let i = 0; i < crowd.count; i++) colour(i, pick(GULAAL), 0.55);
        if (DEBUG === 'throw') { let k = 0; const id = setInterval(() => { cooldown = 0; doThrow(); if (++k >= 4) clearInterval(id); }, 700); }
      }

      const near = dCrowd < NEAR_M;
      puffs.visible = drops.visible = revs.visible = near;
      if (!near) return;

      // the crowd throws colour on its own: bursts above random spots, and students get coloured over time
      if ((ambientT -= dt) <= 0) {
        ambientT = 0.45 + Math.random() * 0.5;
        const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * CROWD_R * 0.85;
        burst(crowdAt[0] + Math.cos(a) * d, crowdAt[1] + Math.sin(a) * d, pick(GULAAL), Math.random() < 0.35 ? 8 : 4, Math.random() < 0.35);
        ambientColour();
      }

      // puffs: rise, slow down, grow, fade
      for (let i = 0; i < NP; i++) {
        const p = pool[i];
        if (!p.alive) { fade.setX(i, 0); continue; }
        p.age += dt;
        const t = p.age / p.life;
        if (t >= 1) { p.alive = false; puffs.setMatrixAt(i, zero); fade.setX(i, 0); continue; }
        const drag = Math.exp(-1.6 * dt);
        p.vx *= drag; p.vz *= drag; p.vy = p.vy * drag + 0.1 * dt; // gulaal hangs and drifts
        p.x += (p.vx + 0.25) * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        const r = p.r0 + (p.r1 - p.r0) * (1 - Math.pow(1 - t, 2.2));
        _m4.compose(_p.set(p.x, p.y, p.z), _q.identity(), _s.set(r, r * 1.08, r));
        puffs.setMatrixAt(i, _m4);
        fade.setX(i, Math.min(1, t * 8) * Math.pow(1 - t, 1.3));
      }
      puffs.instanceMatrix.needsUpdate = true;
      fade.needsUpdate = true;

      // revellers: jump on the beat, turn a little
      for (let i = 0; i < NR; i++) {
        const r = rev[i], j = Math.abs(Math.sin(time * r.rate * 0.5 + r.phase));
        _q.setFromAxisAngle(_up, r.yaw + Math.sin(time * 0.7 + r.phase) * 0.6);
        _m4.compose(_p.set(r.x, j * 0.22, r.z), _q, _s.set(r.s * r.flip, r.s * (1 - j * 0.04), r.s));
        revs.setMatrixAt(i, _m4);
      }
      revs.instanceMatrix.needsUpdate = true;

      // water drops: fall from the pipe in a loop
      for (let i = 0; i < ND; i++) {
        dropT[i] = (dropT[i] + dt * 1.6) % 1;
        _m4.makeTranslation(dropX[i], pipe.y - 0.2 - dropT[i] * (pipe.y - 0.2), dropZ[i]);
        drops.setMatrixAt(i, _m4);
      }
      drops.instanceMatrix.needsUpdate = true;
      dropMat.opacity = 0.5 + Math.sin(time * 9) * 0.08;
    },
    dispose() {
      ctx.scene.remove(group);
      solidGeo.dispose(); textGeo.dispose(); stainGeo.dispose(); puffGeo.dispose(); dropGeo.dispose(); revGeo.dispose();
      solidMat.dispose(); textMat.dispose(); stainMat.dispose(); puffMat.dispose(); dropMat.dispose(); revMat.dispose();
      puffs.dispose(); drops.dispose(); revs.dispose(); tex.dispose();
      // Students get their own clothes back; your shirt too (the stain is saved for today and comes back with Holi).
      if (crowd) crowd.parts.forEach((m, k) => { (m.instanceColor!.array as Float32Array).set(crowd!.saved[k]); m.instanceColor!.needsUpdate = true; });
      if (shirt && shirtBase) shirt.color.set(shirtBase);
      window.removeEventListener('keydown', onKey);
      btn.remove();
    },
  };
}
