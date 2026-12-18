/**
 * D6 · i.Fest, the tech fest. Loaded by the events engine (src/systems/events.ts) only while i.Fest is live.
 *
 * One stall per technical club (src/content/clubs.ts, `kind: 'tech'`), set up right beside that club's everyday spot:
 *  - a pop-up booth: four poles, a sloped canopy in the club colour, a back banner, a counter with a skirt and a demo
 *    monitor. The club's own standee and members are already there,
 *  - a floating icon over every stall that flips to ✅ once you've visited it,
 *  - a tiny line-follower robot rolling up and down the IEEE counter,
 *  - "i.Fest stall crawl" quest: visit every stall in any order. Each stall's place (`ifest-<id>`) is the club's own
 *    spot, so both have the same 📍 pin. Progress is kept in localStorage (`daiict-verse:ifest`).
 *
 * Plus the shared Ground stage (src/events/shared/ground-stage.ts: south goal, in front of SAC1; owner's call
 * 2026-12-17) in i.Fest blue: a talk set with a podium, two chairs and a coffee table, an LED screen and a banner.
 *
 * Draw calls: 5 (solid frames + stage, fabric, text atlas, robot, stage screen). Nothing is built while i.Fest isn't live.
 * Debug: `?event=ifest` (engine flag) forces the fest; `?ifest=reset` forgets which stalls you've visited.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { QUESTS } from '../systems/quests';
import { load } from '../systems/save';
import { CLUBS } from '../content/clubs';
import type { EventContext, EventStage } from '../systems/events';
import type { Vec2 } from '../world/geo';
import { STAGE, groundStage, stageShell } from './shared/ground-stage';

// ---------------------------------------------------------------- text (Hinglish, same tone as lines.ts)
// The booth pitches are invented for this game.
const PITCH: Record<string, [tag: string, line: string]> = {
  pclub: ['DEBUG IN 60 SEC', '"Mere laptop pe toh chalta tha." Senior ne dekha: semicolon.'],
  dsc: ['FREE STICKERS!', 'Teen stickers mile! Laptop ab 60% sticker, 40% laptop.'],
  mstc: ['TRY THE VR DEMO', 'VR pehna, LT3 mein pahunch gaya. Wahan bhi attendance lag rahi thi.'],
  ieee: ['LINE-FOLLOWER DEMO', 'Robot line follow kar raha hai. Meri life koi line follow nahi karti.'],
  ai: ['ROAST MY MODEL', 'Model 99% accurate tha. Training data pe.'],
  cins: ['CAPTURE THE FLAG', 'Apna password dikhaya. Unhone kaha "password123" mat rakho.'],
  ehc: ['BLINK AN LED', 'LED blink hua! Do ghante, ek resistor, poori khushi.'],
  research: ['POSTER SESSION', '"Future work" matlab jo humse nahi hua.'],
};
interface StallText { id: string; club: string; tag: string; icon: string; color: string; line: string }
const STALLS_TEXT: StallText[] = CLUBS.filter((c) => c.kind === 'tech').map((c) => {
  const [tag, line] = PITCH[c.id] ?? ['SAY HELLO', `${c.name} ka stall done!`];
  return { id: c.id, club: c.name, tag, icon: c.icon, color: c.color, line };
});
const TEXT = {
  quest: {
    title: 'i.Fest stall crawl',
    blurb: 'Har tech club ke spot pe ek stall. Goodies khatam hone se pehle pahunch!',
    steps: STALLS_TEXT.map((_, i) => `Visit the i.Fest stalls (${i}/${STALLS_TEXT.length})`),
  },
  done: 'Saare stalls done! Bag bhar gaya stickers se.',
  again: 'Already visited. Goodies wapas nahi milenge 😅',
};

// ---------------------------------------------------------------- layout
const SW = 3.2, SD = 2.4;   // stall width (along the path) and depth
const VISIT_R = 3;          // arrival radius round the club spot
/** Candidate stall centres in the club rep's frame, best first: [sideways (+ = their standee side), forward]. */
const BESIDE: [number, number][] = [[3.7, -0.5], [-4.3, -0.5], [0, -2.4], [3.7, -2.6], [-4.3, -2.6], [5.4, -0.5], [-6, -0.5]];
const KEY = 'daiict-verse:ifest';

/** A spot for a stall next to the club spot `at`: the candidate with the most clear ground, away from other clubs. */
function beside(places: EventContext['places'], at: Vec2, face: number, taken: Vec2[]): Vec2 {
  const fx = Math.sin(face), fz = Math.cos(face), rx = Math.cos(face), rz = -Math.sin(face);
  let best: Vec2 = at, bs = -Infinity;
  for (const [side, fwd] of BESIDE) {
    const c: Vec2 = [at[0] + rx * side + fx * fwd, at[1] + rz * side + fz * fwd];
    let score = 0;
    for (const u of [-SW / 2, 0, SW / 2]) for (const v of [-SD / 2, 0, SD / 2]) {
      const p: Vec2 = [c[0] + rx * u + fx * v, c[1] + rz * u + fz * v];
      if (places.freeNear(p) === p) score++; // freeNear hands back the same point when it's clear
    }
    if (taken.some((t) => Math.hypot(t[0] - c[0], t[1] - c[1]) < 3.4)) score -= 9;
    if (score > bs) { bs = score; best = c; }
    if (score === 9) break;
  }
  return best;
}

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
// Rows: stall banners 2 × 4 of 512 × 192 (0–768), demo screens 4 × 128 × 77 (y 768), stall icons 8 × 88 × 88 (y 900).
const ATLAS = 1024;
const cell = (x: number, y: number, w: number, h: number): [number, number, number, number] =>
  [x / ATLAS, 1 - (y + h) / ATLAS, (x + w) / ATLAS, 1 - y / ATLAS];
