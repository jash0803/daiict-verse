/**
 * Navratri garba on the Ground (D3). Loaded by the events engine (src/systems/events.ts) only while the
 * `navratri` event is live, so it costs nothing the rest of the year.
 *
 * Builds, around the event spot:
 *  - a *mandvi* (small shrine: plinth, 4 pillars, stepped roof, kalash) with a glowing *garbo* lamp inside,
 *  - a lit circle on the grass, plus light strings running from the mandvi top out to a ring of poles,
 *  - two rings of dancers going anticlockwise: 3-step garba bob, a spin every 8 beats, *teen taali* claps.
 *  - a performance stage just outside the poles, opposite the spectators and facing the circle: deck, maroon
 *    backdrop with a gold mandala and toran, light truss with par cans, speaker stacks, and 4 musicians
 *    (2 dhol players beating on the beat, 2 singers with mics) who sway along.
 * Spectators (the engine's NPC crowd) are moved to the side of the circle that faces the Ground's door.
 *
 * Entry point for the E2 garba minigame: inside the circle a "Join the garba" prompt shows (tap, or E).
 * It fires a cancelable `verse:minigame` window event `{ id: 'garba', from: 'navratri', handled: false }`. Whoever
 * starts the game calls `preventDefault()` or sets `detail.handled = true` (the same contract as concours.ts).
 * If nobody does (E2 not built yet), the player gets a toast and +XP once a night.
 *
 * Budget: 9 draw calls (no shadow casters). The stage is merged into the mandvi mesh, its par cans are bulb
 * instances and the musicians are extra dancer instances, so the stage adds no draw calls.
 * Debug: `?event=navratri&hour=21`.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { EventContext, EventStage } from '../systems/events';
import type { Vec2 } from '../world/geo';

const TEXT = {
  prompt: 'Join the garba',
  joined: [
    'Teen taali! Tame pan ramo cho? 💃',
    'Circle mein aa gaye, ab nikalna mushkil hai.',
    'Ek taali, be taali, tran taali… ghoomo!',
    'Dholi taro dhol baaje… aur tu bhi.',
  ],
  xpReason: 'Tarang night',
};
const JOIN_KEY = 'daiict-verse:garba-joined';

const BPM = 112;
const RINGS = [{ r: 4.6, n: 12, speed: 0.16 }, { r: 7.6, n: 22, speed: 0.11 }];
const CIRCLE_R = 9.4; // lit floor and the "inside the circle" test
const POLE_R = 12.5;
const POLES = 12;
const ON_STRING = 9; // bulbs on each radial string
const ON_RIM = 6; // bulbs on each rim segment between poles
const MANDVI_TOP = 5.2;
const POLE_H = 5.6;
const STAGE_R = 17; // stage centre, from the circle centre
const STAGE_DECK = 1.0;
const PARS = 8;
/** Musicians in stage space (x across, z towards the circle). */
const MUSICIANS: { x: number; z: number; kind: 'dhol' | 'singer' }[] = [
  { x: -2.6, z: 0.2, kind: 'dhol' }, { x: -1.2, z: 0.2, kind: 'dhol' },
  { x: 1.0, z: 1.1, kind: 'singer' }, { x: 2.4, z: 1.1, kind: 'singer' },
];

const OUTFITS = ['#d6336c', '#f08c00', '#e8590c', '#ae3ec9', '#2b8a3e', '#f6c445', '#1c7ed6', '#c2255c', '#0ca678', '#fd7e14', '#7048e8', '#e64980'];
const SKINS = ['#8d5a3c', '#a86f4c', '#c08a64', '#d4a27c', '#7a4a30', '#b87d56'];
const BULBS = ['#ffd43b', '#ff6b6b', '#69db7c', '#4dabf7', '#f783ac', '#ffa94d'];

// Scratch.
const _m = new THREE.Matrix4(), _root = new THREE.Matrix4(), _a = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _c = new THREE.Color();

