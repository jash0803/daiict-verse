/**
 * Synapse (D2 / V2): the fest's pro-night set at the OAT. Lazy-loaded by the events engine (src/systems/events.ts)
 * only while Synapse is live, and fully disposed when it ends. v2 is built from photos of Synapse'20 (DA-IICT
 * annual events report) and Synapse'24 (Rolling Stone India): see refs/events/synapse/.
 *
 *  - Ground-support box truss (4 towers and a roof frame) with two staggered rows of warm-white spots and red
 *    blinders on the front span, hanging line arrays, and ground subs.
 *  - A giant black LED wall with white line-art pages ("HELLO DA-IICT", a mandala, #DAkaTyohaar, tonight's schedule),
 *    with red/orange glow at its edges; light-up SYNAPSE marquee letters at the stage lip.
 *  - Band set: drum riser with a perspex shield, keys, a DJ riser, monitor wedges, mic stands, a singer with two
 *    backing vocalists. Crowd barricade with a centre aisle, and a packed orchestra with phones up.
 *  - Night show: white/blue beam fans, purple haze, pink-lit CO2 jets and a confetti drop every 16 bars.
 *  - DJ set: a small WebAudio synth (kick, clap, hats, offbeat bass, chord stabs at 124 BPM). No audio files.
 *  - "Attend Synapse" quest, added only while the fest is live. Finishing it unlocks the `festTee` achievement.
 *
 * Debug: `?event=synapse` (D1) forces the fest; `?synapse=night` forces the light show, `?synapse=day` turns it off,
 * `?synapse=drop` forces the night show with a confetti drop every 4 bars, `?synapse=quiet` mutes the DJ.
 *
 * Budget: 8 draw calls when near (stage kit 1, text atlas 1, beams 1, lights+phones+confetti 1, haze+CO2+glow 1,
 * crowd 3), ~0.3 ms/frame, nothing beyond 150 m (updates skipped, audio scheduler paused). Nothing at all when
 * Synapse isn't live: the chunk isn't even fetched.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { oatLayout } from '../buildings/sac-oat';
import { QUESTS } from '../systems/quests';
import { guessTier } from '../systems/quality';
import type { EventContext, EventStage } from '../systems/events';

// ------------------------------------------------------------------ text (same tone as lines.ts)
const TEXT = {
  quest: {
    title: 'Attend Synapse',
    blurb: 'Pronite at the OAT. Attendance is not compulsory. Vibes are.',
    steps: ['Reach the OAT for Synapse', 'Vibe through the pronite (stay at the OAT)'],
  },
  teeToast: 'Fest tee unlocked! Pehen ke photo khinchwa (P).',
  marquee: 'SYNAPSE',
  strip: 'SYNAPSE  ·  #DAkaTyohaar  ·  DA-IICT',
  /** LED wall pages, one every 4 bars. */
  hello: ['HELLO', 'DA-IICT'],
  tag: '#DAkaTyohaar',
  tagSub: 'SYNAPSE · THE FEST OF DA-IICT',
  schedule: {
    title: 'TONIGHT',
    rows: [['8 PM', 'PRONITE · OAT'], ['10 PM', 'BATTLE OF BANDS · OAT'], ['10 PM', 'PROM NIGHT · SAC'], ['ALL NIGHT', 'HUNGRITO FOOD GULLY']],
  },
} as const;

const params = new URLSearchParams(location.search);
const FLAG = params.get('synapse');
const QUEST_ID = 'synapse';
const BPM = 124, BEAT = 60 / BPM, S16 = BEAT / 4;
const FAR = 150;

type Quest = (typeof QUESTS)[number];
type V3 = [number, number, number];
let teeHooked = false;

