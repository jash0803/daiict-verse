/**
 * Ground stalls: one shared row of canopy stalls on the Ground's west side (between the west touchline and the track),
 * facing the pitch. Every event on the Ground uses the same frames and only changes the theme: canopy and valance
 * colours, the four sign boards, the printed back cloth, the trim (toran / fairy bulbs) and what's on the tables.
 *
 * First built for Concours (refs/events/concours: white canopies, navy valances, the printed kanat cloth of web/11),
 * then themed for Synapse (Hungrito food gully), i.Fest (tech demo stalls) and Tarang / Navratri (mela stalls).
 * Themes live in THEMES below so the four event modules each add one line. Stall names are generic campus-fest
 * guesses (UNVERIFIED), not real vendors.
 *
 * This file lives in `src/events/shared/` so the events engine's `import.meta.glob('../events/*.ts')` never loads it
 * as an event module.
 *
 * Layout: the pitch runs along world z (src/buildings/grounds-sports.ts), touchlines at centre x ± 30. Stalls stand at
 * centre x − 43, z offsets −24 / −8 / 8 / 24, 4.4 m square, sign boards facing +x (the pitch).
 * Budget: 2–3 draw calls (frames + fabric, text atlas 1024 × 512, and glow bulbs/screens when the theme has them). `update(night)` only sets two material values.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Ring, Vec2 } from '../../world/geo';

export interface StallSign { label: string; bg: string; fg?: string }
export type StallTrim = 'none' | 'toran' | 'bulbs';
export type StallProps = 'desk' | 'food' | 'screens' | 'mela';
export interface StallTheme {
  id: string;
  /** Canopy roof colour per stall (cycled). */
  canopy: string[];
  /** Valance colour per stall (cycled). */
  valance: string[];
  table: string;
  /** Up to four sign boards, one per stall. */
  signs: StallSign[];
  /** Paints the back cloth into a 512 × 256 cell at (x, y). */
  cloth(g: CanvasRenderingContext2D, x: number, y: number): void;
  trim: StallTrim;
  trimColors: string[];
  props: StallProps;
  /** A warm lamp under each canopy, brighter at night. */
  lamp: boolean;
}

export interface GroundStalls {
  group: THREE.Group;
  /** World point just in front of each stall's counter (for prompts, places, crowds). */
  fronts: Vec2[];
  update(night: number): void;
  dispose(): void;
}

const FONT = '"DM Sans", system-ui, sans-serif';
const STALL_Z = [-24, -8, 8, 24];
const STALL_X = -43;
const HW = 2.2; // half width of a stall

