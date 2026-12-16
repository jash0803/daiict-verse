/**
 * D5 · Concours, the sports fest. Loaded by the events engine (src/systems/events.ts) only while Concours is live.
 *
 * Dressing on the Ground (the courts sit just past its north-west corner):
 *  - a "CONCOURS" arch banner at the SAC1 end, readable from both sides,
 *  - four canopy tents on the west touchline (registration, first aid, refreshments, wing tent), with tables,
 *  - 16 feather flags round the track,
 *  - a scoreboard on the east touchline with live wing-vs-wing fixtures that tick over through the day,
 *  - two "play" spots, the entry point for E4: the batting crease (🏏 cricket) and the penalty spot (⚽ penalty).
 *    Standing on one shows an E / tap prompt that fires `window` CustomEvent `verse:minigame`
 *    ({ id: 'cricket' | 'penalty', from: 'concours', handled: false }). The minigame harness (E1) should listen,
 *    set `detail.handled = true` and start the game. If nobody handles it, a "coming soon" toast shows instead.
 *
 * Draw calls: 4 (solid frames, fabric, text atlas, play rings). Nothing is built while Concours isn't live.
 * Debug: `?event=concours` (engine flag) forces the event; `?concours=cricket|football|final` pins the scoreboard
 * fixture, and `?concours=play` also walks you to the batting crease (dev only), for screenshots.
 *
 * The geometry assumes the Ground layout of src/buildings/grounds-sports.ts: football pitch along world z
 * (goals at centre ± 48 m, the SAC1 goal at +z), touchlines at centre x ± 30, cricket strip at the centre (stumps at z ± 10).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pick } from '../content/lines';
import { WINGS } from '../content/quests';
import type { EventContext, EventStage } from '../systems/events';
import type { Vec2 } from '../world/geo';

// ---------------------------------------------------------------- text (Hinglish, same tone as lines.ts)
const TEXT = {
  banner: 'CONCOURS',
  bannerSub: 'DA-IICT SPORTS FEST',
  tents: ['REGISTRATION', 'FIRST AID', 'NIMBU PAANI', 'WING TENT'],
  board: 'CONCOURS · LIVE',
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
  },
};
type Game = keyof typeof TEXT.prompt;
type Sport = keyof typeof TEXT.sports;

const COL = {
  pole: '#d9d6cf', leg: '#9aa0a6', table: '#e9e3d6', board: '#1e2a24', boardRim: '#f2c14e',
  canopy: ['#2b8a3e', '#f2c14e', '#1c7ed6', '#e8590c'],
  flags: ['#2b8a3e', '#f2c14e', '#f4efe4', '#1c7ed6', '#e8590c'],
};

const params = new URLSearchParams(location.search);
const PIN = params.get('concours');
const PLAY_R = 2.4;
const BOARD_CHECK_S = 1;
const FIXTURE_S = 150; // a fixture lasts 2.5 min of play time
/** Just outside the corners of the two basketball courts and the volleyball courts (OSM w396824081/2, w1416039825). */
const COURT_FLAGS: Vec2[] = [[-277, -240], [-277, -203], [-254, -203], [-235.5, -256], [-235.5, -220], [-259, -256.5], [-276.5, -86.5], [-276.5, -123.5]];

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

// ---------------------------------------------------------------- text atlas (1024 × 1024)
// Rows: banner (0–256), scoreboard (256–640), tent signs (640–768), play icons (768–1024).
const ATLAS = 1024;
const cell = (x: number, y: number, w: number, h: number): [number, number, number, number] =>
  [x / ATLAS, 1 - (y + h) / ATLAS, (x + w) / ATLAS, 1 - y / ATLAS];
const UV = {
  banner: cell(0, 0, 1024, 256),
  board: cell(0, 256, 1024, 384),
  tent: (i: number) => cell(i * 256, 640, 256, 128),
  icon: (i: number) => cell(i * 256, 768, 256, 256),
};

