/**
 * Synapse (D2): the cultural fest's stage dressing at the OAT. Lazy-loaded by the events engine (src/systems/events.ts)
 * only while Synapse is live, and fully disposed when it ends.
 *
 *  - Goalpost truss in front of the OAT stage, ground speaker stacks, a DJ booth, a "SYNAPSE" banner and an LED wall.
 *  - An instanced crowd: standing ravers in the orchestra (bouncing on the beat) and people sitting on the tiers,
 *    all facing the stage. Real student NPCs are also pulled into the orchestra via `ctx.setCrowd`.
 *  - Night light show: moving-head beams sweeping the crowd, par cans cycling colour, a pulsing floor glow.
 *  - DJ set: a small WebAudio synth (kick, clap, hats, offbeat bass, chord stabs at 124 BPM). No audio files, so it
 *    works offline and costs 0 KB. Volume falls off with distance from the stage, ducks while the radio plays.
 *  - "Attend Synapse" quest, added to the quest list only while the fest is live. Finishing it unlocks the `festTee`
 *    achievement, which is the hook the cosmetics item (B2) uses to hand out the fest tee.
 *
 * Debug: `?event=synapse` (D1) forces the fest; `?synapse=night` forces the light show, `?synapse=day` turns it off,
 * `?synapse=quiet` mutes the DJ. Combine, e.g. `?event=synapse&synapse=night`.
 *
 * Budget: 9 draw calls when near (static stage 1, banner 1, LED wall 1, beams 1, pars 1, floor glow 1, crowd 3),
 * ~0.2 ms/frame (matrix updates for ~90 dancers + the audio scheduler), and nothing beyond 150 m (updates skipped,
 * audio scheduler paused). Nothing at all when Synapse isn't live: the chunk isn't even fetched.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { oatLayout } from '../buildings/sac-oat';
import { QUESTS } from '../systems/quests';
import { guessTier } from '../systems/quality';
import type { EventContext, EventStage } from '../systems/events';
import type { Vec2 } from '../world/geo';

// ------------------------------------------------------------------ text (same tone as lines.ts)
const TEXT = {
  quest: {
    title: 'Attend Synapse',
    blurb: 'Fest night at the OAT. Attendance is not compulsory. Vibes are.',
    steps: ['Reach the OAT for Synapse', 'Vibe through the DJ set (stay at the OAT)'],
  },
  teeToast: 'Fest tee unlocked! Pehen ke photo khinchwa (P).',
  banner: 'SYNAPSE',
  bannerSub: 'DA-IICT CULTURAL FEST',
  screen: ['SYNAPSE', 'DJ NIGHT'],
} as const;

const params = new URLSearchParams(location.search);
const FLAG = params.get('synapse');
const QUEST_ID = 'synapse';
const BPM = 124, BEAT = 60 / BPM, S16 = BEAT / 4;
const FAR = 150;

type Quest = (typeof QUESTS)[number];
let teeHooked = false;

export function build(ctx: EventContext): EventStage {
  const L = oatLayout;
  const F = L.focus, N = L.facing;
  const T: Vec2 = [N[1], -N[0]];
  const W = L.stageWidth || 16, SD = L.stageDepth || 6, SH = L.stageHeight || 1;
  const yaw = Math.atan2(N[0], N[1]); // local +z → N (towards the seats), local +x → T
  const world = (x: number, z: number): Vec2 => [F[0] + T[0] * x + N[0] * z, F[1] + T[1] * x + N[1] * z];

  const group = new THREE.Group();
  group.name = 'event-synapse';
  group.position.set(F[0], 0, F[1]);
  group.rotation.y = yaw;
  ctx.scene.add(group);
  const disposables: { dispose(): void }[] = [];
  const keep = <X extends { dispose(): void }>(x: X) => { disposables.push(x); return x; };

  // Crowd gathers in the orchestra, in front of the stage.
  ctx.setCrowd(world(0, 6.5), 4.5, ctx.def.crowd.share);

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
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: string) =>
    tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
  const up = new THREE.Vector3(0, 1, 0), va = new THREE.Vector3(), vb = new THREE.Vector3(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
  const strut = (a: [number, number, number], b: [number, number, number], t: number, c: string) => {
    va.set(...a); vb.set(...b);
    const len = va.distanceTo(vb);
    q.setFromUnitVectors(up, vb.clone().sub(va).normalize());
    m4.compose(va.add(vb).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1));
    tint(new THREE.BoxGeometry(t, len, t).applyMatrix4(m4), c);
  };
  const METAL = '#b9bec4', DARK = '#1d1d22', S = 0.22; // truss half-width

  // Box truss between two points along one axis: 4 chords, rungs and diagonals every `seg` m.
  const truss = (from: [number, number, number], axis: 0 | 1, len: number, seg = 0.8) => {
    const off = axis === 1 ? [[-S, -S], [S, -S], [S, S], [-S, S]] : [[-S, -S], [S, -S], [S, S], [-S, S]];
    const at = (s: number, o: number[]): [number, number, number] => axis === 1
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

  // ================================================================ banner + LED wall (canvas textures)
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

  // ================================================================ moving-head beams + par cans (night show)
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
  const parPos: [number, number, number][] = [];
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

  // ================================================================ crowd (3 draw calls)
  const tier = (() => { try { const s = JSON.parse(localStorage.getItem('daiict-verse:quality') || '{}'); return s.mode && s.mode !== 'auto' ? s.mode : s.auto ?? guessTier(); } catch { return guessTier(); } })();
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
  let beatsSeen = -1, hue = 330;
  return {
    update(dt, time, player) {
      const d = Math.hypot(player.x - F[0] - N[0] * 6, player.z - F[1] - N[1] * 6);
      const beat = dj?.update(d) ?? time / BEAT;
      if (d > FAR) return;
      const night = FLAG === 'night' ? 1 : FLAG === 'day' ? 0 : ctx.night();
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
      dj?.dispose();
      const i = QUESTS.indexOf(quest);
      if (i >= 0) QUESTS.splice(i, 1);
    },
  };
}

// ------------------------------------------------------------------ helpers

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
