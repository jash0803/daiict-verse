/**
 * Clubs (D9). Reached as `systems.clubs`.
 *
 *  - **22 club reps** (roster from the Dean of Students page) stand at their club's building, each next to a standee
 *    with the club's icon and name. Clubs sharing a building get different corners, so their 📍 pins differ.
 *    Walk up and press I (or tap the prompt) to open the Clubs popup with that club pinned on top; the Clubs button / K
 *    opens the same popup without a pinned club.
 *  - **One quest per club**, added to `QUESTS` when you start it (so the tracker, waypoint and markers just work).
 *    Every step is an action, never "stand here":
 *      - quiz (most clubs): 3 questions at the rep (code snippets, chess boards, emoji films…), 2 right to pass;
 *      - stage (Music, DADC, Khelaiya, Theatres, Radio): repeat a 5-cue sequence at the venue, where performers dance,
 *        then back to the rep to join;
 *      - puzzles: Cubing (roll columns until every row is one colour), EHC (flip switches to light all LEDs),
 *        Muse (rebuild a palette from memory);
 *      - photo (PMMC): press P at three spots, then back to the rep.
 *  - **Joining** finishes the quest (120 XP, ₹50) and gives a badge. Badges are read with `clubBadges()` (photo frames
 *    A4 and cosmetics B2 can import it) and announced with the `verse:club-joined` window event.
 *    Progress lives in the main save (`SaveData.quests['club-<id>']`), so there's no new storage.
 *
 * Draw calls: 3 (rep shirts, rep skin/hair/legs, merged standees with one canvas atlas), hidden when you're more than
 * 160 m from every rep and no show is on. Two club members stand beside each rep and take turns saying the club's
 * greet lines in speech bubbles when you're within 22 m; members and performers reuse the rep meshes.
 *
 * Debug `?club=<id>` opens that club's popup when you enter campus. `?club=<id>:trial` opens its trial
 * (`:stage` also turns the show on), `:show` just the show, `:join` joins straight away;
 * `?club=reset` forgets all club progress. Content: src/content/clubs.ts.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CLUBS, CLUB_TEXT, type ClubDef, type QuizQuestion } from '../content/clubs';
import { pick } from '../content/lines';
import type { Waypoint } from '../ui/waypoint';
import type { Vec2 } from '../world/geo';
import type { Bus } from './bus';
import type { Place, Places } from './places';
import { QUESTS, type Quests } from './quests';
import { load, save, type SaveData } from './save';

type Quest = (typeof QUESTS)[number];
export interface ClubBadge { id: string; name: string; badge: string; icon: string; color: string }

const qid = (c: ClubDef) => `club-${c.id}`;
const clubOf = (questId?: string | null) => (questId?.startsWith('club-') ? CLUBS.find((c) => qid(c) === questId) ?? null : null);

/** Clubs the player has joined (from the save). Safe to call from any module, any time. */
export function clubBadges(data: SaveData = load()): ClubBadge[] {
  return CLUBS.filter((c) => data.quests[qid(c)]?.done).map((c) => ({ id: c.id, name: c.name, badge: c.badge, icon: c.icon, color: c.color }));
}

export interface ClubsOptions {
  scene: THREE.Scene;
  places: Places;
  quests: Quests;
  data: SaveData;
  bus: Bus;
  waypoint: Waypoint;
  toast: (text: string, icon?: string) => void;
  /** Speech bubble over a 3D point (ui/speech.ts): club members say the greet lines. */
  say?: (at: () => THREE.Vector3 | null, text: string, seconds: number) => void;
  /** Give focus back to the canvas. */
  onClose: () => void;
}

const FLAG = new URLSearchParams(location.search).get('club');
const TALK_R = 3.2;
/** A step at the club's own building only prompts this close to its rep, not all round the building (cycles park there). */
const HOME_R = 6;
const SHOW_R = 70;
const VIS_R = 160;
const PERFORMERS = 5;
/** Club members hanging out beside each rep, in the rep's frame: [sideways (+ = standee side), forward]. */
const MEMBER_SPOTS: [number, number][] = [[-1.5, 0.7], [-0.5, 2.0]];
/** Members chat when you're this close (m), one line every CHAT_GAP..CHAT_GAP+5 s per club. */
const CHAT_R = 22;
const CHAT_GAP = 7;
const PASS = 2;
const STAGE_LEN = 5;
/** PMMC photowalk: how far from a spot a photo still counts (m). */
const PHOTO_R = 30;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const shortName = (p: Place) => p.name.replace('Student Activity Center ', 'SAC ').replace('Lecture Theatre ', 'LT');

// ---------------------------------------------------------------- geometry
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

/** Rep figure facing +z. `shirt` takes the per-instance club colour; `rest` is vertex-coloured. */
function figure() {
  const shirt = mergeGeometries([
    paint(box(0.42, 0.56, 0.24, 0, 1.12, 0), '#ffffff'),
    paint(box(0.11, 0.5, 0.12, -0.27, 1.1, 0), '#ffffff'),
    paint(box(0.11, 0.5, 0.12, 0.27, 1.1, 0), '#ffffff'),
  ])!;
  const rest = mergeGeometries([
    paint(box(0.15, 0.82, 0.17, -0.11, 0.41, 0), '#28303b'),
    paint(box(0.15, 0.82, 0.17, 0.11, 0.41, 0), '#28303b'),
    paint(box(0.17, 0.08, 0.26, -0.11, 0.04, 0.04), '#f1ede4'),
    paint(box(0.17, 0.08, 0.26, 0.11, 0.04, 0.04), '#f1ede4'),
    paint(new THREE.SphereGeometry(0.15, 10, 8).translate(0, 1.6, 0), '#c99b77'),
    paint(new THREE.SphereGeometry(0.16, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55).translate(0, 1.62, -0.025), '#1d1a17'),
    paint(box(0.09, 0.09, 0.09, -0.27, 0.82, 0), '#c99b77'),
    paint(box(0.09, 0.09, 0.09, 0.27, 0.82, 0), '#c99b77'),
  ])!;
  return { shirt, rest };
}

// ---------------------------------------------------------------- standee atlas (5 × 5 cells of 204 × 300, plus a white strip)
const CW = 204, CH = 300, AW = 1024, AH = 1536;
const SANS = '"DM Sans", system-ui, sans-serif';
const EMOJI = 'system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
function atlas(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = AW; cv.height = AH;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, AW, AH);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  CLUBS.forEach((c, i) => {
    const x = (i % 5) * CW, y = Math.floor(i / 5) * CH;
    g.fillStyle = c.color; g.fillRect(x, y, CW, CH);
    g.fillStyle = '#ffffff26'; g.fillRect(x, y + CH - 64, CW, 64);
    g.fillStyle = '#fff'; g.beginPath(); g.arc(x + CW / 2, y + 82, 58, 0, Math.PI * 2); g.fill();
    g.font = `72px ${EMOJI}`; g.fillText(c.icon, x + CW / 2, y + 86);
    g.fillStyle = '#fff'; g.font = `800 25px ${SANS}`;
    c.short.split('\n').forEach((line, k) => {
      let size = 25;
      while (g.measureText(line).width > CW - 16 && size > 14) g.font = `800 ${--size}px ${SANS}`;
      g.fillText(line, x + CW / 2, y + 170 + k * 30);
      g.font = `800 25px ${SANS}`;
    });
    g.font = `700 20px ${SANS}`; g.fillText('JOIN US ✦', x + CW / 2, y + CH - 32);
    g.strokeStyle = '#ffffffaa'; g.lineWidth = 6; g.strokeRect(x + 3, y + 3, CW - 6, CH - 6);
  });
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
/** UV rect of atlas cell i (or the white strip for -1). */
function cellUv(i: number): [number, number, number, number] {
  if (i < 0) return [0.5, 1 - (AH - 10) / AH, 0.52, 1 - (AH - 30) / AH];
  const x = (i % 5) * CW, y = Math.floor(i / 5) * CH;
  return [x / AW, 1 - (y + CH) / AH, (x + CW) / AW, 1 - y / AH];
}
function uvBox(g: THREE.BufferGeometry, uv: [number, number, number, number]) {
  const a = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i) ? uv[2] : uv[0], a.getY(i) ? uv[3] : uv[1]);
  return g;
}

