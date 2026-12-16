/**
 * Clubs (D9). Reached as `systems.clubs`.
 *
 *  - **Club reps** stand by their club's building (Lab, CEP, SAC, OAT, LTs, Lotus Pond), each next to a standee with the
 *    club's icon and name. Walk up and press I (or tap the prompt) to open the club card: blurb, your progress, a
 *    directory of every club with 📍 waypoints, and your club badges.
 *  - **One quest line per club**, added to `QUESTS` when you start it (so the tracker, waypoint and markers just work):
 *      - tech: "find the bug" at the Lab Building (3 multiple-choice snippets, 2 right to pass), then back to the rep to join;
 *      - cultural: watch the club's show at the OAT/SAC (a `stay` step; dancers appear in front of the venue), then
 *        jump on stage (repeat a 5-cue sequence with four big buttons, or keys 1–4).
 *  - **Joining** finishes the quest (120 XP, ₹50) and gives a badge. Badges are read with `clubBadges()` (photo frames
 *    A4 and cosmetics B2 can import it) and announced with the `verse:club-joined` window event.
 *    Progress lives in the main save (`SaveData.quests['club-<id>']`), so there's no new storage.
 *
 * Draw calls: 3 (rep shirts, rep skin/hair/legs, merged standees with one canvas atlas), hidden when you're more than
 * 160 m from every rep and no show is on. Performers reuse the rep meshes.
 *
 * Debug `?club=<id>` opens that club's card when you enter campus. `?club=<id>:bug` opens the bug hunt,
 * `:stage` the on-stage game (with the show), `:show` just the show, `:join` joins straight away;
 * `?club=reset` forgets all club progress. Content: src/content/clubs.ts.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CLUBS, CLUB_TEXT, type BugQuestion, type ClubDef } from '../content/clubs';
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
  /** Give focus back to the canvas. */
  onClose: () => void;
}

const FLAG = new URLSearchParams(location.search).get('club');
const TALK_R = 3.2;
const SHOW_R = 70;
const VIS_R = 160;
const PERFORMERS = 5;
const PASS = 2;
const STAGE_LEN = 5;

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