const R = {
  banner: (i: number) => [(i % 2) * 512, Math.floor(i / 2) * 192, 512, 192],
  screen: (i: number) => [i * 128, 768, 128, 77],
  icon: (i: number) => [i * 90, 900, 88, 88],
} as const;
const UV = (r: readonly number[]) => cell(r[0], r[1], r[2], r[3]);
const SANS = '"DM Sans", system-ui, sans-serif';
const EMOJI = 'system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif';

function drawStatic(g: CanvasRenderingContext2D) {
  g.textAlign = 'center'; g.textBaseline = 'middle';
  STALLS_TEXT.forEach((s, i) => {
    // back banner
    const [bx, by, bw, bh] = R.banner(i);
    g.fillStyle = s.color; g.fillRect(bx, by, bw, bh);
    g.fillStyle = '#ffffff22'; g.fillRect(bx, by + bh - 50, bw, 50);
    g.font = `96px ${EMOJI}`; g.fillText(s.icon, bx + 70, by + 72);
    g.textAlign = 'left'; g.fillStyle = '#fff';
    g.font = `800 ${s.club.length > 18 ? 34 : 42}px ${SANS}`; g.fillText(s.club, bx + 130, by + 72, bw - 150);
    g.textAlign = 'center'; g.font = `800 30px ${SANS}`; g.fillText(s.tag, bx + bw / 2, by + bh - 25, bw - 30);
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

  const clubSpots = STALLS_TEXT.map((s) => ctx.places.get(`club-${s.id}`)!);
  const centres: Vec2[] = [];
  STALLS_TEXT.forEach((s, i) => {
    const spot = clubSpots[i], yaw = spot.face ?? 0; // face the way the club rep does: local +z → forward
    const others = [...centres, ...clubSpots.filter((p) => p !== spot).map((p) => p.center)];
    const at = beside(ctx.places, spot.center, yaw, others);
    centres.push(at);
    front.push(spot.center);
    const face: Vec2 = [Math.sin(yaw), Math.cos(yaw)];
    const sp = { at, face, screen: i % 4, robot: s.id === 'ieee' };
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
    // floating icon over the canopy: two crossed quads so it reads from any side
    text.push(put(quad(0.9, 0.9, UV(R.icon(i)), 0, 3.25, 0)), put(quad(0.9, 0.9, UV(R.icon(i)), 0, 3.25, 0, Math.PI)));
    text.push(put(quad(0.9, 0.9, UV(R.icon(i)), 0, 3.25, 0, Math.PI / 2)), put(quad(0.9, 0.9, UV(R.icon(i)), 0, 3.25, 0, -Math.PI / 2)));
    if (sp.robot) {
      const rx = Math.cos(yaw), rz = -Math.sin(yaw); // local +x in world
      robotBase = new THREE.Vector3(sp.at[0] + sp.face[0] * 0.55 + rx * 0.55, 0.99, sp.at[1] + sp.face[1] * 0.55 + rz * 0.55);
      robotDir = new THREE.Vector3(rx, 0, rz);
    }
  });

  // ---- the shared Ground stage, i.Fest decoration (a talk set)
  const groundRing = ctx.places.get('ground')?.ring;
  const pose = groundRing ? groundStage(groundRing) : null;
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

  ctx.setCrowd(clubSpots[0].center, ctx.def.crowd.radius, ctx.def.crowd.share);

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
    ctx.toast(s.line, s.icon);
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

  return {
    update(_dt, time, player) {
      for (; pending > 0; pending--) markNearest(player.x, player.z);
      if (finished) { finished = false; ctx.toast(TEXT.done, '💻'); }
      if (robot.visible) {
        const t = Math.sin(time * 0.9) * 0.4;
        robot.position.copy(robotBase).addScaledVector(robotDir, t);
        robot.rotation.y = Math.atan2(robotDir.x, robotDir.z) - Math.PI / 2 + (Math.cos(time * 0.9) < 0 ? Math.PI : 0);
      }
      // cheap: only the front spots, and only a toast on entering one you've already done
      let now = -1;
      for (let i = 0; i < front.length; i++) if (Math.abs(front[i][0] - player.x) < VISIT_R && Math.abs(front[i][1] - player.z) < VISIT_R) { now = i; break; }
      if (now !== inside) {
        inside = now;
        if (now >= 0 && visited.has(STALLS_TEXT[now].id) && !nagged.has(now)) { nagged.add(now); ctx.toast(TEXT.again, STALLS_TEXT[now].icon); }
      }
    },
    dispose() {
      ctx.scene.remove(group);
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
