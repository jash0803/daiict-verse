/**
 * E4 · Cricket (`?game=cricket`, or the 🏏 batting-crease spot at Concours). One over: 6 balls on the real
 * 22-yard strip in the middle of the Ground. Time the swing; runs come from how close the tap is to the moment
 * the ball reaches the bat: ±45 ms six, ±85 ms four, ±130 ms two, ±180 ms one. Early swings go to the leg side,
 * late ones to the off side. Miss a ball that's on the stumps and you're bowled (0 runs, the over carries on).
 *
 * Input: tap anywhere / Space / Enter / the ● pad button. A timing meter shows the ball's approach.
 * Look (refs/features/cricket-football/web): whites, a navy helmet, orange-red stumps, a red ball, an umpire in a
 * blue tee and red cap at the bowler's end, fielders in whites spread round the Ground.
 *
 * Draw calls while playing: 7 (static fielders + umpire + stumps, batter, bat + arms, bowler, ball, ball shadow,
 * bails). Built on enter(), disposed on exit(); nothing exists outside a round.
 * Debug: `?game=cricket` starts it; `&cricket=bot` swings automatically (for screenshots in slow headless runs).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Minigame, MinigameContext } from './types';

// ---------------------------------------------------------------- text (Hinglish, same tone as lines.ts)
const TEXT = {
  name: 'Concours Nets',
  intro: 'Tap jab ball bat tak pahunche. Perfect timing = chakka!',
  ball: (n: number, type: string, kmh: number) => `Ball ${n}/6 · ${type} · ${kmh} km/h`,
  calls: { 6: 'SIX!', 4: 'FOUR!', 2: '2 RUNS', 1: '1 RUN', 0: 'DOT BALL', W: 'BOWLED!' } as Record<string, string>,
  early: 'Early', late: 'Late', perfect: 'Perfect timing',
  lines: {
    6: ['Chakka! Seedha hostel ke terrace pe 🏢', 'Ball SAC ki chhat pe gayi. Koi laao!', 'Out of the Ground! Peacock dar gaya 🦚', 'Wing group mein clip jaayegi yeh 📲'],
    4: ['Chauka! Boundary rope ne bhi salute kiya', 'Kya timing hai, boss', 'Fielder ne sirf dekha 👀'],
    2: ['Do run, bhaago!', 'Gap mein daala. Smart.'],
    1: ['Ek run. Strike rotate.', 'Bas tick kiya. Chalega.'],
    0: ['Beaten! Ball ne bat ko ignore kiya', 'Leave kiya ya miss? Hum nahi batayenge 🤐'],
    W: ['Bowled! Stumps ud gaye 😵', 'Middle stump gaya. Canteen chalo.', 'Bails Kaka ki dukaan tak gaye'],
  } as Record<string, string[]>,
  over: (runs: number) => runs >= 24 ? 'Over khatam. Kya over tha! 🔥' : runs >= 12 ? 'Over khatam. Decent knock.' : 'Over khatam. Nets mein aur practice?',
};
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

const BOT = new URLSearchParams(location.search).get('cricket') === 'bot';

// ---------------------------------------------------------------- tuning
/** Time windows (seconds from ball-at-bat) → runs. */
const WINDOWS: [number, number][] = [[0.045, 6], [0.085, 4], [0.13, 2], [0.18, 1]];
const SWING_S = 0.3;
const RUNUP_S = 1.3;
/** Ball types. `bounce` and `arrive` are z offsets from the Ground centre (the striker is at +z). T = release → bat. */
const TYPES = [
  { name: 'Good length', T: 1.0, bounce: 3.5, h: 0.75, kmh: 132 },
  { name: 'Yorker', T: 0.92, bounce: 7.9, h: 0.1, kmh: 141 },
  { name: 'Bouncer', T: 0.95, bounce: -1.2, h: 1.5, kmh: 144 },
  { name: 'Slower ball', T: 1.35, bounce: 3.0, h: 0.7, kmh: 104 },
  { name: 'Spinner', T: 1.25, bounce: 4.8, h: 0.65, kmh: 84, turn: 0.35 },
];
type BallType = (typeof TYPES)[number];