// ---------------------------------------------------------------- styles (D9 owns no CSS file, so they ride along here)
const CSS = `
.club-card { position: relative; }
.club-card h2 .ico { margin-right: 6px; }
.club-blurb { font-size: 13.5px; margin: 10px 0 0; opacity: 0.8; }
.club-steps { list-style: none; margin: 12px 0 0; padding: 10px 12px; border-radius: 12px; background: rgba(43, 33, 27, 0.06); font-size: 13.5px; }
.club-steps li { padding: 3px 0; }
.club-steps li.done { opacity: 0.55; text-decoration: line-through; }
.club-steps li.now { font-weight: 700; }
.club-main { display: block; width: 100%; min-height: 48px; margin-top: 12px; border: 0; border-radius: 999px; background: var(--brick); color: #fff; font: 700 15px 'DM Sans', sans-serif; cursor: pointer; }
.club-main.ghost { background: rgba(43, 33, 27, 0.1); color: var(--ink); }
.club-main:disabled { opacity: 0.5; cursor: default; }
.club-note { font-size: 12.5px; opacity: 0.75; margin: 8px 0 0; }
.club-sec { display: block; margin-top: 16px; }
.club-badges { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; font-size: 12.5px; }
.club-badge { display: inline-flex; gap: 5px; align-items: center; padding: 5px 10px; border-radius: 999px; color: #fff; font-weight: 700; }
.club-focus { padding: 2px 0 4px 12px; border-left: 4px solid var(--cm); }
.club-focus .club-blurb { margin-top: 4px; }
.club-dirp li.on { background: rgba(240, 184, 74, 0.16); border-radius: 10px; padding-left: 8px; padding-right: 8px; margin: 0 -8px; }
.club-dirp .club-where { display: block; font-size: 12px; font-weight: 700; opacity: 0.75; margin-top: 2px; }
.club-dirp li.member .club-where { color: var(--leaf); opacity: 1; }
.club-dirp li.going .club-where { color: var(--brick); opacity: 1; }
.club-dirp .ico { font-size: 22px; width: 30px; text-align: center; flex: none; }
.club-dirp button:disabled { opacity: 0.45; cursor: default; }
.club-code { margin: 12px 0 0; padding: 12px 14px; border-radius: 12px; background: #1f2430; color: #e6edf3; font: 13px/1.5 ui-monospace, Menlo, Consolas, monospace; white-space: pre; overflow-x: auto; }
.club-code .lang { display: block; font: 700 10px 'DM Sans', sans-serif; letter-spacing: 0.14em; color: #8b98a9; margin-bottom: 4px; }
.club-ask { font-weight: 700; margin: 12px 0 0; }
.club-opts { display: grid; gap: 8px; margin-top: 10px; }
.club-opt { min-height: 46px; text-align: left; border: 2px solid transparent; border-radius: 12px; padding: 10px 14px; background: rgba(43, 33, 27, 0.07); color: var(--ink); font: 600 14px 'DM Sans', sans-serif; cursor: pointer; }
.club-opt:hover:not(:disabled) { border-color: var(--brick); }
.club-opt.right { background: #d3f0d6; border-color: #2f9e44; }
.club-opt.wrong { background: #fbd9d9; border-color: #c92a2a; }
.club-opt:disabled { cursor: default; }
.club-why { margin: 10px 0 0; font-size: 13.5px; }
.club-dots { display: flex; gap: 6px; justify-content: center; margin: 14px 0 4px; }
.club-dots i { width: 12px; height: 12px; border-radius: 50%; background: rgba(43, 33, 27, 0.15); }
.club-dots i.ok { background: #2f9e44; }
.club-cue { display: grid; place-items: center; height: 110px; margin-top: 12px; border-radius: 14px; background: rgba(43, 33, 27, 0.06); font: 800 30px 'DM Sans', sans-serif; text-align: center; transition: transform 0.12s; }
.club-cue.pop { transform: scale(1.08); }
.club-cue small { display: block; font-size: 13px; letter-spacing: 0; opacity: 0.7; font-weight: 600; }
.club-pads { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 12px; }
.club-pad { min-height: 64px; border: 0; border-radius: 14px; color: #fff; font: 800 17px 'DM Sans', sans-serif; cursor: pointer; touch-action: manipulation; }
.club-pad:active:not(:disabled) { transform: scale(0.95); }
.club-pad:disabled { opacity: 0.45; cursor: default; }
.club-pad.flash { outline: 4px solid #f6c445; }
.club-board { display: grid; grid-template-columns: 16px repeat(8, 1fr); width: min(100%, 300px); margin: 12px auto 0; font: 700 10px 'DM Sans', sans-serif; }
.club-board i { display: grid; place-items: center; aspect-ratio: 1; font-style: normal; font-size: clamp(18px, 6vw, 28px); line-height: 1; }
.club-board i.l { background: #f0d9b5; } .club-board i.d { background: #b58863; }
.club-board i.w { color: #fff; text-shadow: 0 0 2px #000, 0 0 1px #000; } .club-board i.b { color: #111; }
.club-board b { display: grid; place-items: center; opacity: 0.6; }
.club-board b.f { padding-top: 2px; }
.club-help { font-size: 13px; opacity: 0.8; margin: 10px 0 0; text-align: center; }
.club-grid { display: grid; grid-template-columns: repeat(3, 64px); gap: 6px; justify-content: center; margin-top: 12px; }
.club-grid button { height: 34px; border: 0; border-radius: 8px; background: rgba(43, 33, 27, 0.1); color: var(--ink); font: 700 15px 'DM Sans', sans-serif; cursor: pointer; touch-action: manipulation; }
.club-grid i { height: 64px; border-radius: 10px; box-shadow: inset 0 -4px rgba(0, 0, 0, 0.15); transition: background 0.15s; }
.club-leds { display: flex; gap: 18px; justify-content: center; margin-top: 14px; }
.club-leds i { width: 46px; height: 46px; border-radius: 50%; background: #495057; box-shadow: inset 0 -4px rgba(0, 0, 0, 0.3); transition: background 0.15s, box-shadow 0.15s; }
.club-leds i.on { background: #ffd43b; box-shadow: 0 0 18px #ffd43b, inset 0 -4px rgba(0, 0, 0, 0.15); }
.club-switches { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-top: 14px; }
.club-sw { display: grid; gap: 4px; justify-items: center; padding: 10px 4px; border: 0; border-radius: 12px; background: rgba(43, 33, 27, 0.08); color: var(--ink); font: 700 13px 'DM Sans', sans-serif; cursor: pointer; touch-action: manipulation; }
.club-sw.on { background: var(--brick); color: #fff; }
.club-sw small { letter-spacing: 3px; font-size: 11px; }
.club-swatches { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-top: 14px; }
.club-swatches button, .club-swatches i { height: 72px; border: 0; border-radius: 12px; font: 800 22px 'DM Sans', sans-serif; color: rgba(255, 255, 255, 0.85); cursor: pointer; box-shadow: inset 0 -4px rgba(0, 0, 0, 0.15); touch-action: manipulation; }
.club-swatches .unset { background: rgba(43, 33, 27, 0.1); color: var(--ink); }
.club-row2 { display: flex; gap: 8px; } .club-row2 .club-main { flex: 1; }
@media (hover: none) { .club-keys, .club-card .sys-x kbd { display: none; } }
`;