// ---------------------------------------------------------------- back-cloth painters
function kanat(g: CanvasRenderingContext2D, x: number, y: number) {
  g.fillStyle = '#f3ead8'; g.fillRect(x, y, 512, 256);
  g.fillStyle = '#8c2f2f'; g.fillRect(x, y, 512, 22); g.fillRect(x, y + 234, 512, 22);
  g.fillStyle = '#c9883a'; g.fillRect(x, y + 26, 512, 6); g.fillRect(x, y + 224, 512, 6);
  for (let k = 0; k < 4; k++) {
    const sx = x + 64 + k * 128, sy = y + 128;
    g.fillStyle = '#e8590c';
    for (let r = 0; r < 12; r++) {
      const a = (r / 12) * Math.PI * 2;
      g.beginPath(); g.moveTo(sx + Math.cos(a) * 26, sy + Math.sin(a) * 26);
      g.lineTo(sx + Math.cos(a + 0.18) * 46, sy + Math.sin(a + 0.18) * 46); g.lineTo(sx + Math.cos(a - 0.18) * 46, sy + Math.sin(a - 0.18) * 46); g.fill();
    }
    g.beginPath(); g.arc(sx, sy, 26, 0, Math.PI * 2); g.fillStyle = '#f2b705'; g.fill();
    g.beginPath(); g.arc(sx, sy, 12, 0, Math.PI * 2); g.fillStyle = '#8c2f2f'; g.fill();
  }
}
/** Synapse: dark purple flex with neon splashes and the fest hashtag. */
function festFlex(g: CanvasRenderingContext2D, x: number, y: number) {
  const gr = g.createLinearGradient(x, y, x + 512, y + 256);
  gr.addColorStop(0, '#2b0f45'); gr.addColorStop(1, '#5a1450');
  g.fillStyle = gr; g.fillRect(x, y, 512, 256);
  let s = 7;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 26; i++) {
    g.fillStyle = ['#ff5fa2', '#ffd43b', '#3bc9db', '#b197fc'][i % 4];
    g.globalAlpha = 0.55; g.beginPath(); g.arc(x + r() * 512, y + r() * 256, 4 + r() * 16, 0, Math.PI * 2); g.fill();
  }
  g.globalAlpha = 1; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#fff'; g.font = `900 56px ${FONT}`; g.fillText('#DAkaTyohaar', x + 256, y + 128, 480);
}
/** i.Fest: navy circuit board. */
function circuit(g: CanvasRenderingContext2D, x: number, y: number) {
  g.fillStyle = '#0b1d3a'; g.fillRect(x, y, 512, 256);
  let s = 11;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  g.strokeStyle = '#4dabf7'; g.lineWidth = 4; g.fillStyle = '#74c0fc';
  for (let i = 0; i < 22; i++) {
    let px = x + r() * 512, py = y + r() * 256;
    g.beginPath(); g.moveTo(px, py);
    for (let k = 0; k < 3; k++) { if (k % 2) py += (r() - 0.5) * 120; else px += (r() - 0.5) * 160; g.lineTo(px, py); }
    g.stroke(); g.beginPath(); g.arc(px, py, 6, 0, Math.PI * 2); g.fill();
  }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#e7f5ff'; g.font = `900 60px ui-monospace, Menlo, monospace`; g.fillText('i.FEST', x + 256, y + 128);
}
/** Navratri: red bandhani with mirror dots and a yellow border. */
function bandhani(g: CanvasRenderingContext2D, x: number, y: number) {
  g.fillStyle = '#b3122e'; g.fillRect(x, y, 512, 256);
  g.fillStyle = '#f59f00'; g.fillRect(x, y, 512, 24); g.fillRect(x, y + 232, 512, 24);
  g.fillStyle = '#2b8a3e'; g.fillRect(x, y + 24, 512, 6); g.fillRect(x, y + 226, 512, 6);
  for (let row = 0; row < 9; row++) for (let col = 0; col < 26; col++) {
    const px = x + 10 + col * 19.5 + (row % 2) * 9, py = y + 44 + row * 20;
    g.fillStyle = (row + col) % 5 === 0 ? '#dee2e6' : '#ffe066';
    g.beginPath(); g.arc(px, py, (row + col) % 5 === 0 ? 4.5 : 2.6, 0, Math.PI * 2); g.fill();
  }
}

// ---------------------------------------------------------------- themes
export const STALL_THEMES: Record<'concours' | 'synapse' | 'ifest' | 'navratri', StallTheme> = {
  concours: {
    id: 'concours', canopy: ['#f6f5f0'], valance: ['#1b2a4a'], table: '#e9e3d6',
    signs: [
      { label: 'REGISTRATION', bg: '#1b2a4a' }, { label: '✚ FIRST AID', bg: '#c92a2a' },
      { label: 'NIMBU PAANI', bg: '#1b2a4a' }, { label: 'HELP DESK', bg: '#1b2a4a' },
    ],
    cloth: kanat, trim: 'none', trimColors: [], props: 'desk', lamp: false,
  },
  synapse: {
    // The "Hungrito food gully" from the Synapse schedule, as a night food row.
    id: 'synapse', canopy: ['#ff5fa2', '#ffd43b', '#9775fa', '#3bc9db'], valance: ['#2b0f45'], table: '#f1e4d0',
    signs: [
      { label: '🍜 MAGGI POINT', bg: '#ff5fa2' }, { label: '🍹 MOCKTAILS', bg: '#9775fa' },
      { label: '🌯 FRANKIE', bg: '#f08c00' }, { label: '👕 FEST MERCH', bg: '#2b0f45' },
    ],
    cloth: festFlex, trim: 'bulbs', trimColors: ['#fff3bf', '#ffd8a8', '#fcc2d7'], props: 'food', lamp: true,
  },
  ifest: {
    id: 'ifest', canopy: ['#1c7ed6', '#0b1d3a'], valance: ['#4dabf7'], table: '#dee2e6',
    signs: [
      { label: '🤖 ROBOTICS DEMO', bg: '#0b1d3a' }, { label: '🥽 VR CORNER', bg: '#1c7ed6' },
      { label: '💻 HACKOUT DESK', bg: '#0b1d3a' }, { label: '🎁 GOODIES', bg: '#1c7ed6' },
    ],
    cloth: circuit, trim: 'none', trimColors: [], props: 'screens', lamp: false,
  },
  navratri: {
    id: 'navratri', canopy: ['#f59f00', '#e03131'], valance: ['#b3122e', '#f59f00'], table: '#f8e6c4',
    signs: [
      { label: '🪘 DANDIYA', bg: '#b3122e' }, { label: '✋ MEHNDI', bg: '#2b8a3e' },
      { label: '🥙 DABELI', bg: '#e8590c' }, { label: '☕ CHAI', bg: '#7b2d12' },
    ],
    cloth: bandhani, trim: 'toran', trimColors: ['#e03131', '#f59f00', '#2b8a3e', '#f783ac', '#1c7ed6'], props: 'mela', lamp: true,
  },
};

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
const pole = (r: number, h: number, x: number, z: number) => new THREE.CylinderGeometry(r, r, h, 6).translate(x, h / 2, z);

