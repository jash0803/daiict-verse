/**
 * Synapse (D2 / V2): the cultural fest. Lazy-loaded by the events engine (src/systems/events.ts) only while Synapse
 * is live, and fully disposed when it ends. Two sets (owner's call, 2026-12-17):
 *
 *  1. **OAT** (v1, unchanged): goalpost truss, speaker stacks, DJ booth, "SYNAPSE" banner, a pulsing LED wall, a crowd
 *     dancing in the orchestra and on the tiers, moving-head beams and par cans at night.
 *  2. **Pronite on the Ground** (v2), on the shared Ground stage just in front of the south goal (SAC1 side)
 *     (src/events/shared/ground-stage.ts; Navratri and i.Fest use the same stage with their own decoration).
 *     Built from the owner's pronite photo (refs/events/synapse/web/00-…) plus Synapse'20 and '24 photos:
 *      - a wide, dark stage: the shared deck and roof truss, plus side wings (angled trusses down to outer towers,
 *        black scrims, hanging line arrays) so the rig spans about 30 m,
 *      - a row of warm-white spots along the roof truss and the wings, a second row on the lower bar, amber pars
 *        down the wing ladders, white blinders on the outer towers, red blinders on top,
 *      - a small LED screen hanging top centre (HELLO DA-IICT, a mandala, #DAkaTyohaar, tonight's schedule),
 *        vertical blue LED strips behind the band, light-up SYNAPSE marquee letters on the stage lip,
 *      - band set: drum riser with a perspex shield, keys, wedges, mic stands, singer + two backing vocalists,
 *      - **8 CO2 jets** across the front (every 8 bars at night), a confetti drop every 16 bars, white/blue beams,
 *        thin haze, a barricade with a centre aisle and a packed crowd with phones up.
 *
 * Shared: one WebAudio DJ synth (124 BPM, no audio files; volume by distance to the nearer set, ducks under the
 * radio), the "Attend Synapse" quest (added only while live; finishing it unlocks `festTee`). The NPC crowd goes to the
 * OAT in the evening and to the Ground pronite after dark.
 *
 * Debug: `?event=synapse` (D1) forces the fest; `?synapse=night` forces the light shows, `?synapse=day` turns them
 * off, `?synapse=drop` forces night with CO2 + confetti every 4 bars, `?synapse=quiet` mutes the DJ.
 *
 * Budget: OAT set 9 draw calls, Ground set 8 (kit 1, text atlas 1, beams+CO2 1, lights+phones+confetti 1,
 * haze+glow 1, crowd 3). Each set skips its updates beyond 150 m. Nothing at all when Synapse isn't live.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { oatLayout } from '../buildings/sac-oat';
import { QUESTS } from '../systems/quests';
import { guessTier } from '../systems/quality';
import type { EventContext, EventStage } from '../systems/events';
import type { Vec2 } from '../world/geo';
import { STAGE, barricade, groundStage, mergePainted, paintGeo, rodGeo, stageShell, trussGeo } from './shared/ground-stage';
import { STALL_THEMES, groundStalls } from './shared/ground-stalls';

// ------------------------------------------------------------------ text (same tone as lines.ts)
const TEXT = {
  quest: {
    title: 'Attend Synapse',
    blurb: 'Fest night at the OAT. Attendance is not compulsory. Vibes are.',
    steps: ['Reach the OAT for Synapse', 'Vibe through the DJ set (stay at the OAT)'],
  },
  teeToast: 'Fest tee unlocked! Pehen ke photo khinchwa (P).',
  // OAT set (v1)
  banner: 'SYNAPSE',
  bannerSub: 'DA-IICT CULTURAL FEST',
  screen: ['SYNAPSE', 'DJ NIGHT'],
  // Ground pronite (v2)
  marquee: 'SYNAPSE',
  hello: ['HELLO', 'DA-IICT'],
  tag: '#DAkaTyohaar',
  tagSub: 'SYNAPSE · THE FEST OF DA-IICT',
  schedule: {
    title: 'TONIGHT',
    rows: [['8 PM', 'PRONITE · GROUND'], ['10 PM', 'BATTLE OF BANDS · OAT'], ['10 PM', 'PROM NIGHT · SAC'], ['ALL NIGHT', 'HUNGRITO FOOD GULLY']],
  },
} as const;

const params = new URLSearchParams(location.search);
const FLAG = params.get('synapse');
const QUEST_ID = 'synapse';
const BPM = 124, BEAT = 60 / BPM, S16 = BEAT / 4;
const FAR = 150;

type Quest = (typeof QUESTS)[number];
type V3 = [number, number, number];
type Tier = 'low' | 'medium' | 'high' | string;
interface SetPiece {
  /** Player distance to this set's crowd. */
  dist(player: { x: number; z: number }): number;
  update(dt: number, time: number, beat: number, night: number, player: { x: number; z: number }): void;
  dispose(): void;
}
let teeHooked = false;

export function build(ctx: EventContext): EventStage {
  const tier: Tier = (() => { try { const s = JSON.parse(localStorage.getItem('daiict-verse:quality') || '{}'); return s.mode && s.mode !== 'auto' ? s.mode : s.auto ?? guessTier(); } catch { return guessTier(); } })();
  const sets: SetPiece[] = [buildOat(ctx, tier)];
  const ring = ctx.places.get('ground')?.ring;
  const ground = ring ? buildGround(ctx, tier, ring) : null;
  if (ground) sets.push(ground.set);

  // NPC crowd: the OAT in the evening, the Ground pronite after dark.
  let crowdAt = '';
  const moveCrowd = (night: number) => {
    const want = ground && night > 0.5 ? 'ground' : 'oat';
    if (want === crowdAt) return;
    crowdAt = want;
    if (want === 'ground' && ground) ctx.setCrowd(ground.crowdAt, 10, ctx.def.crowd.share);
    else ctx.setCrowd(oatCrowdAt(), 4.5, ctx.def.crowd.share);
  };
  moveCrowd(FLAG === 'night' || FLAG === 'drop' ? 1 : FLAG === 'day' ? 0 : ctx.night());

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

  const dj = FLAG === 'quiet' ? null : makeDJ();

  return {
    update(dt, time, player) {
      const d = sets.map((s) => s.dist(player));
      const beat = dj?.update(Math.min(...d)) ?? time / BEAT;
      const night = FLAG === 'night' || FLAG === 'drop' ? 1 : FLAG === 'day' ? 0 : ctx.night();
      moveCrowd(night);
      sets.forEach((s, i) => { if (d[i] <= FAR) s.update(dt, time, beat, night, player); });
    },
    dispose() {
      for (const s of sets) s.dispose();
      dj?.dispose();
      const i = QUESTS.indexOf(quest);
      if (i >= 0) QUESTS.splice(i, 1);
    },
  };
}