export function build(ctx: EventContext): EventStage {
  const L = oatLayout;
  const F = L.focus, N = L.facing;
  const T: [number, number] = [N[1], -N[0]];
  const W = L.stageWidth || 16, SD = L.stageDepth || 6, SH = L.stageHeight || 1;
  const yaw = Math.atan2(N[0], N[1]); // local +z → N (towards the seats), local +x → T
  const world = (x: number, z: number): [number, number] => [F[0] + T[0] * x + N[0] * z, F[1] + T[1] * x + N[1] * z];
  const toLocal = (x: number, z: number): [number, number] => {
    const dx = x - F[0], dz = z - F[1];
    return [dx * T[0] + dz * T[1], dx * N[0] + dz * N[1]];
  };

  // Everything (set, lights, crowd) lives in one group in stage-local coordinates.
  const group = new THREE.Group();
  group.name = 'event-synapse';
  group.position.set(F[0], 0, F[1]);
  group.rotation.y = yaw;
  ctx.scene.add(group);
  const disposables: { dispose(): void }[] = [];
  const keep = <X extends { dispose(): void }>(x: X) => { disposables.push(x); return x; };

  // The NPC crowd gathers behind the barricade.
  ctx.setCrowd(world(0, 7), 4.5, ctx.def.crowd.share);

  // ================================================================ static stage kit (1 draw call, vertex colours)
  const parts: THREE.BufferGeometry[] = [];
  const col = new THREE.Color();
  const tint = (g: THREE.BufferGeometry, c: string) => {
    col.set(c);
    const n = g.getAttribute('position').count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    parts.push(g);
  };
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: string, rx = 0) =>
    tint(new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z), c);
  const cyl = (r: number, h: number, x: number, y: number, z: number, c: string, rx = 0) =>
    tint(new THREE.CylinderGeometry(r, r, h, 12).rotateX(rx).translate(x, y, z), c);
  const up = new THREE.Vector3(0, 1, 0), va = new THREE.Vector3(), vb = new THREE.Vector3(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
  const ONE = new THREE.Vector3(1, 1, 1), sc = new THREE.Vector3();
  const strut = (a: V3, b: V3, t: number, c: string) => {
    va.set(...a); vb.set(...b);
    const len = va.distanceTo(vb);
    q.setFromUnitVectors(up, vb.clone().sub(va).normalize());
    m4.compose(va.add(vb).multiplyScalar(0.5), q, ONE);
    tint(new THREE.BoxGeometry(t, len, t).applyMatrix4(m4), c);
  };
  const METAL = '#c3c8ce', DARK = '#17171c', S = 0.24; // truss half-width

  // Box truss from `from` along one axis (0 x, 1 y, 2 z): 4 chords, rungs and zig-zag diagonals every `seg` m.
  const truss = (from: V3, axis: 0 | 1 | 2, len: number, seg = 0.9) => {
    const off = [[-S, -S], [S, -S], [S, S], [-S, S]];
    const at = (s: number, o: number[]): V3 => axis === 1 ? [from[0] + o[0], from[1] + s, from[2] + o[1]]
      : axis === 0 ? [from[0] + s, from[1] + o[0], from[2] + o[1]] : [from[0] + o[0], from[1] + o[1], from[2] + s];
    for (const o of off) strut(at(0, o), at(len, o), 0.07, METAL);
    const n = Math.max(1, Math.round(len / seg));
    for (let i = 0; i <= n; i++) {
      const s = (i / n) * len, s1 = ((i + 1) / n) * len;
      for (let k = 0; k < 4; k++) {
        const o0 = off[k], o1 = off[(k + 1) % 4];
        strut(at(s, o0), at(s, o1), 0.04, METAL);
        if (i < n) strut(at(i % 2 ? s : s1, o0), at(i % 2 ? s1 : s, o1), 0.035, METAL);
      }
    }
  };
  // Ground-support frame (photos 02, 05): four towers and a roof box over the stage.
  const TX = W / 2 + 1.6, TZ = 1.0, BZ = -SD + 0.7, TH = 10.2;
  for (const sx of [-1, 1]) for (const z of [TZ, BZ]) {
    truss([sx * TX, 0, z], 1, TH);
    box(1.2, 0.12, 1.2, sx * TX, 0.06, z, '#3a3a40');
  }
  truss([-TX, TH, TZ], 0, TX * 2);
  truss([-TX, TH, BZ], 0, TX * 2);
  for (const sx of [-1, 1]) truss([sx * TX, TH, BZ], 2, TZ - BZ);
  truss([-TX, TH, (TZ + BZ) / 2], 0, TX * 2, 1.4); // mid span for the moving heads

  // Speakers: hanging line arrays outside the front towers, ground subs + tops beside the stage.
  for (const sx of [-1, 1]) {
    const ax = sx * (TX + 1.1);
    strut([sx * (TX + S), TH - 0.2, TZ], [ax, TH - 0.2, TZ], 0.12, METAL);
    for (let i = 0; i < 7; i++) {
      const tilt = 0.05 + i * 0.045;
      box(1.15, 0.42, 0.75, ax, TH - 0.7 - i * 0.44, TZ + 0.1 + i * i * 0.012, DARK, tilt);
    }
    for (let i = 0; i < 3; i++) box(1.3, 0.85, 0.95, sx * (TX + 1.1), 0.43 + i * 0.86, TZ + 1.5, i < 2 ? DARK : '#22222a');
    box(0.9, 0.55, 0.02, sx * (TX + 1.1), 2.15, TZ + 1.99, '#3c3c45'); // grille
  }

  // Band set on the stage (photo 03): drum riser with perspex shield, keys, DJ riser, wedges, mic stands, amps.
  const RZ = -SD + 1.9;
  box(3.4, 0.45, 2.4, 0, SH + 0.225, RZ, '#202026');
  box(3.42, 0.08, 2.42, 0, SH + 0.47, RZ, '#2d2d35');
  const DY = SH + 0.5;
  cyl(0.32, 0.4, 0, DY + 0.34, RZ + 0.2, '#e9ecef', Math.PI / 2);                    // kick drum
  for (const [x, z, r] of [[-0.55, 0.5, 0.2], [0.55, 0.5, 0.2], [0.85, -0.1, 0.26], [-0.9, 0.1, 0.18]] as const)
    cyl(r, 0.28, x, DY + 0.6, RZ + z, '#ced4da');                                     // toms, snare
  for (const [x, z] of [[-1.1, 0.6], [1.1, 0.5], [0.0, -0.5]] as const) {           // cymbals
    strut([x, DY, RZ + z], [x, DY + 1.05, RZ + z], 0.03, METAL);
    cyl(0.3, 0.02, x, DY + 1.06, RZ + z, '#d4a62a');
  }
  for (let i = 0; i < 5; i++) {                                                       // perspex drum shield
    const a = (i - 2) * 0.32;
    box(0.62, 1.3, 0.03, Math.sin(a) * 1.25, DY + 0.65, RZ + 1.05 + (1 - Math.cos(a)) * -1.25 + 0.3, '#93a7bb');
  }
  // keys, stage left
  box(1.4, 0.06, 0.45, -4.2, SH + 0.95, -2.4, '#111');
  strut([-4.7, SH, -2.4], [-4.7, SH + 0.92, -2.4], 0.05, METAL);
  strut([-3.7, SH, -2.4], [-3.7, SH + 0.92, -2.4], 0.05, METAL);
  // DJ riser, stage right: table, decks, laptop
  box(2.6, 0.3, 1.8, 4.3, SH + 0.15, -SD + 1.6, '#202026');
  box(2.2, 0.95, 0.7, 4.3, SH + 0.3 + 0.475, -SD + 1.9, DARK);
  box(2.3, 0.06, 0.8, 4.3, SH + 1.28, -SD + 1.9, '#2c2c33');
  for (const dx of [-0.65, 0.65]) cyl(0.2, 0.05, 4.3 + dx, SH + 1.33, -SD + 1.9, '#55555e');
  box(0.55, 0.36, 0.03, 4.3, SH + 1.5, -SD + 2.1, '#8d939a', -0.25);
  // amps behind the singers
  for (const x of [-2.6, 2.6]) box(0.9, 0.8, 0.45, x, SH + 0.4, -SD + 0.9, '#1e1e24');
  // monitor wedges (photo 07) and mic stands
  for (const x of [-4.8, -2.2, 0, 2.2, 4.8]) box(1.1, 0.42, 0.65, x, SH + 0.24, -0.5, '#121216', -0.5);
  for (const x of [-2.6, 0, 2.6]) {
    strut([x, SH, -1.3], [x, SH + 1.5, -1.3], 0.035, '#2b2b2b');
    cyl(0.25, 0.03, x, SH + 0.02, -1.3, '#2b2b2b');
  }

  // LED wall: frame here, the picture in the text atlas below.
  const LW = Math.min(W - 0.6, 15), LH = LW * 0.42, LZ = BZ + S + 0.15, LY = SH + 0.75 + LH / 2;
  box(LW + 0.36, LH + 0.36, 0.18, 0, LY, LZ - 0.1, '#0c0c0f');
  strut([-LW / 2 + 0.6, TH - S, LZ - 0.12], [-LW / 2 + 0.6, LY + LH / 2, LZ - 0.12], 0.05, METAL); // hangers
  strut([LW / 2 - 0.6, TH - S, LZ - 0.12], [LW / 2 - 0.6, LY + LH / 2, LZ - 0.12], 0.05, METAL);

  // Marquee plinth at the stage lip (photo 03), stage-right.
  const MX = W / 2 - 3.6, MW = 5.6, MH = MW * (192 / 1024) * 1.15;
  box(MW + 0.2, 0.3, 0.5, MX, 0.15, 0.55, '#111');

  // Crowd barricade with a centre aisle (photo 05): panels, top rail and feet, 3.4 m off the stage.
  const BRZ = 3.4, BRX = Math.min(TX + 3, L.firstTier * 0.9);
  for (const sx of [-1, 1]) {
    const x0 = sx * 0.9, x1 = sx * BRX, len = Math.abs(x1 - x0), mid = (x0 + x1) / 2;
    box(len, 1.0, 0.05, mid, 0.62, BRZ, '#7d838a');
    box(len, 0.07, 0.12, mid, 1.15, BRZ, '#a9afb6');
    box(len, 0.06, 0.7, mid, 0.03, BRZ - 0.3, '#5f656b');
    for (let i = 0; i <= Math.round(len); i++) box(0.06, 1.15, 0.06, x0 + sx * (i * len) / Math.round(len), 0.57, BRZ, '#a9afb6');
  }

  const stageGeo = keep(mergeGeometries(parts)!);
  for (const p of parts) p.dispose();
  group.add(new THREE.Mesh(stageGeo, keep(new THREE.MeshLambertMaterial({ vertexColors: true }))));

  // ================================================================ text atlas (1 draw call): LED wall, marquee, truss strip
  const AW = 1024, atlas = document.createElement('canvas');
  atlas.width = AW; atlas.height = AW;
  const ag = atlas.getContext('2d')!;
  const tex = keep(new THREE.CanvasTexture(atlas));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const R_LED = [0, 0, AW, 430], R_MAR = [0, 440, AW, 192], R_STRIP = [0, 640, AW, 96];
  drawMarquee(ag, R_MAR);
  drawStrip(ag, R_STRIP);
  let page = 0;
  drawLed(ag, R_LED, page);
  const planeUV = (w: number, h: number, r: number[]) => {
    const g = new THREE.PlaneGeometry(w, h), uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (r[0] + uv.getX(i) * r[2]) / AW, 1 - (r[1] + (1 - uv.getY(i)) * r[3]) / AW);
    return g;
  };
  const STRIP_W = TX * 2 - 0.6;
  const textGeo = keep(mergeGeometries([
    planeUV(LW, LH, R_LED).translate(0, LY, LZ),
    planeUV(MW, MH, R_MAR).translate(MX, 0.3 + MH / 2, 0.82),
    planeUV(STRIP_W, STRIP_W * (96 / 1024), R_STRIP).translate(0, TH - S - 0.02 - STRIP_W * (96 / 2048), TZ + S + 0.03),
  ])!);
  const textMat = keep(new THREE.MeshBasicMaterial({ map: tex, alphaTest: 0.4, fog: false }));
  group.add(new THREE.Mesh(textGeo, textMat));

  // ================================================================ moving-head beams (white/blue fans, photos 05–07)
  const BEAMS = 8, BEAM_L = 14;
  const beamMat = keep(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  const beams = new THREE.InstancedMesh(keep(new THREE.ConeGeometry(0.38, BEAM_L, 10, 1, true).translate(0, -BEAM_L / 2, 0)), beamMat, BEAMS);
  beams.frustumCulled = false;
  beams.visible = false;
  beams.renderOrder = 3;
  group.add(beams);
  const beamX = Array.from({ length: BEAMS }, (_, i) => -TX + 1 + (i * (TX * 2 - 2)) / (BEAMS - 1));
  const BEAM_COL = ['#dbe8ff', '#4d6bff', '#dbe8ff', '#7a5cff'];
  for (let i = 0; i < BEAMS; i++) beams.setColorAt(i, col.set(BEAM_COL[Math.min(i, BEAMS - 1 - i) % 4]));

  // ================================================================ crowd (3 draw calls)
  const tier = (() => { try { const s = JSON.parse(localStorage.getItem('daiict-verse:quality') || '{}'); return s.mode && s.mode !== 'auto' ? s.mode : s.auto ?? guessTier(); } catch { return guessTier(); } })();
  const low = tier === 'low';
  const COUNT = low ? 100 : 240;
  const rand = mulberry(2027);
  interface Fan { x: number; z: number; y: number; yaw: number; sy: number; amp: number; ph: number; dance: boolean; hands: boolean; phone: number; bi: number; hi: number }
  const fans: Fan[] = [];
  const thMin = L.angleMin, thMax = L.angleMax, th0 = Math.atan2(N[0], N[1]);
  const fan = (x: number, z: number, y: number, o: Partial<Fan> = {}): Fan =>
    ({ x, z, y, yaw: Math.atan2(-x, -z), sy: 1, amp: 0.03, ph: rand(), dance: true, hands: false, phone: -1, bi: 0, hi: 0, ...o });
  // On stage: singer and two backing vocalists at the mics (photo 03), drummer, keys, DJ. All face the seats.
  const perf = [fan(0, -1.65, SH, { amp: 0.06 }), fan(-2.6, -1.65, SH), fan(2.6, -1.65, SH),
    fan(0, RZ - 0.2, DY, { amp: 0.05 }), fan(-4.2, -3.0, SH), fan(4.3, -SD + 1.25, SH + 0.3, { hands: true, amp: 0.08 })];
  for (const p of perf) { p.yaw = 0; fans.push(p); }
  const PERF = fans.length;
  const standing = Math.round(COUNT * 0.65);
  for (let i = PERF; i < COUNT; i++) {
    if (i < standing) {
      // Packed orchestra behind the barricade.
      const r = BRZ + 1 + Math.sqrt(rand()) * (L.firstTier - BRZ - 1.8);
      const th = th0 + (thMin - th0 + 0.1 + rand() * (thMax - thMin - 0.2)) * Math.min(1, r / (L.firstTier - 1));
      const [x, z] = toLocal(F[0] + Math.sin(th) * r, F[1] + Math.cos(th) * r);
      if (z < BRZ + 0.6) continue;
      const hands = rand() < 0.45;
      fans.push(fan(x, z, 0, { sy: 0.92 + rand() * 0.16, amp: 0.05 + rand() * 0.09, ph: rand() * 0.25, hands, phone: hands && rand() < 0.5 ? 0 : -1 }));
    } else {
      const ti = Math.floor(rand() * rand() * 10);                 // denser near the front
      const r = L.firstTier + (ti + 0.55) * L.tread, th = thMin + 0.04 + rand() * (thMax - thMin - 0.08);
      const [x, z] = toLocal(F[0] + Math.sin(th) * r, F[1] + Math.cos(th) * r);
      const hands = rand() < 0.2;
      fans.push(fan(x, z, (ti + 1) * L.rise - 0.45, { sy: 0.85, amp: 0.02, dance: rand() < 0.4, hands, phone: hands && rand() < 0.6 ? 0 : -1 }));
    }
  }
  // two crew in the pit, by the aisle
  fans.push(fan(-1.6, 2.2, 0, { yaw: Math.PI, dance: false }), fan(1.7, 2.5, 0, { yaw: Math.PI * 0.9, dance: false }));

  const bodyGeo = keep(mergeGeometries([
    new THREE.BoxGeometry(0.34, 0.72, 0.2).translate(0, 0.36, 0),   // legs
    new THREE.BoxGeometry(0.44, 0.66, 0.26).translate(0, 1.05, 0),  // torso
  ])!);
  const headGeo = keep(new THREE.SphereGeometry(0.15, 7, 5).translate(0, 1.56, 0));
  const handsGeo = keep(mergeGeometries([
    new THREE.SphereGeometry(0.15, 7, 5).translate(0, 1.56, 0),
    new THREE.BoxGeometry(0.09, 0.62, 0.09).rotateZ(-0.35).translate(0.33, 1.62, 0.04),
    new THREE.BoxGeometry(0.09, 0.62, 0.09).rotateZ(0.35).translate(-0.33, 1.62, 0.04),
  ])!);
  const fanMat = keep(new THREE.MeshLambertMaterial());
  const nHands = fans.filter((f) => f.hands).length;
  const bodies = new THREE.InstancedMesh(bodyGeo, fanMat, fans.length);
  const heads = new THREE.InstancedMesh(headGeo, fanMat, fans.length - nHands);
  const hands = new THREE.InstancedMesh(handsGeo, fanMat, nHands);
  const SHIRTS = ['#212529', '#212529', '#343a40', '#f8f9fa', '#1c7ed6', '#d6336c', '#7048e8', '#f59f00', '#2b8a3e', '#495057', '#e8590c'];
  const SKIN = ['#8d5524', '#a0673a', '#c68642', '#b5774a', '#e0ac69'];
  let hc = 0, hh = 0;
  for (let i = 0; i < fans.length; i++) {
    const f = fans[i];
    f.bi = i;
    if (f.hands) { f.hi = hh++; hands.setColorAt(f.hi, col.set(SKIN[i % SKIN.length])); }
    else { f.hi = hc++; heads.setColorAt(f.hi, col.set(SKIN[i % SKIN.length])); }
    bodies.setColorAt(i, col.set(i < PERF ? '#151518' : SHIRTS[Math.floor(rand() * SHIRTS.length)]));
  }
  group.add(bodies, heads, hands);
  const o3 = new THREE.Object3D();
  const place = (f: Fan, lift: number) => {
    o3.position.set(f.x, f.y + lift, f.z);
    o3.rotation.set(0, f.yaw, 0);
    o3.scale.set(1, f.sy, 1);
    o3.updateMatrix();
    bodies.setMatrixAt(f.bi, o3.matrix);
    (f.hands ? hands : heads).setMatrixAt(f.hi, o3.matrix);
  };
  for (const f of fans) place(f, 0);
  for (const m of [bodies, heads, hands]) { m.computeBoundingSphere(); m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  const dancers = fans.filter((f) => f.dance);

  // ================================================================ dots (1 draw call): truss spots, blinders, tower pars, phones, confetti
  type Dot = { p: THREE.Vector3; r: THREE.Euler; s: THREE.Vector3 };
  const dots: Dot[] = [];
  const dot = (x: number, y: number, z: number, sx: number, sy = sx, rx = 0): number =>
    dots.push({ p: new THREE.Vector3(x, y, z), r: new THREE.Euler(rx, 0, 0), s: new THREE.Vector3(sx, sy, 1) }) - 1;
  const spots: number[] = [], blinders: number[] = [], pars: number[] = [];
  const FZ = TZ + S + 0.07;
  for (let i = 0; i < 9; i++) spots.push(dot(-TX + 1 + (i * (TX * 2 - 2)) / 8, TH + 0.08, FZ, 0.42));
  for (let i = 0; i < 8; i++) spots.push(dot(-TX + 1 + ((i + 0.5) * (TX * 2 - 2)) / 8, TH - S - 0.72 - STRIP_W * 0.047, FZ - 0.25, 0.34));
  for (let i = 0; i < 6; i++) blinders.push(dot(-TX + 1.6 + (i * (TX * 2 - 3.2)) / 5, TH + S + 0.22, TZ, 0.34));
  for (const sx of [-1, 1]) for (const y of [2.4, 4.6, 6.8, 8.6]) pars.push(dot(sx * (TX - S - 0.05), y, FZ, 0.3));
  const phones: { f: Fan; i: number }[] = [];
  for (const f of fans) if (f.phone === 0) phones.push({ f, i: (f.phone = dot(0, 0, 0, 0.075, 0.14)) });
  const NCONF = low ? 160 : 420;
  const CONF0 = dots.length;
  const CONF_COL = ['#b197fc', '#f783ac', '#ffffff', '#845ef7', '#ffd43b', '#e7f5ff', '#da77f2'];
  const conf = Array.from({ length: NCONF }, () => ({ vy: 0, sway: 0, spin: 0, ph: 0, live: false }));
  for (let i = 0; i < NCONF; i++) dot(0, -5, 0, 0.2, 0.13);
  const dotMesh = new THREE.InstancedMesh(keep(new THREE.CircleGeometry(0.5, 8)), keep(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, fog: false })), dots.length);
  dotMesh.frustumCulled = false;
  const setDot = (i: number) => { const d = dots[i]; m4.compose(d.p, q.setFromEuler(d.r), d.s); dotMesh.setMatrixAt(i, m4); };
  const confCol = (i: number) => col.set(CONF_COL[i % CONF_COL.length]);
  for (let i = 0; i < dots.length; i++) { setDot(i); dotMesh.setColorAt(i, i >= CONF0 ? confCol(i) : col.set('#555')); }
  group.add(dotMesh);

  // ================================================================ puffs (1 draw call, additive): haze, CO2 jets, floor glow
  const puffTex = keep(radialTexture());
  const puffMat = keep(new THREE.MeshBasicMaterial({ map: puffTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  type Puff = { x: number; y: number; z: number; w: number; h: number; c: THREE.Color; kind: 'haze' | 'jet' | 'glow' };
  const puffs: Puff[] = [];
  for (let i = 0; i < 7; i++) puffs.push({ x: (i - 3) * (LW / 6), y: SH + 2.5 + (i % 2) * 2.2, z: -SD + 2 + (i % 3) * 0.8, w: 7, h: 5, c: new THREE.Color(i % 2 ? '#5f3dc4' : '#3b5bdb'), kind: 'haze' });
  for (const x of [-6, 6]) puffs.push({ x, y: 4, z: 6, w: 10, h: 6, c: new THREE.Color('#4c3bb0'), kind: 'haze' });
  for (const x of [-W / 2 + 1.5, -2.8, 2.8, W / 2 - 1.5]) puffs.push({ x, y: SH, z: -0.3, w: 2.2, h: 6, c: new THREE.Color('#ff7eb6'), kind: 'jet' });
  puffs.push({ x: 0, y: 0.06, z: 7.5, w: 15, h: 11, c: new THREE.Color('#7048e8'), kind: 'glow' });
  const puffMesh = new THREE.InstancedMesh(keep(new THREE.PlaneGeometry(1, 1)), puffMat, puffs.length);
  puffMesh.frustumCulled = false;
  puffMesh.renderOrder = 4;
  puffMesh.visible = false;
  group.add(puffMesh);

  // ================================================================ quest + fest tee
  const quest: Quest = {
    id: QUEST_ID, text: TEXT.quest, reward: { xp: 120, rupees: 50 },
    steps: [{ kind: 'arrive', targets: () => ['oat'] }, { kind: 'stay', targets: () => ['oat'], secs: 45 }],
  } as Quest;
  if (!QUESTS.some((x) => x.id === QUEST_ID)) QUESTS.splice(Math.min(1, QUESTS.length), 0, quest); // right after first-day: tracked by default
  if (!teeHooked) {
    teeHooked = true;
    ctx.bus.on('questDone', ({ id }) => { if (id === QUEST_ID) ctx.toast(TEXT.teeToast, '👕'); });
  }

  // ================================================================ DJ (WebAudio synth)
  const dj = FLAG === 'quiet' ? null : makeDJ();

  // ================================================================ per frame
  let beatsSeen = -1, hue = 260, lastDrop = -1, jetT = 9, lit = -1;
  const PHONE_OFF = new THREE.Vector3(0.42, 2.02, 0.1), tmp = new THREE.Vector3(), FLAT = new THREE.Euler(-Math.PI / 2, 0, 0);
  const drop = (spread: boolean) => {
    jetT = 0;
    for (let i = 0; i < NCONF; i++) {
      const c = conf[i], d = dots[CONF0 + i];
      if (c.live && !spread) continue; // still falling from the last drop
      d.p.set((rand() * 2 - 1) * (TX + 2), spread ? 1 + rand() * (TH + 1) : TH - 1 + rand() * 3, -1.5 + rand() * (L.firstTier + 1));
      c.vy = 0.55 + rand() * 0.7; c.sway = 0.2 + rand() * 0.4; c.spin = 2 + rand() * 5; c.ph = rand() * 6; c.live = true;
    }
  };
  if (FLAG === 'drop') drop(true);

  return {
    update(dt, time, player) {
      const [plx, plz] = toLocal(player.x, player.z);
      const d = Math.hypot(plx, plz - 6);
      const beat = dj?.update(d) ?? time / BEAT;
      if (d > FAR) return;
      const night = FLAG === 'night' || FLAG === 'drop' ? 1 : FLAG === 'day' ? 0 : ctx.night();
      const show = night > 0.1;
      const frac = beat - Math.floor(beat), kick = Math.pow(1 - frac, 3);

      for (const f of dancers) place(f, Math.abs(Math.sin((beat + f.ph) * Math.PI)) * f.amp);
      bodies.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = hands.instanceMatrix.needsUpdate = true;
      for (const { f, i } of phones) {
        tmp.copy(PHONE_OFF).applyAxisAngle(up, f.yaw);
        dots[i].p.set(f.x + tmp.x, f.y + tmp.y + Math.abs(Math.sin((beat + f.ph) * Math.PI)) * f.amp, f.z + tmp.z);
        dots[i].r.set(0, f.yaw, 0);
        setDot(i);
      }

      // LED page every 4 bars; light colours on the beat.
      const bar = Math.floor(beat / 4);
      if (Math.floor(bar / 4) !== page) { page = Math.floor(bar / 4); drawLed(ag, R_LED, page); tex.needsUpdate = true; }
      if (Math.floor(beat) !== beatsSeen) {
        beatsSeen = Math.floor(beat);
        if (beatsSeen % 4 === 0) hue = (hue + 37) % 360;
        for (const i of spots) dotMesh.setColorAt(i, show ? col.set('#fff3d6').multiplyScalar(0.55 + 0.45 * night) : col.set('#6b6b6b'));
        blinders.forEach((i, k) => dotMesh.setColorAt(i, show && (beatsSeen + k) % 2 === 0 ? col.set('#ff2b2b') : col.set('#5a1a1a')));
        pars.forEach((i, k) => dotMesh.setColorAt(i, show ? col.setHSL(((hue + (k % 2) * 40 + (beatsSeen % 2) * 30) % 360) / 360, 1, 0.6) : col.set('#555')));
        if (lit !== (show ? 1 : 0)) { lit = show ? 1 : 0; for (const { i } of phones) dotMesh.setColorAt(i, show ? col.set('#dbe7ff') : col.set('#2b2b30')); }
        dotMesh.instanceColor!.needsUpdate = true;
        // A confetti + CO2 drop every 16 bars at night (every 4 with ?synapse=drop).
        const every = FLAG === 'drop' ? 16 : 64;
        const n = Math.floor(beatsSeen / every);
        if (show && n !== lastDrop) { if (lastDrop >= 0) drop(false); lastDrop = n; }
      }
      textMat.color.setScalar(0.85 + 0.15 * kick);

      // confetti
      for (let i = 0; i < NCONF; i++) {
        const c = conf[i];
        if (!c.live) continue;
        const dd = dots[CONF0 + i];
        dd.p.y -= c.vy * dt;
        dd.p.x += Math.sin(time * 1.7 + c.ph) * c.sway * dt;
        if (dd.p.y <= 0.03) { dd.p.y = 0.03; dd.r.set(-Math.PI / 2, 0, c.ph); c.live = false; }
        else dd.r.set(time * c.spin + c.ph, time * c.spin * 0.7, c.ph);
        setDot(CONF0 + i);
      }
      dotMesh.instanceMatrix.needsUpdate = true;

      beams.visible = puffMesh.visible = show;
      if (!show) return;
      jetT += dt;
      // Beams: mirrored pairs fanning in a V, half over the crowd and half up into the sky (photos 05, 06).
      beamMat.opacity = 0.16 + 0.18 * night * (0.6 + 0.4 * kick);
      for (let i = 0; i < BEAMS; i++) {
        const mir = i < BEAMS / 2 ? -1 : 1, k = Math.min(i, BEAMS - 1 - i);
        const ph = time * 0.55 + k * 0.7;
        const sky = Math.floor(beat / 16) % 2 === k % 2;
        va.set(beamX[i], TH - S - 0.3, (TZ + BZ) / 2);
        if (sky) vb.set(va.x + mir * (6 + Math.sin(ph) * 5), TH + 14, va.z + 6 + Math.cos(ph) * 4);
        else vb.set(beamX[i] * 0.4 + Math.sin(ph) * 6, 0, 7 + Math.cos(ph * 0.8) * 4);
        const len = va.distanceTo(vb);
        q.setFromUnitVectors(tmp.set(0, -1, 0), vb.sub(va).normalize());
        m4.compose(va, q, sc.set(1 + kick * 0.3, len / BEAM_L, 1 + kick * 0.3));
        beams.setMatrixAt(i, m4);
      }
      beams.instanceMatrix.needsUpdate = true;
      // Puffs: haze faces the player, CO2 jets fire on drops, the floor glow pulses on the kick.
      for (let i = 0; i < puffs.length; i++) {
        const p = puffs[i];
        let a = 0, w = p.w, h = p.h;
        if (p.kind === 'glow') {
          m4.compose(va.set(p.x, p.y, p.z), q.setFromEuler(FLAT), sc.set(w, h, 1));
          a = 0.35 * night * (0.4 + 0.6 * kick);
        } else {
          if (p.kind === 'jet') {
            const grow = Math.min(1, jetT / 0.25);
            a = jetT < 2.2 ? Math.max(0, 1 - jetT / 2.2) * 0.9 : 0;
            h *= grow; w *= 0.5 + grow * 0.7;
          } else a = 0.16 * night * (0.8 + 0.2 * Math.sin(time * 0.4 + i));
          q.setFromAxisAngle(up, Math.atan2(plx - p.x, plz - p.z));
          m4.compose(va.set(p.x, p.y + (p.kind === 'jet' ? h / 2 : 0), p.z), q, sc.set(w, Math.max(0.01, h), 1));
        }
        puffMesh.setMatrixAt(i, m4);
        puffMesh.setColorAt(i, col.copy(p.c).multiplyScalar(a));
      }
      puffMesh.instanceMatrix.needsUpdate = true;
      puffMesh.instanceColor!.needsUpdate = true;
    },
    dispose() {
      ctx.scene.remove(group);
      for (const x of disposables) x.dispose();
      for (const m of [bodies, heads, hands, beams, dotMesh, puffMesh]) m.dispose();
      dj?.dispose();
      const i = QUESTS.indexOf(quest);
      if (i >= 0) QUESTS.splice(i, 1);
    },
  };
}

// ------------------------------------------------------------------ atlas drawing

const FONT = '"Arial Black", "Helvetica Neue", system-ui, sans-serif';

/** The LED wall (photos 03, 04, 06): black, white line art, red/orange glow bleeding in from the edges. */
function drawLed(g: CanvasRenderingContext2D, r: number[], page: number) {
  const [x0, y0, w, h] = r;
  g.save();
  g.beginPath(); g.rect(x0, y0, w, h); g.clip();
  g.fillStyle = '#050507'; g.fillRect(x0, y0, w, h);
  const blob = (x: number, y: number, rad: number, c: string) => {
    const grd = g.createRadialGradient(x, y, 0, x, y, rad);
    grd.addColorStop(0, c); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(x0, y0, w, h);
  };
  blob(x0 + 30, y0 + h * 0.85, 230, 'rgba(255,120,40,0.75)');
  blob(x0 + w - 70, y0 + h * 0.6, 160, 'rgba(220,30,40,0.55)');
  // faint LED pixel grid
  g.fillStyle = 'rgba(255,255,255,0.035)';
  for (let x = x0; x < x0 + w; x += 8) g.fillRect(x, y0, 1, h);
  for (let y = y0; y < y0 + h; y += 8) g.fillRect(x0, y, w, 1);
  g.strokeStyle = '#f1f3f5'; g.fillStyle = '#f8f9fa'; g.lineWidth = 3; g.lineCap = 'round';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const cx = x0 + w / 2, cy = y0 + h / 2;
  switch (page % 4) {
    case 0: { // "HELLO DA-IICT" with a line-art singer (photo 06)
      singer(g, x0 + w * 0.3, cy + 10, h * 0.42);
      g.font = `900 78px ${FONT}`;
      g.fillText(TEXT.hello[0], x0 + w * 0.64, cy - 46);
      g.fillText(TEXT.hello[1], x0 + w * 0.64, cy + 46);
      break;
    }
    case 1: { // mandala line art, after the stage visuals in photos 03/04
      for (let ring = 0; ring < 4; ring++) {
        const rr = 40 + ring * 38, petals = 8 + ring * 4;
        for (let i = 0; i < petals; i++) {
          const a = (i / petals) * Math.PI * 2 + ring * 0.2;
          g.beginPath();
          g.ellipse(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, 14 + ring * 3, 6 + ring, a, 0, Math.PI * 2);
          g.stroke();
        }
        g.beginPath(); g.arc(cx, cy, rr + 20, 0, Math.PI * 2); g.globalAlpha = 0.4; g.stroke(); g.globalAlpha = 1;
      }
      g.beginPath(); g.arc(cx, cy, 22, 0, Math.PI * 2); g.fill();
      break;
    }
    case 2: { // #DAkaTyohaar
      g.font = `900 104px ${FONT}`;
      g.fillText(TEXT.tag, cx, cy - 20);
      g.font = `700 30px ${FONT}`; g.globalAlpha = 0.8;
      g.fillText(TEXT.tagSub, cx, cy + 66); g.globalAlpha = 1;
      g.beginPath(); g.moveTo(cx - 360, cy + 32); g.lineTo(cx + 360, cy + 32); g.stroke();
      break;
    }
    default: { // tonight's schedule
      g.font = `900 52px ${FONT}`;
      g.fillText(TEXT.schedule.title, cx, y0 + 62);
      g.font = `700 34px ${FONT}`;
      TEXT.schedule.rows.forEach(([t, what], i) => {
        const y = y0 + 140 + i * 70;
        g.textAlign = 'right'; g.globalAlpha = 0.75; g.fillText(t, cx - 150, y);
        g.textAlign = 'left'; g.globalAlpha = 1; g.fillText(what, cx - 120, y);
      });
      g.textAlign = 'center';
    }
  }
  g.restore();
}

/** A white-lit singer portrait on black (photo 06): filled hair, face and shoulders, dark features, a mic. */
function singer(g: CanvasRenderingContext2D, x: number, y: number, s: number) {
  g.save();
  g.translate(x, y); g.scale(s / 100, s / 100);
  g.fillStyle = '#e9ecef';
  g.beginPath(); g.moveTo(-70, 100); g.quadraticCurveTo(-66, 20, -22, 8); g.lineTo(22, 8); g.quadraticCurveTo(66, 20, 70, 100); g.fill(); // shoulders
  g.fillRect(-12, -10, 24, 24);                                                                   // neck
  g.beginPath(); g.ellipse(0, -42, 27, 34, 0, 0, Math.PI * 2); g.fill();                          // face
  g.beginPath(); g.ellipse(-4, -74, 34, 18, -0.2, 0, Math.PI * 2); g.fill();                      // swept hair
  g.fillStyle = '#050507';
  g.fillRect(-17, -50, 13, 5); g.fillRect(4, -50, 13, 5);                                         // shades
  g.beginPath(); g.moveTo(-20, -24); g.quadraticCurveTo(0, -2, 20, -24); g.quadraticCurveTo(0, -12, -20, -24); g.fill(); // beard
  g.fillRect(-1, 30, 2, 60);                                                                      // shirt placket
  g.fillStyle = '#e9ecef';
  g.beginPath(); g.ellipse(30, -18, 12, 20, 0.4, 0, Math.PI * 2); g.fill();                       // hand on the mic
  g.strokeStyle = '#050507'; g.lineWidth = 5;
  g.beginPath(); g.moveTo(20, -34); g.lineTo(40, 6); g.stroke();                                   // mic
  g.restore();
}

/** Light-up marquee letters (photo 03): warm white letters with a glow, on a transparent background. */
function drawMarquee(g: CanvasRenderingContext2D, r: number[]) {
  const [x0, y0, w, h] = r;
  g.clearRect(x0, y0, w, h);
  g.save();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `900 ${Math.round(h * 0.9)}px ${FONT}`;
  g.fillStyle = '#fffaf0'; g.shadowColor = '#ffe8b0'; g.shadowBlur = 10;
  g.fillText(TEXT.marquee, x0 + w / 2, y0 + h * 0.54, w * 0.98);
  g.restore();
}

/** Thin strip under the front truss: Synapse + #DAkaTyohaar. */
function drawStrip(g: CanvasRenderingContext2D, r: number[]) {
  const [x0, y0, w, h] = r;
  g.save();
  g.fillStyle = '#0b0b10'; g.fillRect(x0, y0, w, h);
  const grd = g.createLinearGradient(x0, 0, x0 + w, 0);
  grd.addColorStop(0, '#7048e8'); grd.addColorStop(0.5, '#d6336c'); grd.addColorStop(1, '#7048e8');
  g.fillStyle = grd; g.fillRect(x0, y0 + h - 8, w, 8); g.fillRect(x0, y0, w, 4);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `900 ${Math.round(h * 0.5)}px ${FONT}`;
  g.fillText(TEXT.strip, x0 + w / 2, y0 + h * 0.5, w * 0.96);
  g.restore();
}

function radialTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.45, 'rgba(255,255,255,0.45)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

// ------------------------------------------------------------------ helpers

function mulberry(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A tiny four-on-the-floor house loop, synthesised live: no files to download. Returns the beat position
 * (in beats, from the audio clock) so the lights stay in sync with what you hear.
 */
function makeDJ() {
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  let ac: AudioContext;
  try { ac = new AC(); } catch { return null; }
  const out = ac.createGain();
  out.gain.value = 0;
  const comp = ac.createDynamicsCompressor();
  out.connect(comp).connect(ac.destination);
  const resume = () => { if (ac.state === 'suspended') void ac.resume(); };
  addEventListener('pointerdown', resume);
  addEventListener('keydown', resume);

  const noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
  const nd = noise.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

  const env = (g: GainNode, t: number, peak: number, decay: number) => {
    g.gain.setValueAtTime(peak, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + decay);
  };
  const kick = (t: number) => {
    const o = ac.createOscillator(), g = ac.createGain();
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    env(g, t, 1, 0.32);
    o.connect(g).connect(out); o.start(t); o.stop(t + 0.35);
  };
  const hiss = (t: number, type: BiquadFilterType, freq: number, peak: number, decay: number) => {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noise; f.type = type; f.frequency.value = freq;
    env(g, t, peak, decay);
    s.connect(f).connect(g).connect(out); s.start(t, Math.random() * 0.5); s.stop(t + decay + 0.02);
  };
  const synth = (t: number, freqs: number[], type: OscillatorType, cutoff: number, peak: number, decay: number) => {
    const f = ac.createBiquadFilter(), g = ac.createGain();
    f.type = 'lowpass'; f.frequency.setValueAtTime(cutoff, t); f.frequency.exponentialRampToValueAtTime(cutoff * 0.3, t + decay);
    env(g, t, peak, decay);
    f.connect(g).connect(out);
    for (const fr of freqs) { const o = ac.createOscillator(); o.type = type; o.frequency.value = fr; o.connect(f); o.start(t); o.stop(t + decay + 0.02); }
  };
  // Am – F – C – G, one chord per bar.
  const ROOTS = [55, 43.65, 65.41, 49];
  const CHORDS = [[220, 261.6, 329.6], [174.6, 220, 261.6], [261.6, 329.6, 392], [196, 246.9, 293.7]];
  const step = (k: number, t: number) => {
    const s = k % 16, bar = Math.floor(k / 16) % 4;
    if (s % 4 === 0) kick(t);
    if (s === 4 || s === 12) hiss(t, 'bandpass', 1500, 0.5, 0.16);
    if (s % 4 === 2) hiss(t, 'highpass', 7000, 0.25, 0.11);
    else if (s % 2 === 1) hiss(t, 'highpass', 9000, 0.08, 0.04);
    if (s % 4 === 2 || s === 15) synth(t, [ROOTS[bar]], 'sawtooth', 420, 0.45, 0.18);
    if (s === 0 || s === 6 || s === 10) synth(t, CHORDS[bar], 'square', 1600, 0.06, 0.22);
  };

  const t0 = ac.currentTime + 0.1;
  let k = 0, wasOn = false;
  const radioOn = () => !!document.querySelector('.radio.playing');
  return {
    /** `d`: player's distance to the dance floor. Returns the current beat position. */
    update(d: number): number {
      const now = ac.currentTime;
      const vol = document.hidden ? 0 : Math.pow(THREE.MathUtils.clamp(1 - d / 110, 0, 1), 2) * 0.5 * (radioOn() ? 0.2 : 1);
      out.gain.setTargetAtTime(vol, now, 0.15);
      const on = vol > 0.002 && ac.state === 'running';
      if (on) {
        if (!wasOn) k = Math.max(k, Math.ceil((now + 0.05 - t0) / S16));
        while (t0 + k * S16 < now + 0.15) { step(k, t0 + k * S16); k++; }
      }
      wasOn = on;
      return (now - t0) / BEAT;
    },
    dispose() {
      removeEventListener('pointerdown', resume);
      removeEventListener('keydown', resume);
      void ac.close();
    },
  };
}