// Atlas 1024 × 512: signs 4 × (256 × 128) on the top row, back cloth 512 × 256 below.
const AW = 1024, AH = 512;
const cell = (x: number, y: number, w: number, h: number): [number, number, number, number] => [x / AW, 1 - (y + h) / AH, (x + w) / AW, 1 - y / AH];
function quad(w: number, h: number, uv: [number, number, number, number], x: number, y: number, z: number, yaw: number) {
  const g = new THREE.PlaneGeometry(w, h);
  const a = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i) ? uv[2] : uv[0], a.getY(i) ? uv[3] : uv[1]);
  return g.rotateY(yaw).translate(x, y, z);
}

/** Area-weighted centroid, the same formula grounds-sports.ts uses to lay out the pitch. */
function centroid(ring: Ring): Vec2 {
  let a = 0, x = 0, z = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x0, z0] = ring[i], [x1, z1] = ring[(i + 1) % ring.length];
    const c = x0 * z1 - x1 * z0;
    a += c; x += (x0 + x1) * c; z += (z0 + z1) * c;
  }
  return [x / (3 * a), z / (3 * a)];
}

/** Build the themed stall row on the Ground and add it to `scene`. */
export function groundStalls(scene: THREE.Object3D, groundRing: Ring, theme: StallTheme): GroundStalls {
  const [cx, cz] = centroid(groundRing);
  const solid: THREE.BufferGeometry[] = [], fabric: THREE.BufferGeometry[] = [], text: THREE.BufferGeometry[] = [], glow: THREE.BufferGeometry[] = [];
  const fronts: Vec2[] = [];
  let seed = 19;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  STALL_Z.forEach((dz, i) => {
    const tx = cx + STALL_X, tz = cz + dz;
    const canopy = theme.canopy[i % theme.canopy.length], valance = theme.valance[i % theme.valance.length];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) solid.push(paint(pole(0.05, 2.4, tx + sx * HW, tz + sz * HW), '#9aa0a6'));
    solid.push(paint(box(1.0, 0.75, 3.0, tx + 0.6, 0.375, tz), theme.table));
    fabric.push(paint(new THREE.ConeGeometry(HW * Math.SQRT2 + 0.15, 1.3, 4, 1, true).rotateY(Math.PI / 4).translate(tx, 3.05, tz), canopy));
    for (let k = 0; k < 4; k++) {
      fabric.push(paint(new THREE.PlaneGeometry(HW * 2 + 0.3, 0.35).translate(0, 0, HW + 0.15).rotateY((k * Math.PI) / 2).translate(tx, 2.25, tz), valance));
    }
    if (i < theme.signs.length) text.push(quad(2.6, 1.3, cell(i * 256, 0, 256, 128), tx + HW + 0.17, 1.95, tz, Math.PI / 2));
    const clothUV = cell(0, 128, 512, 256);
    text.push(quad(HW * 2, 1.9, clothUV, tx - HW - 0.02, 1.0, tz, Math.PI / 2), quad(HW * 2, 1.9, clothUV, tx - HW - 0.04, 1.0, tz, -Math.PI / 2));
    fronts.push([tx + HW + 1.6, tz]);

    // trim along the front valance
    if (theme.trim === 'toran') {
      for (let k = 0; k < 9; k++) {
        const z = tz - HW + 0.25 + k * ((HW * 2 - 0.5) / 8), c = theme.trimColors[k % theme.trimColors.length];
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute([0, 2.07, -0.18, 0, 2.07, 0.18, 0, 1.72, 0], 3));
        g.computeVertexNormals();
        fabric.push(paint(g.translate(tx + HW + 0.16, 0, z), c));
      }
    } else if (theme.trim === 'bulbs') {
      for (let k = 0; k < 12; k++) {
        const t = k / 11, z = tz - HW - 0.1 + t * (HW * 2 + 0.2), y = 2.05 - Math.sin(t * Math.PI) * 0.18;
        glow.push(paint(new THREE.SphereGeometry(0.06, 5, 4).translate(tx + HW + 0.2, y, z), theme.trimColors[k % theme.trimColors.length]));
      }
    }
    if (theme.lamp) glow.push(paint(box(0.5, 0.06, 0.12, tx, 2.35, tz), '#fff1c9'));

    // what's on the counter
    const top = 0.75, ox = tx + 0.6;
    if (theme.props === 'desk') {
      solid.push(paint(box(0.35, 0.03, 0.25, ox, top + 0.015, tz - 0.6), '#f8f9fa'), paint(box(0.08, 0.2, 0.08, ox, top + 0.1, tz + 0.7), '#4dabf7'));
    } else if (theme.props === 'screens') {
      for (const oz of [-0.8, 0.8]) {
        solid.push(paint(box(0.06, 0.32, 0.06, ox, top + 0.16, tz + oz), '#343a40'));
        solid.push(paint(box(0.06, 0.42, 0.72, ox, top + 0.5, tz + oz), '#212529'));
        glow.push(paint(box(0.01, 0.36, 0.64, ox + 0.04, top + 0.5, tz + oz), rnd() > 0.5 ? '#4dabf7' : '#63e6be'));
      }
    } else if (theme.props === 'food') {
      solid.push(paint(new THREE.CylinderGeometry(0.28, 0.28, 0.06, 10).translate(ox, top + 0.03, tz - 0.8), '#495057'));
      solid.push(paint(new THREE.CylinderGeometry(0.22, 0.18, 0.3, 10).translate(ox, top + 0.21, tz - 0.8), '#adb5bd'));
      for (let k = 0; k < 5; k++) solid.push(paint(new THREE.CylinderGeometry(0.04, 0.035, 0.14, 6).translate(ox + (rnd() - 0.5) * 0.4, top + 0.07, tz + 0.2 + k * 0.18), ['#ff8787', '#ffd43b', '#69db7c'][k % 3]));
    } else if (theme.props === 'mela') {
      for (let k = 0; k < 6; k++) {
        const z = tz - 1.2 + k * 0.48;
        if (i === 0) solid.push(paint(new THREE.CylinderGeometry(0.025, 0.025, 0.42, 5).rotateZ(Math.PI / 2).translate(ox, top + 0.03 + (k % 2) * 0.05, z), k % 2 ? '#e03131' : '#f59f00'));
        else solid.push(paint(new THREE.CylinderGeometry(0.16, 0.13, 0.1, 10).translate(ox, top + 0.05, z), ['#f59f00', '#e8590c', '#ffd43b'][k % 3]));
      }
    }
  });

  // ---- atlas
  const canvas = document.createElement('canvas');
  canvas.width = AW; canvas.height = AH;
  const g = canvas.getContext('2d')!;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  theme.signs.slice(0, 4).forEach((s, i) => {
    g.fillStyle = s.bg; g.fillRect(i * 256, 0, 256, 128);
    g.fillStyle = '#ffffff33'; g.fillRect(i * 256, 112, 256, 8);
    g.fillStyle = s.fg ?? '#fff'; g.font = `800 32px ${FONT}`;
    g.fillText(s.label, i * 256 + 128, 60, 236);
  });
  theme.cloth(g, 0, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  // Frames and fabric share one double-sided material (closed boxes look the same either way): one draw call.
  const fabricMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const textMat = new THREE.MeshLambertMaterial({ map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.12 });
  const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const group = new THREE.Group();
  group.name = `event-stalls-${theme.id}`;
  const meshes: THREE.Mesh[] = [];
  const sets: [THREE.BufferGeometry[], THREE.Material][] = [[[...solid, ...fabric], fabricMat], [text, textMat], [glow, glowMat]];
  for (const [parts, mat] of sets) {
    if (!parts.length) continue;
    const m = new THREE.Mesh(mergeGeometries(parts), mat);
    for (const p of parts) p.dispose();
    if (mat !== glowMat && mat !== textMat) m.castShadow = true;
    meshes.push(m);
    group.add(m);
  }
  scene.add(group);

  return {
    group,
    fronts,
    update(night: number) {
      textMat.emissiveIntensity = 0.12 + night * 0.4;
      glowMat.color.setScalar(0.45 + night * 0.55);
    },
    dispose() {
      scene.remove(group);
      for (const m of meshes) m.geometry.dispose();
      for (const m of [fabricMat, textMat, glowMat]) m.dispose();
      tex.dispose();
    },
  };
}