/** Paint a geometry one colour (vertex colours) so several parts can be merged into one draw call. */
function paint(g: THREE.BufferGeometry, color: string): THREE.BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  geo.deleteAttribute('uv');
  const c = new THREE.Color(color), n = geo.attributes.position.count, arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(arr, i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

function mandviGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    paint(new THREE.BoxGeometry(3.4, 0.35, 3.4).translate(0, 0.175, 0), '#f1e3c6'),
    paint(new THREE.BoxGeometry(3.0, 0.12, 3.0).translate(0, 0.41, 0), '#c92a2a'),
  ];
  for (const [x, z] of [[-1.25, -1.25], [1.25, -1.25], [1.25, 1.25], [-1.25, 1.25]]) {
    parts.push(paint(new THREE.CylinderGeometry(0.1, 0.12, 3.0, 8).translate(x, 1.97, z), '#f6c445'));
    parts.push(paint(new THREE.BoxGeometry(0.32, 0.2, 0.32).translate(x, 0.57, z), '#c92a2a'));
  }
  // Stepped, four-sided roof (a cone with 4 segments, rotated to sit square) and a kalash on top.
  parts.push(paint(new THREE.BoxGeometry(3.3, 0.25, 3.3).translate(0, 3.55, 0), '#c92a2a'));
  parts.push(paint(new THREE.ConeGeometry(2.25, 1.0, 4).rotateY(Math.PI / 4).translate(0, 4.17, 0), '#e8590c'));
  parts.push(paint(new THREE.ConeGeometry(1.2, 0.7, 4).rotateY(Math.PI / 4).translate(0, 4.72, 0), '#f6c445'));
  parts.push(paint(new THREE.SphereGeometry(0.2, 8, 6).translate(0, 5.12, 0), '#f6c445'));
  parts.push(paint(new THREE.ConeGeometry(0.08, 0.3, 6).translate(0, 5.42, 0), '#2b8a3e'));
  // Small stool for the garbo.
  parts.push(paint(new THREE.CylinderGeometry(0.35, 0.4, 0.5, 10).translate(0, 0.72, 0), '#8a5a2b'));
  return mergeGeometries(parts)!;
}

/**
 * Lambert that also glows in its own colour (vertex × instance colour × `glow.value`), so the stage and dancers
 * read as lit at night without a real light (which would recompile every material in the scene).
 * A plain `emissive` can't do this: it adds one flat colour over everything.
 */
function glowing(mat: THREE.MeshLambertMaterial, glow: { value: number }) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uGlow = glow;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uGlow;');
  };
  mat.customProgramCacheKey = () => 'navratri-glow';
  return mat;
}