// ---------------------------------------------------------------- standee atlas (5 × 2 cells of 204 × 300, plus a white strip)
const CW = 204, CH = 300, AW = 1024, AH = 640;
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
.club-dir li { padding: 8px 0; }
.club-dir .ico { font-size: 22px; width: 30px; text-align: center; flex: none; }
.club-dir li.on { background: rgba(240, 184, 74, 0.16); border-radius: 10px; }
.club-pin { min-width: 44px !important; min-height: 40px; }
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
@media (hover: none) { .club-keys, .club-card .sys-x kbd { display: none; } }
`;

// ---------------------------------------------------------------- the system
interface Rep { club: ClubDef; index: number; at: Vec2; face: number; place: Place }
interface Show { club: ClubDef; spot: Vec2; face: number }

export class Clubs {
  private reps: Rep[] = [];
  private shirts: THREE.InstancedMesh;
  private bodies: THREE.InstancedMesh;
  private standees: THREE.Mesh;
  private group = new THREE.Group();
  private root: HTMLDivElement;
  private view: 'off' | 'card' | 'bug' | 'stage' = 'off';
  private token = 0;
  private time = 0;
  private hour = 12;
  private greeted = new Set<string>();
  private nearRep: Rep | null = null;
  private show: Show | null = null;
  private forcedShow: string | null = null;
  private showLineT = 0;
  private flagDone = !FLAG;
  private quests = new Map<string, Quest>();
  private keyHandler: ((code: string) => void) | null = null;

  constructor(private o: ClubsOptions) {
    // ---- reps: spread along each home building's door edge
    const byHome = new Map<string, ClubDef[]>();
    for (const c of CLUBS) {
      const home = o.places.get(c.home) ? c.home : 'cep';
      byHome.set(home, [...(byHome.get(home) ?? []), c]);
    }
    for (const [home, list] of byHome) {
      const p = o.places.get(home);
      if (!p) continue;
      const out = this.outward(p);
      list.forEach((c, k) => {
        const off = (k - (list.length - 1) / 2) * 3.4;
        const at = o.places.freeNear([p.door[0] + out[0] * 1.2 - out[1] * off, p.door[1] + out[1] * 1.2 + out[0] * off], 6);
        this.reps.push({ club: c, index: CLUBS.indexOf(c), at, face: Math.atan2(out[0], out[1]), place: p });
      });
    }

    // ---- meshes (instances: reps, then performers)
    const { shirt, rest } = figure();
    const n = this.reps.length + PERFORMERS;
    this.shirts = new THREE.InstancedMesh(shirt, new THREE.MeshLambertMaterial({ vertexColors: true }), n);
    this.bodies = new THREE.InstancedMesh(rest, new THREE.MeshLambertMaterial({ vertexColors: true }), n);
    for (const m of [this.shirts, this.bodies]) { m.castShadow = true; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); }
    this.reps.forEach((r, i) => this.shirts.setColorAt(i, tmpC.set(r.club.color)));
    for (let i = this.reps.length; i < n; i++) this.shirts.setColorAt(i, tmpC.set('#ffffff'));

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
   * (race, shop) already owns the prompt.
   */
  update(dt: number, x: number, z: number, hour: number, questPrompt: string | undefined, busy: boolean): { label: string; act: () => void } | null {
    this.time += dt;
    this.hour = hour;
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

    // ---- the show (cultural trials)
    this.show = this.pickShow(x, z);
    if (this.show) {
      const c = this.show.club, st = this.state(c), venue = this.o.places.get(c.venue!);
      if (st && !st.done && st.step === 0 && venue && this.o.places.inside(venue, x, z) && (this.showLineT -= dt) <= 0) {
        this.showLineT = 6;
        this.o.toast(`Crowd: “${pick(c.show ?? [])}”`, c.icon);
      }
    }

    this.group.visible = vis < VIS_R || !!this.show;
    if (this.group.visible) this.place(dt, x, z);

    // ---- prompt
    const qc = clubOf(questPrompt);
    if (qc) return this.stepAction(qc);
    if (!busy && near) {
      const c = near.club;
      const st = this.state(c);
      if (st && !st.done && c.kind === 'tech' && st.step === 1 && c.home === near.place.id) return this.stepAction(c);
      return { label: CLUB_TEXT.talk(c), act: () => this.openCard(c) };
    }
    return null;
  }

  // ------------------------------------------------------------------ quests
  private state(c: ClubDef) { return this.o.data.quests[qid(c)] ?? null; }
  private venueName(c: ClubDef) { const p = c.venue ? this.o.places.get(c.venue) : null; return p ? shortName(p) : 'OAT'; }

  private register(c: ClubDef) {
    if (this.quests.has(c.id)) return;
    const venue = c.venue && this.o.places.get(c.venue) ? c.venue : 'oat';
    const home = this.o.places.get(c.home) ? c.home : 'cep';
    const q = {
      id: qid(c),
      text: { title: c.name, blurb: CLUB_TEXT.quest.blurb(c), steps: c.kind === 'tech' ? CLUB_TEXT.quest.tech(c) : CLUB_TEXT.quest.cultural(c, this.venueName(c)) },
      reward: { xp: 120, rupees: 50 },
      steps: c.kind === 'tech'
        ? [{ kind: 'interact' as const, targets: () => ['lab'] }, { kind: 'interact' as const, targets: () => [home] }]
        : [{ kind: 'stay' as const, targets: () => [venue], secs: 20 }, { kind: 'interact' as const, targets: () => [venue] }],
    } as Quest;
    this.quests.set(c.id, q);
    if (!QUESTS.some((x) => x.id === q.id)) QUESTS.push(q);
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
  private stepAction(c: ClubDef): { label: string; act: () => void } | null {
    const st = this.state(c);
    if (!st || st.done) return null;
    if (c.kind === 'tech') return st.step === 0
      ? { label: CLUB_TEXT.bugPrompt(c), act: () => this.openBug(c) }
      : { label: CLUB_TEXT.joinPrompt(c), act: () => this.advance(c, 1) };
    return st.step === 1 ? { label: CLUB_TEXT.stagePrompt(c), act: () => this.openStage(c) } : null;
  }

  /** Complete `step` of the club's quest (if that's where it is). Quests gives the XP, the reward and `questDone`. */
  private advance(c: ClubDef, step: number) {
    const st = this.state(c);
    if (!st || st.done || st.step !== step) return;
    this.o.quests.interact(qid(c));
    if (!this.state(c)?.done) this.o.toast(c.kind === 'tech' ? CLUB_TEXT.step.techJoin : CLUB_TEXT.step.stage(this.venueName(c)), c.icon);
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
      if (c.kind !== 'cultural') continue;
      const st = this.state(c);
      const live = this.forcedShow === c.id || (this.view === 'stage' && this.stageClub === c) || (!!st && !st.done);
      if (!live) continue;
      const v = this.o.places.get(c.venue ?? 'oat') ?? this.o.places.get('oat');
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
    const base = this.reps.length, sh = this.show;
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
      const style = sh.club.id;
      const hop = style === 'dance' ? Math.abs(Math.sin(beat * 1.5)) * 0.35 : Math.abs(Math.sin(beat)) * 0.08;
      const spin = style === 'dance' && k % 2 === 0 ? (t * 3 + k) % (Math.PI * 2) : Math.sin(beat) * 0.35;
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

  openCard(c: ClubDef) {
    this.token++;
    this.view = 'card';
    this.keyHandler = null;
    const st = this.state(c);
    const freeRoam = this.o.data.freeRoam || !!FLAG;
    const steps = c.kind === 'tech' ? CLUB_TEXT.quest.tech(c) : CLUB_TEXT.quest.cultural(c, this.venueName(c));
    let body = '';
    if (st?.done) body = `<button class="club-main ghost" disabled>${CLUB_TEXT.member} · ${esc(c.badge)}</button>`;
    else if (st) {
      body = `<ol class="club-steps">${steps.map((s, k) => `<li class="${k < st.step ? 'done' : k === st.step ? 'now' : ''}">${k < st.step ? '✓' : k === st.step ? '▶' : '·'} ${esc(s)}</li>`).join('')}</ol>`;
      const action = this.nearRep?.club === c ? this.stepAction(c) : null;
      body += action ? `<button class="club-main" data-a="step">${esc(action.label)}</button>` : `<button class="club-main" data-a="where">📍 Show me where</button>`;
    } else {
      body = `<ol class="club-steps">${steps.map((s) => `<li>· ${esc(s)}</li>`).join('')}</ol>
        <button class="club-main" data-a="start" ${freeRoam ? '' : 'disabled'}>${CLUB_TEXT.start[c.kind]}</button>
        ${freeRoam ? '' : `<p class="club-note">${esc(CLUB_TEXT.orientation)}</p>`}`;
    }
    const badges = this.badges();
    const dir = CLUBS.map((d) => {
      const s = this.state(d);
      const where = this.repOf(d) ? shortName(this.repOf(d)!.place) : '';
      const status = s?.done ? '✅ Member' : s ? '▶ In progress' : '';
      return `<li class="${d === c ? 'on' : ''}"><span class="ico">${d.icon}</span><div><strong>${esc(d.name)}</strong><span>${d.kind === 'tech' ? 'Tech' : 'Cultural'} · ${esc(where)}${status ? ` · ${status}` : ''}</span></div>
        <button class="club-pin" data-pin="${d.id}" aria-label="Waypoint to ${esc(d.name)}">📍</button></li>`;
    }).join('');
    this.mount(`<div class="sys-card wide club-card">${this.header(c, CLUB_TEXT.kind[c.kind], pick(c.greet))}
      <p class="club-blurb">${esc(c.blurb)}</p>${body}
      <small class="club-sec">${CLUB_TEXT.badges}</small>
      <div class="club-badges">${badges.length ? badges.map((b) => `<span class="club-badge" style="background:${b.color}">${b.icon} ${esc(b.badge)}</span>`).join('') : `<span class="club-note">${esc(CLUB_TEXT.noBadges)}</span>`}</div>
      <small class="club-sec">${CLUB_TEXT.directory}</small><ul class="sys-quests club-dir">${dir}</ul></div>`);
    const r = this.root;
    r.querySelector('[data-a=start]')?.addEventListener('click', () => { this.start(c); this.openCard(c); });
    r.querySelector('[data-a=where]')?.addEventListener('click', () => { this.o.quests.track(qid(c)); this.o.bus.emit('questStep', { id: qid(c), step: st?.step ?? 0 }); this.close(); });
    r.querySelector('[data-a=step]')?.addEventListener('click', () => { const a = this.stepAction(c); if (a) a.act(); });
    r.querySelectorAll<HTMLButtonElement>('[data-pin]').forEach((b) => b.addEventListener('click', () => {
      const d = CLUBS.find((x) => x.id === b.dataset.pin)!, rep = this.repOf(d);
      if (!rep) return;
      this.o.waypoint.set(rep.at);
      this.o.toast(CLUB_TEXT.waypoint(d), '📍');
      this.close();
    }));
  }

  private repOf(c: ClubDef) { return this.reps.find((r) => r.club === c) ?? null; }

  // ---- tech trial: find the bug
  openBug(c: ClubDef) {
    const pool = [...(c.bugs ?? [])];
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    const qs = pool.slice(0, 3);
    if (!qs.length) return;
    this.token++;
    this.view = 'bug';
    let i = 0, right = 0;
    const T = CLUB_TEXT.bug;
    const render = () => {
      if (i >= qs.length) {
        const pass = right >= PASS;
        this.keyHandler = (code) => { if (code === 'Enter' || code === 'Space') (this.root.querySelector('.club-main') as HTMLButtonElement | null)?.click(); };
        this.mount(`<div class="sys-card club-card">${this.header(c, T.title)}
          <div class="club-dots">${qs.map((_, k) => `<i class="${k < right ? 'ok' : ''}"></i>`).join('')}</div>
          <p class="club-ask" style="text-align:center">${esc(pass ? T.pass(right, qs.length) : T.fail(right, qs.length))}</p>
          <button class="club-main">${pass ? T.done : T.retry}</button></div>`);
        this.root.querySelector('.club-main')!.addEventListener('click', () => {
          if (!pass) { this.openBug(c); return; }
          this.close();
          this.advance(c, 0);
        });
        return;
      }
      const q: BugQuestion = qs[i];
      this.mount(`<div class="sys-card club-card">${this.header(c, `${T.title} · ${T.progress(i + 1, qs.length)}`)}
        <pre class="club-code"><span class="lang">${esc(q.lang)}</span>${esc(q.code)}</pre>
        <p class="club-ask">${esc(q.ask)}</p>
        <div class="club-opts">${q.options.map((o, k) => `<button class="club-opt" data-k="${k}"><span class="club-keys">${k + 1}. </span>${esc(o)}</button>`).join('')}</div>
        <p class="club-why" hidden></p><button class="club-main" hidden>${T.next}</button></div>`);
      const opts = [...this.root.querySelectorAll<HTMLButtonElement>('.club-opt')];
      const next = this.root.querySelector<HTMLButtonElement>('.club-main')!;
      const choose = (k: number) => {
        if (opts[0].disabled) return;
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

  // ---- cultural trial: on stage (repeat the cues)
  private stageClub: ClubDef | null = null;
  openStage(c: ClubDef) {
    const cues = c.cues;
    if (!cues) return;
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
      say(`<span>${esc(T.pass)}<small>“${esc(pick(c.show ?? ['Encore!']))}”</small></span>`);
      if (!(await wait(1600))) return;
      this.close();
      this.advance(c, 1);
    };
    pads.forEach((p, k) => p.addEventListener('click', () => void hit(k)));
    this.keyHandler = (code) => { const d = /^(Digit|Numpad)([1-4])$/.exec(code); if (d) void hit(Number(d[2]) - 1); };
    void demo();
  }

  // ------------------------------------------------------------------ ?club=
  private debug() {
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
      for (let k = 0; k < 3 && !this.state(c)?.done; k++) {
        const st = this.state(c)!;
        if (c.kind === 'cultural' && st.step === 0) { st.step = 1; save(this.o.data); } else this.o.quests.interact(qid(c));
      }
    } else if (mode === 'bug' && c.kind === 'tech') this.openBug(c);
    else if (mode === 'stage' && c.kind === 'cultural') { this.forcedShow = c.id; this.openStage(c); }
    else if (mode === 'show' && c.kind === 'cultural') this.forcedShow = c.id;
    else this.openCard(c);
  }
}