const COL = {
  whites: '#f1efe6', pad: '#f7f6f0', helmet: '#1c2b4a', stump: '#d9542b', ball: '#b3121b', bat: '#d9b77a', grip: '#1f2a38',
  umpTee: '#2f86d6', umpCap: '#c8323a', umpPants: '#1d1d22', cap: '#1c2b4a', shoe: '#e9e9e9',
};
const STYLE_ID = 'mg-cricket-style';
const CSS = `
.ck-over{position:absolute;bottom:186px;left:50%;transform:translateX(-50%);display:flex;gap:6px;pointer-events:none}
.ck-over span{width:30px;height:30px;border-radius:50%;display:grid;place-items:center;background:rgba(43,33,27,.45);color:#fff;font:800 14px 'DM Sans',sans-serif;border:2px solid rgba(255,255,255,.5)}
.ck-over span.now{border-color:#f6d28a;box-shadow:0 0 0 3px rgba(246,210,138,.35)}
.ck-over span.r6,.ck-over span.r4{background:#2b8a3e}.ck-over span.rW{background:#c2452f}
.ck-type{position:absolute;bottom:226px;left:50%;transform:translateX(-50%);white-space:nowrap;padding:4px 12px;border-radius:999px;background:rgba(43,33,27,.6);color:#f6efe2;font:700 13px 'DM Sans',sans-serif;pointer-events:none}
.ck-call{position:absolute;top:34%;left:0;right:0;text-align:center;font:900 64px 'DM Sans',sans-serif;color:#fff;text-shadow:0 4px 18px rgba(0,0,0,.55);pointer-events:none;opacity:0}
.ck-call small{display:block;font:700 16px 'DM Sans',sans-serif;opacity:.9;margin-top:2px}
.ck-call.show{animation:ck-pop 1.5s ease-out forwards}.ck-call.r6{color:#f6d28a}.ck-call.rW{color:#ff8a6b}
@keyframes ck-pop{0%{opacity:0;transform:scale(.6)}12%{opacity:1;transform:scale(1.08)}20%{transform:scale(1)}80%{opacity:1}100%{opacity:0}}
.ck-meter{position:absolute;left:50%;bottom:150px;transform:translateX(-50%);width:min(64vw,280px);height:14px;border-radius:999px;background:rgba(43,33,27,.5);border:2px solid rgba(255,255,255,.55);pointer-events:none}
.ck-zone{position:absolute;top:0;bottom:0;border-radius:999px;background:linear-gradient(90deg,#f2c14e,#2b8a3e 30%,#2b8a3e 70%,#f2c14e)}
.ck-dot{position:absolute;top:50%;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;background:radial-gradient(circle at 35% 35%,#ff6b6b,#b3121b);box-shadow:0 0 0 2px #fff}
.ck-hint{position:absolute;left:0;right:0;bottom:118px;text-align:center;color:#fff;font:700 13px 'DM Sans',sans-serif;text-shadow:0 1px 4px rgba(0,0,0,.6);pointer-events:none}
@media (prefers-reduced-motion:reduce){.ck-call.show{animation:none;opacity:1}}
`;

// ---------------------------------------------------------------- geometry helpers (module-local)
const tmpC = new THREE.Color();
function paint(g: THREE.BufferGeometry, color: string): THREE.BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g;
  if (ng !== g) g.dispose();
  for (const k of Object.keys(ng.attributes)) if (k !== 'position' && k !== 'normal') ng.deleteAttribute(k);
  tmpC.set(color);
  const n = ng.getAttribute('position').count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c[i * 3] = tmpC.r; c[i * 3 + 1] = tmpC.g; c[i * 3 + 2] = tmpC.b; }
  ng.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return ng;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
