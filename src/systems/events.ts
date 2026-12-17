/**
 * Events engine (D1). The player picks which festival is live from the 🎉 Events panel (saved in
 * localStorage; dates no longer start anything, owner's call 2026-12-16). While one is live it:
 *  - shows the HUD banner ("🎉 Synapse live at OAT"); tapping it sets a waypoint,
 *  - marks the event on the minimap (and a light beacon in the world),
 *  - pulls part of the student crowd there through `People.setCrowd`,
 *  - lazy-loads the event's stage module from `src/events/<id>.ts` (D2–D8), or puts up simple bunting if there is none,
 *  - gives a toast and some XP the first time you turn up each day.
 *
 * Event modules export `build(ctx: EventContext): EventStage | Promise<EventStage>`. They are only fetched while
 * their event is live. Debug: `?event=<id>` overrides the player's pick (`?event=none` turns them all off).
 * Content lives in src/content/events.ts (its dates are kept for notice boards only).
 */
import * as THREE from 'three';
import { EVENTS, EVENT_TEXT, type DateRange, type EventDef } from '../content/events';
import { pick } from '../content/lines';
import type { Ring, Vec2 } from '../world/geo';
import type { Waypoint } from '../ui/waypoint';
import { EventBanner } from '../ui/eventBanner';
import type { Bus } from './bus';
import type { Place, Places } from './places';
import type { Career } from './progress';
import { istDay } from './save';

/** What `People.setCrowd` takes. `area` is where the crowd stands; `share` is the fraction of student plans sent there. */
export interface CrowdTarget { name: string; at: Vec2; area: Ring | null; share: number }
export interface CrowdHost { setCrowd(c: CrowdTarget | null): void }

/** Handed to an event module's `build`. */
export interface EventContext {
  def: EventDef;
  place: Place;
  places: Places;
  /** The events group (not the real scene): hidden as a whole while a minigame runs. */
  scene: THREE.Object3D;
  /** Where the crowd gathers. A module can move it, for example in front of its stage. */
  spot: Vec2;
  setCrowd(at: Vec2, radius: number, share?: number): void;
  toast(text: string, icon?: string): void;
  career: Career;
  bus: Bus;
  /** IST hour (respects ?hour=), and 0 (day) … 1 (night). */
  hour(): number;
  night(): number;
}
export interface EventStage {
  update?(dt: number, time: number, player: { x: number; z: number }): void;
  dispose(): void;
}
export interface EventModule { build(ctx: EventContext): EventStage | Promise<EventStage> }

export interface EventsOptions {
  scene: THREE.Scene;
  places: Places;
  career: Career;
  bus: Bus;
  hud: HTMLElement;
  waypoint: Waypoint;
  toast: (text: string, icon?: string) => void;
}

// Vite splits each src/events/*.ts into its own chunk; nothing is fetched until an event goes live.
const MODULES = import.meta.glob<EventModule>('../events/*.ts');
const ATTENDED_KEY = 'daiict-verse:events-attended';
const CHOSEN_KEY = 'daiict-verse:event';
const CHECK_S = 5;
const params = new URLSearchParams(location.search);
const FORCE = params.get('event');
const FAKE_DATE = params.get('date');

const shiftDay = (day: string, by: number) => new Date(Date.parse(`${day}T00:00:00Z`) + by * 864e5).toISOString().slice(0, 10);

function inRange(day: string, r: DateRange): boolean {
  if (r.from.length > 5) return day >= r.from && day <= r.to;
  const md = day.slice(5);
  return r.from <= r.to ? md >= r.from && md <= r.to : md >= r.from || md <= r.to; // e.g. 12-30 … 01-02
}
const onDay = (def: EventDef, day: string) => def.dates.some((r) => inRange(day, r));

/** Live now? Windows past 24 h belong to the previous date (Navratri 20:00–01:00). */
export function isLive(def: EventDef, day: string, hour: number): boolean {
  const w = def.window;
  if (!w) return onDay(def, day);
  if (onDay(def, day) && hour >= w[0] && hour < Math.min(w[1], 24)) return true;
  return w[1] > 24 && hour < w[1] - 24 && onDay(def, shiftDay(day, -1));
}