// ---------------------------------------------------------------- the system
interface Rep { club: ClubDef; index: number; at: Vec2; face: number; place: Place }
interface Show { club: ClubDef; spot: Vec2; face: number }
interface Member { club: ClubDef; at: Vec2; face: number; scale: number; rep: Rep }
type StepKind = 'trial' | 'stage' | 'photo' | 'join';
interface PlanStep { at: string; text: string; kind: StepKind }
type Action = { label: string; act: () => void };

const PIECE: Record<string, string> = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
const CUBE = ['#e03131', '#f8f9fa', '#1c7ed6'];
const WIRES = [[0, 1], [1, 2], [0, 2], [0, 1, 2]];
const SWATCH = ['#e64980', '#fab005', '#12b886', '#4c6ef5', '#7950f2', '#fd7e14'];
const shuffle = <T,>(a: T[]) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

export class Clubs {
  private reps: Rep[] = [];
  private members: Member[] = [];
  private chatT = new Map<string, number>();
  private shirts: THREE.InstancedMesh;
  private bodies: THREE.InstancedMesh;
  private standees: THREE.Mesh;
  private group = new THREE.Group();
  private root: HTMLDivElement;
  private view: 'off' | 'card' | 'dir' | 'trial' | 'stage' = 'off';
  private token = 0;
  private time = 0;
  private hour = 12;
  private px = 0;
  private pz = 0;
  private greeted = new Set<string>();
  private nearRep: Rep | null = null;
  private show: Show | null = null;
  private forcedShow: string | null = null;
  private showLineT = 0;
  private flagDone = !FLAG;
  private quests = new Map<string, Quest>();
  private keyHandler: ((code: string) => void) | null = null;

  constructor(private o: ClubsOptions) {
    // ---- reps: first club at a building by its door, the rest at its corners
    const byHome = new Map<string, ClubDef[]>();
    for (const c of CLUBS) {
      const home = this.homeId(c);
      byHome.set(home, [...(byHome.get(home) ?? []), c]);
    }
    for (const [home, list] of byHome) {
      const p = o.places.get(home);
      if (!p) continue;
      this.spotsAround(p, list.length).forEach(({ at, out }, k) => {
        const c = list[k];
        this.reps.push({ club: c, index: CLUBS.indexOf(c), at: o.places.freeNear(at, 6), face: Math.atan2(out[0], out[1]), place: p });
      });
    }

    // Each rep's spot is a place (`club-<id>`), so anything set up beside a club (i.Fest stalls) shares its 📍 pin.
    for (const r of this.reps) o.places.addPoint(`club-${r.club.id}`, `${r.club.name} spot`, r.at, TALK_R).face = r.face;

    // ---- members: two club-mates beside each rep, turned towards the rep
    for (const r of this.reps) {
      const fx = Math.sin(r.face), fz = Math.cos(r.face), rx = Math.cos(r.face), rz = -Math.sin(r.face);
      MEMBER_SPOTS.forEach(([side, fwd], k) => {
        const at = o.places.freeNear([r.at[0] + rx * side + fx * fwd, r.at[1] + rz * side + fz * fwd], 3);
        this.members.push({ club: r.club, at, face: Math.atan2(r.at[0] - at[0], r.at[1] - at[1]) + (k ? 0.5 : -0.3), scale: k ? 0.93 : 1.03, rep: r });
      });
    }

    // ---- meshes (instances: reps, then members, then performers)
    const { shirt, rest } = figure();
    const n = this.reps.length + this.members.length + PERFORMERS;
    this.shirts = new THREE.InstancedMesh(shirt, new THREE.MeshLambertMaterial({ vertexColors: true }), n);
    this.bodies = new THREE.InstancedMesh(rest, new THREE.MeshLambertMaterial({ vertexColors: true }), n);
    for (const m of [this.shirts, this.bodies]) { m.castShadow = true; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); }
    this.reps.forEach((r, i) => this.shirts.setColorAt(i, tmpC.set(r.club.color)));
    // Members: one in the club colour, one in a lighter tint of it.
    this.members.forEach((m, k) => this.shirts.setColorAt(this.reps.length + k, tmpC.set(m.club.color).lerp(new THREE.Color('#ffffff'), k % 2 ? 0.45 : 0.15)));
    for (let i = this.reps.length + this.members.length; i < n; i++) this.shirts.setColorAt(i, tmpC.set('#ffffff'));

    const tex = atlas();
    const parts: THREE.BufferGeometry[] = [];
    for (const r of this.reps) {
      // Standee beside the rep (to their right), facing the same way: a printed panel on two legs.
      const sx = r.at[0] + Math.cos(r.face) * 1.15, sz = r.at[1] - Math.sin(r.face) * 1.15;
      const uv = cellUv(r.index), white = cellUv(-1);
      const panel = [
        uvBox(new THREE.PlaneGeometry(0.95, 1.4), uv).translate(0, 1.35, 0.03),
        uvBox(new THREE.BoxGeometry(1.0, 1.46, 0.05), white).translate(0, 1.35, 0),
        uvBox(new THREE.BoxGeometry(0.05, 0.66, 0.05), white).translate(-0.38, 0.33, 0),
        uvBox(new THREE.BoxGeometry(0.05, 0.66, 0.05), white).translate(0.38, 0.33, 0),
        uvBox(new THREE.BoxGeometry(0.9, 0.04, 0.4), white).translate(0, 0.02, 0),
      ].map((g) => { const ng = g.index ? g.toNonIndexed() : g; return ng.rotateY(r.face).translate(sx, 0, sz); });
      parts.push(...panel);
    }
    this.standees = new THREE.Mesh(parts.length ? mergeGeometries(parts)! : new THREE.BufferGeometry(), new THREE.MeshLambertMaterial({ map: tex }));
    this.standees.castShadow = true;
    this.group.name = 'clubs';
    this.group.add(this.shirts, this.bodies, this.standees);
    o.scene.add(this.group);

    // ---- quests already started come back with the save
    for (const c of CLUBS) if (o.data.quests[qid(c)]) this.register(c);
    o.bus.on('questDone', ({ id }) => { const c = clubOf(id); if (c) this.joined(c); });
    addEventListener('verse:photo', () => this.onPhoto()); // PMMC photowalk (src/ui/photo.ts)

