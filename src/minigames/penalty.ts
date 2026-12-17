/**
 * E4 · Penalty shootout (`?game=penalty`, or the ⚽ penalty-spot ring at Concours). Five shots from the spot in front
 * of the SAC1 goal on the Ground, against an NPC keeper who learns your habits as the shootout goes on.
 *
 * Input:
 *  - **Swipe** up from anywhere. Sideways angle = where it goes across the goal. Swipe length = height. Speed = power.
 *    A fast, long swipe can clear the bar, and a slow one gives the keeper time.
 *  - Keys / pad: ◀▶▲▼ move an aim ring on the goal, Space / ● shoots at a steady power.
 * Keeper: a fluoro-yellow bib over black with red gloves (refs/features/cricket-football/web/13-…). On each kick
 * he guesses a side. His chance of guessing right rises with every shot and with your favourite side. Top corners
 * are almost unsaveable, but they're also the easiest to miss.
 *
 * Draw calls while playing: 5 (kicker, keeper, ball, shadow, aim ring). Built on enter(), disposed on exit().
 * Debug: `?game=penalty` starts it; `&penalty=bot` takes the shots automatically (for screenshots).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Minigame, MinigameContext } from './types';

// ---------------------------------------------------------------- text
const TEXT = {
  name: 'Penalty Shootout',
  intro: 'Upar swipe karo. Angle = direction, lamba swipe = upar, tez = power.',
  introKeys: 'Arrows se aim karo, Space se shoot.',
  shot: (n: number) => `Shot ${n}/5 · SAC1 goal`,
  calls: { goal: 'GOAL!', save: 'SAVED!', wide: 'WIDE', over: 'OVER THE BAR', post: 'POST!' } as Record<string, string>,
  lines: {
    goal: ['Goal! Net hil gaya 🥅', 'Keeper ne galat side chuna 😂', 'Wing group mein bhejo yeh!', 'SAC1 ki deewar tak awaaz gayi'],
    top: ['Top bins! Keeper sirf dekhta reh gaya 🎯', 'Upar ke corner mein. Kya shot hai!'],
    save: ['Saved! Keeper aaj form mein hai 🧤', 'Bib waale bhaiya ne pakad liya', 'Keeper: "Itna dheere? Seriously?"'],
    wide: ['Bahar! Corner flag ko maar diya', 'Thoda left… nahi, thoda kam left 😅'],
    over: ['Crossbar ke upar, seedha hostel mein 🏢', 'Rugby nahi khel rahe, bhai'],
    post: ['Post! Itna paas 😩', 'Tannng! Poore Ground ne suna'],
  } as Record<string, string[]>,
  end: (g: number) => g >= 5 ? 'Perfect 5/5! Concours trophy pakka 🏆' : g >= 3 ? 'Shootout jeet gaye!' : 'Keeper jeet gaya. Rematch?',
};
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const BOT = new URLSearchParams(location.search).get('penalty') === 'bot';

// ---------------------------------------------------------------- tuning (metres; goal 7.32 × 2.44)
const GW = 3.66, GH = 2.44, POST = 0.12, BALL_R = 0.11;
const SHOTS = 5;
const RUN_S = 0.4;
const COL = { bib: '#c6f04a', under: '#16181d', glove: '#d6332b', sock: '#7fb6e8', skinK: '#8d5f3f', ball: '#f4f1e8', panel: '#2c4a7a' };
const STYLE_ID = 'mg-penalty-style';
const CSS = `
.pk-row{position:absolute;bottom:196px;left:50%;transform:translateX(-50%);display:flex;gap:6px;pointer-events:none}
.pk-row span{width:30px;height:30px;border-radius:50%;display:grid;place-items:center;background:rgba(43,33,27,.45);border:2px solid rgba(255,255,255,.5);font:700 15px system-ui,sans-serif}
.pk-row span.now{border-color:#f6d28a;box-shadow:0 0 0 3px rgba(246,210,138,.35)}
.pk-row span.goal{background:#2b8a3e}.pk-row span.miss{background:#c2452f}
.pk-type{position:absolute;bottom:236px;left:50%;transform:translateX(-50%);white-space:nowrap;padding:4px 12px;border-radius:999px;background:rgba(43,33,27,.6);color:#f6efe2;font:700 13px 'DM Sans',sans-serif;pointer-events:none}
.pk-call{position:absolute;top:30%;left:0;right:0;text-align:center;font:900 60px 'DM Sans',sans-serif;color:#fff;text-shadow:0 4px 18px rgba(0,0,0,.55);pointer-events:none;opacity:0}
.pk-call.show{animation:pk-pop 1.5s ease-out forwards}.pk-call.goal{color:#f6d28a}.pk-call.save{color:#c6f04a}
@keyframes pk-pop{0%{opacity:0;transform:scale(.6)}12%{opacity:1;transform:scale(1.08)}20%{transform:scale(1)}80%{opacity:1}100%{opacity:0}}
.pk-trail{position:absolute;inset:0;pointer-events:none}
.pk-trail i{position:absolute;width:14px;height:14px;margin:-7px 0 0 -7px;border-radius:50%;background:rgba(255,255,255,.75);box-shadow:0 0 10px rgba(255,255,255,.8)}
.pk-hint{position:absolute;left:0;right:0;top:46%;text-align:center;color:#fff;font:700 14px 'DM Sans',sans-serif;text-shadow:0 1px 4px rgba(0,0,0,.6);pointer-events:none}
.pk-hint b{display:block;font-size:28px;animation:pk-up 1.2s ease-in-out infinite}
@keyframes pk-up{0%{transform:translateY(16px);opacity:0}40%{opacity:1}100%{transform:translateY(-22px);opacity:0}}
@media (prefers-reduced-motion:reduce){.pk-call.show,.pk-hint b{animation:none;opacity:1}}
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
/** A low-poly person, feet at the origin, facing +z. `hands` colours the forearms (keeper gloves). */
function person(k: { shirt: string; pants: string; skin: string; socks?: string; hands?: string; arms?: 'down' | 'wide' }) {
  const p: THREE.BufferGeometry[] = [];
  const wide = k.arms === 'wide';
  for (const s of [-1, 1]) {
    p.push(paint(box(0.15, 0.4, 0.17, s * 0.1, 0.66, 0), k.pants));
    p.push(paint(box(0.13, 0.44, 0.15, s * 0.1, 0.24, 0), k.socks ?? k.skin));
    p.push(paint(box(0.15, 0.08, 0.26, s * 0.1, 0.04, 0.04), '#1b1b1b'));
    const arm = box(0.1, 0.55, 0.12, 0, -0.27, 0), hand = box(0.12, 0.14, 0.13, 0, -0.6, 0);
    if (wide) { arm.rotateZ(s * 2.2); hand.rotateZ(s * 2.2); }
    p.push(paint(arm.translate(s * 0.28, 1.4, 0), k.shirt), paint(hand.translate(s * 0.28, 1.4, 0), k.hands ?? k.skin));
  }
  p.push(paint(box(0.44, 0.6, 0.25, 0, 1.15, 0), k.shirt));
  p.push(paint(new THREE.SphereGeometry(0.13, 10, 8).translate(0, 1.6, 0), k.skin));
  p.push(paint(new THREE.SphereGeometry(0.14, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2.4).translate(0, 1.63, -0.01), '#1b1b1b'));
  return p;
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
type Phase = 'intro' | 'aim' | 'run' | 'flight' | 'after' | 'done';
type Out = 'goal' | 'save' | 'wide' | 'over' | 'post';

export function create(ctx: MinigameContext): Minigame {
  const [cx, cz] = groundCentre(ctx);
  const look = ctx.look();
  // The SAC1 goal is at +z (src/buildings/grounds-sports.ts: goals at centre ± 48 m); the spot is 11 m out.
  const GZ = cz + 48, SPOT_Z = GZ - 11;
  /** Game x is screen x (right = +). The camera looks along +z, so screen-right is world −x. */
  const S = -1;
  const wx = (x: number) => cx + S * x;

  const group = new THREE.Group();
  group.name = 'mg-penalty';
  const mats: THREE.Material[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, m: THREE.Material, shadow = true) => {
    geos.push(g); mats.push(m);
    const o = new THREE.Mesh(g, m); o.castShadow = shadow; group.add(o); return o;
  };
  const vc = () => new THREE.MeshLambertMaterial({ vertexColors: true });

  // Kicker in the player's own colours, facing the goal (+z), off to the left for a run-up.
  const kickerParts = person({ shirt: look.shirt, pants: look.pants, skin: look.skin, socks: look.pants });
  const kicker = add(merge(kickerParts), vc());
  // Keeper on his line, facing the kicker (-z), arms out.
  const keeperParts = person({ shirt: COL.bib, pants: COL.under, skin: COL.skinK, socks: COL.sock, hands: COL.glove, arms: 'wide' });
  for (const g of keeperParts) g.rotateY(Math.PI);
  const keeper = add(merge(keeperParts), vc());
  // Ball: white with a dark band so its spin reads.
  const ball = add(merge([
    paint(new THREE.IcosahedronGeometry(BALL_R, 1), COL.ball),
    paint(new THREE.TorusGeometry(BALL_R * 0.98, 0.018, 4, 14), COL.panel),
  ]), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  const shadow = add(new THREE.CircleGeometry(0.13, 14).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.35, depthWrite: false }), false);
  const aim = add(new THREE.RingGeometry(0.2, 0.28, 24), new THREE.MeshBasicMaterial({ color: '#f6d28a', transparent: true, opacity: 0.9, depthTest: false }), false);
  aim.renderOrder = 5;

  // ---- DOM
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const ui = document.createElement('div');
  ui.innerHTML = `<div class="pk-row">${'<span></span>'.repeat(SHOTS)}</div><div class="pk-type"></div>
    <div class="pk-call"></div><div class="pk-trail"></div>
    <div class="pk-hint"><b>☝️</b>${fine ? 'Drag up to shoot · or arrows + Space' : 'Swipe up to shoot'}</div>`;
  const dots = [...ui.querySelectorAll<HTMLSpanElement>('.pk-row span')];
  const typeEl = ui.querySelector<HTMLDivElement>('.pk-type')!;
  const callEl = ui.querySelector<HTMLDivElement>('.pk-call')!;
  const trail = ui.querySelector<HTMLDivElement>('.pk-trail')!;
  const hint = ui.querySelector<HTMLDivElement>('.pk-hint')!;

  // ---- state
  let phase: Phase = 'intro', t = 0, n = 0, goals = 0, saves = 0, misses = 0, tops = 0, over = false;
  const outs: Out[] = [];
  const aimAt = { x: 0, y: 1.0 };
  let keys = false;
  let target = { x: 0, y: 1, power: 0.8 };
  let flightT = 0.6, out: Out = 'goal';
  let dive = { x: 0, y: 0.9, react: 0.15 };
  const leftBias: number[] = [];
  const keeperX = { v: 0 };
  const from = new THREE.Vector3(), end = new THREE.Vector3(), vel = new THREE.Vector3();
  // Camera: far enough back that the whole goal fits even on a portrait phone.
  const camPos = new THREE.Vector3(), lookAt = new THREE.Vector3(cx, 1.05, GZ);
  const setCam = (cam: THREE.PerspectiveCamera) => {
    const hf = Math.atan(Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * cam.aspect);
    const d = clamp((GW + 1.1) / Math.tan(hf), 13, 26);
    camPos.set(cx, 1.75, GZ - d);
  };

  const paintRow = () => dots.forEach((d, i) => {
    const o = outs[i];
    d.textContent = o === undefined ? '' : o === 'goal' ? '⚽' : o === 'save' ? '🧤' : '✕';
    d.className = `${o === undefined ? '' : o === 'goal' ? 'goal' : 'miss'}${i === outs.length && !over ? ' now' : ''}`;
  });
  const hudLine = () => ctx.hud(`⚽ ${goals}/${Math.min(SHOTS, n)}`);
  const call = (o: Out) => {
    callEl.className = `pk-call ${o}`;
    callEl.textContent = TEXT.calls[o];
    void callEl.offsetWidth;
    callEl.classList.add('show');
  };

  const setup = () => {
    if (n >= SHOTS) { over = true; phase = 'done'; t = 0; typeEl.textContent = TEXT.end(goals); paintRow(); return; }
    n++;
    phase = 'aim'; t = 0;
    typeEl.textContent = TEXT.shot(n);
    kicker.position.set(wx(-1.6), 0, SPOT_Z - 1.9);
    kicker.rotation.set(0, -0.5, 0);
    keeper.position.set(cx, 0, GZ - 0.35);
    keeper.rotation.set(0, 0, 0);
    ball.position.set(cx, BALL_R, SPOT_Z);
    ball.rotation.set(0, 0, 0);
    aim.visible = keys;
    trail.innerHTML = '';
    paintRow();
    hudLine();
  };

  const shoot = (x: number, y: number, power: number) => {
    target = { x, y: Math.max(BALL_R, y), power: clamp(power, 0.3, 1.25) };
    phase = 'run'; t = 0;
    hint.hidden = true;
    aim.visible = false;
    leftBias.push(Math.sign(x));
  };

  /** The keeper commits: a guess that gets smarter each shot, and reads slow shots and your favourite side. */
  const keeperDecides = () => {
    const fav = leftBias.slice(0, -1).reduce((a, b) => a + b, 0);
    const side = Math.sign(target.x) || 1;
    let pRight = 0.3 + 0.07 * (n - 1) + (1.0 - target.power) * 0.45;
    if (fav !== 0 && Math.sign(fav) === side) pRight += 0.1 * Math.min(3, Math.abs(fav));
    const centre = Math.abs(target.x) < 0.9;
    if (centre) pRight = 0.25 + 0.05 * n; // stays big in the middle sometimes
    const right = Math.random() < clamp(pRight, 0, 0.8);
    const gx = right ? target.x + (Math.random() - 0.5) * 0.9 : (centre ? (Math.random() < 0.5 ? -1 : 1) * 2.2 : -side * (1.6 + Math.random() * 1.2));
    const gy = right ? target.y + (Math.random() - 0.5) * 0.7 : 0.4 + Math.random() * 1.2;
    dive = { x: clamp(gx, -GW + 0.5, GW - 0.5), y: clamp(gy, 0.3, GH - 0.2), react: 0.12 + Math.random() * 0.08 };
  };

  /** Decide the result as the ball leaves the foot (the animation plays it out). */
  const resolve = () => {
    const { x, y } = target;
    const ax = Math.abs(x);
    if (ax > GW + BALL_R) return 'wide';
    if (y > GH + BALL_R) return 'over';
    if ((ax > GW - POST && ax < GW + BALL_R) || (y > GH - POST && y < GH + BALL_R)) return 'post';
    // Can he reach? His reach shrinks for top corners and for fast shots.
    const reach = (0.85 + (1.0 - target.power) * 0.7) * (ax > 2.6 && y > 1.7 ? 0.55 : 1);
    const travel = Math.hypot(dive.x, dive.y - 1) / 5.5 + dive.react; // dive speed ≈ 5.5 m/s
    const late = Math.max(0, travel - flightT);
    const near = Math.hypot(x - dive.x, y - dive.y);
    return near < reach - late * 2 ? 'save' : 'goal';
  };

  const result = (o: Out) => {
    outs.push(o);
    if (o === 'goal') { goals++; if (Math.abs(target.x) > 2.6 && target.y > 1.7) tops++; }
    else if (o === 'save') saves++;
    else misses++;
    call(o);
    const key = o === 'goal' && Math.abs(target.x) > 2.6 && target.y > 1.7 ? 'top' : o;
    ctx.toast(pick(TEXT.lines[key]), o === 'goal' ? '⚽' : o === 'save' ? '🧤' : '😩');
    paintRow();
    hudLine();
  };

  const trailDot = (x: number, y: number) => {
    const i = trail.appendChild(document.createElement('i'));
    i.style.left = `${x}px`; i.style.top = `${y}px`;
    setTimeout(() => i.remove(), 260);
  };

  return {
    name: TEXT.name, icon: '⚽', unit: 'goals',
    enter() {
      if (!document.getElementById(STYLE_ID)) document.head.appendChild(Object.assign(document.createElement('style'), { id: STYLE_ID, textContent: CSS }));
      ctx.root.appendChild(ui);
      ctx.scene.add(group);
      ctx.pad(['left', 'up', 'down', 'right', 'action']);
      ball.position.set(cx, BALL_R, SPOT_Z);
      kicker.position.set(wx(-1.6), 0, SPOT_Z - 1.9);
      keeper.position.set(cx, 0, GZ - 0.35);
      shadow.position.set(cx, 0.12, SPOT_Z);
      aim.visible = false;
      paintRow();
      hudLine();
      typeEl.textContent = 'Concours · 5 shots';
      ctx.toast(fine ? `${TEXT.intro} ${TEXT.introKeys}` : TEXT.intro, '⚽');
    },

    update(dt, time, input) {
      t += dt;
      if (phase === 'aim') {
        // Swipe → shot.
        if (input.pointer) trailDot(input.pointer.x, input.pointer.y);
        for (const s of input.swipes) {
          if (s.dy > -40) continue;
          const h = ctx.root.clientHeight || 700;
          const up = -s.dy / h;
          const x = (s.dx / -s.dy) * 4.6;
          const speed = Math.hypot(s.dx, s.dy) / Math.max(60, s.ms); // px per ms
          const power = clamp(speed / 1.5, 0.3, 1.25);
          const y = (up - 0.08) * 6.2 + (power - 0.8) * 0.9;
          shoot(x, y, power);
          break;
        }
        // Keys / pad aim.
        const mv = dt * 3.2;
        if (input.held('left')) { aimAt.x -= mv; keys = true; }
        if (input.held('right')) { aimAt.x += mv; keys = true; }
        if (input.held('up')) { aimAt.y += mv * 0.7; keys = true; }
        if (input.held('down')) { aimAt.y -= mv * 0.7; keys = true; }
        aimAt.x = clamp(aimAt.x, -GW - 0.8, GW + 0.8); aimAt.y = clamp(aimAt.y, 0.15, GH + 0.6);
        aim.visible = keys;
        aim.position.set(wx(aimAt.x), aimAt.y, GZ - 0.05);
        aim.rotation.y = Math.PI;
        if (phase === 'aim' && input.pressed('action')) {
          // a little scatter so the keys aren't a sniper rifle
          shoot(aimAt.x + (Math.random() - 0.5) * 0.35, aimAt.y + (Math.random() - 0.5) * 0.25, 0.85);
        }
        if (BOT && phase === 'aim' && t > 0.8) {
          const side = Math.random() < 0.5 ? -1 : 1;
          shoot(side * (1.2 + Math.random() * 2.7), 0.3 + Math.random() * 2.3, 0.6 + Math.random() * 0.6);
        }
      }

      // Keeper sways on his line while waiting.
      if (phase === 'aim' || phase === 'run' || phase === 'intro') {
        keeperX.v = Math.sin(time * 2.1) * 0.35;
        keeper.position.set(wx(keeperX.v), Math.abs(Math.sin(time * 4.2)) * 0.05, GZ - 0.35);
      }

      switch (phase) {
        case 'intro':
          if (t > 1.0) setup();
          break;
        case 'run': {
          const u = Math.min(1, t / RUN_S);
          kicker.position.set(wx(-1.6 + 1.25 * u), Math.abs(Math.sin(u * 9)) * 0.08, SPOT_Z - 1.9 + 1.55 * u);
          if (u >= 1) {
            phase = 'flight'; t = 0;
            flightT = 0.95 - 0.45 * target.power;
            from.copy(ball.position);
            end.set(wx(target.x), target.y, GZ);
            keeperDecides();
            out = resolve();
            if (out === 'save') end.set(wx(target.x), target.y, GZ - 0.3); // meets the glove in front of the line
          }
          break;
        }
        case 'flight': {
          const u = Math.min(1, t / flightT);
          ball.position.lerpVectors(from, end, u);
          ball.position.y += Math.sin(u * Math.PI) * 0.25 * (1.3 - target.power);
          ball.rotation.x += dt * 25;
          kicker.position.z = Math.min(kicker.position.z + dt * 1.2, SPOT_Z + 0.6);
          // Keeper dive after his reaction delay.
          const k = clamp((t - dive.react) / Math.max(0.15, flightT * 0.9 - dive.react + 0.1), 0, 1);
          const e = 1 - (1 - k) * (1 - k);
          const dx = dive.x - keeperX.v;
          keeper.position.set(wx(keeperX.v + dx * e), Math.max(0, (dive.y - 1.0) * e * 0.8) + Math.sin(e * Math.PI) * 0.2, GZ - 0.35);
          keeper.rotation.z = -S * Math.sign(dx) * clamp(Math.abs(dx) / 2.4, 0, 1) * 1.25 * e;
          if (u >= 1) {
            phase = 'after'; t = 0;
            result(out);
            // After-flight velocity: in the net, parried away, off the post, or on into the trees.
            if (out === 'goal') vel.set(0, -0.5, 4.5);
            else if (out === 'save') vel.set(S * Math.sign(target.x || 1) * 3, 2.5, -5);
            else if (out === 'post') vel.set(-S * Math.sign(target.x || 1) * 2, 1.5, -6);
            else vel.set(S * Math.sign(target.x) * 2, out === 'over' ? 3 : 0.5, 12);
          }
          break;
        }
        case 'after': {
          vel.y -= 9.8 * dt;
          ball.position.addScaledVector(vel, dt);
          if (out === 'goal' && ball.position.z > GZ + 1.6) { ball.position.z = GZ + 1.6; vel.set(0, vel.y, 0); }
          if (ball.position.y < BALL_R) { ball.position.y = BALL_R; vel.y = -vel.y * 0.35; vel.x *= 0.7; vel.z *= 0.7; }
          // keeper lands
          keeper.position.y = Math.max(0, keeper.position.y - dt * 2);
          if (t > 1.9) setup();
          break;
        }
        case 'done':
          if (t > 1.6) { phase = 'intro'; t = -1e9; ctx.finish(); }
          break;
      }
      shadow.position.set(ball.position.x, 0.12, ball.position.z);
    },

    camera(cam) {
      setCam(cam);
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

    score: () => ({ score: goals, detail: `${goals}/${outs.length} scored · ${saves} saved · ${misses} off target${tops ? ` · ${tops} top bins 🎯` : ''}` }),
    reward: (s) => ({ rupees: 8 + s * 10, xp: 20 + s * 8 }),
  };
}