/** Performance stage in stage space: front (+z) faces the circle, origin at ground level under the deck centre. */
function stageGeometry(): THREE.BufferGeometry {
  const D = STAGE_DECK;
  const parts: THREE.BufferGeometry[] = [
    paint(new THREE.BoxGeometry(9, D, 4.5).translate(0, D / 2, 0), '#3b2a20'),
    paint(new THREE.BoxGeometry(9.06, 0.55, 0.05).translate(0, 0.32, 2.27), '#c92a2a'),
    paint(new THREE.BoxGeometry(9.06, 0.22, 0.06).translate(0, D - 0.12, 2.27), '#f6c445'),
    // Steps up on the left.
    paint(new THREE.BoxGeometry(1.2, 0.33, 0.45).translate(-3.6, 0.165, 2.5), '#5a4030'),
    paint(new THREE.BoxGeometry(1.2, 0.66, 0.45).translate(-3.6, 0.33, 2.05 + 0.0), '#5a4030'),
    // Backdrop with a gold frame.
    paint(new THREE.BoxGeometry(9, 3.6, 0.15).translate(0, D + 1.8, -2.15), '#7a1f3d'),
    paint(new THREE.BoxGeometry(9.4, 0.28, 0.24).translate(0, D + 3.72, -2.15), '#f6c445'),
    paint(new THREE.BoxGeometry(0.28, 3.9, 0.24).translate(-4.62, D + 1.85, -2.15), '#f6c445'),
    paint(new THREE.BoxGeometry(0.28, 3.9, 0.24).translate(4.62, D + 1.85, -2.15), '#f6c445'),
    // Mandala on the backdrop: sun disc, gold ring and rays.
    paint(new THREE.CircleGeometry(0.62, 24).translate(0, D + 1.95, -2.06), '#e8590c'),
    paint(new THREE.CircleGeometry(0.3, 16).translate(0, D + 1.95, -2.05), '#ffd43b'),
    paint(new THREE.TorusGeometry(0.95, 0.07, 6, 28).translate(0, D + 1.95, -2.05), '#f6c445'),
  ];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    parts.push(paint(new THREE.BoxGeometry(0.1, 0.42, 0.04).translate(0, 1.32, 0).rotateZ(a).translate(0, D + 1.95, -2.05), '#ffd43b'));
  }
  // Toran (triangle flags) along the top of the backdrop.
  for (let i = 0; i < 17; i++) {
    parts.push(paint(new THREE.ConeGeometry(0.17, 0.4, 3).rotateX(Math.PI).translate(-4.2 + i * 0.525, D + 3.38, -1.98), ['#f08c00', '#2b8a3e', '#d6336c', '#f6c445'][i % 4]));
  }
  // Light truss over the front of the deck.
  for (const x of [-4.3, 4.3]) parts.push(paint(new THREE.BoxGeometry(0.18, 4.4, 0.18).translate(x, D + 2.2, 1.9), '#9aa0a6'));
  parts.push(paint(new THREE.BoxGeometry(8.8, 0.2, 0.2).translate(0, D + 4.4, 1.9), '#9aa0a6'));
  // Speaker stacks on the grass either side, with driver cones.
  for (const x of [-5.4, 5.4]) {
    parts.push(paint(new THREE.BoxGeometry(1.0, 2.6, 0.9).translate(x, 1.3, 0.8), '#1d1d1f'));
    for (const y of [0.7, 1.55, 2.25]) parts.push(paint(new THREE.CylinderGeometry(y > 2 ? 0.16 : 0.3, y > 2 ? 0.16 : 0.3, 0.04, 14).rotateX(Math.PI / 2).translate(x, y, 1.26), '#45474b'));
  }
  // Dhols in front of the drummers (horizontal barrels) and the singers' mic stands.
  for (const m of MUSICIANS) {
    if (m.kind === 'dhol') {
      parts.push(paint(new THREE.CylinderGeometry(0.24, 0.24, 0.62, 12).rotateZ(Math.PI / 2).translate(m.x, D + 0.95, m.z + 0.32), '#a0522d'));
      for (const s of [-1, 1]) parts.push(paint(new THREE.CylinderGeometry(0.245, 0.245, 0.03, 12).rotateZ(Math.PI / 2).translate(m.x + s * 0.32, D + 0.95, m.z + 0.32), '#f1e3c6'));
    } else {
      parts.push(paint(new THREE.CylinderGeometry(0.02, 0.02, 1.45, 6).translate(m.x + 0.05, D + 0.72, m.z + 0.45), '#222222'));
      parts.push(paint(new THREE.CylinderGeometry(0.18, 0.18, 0.03, 10).translate(m.x + 0.05, D + 0.02, m.z + 0.45), '#222222'));
    }
  }
  return mergeGeometries(parts)!;
}

/** The *garbo* (pierced clay pot with a lamp inside) and its flame: unlit, so it glows. */
function garboGeometry(): THREE.BufferGeometry {
  return mergeGeometries([
    paint(new THREE.SphereGeometry(0.3, 10, 8).scale(1, 0.9, 1).translate(0, 1.22, 0), '#ff922b'),
    paint(new THREE.CylinderGeometry(0.12, 0.18, 0.12, 10).translate(0, 1.52, 0), '#ffd8a8'),
    paint(new THREE.ConeGeometry(0.07, 0.24, 6).translate(0, 1.7, 0), '#fff3bf'),
  ])!;
}

