/**
 * Shooting engine for the basketball minigame (`basketball`). Lives in a subfolder so the harness's
 * `./*.ts` glob doesn't treat it as a game.
 *
 * Everything is in the court's local frame, the same frame src/buildings/grounds-sports.ts paints the court in
 * (obb of the OSM ring, local x = the 28 m long axis). The hoop, board and net are the building's own meshes; we only
 * add the shooter, the balls, their shadows and an aim ring.
 *
 * Shooting (same on phones and keyboards):
 *  - **Touch / mouse:** press anywhere, drag up to fill the power meter, release inside the green band. Drifting
 *    sideways while dragging pushes the shot left/right (the gold ring on the rim shows where it's going).
 *  - **Keys / pad:** hold Space (●). The meter rises and falls, so let go in the green. ◀▶ correct the aim. Each shot
 *    starts a little off-centre, so you have to fix it first.
 * The result is decided when the ball leaves the hand (power error = long/short, aim error = left/right). After that
 * the flight just plays it out: swish, rattles in, off the glass, in-and-out, brick or airball.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { MinigameContext, MinigameInput } from '../types';
import type { Ring, Vec2 } from '../../world/geo';

// ---------------------------------------------------------------- court geometry (mirrors grounds-sports.ts)
/** OSM w396824081 (north court, bench) and w396824082 (south court, spectator steps). */
export const COURTS: Record<'north' | 'south', Ring> = {
  north: [[-275.53, -237.92], [-256.63, -238.35], [-256.25, -221], [-255.88, -205.02], [-274.78, -204.6]],
  south: [[-256.99, -254.32], [-238.09, -254.74], [-237.34, -221.42], [-256.25, -221], [-256.63, -238.35]],
};
export interface Frame { cx: number; cz: number; yaw: number }

/** Minimum-area oriented rectangle, local x = longer side. Same algorithm as grounds-sports.ts, so the hoops line up. */
export function frameOf(ring: Ring): Frame {
  let best: Frame | null = null, bestArea = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1) continue;
    let ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, z] of ring) {
      const u = x * ux + z * uz, v = -x * uz + z * ux;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const area = (u1 - u0) * (v1 - v0);
    if (area >= bestArea) continue;
    bestArea = area;
    const um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
    const cx = um * ux - vm * uz, cz = um * uz + vm * ux;
    if (v1 - v0 > u1 - u0) [ux, uz] = [-uz, ux];
    best = { cx, cz, yaw: -Math.atan2(uz, ux) };
  }
  return best!;
}
export function toWorld(f: Frame, lx: number, lz: number): Vec2 {
  const c = Math.cos(f.yaw), s = Math.sin(f.yaw);
  return [f.cx + lx * c + lz * s, f.cz - lx * s + lz * c];
}

const HL = 14;                 // half court length
const RIM_X = HL - 1.575;      // basket centre from court centre
const RIM_Y = 3.05, RIM_R = 0.225;
const BOARD_X = HL - 1.2;
const FLOOR = 0.104;
export const ARC = 6.75;
const BALL_R = 0.12;

/** Where an arcade spot for a court end goes (world), `d` metres out from the basket. */
export function spotWorld(court: keyof typeof COURTS, end: 1 | -1, d: number): Vec2 {
  return toWorld(frameOf(COURTS[court]), end * (RIM_X - d), 0);
}

// ---------------------------------------------------------------- tiny mesh helpers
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
/** Low-poly shooter, feet at origin, facing +z, both arms up in a shooting pose. */
function shooterGeo(k: { shirt: string; pants: string; skin: string }) {
  const p: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    p.push(paint(box(0.16, 0.36, 0.18, s * 0.1, 0.7, 0), k.pants));
    p.push(paint(box(0.13, 0.46, 0.15, s * 0.1, 0.25, 0), k.skin));
    p.push(paint(box(0.16, 0.1, 0.28, s * 0.1, 0.05, 0.04), '#f4f4f0'));
    p.push(paint(box(0.1, 0.55, 0.12, s * 0.2, 1.72, 0.08).rotateX(-0.25), k.skin));
  }
  p.push(paint(box(0.44, 0.6, 0.25, 0, 1.15, 0), k.shirt));
  p.push(paint(new THREE.SphereGeometry(0.13, 10, 8).translate(0, 1.6, 0), k.skin));
  p.push(paint(new THREE.SphereGeometry(0.14, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2.4).translate(0, 1.63, -0.01), '#1b1b1b'));
  return merge(p);
}
function ballGeo() {
  return merge([
    paint(new THREE.IcosahedronGeometry(BALL_R, 2), '#d9692b'),
    paint(new THREE.TorusGeometry(BALL_R * 1.005, 0.008, 3, 18), '#1c1410'),
    paint(new THREE.TorusGeometry(BALL_R * 1.005, 0.008, 3, 18).rotateY(Math.PI / 2), '#1c1410'),
    paint(new THREE.TorusGeometry(BALL_R * 1.005, 0.008, 3, 18).rotateX(Math.PI / 2), '#1c1410'),
  ]);
}