function drawStatic(g: CanvasRenderingContext2D) {
  // banner
  const grad = g.createLinearGradient(0, 0, ATLAS, 0);
  grad.addColorStop(0, '#1f6e31'); grad.addColorStop(0.5, '#2b8a3e'); grad.addColorStop(1, '#1f6e31');
  g.fillStyle = grad; g.fillRect(0, 0, ATLAS, 256);
  g.fillStyle = '#f2c14e'; g.fillRect(0, 0, ATLAS, 14); g.fillRect(0, 242, ATLAS, 14);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#fff'; g.font = '900 120px "DM Sans", system-ui, sans-serif';
  g.fillText(`🏆 ${TEXT.banner} 🏆`, 512, 110);
  g.fillStyle = '#f2c14e'; g.font = '700 46px "DM Sans", system-ui, sans-serif';
  g.fillText(TEXT.bannerSub, 512, 200);
  // tent signs
  TEXT.tents.forEach((t, i) => {
    g.fillStyle = COL.canopy[i]; g.fillRect(i * 256, 640, 256, 128);
    g.fillStyle = i === 1 ? '#1e2a24' : '#fff'; g.font = '800 34px "DM Sans", system-ui, sans-serif';
    g.fillText(t, i * 256 + 128, 704, 236);
  });
  // play icons
  (['cricket', 'penalty'] as Game[]).forEach((k, i) => {
    g.clearRect(i * 256, 768, 256, 256);
    g.beginPath(); g.arc(i * 256 + 128, 896, 116, 0, Math.PI * 2); g.fillStyle = '#ffffffe6'; g.fill();
    g.lineWidth = 10; g.strokeStyle = '#2b8a3e'; g.stroke();
    g.font = '140px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
    g.fillText(TEXT.icon[k], i * 256 + 128, 904);
  });
}

