/**
 * Volleyball rally (`?game=volleyball`, or the 🏐 ring at the SAC1 end of the volleyball courts west of SAC1).
 * 1-on-1 on the north court (src/buildings/grounds-sports.ts, 9 × 18 m, net 2.43 m). You play the SAC1 half.
 * First to 7 points wins, and your score is the points you win.
 *
 * Input:
 *  - **Move:** drag a finger on the court (you run to that spot), or use the ◀▲▼▶ pad / arrows.
 *  - **Hit:** tap, Space or ●, while the ball is in reach (your ring turns green). Hit it high (≥ 2.2 m, front
 *    half) for a **spike**, mid height for a **bump**, or low for a **dig** (a dig can end up in the net). Holding ◀ or ▶
 *    as you hit aims it at that sideline.
 *  - **Serve:** the ball goes up by itself. Hit near the top of the toss for a hard serve. If you let it drop, it's a fault.
 *  - **Leave it:** if the gold landing marker is outside the lines, don't play it. Out = your point.
 * The opponent (navy jersey) reads bumps easily, struggles with spikes to the sidelines, and slips more the longer a rally goes.
 *
 * Draw calls while playing: 6 (you, opponent, ball, shadow, landing marker, reach ring). Built on enter(), disposed on exit().
 * Debug: `?game=volleyball` starts it, and `&volleyball=bot` plays your side by itself (for screenshots).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { volleyballCourt } from '../buildings/grounds-sports';
import type { Minigame, MinigameContext } from './types';

// ---------------------------------------------------------------- text
const TEXT = {
  name: 'Volleyball Rally',
  intro: 'Court pe drag karke bhaago, ball paas aaye (ring green) tab tap karo. Upar = spike!',
  introKeys: 'Arrows se bhaago, Space se maaro. Upar ball pe maaro = spike.',
  serveMe: 'Tumhara serve · ball upar jaaye tab maaro',
  serveOpp: 'Unka serve · ready raho',
  calls: { spike: 'SPIKE!', ace: 'ACE!', point: 'POINT!', lost: 'POINT GAYA', out: 'OUT!', net: 'NET!', fault: 'FAULT' } as Record<string, string>,
  lines: {
    spike: ['Spike! Murram tak hil gaya 💥', 'Seedha zameen mein gaad diya 🔨', 'SAC1 waale bhi ruk ke dekh rahe hain'],
    kill: ['Point! Unhone sirf dekha 👀', 'Kya placement hai 🎯', 'Line pe! Chalk udd gaya'],
    ace: ['Ace! Serve hi kaafi tha 🚀', 'Unhe pata bhi nahi chala'],
    leave: ['Smart leave! Bahar tha 👌', 'Chhod diya, aur out nikla 😎'],
    oppOut: ['Unka shot bahar! Free point', 'Wall ki taraf maar diya 😂'],
    lost: ['Ball gir gaya 😩', 'Thoda late the', 'Ring green hone do, phir maaro'],
    net: ['Net mein! Thoda upar maaro', 'Dig neeche se uthao, bhai'],
    fault: ['Serve fault, ball gira diya', 'Toss ke upar pe maaro'],
    wrongLeave: ['Andar tha! Chhodna nahi tha 😬'],
  } as Record<string, string[]>,
  end: (me: number, opp: number) => me > opp ? (opp === 0 ? 'Clean sweep 7–0! Concours team mein lo isse 🏆' : 'Match jeet gaye! 🏐') : 'Match haar gaye. Rematch?',
};
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const BOT = new URLSearchParams(location.search).get('volleyball') === 'bot';

// ---------------------------------------------------------------- tuning (metres; court 9 × 18, net 2.43)
const HW = 4.5, HL = 9, NET = 2.43, BALL_R = 0.105, G = 9.8;
const TO_WIN = 7;
const REACH = 1.25, RUN = 5.5, ASSIST = 1.3, OPP_RUN = 5;
const COL = { opp: '#24365e', oppPants: '#1b1b1b', oppSkin: '#8d5f3f', ball: '#f4f1e8', b1: '#f2c14e', b2: '#2c5aa0' };
const STYLE_ID = 'mg-volleyball-style';
const CSS = `
.vb-score{position:absolute;top:58px;left:50%;transform:translateX(-50%);display:flex;gap:10px;align-items:center;padding:6px 14px;border-radius:999px;background:rgba(43,33,27,.6);color:#f6efe2;font:800 18px 'DM Sans',sans-serif;pointer-events:none}
.vb-score small{font:700 11px 'DM Sans',sans-serif;opacity:.75;text-transform:uppercase;letter-spacing:.06em}
.vb-type{position:absolute;bottom:196px;left:50%;transform:translateX(-50%);white-space:nowrap;padding:4px 12px;border-radius:999px;background:rgba(43,33,27,.6);color:#f6efe2;font:700 13px 'DM Sans',sans-serif;pointer-events:none}
.vb-call{position:absolute;top:30%;left:0;right:0;text-align:center;font:900 56px 'DM Sans',sans-serif;color:#fff;text-shadow:0 4px 18px rgba(0,0,0,.55);pointer-events:none;opacity:0}
.vb-call.show{animation:vb-pop 1.3s ease-out forwards}.vb-call.good{color:#f6d28a}.vb-call.bad{color:#ff9b85}
@keyframes vb-pop{0%{opacity:0;transform:scale(.6)}12%{opacity:1;transform:scale(1.08)}20%{transform:scale(1)}80%{opacity:1}100%{opacity:0}}
@media (prefers-reduced-motion:reduce){.vb-call.show{animation:none;opacity:1}}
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
/** A low-poly player, feet at the origin, facing +z, arms forward and down in a ready stance. */
function person(k: { shirt: string; pants: string; skin: string }) {
  const p: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    p.push(paint(box(0.15, 0.36, 0.17, s * 0.1, 0.7, 0), k.pants));
    p.push(paint(box(0.13, 0.46, 0.15, s * 0.1, 0.25, 0), k.skin));
    p.push(paint(box(0.15, 0.08, 0.26, s * 0.1, 0.04, 0.04), '#f1f1f1'));
    p.push(paint(box(0.1, 0.55, 0.12, 0, -0.27, 0).rotateX(-0.7).translate(s * 0.26, 1.4, 0.02), k.shirt));
    p.push(paint(box(0.1, 0.14, 0.12, 0, -0.62, 0).rotateX(-0.7).translate(s * 0.26, 1.4, 0.02), k.skin));
  }
  p.push(paint(box(0.44, 0.6, 0.25, 0, 1.15, 0), k.shirt));
  p.push(paint(new THREE.SphereGeometry(0.13, 10, 8).translate(0, 1.6, 0), k.skin));
  p.push(paint(new THREE.SphereGeometry(0.14, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2.4).translate(0, 1.63, -0.01), '#1b1b1b'));
  return p;
}