// ---------------------------------------------------------------- UI
const STYLE_ID = 'mg-hoops-style';
const CSS = `
.hp-meter{position:absolute;right:18px;top:24%;height:38%;width:22px;border-radius:12px;background:rgba(43,33,27,.55);border:2px solid rgba(255,255,255,.6);overflow:hidden;pointer-events:none}
.hp-meter .band{position:absolute;left:0;right:0;background:rgba(80,200,110,.55);border-top:2px solid #7ee29a;border-bottom:2px solid #7ee29a}
.hp-meter .band i{position:absolute;left:0;right:0;top:50%;height:2px;margin-top:-1px;background:#d6ffe0}
.hp-meter .fill{position:absolute;left:3px;right:3px;bottom:0;border-radius:8px;background:linear-gradient(#ffd27a,#e0622a)}
.hp-meter.green{box-shadow:0 0 0 3px rgba(126,226,154,.6)}
.hp-row{position:absolute;bottom:196px;left:50%;transform:translateX(-50%);display:flex;gap:5px;pointer-events:none}
.hp-row span{width:24px;height:24px;border-radius:50%;display:grid;place-items:center;background:rgba(43,33,27,.45);border:2px solid rgba(255,255,255,.5);font:700 12px system-ui,sans-serif}
.hp-row span.money{border-color:#f6d28a}.hp-row span.now{box-shadow:0 0 0 3px rgba(246,210,138,.45)}
.hp-row span.in{background:#2b8a3e}.hp-row span.out{background:#c2452f}.hp-row span.gap{width:6px;border:0;background:none}
.hp-tag{position:absolute;bottom:232px;left:50%;transform:translateX(-50%);white-space:nowrap;padding:4px 12px;border-radius:999px;background:rgba(43,33,27,.6);color:#f6efe2;font:700 13px 'DM Sans',sans-serif;pointer-events:none}
.hp-clock{position:absolute;top:58px;left:50%;transform:translateX(-50%);padding:2px 14px;border-radius:10px;background:#1c1410;color:#ff5a3c;font:800 30px ui-monospace,Menlo,monospace;letter-spacing:2px;border:2px solid #5a4a3e;pointer-events:none}
.hp-clock.low{animation:hp-blink .5s steps(2) infinite}
@keyframes hp-blink{50%{color:#fff}}
.hp-call{position:absolute;top:30%;left:0;right:0;text-align:center;font:900 54px 'DM Sans',sans-serif;color:#fff;text-shadow:0 4px 18px rgba(0,0,0,.55);pointer-events:none;opacity:0}
.hp-call.show{animation:hp-pop 1.2s ease-out forwards}.hp-call.make{color:#f6d28a}.hp-call.fire{color:#ff7a3c}
@keyframes hp-pop{0%{opacity:0;transform:scale(.6)}12%{opacity:1;transform:scale(1.08)}20%{transform:scale(1)}75%{opacity:1}100%{opacity:0}}
.hp-hint{position:absolute;left:0;right:0;top:50%;text-align:center;color:#fff;font:700 14px 'DM Sans',sans-serif;text-shadow:0 1px 4px rgba(0,0,0,.6);pointer-events:none}
.hp-hint b{display:block;font-size:28px;animation:hp-up 1.2s ease-in-out infinite}
@keyframes hp-up{0%{transform:translateY(16px);opacity:0}40%{opacity:1}100%{transform:translateY(-22px);opacity:0}}
@media (prefers-reduced-motion:reduce){.hp-call.show,.hp-hint b,.hp-clock.low{animation:none;opacity:1}}
`;

// ---------------------------------------------------------------- engine
export type Outcome = 'swish' | 'rim-in' | 'bank' | 'rim-out' | 'brick' | 'airball';
export const MADE = (o: Outcome) => o === 'swish' || o === 'rim-in' || o === 'bank';
export const CALL: Record<Outcome, string> = { swish: 'SWISH!', 'rim-in': 'BUCKET!', bank: 'OFF GLASS!', 'rim-out': 'IN & OUT', brick: 'BRICK', airball: 'AIRBALL' };