function merge(parts: THREE.BufferGeometry[]) {
  const g = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  return g;
}

interface Kit { shirt: string; pants: string; skin: string; head?: string; arms?: boolean; pads?: boolean }
/** A low-poly person, feet at the origin, facing +z. */
function person(k: Kit): THREE.BufferGeometry[] {
  const p: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    p.push(paint(box(0.15, 0.82, 0.17, s * 0.1, 0.45, 0), k.pants));
    p.push(paint(box(0.16, 0.08, 0.26, s * 0.1, 0.04, 0.04), COL.shoe));
    if (k.pads) p.push(paint(box(0.18, 0.55, 0.08, s * 0.1, 0.42, 0.1), COL.pad));
    if (k.arms !== false) {
      p.push(paint(box(0.1, 0.55, 0.12, s * 0.28, 1.12, 0), k.shirt));
      p.push(paint(box(0.09, 0.1, 0.1, s * 0.28, 0.8, 0), k.skin));
    }
  }
  p.push(paint(box(0.44, 0.6, 0.25, 0, 1.15, 0), k.shirt));
  p.push(paint(new THREE.SphereGeometry(0.13, 10, 8).translate(0, 1.6, 0), k.skin));
  if (k.head) p.push(paint(new THREE.SphereGeometry(0.145, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 1.62, 0), k.head));
  return p;
}
function turned(parts: THREE.BufferGeometry[], yaw: number, x: number, z: number) {
  for (const g of parts) g.rotateY(yaw).translate(x, 0, z);
  return parts;
}

/** The Ground's area centroid: the same centre src/buildings/grounds-sports.ts lays the pitch out from
 *  (Places uses the vertex average, which is a couple of metres off on this oval). */
function groundCentre(ctx: MinigameContext): [number, number] {
  const g = ctx.places.get('ground');
  const ring = g?.ring;
  if (!ring || ring.length < 3) return g ? [g.center[0], g.center[1]] : [ctx.player[0], ctx.player[1]];
  let a = 0, x = 0, z = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x0, z0] = ring[i], [x1, z1] = ring[(i + 1) % ring.length];
    const c = x0 * z1 - x1 * z0;
    a += c; x += (x0 + x1) * c; z += (z0 + z1) * c;
  }
  return [x / (3 * a), z / (3 * a)];
}

// ---------------------------------------------------------------- the game
type Phase = 'intro' | 'runup' | 'flight' | 'shot' | 'done';
type Res = 6 | 4 | 2 | 1 | 0 | 'W';