const fmtHour = (h: number) => `${String(Math.floor(h) % 24).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;

function circle(at: Vec2, r: number, n = 16): Ring {
  const out: Ring = [];
  for (let i = 0; i < n; i++) out.push([at[0] + Math.cos((i / n) * Math.PI * 2) * r, at[1] + Math.sin((i / n) * Math.PI * 2) * r]);
  return out;
}

export class Events {
  /** The live event, or null. */
  active: EventDef | null = null;
  /** Today's next event that hasn't opened yet (banner shows "from 18:00"). */
  upcoming: EventDef | null = null;
  private people: CrowdHost | null = null;
  private extra = new Map<string, DateRange[]>();
  private banner: EventBanner;
  private checkT = 0;
  private hour = 12;
  private time = 0;
  private stage: EventStage | null = null;
  private loadToken = 0;
  private spot: Vec2 = [0, 0];
  private place: Place | null = null;
  private crowdR = 10;
  private crowdShare = 0;
  private beacon: THREE.Mesh;
  /** Everything events build hangs here, so a minigame can hide it all in one go (a fixed scene). */
  readonly root = new THREE.Group();
  private chatter = '';
  private chatterT = 0;
  private wasNear = false;
  private minimap = document.getElementById('minimap') as HTMLCanvasElement | null;
  private listeners: ((e: EventDef | null) => void)[] = [];
  /** The festival the player picked in the Events panel (null: none). */
  private chosen: string | null = localStorage.getItem(CHOSEN_KEY);

  constructor(private o: EventsOptions) {
    this.banner = new EventBanner(o.hud, () => this.guide());
    this.beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 1, 16, 1, true).translate(0, 0.5, 0),
      new THREE.MeshBasicMaterial({ color: '#ff5fa2', transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide, fog: false }),
    );
    this.beacon.name = 'event-beacon';
    this.beacon.visible = false;
    this.beacon.renderOrder = 2;
    this.root.name = 'events';
    o.scene.add(this.root);
    this.root.add(this.beacon);
    if (FORCE && FORCE !== 'none' && !EVENTS.some((e) => e.id === FORCE)) console.error(`[events] unknown ?event=${FORCE}. Known: ${EVENTS.map((e) => e.id).join(', ')}`);
  }

  /** Extra date ranges for an event (the F2 calendar feeds real dates in here). */
  addDates(id: string, ranges: DateRange[]) {
    this.extra.set(id, [...(this.extra.get(id) ?? []), ...ranges]);
    this.checkT = 0;
  }

  /** Called with the new live event (or null) whenever it changes. */
  onChange(fn: (e: EventDef | null) => void) { this.listeners.push(fn); }

  /** Photo-mode stickers for the live event (A4). */
  stickers(): string[] { return this.active?.stickers ?? []; }

  /** All events with their merged dates, for notice boards. */
  all(): EventDef[] { return EVENTS.map((e) => this.withExtra(e)); }

  private withExtra(e: EventDef): EventDef {
    const x = this.extra.get(e.id);
    return x ? { ...e, dates: [...e.dates, ...x] } : e;
  }

  private today() { return FAKE_DATE && /^\d{4}-\d{2}-\d{2}$/.test(FAKE_DATE) ? FAKE_DATE : istDay(); }

  update(dt: number, x: number, z: number, hour: number) {
    this.time += dt;
    this.hour = hour;
    if ((this.checkT -= dt) <= 0) { this.checkT = CHECK_S; this.schedule(); }
    const e = this.active;
    if (!e) {
      const u = this.upcoming;
      const p = u && this.o.places.get(u.place);
      this.banner.set(u && u.window ? {
        live: false, icon: u.icon, color: u.color, title: u.name, sub: u.blurb,
        rest: EVENT_TEXT.soon(u.placeName ?? p?.name ?? u.place, fmtHour(u.window[0])), short: EVENT_TEXT.soonShort(fmtHour(u.window[0])),
      } : null);
      return;
    }
    if ((this.chatterT -= dt) <= 0) { this.chatterT = 8; this.chatter = `“${pick(e.lines)}”`; }
    this.banner.set({ live: true, icon: e.icon, color: e.color, title: e.name, rest: EVENT_TEXT.live(this.where(e)), short: EVENT_TEXT.liveShort(this.where(e)), sub: this.chatter });

    const pulse = 1 + Math.sin(this.time * 2.4) * 0.08;
    this.beacon.position.set(this.spot[0], 0, this.spot[1]);
    this.beacon.scale.set(1.6 * pulse, 60, 1.6 * pulse);
    this.stage?.update?.(dt, this.time, { x, z });

    const near = Math.hypot(x - this.spot[0], z - this.spot[1]) < this.crowdR + 6 || (!!this.place && this.o.places.inside(this.place, x, z));
    if (near && !this.wasNear) this.arrive(e);
    this.wasNear = near;
    this.drawMinimap(x, z);
  }

  private where(e: EventDef) { return e.placeName ?? this.place?.name ?? e.place; }

  private schedule() {
    const id = FORCE ? (FORCE === 'none' ? null : FORCE) : this.chosen;
    const live = id ? EVENTS.find((e) => e.id === id) ?? null : null;
    this.upcoming = null;
    if (live?.id !== this.active?.id) this.start(live ? this.withExtra(live) : null);
  }

  /** Start a festival (or stop with null). Called from the Events panel; remembered across visits. */
  choose(id: string | null) {
    this.chosen = id;
    if (id) localStorage.setItem(CHOSEN_KEY, id); else localStorage.removeItem(CHOSEN_KEY);
    this.schedule();
    this.checkT = CHECK_S;
    if (id && this.active) this.guide();
  }

  private start(e: EventDef | null) {
    this.stop();
    this.active = e;
    for (const fn of this.listeners) fn(e);
    if (!e) return;
    const place = this.o.places.get(e.place) ?? null;
    if (!place) console.warn(`[events] ${e.id}: unknown place "${e.place}"`);
    this.place = place;
    // Buildings: gather outside the door. Open areas (the Ground): the middle of it.
    // (Places gives areas a 3 m radius and buildings a 6 m one.)
    this.spot = !place ? [0, 0] : place.ring && place.radius <= 3 ? this.o.places.freeNear(place.center, 20) : place.door;
    this.setCrowd(this.spot, e.crowd.radius, e.crowd.share);
    this.beacon.visible = !!place;
    this.chatterT = 0;
    this.wasNear = false;
    if (!place) return;
    const token = ++this.loadToken;
    const ctx = this.context(e, place);
    const loader = MODULES[`../events/${e.id}.ts`];
    const ready = (s: EventStage) => { if (token === this.loadToken) this.stage = s; else s.dispose(); };
    if (loader) loader().then((m) => m.build(ctx)).then(ready).catch((err) => { console.error(`[events] ${e.id} failed to load`, err); if (token === this.loadToken) ready(bunting(ctx)); });
    else ready(bunting(ctx));
  }

  private stop() {
    this.loadToken++;
    this.stage?.dispose();
    this.stage = null;
    this.beacon.visible = false;
    this.place = null;
    if (this.active) this.people?.setCrowd(null);
    this.active = null;
  }

  private setCrowd(at: Vec2, radius: number, share = this.crowdShare) {
    this.spot = at;
    this.crowdR = radius;
    this.crowdShare = share;
    this.people?.setCrowd({ name: this.active?.name ?? 'Event', at, area: circle(at, radius), share });
  }

  private context(def: EventDef, place: Place): EventContext {
    const self = this;
    return {
      def, place, places: this.o.places, scene: this.root, career: this.o.career, bus: this.o.bus,
      get spot() { return self.spot; },
      setCrowd: (at, r, share) => { if (this.active === def) this.setCrowd(at, r, share); },
      toast: (t, icon) => this.o.toast(t, icon ?? def.icon),
      hour: () => this.hour,
      night: () => THREE.MathUtils.clamp(this.hour < 12 ? (6.75 - this.hour) / 1.5 : (this.hour - 18.25) / 1.5, 0, 1),
    };
  }

  /** People is created in main.ts after Systems, so the crowd is (re)applied when it's attached. */
  attach(people: CrowdHost) {
    this.people = people;
    if (this.active) this.setCrowd(this.spot, this.crowdR, this.crowdShare);
  }

  private guide() {
    const e = this.active ?? this.upcoming;
    if (!e) return;
    const p = this.o.places.get(e.place);
    if (!p) return;
    this.o.waypoint.set(this.active ? this.spot : p.door);
    this.o.toast(EVENT_TEXT.waypoint(e, e.placeName ?? p.name), '📍');
  }

  private arrive(e: EventDef) {
    this.o.toast(`${EVENT_TEXT.arrive(e)} ${pick(e.lines)}`, e.icon);
    let seen: Record<string, string> = {};
    try { seen = JSON.parse(localStorage.getItem(ATTENDED_KEY) || '{}') ?? {}; } catch { /* corrupt: start over */ }
    const day = this.today();
    if (seen[e.id] === day) return;
    seen[e.id] = day;
    localStorage.setItem(ATTENDED_KEY, JSON.stringify(seen));
    this.o.career.addXp(30, e.name);
  }

  /** Overlay on the minimap card, which main.ts redraws just before Systems.update. Uses the minimap's ~340 m scale. */
  private drawMinimap(px: number, pz: number) {
    const c = this.minimap, e = this.active;
    if (!c || !e || !this.place || !c.offsetParent) return;
    const ctx = c.getContext('2d')!;
    const w = c.width, h = c.height, zoom = w / 340, u = w / 240;
    const cx = w / 2, cy = h / 2;
    let x = cx + (this.spot[0] - px) * zoom, y = cy + (this.spot[1] - pz) * zoom;
    const m = 13 * u, inside = Math.abs(x - cx) < cx - m && Math.abs(y - cy) < cy - m;
    if (!inside) {
      const a = Math.atan2(y - cy, x - cx);
      const t = Math.min((cx - m) / Math.abs(Math.cos(a) || 1e-6), (cy - m) / Math.abs(Math.sin(a) || 1e-6));
      x = cx + Math.cos(a) * t; y = cy + Math.sin(a) * t;
    }
    ctx.save();
    if (inside) {
      ctx.beginPath();
      ctx.arc(x, y, (this.crowdR * zoom) * (1 + Math.sin(this.time * 3) * 0.1), 0, Math.PI * 2);
      ctx.fillStyle = e.color + '40';
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(x, y, 10 * u, 0, Math.PI * 2);
    ctx.fillStyle = e.color;
    ctx.fill();
    ctx.lineWidth = 2 * u;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    ctx.font = `${Math.round(12 * u)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(e.icon, x, y + u);
    ctx.restore();
  }
}