interface Ball {
  mesh: THREE.Mesh; mat: THREE.MeshLambertMaterial; shadow: THREE.Mesh;
  state: 'idle' | 'flight' | 'drop' | 'free';
  t: number; T: number; from: THREE.Vector3; to: THREE.Vector3; apex: number;
  out: Outcome; vel: THREE.Vector3; tag: unknown; done: boolean;
  onResult: ((o: Outcome, tag: unknown) => void) | null;
}

export interface CourtOptions { court: keyof typeof COURTS; end: 1 | -1; bot: boolean }

export class Court {
  readonly group = new THREE.Group();
  readonly ui = document.createElement('div');
  readonly hoop: THREE.Vector3;
  private f: Frame;
  private mats: THREE.Material[] = [];
  private geos: THREE.BufferGeometry[] = [];
  private shooter: THREE.Mesh;
  private balls: Ball[] = [];
  private aimRing: THREE.Mesh;
  private meter: HTMLDivElement; private fill: HTMLDivElement; private band: HTMLDivElement;
  private callEl: HTMLDivElement; private hint: HTMLDivElement;
  private spot = new THREE.Vector3();
  private fwd = new THREE.Vector3(); private right = new THREE.Vector3();
  private dist = 5;
  /** Ideal power for this spot, and the half-widths of the swish/make windows (in meter units). */
  private ideal = 0.5;
  sweet = 0.045;
  // input
  private drag: { x: number; y: number } | null = null;
  private lastPtr: { x: number; y: number } | null = null;
  private keyT = -1; private keyAim = 0;
  private power = 0; private aim = 0;
  private cooldown = 0;
  private jump = 0;
  private camPos = new THREE.Vector3(); private camLook = new THREE.Vector3(); private camInit = false;
  private worldTmp = new THREE.Vector3();