/** Torso with a flared chaniya/kediyu to the ground. Same proportions as People (src/npc/people.ts). */
function bodyGeometry() {
  return mergeGeometries([
    new THREE.BoxGeometry(0.46, 0.55, 0.26).translate(0, 1.17, 0),
    new THREE.CylinderGeometry(0.26, 0.58, 0.92, 12, 1, true).translate(0, 0.46, 0),
    new THREE.CylinderGeometry(0.2, 0.26, 0.08, 12).translate(0, 0.92, 0),
  ].map((g) => (g.deleteAttribute('uv'), g.index ? g.toNonIndexed() : g)))!;
}
function headGeometry() {
  return mergeGeometries([
    paint(new THREE.SphereGeometry(0.17, 10, 8).translate(0, 1.62, 0), '#ffffff'),
    paint(new THREE.SphereGeometry(0.18, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 1.66, -0.01), '#2a1d16'),
    paint(new THREE.BoxGeometry(0.14, 0.4, 0.07).translate(0, 1.42, -0.16), '#2a1d16'),
  ])!;
}

export function build(ctx: EventContext): EventStage {
  const [cx, cz] = ctx.spot;
  const group = new THREE.Group();
  group.name = 'event-navratri';
  group.position.set(cx, 0, cz);
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T) => (disposables.push(x), x);

  // ---- stage placement: opposite the Ground's door (the spectators' side), facing the circle.
  const dx = ctx.place.door[0] - cx, dz = ctx.place.door[1] - cz, dl = Math.hypot(dx, dz) || 1;
  const [sx, sz] = ctx.places.freeNear([cx - (dx / dl) * STAGE_R, cz - (dz / dl) * STAGE_R], 4);
  const stage = { x: sx - cx, z: sz - cz, yaw: 0 };
  stage.yaw = Math.atan2(-stage.x, -stage.z); // stage +z points at the circle centre
  const stageCos = Math.cos(stage.yaw), stageSin = Math.sin(stage.yaw);
  /** Stage space → group space (rotate about Y by stage.yaw, then move to the stage centre). */
  const toGroup = (x: number, z: number): [number, number] => [stage.x + x * stageCos + z * stageSin, stage.z - x * stageSin + z * stageCos];

  // ---- mandvi + stage + garbo (2 calls)
  const stageGlow = { value: 0 }, dancerGlow = { value: 0 };
  const mandviMat = keep(glowing(new THREE.MeshLambertMaterial({ vertexColors: true }), stageGlow));
  const stageGeo = stageGeometry().rotateY(stage.yaw).translate(stage.x, 0, stage.z);
  const mandvi = new THREE.Mesh(keep(mergeGeometries([mandviGeometry(), stageGeo])!), mandviMat);
  stageGeo.dispose();
  const garboMat = keep(new THREE.MeshBasicMaterial({ vertexColors: true }));
  const garbo = new THREE.Mesh(keep(garboGeometry()), garboMat);
  group.add(mandvi, garbo);

  // ---- lit floor: a ring of petals that glows at night (1 call)
  const floorGeo = keep(new THREE.RingGeometry(2.2, CIRCLE_R, 48, 2).rotateX(-Math.PI / 2).toNonIndexed());
  {
    const pos = floorGeo.attributes.position, cols = new Float32Array(pos.count * 3);
    const a = new THREE.Color('#ffb347'), b = new THREE.Color('#ff5f8f'), c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const ang = Math.atan2(pos.getZ(i), pos.getX(i)), r = Math.hypot(pos.getX(i), pos.getZ(i));
      const petal = 0.5 + 0.5 * Math.cos(ang * 12) * Math.cos(((r - 2.2) / (CIRCLE_R - 2.2)) * Math.PI);
      c.copy(a).lerp(b, petal).toArray(cols, i * 3);
    }
    floorGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  }
  const floorMat = keep(new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, opacity: 0.3, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  }));
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.position.y = 0.12; // the pitch surface sits a little above y = 0
  floor.renderOrder = 1;
  group.add(floor);

  // ---- poles (1 call) and bulbs on strings (1 call)
  const poleSpots: Vec2[] = [];
  for (let i = 0; i < POLES; i++) {
    const ang = (i / POLES) * Math.PI * 2 + Math.PI / POLES;
    const [px, pz] = ctx.places.freeNear([cx + Math.cos(ang) * POLE_R, cz + Math.sin(ang) * POLE_R], 3);
    poleSpots.push([px - cx, pz - cz]);
  }
  const poleMat = keep(new THREE.MeshLambertMaterial({ color: '#6b4a2f' }));
  const poles = new THREE.InstancedMesh(keep(new THREE.CylinderGeometry(0.07, 0.1, POLE_H, 6).translate(0, POLE_H / 2, 0)), poleMat, POLES);
  poleSpots.forEach(([x, z], i) => poles.setMatrixAt(i, _m.makeTranslation(x, 0, z)));
  const BULB_N = POLES * (ON_STRING + ON_RIM) + PARS;
  const bulbMat = keep(new THREE.MeshBasicMaterial());
  const bulbs = new THREE.InstancedMesh(keep(new THREE.SphereGeometry(0.06, 6, 4)), bulbMat, BULB_N);
  const bulbBase: THREE.Color[] = [];
  let k = 0;
  const hang = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, n: number, sag: number) => {
    for (let j = 1; j <= n; j++) {
      const t = j / (n + 1);
      bulbs.setMatrixAt(k, _m.makeTranslation(ax + (bx - ax) * t, ay + (by - ay) * t - Math.sin(t * Math.PI) * sag, az + (bz - az) * t));
      bulbBase.push(new THREE.Color(BULBS[(k + j) % BULBS.length]));
      k++;
    }
  };
  for (let i = 0; i < POLES; i++) {
    const [x, z] = poleSpots[i], [nx, nz] = poleSpots[(i + 1) % POLES];
    hang(0, MANDVI_TOP, 0, x, POLE_H - 0.1, z, ON_STRING, 0.7);
    hang(x, POLE_H - 0.1, z, nx, POLE_H - 0.1, nz, ON_RIM, 0.5);
  }
  // Par cans hanging from the stage truss: the same bulb instances, scaled up.
  for (let i = 0; i < PARS; i++) {
    const [px, pz] = toGroup(-3.6 + i * (7.2 / (PARS - 1)), 1.9);
    _p.set(px, STAGE_DECK + 4.15, pz);
    bulbs.setMatrixAt(k, _m.compose(_p, _q.identity(), _s.set(3.2, 3.2, 3.2)));
    _s.set(1, 1, 1);
    bulbBase.push(new THREE.Color(BULBS[i % BULBS.length]));
    k++;
  }
  for (let i = 0; i < BULB_N; i++) bulbs.setColorAt(i, bulbBase[i]);
  group.add(poles, bulbs);

  // ---- dancers (4 calls: body, head, left arm, right arm)
  const dancers: { ring: number; phase: number; spin: number }[] = [];
  RINGS.forEach((ring, ri) => { for (let i = 0; i < ring.n; i++) dancers.push({ ring: ri, phase: (i / ring.n) * Math.PI * 2, spin: (i * 3) % 8 }); });
  const DANCERS = dancers.length;
  const N = DANCERS + MUSICIANS.length;
  const outfitMat = keep(glowing(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), dancerGlow));
  const skinMat = keep(glowing(new THREE.MeshLambertMaterial({ vertexColors: true }), dancerGlow));
  const armMat = keep(glowing(new THREE.MeshLambertMaterial(), dancerGlow));
  const mk = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
    const m = new THREE.InstancedMesh(keep(geo), mat, N);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false; // moving instances; the group is small, so culling buys nothing
    group.add(m);
    return m;
  };
  const body = mk(bodyGeometry(), outfitMat);
  const head = mk(headGeometry(), skinMat);
  const armGeo = new THREE.BoxGeometry(0.12, 0.58, 0.12).translate(0, -0.29, 0);
  const armL = mk(armGeo, armMat);
  const armR = mk(armGeo.clone(), armMat);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < N; i++) {
    const outfit = OUTFITS[Math.floor(rnd() * OUTFITS.length)], skin = SKINS[Math.floor(rnd() * SKINS.length)];
    body.setColorAt(i, _c.set(outfit));
    head.setColorAt(i, _c.set(skin));
    armL.setColorAt(i, _c.set(skin));
    armR.setColorAt(i, _c.set(skin));
  }

  // Musicians in kurtas: plain cream/saffron, so they read as the band, not dancers.
  MUSICIANS.forEach((m, j) => body.setColorAt(DANCERS + j, _c.set(m.kind === 'dhol' ? '#f1e3c6' : ['#f08c00', '#c92a2a'][j % 2])));

  // Spectators stand on the side of the circle that faces the Ground's door (the path in).
  const side = ctx.places.freeNear([cx + (dx / dl) * (POLE_R + 5), cz + (dz / dl) * (POLE_R + 5)], 6);
  ctx.setCrowd(side, 7);

  ctx.scene.add(group);

  // ---- join prompt (entry point for E2)
  const hudPrompt = document.querySelector<HTMLElement>('.sys-prompt');
  const btn = document.createElement('button');
  btn.className = 'sys-prompt';
  btn.innerHTML = `<kbd>I</kbd> 💃 ${TEXT.prompt}`;
  btn.hidden = true;
  (hudPrompt?.parentElement ?? document.getElementById('hud') ?? document.body).appendChild(btn);
  const join = () => {
    const ev = new CustomEvent('verse:minigame', { detail: { id: 'garba', from: 'navratri', handled: false }, cancelable: true });
    if (!window.dispatchEvent(ev) || ev.detail.handled) return; // E2 took over
    const lines = TEXT.joined;
    ctx.toast(lines[Math.floor(Math.random() * lines.length)], '💃');
    const night = new Date(Date.now() + 5.5 * 3600e3 - 6 * 3600e3).toISOString().slice(0, 10); // IST, night rolls over at 6 AM
    if (localStorage.getItem(JOIN_KEY) !== night) {
      localStorage.setItem(JOIN_KEY, night);
      ctx.career.addXp(20, TEXT.xpReason);
    }
  };
  btn.addEventListener('click', join);
  const onKey = (e: KeyboardEvent) => {
    if (e.code !== 'KeyI' || btn.hidden || e.repeat) return;
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    join();
  };
  window.addEventListener('keydown', onKey);

  // ---- per frame
  const SPIN_EVERY = 8; // beats
  let chaseT = 0, chase = 0;
  const shoulderL = new THREE.Vector3(-0.31, 1.4, 0), shoulderR = new THREE.Vector3(0.31, 1.4, 0);
  const arm = (mesh: THREE.InstancedMesh, i: number, root: THREE.Matrix4, shoulder: THREE.Vector3, up: number, inward: number) => {
    _e.set(-up, 0, inward, 'ZXY');
    _a.compose(shoulder, _q.setFromEuler(_e), _s);
    mesh.setMatrixAt(i, _m.multiplyMatrices(root, _a));
  };

  return {
    update(_dt, time, player) {
      const night = ctx.night();
      const glow = 0.35 + night * 0.65;
      const beat = (time * BPM) / 60;

      // Lights: base colours with a chase running outwards, dimmer by day.
      if ((chaseT -= _dt) <= 0) {
        chaseT = 0.18;
        chase++;
        for (let i = 0; i < BULB_N; i++) {
          const on = (i + chase) % 3 === 0 ? 1 : 0.55;
          bulbs.setColorAt(i, _c.copy(bulbBase[i]).multiplyScalar(on * glow));
        }
        bulbs.instanceColor!.needsUpdate = true;
      }
      floorMat.opacity = 0.12 + night * 0.33 + Math.sin(beat * Math.PI) ** 2 * 0.05 * night;
      stageGlow.value = 0.05 + night * 0.5;
      dancerGlow.value = night * 0.3;
      garbo.scale.setScalar(1 + Math.sin(time * 17) * 0.03 + Math.sin(time * 5.3) * 0.02);

      // Dancers: anticlockwise round the mandvi, a three-step bob, a turn every 8 beats, claps on 1-2-3.
      for (let i = 0; i < DANCERS; i++) {
        const d = dancers[i], ring = RINGS[d.ring];
        const ang = d.phase + time * ring.speed;
        const step = beat + d.ring * 0.5;
        const sway = Math.sin(step * Math.PI) * 0.18; // in and out of the ring
        const r = ring.r + sway;
        const x = Math.cos(ang) * r, z = -Math.sin(ang) * r; // -sin: anticlockwise seen from above
        const yawWalk = Math.atan2(-Math.sin(ang), -Math.cos(ang)); // facing along the circle
        const sb = (step + d.spin) % SPIN_EVERY;
        const turn = sb < 1 ? sb * Math.PI * 2 : 0;
        const bob = Math.abs(Math.sin(step * Math.PI)) * 0.07;
        const lean = Math.sin(step * Math.PI) * 0.08;
        _e.set(0, yawWalk + turn, lean * 0.6, 'YXZ');
        const root = _root.compose(_p.set(x, bob, z), _q.setFromEuler(_e), _s);
        body.setMatrixAt(i, root);
        head.setMatrixAt(i, root);
        // Clap: hands come together on beats 1, 2 and 3 of each bar of 4, open on the 4th.
        const bar = step % 4;
        const clap = bar < 3 ? Math.max(0, Math.cos((bar % 1) * Math.PI * 2)) : 0;
        const up = 2.35 + Math.sin(step * Math.PI) * 0.3; // raised forward-up, over the head
        const inward = 0.1 + clap * 0.32;
        arm(armL, i, root, shoulderL, up, inward);
        arm(armR, i, root, shoulderR, up, -inward);
      }
      // Band on stage: dhol players beat alternate hands on the beat, singers hold the mic and sway.
      for (let j = 0; j < MUSICIANS.length; j++) {
        const m = MUSICIANS[j], i = DANCERS + j;
        const [mx, mz] = toGroup(m.x, m.z);
        const sway = Math.sin(beat * Math.PI * 0.5 + j) * 0.12;
        _e.set(0, stage.yaw + sway, 0, 'YXZ');
        const root = _root.compose(_p.set(mx, STAGE_DECK + Math.abs(Math.sin(beat * Math.PI)) * 0.03, mz), _q.setFromEuler(_e), _s);
        body.setMatrixAt(i, root);
        head.setMatrixAt(i, root);
        if (m.kind === 'dhol') {
          const hitL = Math.max(0, Math.sin(beat * Math.PI * 2)), hitR = Math.max(0, -Math.sin(beat * Math.PI * 2));
          arm(armL, i, root, shoulderL, 0.9 + hitL * 0.6, 0.35);
          arm(armR, i, root, shoulderR, 0.9 + hitR * 0.6, -0.35);
        } else {
          arm(armL, i, root, shoulderL, 0.3 + Math.max(0, Math.sin(beat * Math.PI * 0.5 + j)) * 1.4, 0.15); // free hand gestures
          arm(armR, i, root, shoulderR, 2.5, -0.55); // mic to the mouth
        }
      }
      body.instanceMatrix.needsUpdate = true;
      head.instanceMatrix.needsUpdate = true;
      armL.instanceMatrix.needsUpdate = true;
      armR.instanceMatrix.needsUpdate = true;

      const inside = Math.hypot(player.x - cx, player.z - cz) < CIRCLE_R;
      btn.hidden = !inside || !!(hudPrompt && !hudPrompt.hidden) || !!document.querySelector('.sys-modal:not([hidden])');
    },
    dispose() {
      ctx.scene.remove(group);
      window.removeEventListener('keydown', onKey);
      btn.remove();
      for (const d of disposables) d.dispose();
      for (const m of [poles, bulbs, body, head, armL, armR]) m.dispose();
    },
  };
}