interface Fixture { sport: Sport; a: string; b: string }
const wingLabels = WINGS.map((w) => w.label === w.name.split(' ')[0] ? `${w.label} WING` : w.name.toUpperCase());
/** Deterministic fixture list for today: pairs of wings, alternating sports. */
function fixtures(seed: number): Fixture[] {
  const out: Fixture[] = [];
  const n = wingLabels.length;
  for (let i = 0; i < 12; i++) {
    const a = (seed + i * 3) % n, b = (a + 1 + ((seed + i) % (n - 1))) % n;
    out.push({ sport: i % 2 ? 'cricket' : 'football', a: wingLabels[a], b: wingLabels[b === a ? (a + 1) % n : b] });
  }
  return out;
}
/** Cheap deterministic hash → 0..1. */
const rnd = (k: number) => { const s = Math.sin(k * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

/** Score lines for a fixture at progress t (0..1). Same inputs always give the same score. */
function score(f: Fixture, id: number, t: number): { left: string; right: string; clock: string } {
  const s = TEXT.sports[f.sport];
  const clock = t >= 1 ? 'FULL TIME' : `${Math.max(1, Math.floor(t * s.len))}${f.sport === 'cricket' ? `.${Math.floor((t * s.len * 6) % 6)}` : "'"} ${s.unit}`;
  if (f.sport === 'football') {
    let ga = 0, gb = 0;
    for (let k = 0; k < 5; k++) { const at = rnd(id * 10 + k); if (at < t) (rnd(id * 20 + k) > 0.5 ? ga++ : gb++); }
    return { left: String(ga), right: String(gb), clock };
  }
  // cricket: team A bats first half, B chases in the second.
  const runsA = 70 + Math.floor(rnd(id) * 50), wA = Math.floor(rnd(id + 1) * 8);
  if (t < 0.5) { const p = t * 2; return { left: `${Math.floor(runsA * p)}/${Math.floor(wA * p)}`, right: 'YET TO BAT', clock }; }
  const p = (t - 0.5) * 2, runsB = Math.floor((runsA + 10 - rnd(id + 2) * 25) * p);
  return { left: `${runsA}/${wA}`, right: `${runsB}/${Math.floor(rnd(id + 3) * 9 * p)}`, clock: t >= 1 ? 'FULL TIME' : `${Math.floor(p * 10)}.${Math.floor((p * 60) % 6)} OV · NEED ${Math.max(0, runsA + 1 - runsB)}` };
}

function drawBoard(g: CanvasRenderingContext2D, f: Fixture, s: { left: string; right: string; clock: string }, final: boolean) {
  const y = 256;
  g.fillStyle = COL.board; g.fillRect(0, y, ATLAS, 384);
  g.strokeStyle = COL.boardRim; g.lineWidth = 12; g.strokeRect(6, y + 6, ATLAS - 12, 372);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#f2c14e'; g.font = '800 44px "DM Sans", system-ui, sans-serif';
  g.fillText(`${final ? 'FINAL · ' : ''}${TEXT.sports[f.sport].name}`, 512, y + 52);
  g.fillStyle = '#e8f5e9'; g.font = '700 46px "DM Sans", system-ui, sans-serif';
  g.fillText(f.a, 256, y + 130, 440); g.fillText(f.b, 768, y + 130, 440);
  g.fillStyle = '#ff8a3d'; g.font = '800 96px ui-monospace, Menlo, monospace';
  const big = s.right.length > 7 ? 60 : 96;
  g.fillText(s.left, 256, y + 230, 440);
  g.font = `800 ${big}px ui-monospace, Menlo, monospace`; g.fillText(s.right, 768, y + 230, 440);
  g.fillStyle = '#ffffff55'; g.fillRect(510, y + 100, 4, 170);
  g.fillStyle = '#9fe3a6'; g.font = '700 40px ui-monospace, Menlo, monospace';
  g.fillText(s.clock, 512, y + 330, 960);
}

// ---------------------------------------------------------------- build
export function build(ctx: EventContext): EventStage {
  const [cx, cz] = ctx.place.center;
  const at = (dx: number, dz: number): Vec2 => [cx + dx, cz + dz];
  const solid: THREE.BufferGeometry[] = [], fabric: THREE.BufferGeometry[] = [], text: THREE.BufferGeometry[] = [];

  // Arch banner behind the SAC1 goal (+z end), 14 m wide, both faces.
  const [ax, az] = at(0, 57);
  for (const s of [-1, 1]) solid.push(paint(pole(0.16, 6.2, ax + s * 7.3, az), COL.pole));
  solid.push(paint(box(14.8, 0.25, 0.25, ax, 6.1, az), COL.pole));
  text.push(quad(14, 3.5, UV.banner, ax, 4.1, az + 0.04, 0), quad(14, 3.5, UV.banner, ax, 4.1, az - 0.04, Math.PI));

  // Tents on the west touchline, facing the pitch (+x).
  const tentZ = [-24, -8, 8, 24];
  tentZ.forEach((dz, i) => {
    const [tx, tz] = at(-43, dz), hw = 2.2;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) solid.push(paint(pole(0.05, 2.4, tx + sx * hw, tz + sz * hw), COL.leg));
    solid.push(paint(box(1.0, 0.75, 3.0, tx + 0.6, 0.375, tz), COL.table));
    fabric.push(paint(new THREE.ConeGeometry(hw * Math.SQRT2 + 0.15, 1.3, 4, 1, true).rotateY(Math.PI / 4).translate(tx, 3.05, tz), COL.canopy[i]));
    // valance on all four sides
    for (let k = 0; k < 4; k++) {
      const yaw = (k * Math.PI) / 2;
      fabric.push(paint(new THREE.PlaneGeometry(hw * 2 + 0.3, 0.35).translate(0, 0, hw + 0.15).rotateY(yaw).translate(tx, 2.25, tz), COL.canopy[i]));
    }
    text.push(quad(2.6, 1.3, UV.tent(i), tx + hw + 0.17, 1.95, tz, Math.PI / 2));
  });

  // Feather flags: 16 a few metres inside the Ground's edge, plus pairs at the corners of the courts.
  const flag = (fx: number, fz: number, yaw: number, color: string) => {
    solid.push(paint(pole(0.04, 4.2, fx, fz), COL.pole));
    // a tall feather: a quad with a slanted top, as two triangles
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 1.0, 0, 0.75, 1.2, 0, 0, 4.1, 0, 0.75, 1.2, 0, 0.85, 3.4, 0, 0, 4.1, 0], 3));
    g.computeVertexNormals();
    fabric.push(paint(g.rotateY(yaw).translate(fx, 0, fz), color));
  };
  const ring = ctx.place.ring ?? [];
  const FLAGS = 16;
  for (let i = 0; i < FLAGS && ring.length; i++) {
    const p = ring[Math.floor((i / FLAGS) * ring.length)];
    const dx = cx - p[0], dz = cz - p[1], d = Math.hypot(dx, dz) || 1;
    flag(p[0] + (dx / d) * 4.5, p[1] + (dz / d) * 4.5, Math.atan2(dx, dz) + Math.PI / 2, COL.flags[i % COL.flags.length]);
  }
  COURT_FLAGS.forEach(([x, z], i) => flag(...ctx.places.freeNear([x, z], 3), i * 1.3, COL.flags[(i + 2) % COL.flags.length]));

  // Scoreboard on the east touchline, facing west (towards the tents and the crowd).
  const [bx, bz] = at(37, 0);
  for (const s of [-1, 1]) solid.push(paint(box(0.25, 6.4, 0.25, bx + 0.2, 3.2, bz + s * 3.2), COL.leg));
  solid.push(paint(box(0.3, 3.4, 7.0, bx + 0.12, 4.4, bz), COL.board));
  text.push(quad(6.6, 2.48, UV.board, bx - 0.05, 4.4, bz, -Math.PI / 2));

  // Play spots: behind the batting crease, and the penalty spot in front of the SAC1 goal.
  const spots: { game: Game; at: Vec2; icon: number }[] = [
    { game: 'cricket', at: at(1.6, 11.6), icon: 0 },
    { game: 'penalty', at: at(0, 37), icon: 1 },
  ];
  for (const s of spots) {
    solid.push(paint(pole(0.03, 1.6, s.at[0], s.at[1]), COL.pole));
    text.push(quad(1.1, 1.1, UV.icon(s.icon), s.at[0], 2.2, s.at[1], 0), quad(1.1, 1.1, UV.icon(s.icon), s.at[0], 2.2, s.at[1], Math.PI / 2));
  }

  // ---- meshes
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = ATLAS;
  const g2 = canvas.getContext('2d')!;
  drawStatic(g2);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const solidMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const fabricMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const textMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.05, side: THREE.FrontSide, toneMapped: false });
  const ringMat = new THREE.MeshBasicMaterial({ color: '#f2c14e', transparent: true, opacity: 0.7, depthWrite: false });
  const solidMesh = new THREE.Mesh(mergeGeometries(solid), solidMat);
  const fabricMesh = new THREE.Mesh(mergeGeometries(fabric), fabricMat);
  const textMesh = new THREE.Mesh(mergeGeometries(text), textMat);
  const ringGeo = mergeGeometries(spots.map((s) => new THREE.RingGeometry(PLAY_R - 0.35, PLAY_R, 32).rotateX(-Math.PI / 2).translate(s.at[0], 0.13, s.at[1])));
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  solidMesh.castShadow = fabricMesh.castShadow = true;
  for (const g of [...solid, ...fabric, ...text]) g.dispose();
  const group = new THREE.Group();
  group.name = 'event-concours';
  group.add(solidMesh, fabricMesh, textMesh, ringMesh);
  ctx.scene.add(group);

  // The crowd stands between the tents and the west touchline, watching.
  ctx.setCrowd(at(-35, 0), 8, ctx.def.crowd.share);

  // ---- scoreboard state
  const day = Math.floor(Date.now() / 864e5);
  const list = fixtures(day);
  let boardKey = '', boardT = 0, playT = 0;
  const refreshBoard = () => {
    const h = ctx.hour(), w = ctx.def.window ?? [7, 19];
    const pinned = PIN === 'cricket' || PIN === 'football' || PIN === 'final';
    const final = PIN === 'final' || (!pinned && h >= w[1] - 1.5);
    const fx = final ? 0 : Math.floor(playT / FIXTURE_S);
    let f = list[fx % list.length];
    if (PIN === 'cricket' || PIN === 'football') f = list.find((x) => x.sport === PIN)!;
    if (final) f = { sport: 'football', a: wingLabels[0], b: wingLabels[3] }; // matches the "A wing vs D wing" line
    const t = pinned ? 0.72 : final ? Math.min(1, (h - (w[1] - 1.5)) / 1.4) : (playT % FIXTURE_S) / FIXTURE_S;
    const s = score(f, fx * 31 + day, t);
    const key = `${f.sport}|${f.a}|${f.b}|${s.left}|${s.right}|${s.clock}|${final}`;
    if (key === boardKey) return;
    boardKey = key;
    drawBoard(g2, f, s, final);
    tex.needsUpdate = true;
  };
  refreshBoard();

  // ---- play prompt (reuses the systems prompt style), E or tap
  const hud = document.getElementById('hud') ?? document.body;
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
    if (e.code !== 'KeyI' || !here || e.repeat) return;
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

  return {
    update(dt, time, player) {
      playT += dt;
      if ((boardT -= dt) <= 0) { boardT = BOARD_CHECK_S; refreshBoard(); }
      ringMat.opacity = 0.45 + Math.sin(time * 3) * 0.25;
      let next: Game | null = null;
      for (const s of spots) if (Math.hypot(player.x - s.at[0], player.z - s.at[1]) < PLAY_R) next = s.game;
      if (next !== here) {
        here = next;
        btn.hidden = !here;
        if (here) btn.innerHTML = `<kbd>I</kbd> ${TEXT.icon[here]} ${TEXT.prompt[here]}`;
      }
    },
    dispose() {
      ctx.scene.remove(group);
      for (const m of [solidMesh, fabricMesh, textMesh, ringMesh]) m.geometry.dispose();
      for (const m of [solidMat, fabricMat, textMat, ringMat]) m.dispose();
      tex.dispose();
      window.removeEventListener('keydown', onKey);
      btn.remove();
    },
  };
}