  constructor(private ctx: MinigameContext, private o: CourtOptions) {
    this.f = frameOf(COURTS[o.court]);
    this.group.name = 'mg-hoops';
    this.group.position.set(this.f.cx, 0, this.f.cz);
    this.group.rotation.y = this.f.yaw;
    this.hoop = new THREE.Vector3(o.end * RIM_X, RIM_Y, 0);

    const look = ctx.look();
    this.shooter = this.add(shooterGeo(look), new THREE.MeshLambertMaterial({ vertexColors: true }));
    const bg = ballGeo();
    this.geos.push(bg);
    const sg = new THREE.CircleGeometry(0.13, 14).rotateX(-Math.PI / 2);
    this.geos.push(sg);
    const smat = new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.35, depthWrite: false });
    this.mats.push(smat);
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
      this.mats.push(mat);
      const mesh = new THREE.Mesh(bg, mat); mesh.castShadow = true; mesh.visible = false;
      const shadow = new THREE.Mesh(sg, smat); shadow.visible = false;
      this.group.add(mesh, shadow);
      this.balls.push({ mesh, mat, shadow, state: 'idle', t: 0, T: 1, from: new THREE.Vector3(), to: new THREE.Vector3(), apex: 1, out: 'swish', vel: new THREE.Vector3(), tag: null, done: true, onResult: null });
    }
    this.aimRing = this.add(new THREE.RingGeometry(0.1, 0.15, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#f6d28a', transparent: true, opacity: 0.9, depthTest: false, side: THREE.DoubleSide }), false);
    this.aimRing.renderOrder = 5;
    this.aimRing.visible = false;

    const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
    this.ui.innerHTML = `<div class="hp-meter"><div class="band"><i></i></div><div class="fill"></div></div>
      <div class="hp-call"></div>
      <div class="hp-hint"><b>☝️</b>${fine ? 'Drag up, release in the green · or hold Space' : 'Hold, drag up, release in the green'}</div>`;
    this.meter = this.ui.querySelector('.hp-meter')!;
    this.fill = this.ui.querySelector('.fill')!;
    this.band = this.ui.querySelector('.band')!;
    this.callEl = this.ui.querySelector('.hp-call')!;
    this.hint = this.ui.querySelector('.hp-hint')!;
  }

  private add(g: THREE.BufferGeometry, m: THREE.Material, shadow = true) {
    this.geos.push(g); this.mats.push(m);
    const o = new THREE.Mesh(g, m); o.castShadow = shadow; this.group.add(o); return o;
  }

  enter() {
    if (!document.getElementById(STYLE_ID)) document.head.appendChild(Object.assign(document.createElement('style'), { id: STYLE_ID, textContent: CSS }));
    this.ctx.root.appendChild(this.ui);
    this.ctx.scene.add(this.group);
    this.ctx.pad(['left', 'right', 'action']);
  }

  exit() {
    this.ctx.scene.remove(this.group);
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
    this.ui.remove();
    document.getElementById(STYLE_ID)?.remove();
  }

  /** Move the shooter to `d` metres from the basket at angle `deg` (0 = straight out, ± towards the sidelines). */
  setSpot(d: number, deg: number) {
    const a = THREE.MathUtils.degToRad(deg);
    this.spot.set(this.hoop.x - this.o.end * d * Math.cos(a), FLOOR, d * Math.sin(a));
    this.dist = d;
    this.fwd.set(this.hoop.x - this.spot.x, 0, this.hoop.z - this.spot.z).normalize();
    this.right.set(-this.fwd.z, 0, this.fwd.x);
    this.shooter.position.copy(this.spot);
    this.shooter.rotation.y = Math.atan2(this.fwd.x, this.fwd.z);
    // Further = harder: more power, a narrower window.
    this.ideal = 0.28 + (d - 2.5) * 0.065;
    this.keyAim = (Math.random() < 0.5 ? -1 : 1) * (0.15 + Math.random() * 0.2);
    this.paintMeter(0);
  }
  /** Is a shot from here worth three? */
  get isThree() {
    const local = Math.hypot(this.spot.x - this.hoop.x, this.spot.z);
    return local > ARC - 0.05 || Math.abs(this.spot.z) > 6.55;
  }

  call(text: string, cls = '') {
    this.callEl.className = `hp-call ${cls}`;
    this.callEl.textContent = text;
    void this.callEl.offsetWidth;
    this.callEl.classList.add('show');
  }

  /** Ball style for the next shot: money ball (gold) or on-fire (glowing). */
  private nextStyle: 'plain' | 'money' | 'fire' = 'plain';
  style(s: 'plain' | 'money' | 'fire') { this.nextStyle = s; }

  /** Balls still in the air (so the game waits for the last one before finishing). */
  get inAir() { return this.balls.some((b) => !b.done); }

  private paintMeter(p: number) {
    const w = this.sweet * 2;
    this.band.style.bottom = `${(this.ideal - this.sweet * 1.9) * 100}%`;
    this.band.style.height = `${w * 1.9 * 100}%`;
    this.fill.style.height = `${Math.min(1, p) * 100}%`;
    this.meter.classList.toggle('green', Math.abs(p - this.ideal) <= this.sweet * 1.9 && p > 0);
  }

  /**
   * Read input, animate the shooter and balls. `canShoot` = the game allows a shot now. Calls `onShot` when the ball
   * leaves the hand (with the decided outcome) and `onResult` when it lands.
   */
  update(dt: number, input: MinigameInput, canShoot: boolean, tag: unknown, onShot: (o: Outcome) => void, onResult: (o: Outcome, tag: unknown) => void) {
    this.cooldown -= dt;
    const ready = canShoot && this.cooldown <= 0 && this.balls.some((b) => b.state === 'idle');
    let fire = false;

    // Touch / mouse: press, drag up for power, sideways for aim, release to shoot.
    const h = this.ctx.root.clientHeight || 700, w = this.ctx.root.clientWidth || 400;
    if (input.pointer && ready) {
      if (!this.drag) this.drag = { ...input.pointer };
      this.lastPtr = { ...input.pointer };
      this.power = Math.max(0, (this.drag.y - input.pointer.y) / (h * 0.42));
      this.aim = ((input.pointer.x - this.drag.x) / (w * 0.5)) * 0.9;
    } else if (!input.pointer && this.drag) {
      if (this.lastPtr && this.power > 0.08 && ready) fire = true;
      this.drag = null; this.lastPtr = null;
    }
    // A flick that started and ended inside one frame.
    if (!fire && ready && !this.drag) for (const s of input.swipes) if (s.dy < -30) {
      this.power = -s.dy / (h * 0.42); this.aim = (s.dx / (w * 0.5)) * 0.9; fire = true; break;
    }

    // Keys / pad: hold action, the meter cycles 0 → 1 → 0, release to shoot. ◀▶ fix the aim.
    if (ready) {
      if (input.held('left')) this.keyAim -= dt * 0.8;
      if (input.held('right')) this.keyAim += dt * 0.8;
      this.keyAim = THREE.MathUtils.clamp(this.keyAim, -1, 1);
      if (input.held('action') && !this.drag) {
        if (this.keyT < 0) this.keyT = 0;
        this.keyT += dt;
        const ph = (this.keyT / 1.3) % 2;
        this.power = ph < 1 ? ph : 2 - ph;
        this.aim = this.keyAim;
      } else if (this.keyT >= 0) {
        this.keyT = -1;
        if (this.power > 0.05) { this.aim = this.keyAim; fire = true; }
      }
    } else { this.keyT = -1; this.drag = null; }

    if (this.o.bot && ready) {
      this.power = this.ideal + (Math.random() - 0.5) * 0.14;
      this.aim = (Math.random() - 0.5) * 0.25;
      fire = true;
    }

    const charging = ready && (this.drag !== null || this.keyT >= 0);
    this.paintMeter(charging || fire ? this.power : 0);
    // Aim ring on the rim plane while charging (or always for keyboard aim when not charging).
    const showRing = ready && (charging || input.held('left') || input.held('right'));
    this.aimRing.visible = showRing;
    if (showRing) {
      const a = charging ? this.aim : this.keyAim;
      const long = charging ? (this.power - this.ideal) * 4 : 0;
      this.aimRing.position.copy(this.hoop).addScaledVector(this.right, a).addScaledVector(this.fwd, long);
      this.aimRing.position.y = RIM_Y + 0.01;
    }

    if (fire) {
      this.hint.hidden = true;
      this.aimRing.visible = false;
      const out = this.shoot(this.power, this.aim, tag, onResult);
      onShot(out);
      this.power = 0;
      this.paintMeter(0);
    }

    // Shooter hop.
    if (this.jump > 0) this.jump = Math.max(0, this.jump - dt);
    this.shooter.position.y = FLOOR + Math.sin((1 - this.jump / 0.45) * Math.PI) * 0.35 * (this.jump > 0 ? 1 : 0);

    for (const b of this.balls) this.step(b, dt);
    // The ball in hand.
    const held = this.balls.find((b) => b.state === 'idle');
    if (held) {
      held.mesh.visible = canShoot;
      held.mesh.position.copy(this.shooter.position).addScaledVector(this.fwd, 0.25);
      held.mesh.position.y += charging ? 2.25 : 1.15;
      held.shadow.visible = false;
      this.applyStyle(held, this.nextStyle);
    }
  }

  private applyStyle(b: Ball, s: 'plain' | 'money' | 'fire') {
    b.mat.emissive.set(s === 'fire' ? '#ff4a10' : s === 'money' ? '#8a6a10' : '#000000');
    b.mat.color.set(s === 'money' ? '#ffe07a' : '#ffffff');
  }

  /** Decide the shot now, then launch a ball to play it out. */
  private shoot(power: number, aim: number, tag: unknown, onResult: (o: Outcome, tag: unknown) => void): Outcome {
    const ball = this.balls.find((b) => b.state === 'idle')!;
    const scatter = 0.02 + this.dist * 0.006;
    const ex = aim + (Math.random() - 0.5) * scatter * 2;
    const ed = (power - this.ideal) * (0.12 / this.sweet) + (Math.random() - 0.5) * scatter * 2;
    const r = Math.hypot(ex, ed * 0.85);
    let out: Outcome;
    if (r < 0.11) out = 'swish';
    else if (r < 0.26) out = Math.random() < 1 - ((r - 0.11) / 0.15) * 0.85 ? 'rim-in' : 'rim-out';
    else if (ed > 0.22 && ed < 0.55 && Math.abs(ex) < 0.32) out = Math.random() < 0.5 ? 'bank' : 'brick';
    else if (ed < -0.45) out = 'airball';
    else out = 'brick';

    this.applyStyle(ball, this.nextStyle);
    ball.state = 'flight'; ball.t = 0; ball.done = false; ball.out = out; ball.tag = tag; ball.onResult = onResult;
    ball.from.copy(this.shooter.position).addScaledVector(this.fwd, 0.25); ball.from.y += 2.3;
    ball.to.copy(this.hoop).addScaledVector(this.right, ex).addScaledVector(this.fwd, ed);
    ball.to.y = RIM_Y + 0.08;
    if (out === 'swish') ball.to.copy(this.hoop).setY(RIM_Y + 0.12);
    else if (out === 'rim-in' || out === 'rim-out') {
      const d = new THREE.Vector3().addScaledVector(this.right, ex).addScaledVector(this.fwd, ed).setY(0).normalize();
      ball.to.copy(this.hoop).addScaledVector(d, RIM_R).setY(RIM_Y + BALL_R);
      ball.vel.copy(d);
    } else if (out === 'bank' || (out === 'brick' && ed > 0.22)) {
      ball.to.set(this.o.end * (BOARD_X - 0.08), RIM_Y + 0.4, this.hoop.z + ex * 0.6);
    } else if (out === 'airball') ball.to.y = RIM_Y - 0.25;
    ball.T = 0.75 + this.dist * 0.05;
    ball.apex = 1.1 + this.dist * 0.13;
    ball.mesh.visible = true; ball.shadow.visible = true;
    this.jump = 0.45;
    this.cooldown = 0.55;
    return out;
  }

  private step(b: Ball, dt: number) {
    if (b.state === 'idle') return;
    b.t += dt;
    const p = b.mesh.position;
    if (b.state === 'flight') {
      const u = Math.min(1, b.t / b.T);
      p.lerpVectors(b.from, b.to, u);
      p.y += 4 * b.apex * u * (1 - u);
      b.mesh.rotation.x -= dt * 9;
      if (u >= 1) {
        b.t = 0;
        const o = b.out;
        if (o === 'swish') { b.state = 'drop'; b.vel.set(0, -2.6, 0); }
        else if (o === 'rim-in') { b.state = 'drop'; b.vel.set(0, 1.2, 0); p.lerp(this.hoop, 0.35); }
        else if (o === 'bank') { b.state = 'drop'; b.vel.set(0, -0.5, 0); }
        else if (o === 'rim-out') { b.state = 'free'; b.vel.copy(b.vel).multiplyScalar(1.6).setY(2.2); }
        else if (o === 'airball') { b.state = 'free'; b.vel.set(0, -1, 0).addScaledVector(this.fwd, 3.5); }
        else { b.state = 'free'; b.vel.set(0, 1.6, 0).addScaledVector(this.fwd, -2.2).addScaledVector(this.right, (Math.random() - 0.5) * 2); }
        if (b.state === 'free') this.report(b);
      }
    } else if (b.state === 'drop') {
      // Pulled to the rim centre, then through the net.
      p.x += (this.hoop.x - p.x) * Math.min(1, dt * 12);
      p.z += (this.hoop.z - p.z) * Math.min(1, dt * 12);
      b.vel.y -= 9.8 * dt;
      p.y += b.vel.y * dt;
      if (p.y < RIM_Y - 0.6) { b.state = 'free'; b.vel.set(0, b.vel.y * 0.6, 0).addScaledVector(this.fwd, -0.6); this.report(b); }
    } else {
      b.vel.y -= 9.8 * dt;
      p.addScaledVector(b.vel, dt);
      if (p.y < FLOOR + BALL_R) { p.y = FLOOR + BALL_R; b.vel.y = Math.abs(b.vel.y) * 0.55; b.vel.x *= 0.8; b.vel.z *= 0.8; }
      if (b.t > 1.6) { b.state = 'idle'; b.mesh.visible = false; b.shadow.visible = false; }
    }
    b.shadow.position.set(p.x, FLOOR + 0.02, p.z);
  }

  private report(b: Ball) {
    b.done = true;
    b.onResult?.(b.out, b.tag);
  }

  camera(cam: THREE.PerspectiveCamera, dt: number) {
    // Behind and above the shooter, looking past the hoop; wider on portrait phones.
    // Over the right shoulder so the shooter doesn't block the rim.
    const back = cam.aspect < 1 ? 4.6 : 2.8;
    const pos = this.worldTmp.copy(this.spot).addScaledVector(this.fwd, -back).addScaledVector(this.right, 0.9).setY(cam.aspect < 1 ? 3.2 : 2.9);
    this.group.localToWorld(pos);
    const look = new THREE.Vector3().copy(this.spot).lerp(this.hoop, 0.9).setY(2.8);
    this.group.localToWorld(look);
    if (!this.camInit) { this.camPos.copy(pos); this.camLook.copy(look); this.camInit = true; }
    const k = Math.min(1, dt * 4);
    this.camPos.lerp(pos, k); this.camLook.lerp(look, k);
    cam.position.copy(this.camPos);
    cam.lookAt(this.camLook);
    return true;
  }
}