// ---------------------------------------------------------------- the game
type Phase = 'intro' | 'serveMe' | 'serveOpp' | 'rally' | 'point' | 'done';
type Who = 'me' | 'opp';
type Shot = 'spike' | 'bump' | 'dig' | 'serve';

export function create(ctx: MinigameContext): Minigame {
  const court = volleyballCourt(1);
  // Game coords: x = screen-right, z = from your baseline (−9) through the net (0) to theirs (+9).
  // The camera looks along +lz, and screen-right is world −lx there.
  const S = -1;
  const o0 = court.toWorld(0, 0), ex = court.toWorld(1, 0), ez = court.toWorld(0, 1);
  const EX = [ex[0] - o0[0], ex[1] - o0[1]], EZ = [ez[0] - o0[0], ez[1] - o0[1]];
  const toW = (x: number, y: number, z: number, out = new THREE.Vector3()) => {
    const w = court.toWorld(S * x, z);
    return out.set(w[0], y, w[1]);
  };
  const toL = (wx: number, wz: number): [number, number] => {
    const dx = wx - o0[0], dz = wz - o0[1];
    return [S * (dx * EX[0] + dz * EX[1]), dx * EZ[0] + dz * EZ[1]];
  };
  const faceYaw = court.yaw; // rotation that turns a +z-facing model to face +lz (towards the net from your side)

  const group = new THREE.Group();
  group.name = 'mg-volleyball';
  const mats: THREE.Material[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, m: THREE.Material, shadow = true) => {
    geos.push(g); mats.push(m);
    const o = new THREE.Mesh(g, m); o.castShadow = shadow; group.add(o); return o;
  };
  const vc = () => new THREE.MeshLambertMaterial({ vertexColors: true });
  const look = ctx.look();
  const meMesh = add(merge(person({ shirt: look.shirt, pants: look.pants, skin: look.skin })), vc());
  const oppMesh = add(merge(person({ shirt: COL.opp, pants: COL.oppPants, skin: COL.oppSkin })), vc());
  const ballMesh = add(merge([
    paint(new THREE.IcosahedronGeometry(BALL_R, 1), COL.ball),
    paint(new THREE.TorusGeometry(BALL_R * 0.98, 0.02, 4, 14), COL.b1),
    paint(new THREE.TorusGeometry(BALL_R * 0.98, 0.02, 4, 14).rotateY(Math.PI / 2), COL.b2),
  ]), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  ballMesh.scale.setScalar(1.6); // drawn bigger than life so it reads on a phone
  const shadow = add(new THREE.CircleGeometry(0.14, 14).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.35, depthWrite: false }), false);
  const markMat = new THREE.MeshBasicMaterial({ color: '#f6d28a', transparent: true, opacity: 0.9, depthWrite: false });
  const marker = add(new THREE.RingGeometry(0.28, 0.4, 24).rotateX(-Math.PI / 2), markMat, false);
  const reachMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.35, depthWrite: false });
  const reachRing = add(new THREE.RingGeometry(REACH - 0.08, REACH, 32).rotateX(-Math.PI / 2), reachMat, false);

  // ---- DOM
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const ui = document.createElement('div');
  ui.innerHTML = `<div class="vb-score"><small>You</small><b data-me>0</b>–<b data-opp>0</b><small>Opp</small></div>
    <div class="vb-type"></div><div class="vb-call"></div>`;
  const meEl = ui.querySelector<HTMLElement>('[data-me]')!, oppEl = ui.querySelector<HTMLElement>('[data-opp]')!;
  const typeEl = ui.querySelector<HTMLDivElement>('.vb-type')!;
  const callEl = ui.querySelector<HTMLDivElement>('.vb-call')!;

  // ---- state
  let phase: Phase = 'intro', t = 0;
  let me = 0, opp = 0, server: Who = 'me';
  let rally = 0, longest = 0, spikes = 0, aces = 0, leaves = 0;
  const pl = { x: 0, z: -7, jump: 0, swing: 0, cd: 0 };
  const op = { x: 0, z: 7, jump: 0, swing: 0, tx: 0, tz: 7 };
  // Ball: ballistic from p0 with velocity v since bt seconds ago.
  const p0 = new THREE.Vector3(), v = new THREE.Vector3(), bp = new THREE.Vector3();
  let bt = 0, live = false;
  /** Who has to play the ball next (null: nobody can, it's dead). */
  let turn: Who | null = null;
  /** Opponent's plan for the ball now in his half. */
  let oppPlan: { hitAt: number; kind: 'spike' | 'bump'; out: boolean } | null = null;
  /** Result already decided (net ball, fault): applied when the ball lands. */
  let doomed: { win: Who; call: string; line: string } | null = null;
  let tossed = false, lastShotSpike = false;
  let cam: THREE.PerspectiveCamera | null = null;
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hitP = new THREE.Vector3();

  const tmp = new THREE.Vector3();
  const pos = (time: number, out: THREE.Vector3) =>
    out.set(p0.x + v.x * time, p0.y + v.y * time - 0.5 * G * time * time, p0.z + v.z * time);
  /** Time (from launch) when the ball reaches height h on the way down. */
  const downAt = (h: number) => {
    const d = v.y * v.y + 2 * G * (p0.y - h);
    return d < 0 ? -1 : (v.y + Math.sqrt(d)) / G;
  };
  const landT = () => downAt(BALL_R);
  /** Launch from `from` to land at (x, z) after about T s, raised until it clears the net with a margin. */
  const launch = (from: THREE.Vector3, x: number, z: number, T: number, overNet = true) => {
    p0.copy(from); bt = 0; live = true;
    for (let i = 0; i < 40; i++, T += 0.05) {
      v.set((x - from.x) / T, (BALL_R - from.y + 0.5 * G * T * T) / T, (z - from.z) / T);
      if (!overNet || Math.sign(from.z) === Math.sign(z)) break;
      const tn = -from.z / v.z;
      if (from.y + v.y * tn - 0.5 * G * tn * tn > NET + 0.25) break;
    }
  };

  const scoreUi = () => {
    meEl.textContent = String(me); oppEl.textContent = String(opp);
    ctx.hud(`🏐 ${me}–${opp} · first to ${TO_WIN}`);
  };
  const call = (key: string, good: boolean) => {
    callEl.className = `vb-call ${good ? 'good' : 'bad'}`;
    callEl.textContent = TEXT.calls[key];
    void callEl.offsetWidth;
    callEl.classList.add('show');
  };

  const point = (win: Who, key: string, line: string) => {
    if (phase === 'point' || phase === 'done') return;
    if (win === 'me') me++; else opp++;
    longest = Math.max(longest, rally);
    server = win;
    turn = null; oppPlan = null; doomed = null;
    call(key, win === 'me');
    ctx.toast(pick(TEXT.lines[line]), win === 'me' ? '🏐' : '😩');
    scoreUi();
    phase = 'point'; t = 0;
  };

  const setupServe = () => {
    if (me >= TO_WIN || opp >= TO_WIN) { phase = 'done'; t = 0; typeEl.textContent = TEXT.end(me, opp); return; }
    rally = 0; live = false; turn = null; oppPlan = null; doomed = null; tossed = false;
    pl.jump = op.jump = pl.swing = op.swing = 0;
    if (server === 'me') {
      phase = 'serveMe'; pl.x = 0.8; pl.z = -9.6; op.x = 0; op.z = 6; op.tx = 0; op.tz = 6;
      typeEl.textContent = TEXT.serveMe;
    } else {
      phase = 'serveOpp'; op.x = op.tx = rnd(-1.5, 1.5); op.z = op.tz = 9.6; pl.x = 0; pl.z = -6.5;
      typeEl.textContent = TEXT.serveOpp;
    }
    t = 0;
  };

  /** The opponent reads the ball you just sent over and decides whether he gets it back. */
  const oppReads = (shot: Shot, power: number) => {
    const tl = landT();
    const sideline = Math.abs(pos(tl, tmp).x) > 2.8 ? 0.13 : 0;
    const base = shot === 'spike' ? 0.4 : shot === 'serve' ? (power > 0.8 ? 0.33 : 0.1) : shot === 'dig' ? 0.05 : 0.1;
    const miss = Math.random() < clamp(base + sideline + rally * 0.025, 0, 0.75);
    let kind: 'spike' | 'bump' = 'bump', h = 1.15;
    if (!miss && Math.random() < 0.18 + rally * 0.03 && downAt(2.5) > 0) { kind = 'spike'; h = 2.5; }
    const hitAt = miss ? tl + 1 : Math.min(tl - 0.02, downAt(h));
    const at = pos(miss ? tl : hitAt, tmp);
    // A miss: he heads for it, but too late (or the wrong way).
    op.tx = miss ? at.x + rnd(-1.4, 1.4) : at.x;
    op.tz = miss ? clamp(at.z + rnd(-1.2, 1.5), 0.6, 10) : at.z;
    oppPlan = { hitAt, kind, out: !miss && Math.random() < 0.1 };
    turn = 'opp';
  };

  const myHit = (aim: number) => {
    pos(bt, bp);
    const y = bp.y;
    const shot: Shot = y >= 2.2 && bp.z > -4.5 ? 'spike' : y < 0.8 ? 'dig' : 'bump';
    const x = clamp(aim !== 0 ? aim * rnd(2.8, 4.1) : rnd(-3.6, 3.6), -4.2, 4.2);
    pl.swing = 1; pl.cd = 0.4;
    if (shot === 'spike') pl.jump = 1;
    rally++;
    if (shot === 'dig' && Math.random() < 0.3) {
      launch(bp, bp.x + rnd(-0.5, 0.5), -0.5, 0.75, false);
      turn = null; doomed = { win: 'opp', call: 'net', line: 'net' };
      return;
    }
    if (shot === 'spike') { spikes++; launch(bp, x, rnd(4.5, 8.3), 0.55); }
    else launch(bp, x, rnd(3, 8.2), shot === 'dig' ? 1.6 : 1.35);
    oppReads(shot, 0);
  };

  const oppHit = (kind: 'spike' | 'bump', out: boolean) => {
    pos(bt, bp);
    op.swing = 1;
    if (kind === 'spike') op.jump = 1;
    rally++;
    let x = rnd(-4, 4), z = -rnd(2.5, 8.3);
    if (out) { if (Math.random() < 0.5) x = Math.sign(x || 1) * rnd(4.9, 5.8); else z = -rnd(9.5, 10.6); }
    launch(bp, x, z, kind === 'spike' ? 0.6 : rnd(1.3, 1.6));
    turn = 'me';
  };

  const inCourt = (x: number, z: number) => Math.abs(x) <= HW + BALL_R && Math.abs(z) <= HL + BALL_R;

  const landed = () => {
    live = false;
    const { x, z } = bp;
    if (doomed) { point(doomed.win, doomed.call, doomed.line); return; }
    if (z < 0) {
      // My half.
      if (inCourt(x, z)) point('opp', 'lost', 'lost');
      else { leaves++; point('me', 'out', 'leave'); }
    } else if (inCourt(x, z)) {
      if (rally === 1 && server === 'me') { aces++; point('me', 'ace', 'ace'); }
      else if (lastShotSpike) point('me', 'spike', 'spike');
      else point('me', 'point', 'kill');
    } else point('me', 'out', 'oppOut');
  };

  const reachable = () => {
    if (turn !== 'me' || !live) return false;
    pos(bt, bp);
    return bp.z < 0.4 && bp.y > 0.35 && bp.y < 3.3 && Math.hypot(bp.x - pl.x, bp.z - pl.z) < REACH;
  };

  return {
    name: TEXT.name, icon: '🏐', unit: 'points',
    enter() {
      if (!document.getElementById(STYLE_ID)) document.head.appendChild(Object.assign(document.createElement('style'), { id: STYLE_ID, textContent: CSS }));
      ctx.root.appendChild(ui);
      ctx.scene.add(group);
      ctx.pad(['left', 'up', 'down', 'right', 'action']);
      marker.visible = false;
      scoreUi();
      typeEl.textContent = 'Volleyball court · first to 7';
      ctx.toast(fine ? TEXT.introKeys : TEXT.intro, '🏐');
    },

    update(dt, time, input) {
      t += dt;
      pl.cd = Math.max(0, pl.cd - dt);

      // ---- your movement: drag on the court, pad/arrows, or a gentle drift towards the ball
      let mx = 0, mz = 0;
      if (input.held('left')) mx -= 1;
      if (input.held('right')) mx += 1;
      if (input.held('up')) mz += 1;
      if (input.held('down')) mz -= 1;
      let goal: [number, number] | null = null;
      if (input.pointer && cam && phase !== 'serveMe') {
        const r = ctx.root.getBoundingClientRect();
        ndc.set(((input.pointer.x) / (r.width || 1)) * 2 - 1, -((input.pointer.y) / (r.height || 1)) * 2 + 1);
        ray.setFromCamera(ndc, cam);
        if (ray.ray.intersectPlane(plane, hitP)) goal = toL(hitP.x, hitP.z);
      }
      // Where the ball will be at a comfy hitting height (for the assist and the bot).
      let want: [number, number] | null = null;
      if (turn === 'me' && live) {
        // The bot goes for spikes when the ball comes down in the front half.
        const hi = downAt(2.4), th = BOT && hi > bt && pos(hi, tmp).z > -4.5 ? hi : downAt(1.2);
        if (th > 0) { pos(th, tmp); if (!BOT || inCourt(tmp.x, tmp.z)) want = [tmp.x, tmp.z - 0.3]; }
      }
      if (BOT && want) goal = want;
      if (phase === 'rally' || phase === 'serveOpp' || phase === 'point') {
        if (mx || mz) {
          const l = Math.hypot(mx, mz);
          pl.x += (mx / l) * RUN * dt; pl.z += (mz / l) * RUN * dt;
        } else if (goal) {
          const dx = goal[0] - pl.x, dz = goal[1] - pl.z, d = Math.hypot(dx, dz);
          if (d > 0.05) { const s = Math.min(d, RUN * dt) / d; pl.x += dx * s; pl.z += dz * s; }
        } else if (want) {
          const dx = want[0] - pl.x, dz = want[1] - pl.z, d = Math.hypot(dx, dz);
          if (d > 0.4) { const s = Math.min(d, ASSIST * dt) / d; pl.x += dx * s; pl.z += dz * s; }
        }
        pl.x = clamp(pl.x, -6, 6); pl.z = clamp(pl.z, -11, -0.45);
      }

      // ---- hit input
      const tapped = input.taps.some((tp) => !(tp.target as HTMLElement | null)?.closest?.('button'));
      let hitPressed = input.pressed('action') || tapped;
      const aim = input.held('left') ? -1 : input.held('right') ? 1 : 0;

      switch (phase) {
        case 'intro':
          if (t > 1.2) setupServe();
          break;

        case 'serveMe': {
          // Toss at 0.7 s; hit it on the way up/down. Hit high = hard serve.
          if (!tossed && t > 0.7) {
            tossed = true; live = true; bt = 0;
            p0.set(pl.x - 0.25, 1.3, pl.z + 0.35); v.set(0, 5.4, 0);
          }
          if (BOT && tossed && bt > 0.5) hitPressed = true;
          if (tossed && live && hitPressed && pl.cd === 0) {
            pos(bt, bp);
            pl.swing = 1; pl.cd = 0.4;
            if (bp.y < 1.0) break;
            const power = clamp((bp.y - 1.3) / 1.45, 0, 1);
            const x = clamp(aim !== 0 ? aim * rnd(2.5, 4) : rnd(-3.8, 3.8), -4.2, 4.2);
            rally = 1; lastShotSpike = false;
            launch(bp, x, rnd(4, 8.4), power > 0.8 ? 0.85 : 1.35);
            oppReads('serve', power);
            phase = 'rally'; t = 0;
            typeEl.textContent = power > 0.8 ? 'Jump serve! 💥' : 'Serve in';
            if (power > 0.8) pl.jump = 1;
          }
          break;
        }

        case 'serveOpp':
          if (!tossed && t > 1.1) {
            tossed = true;
            if (Math.random() < 0.07) {
              // Serve into the net.
              op.swing = 1;
              launch(tmp.set(op.x, 2.2, op.z - 0.3), op.x * 0.5, 0.5, 0.9, false);
              doomed = { win: 'me', call: 'fault', line: 'oppOut' };
              turn = null;
            } else {
              p0.set(op.x, 2.3, op.z - 0.3); v.set(0, 0, 0); bt = 0;
              rally = 0;
              oppHit(Math.random() < 0.25 ? 'spike' : 'bump', Math.random() < 0.06);
            }
            phase = 'rally'; t = 0;
            typeEl.textContent = 'Rally!';
          }
          break;

        case 'rally':
          if (BOT && reachable() && bp.y < 2.5) hitPressed = true;
          if (hitPressed && pl.cd === 0) {
            if (reachable()) {
              pos(bt, bp);
              lastShotSpike = bp.y >= 2.2 && bp.z > -4.5;
              myHit(aim);
              typeEl.textContent = lastShotSpike ? 'Spike!' : `Rally · ${rally}`;
            } else { pl.swing = 1; pl.cd = 0.2; }
          }
          if (turn === 'opp' && oppPlan && bt >= oppPlan.hitAt) { const p = oppPlan; oppPlan = null; lastShotSpike = false; oppHit(p.kind, p.out); }
          break;

        case 'point':
          if (t > 1.6) setupServe();
          break;

        case 'done':
          if (t > 1.8) { phase = 'intro'; t = -1e9; ctx.finish(); }
          break;
      }

      // ---- ball
      if (live) {
        bt += dt;
        pos(bt, bp);
        // Served ball dropped without a hit = fault.
        if (phase === 'serveMe' && bp.y < 0.9 && bt > 0.3) {
          live = false;
          point('opp', 'fault', 'fault');
        } else if (bp.y <= BALL_R && bt > 0.05) {
          bp.y = BALL_R;
          landed();
        }
        ballMesh.position.copy(toW(bp.x, bp.y, bp.z));
        ballMesh.rotation.x += dt * 9; ballMesh.rotation.z += dt * 5;
      } else if (phase === 'serveMe' && !tossed) {
        ballMesh.position.copy(toW(pl.x - 0.25, 1.3, pl.z + 0.35));
      } else if (phase === 'serveOpp') {
        ballMesh.position.copy(toW(op.x, 1.3, op.z - 0.35));
      } else if (phase === 'point' && ballMesh.position.y > BALL_R) {
        ballMesh.position.y = Math.max(BALL_R, ballMesh.position.y - dt * 3);
      }
      shadow.position.set(ballMesh.position.x, 0.13, ballMesh.position.z);

      // Landing marker for balls coming to you.
      marker.visible = live && turn === 'me';
      if (marker.visible) {
        const tl = landT();
        const lp = pos(tl, tmp);
        marker.position.copy(toW(lp.x, 0.13, lp.z));
        marker.scale.setScalar(1 + Math.sin(time * 8) * 0.08);
      }

      // ---- opponent
      if (turn === 'opp' || phase === 'point') {
        const dx = op.tx - op.x, dz = op.tz - op.z, d = Math.hypot(dx, dz);
        if (d > 0.03) { const s = Math.min(d, OPP_RUN * dt) / d; op.x += dx * s; op.z += dz * s; }
      } else if (turn === 'me' && phase === 'rally') {
        // Drift back to base.
        op.tx = clamp(op.x * 0.98, -3, 3); op.tz = 5.5;
        const dx = op.tx - op.x, dz = op.tz - op.z, d = Math.hypot(dx, dz);
        if (d > 0.05) { const s = Math.min(d, 2.5 * dt) / d; op.x += dx * s; op.z += dz * s; }
      }

      // ---- poses
      const ok = reachable();
      reachMat.color.set(ok ? '#7ee081' : '#ffffff');
      reachMat.opacity = ok ? 0.85 : 0.3;
      reachRing.visible = phase === 'rally' || phase === 'serveOpp';
      reachRing.position.copy(toW(pl.x, 0.12, pl.z));
      for (const [m, s, face] of [[meMesh, pl, 0], [oppMesh, op, Math.PI]] as const) {
        s.jump = Math.max(0, s.jump - dt * 1.8);
        s.swing = Math.max(0, s.swing - dt * 4);
        m.position.copy(toW(s.x, Math.sin(s.jump * Math.PI) * 0.6, s.z));
        m.rotation.set(-s.swing * 0.35 * (face ? -1 : 1), faceYaw + face, 0, 'YXZ');
      }
    },

    camera(c) {
      cam = c;
      const hf = Math.atan(Math.tan(THREE.MathUtils.degToRad(c.fov / 2)) * c.aspect);
      const d = clamp((HW + 1.6) / Math.tan(hf), 11.5, 24);
      // Behind your baseline, a little up, following you sideways a touch.
      const px = clamp(pl.x * 0.3, -1.5, 1.5);
      toW(px, 3.4 + d * 0.22, -HL - d * 0.55, c.position);
      c.lookAt(toW(px * 0.5, 0.9, 1.2));
      return true;
    },

    exit() {
      ctx.scene.remove(group);
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
      ui.remove();
      document.getElementById(STYLE_ID)?.remove();
    },

    score: () => ({
      score: me,
      detail: `${me}–${opp} ${me > opp ? 'won' : 'lost'} · longest rally ${Math.max(longest, rally)}${spikes ? ` · ${spikes} spikes` : ''}${aces ? ` · ${aces} aces` : ''}${leaves ? ` · ${leaves} smart leaves` : ''}`,
    }),
    reward: (s) => ({ rupees: 6 + s * 7 + (s >= TO_WIN ? 15 : 0), xp: 20 + s * 6 }),
  };
}