function oatCrowdAt(): Vec2 {
  const F = oatLayout.focus, N = oatLayout.facing;
  return [F[0] + N[0] * 6.5, F[1] + N[1] * 6.5];
}

// ================================================================================================ OAT set (v1)
function buildOat(ctx: EventContext, tier: Tier): SetPiece {
  const L = oatLayout;
  const F = L.focus, N = L.facing;
  const T: Vec2 = [N[1], -N[0]];
  const W = L.stageWidth || 16, SD = L.stageDepth || 6, SH = L.stageHeight || 1;
  const yaw = Math.atan2(N[0], N[1]); // local +z → N (towards the seats), local +x → T
  const world = (x: number, z: number): Vec2 => [F[0] + T[0] * x + N[0] * z, F[1] + T[1] * x + N[1] * z];

  const group = new THREE.Group();
  group.name = 'event-synapse-oat';
  group.position.set(F[0], 0, F[1]);
  group.rotation.y = yaw;
  ctx.scene.add(group);
  const disposables: { dispose(): void }[] = [];
  const keep = <X extends { dispose(): void }>(x: X) => { disposables.push(x); return x; };

  // ---------------------------------------------------------------- static stage kit (1 draw call, vertex colours)
  const parts: THREE.BufferGeometry[] = [];
  const col = new THREE.Color();
  const tint = (g: THREE.BufferGeometry, c: string) => {
    col.set(c);
    const n = g.getAttribute('position').count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    parts.push(g);
  };
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: string) =>
    tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
  const up = new THREE.Vector3(0, 1, 0), va = new THREE.Vector3(), vb = new THREE.Vector3(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
  const strut = (a: V3, b: V3, t: number, c: string) => {
    va.set(...a); vb.set(...b);
    const len = va.distanceTo(vb);
    q.setFromUnitVectors(up, vb.clone().sub(va).normalize());
    m4.compose(va.add(vb).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1));
    tint(new THREE.BoxGeometry(t, len, t).applyMatrix4(m4), c);
  };
  const METAL = '#b9bec4', DARK = '#1d1d22', S = 0.22; // truss half-width

  // Box truss between two points along one axis: 4 chords, rungs and diagonals every `seg` m.
  const truss = (from: V3, axis: 0 | 1, len: number, seg = 0.8) => {
    const off = [[-S, -S], [S, -S], [S, S], [-S, S]];
    const at = (s: number, o: number[]): V3 => axis === 1
      ? [from[0] + o[0], from[1] + s, from[2] + o[1]]
      : [from[0] + s, from[1] + o[0], from[2] + o[1]];
    for (const o of off) strut(at(0, o), at(len, o), 0.06, METAL);
    const n = Math.max(1, Math.round(len / seg));
    for (let i = 0; i <= n; i++) {
      const s = (i / n) * len, s1 = ((i + 1) / n) * len;
      for (let k = 0; k < 4; k++) {
        const o0 = off[k], o1 = off[(k + 1) % 4];
        strut(at(s, o0), at(s, o1), 0.035, METAL);
        if (i < n) strut(at(s, o0), at(s1, o1), 0.03, METAL);
      }
    }
  };
  const TX = W / 2 + 1.9, TZ = 1.2, TH = 9.6;
  for (const sx of [-1, 1]) {
    truss([sx * TX, 0, TZ], 1, TH);
    box(1.1, 0.1, 1.1, sx * TX, 0.05, TZ, '#3a3a40');                     // base plate
    // ground speaker stack: 2 subs + 2 tops, angled slightly in
    for (let i = 0; i < 4; i++) {
      const w = i < 2 ? 1.2 : 0.95, h = i < 2 ? 0.9 : 0.7, y = i < 2 ? 0.45 + i * 0.9 : 1.8 + (i - 2) * 0.7 + 0.35;
      box(w, h, 0.85, sx * TX, y, TZ + 1.4, DARK);
      box(w * 0.7, h * 0.6, 0.02, sx * TX, y, TZ + 1.83, '#4a4a52');       // grille
    }
  }
  truss([-TX, TH, TZ], 0, TX * 2);
  // DJ booth on the stage: table, decks, laptop
  box(2.6, 1.0, 0.8, 0, SH + 0.5, -2.4, DARK);
  box(2.7, 0.06, 0.9, 0, SH + 1.03, -2.4, '#2c2c33');
  for (const dx of [-0.8, 0.8]) box(0.5, 0.06, 0.5, dx, SH + 1.09, -2.45, '#55555e');
  box(0.6, 0.06, 0.4, 0, SH + 1.09, -2.5, '#8d939a');
  box(0.6, 0.38, 0.03, 0, SH + 1.28, -2.7, '#8d939a');
  // LED wall frame on the backdrop
  const LW = Math.min(W - 3, 11), LH = 4.2, LZ = -SD + 0.25, LY = SH + 0.6 + LH / 2;
  box(LW + 0.3, LH + 0.3, 0.12, 0, LY, LZ - 0.08, '#111');
  const stageGeo = keep(mergeGeometries(parts)!);
  for (const p of parts) p.dispose();
  const stageMat = keep(new THREE.MeshLambertMaterial({ vertexColors: true }));
  group.add(new THREE.Mesh(stageGeo, stageMat));

  // ---------------------------------------------------------------- banner + LED wall (canvas textures)
  const banner = canvasPlane(1024, 160, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, w, 0);
    grd.addColorStop(0, '#5f0f40'); grd.addColorStop(0.5, '#d6336c'); grd.addColorStop(1, '#5f0f40');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '900 92px system-ui, sans-serif'; g.fillText(TEXT.banner, w / 2, h * 0.43);
    g.font = '600 26px system-ui, sans-serif'; g.globalAlpha = 0.85; g.fillText(TEXT.bannerSub, w / 2, h * 0.84);
  }, TX * 2 - 1, (TX * 2 - 1) * (160 / 1024), keep);
  banner.position.set(0, TH - 1.25, TZ + S + 0.05);
  group.add(banner);

  const screen = canvasPlane(512, 256, (g, w, h) => {
    g.fillStyle = '#07040f'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 24; i++) {             // equaliser bars
      const bh = (0.2 + 0.8 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.6))) * h * 0.4;
      g.fillStyle = `hsl(${300 + i * 4}, 90%, 60%)`;
      g.fillRect(16 + i * 20.3, h - 12 - bh, 14, bh);
    }
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '900 80px system-ui, sans-serif'; g.fillText(TEXT.screen[0], w / 2, h * 0.3);
    g.font = '700 30px system-ui, sans-serif'; g.fillStyle = '#ffd43b'; g.fillText(TEXT.screen[1], w / 2, h * 0.52);
  }, LW, LH, keep);
  screen.position.set(0, LY, LZ);
  group.add(screen);
  const screenMat = screen.material as THREE.MeshBasicMaterial;

  // ---------------------------------------------------------------- moving-head beams + par cans (night show)
  const BEAMS = 6, BEAM_L = 12;
  const beamMat = keep(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  const beams = new THREE.InstancedMesh(keep(new THREE.ConeGeometry(0.9, BEAM_L, 10, 1, true).translate(0, -BEAM_L / 2, 0)), beamMat, BEAMS);
  beams.frustumCulled = false;
  beams.visible = false;
  beams.renderOrder = 3;
  group.add(beams);
  const beamX = Array.from({ length: BEAMS }, (_, i) => -TX + 1.2 + (i * (TX * 2 - 2.4)) / (BEAMS - 1));

  const PARS = 10;
  const pars = new THREE.InstancedMesh(keep(new THREE.CylinderGeometry(0.16, 0.2, 0.32, 8)), keep(new THREE.MeshBasicMaterial({ fog: false })), PARS);
  const parPos: V3[] = [];
  for (let i = 0; i < 6; i++) parPos.push([-TX + 1.6 + (i * (TX * 2 - 3.2)) / 5, TH - S - 0.25, TZ - 0.1]);
  for (const sx of [-1, 1]) for (const y of [3.5, 6.5]) parPos.push([sx * (TX - S - 0.2), y, TZ + 0.1]);
  const o3 = new THREE.Object3D();
  parPos.forEach((p, i) => { o3.position.set(...p); o3.rotation.set(0.6, 0, 0); o3.updateMatrix(); pars.setMatrixAt(i, o3.matrix); pars.setColorAt(i, col.set('#444')); });
  group.add(pars);

  const glowMat = keep(new THREE.MeshBasicMaterial({ color: '#d6336c', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  const glow = new THREE.Mesh(keep(new THREE.CircleGeometry(7, 28).rotateX(-Math.PI / 2)), glowMat);
  glow.position.set(0, 0.07, 6.5);
  glow.renderOrder = 2;
  group.add(glow);

  // ---------------------------------------------------------------- crowd (3 draw calls)
  const COUNT = tier === 'low' ? 70 : 160;
  const rand = mulberry(2027);
  interface Fan { x: number; z: number; y: number; yaw: number; sy: number; amp: number; ph: number; dance: boolean; hands: boolean; bi: number; hi: number }
  const fans: Fan[] = [];
  const thMin = L.angleMin, thMax = L.angleMax, th0 = Math.atan2(N[0], N[1]);
  // The DJ, behind the booth.
  fans.push({ ...local(0, -3.1), y: SH, yaw: 0, sy: 1, amp: 0.08, ph: 0, dance: true, hands: true, bi: 0, hi: 0 });
  const standing = Math.round(COUNT * 0.55);
  for (let i = 1; i < COUNT; i++) {
    if (i < standing) {
      // orchestra: a fan between the stage front and the first tier
      const r = 2.6 + Math.sqrt(rand()) * (L.firstTier - 3.6);
      const th = th0 + (thMin - th0 + 0.12 + rand() * (thMax - thMin - 0.24)) * Math.min(1, r / (L.firstTier - 1));
      const x = F[0] + Math.sin(th) * r, z = F[1] + Math.cos(th) * r;
      fans.push({ x, z, y: 0, yaw: Math.atan2(F[0] - x, F[1] - z), sy: 0.92 + rand() * 0.16, amp: 0.05 + rand() * 0.09, ph: rand() * 0.25, dance: true, hands: rand() < 0.45, bi: 0, hi: 0 });
    } else {
      const ti = Math.floor(rand() * rand() * 9);                  // denser near the front
      const r = L.firstTier + (ti + 0.55) * L.tread, th = thMin + 0.04 + rand() * (thMax - thMin - 0.08);
      const x = F[0] + Math.sin(th) * r, z = F[1] + Math.cos(th) * r;
      fans.push({ x, z, y: (ti + 1) * L.rise - 0.45, yaw: Math.atan2(F[0] - x, F[1] - z), sy: 0.85, amp: 0.02, ph: rand(), dance: false, hands: rand() < 0.15, bi: 0, hi: 0 });
    }
  }
  function local(lx: number, lz: number) { const [x, z] = world(lx, lz); return { x, z }; }
  fans[0].yaw = Math.atan2(N[0], N[1]);

  const bodyGeo = keep(mergeGeometries([
    new THREE.BoxGeometry(0.34, 0.72, 0.2).translate(0, 0.36, 0),   // legs
    new THREE.BoxGeometry(0.44, 0.66, 0.26).translate(0, 1.05, 0),  // torso (width shows which way they face)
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
  const SHIRTS = ['#d6336c', '#d6336c', '#f8f9fa', '#212529', '#1c7ed6', '#f59f00', '#2b8a3e', '#7048e8', '#e8590c', '#495057'];
  const SKIN = ['#8d5524', '#a0673a', '#c68642', '#b5774a', '#e0ac69'];
  let hc = 0, hh = 0;
  for (let i = 0; i < fans.length; i++) {
    const f = fans[i];
    f.bi = i;
    if (f.hands) { f.hi = hh++; hands.setColorAt(f.hi, col.set(SKIN[i % SKIN.length])); }
    else { f.hi = hc++; heads.setColorAt(f.hi, col.set(SKIN[i % SKIN.length])); }
    bodies.setColorAt(i, col.set(i === 0 ? '#111' : SHIRTS[Math.floor(rand() * SHIRTS.length)]));
  }
  const crowd = new THREE.Group();
  crowd.add(bodies, heads, hands);
  ctx.scene.add(crowd); // world coordinates, not the stage group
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

  // ---------------------------------------------------------------- per frame
  let beatsSeen = -1, hue = 330;
  return {
    dist: (p) => Math.hypot(p.x - F[0] - N[0] * 6, p.z - F[1] - N[1] * 6),
    update(_dt, time, beat, night) {
      const frac = beat - Math.floor(beat), kick = Math.pow(1 - frac, 3);

      for (const f of dancers) place(f, Math.abs(Math.sin((beat + f.ph) * Math.PI)) * f.amp);
      bodies.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = hands.instanceMatrix.needsUpdate = true;

      if (Math.floor(beat) !== beatsSeen) {
        beatsSeen = Math.floor(beat);
        if (beatsSeen % 4 === 0) hue = (hue + 47) % 360;
        for (let i = 0; i < PARS; i++) pars.setColorAt(i, night > 0.1 ? col.setHSL(((hue + (i % 2) * 180 + (beatsSeen % 2) * 60) % 360) / 360, 1, 0.6) : col.set('#555'));
        pars.instanceColor!.needsUpdate = true;
      }
      screenMat.color.setHSL(hue / 360, 0.35, 0.75 + 0.25 * kick);

      const show = night > 0.1;
      beams.visible = glow.visible = show;
      if (!show) return;
      beamMat.opacity = 0.1 + 0.16 * night * (0.6 + 0.4 * kick);
      beamMat.color.setHSL(((hue + 30) % 360) / 360, 0.9, 0.55);
      for (let i = 0; i < BEAMS; i++) {
        const ph = time * 0.7 + i * 0.9 + (i % 2) * Math.PI;
        va.set(beamX[i], TH - S - 0.3, TZ);
        vb.set(beamX[i] * 0.6 + Math.sin(ph) * 5, 0, 6 + Math.cos(ph * 0.8) * 4.5);
        const len = va.distanceTo(vb);
        q.setFromUnitVectors(new THREE.Vector3(0, -1, 0), vb.sub(va).normalize());
        m4.compose(va, q, new THREE.Vector3(1 + kick * 0.3, len / BEAM_L, 1 + kick * 0.3));
        beams.setMatrixAt(i, m4);
      }
      beams.instanceMatrix.needsUpdate = true;
      glowMat.opacity = 0.18 * night * (0.4 + 0.6 * kick);
      glowMat.color.setHSL(hue / 360, 1, 0.5);
    },
    dispose() {
      ctx.scene.remove(group, crowd);
      for (const x of disposables) x.dispose();
      for (const m of [bodies, heads, hands, beams, pars]) m.dispose();
    },
  };
}

function canvasPlane(cw: number, ch: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, w: number, h: number, keep: <X extends { dispose(): void }>(x: X) => X) {
  const c = document.createElement('canvas');
  c.width = cw; c.height = ch;
  draw(c.getContext('2d')!, cw, ch);
  const tex = keep(new THREE.CanvasTexture(c));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = keep(new THREE.MeshBasicMaterial({ map: tex, fog: false }));
  return new THREE.Mesh(keep(new THREE.PlaneGeometry(w, h)), mat);
}

// ================================================================================================ Ground pronite (v2)
function buildGround(ctx: EventContext, tier: Tier, ring: Vec2[]): { set: SetPiece; crowdAt: Vec2 } {
  const P = groundStage(ring);
  const { width: W, depth: D, deck: H, trussH: TH, towerX: TX, towerZ: TZ, barY, barZ } = STAGE;
  const FRONT = D / 2;

  const group = new THREE.Group();
  group.name = 'event-synapse-ground';
  group.position.set(P.x, 0, P.z);
  group.rotation.y = P.yaw;
  ctx.scene.add(group);
  const disposables: { dispose(): void }[] = [];
  const keep = <X extends { dispose(): void }>(x: X) => { disposables.push(x); return x; };
  const col = new THREE.Color(), up = new THREE.Vector3(0, 1, 0), va = new THREE.Vector3(), vb = new THREE.Vector3();
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), tmp = new THREE.Vector3();
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  // ---------------------------------------------------------------- kit (1 draw call): shared shell + Synapse decoration
  const k: THREE.BufferGeometry[] = [...stageShell({ carpet: '#17171b', trim: '#2a2a30' }), ...barricade(3.9, 15)];
  const bx = (w: number, h: number, d: number, x: number, y: number, z: number, c: string, rx = 0) =>
    k.push(paintGeo(new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z), c));
  const cy = (r: number, h: number, x: number, y: number, z: number, c: string, rx = 0) =>
    k.push(paintGeo(new THREE.CylinderGeometry(r, r, h, 12).rotateX(rx).translate(x, y, z), c));
  const rod = (a: THREE.Vector3, b: THREE.Vector3, t: number, c: string) => k.push(paintGeo(rodGeo(a, b, t), c));
  const TRUSS = '#2a2a2e', DARK = '#121216';
  // Side wings (owner photo): an angled truss from the roof corner down to an outer tower, a ladder truss with
  // amber pars, a black scrim, and a hanging line array.
  const OX = 15, OZ = 2.6, OH = 8.2;
  const wingTop = (sx: number, t: number) => V(sx * (TX + 0.2), TH, TZ).lerp(V(sx * OX, OH, OZ), t);
  for (const sx of [-1, 1]) {
    trussGeo(k, V(sx * OX, 0, OZ), V(sx * OX, OH, OZ), TRUSS);
    trussGeo(k, wingTop(sx, 0), wingTop(sx, 1), TRUSS);
    trussGeo(k, wingTop(sx, 0.45), V(sx * 12.6, 0, OZ + 0.6), TRUSS, 0.15);
    bx(OX - TX - 0.8, 7, 0.1, sx * (TX + 0.4 + (OX - TX - 0.8) / 2), 3.5, 1.2, '#0b0b0e');
    bx(1.2, 0.12, 1.2, sx * OX, 0.06, OZ, '#3a3a40');
    const ax = sx * 10.3, top = wingTop(sx, (10.3 - TX - 0.2) / (OX - TX - 0.2));
    rod(top, V(ax, top.y - 0.6, top.z), 0.05, TRUSS);
    for (let i = 0; i < 6; i++) bx(1.1, 0.42, 0.75, ax, top.y - 1.0 - i * 0.44, top.z + 0.1 + i * i * 0.012, DARK, 0.05 + i * 0.045);
  }
  // Band set (photo 03): drum riser with a perspex shield, keys, amps, wedges, mic stands.
  const RZ = -1.7, DY = H + 0.5;
  bx(3.4, 0.45, 2.4, 0, H + 0.225, RZ, '#202026');
  cy(0.32, 0.4, 0, DY + 0.34, RZ + 0.2, '#e9ecef', Math.PI / 2);
  for (const [x, z, r] of [[-0.55, 0.5, 0.2], [0.55, 0.5, 0.2], [0.85, -0.1, 0.26], [-0.9, 0.1, 0.18]] as const) cy(r, 0.28, x, DY + 0.6, RZ + z, '#ced4da');
  for (const [x, z] of [[-1.1, 0.6], [1.1, 0.5]] as const) { rod(V(x, DY, RZ + z), V(x, DY + 1.05, RZ + z), 0.03, '#8d939a'); cy(0.3, 0.02, x, DY + 1.06, RZ + z, '#d4a62a'); }
  for (let i = 0; i < 5; i++) { const a = (i - 2) * 0.32; bx(0.62, 1.3, 0.03, Math.sin(a) * 1.25, DY + 0.65, RZ + 1.35 - (1 - Math.cos(a)) * 1.25, '#93a7bb'); }
  bx(1.4, 0.06, 0.45, -4.6, H + 0.95, -0.6, '#111');
  for (const x of [-5.1, -4.1]) rod(V(x, H, -0.6), V(x, H + 0.92, -0.6), 0.05, '#8d939a');
  for (const x of [-2.8, 2.8]) bx(0.9, 0.8, 0.45, x, H + 0.4, -2.6, '#1e1e24');
  for (const x of [-4.4, -2.2, 0, 2.2, 4.4]) bx(1.1, 0.42, 0.65, x, H + 0.24, FRONT - 0.6, DARK, -0.5);
  for (const x of [-2.2, 0, 2.2]) { rod(V(x, H, FRONT - 1.4), V(x, H + 1.5, FRONT - 1.4), 0.035, '#2b2b2b'); cy(0.25, 0.03, x, H + 0.02, FRONT - 1.4, '#2b2b2b'); }
  // CO2 jet nozzles: 8 across the front (owner photo), on black pedestals off the deck.
  const JETS = [-11, -7.4, -4.6, -1.6, 1.6, 4.6, 7.4, 11];
  for (const x of JETS) {
    if (Math.abs(x) > W / 2) bx(0.7, H, 0.7, x, H / 2, FRONT - 0.3, DARK);
    cy(0.12, 0.35, x, H + 0.17, FRONT - 0.3, '#3a3a40');
  }
  // Top LED screen frame, hanging under the front roof truss (owner photo).
  const SW = 5.4, SH = SW * (316 / 1024), SY = TH - 0.45 - SH / 2, SZ = TZ + 0.05;
  bx(SW + 0.24, SH + 0.24, 0.14, 0, SY, SZ - 0.09, '#0c0c0f');
  for (const x of [-SW / 2 + 0.5, SW / 2 - 0.5]) rod(V(x, TH - 0.2, SZ - 0.1), V(x, SY + SH / 2, SZ - 0.1), 0.04, TRUSS);
  group.add(new THREE.Mesh(keep(mergePainted(k)), keep(new THREE.MeshLambertMaterial({ vertexColors: true }))));

  // ---------------------------------------------------------------- text atlas (1 draw call): top screen + marquee
  const AW = 1024, atlas = document.createElement('canvas');
  atlas.width = AW; atlas.height = 512;
  const ag = atlas.getContext('2d')!;
  const tex = keep(new THREE.CanvasTexture(atlas));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const R_LED = [0, 0, AW, 316], R_MAR = [0, 320, AW, 192];
  drawMarquee(ag, R_MAR);
  let page = 0;
  drawLed(ag, R_LED, page);
  const planeUV = (w: number, h: number, r: number[]) => {
    const g = new THREE.PlaneGeometry(w, h), uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (r[0] + uv.getX(i) * r[2]) / AW, 1 - (r[1] + (1 - uv.getY(i)) * r[3]) / 512);
    return g;
  };
  const MW = 4.4, MH = MW * (192 / 1024) * 1.1;
  const textGeo = keep(mergeGeometries([
    planeUV(SW, SH, R_LED).translate(0, SY, SZ),
    planeUV(MW, MH, R_MAR).translate(0, H + MH / 2 - 0.05, FRONT + 0.06),
  ])!);
  const textMat = keep(new THREE.MeshBasicMaterial({ map: tex, alphaTest: 0.4, fog: false }));
  group.add(new THREE.Mesh(textGeo, textMat));

  // ---------------------------------------------------------------- beams (white/blue fans)
  const BEAMS = 8, BEAM_L = 14;
  const beamMat = keep(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  // The same additive cone also draws the 8 CO2 plumes (instances BEAMS…), pointing up from the nozzles.
  const beams = new THREE.InstancedMesh(keep(new THREE.ConeGeometry(0.38, BEAM_L, 10, 1, true).translate(0, -BEAM_L / 2, 0)), beamMat, BEAMS + JETS.length);
  beams.frustumCulled = false;
  beams.visible = false;
  beams.renderOrder = 3;
  group.add(beams);
  const beamX = Array.from({ length: BEAMS }, (_, i) => -TX + 0.8 + (i * (TX * 2 - 1.6)) / (BEAMS - 1));
  const JET_UP = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI), JET_H = 6, JET_S = 4.2;
  const BEAM_COL = ['#dbe8ff', '#4d6bff', '#dbe8ff', '#7a5cff'];
  for (let i = 0; i < BEAMS; i++) beams.setColorAt(i, col.set(BEAM_COL[Math.min(i, BEAMS - 1 - i) % 4]));

  // ---------------------------------------------------------------- crowd (3 draw calls)
  const low = tier === 'low';
  const COUNT = low ? 130 : 320;
  const rand = mulberry(2028);
  interface Fan { x: number; z: number; y: number; yaw: number; sy: number; amp: number; ph: number; dance: boolean; hands: boolean; phone: number; bi: number; hi: number }
  const fans: Fan[] = [];
  const fan = (x: number, z: number, y: number, o: Partial<Fan> = {}): Fan =>
    ({ x, z, y, yaw: Math.atan2(-x, -z), sy: 1, amp: 0.03, ph: rand(), dance: true, hands: false, phone: -1, bi: 0, hi: 0, ...o });
  // On stage, facing the crowd: singer + two backing vocalists, drummer, keys, guitarist.
  for (const p of [fan(0, FRONT - 1.75, H, { amp: 0.06 }), fan(-2.2, FRONT - 1.75, H), fan(2.2, FRONT - 1.75, H),
    fan(0, RZ - 0.3, DY, { amp: 0.05 }), fan(-4.6, -1.1, H), fan(4.2, -0.6, H, { amp: 0.06 })]) { p.yaw = 0; fans.push(p); }
  const PERF = fans.length;
  const BRZ = FRONT + 3.9;
  while (fans.length < COUNT + PERF) {
    // Packed in front of the barricade, thinning out towards the back; a few stragglers further out.
    const z = BRZ + 0.8 + Math.pow(rand(), 1.6) * 26;
    const half = 6 + (z - BRZ) * 0.5;
    const x = (rand() * 2 - 1) * Math.min(half, 18);
    const hands = rand() < 0.4;
    fans.push(fan(x, z, 0, { sy: 0.92 + rand() * 0.16, amp: 0.05 + rand() * 0.09, ph: rand() * 0.25, hands, phone: hands && rand() < 0.55 ? 0 : -1 }));
  }
  fans.push(fan(-1.6, FRONT + 2.6, 0, { yaw: Math.PI, dance: false }), fan(1.8, FRONT + 3.0, 0, { yaw: Math.PI * 0.9, dance: false })); // crew in the pit

  const bodyGeo = keep(mergeGeometries([
    new THREE.BoxGeometry(0.34, 0.72, 0.2).translate(0, 0.36, 0),
    new THREE.BoxGeometry(0.44, 0.66, 0.26).translate(0, 1.05, 0),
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

  // ---------------------------------------------------------------- dots (1 draw call): spots, pars, blinders, LED strips, phones, confetti
  type Dot = { p: THREE.Vector3; r: THREE.Euler; s: THREE.Vector3 };
  const dots: Dot[] = [];
  const dot = (p: THREE.Vector3, sx: number, sy = sx, rx = 0): number =>
    dots.push({ p, r: new THREE.Euler(rx, 0, 0), s: new THREE.Vector3(sx, sy, 1) }) - 1;
  const spots: number[] = [], blinders: number[] = [], pars: number[] = [], strips: number[] = [];
  // Warm-white spots along the roof truss and down both wing trusses, a second row on the lower bar.
  for (let i = 0; i < 8; i++) spots.push(dot(V(-TX + 0.8 + (i * (TX * 2 - 1.6)) / 7, TH, TZ + 0.3), 0.42));
  for (const sx of [-1, 1]) for (const t of [0.3, 0.62, 0.95]) spots.push(dot(wingTop(sx, t).add(V(0, 0, 0.3)), 0.4));
  for (let i = 0; i < 6; i++) spots.push(dot(V(-6 + i * 2.4, barY - 0.32, barZ + 0.2), 0.32));
  for (let i = 0; i < 4; i++) blinders.push(dot(V(-5.4 + i * 3.6, TH + 0.45, TZ), 0.3));
  // Amber pars down the wing ladders, white blinders on the outer towers.
  for (const sx of [-1, 1]) {
    const a = wingTop(sx, 0.45), b = V(sx * 12.6, 0, OZ + 0.6);
    for (let i = 1; i <= 5; i++) pars.push(dot(a.clone().lerp(b, i / 6.2).add(V(0, 0, 0.25)), 0.26));
    for (const y of [3, 5.2, 7.4]) blinders.push(dot(V(sx * OX, y, OZ + 0.3), 0.34));
  }
  const nBlindRed = 4;
  // Vertical blue LED strips behind the band (owner photo), on the masking wall.
  for (let i = 0; i < 6; i++) strips.push(dot(V(1.2 + i * 0.75, H + 2.4, -FRONT + 0.2), 0.12, 3.2));
  const phones: { f: Fan; i: number }[] = [];
  for (const f of fans) if (f.phone === 0) phones.push({ f, i: (f.phone = dot(V(0, 0, 0), 0.075, 0.14)) });
  const NCONF = low ? 160 : 420;
  const CONF0 = dots.length;
  const CONF_COL = ['#b197fc', '#f783ac', '#ffffff', '#845ef7', '#ffd43b', '#e7f5ff', '#da77f2'];
  const conf = Array.from({ length: NCONF }, () => ({ vy: 0, sway: 0, spin: 0, ph: 0, live: false }));
  for (let i = 0; i < NCONF; i++) dot(V(0, -5, 0), 0.2, 0.13);
  const dotMesh = new THREE.InstancedMesh(keep(new THREE.CircleGeometry(0.5, 8)), keep(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, fog: false })), dots.length);
  dotMesh.frustumCulled = false;
  const setDot = (i: number) => { const d = dots[i]; m4.compose(d.p, q.setFromEuler(d.r), d.s); dotMesh.setMatrixAt(i, m4); };
  for (let i = 0; i < dots.length; i++) { setDot(i); dotMesh.setColorAt(i, i >= CONF0 ? col.set(CONF_COL[i % CONF_COL.length]) : col.set('#555')); }
  group.add(dotMesh);

  // ---------------------------------------------------------------- puffs (1 draw call, additive): haze, CO2 jets, floor glow
  const puffMat = keep(new THREE.MeshBasicMaterial({ map: keep(radialTexture()), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  type Puff = { x: number; y: number; z: number; w: number; h: number; c: THREE.Color; kind: 'haze' | 'glow' };
  const puffs: Puff[] = [];
  for (let i = 0; i < 6; i++) puffs.push({ x: (i - 2.5) * 4.6, y: H + 2.4 + (i % 2) * 2.4, z: -1 + (i % 3) * 0.8, w: 8, h: 5, c: new THREE.Color(i % 2 ? '#3b2a8c' : '#24398f'), kind: 'haze' });
  puffs.push({ x: 0, y: 0.12, z: FRONT + 12, w: 26, h: 18, c: new THREE.Color('#5c3bd1'), kind: 'glow' });
  const puffMesh = new THREE.InstancedMesh(keep(new THREE.PlaneGeometry(1, 1)), puffMat, puffs.length);
  puffMesh.frustumCulled = false;
  puffMesh.renderOrder = 4;
  puffMesh.visible = false;
  group.add(puffMesh);
  const FLAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);

  // ---------------------------------------------------------------- per frame
  let beatsSeen = -1, hue = 260, lastDrop = -1, lastJet = -1, jetT = 9, lit = -1;
  const PHONE_OFF = V(0.42, 2.02, 0.1);
  const drop = (spread: boolean) => {
    for (let i = 0; i < NCONF; i++) {
      const c = conf[i], d = dots[CONF0 + i];
      if (c.live && !spread) continue; // still falling from the last drop
      d.p.set((rand() * 2 - 1) * (OX + 1), spread ? 1 + rand() * (TH + 1) : TH - 1 + rand() * 3, FRONT - 2 + rand() * 24);
      c.vy = 0.55 + rand() * 0.7; c.sway = 0.2 + rand() * 0.4; c.spin = 2 + rand() * 5; c.ph = rand() * 6; c.live = true;
    }
  };
  if (FLAG === 'drop') { drop(true); jetT = 0; }

  // Hungrito food gully: the shared Ground stalls on the west touchline, Synapse theme (+2–3 draw calls).
  const stalls = keep(groundStalls(ctx.scene, ring, STALL_THEMES.synapse));

  const set: SetPiece = {
    dist: (p) => { const [lx, lz] = P.toLocal(p.x, p.z); return Math.hypot(lx, lz - FRONT - 10); },
    update(dt, time, beat, night, player) {
      stalls.update(night);
      const [plx, plz] = P.toLocal(player.x, player.z);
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

      const bar = Math.floor(beat / 4);
      if (Math.floor(bar / 4) !== page) { page = Math.floor(bar / 4); drawLed(ag, R_LED, page); tex.needsUpdate = true; }
      if (Math.floor(beat) !== beatsSeen) {
        beatsSeen = Math.floor(beat);
        if (beatsSeen % 4 === 0) hue = (hue + 37) % 360;
        for (const i of spots) dotMesh.setColorAt(i, show ? col.set('#fff3d6').multiplyScalar(0.55 + 0.45 * night) : col.set('#6b6b6b'));
        blinders.forEach((i, n) => dotMesh.setColorAt(i, !show ? col.set('#4a4a4a') : n < nBlindRed ? ((beatsSeen + n) % 2 ? col.set('#5a1a1a') : col.set('#ff2b2b')) : col.set('#f4f1ff')));
        pars.forEach((i, n) => dotMesh.setColorAt(i, show ? col.set((beatsSeen + n) % 4 === 0 ? '#ffd8a8' : '#ff8c1a') : col.set('#555')));
        strips.forEach((i, n) => dotMesh.setColorAt(i, show ? col.setHSL(0.6, 1, 0.35 + 0.25 * (((beatsSeen + n) % 3) === 0 ? 1 : 0)) : col.set('#1b2440')));
        if (lit !== (show ? 1 : 0)) { lit = show ? 1 : 0; for (const { i } of phones) dotMesh.setColorAt(i, show ? col.set('#dbe7ff') : col.set('#2b2b30')); }
        dotMesh.instanceColor!.needsUpdate = true;
        // CO2 every 8 bars and a confetti drop every 16 at night (every 4 with ?synapse=drop).
        const jetEvery = FLAG === 'drop' ? 8 : 32, confEvery = FLAG === 'drop' ? 16 : 64;
        const nj = Math.floor(beatsSeen / jetEvery), nc = Math.floor(beatsSeen / confEvery);
        if (show && nj !== lastJet) { if (lastJet >= 0) jetT = 0; lastJet = nj; }
        if (show && nc !== lastDrop) { if (lastDrop >= 0) drop(false); lastDrop = nc; }
      }
      textMat.color.setScalar(0.85 + 0.15 * kick);

      for (let i = 0; i < NCONF; i++) {
        const c = conf[i];
        if (!c.live) continue;
        const dd = dots[CONF0 + i];
        dd.p.y -= c.vy * dt;
        dd.p.x += Math.sin(time * 1.7 + c.ph) * c.sway * dt;
        if (dd.p.y <= 0.13) { dd.p.y = 0.13; dd.r.set(-Math.PI / 2, 0, c.ph); c.live = false; }
        else dd.r.set(time * c.spin + c.ph, time * c.spin * 0.7, c.ph);
        setDot(CONF0 + i);
      }
      dotMesh.instanceMatrix.needsUpdate = true;

      beams.visible = puffMesh.visible = show;
      if (!show) return;
      jetT += dt;
      beamMat.opacity = 0.16 + 0.18 * night * (0.6 + 0.4 * kick);
      for (let i = 0; i < BEAMS; i++) {
        const mir = i < BEAMS / 2 ? -1 : 1, kk = Math.min(i, BEAMS - 1 - i);
        const ph = time * 0.55 + kk * 0.7;
        const sky = Math.floor(beat / 16) % 2 === kk % 2;
        va.set(beamX[i], TH - 0.5, 0);
        if (sky) vb.set(va.x + mir * (6 + Math.sin(ph) * 5), TH + 14, va.z + 6 + Math.cos(ph) * 4);
        else vb.set(beamX[i] * 0.6 + Math.sin(ph) * 7, 0, FRONT + 10 + Math.cos(ph * 0.8) * 6);
        const len = va.distanceTo(vb);
        q.setFromUnitVectors(tmp.set(0, -1, 0), vb.sub(va).normalize());
        m4.compose(va, q, sc.set(1 + kick * 0.3, len / BEAM_L, 1 + kick * 0.3));
        beams.setMatrixAt(i, m4);
      }
      // CO2 plumes (owner photo): shoot up in 0.3 s, hang, fade over 3.5 s. Pinkish in the middle, warmer at the ends.
      const grow = Math.min(1, jetT / 0.3), fade = jetT < 3.5 ? 1 - jetT / 3.5 : 0;
      JETS.forEach((x, j) => {
        m4.compose(va.set(x, H + 0.3, FRONT - 0.3), JET_UP, sc.set(JET_S * (0.5 + 0.5 * grow), Math.max(0.001, (JET_H * grow) / BEAM_L), JET_S * (0.5 + 0.5 * grow)));
        beams.setMatrixAt(BEAMS + j, m4);
        beams.setColorAt(BEAMS + j, col.set(Math.abs(x) > 6 ? '#ffd9c7' : '#ffe6f0').multiplyScalar(fade * 1.05));
      });
      beams.instanceColor!.needsUpdate = true;
      beams.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < puffs.length; i++) {
        const p = puffs[i];
        let a = 0;
      const w = p.w, h = p.h;
        if (p.kind === 'glow') {
          m4.compose(va.set(p.x, p.y, p.z), FLAT, sc.set(w, h, 1));
          a = 0.22 * night * (0.4 + 0.6 * kick);
        } else {
          a = 0.12 * night * (0.8 + 0.2 * Math.sin(time * 0.4 + i));
          q.setFromAxisAngle(up, Math.atan2(plx - p.x, plz - p.z));
          m4.compose(va.set(p.x, p.y, p.z), q, sc.set(w, h, 1));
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
    },
  };
  return { set, crowdAt: P.front(16) };
}

// ------------------------------------------------------------------ atlas drawing (Ground set)

const FONT = '"Arial Black", "Helvetica Neue", system-ui, sans-serif';

/** The top LED screen: black, white line art, red/orange glow bleeding in from the edges (photos 03, 04, 06). */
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
  blob(x0 + 30, y0 + h * 0.85, 200, 'rgba(255,120,40,0.75)');
  blob(x0 + w - 70, y0 + h * 0.6, 140, 'rgba(220,30,40,0.55)');
  g.fillStyle = 'rgba(255,255,255,0.035)';
  for (let x = x0; x < x0 + w; x += 8) g.fillRect(x, y0, 1, h);
  for (let y = y0; y < y0 + h; y += 8) g.fillRect(x0, y, w, 1);
  g.strokeStyle = '#f1f3f5'; g.fillStyle = '#f8f9fa'; g.lineWidth = 3; g.lineCap = 'round';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const cx = x0 + w / 2, cy = y0 + h / 2;
  switch (page % 4) {
    case 0: {
      singer(g, x0 + w * 0.3, cy + 12, h * 0.42);
      g.font = `900 80px ${FONT}`;
      g.fillText(TEXT.hello[0], x0 + w * 0.64, cy - 46);
      g.fillText(TEXT.hello[1], x0 + w * 0.64, cy + 46);
      break;
    }
    case 1: {
      for (let ring = 0; ring < 4; ring++) {
        const rr = 26 + ring * 30, petals = 8 + ring * 4;
        for (let i = 0; i < petals; i++) {
          const a = (i / petals) * Math.PI * 2 + ring * 0.2;
          g.beginPath();
          g.ellipse(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, 12 + ring * 3, 5 + ring, a, 0, Math.PI * 2);
          g.stroke();
        }
        g.beginPath(); g.arc(cx, cy, rr + 16, 0, Math.PI * 2); g.globalAlpha = 0.4; g.stroke(); g.globalAlpha = 1;
      }
      g.beginPath(); g.arc(cx, cy, 18, 0, Math.PI * 2); g.fill();
      break;
    }
    case 2: {
      g.font = `900 104px ${FONT}`;
      g.fillText(TEXT.tag, cx, cy - 22, w * 0.94);
      g.font = `700 30px ${FONT}`; g.globalAlpha = 0.8;
      g.fillText(TEXT.tagSub, cx, cy + 66); g.globalAlpha = 1;
      g.beginPath(); g.moveTo(cx - 360, cy + 32); g.lineTo(cx + 360, cy + 32); g.stroke();
      break;
    }
    default: {
      g.font = `900 46px ${FONT}`;
      g.fillText(TEXT.schedule.title, cx, y0 + 44);
      g.font = `700 32px ${FONT}`;
      TEXT.schedule.rows.forEach(([t, what], i) => {
        const y = y0 + 110 + i * 56;
        g.textAlign = 'right'; g.globalAlpha = 0.75; g.fillText(t, cx - 170, y);
        g.textAlign = 'left'; g.globalAlpha = 1; g.fillText(what, cx - 140, y);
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
  g.beginPath(); g.moveTo(-70, 100); g.quadraticCurveTo(-66, 20, -22, 8); g.lineTo(22, 8); g.quadraticCurveTo(66, 20, 70, 100); g.fill();
  g.fillRect(-12, -10, 24, 24);
  g.beginPath(); g.ellipse(0, -42, 27, 34, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(-4, -74, 34, 18, -0.2, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#050507';
  g.fillRect(-17, -50, 13, 5); g.fillRect(4, -50, 13, 5);
  g.beginPath(); g.moveTo(-20, -24); g.quadraticCurveTo(0, -2, 20, -24); g.quadraticCurveTo(0, -12, -20, -24); g.fill();
  g.fillRect(-1, 30, 2, 60);
  g.fillStyle = '#e9ecef';
  g.beginPath(); g.ellipse(30, -18, 12, 20, 0.4, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#050507'; g.lineWidth = 5;
  g.beginPath(); g.moveTo(20, -34); g.lineTo(40, 6); g.stroke();
  g.restore();
}

/** Light-up marquee letters (photo 03, owner photo): white letters with a glow, orange first letter. */
function drawMarquee(g: CanvasRenderingContext2D, r: number[]) {
  const [x0, y0, w, h] = r;
  g.clearRect(x0, y0, w, h);
  g.save();
  g.textAlign = 'left'; g.textBaseline = 'middle';
  g.font = `900 ${Math.round(h * 0.9)}px ${FONT}`;
  const full = g.measureText(TEXT.marquee).width, scale = Math.min(1, (w * 0.98) / full);
  g.translate(x0 + w / 2 - (full * scale) / 2, y0 + h * 0.54);
  g.scale(scale, 1);
  g.shadowColor = '#ffe8b0'; g.shadowBlur = 10;
  g.fillStyle = '#ff6a1a'; g.fillText(TEXT.marquee[0], 0, 0);
  g.fillStyle = '#fffaf0'; g.fillText(TEXT.marquee.slice(1), g.measureText(TEXT.marquee[0]).width, 0);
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
  // Follow the ⚙️ settings master volume (ambience.ts saves it and broadcasts `verse:volume`; default 10%).
  const savedAudio = JSON.parse(localStorage.getItem('daiict-verse:audio') || '{}') as { volume?: number; muted?: boolean; v?: number };
  let master = savedAudio.muted ? 0 : savedAudio.v === 2 ? savedAudio.volume ?? 0.1 : 0.1;
  addEventListener('verse:volume', (e) => { const d = (e as CustomEvent<{ volume: number; muted: boolean }>).detail; master = d.muted ? 0 : d.volume; });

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
      const vol = document.hidden ? 0 : Math.pow(THREE.MathUtils.clamp(1 - d / 110, 0, 1), 2) * 0.5 * master * (radioOn() ? 0.2 : 1);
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