/** Default stage for events without a module yet: a ring of poles with coloured pennant strings. 2 draw calls. */
function bunting(ctx: EventContext): EventStage {
  const POLES = 10, FLAGS = 7;
  const r = Math.max(6, ctx.def.crowd.radius * 0.9);
  const [sx, sz] = ctx.spot;
  const ring: Vec2[] = [];
  for (let i = 0; i < POLES; i++) {
    const a = (i / POLES) * Math.PI * 2;
    const p = ctx.places.freeNear([sx + Math.cos(a) * r, sz + Math.sin(a) * r], 4);
    ring.push(p);
  }
  const group = new THREE.Group();
  group.name = `event-${ctx.def.id}`;
  const poleMat = new THREE.MeshLambertMaterial({ color: '#7a5a3a' });
  const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.09, 4.2, 6).translate(0, 2.1, 0), poleMat, POLES);
  const flagGeo = new THREE.BufferGeometry();
  flagGeo.setAttribute('position', new THREE.Float32BufferAttribute([-0.22, 0, 0, 0.22, 0, 0, 0, -0.45, 0], 3));
  flagGeo.computeVertexNormals();
  const flagMat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, emissive: '#331122' });
  const flags = new THREE.InstancedMesh(flagGeo, flagMat, POLES * FLAGS);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
  const palette = [ctx.def.color, '#f6c445', '#2f9e8f', '#f4efe4', '#e8590c'];
  ring.forEach(([x, z], i) => poles.setMatrixAt(i, m.makeTranslation(x, 0, z)));
  let k = 0;
  for (let i = 0; i < POLES; i++) {
    const a = ring[i], b = ring[(i + 1) % POLES];
    const yaw = Math.atan2(b[0] - a[0], b[1] - a[1]) + Math.PI / 2;
    q.setFromAxisAngle(up, yaw);
    for (let f = 0; f < FLAGS; f++) {
      const t = (f + 0.5) / FLAGS, sag = Math.sin(t * Math.PI) * 0.6;
      m.compose(new THREE.Vector3(a[0] + (b[0] - a[0]) * t, 4.1 - sag, a[1] + (b[1] - a[1]) * t), q, new THREE.Vector3(1, 1, 1));
      flags.setMatrixAt(k, m);
      flags.setColorAt(k++, col.set(palette[(i + f) % palette.length]));
    }
  }
  poles.castShadow = true;
  group.add(poles, flags);
  ctx.scene.add(group);
  return {
    update() { flagMat.emissive.set(ctx.night() > 0.5 ? '#664455' : '#331122'); },
    dispose() {
      ctx.scene.remove(group);
      poles.geometry.dispose(); flagGeo.dispose(); poleMat.dispose(); flagMat.dispose();
      poles.dispose(); flags.dispose();
    },
  };
}