    // ---- DOM
    if (!document.getElementById('club-css')) {
      const st = document.head.appendChild(document.createElement('style'));
      st.id = 'club-css';
      st.textContent = CSS;
    }
    this.root = document.body.appendChild(document.createElement('div'));
    this.root.className = 'sys-modal club-modal';
    this.root.setAttribute('role', 'dialog');
    this.root.hidden = true;
    this.root.addEventListener('pointerdown', (e) => { if (e.target === this.root) this.close(); });
    addEventListener('keydown', (e) => {
      if (this.view === 'off') return;
      e.stopPropagation();
      if (e.code === 'Escape') { this.close(); return; }
      this.keyHandler?.(e.code);
    }, true);
    document.getElementById('home')?.addEventListener('click', () => this.close());
    this.place(0);
  }

  /** True while a club panel is open: the player can't move. */
  get open() { return this.view !== 'off'; }

  /** All club badges joined so far. */
  badges() { return clubBadges(this.o.data); }

  /**
   * Per frame, from Systems.update. Returns the I action here (or null). `questPrompt` is the quest whose interact step
   * the player is standing in; club quests are handled here instead of as the guard's ID check. `busy`: something else
   * (quest, shop) already owns the prompt.
   */
  update(dt: number, x: number, z: number, hour: number, questPrompt: string | undefined, busy: boolean): Action | null {
    this.time += dt;
    this.hour = hour;
    this.px = x;
    this.pz = z;
    if (!this.flagDone) { this.flagDone = true; this.debug(); }

    // ---- nearest rep, first-time hello
    let near: Rep | null = null, nd = Infinity, vis = Infinity;
    for (const r of this.reps) {
      const d = Math.hypot(r.at[0] - x, r.at[1] - z);
      vis = Math.min(vis, d);
      if (d < TALK_R && d < nd) { nd = d; near = r; }
    }
    this.nearRep = near;
    if (near && !this.greeted.has(near.club.id)) {
      this.greeted.add(near.club.id);
      if (!this.state(near.club)) this.o.toast(`${near.club.name}: “${pick(near.club.greet)}”`, near.club.icon);
    }

    // ---- the show (stage trials)
    this.show = this.pickShow(x, z);
    if (this.show) {
      const c = this.show.club, t = c.trial, st = this.state(c);
      const venue = t.type === 'stage' ? this.o.places.get(t.venue) : null;
      if (t.type === 'stage' && st && !st.done && st.step === 0 && venue && this.o.places.inside(venue, x, z) && (this.showLineT -= dt) <= 0) {
        this.showLineT = 6;
        this.o.toast(`Crowd: “${pick(t.show)}”`, c.icon);
      }
    }

    this.group.visible = vis < VIS_R || !!this.show;
    if (this.group.visible) this.place(dt, x, z);
    this.chatter(dt, x, z);

    // ---- prompt: the rep you're next to (if its quest has a step here), then the quest you're standing in, then "Talk to"
    if (near) {
      const st = this.state(near.club), s = st && !st.done ? this.plan(near.club)[st.step] : null;
      if (s && s.at === near.place.id) { const a = this.stepAction(near.club); if (a) return a; }
    }
    const qc = clubOf(questPrompt);
    if (qc) {
      const st = this.state(qc), at = st && !st.done ? this.plan(qc)[st.step]?.at : null;
      const rep = this.reps.find((r) => r.club === qc && r.place.id === at);
      if (!rep || Math.hypot(rep.at[0] - x, rep.at[1] - z) < HOME_R) { const a = this.stepAction(qc); if (a) return a; }
    }
    if (!busy && near) { const c = near.club; return { label: CLUB_TEXT.talk(c), act: () => this.openCard(c) }; }
    return null;
  }

  /** True for a club's own quest: its prompt comes from `update`, not the generic quest one. */
  owns(questId: string) { return !!clubOf(questId); }

  /** Every club's spot for the campus map. `door` is just in front of the rep, so a teleport lands you facing them. */
  mapSpots() {
    return this.reps.map((r) => ({
      name: r.club.name, icon: r.club.icon, color: r.club.color, kind: r.club.kind, place: shortName(r.place), at: r.at,
      door: this.o.places.freeNear([r.at[0] + Math.sin(r.face) * 2, r.at[1] + Math.cos(r.face) * 2], 2),
    }));
  }

  // ------------------------------------------------------------------ quests
  private state(c: ClubDef) { return this.o.data.quests[qid(c)] ?? null; }
  private homeId(c: ClubDef) { return this.o.places.get(c.home) ? c.home : 'cep'; }
  private placeName(id: string) { const p = this.o.places.get(id); return p ? shortName(p) : id; }
  private trialTitle(c: ClubDef) {
    const t = c.trial;
    return t.type === 'quiz' ? t.title : t.type === 'stage' || t.type === 'photo' ? '' : CLUB_TEXT.title[t.type];
  }

  /** The club's quest steps: where each happens, its tracker text, and what the I action does there. */
  private plan(c: ClubDef): PlanStep[] {
    const t = c.trial, home = this.homeId(c), join: PlanStep = { at: home, text: CLUB_TEXT.quest.join(c, this.placeName(home)), kind: 'join' };
    if (t.type === 'stage') {
      const v = this.o.places.get(t.venue) ? t.venue : 'oat';
      return [{ at: v, text: CLUB_TEXT.quest.stage(c, this.placeName(v)), kind: 'stage' }, join];
    }
    if (t.type === 'photo') {
      const spots = t.spots.filter((s) => this.o.places.get(s));
      return [...spots.map((s): PlanStep => ({ at: s, text: CLUB_TEXT.quest.photo(this.placeName(s)), kind: 'photo' })), join];
    }
    return [{ at: home, text: CLUB_TEXT.quest.trial(this.trialTitle(c), this.placeName(home)), kind: 'trial' }];
  }

  private register(c: ClubDef) {
    if (this.quests.has(c.id)) return;
    const plan = this.plan(c);
    const q = {
      id: qid(c),
      text: { title: c.name, blurb: c.blurb, steps: plan.map((s) => s.text) },
      reward: { xp: 120, rupees: 50 },
      steps: plan.map((s) => ({ kind: 'interact' as const, targets: () => [s.at] })),
    } as Quest;
    this.quests.set(c.id, q);
    if (!QUESTS.some((x) => x.id === q.id)) QUESTS.push(q);
    // Saves from before the trial rework can point past the new plan: clamp so the quest is still finishable.
    const st = this.state(c);
    if (st && !st.done && st.step >= plan.length) st.step = plan.length - 1;
  }

  private start(c: ClubDef) {
    this.o.data.quests[qid(c)] ??= { step: 0, done: false };
    this.register(c);
    this.o.quests.track(qid(c));
    save(this.o.data, true);
    this.o.bus.emit('questStep', { id: qid(c), step: 0 }); // refreshes the waypoint
    this.o.toast(CLUB_TEXT.started, c.icon);
  }

  /** The I action for a started club's current step (when standing at its target). */
  private stepAction(c: ClubDef): Action | null {
    const st = this.state(c);
    if (!st || st.done) return null;
    const s = this.plan(c)[st.step];
    if (!s) return null;
    switch (s.kind) {
      case 'trial': return { label: CLUB_TEXT.trialPrompt(c, this.trialTitle(c)), act: () => this.openTrial(c) };
      case 'stage': return { label: CLUB_TEXT.stagePrompt(c), act: () => this.openStage(c) };
      case 'photo': return { label: CLUB_TEXT.photoPrompt(this.placeName(s.at)), act: () => dispatchEvent(new Event('verse:photo-request')) };
      case 'join': return { label: CLUB_TEXT.joinPrompt(c), act: () => this.advance(c, st.step) };
    }
  }

  /** Complete `step` of the club's quest (if that's where it is). Quests gives the XP, the reward and `questDone`. */
  private advance(c: ClubDef, step: number) {
    const st = this.state(c);
    if (!st || st.done || st.step !== step) return;
    const plan = this.plan(c), cur = plan[step];
    this.o.quests.interact(qid(c));
    const now = this.state(c);
    if (!now || now.done) return;
    const next = plan[now.step];
    // Stage at the club's own home (Radio, Khelaiya): no point walking back to the same spot to join.
    if (cur?.kind === 'stage' && next?.kind === 'join' && next.at === cur.at) { this.o.quests.interact(qid(c)); return; }
    if (cur?.kind === 'photo') this.o.toast(CLUB_TEXT.photo.shot(this.placeName(cur.at), plan.filter((s) => s.kind === 'photo').length - now.step), c.icon);
    else if (next) this.o.toast(CLUB_TEXT.next(next.text), c.icon);
  }

  /** P was pressed: a PMMC photowalk step counts if you're at its spot. */
  private onPhoto() {
    for (const c of CLUBS) {
      const st = this.state(c);
      if (c.trial.type !== 'photo' || !st || st.done) continue;
      const s = this.plan(c)[st.step], p = s?.kind === 'photo' ? this.o.places.get(s.at) : null;
      // You shoot a place from a distance: count it inside the place or within PHOTO_R of it.
      if (p && (this.o.places.inside(p, this.px, this.pz) || Math.hypot(p.door[0] - this.px, p.door[1] - this.pz) < PHOTO_R || Math.hypot(p.center[0] - this.px, p.center[1] - this.pz) < p.radius + PHOTO_R)) this.advance(c, st.step);
    }
  }

  private joined(c: ClubDef) {
    this.o.toast(CLUB_TEXT.joined(c), '🏅');
    this.o.toast(c.welcome, c.icon);
    dispatchEvent(new CustomEvent('verse:club-joined', { detail: { id: c.id, badge: c.badge, icon: c.icon, color: c.color } }));
    if (this.view === 'card') this.openCard(c);
  }

  private pickShow(x: number, z: number): Show | null {
    let best: Show | null = null, bd = SHOW_R;
    for (const c of CLUBS) {
      const t = c.trial;
      if (t.type !== 'stage') continue;
      const st = this.state(c);
      const live = this.forcedShow === c.id || (this.view === 'stage' && this.stageClub === c) || (!!st && !st.done && st.step === 0);
      if (!live) continue;
      const v = this.o.places.get(t.venue) ?? this.o.places.get('oat');
      if (!v) continue;
      const spot = this.showSpot(v);
      const d = Math.hypot(spot.at[0] - x, spot.at[1] - z);
      if (d < bd || this.forcedShow === c.id) { bd = d; best = { club: c, spot: spot.at, face: spot.face }; if (this.forcedShow === c.id) break; }
    }
    return best;
  }

  private spots = new Map<string, { at: Vec2; face: number }>();
  private showSpot(v: Place) {
    let s = this.spots.get(v.id);
    if (!s) {
      const out = this.outward(v);
      s = { at: this.o.places.freeNear([v.door[0] + out[0] * 5, v.door[1] + out[1] * 5], 8), face: Math.atan2(out[0], out[1]) };
      this.spots.set(v.id, s);
    }
    return s;
  }

  /**
   * Rep spots at one building: the first by the door, the rest at the footprint corners farthest from the spots already
   * taken (so clubs sharing a building stand at different corners, with different 📍 pins). Point places fan out sideways.
   */
  private spotsAround(p: Place, n: number): { at: Vec2; out: Vec2 }[] {
    const door = this.outward(p);
    const spots: { at: Vec2; out: Vec2 }[] = [{ at: [p.door[0] + door[0] * 1.2, p.door[1] + door[1] * 1.2], out: door }];
    const corners = (p.ring ?? []).map((v): { at: Vec2; out: Vec2 } => {
      const dx = v[0] - p.center[0], dz = v[1] - p.center[1], len = Math.hypot(dx, dz) || 1;
      const out: Vec2 = [dx / len, dz / len];
      return { at: [v[0] + out[0] * 2.5, v[1] + out[1] * 2.5], out };
    });
    while (spots.length < n) {
      let best: { at: Vec2; out: Vec2 } | null = null, bd = 12; // closer than 12 m to a taken spot doesn't count as another corner
      for (const c of corners) {
        const d = Math.min(...spots.map((s) => Math.hypot(s.at[0] - c.at[0], s.at[1] - c.at[1])));
        if (d > bd) { bd = d; best = c; }
      }
      if (!best) { // no ring (or a tiny one): step sideways along the door edge
        const k = spots.length, off = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 3.4;
        best = { at: [spots[0].at[0] - door[1] * off, spots[0].at[1] + door[0] * off], out: door };
      }
      spots.push(best);
    }
    return spots;
  }

  /** Club members near you take turns saying their club's greet lines in speech bubbles. */
  private chatter(dt: number, x: number, z: number) {
    if (!this.o.say || this.view !== 'off') return;
    for (const r of this.reps) {
      if (Math.hypot(r.at[0] - x, r.at[1] - z) > CHAT_R) { this.chatT.delete(r.club.id); continue; }
      const id = r.club.id, t = (this.chatT.get(id) ?? 1 + Math.random() * 2) - dt; // first line soon after you arrive
      if (t > 0) { this.chatT.set(id, t); continue; }
      this.chatT.set(id, CHAT_GAP + Math.random() * 5);
      const mine = this.members.filter((m) => m.club === r.club);
      const m = mine[Math.floor(Math.random() * mine.length)];
      if (!m) continue;
      const head = new THREE.Vector3(m.at[0], 1.95 * m.scale, m.at[1]);
      this.o.say(() => (this.group.visible ? head : null), pick(r.club.greet), 4.5);
    }
  }

  private outward(p: Place): Vec2 {
    const dx = p.door[0] - p.center[0], dz = p.door[1] - p.center[1], len = Math.hypot(dx, dz) || 1;
    return [dx / len, dz / len];
  }

  // ------------------------------------------------------------------ animation
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3(1, 1, 1);
  private up = new THREE.Vector3(0, 1, 0);
  private zero = new THREE.Matrix4().makeScale(0, 0, 0);

  private set(i: number, x: number, y: number, z: number, yaw: number) {
    this.q.setFromAxisAngle(this.up, yaw);
    this.m.compose(this.v.set(x, y, z), this.q, this.s);
    this.shirts.setMatrixAt(i, this.m);
    this.bodies.setMatrixAt(i, this.m);
  }

  private place(dt: number, px?: number, pz?: number) {
    const t = this.time;
    this.reps.forEach((r, i) => {
      let yaw = r.face;
      if (px !== undefined && pz !== undefined && Math.hypot(px - r.at[0], pz - r.at[1]) < 10) yaw = Math.atan2(px - r.at[0], pz - r.at[1]);
      const sway = Math.sin(t * 1.3 + i) * 0.06;
      this.set(i, r.at[0], 0, r.at[1], yaw + sway);
    });
    this.members.forEach((m, k) => {
      const i = this.reps.length + k;
      let yaw = m.face;
      if (px !== undefined && pz !== undefined && Math.hypot(px - m.at[0], pz - m.at[1]) < 5) yaw = Math.atan2(px - m.at[0], pz - m.at[1]);
      this.s.setScalar(m.scale);
      this.set(i, m.at[0], Math.abs(Math.sin(t * 1.7 + k * 1.3)) * 0.03, m.at[1], yaw + Math.sin(t * 0.9 + k) * 0.1);
      this.s.setScalar(1);
    });
    const base = this.reps.length + this.members.length, sh = this.show;
    for (let k = 0; k < PERFORMERS; k++) {
      const i = base + k;
      if (!sh) { this.shirts.setMatrixAt(i, this.zero); this.bodies.setMatrixAt(i, this.zero); continue; }
      // Arc of performers facing the audience (outwards from the venue).
      const a = (k - (PERFORMERS - 1) / 2) * 0.42;
      const r = 2.6;
      const fx = Math.sin(sh.face), fz = Math.cos(sh.face);
      const x = sh.spot[0] - fx * r * Math.cos(a) + fz * r * Math.sin(a) * 1.4;
      const z = sh.spot[1] - fz * r * Math.cos(a) - fx * r * Math.sin(a) * 1.4;
      const beat = t * 2.2 + k * 0.7;
      const dancey = sh.club.id === 'dance' || sh.club.id === 'khelaiya';
      const hop = dancey ? Math.abs(Math.sin(beat * 1.5)) * 0.35 : Math.abs(Math.sin(beat)) * 0.08;
      const spin = dancey && k % 2 === 0 ? (t * 3 + k) % (Math.PI * 2) : Math.sin(beat) * 0.35;
      this.set(i, x, hop, z, sh.face + spin);
      this.shirts.setColorAt(i, tmpC.set(k % 2 ? sh.club.color : '#f4efe4'));
    }
    this.shirts.instanceMatrix.needsUpdate = this.bodies.instanceMatrix.needsUpdate = true;
    if (this.shirts.instanceColor) this.shirts.instanceColor.needsUpdate = !!sh;
    void dt;
  }

  // ------------------------------------------------------------------ UI
  private mount(html: string) {
    this.root.innerHTML = html;
    this.root.hidden = false;
    this.root.querySelector('.sys-x')?.addEventListener('click', () => this.close());
  }

  close() {
    if (this.view === 'off') return;
    this.token++;
    this.view = 'off';
    this.keyHandler = null;
    this.stageClub = null;
    this.root.hidden = true;
    this.root.innerHTML = '';
    this.o.onClose();
  }

  private header(c: ClubDef, small: string, line?: string) {
    return `<header><div><small>${esc(small)}</small><h2><span class="ico">${c.icon}</span>${esc(c.name)}</h2>${line ? `<p class="greet">“${esc(line)}”</p>` : ''}</div>
      <button class="sys-x" aria-label="Close">✕ <kbd>Esc</kbd></button></header>`;
  }

  /** Talking to a rep: the Clubs popup with that club pinned on top (greet line, steps, its action). */
  openCard(c: ClubDef) { this.openDirectory(c); }

  /** The Clubs button / K: toggles the popup (also closes it if a rep's club is pinned). */
  toggleDirectory() {
    if (this.view === 'dir' || this.view === 'card') { this.close(); return; }
    this.openDirectory();
  }

  /** The pinned block for a rep's club: blurb, quest steps, and Start / Show me where / the step action / Member. */
  private focusBlock(c: ClubDef, freeRoam: boolean) {
    const st = this.state(c);
    const steps = this.plan(c).map((s) => s.text);
    let body = '';
    if (st?.done) body = `<button class="club-main ghost" disabled>${CLUB_TEXT.member} · ${esc(c.badge)}</button>`;
    else if (st) {
      body = `<ol class="club-steps">${steps.map((s, k) => `<li class="${k < st.step ? 'done' : k === st.step ? 'now' : ''}">${k < st.step ? '✓' : k === st.step ? '▶' : '·'} ${esc(s)}</li>`).join('')}</ol>`;
      const s = this.plan(c)[st.step];
      const action = s && this.nearRep?.club === c && s.at === this.nearRep.place.id ? this.stepAction(c) : null;
      body += action ? `<button class="club-main" data-a="step">${esc(action.label)}</button>` : `<button class="club-main" data-a="where">📍 Show me where</button>`;
    } else {
      body = `<ol class="club-steps">${steps.map((s) => `<li>· ${esc(s)}</li>`).join('')}</ol>
        <button class="club-main" data-a="start" ${freeRoam ? '' : 'disabled'}>${CLUB_TEXT.start}</button>`;
    }
    return `<div class="club-focus" style="--cm:${c.color}"><p class="club-blurb">${esc(c.blurb)}</p>${body}</div>`;
  }

  openDirectory(focus: ClubDef | null = null) {
    this.token++;
    this.view = focus ? 'card' : 'dir';
    this.keyHandler = (code) => { if (code === 'KeyK') this.close(); };
    const P = CLUB_TEXT.panel;
    const freeRoam = this.o.data.freeRoam || !!FLAG;
    const badges = this.badges();
    const row = (d: ClubDef) => {
      const st = this.state(d), rep = this.repOf(d);
      const where = rep ? shortName(rep.place) : '';
      const plan = this.plan(d);
      const state = st?.done ? P.member(d.badge) : st ? P.step(st.step + 1, plan.length, plan[st.step]?.text ?? '') : P.notStarted;
      const btn = st?.done ? `<button data-pin="${d.id}" aria-label="Waypoint to ${esc(d.name)}">📍</button>`
        : st ? `<button data-track="${d.id}">${P.track}</button>`
        : `<button data-start="${d.id}" ${freeRoam ? '' : 'disabled'}>${P.start}</button>`;
      return `<li class="${st?.done ? 'member' : st ? 'going' : ''}${d === focus ? ' on' : ''}"><span class="ico">${d.icon}</span><div><strong>${esc(d.name)}</strong><span>${esc(d.blurb)}</span>
        <em class="club-where">📍 ${esc(where)} · ${esc(state)}</em></div>${btn}</li>`;
    };
    const group = (kind: ClubDef['kind'], color: string) => {
      const list = CLUBS.filter((d) => d.kind === kind);
      const joined = list.filter((d) => this.state(d)?.done).length;
      return `<section class="sys-committee" style="--cm:${color}"><h3>${esc(P[kind])}<small>${P.count(joined, list.length)}</small></h3>
        <ul class="sys-quests sys-fests club-dirp">${list.map(row).join('')}</ul></section>`;
    };
    const head = focus
      ? `<header><div><small>${esc(CLUB_TEXT.kind[focus.kind])}</small><h2><span class="ico">${focus.icon}</span>${esc(focus.name)}</h2><p class="greet">“${esc(pick(focus.greet))}”</p></div>`
      : `<header><div><small>${P.kicker}</small><h2>${esc(P.title)}</h2></div>`;
    this.mount(`<div class="sys-card wide club-card">${head}
      <button class="sys-x" aria-label="Close">✕ <kbd>Esc</kbd></button></header>
      <div class="sys-body">${focus ? this.focusBlock(focus, freeRoam) : `<p>${esc(P.intro)}</p>`}${freeRoam ? '' : `<p class="club-note">${esc(P.locked)}</p>`}
      <small class="club-sec">${CLUB_TEXT.badges}</small>
      <div class="club-badges">${badges.length ? badges.map((b) => `<span class="club-badge" style="background:${b.color}">${b.icon} ${esc(b.badge)}</span>`).join('') : `<span class="club-note">${esc(CLUB_TEXT.noBadges)}</span>`}</div>
      ${focus ? `<small class="club-sec">${CLUB_TEXT.directory}</small>` : ''}${group('tech', '#1c7ed6')}${group('cultural', '#d6336c')}${group('hobby', '#e67700')}</div></div>`);
    const r = this.root, find = (id?: string) => CLUBS.find((x) => x.id === id);
    if (focus) {
      const st = this.state(focus);
      r.querySelector('[data-a=start]')?.addEventListener('click', () => { this.start(focus); this.openDirectory(focus); });
      r.querySelector('[data-a=where]')?.addEventListener('click', () => { this.o.quests.track(qid(focus)); this.o.bus.emit('questStep', { id: qid(focus), step: st?.step ?? 0 }); this.close(); });
      r.querySelector('[data-a=step]')?.addEventListener('click', () => { const a = this.stepAction(focus); if (a) a.act(); });
    }
    r.querySelectorAll<HTMLButtonElement>('[data-start]').forEach((b) => b.addEventListener('click', () => {
      const c = find(b.dataset.start);
      if (!c || this.state(c)) return;
      this.start(c);
      if (c === focus) this.openDirectory(focus); else this.close();
    }));
    r.querySelectorAll<HTMLButtonElement>('[data-track]').forEach((b) => b.addEventListener('click', () => {
      const c = find(b.dataset.track), st = c && this.state(c);
      if (!c || !st) return;
      this.o.quests.track(qid(c));
      this.o.bus.emit('questStep', { id: qid(c), step: st.step });
      this.o.toast(CLUB_TEXT.waypoint(c), '📍');
      this.close();
    }));
    r.querySelectorAll<HTMLButtonElement>('[data-pin]').forEach((b) => b.addEventListener('click', () => {
      const c = find(b.dataset.pin), rep = c && this.repOf(c);
      if (!c || !rep) return;
      this.o.waypoint.set(rep.at);
      this.o.toast(CLUB_TEXT.waypoint(c), '📍');
      this.close();
    }));
  }

  private repOf(c: ClubDef) { return this.reps.find((r) => r.club === c) ?? null; }

  // ------------------------------------------------------------------ trials
  openTrial(c: ClubDef) {
    switch (c.trial.type) {
      case 'quiz': return this.openQuiz(c);
      case 'stage': return this.openStage(c);
      case 'cube': return this.openCube(c);
      case 'circuit': return this.openCircuit(c);
      case 'palette': return this.openPalette(c);
      case 'photo': return; // P at each spot; see onPhoto
    }
  }

  /** A trial was passed: close it and complete the step (Quests gives the reward and `questDone` on the last one). */
  private pass(c: ClubDef) {
    const st = this.state(c);
    this.close();
    if (st && !st.done) this.advance(c, st.step);
  }

  /** Header for a trial panel: club name, trial title, and an extra line (progress). */
  private trialHead(c: ClubDef, extra = '') { return this.header(c, `${this.trialTitle(c) || CLUB_TEXT.stage.title}${extra ? ` · ${extra}` : ''}`.toUpperCase()); }

  private board(b: string[]) {
    const cells = b.map((row, r) => `<b>${8 - r}</b>${[...row].map((ch, f) => {
      const piece = PIECE[ch.toLowerCase()];
      return `<i class="${(r + f) % 2 ? 'd' : 'l'}${piece ? (ch === ch.toUpperCase() ? ' w' : ' b') : ''}">${piece ? `${piece}\uFE0E` : ''}</i>`;
    }).join('')}`).join('');
    return `<div class="club-board" aria-label="Chess board">${cells}<b></b>${'abcdefgh'.split('').map((f) => `<b class="f">${f}</b>`).join('')}</div>`;
  }

  // ---- quiz: 3 questions, 2 right to pass
  openQuiz(c: ClubDef) {
    if (c.trial.type !== 'quiz') return;
    const qs = shuffle([...c.trial.questions]).slice(0, 3);
    if (!qs.length) return;
    this.token++;
    this.view = 'trial';
    let i = 0, right = 0;
    const T = CLUB_TEXT.quiz;
    const render = () => {
      if (i >= qs.length) {
        const ok = right >= PASS;
        this.keyHandler = (code) => { if (code === 'Enter' || code === 'Space') (this.root.querySelector('.club-main') as HTMLButtonElement | null)?.click(); };
        this.mount(`<div class="sys-card club-card">${this.trialHead(c)}
          <div class="club-dots">${qs.map((_, k) => `<i class="${k < right ? 'ok' : ''}"></i>`).join('')}</div>
          <p class="club-ask" style="text-align:center">${esc(ok ? T.pass(right, qs.length) : T.fail(right, qs.length))}</p>
          <button class="club-main">${ok ? T.done : T.retry}</button></div>`);
        this.root.querySelector('.club-main')!.addEventListener('click', () => (ok ? this.pass(c) : this.openQuiz(c)));
        return;
      }
      const q: QuizQuestion = qs[i];
      this.mount(`<div class="sys-card club-card">${this.trialHead(c, T.progress(i + 1, qs.length))}
        ${q.board ? this.board(q.board) : ''}${q.code ? `<pre class="club-code">${q.lang ? `<span class="lang">${esc(q.lang)}</span>` : ''}${esc(q.code)}</pre>` : ''}
        <p class="club-ask">${esc(q.ask)}</p>
        <div class="club-opts">${q.options.map((o, k) => `<button class="club-opt" data-k="${k}"><span class="club-keys">${k + 1}. </span>${esc(o)}</button>`).join('')}</div>
        <p class="club-why" hidden></p><button class="club-main" hidden>${T.next}</button></div>`);
      const opts = [...this.root.querySelectorAll<HTMLButtonElement>('.club-opt')];
      const next = this.root.querySelector<HTMLButtonElement>('.club-main')!;
      const choose = (k: number) => {
        if (opts[0].disabled || k >= opts.length) return;
        const ok = k === q.answer;
        if (ok) right++;
        opts.forEach((b, j) => { b.disabled = true; if (j === q.answer) b.classList.add('right'); else if (j === k) b.classList.add('wrong'); });
        const why = this.root.querySelector<HTMLParagraphElement>('.club-why')!;
        why.hidden = false;
        why.textContent = `${ok ? T.right : T.wrong} ${q.why}`;
        next.hidden = false;
        next.focus({ preventScroll: true });
      };
      opts.forEach((b, k) => b.addEventListener('click', () => choose(k)));
      next.addEventListener('click', () => { i++; render(); });
      this.keyHandler = (code) => {
        const d = /^(Digit|Numpad)([1-4])$/.exec(code);
        if (d) choose(Number(d[2]) - 1);
        else if ((code === 'Enter' || code === 'Space') && !next.hidden) next.click();
      };
    };
    render();
  }

  // ---- stage: repeat the cues
  private stageClub: ClubDef | null = null;
  openStage(c: ClubDef) {
    if (c.trial.type !== 'stage') return;
    const { cues, show } = c.trial;
    const token = ++this.token;
    this.view = 'stage';
    this.stageClub = c;
    const T = CLUB_TEXT.stage;
    const seq = Array.from({ length: STAGE_LEN }, () => Math.floor(Math.random() * 4));
    const PAD = ['#d6336c', '#1c7ed6', '#2f9e44', '#f08c00'];
    this.mount(`<div class="sys-card club-card">${this.header(c, T.title)}
      <div class="club-cue"><span>${esc(T.watch)}</span></div>
      <div class="club-dots">${seq.map(() => '<i></i>').join('')}</div>
      <div class="club-pads">${cues.map((cue, k) => `<button class="club-pad" data-k="${k}" style="background:${PAD[k]}" disabled><span class="club-keys">${k + 1} · </span>${esc(cue)}</button>`).join('')}</div>
      <p class="club-note club-keys" style="text-align:center">${T.keys}</p></div>`);
    const cue = this.root.querySelector<HTMLDivElement>('.club-cue')!;
    const pads = [...this.root.querySelectorAll<HTMLButtonElement>('.club-pad')];
    const dots = [...this.root.querySelectorAll<HTMLElement>('.club-dots i')];
    let at = 0, playing = false;
    const wait = (ms: number) => new Promise<boolean>((res) => setTimeout(() => res(token === this.token), ms));
    const say = (html: string) => { cue.innerHTML = html; cue.classList.remove('pop'); void cue.offsetWidth; cue.classList.add('pop'); };
    const demo = async () => {
      playing = false;
      pads.forEach((p) => { p.disabled = true; p.classList.remove('flash'); });
      dots.forEach((d) => d.classList.remove('ok'));
      say(`<span>${esc(T.watch)}</span>`);
      if (!(await wait(700))) return;
      for (const k of seq) {
        say(`<span>${esc(cues[k])}</span>`);
        pads[k].classList.add('flash');
        if (!(await wait(750))) return;
        pads[k].classList.remove('flash');
        if (!(await wait(200))) return;
      }
      say(`<span>${esc(T.yours)}</span>`);
      pads.forEach((p) => (p.disabled = false));
      at = 0;
      playing = true;
    };
    const hit = async (k: number) => {
      if (!playing) return;
      if (k !== seq[at]) {
        playing = false;
        say(`<span>${esc(T.oops)}</span>`);
        if (await wait(1300)) void demo();
        return;
      }
      dots[at++].classList.add('ok');
      say(`<span>${esc(cues[k])}</span>`);
      if (at < seq.length) return;
      playing = false;
      pads.forEach((p) => (p.disabled = true));
      say(`<span>${esc(T.pass)}<small>“${esc(pick(show))}”</small></span>`);
      if (!(await wait(1600))) return;
      this.pass(c);
    };
    pads.forEach((p, k) => p.addEventListener('click', () => void hit(k)));
    this.keyHandler = (code) => { const d = /^(Digit|Numpad)([1-4])$/.exec(code); if (d) void hit(Number(d[2]) - 1); };
    void demo();
  }

  /** Shared "solved" moment for the puzzles: a line, then the step completes. */
  private solved(c: ClubDef, token: number, line: string) {
    const help = this.root.querySelector<HTMLElement>('.club-help');
    if (help) { help.textContent = line; help.style.fontWeight = '700'; help.style.opacity = '1'; }
    this.root.querySelectorAll<HTMLButtonElement>('.club-card button:not(.sys-x)').forEach((b) => (b.disabled = true));
    setTimeout(() => { if (token === this.token) this.pass(c); }, 1400);
  }

  // ---- Cubing: roll columns until every row is one colour
  openCube(c: ClubDef) {
    const token = ++this.token;
    this.view = 'trial';
    const T = CLUB_TEXT.cube;
    const g = [0, 1, 2].map((r) => [r, r, r]);
    const roll = (col: number) => { const a = g[2][col]; g[2][col] = g[1][col]; g[1][col] = g[0][col]; g[0][col] = a; };
    const done = () => g.every((row) => row[0] === row[1] && row[1] === row[2]);
    while (done()) for (let k = 0; k < 2; k++) roll(Math.floor(Math.random() * 3));
    let moves = 0;
    const render = () => {
      this.mount(`<div class="sys-card club-card">${this.trialHead(c, T.moves(moves))}
        <div class="club-grid">${[0, 1, 2].map((k) => `<button data-col="${k}" aria-label="Roll column ${k + 1}"><span class="club-keys">${k + 1} </span>▼</button>`).join('')}
        ${g.flat().map((v) => `<i style="background:${CUBE[v]}"></i>`).join('')}</div>
        <p class="club-help">${esc(T.help)}</p></div>`);
      this.root.querySelectorAll<HTMLButtonElement>('[data-col]').forEach((b) => b.addEventListener('click', () => turn(Number(b.dataset.col))));
    };
    const turn = (col: number) => {
      if (token !== this.token || done()) return;
      roll(col);
      moves++;
      render();
      if (done()) this.solved(c, token, T.solved);
    };
    this.keyHandler = (code) => { const d = /^(Digit|Numpad)([1-3])$/.exec(code); if (d) turn(Number(d[2]) - 1); };
    render();
  }

  // ---- EHC: flip switches until all three LEDs are lit
  openCircuit(c: ClubDef) {
    const token = ++this.token;
    this.view = 'trial';
    const T = CLUB_TEXT.circuit;
    const leds = [true, true, true];
    const sw = [false, false, false, false];
    const flip = (k: number) => { sw[k] = !sw[k]; for (const l of WIRES[k]) leds[l] = !leds[l]; };
    // Two distinct switches never cancel out with these wires, so the start is always unlit somewhere.
    shuffle([0, 1, 2, 3]).slice(0, 2).forEach(flip);
    sw.fill(false);
    const done = () => leds.every(Boolean);
    const render = () => {
      this.mount(`<div class="sys-card club-card">${this.trialHead(c)}
        <div class="club-leds">${leds.map((on) => `<i class="${on ? 'on' : ''}"></i>`).join('')}</div>
        <div class="club-switches">${WIRES.map((w, k) => `<button class="club-sw${sw[k] ? ' on' : ''}" data-sw="${k}">S${k + 1}<small>${[0, 1, 2].map((l) => (w.includes(l) ? '●' : '○')).join('')}</small></button>`).join('')}</div>
        <p class="club-help">${esc(T.help)}</p></div>`);
      this.root.querySelectorAll<HTMLButtonElement>('[data-sw]').forEach((b) => b.addEventListener('click', () => toggle(Number(b.dataset.sw))));
    };
    const toggle = (k: number) => {
      if (token !== this.token || done()) return;
      flip(k);
      render();
      if (done()) this.solved(c, token, T.solved);
    };
    this.keyHandler = (code) => { const d = /^(Digit|Numpad)([1-4])$/.exec(code); if (d) toggle(Number(d[2]) - 1); };
    render();
  }

  // ---- Muse: rebuild a 4-colour palette from memory
  openPalette(c: ClubDef) {
    const token = ++this.token;
    this.view = 'trial';
    const T = CLUB_TEXT.palette;
    const target = shuffle(SWATCH.map((_, k) => k)).slice(0, 4);
    const pick4 = [-1, -1, -1, -1];
    const wait = (ms: number) => new Promise<boolean>((res) => setTimeout(() => res(token === this.token), ms));
    const memo = async () => {
      this.keyHandler = null;
      this.mount(`<div class="sys-card club-card">${this.trialHead(c)}
        <div class="club-swatches">${target.map((k) => `<i style="background:${SWATCH[k]}"></i>`).join('')}</div>
        <p class="club-help">${esc(T.memo)}</p></div>`);
      if (await wait(2600)) render();
    };
    const render = (note: string = T.help) => {
      this.mount(`<div class="sys-card club-card">${this.trialHead(c)}
        <div class="club-swatches">${pick4.map((k, i) => `<button data-s="${i}" class="${k < 0 ? 'unset' : ''}" style="${k < 0 ? '' : `background:${SWATCH[k]}`}" aria-label="Swatch ${i + 1}">${k < 0 ? '?' : ''}</button>`).join('')}</div>
        <p class="club-help">${esc(note)}</p>
        <div class="club-row2"><button class="club-main ghost" data-a="peek">${T.peek}</button><button class="club-main" data-a="check" ${pick4.includes(-1) ? 'disabled' : ''}>${T.check}</button></div></div>`);
      this.root.querySelectorAll<HTMLButtonElement>('[data-s]').forEach((b) => b.addEventListener('click', () => cycle(Number(b.dataset.s))));
      this.root.querySelector('[data-a=peek]')!.addEventListener('click', () => void memo());
      this.root.querySelector('[data-a=check]')!.addEventListener('click', check);
      this.keyHandler = (code) => {
        const d = /^(Digit|Numpad)([1-4])$/.exec(code);
        if (d) cycle(Number(d[2]) - 1);
        else if (code === 'Enter' && !pick4.includes(-1)) check();
      };
    };
    const cycle = (i: number) => { pick4[i] = (pick4[i] + 1) % SWATCH.length; render(); };
    const check = () => {
      const k = pick4.filter((v, i) => v === target[i]).length;
      if (k < 4) { render(T.wrong(k)); return; }
      this.keyHandler = null;
      this.solved(c, token, T.solved);
    };
    void memo();
  }

  // ------------------------------------------------------------------ ?club=
  private debug() {
    // For screenshot / test scripts (like main.ts's __items): where every rep stands.
    Object.assign(window, { __clubReps: this.reps.map((r) => ({ id: r.club.id, place: r.place.id, at: r.at })) });
    const [id, mode] = (FLAG ?? '').split(':');
    if (id === 'reset') {
      for (const c of CLUBS) {
        delete this.o.data.quests[qid(c)];
        const q = this.quests.get(c.id), i = q ? QUESTS.indexOf(q) : -1;
        if (i >= 0) QUESTS.splice(i, 1);
      }
      this.quests.clear();
      save(this.o.data, true);
      this.o.toast('Club progress reset', '🧹');
      return;
    }
    const c = CLUBS.find((x) => x.id === id);
    if (!c) { console.error(`[clubs] unknown ?club=${FLAG}. Known: ${CLUBS.map((x) => x.id).join(', ')}, reset`); return; }
    const rep = this.repOf(c);
    if (rep) this.o.waypoint.set(rep.at);
    if (mode === 'join') {
      if (!this.state(c)) this.start(c);
      for (let k = 0; k < 8 && !this.state(c)?.done; k++) this.o.quests.interact(qid(c));
    } else if (mode === 'trial' || mode === 'bug' || mode === 'stage') {
      if (!this.state(c)) this.start(c); // so passing it counts
      if (c.trial.type === 'stage') this.forcedShow = c.id;
      this.openTrial(c);
    } else if (mode === 'show' && c.trial.type === 'stage') this.forcedShow = c.id;
    else this.openCard(c);
  }
}