export function create(ctx: MinigameContext): Minigame {
  const [cx, cz] = groundCentre(ctx);
  const look = ctx.look();
  const REL_Z = cz - 8.6, BAT_Z = cz + 8.45, STUMP_Z = cz + 10.06;

  const group = new THREE.Group();
  group.name = 'mg-cricket';
  const mats: THREE.Material[] = [];
  const mat = () => { const m = new THREE.MeshLambertMaterial({ vertexColors: true }); mats.push(m); return m; };
  const geos: THREE.BufferGeometry[] = [];
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material) => { geos.push(g); const o = new THREE.Mesh(g, m); o.castShadow = true; group.add(o); return o; };

  // Static: fielders, umpire, both sets of orange stumps (drawn over the Ground's pale ones).
  const st: THREE.BufferGeometry[] = [];
  const FIELD: [number, number][] = [[-17, -18], [19, -16], [-29, 3], [27, 6], [-11, -38], [13, -40], [1, -50], [-25, -28], [24, -31]];
  const fielder = { shirt: COL.whites, pants: COL.whites, skin: '#b98a63', head: COL.cap };
  for (const [dx, dz] of FIELD) {
    const x = cx + dx, z = cz + dz;
    st.push(...turned(person({ ...fielder, skin: pick(['#b98a63', '#8d5f3f', '#c99b77']) }), Math.atan2(cx - x, BAT_Z - z), x, z));
  }
  st.push(...turned(person({ shirt: COL.umpTee, pants: COL.umpPants, skin: '#a8754f', head: COL.umpCap }), 0, cx + 0.95, cz - 11.6));
  for (const sz of [STUMP_Z, cz - 10.06]) for (const x of [-0.115, 0, 0.115]) st.push(paint(new THREE.CylinderGeometry(0.022, 0.022, 0.72, 6).translate(cx + x, 0.47, sz), COL.stump));
  st.push(paint(box(0.26, 0.03, 0.035, cx, 0.845, cz - 10.06), COL.stump));
  mesh(merge(st), mat());

  // Batter (no arms: they move with the bat), facing the bowler (-z), standing just leg-side of the stumps.
  const BX = cx - 0.38;
  const batter = mesh(merge(turned(person({ shirt: COL.whites, pants: COL.whites, skin: look.skin, head: COL.helmet, arms: false, pads: true }), Math.PI, 0, 0)), mat());
  batter.position.set(BX, 0, BAT_Z + 0.35);
  // Bat + arms, pivoting at the hands. Blade hangs down (-y); rotation.x > 0 swings it towards the bowler.
  const batGeo = merge([
    paint(box(0.11, 0.62, 0.05, 0, -0.62, 0), COL.bat),
    paint(box(0.05, 0.3, 0.05, 0, -0.16, 0), COL.grip),
    paint(box(0.1, 0.42, 0.1, -0.12, 0.2, 0.02), COL.whites),
    paint(box(0.1, 0.42, 0.1, 0.12, 0.2, 0.02), COL.whites),
    paint(box(0.16, 0.08, 0.1, 0, 0.0, 0), COL.pad),
  ]);
  const bat = mesh(batGeo, mat());
  bat.position.set(BX + 0.22, 0.98, BAT_Z + 0.25);

  // Bowler in whites with a cap.
  const bowler = mesh(merge(person({ shirt: COL.whites, pants: COL.whites, skin: '#8d5f3f', head: COL.cap })), mat());
  // Ball, its shadow and the striker's bails.
  const ballMat = new THREE.MeshLambertMaterial({ color: COL.ball, emissive: '#3a0508' });
  mats.push(ballMat);
  const ball = mesh(new THREE.SphereGeometry(0.075, 12, 8), ballMat);
  const shadowMat = new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.35, depthWrite: false });
  mats.push(shadowMat);
  const shadow = mesh(new THREE.CircleGeometry(0.09, 12).rotateX(-Math.PI / 2), shadowMat);
  shadow.castShadow = false;
  const bailMat = new THREE.MeshLambertMaterial({ color: COL.stump });
  mats.push(bailMat);
  const bails = mesh(new THREE.BoxGeometry(0.26, 0.03, 0.035), bailMat);
  const resetBails = () => { bails.position.set(cx, 0.845, STUMP_Z); bails.rotation.set(0, 0, 0); };

  // ---- DOM
  const ui = document.createElement('div');
  ui.innerHTML = `<div class="ck-over">${'<span></span>'.repeat(6)}</div><div class="ck-type"></div>
    <div class="ck-call"></div><div class="ck-meter" hidden><div class="ck-zone"></div><div class="ck-dot"></div></div>
    <div class="ck-hint">${matchMedia('(hover: hover) and (pointer: fine)').matches ? 'Space / click = swing' : 'Tap anywhere = swing'}</div>`;
  const dots = [...ui.querySelectorAll<HTMLSpanElement>('.ck-over span')];
  const typeEl = ui.querySelector<HTMLDivElement>('.ck-type')!;
  const callEl = ui.querySelector<HTMLDivElement>('.ck-call')!;
  const meter = ui.querySelector<HTMLDivElement>('.ck-meter')!;
  const zone = ui.querySelector<HTMLDivElement>('.ck-zone')!;
  const dot = ui.querySelector<HTMLDivElement>('.ck-dot')!;
  const hint = ui.querySelector<HTMLDivElement>('.ck-hint')!;

  // ---- state
  let phase: Phase = 'intro', t = 0, n = 0, runs = 0, sixes = 0, fours = 0, wkts = 0;
  let cur: BallType = TYPES[0], line = 0, swingAt = -1, swingT = -1, kmh = 0;
  let botAt = 0;
  const results: Res[] = [];
  // Shot flight.
  const p0 = new THREE.Vector3(), dir = new THREE.Vector3();
  let shot = { dist: 0, apex: 0, dur: 1, roll: false };
  const bailV = new THREE.Vector3();
  const order = [...TYPES].sort(() => Math.random() - 0.5);
  order.push(pick(TYPES));
  // Camera.
  const camPos = new THREE.Vector3(cx + 1.3, 4.3, cz + 18.5);
  const baseLook = new THREE.Vector3(cx, 0.2, cz - 3);
  const lookAt = baseLook.clone();
  const tmp = new THREE.Vector3();

  const call = (r: Res, sub: string) => {
    callEl.className = `ck-call r${r}`;
    callEl.innerHTML = `${TEXT.calls[String(r)]}<small></small>`;
    callEl.querySelector('small')!.textContent = sub;
    void callEl.offsetWidth;
    callEl.classList.add('show');
  };
  const paintOver = () => dots.forEach((d, i) => {
    const r = results[i];
    d.textContent = r === undefined ? '' : r === 0 ? '•' : String(r);
    d.className = `${r === undefined ? '' : `r${r}`}${i === results.length && phase !== 'done' ? ' now' : ''}`;
  });
  const hudLine = () => ctx.hud(`🏏 ${runs}/${wkts} · ${Math.min(6, n)}/6`);

  const nextBall = () => {
    if (n >= 6) {
      phase = 'done'; t = 0;
      typeEl.textContent = TEXT.over(runs);
      paintOver();
      return;
    }
    cur = order[n];
    n++;
    line = (Math.random() - 0.5) * 0.7;
    kmh = cur.kmh + Math.round((Math.random() - 0.5) * 6);
    swingAt = -1; swingT = -1;
    phase = 'runup'; t = 0;
    typeEl.textContent = TEXT.ball(n, cur.name, kmh);
    meter.hidden = true;
    ball.visible = shadow.visible = false;
    resetBails();
    bat.rotation.set(-0.25, 0, 0);
    paintOver();
    hudLine();
  };

  /** Ball position at time s after release (until it reaches the bat, then it carries on). */
  const ballAt = (s: number, out: THREE.Vector3) => {
    const T = cur.T, bz = cz + cur.bounce;
    const tb = T * (bz - REL_Z) / (BAT_Z - REL_Z);
    const turn = (cur as { turn?: number }).turn ?? 0;
    const x0 = cx - 0.35, x1 = cx + line;
    const k = s / T;
    const x = x0 + (x1 - x0) * k + (k > tb / T ? turn * (k - tb / T) * Math.sign(line || 1) * 0.5 : 0);
    const z = REL_Z + (BAT_Z - REL_Z) * k;
    let y: number;
    if (s <= tb) { const u = s / tb; y = 2.15 + (0.04 - 2.15) * u * u; }
    else { const u = (s - tb) / Math.max(0.05, T - tb); y = 0.04 + (cur.h - 0.04) * Math.sqrt(Math.min(u, 1.6)) + (u > 1 ? -(u - 1) * 0.4 : 0); }
    return out.set(x, Math.max(0.04, y), z);
  };

  const finishBall = (r: Res, sub: string) => {
    results.push(r);
    if (r === 'W') wkts++;
    else { runs += r; if (r === 6) sixes++; if (r === 4) fours++; }
    call(r, sub);
    ctx.toast(pick(TEXT.lines[String(r)]), r === 'W' ? '😵' : r === 6 ? '🚀' : r === 4 ? '🔥' : '🏏');
    phase = 'shot'; t = 0;
    meter.hidden = true;
    paintOver();
    hudLine();
  };

  const swing = () => {
    if (swingAt >= 0 || (phase !== 'flight' && phase !== 'runup')) return;
    swingAt = phase === 'flight' ? t : -0.5; // a swing during the run-up is hopelessly early
    swingT = 0;
    hint.hidden = true;
  };

  /** Judge the swing once the ball has passed (or been hit). */
  const judge = () => {
    const err = swingAt < 0 ? Infinity : swingAt - cur.T;
    const a = Math.abs(err);
    const w = WINDOWS.find(([lim]) => a <= lim);
    ballAt(cur.T, p0);
    if (w) {
      const r = w[1] as Res;
      const side = Math.sign(err) || (Math.random() < 0.5 ? -1 : 1);
      const ang = side * (0.12 + Math.min(1, a / 0.18) * 1.1) + (Math.random() - 0.5) * 0.25;
      dir.set(Math.sin(ang), 0, -Math.cos(ang));
      shot = r === 6 ? { dist: 92, apex: 24, dur: 2.4, roll: false }
        : r === 4 ? { dist: 72, apex: 1.2, dur: 1.9, roll: true }
        : r === 2 ? { dist: 40, apex: 7, dur: 1.7, roll: false }
        : { dist: 20, apex: 0.5, dur: 1.3, roll: true };
      const timing = a <= WINDOWS[0][0] ? TEXT.perfect : `${err < 0 ? TEXT.early : TEXT.late} ${Math.round(a * 1000)} ms`;
      finishBall(r, timing);
      return;
    }
    const onStumps = Math.abs(line) < 0.16 && cur.h < 0.95;
    dir.set(0, 0, 1);
    shot = { dist: 5, apex: 0, dur: 0.5, roll: true };
    if (onStumps) {
      bailV.set((Math.random() - 0.5) * 3, 3.5, 4);
      finishBall('W', swingAt < 0 ? 'No shot offered' : `${err < 0 ? TEXT.early : TEXT.late} ${Math.min(999, Math.round(a * 1000))} ms`);
    } else finishBall(0, swingAt < 0 ? 'Left alone' : `${err < 0 ? TEXT.early : TEXT.late} ${Math.min(999, Math.round(a * 1000))} ms`);
  };

  return {
    name: TEXT.name, icon: '🏏', unit: 'runs',
    enter() {
      if (!document.getElementById(STYLE_ID)) document.head.appendChild(Object.assign(document.createElement('style'), { id: STYLE_ID, textContent: CSS }));
      ctx.root.appendChild(ui);
      ctx.scene.add(group);
      ctx.pad(['action']);
      ball.visible = shadow.visible = false;
      bowler.position.set(cx - 0.4, 0, cz - 22);
      resetBails();
      hudLine();
      paintOver();
      typeEl.textContent = 'Concours · 1 over';
      ctx.toast(TEXT.intro, '🏏');
    },

    update(dt, time, input) {
      t += dt;
      if (input.taps.length || input.pressed('action')) swing();
      if (BOT && phase === 'flight' && swingAt < 0 && t >= botAt) swing();

      // Bat animation: backlift while the ball comes, swing through when pressed.
      if (swingT >= 0) {
        swingT += dt;
        const u = Math.min(1, swingT / SWING_S);
        bat.rotation.x = -1.4 + (2.3 + 1.4) * (1 - (1 - u) * (1 - u));
        bat.rotation.y = 0.5 * u;
      } else if (phase === 'flight' || (phase === 'runup' && t > RUNUP_S * 0.6)) {
        bat.rotation.x += (-1.4 - bat.rotation.x) * Math.min(1, dt * 8);
      } else if (phase !== 'shot') {
        bat.rotation.x = -0.25 + Math.sin(time * 4) * 0.08; // tapping the crease
      }

      switch (phase) {
        case 'intro':
          if (t > 1.4) nextBall();
          break;
        case 'runup': {
          const u = Math.min(1, t / RUNUP_S);
          bowler.position.set(cx - 0.4, Math.abs(Math.sin(u * 14)) * 0.12, cz - 22 + (REL_Z - 0.6 - (cz - 22)) * u);
          if (u >= 1) {
            phase = 'flight'; t = 0;
            ball.visible = shadow.visible = true;
            meter.hidden = false;
            const half = (WINDOWS[1][0] / cur.T) * 80;
            zone.style.left = `${80 - half}%`; zone.style.width = `${half * 2}%`;
            botAt = cur.T + (Math.random() - 0.5) * 0.24;
          }
          break;
        }
        case 'flight': {
          bowler.position.z = Math.min(bowler.position.z + dt * 3, REL_Z + 2.5);
          bowler.position.y = 0;
          ballAt(t, ball.position);
          dot.style.left = `${Math.min(100, (t / cur.T) * 80)}%`;
          // Contact (or the ball goes past): decide.
          const hitWindow = swingAt >= 0 && Math.abs(swingAt - cur.T) <= WINDOWS[WINDOWS.length - 1][0];
          if ((hitWindow && t >= cur.T) || t >= cur.T + WINDOWS[WINDOWS.length - 1][0] + 0.02) judge();
          break;
        }
        case 'shot': {
          const u = Math.min(1, t / shot.dur);
          const res = results[results.length - 1];
          if (res === 'W') {
            // ball rattles the stumps and stops; bails fly
            const k = Math.min(1, t / 0.15);
            ball.position.set(p0.x + (cx - p0.x) * k, Math.max(0.04, p0.y * (1 - k) + 0.35 * k), p0.z + (STUMP_Z - 0.1 - p0.z) * k);
            if (t > 0.12 && bails.position.y > 0.03) {
              bailV.y -= 9.8 * dt;
              bails.position.addScaledVector(bailV, dt);
              bails.rotation.x += dt * 12; bails.rotation.z += dt * 7;
              if (bails.position.y < 0.03) bails.position.y = 0.03;
            }
          } else if (res === 0) {
            ball.position.set(p0.x, Math.max(0.04, p0.y - u * 0.6), p0.z + u * 4.5); // into the keeper's zone
          } else {
            const e = shot.roll ? 1 - (1 - u) * (1 - u) : u;
            tmp.copy(p0).addScaledVector(dir, shot.dist * e);
            const y = shot.roll ? Math.abs(Math.sin(u * Math.PI * 3)) * shot.apex * (1 - u) + 0.04
              : p0.y * (1 - u) + 4 * shot.apex * u * (1 - u);
            ball.position.set(tmp.x, Math.max(0.04, y), tmp.z);
          }
          if (t > Math.max(shot.dur, 1.4) + 0.5) nextBall();
          break;
        }
        case 'done':
          if (t > 1.6) { phase = 'intro'; t = -1e9; ctx.finish(); }
          break;
      }
      if (ball.visible) shadow.position.set(ball.position.x, 0.12, ball.position.z);

      // Camera follows big shots a little.
      const follow = phase === 'shot' && results[results.length - 1] !== 'W' ? 0.45 : 0;
      tmp.copy(baseLook).lerp(ball.position, follow);
      lookAt.lerp(tmp, Math.min(1, dt * 3));
    },

    camera(cam) {
      cam.position.copy(camPos);
      cam.lookAt(lookAt);
      return true;
    },

    exit() {
      ctx.scene.remove(group);
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
      ui.remove();
      document.getElementById(STYLE_ID)?.remove();
    },

    score: () => ({ score: runs, detail: `${results.length} balls · ${sixes}×6 · ${fours}×4 · ${wkts} W` }),
    reward: (s) => ({ rupees: Math.min(60, 5 + Math.round(s * 1.5)), xp: 20 + Math.min(40, s) }),
  };
}
