/**
 * Campus soundscape controller (feature A3, audio-ambience).
 *
 * - Footsteps by surface (pavers, asphalt, grass, parking gravel, wet when it rains), paced by speed.
 * - Cycle bell / scooter horn on `Space`, plus a 🔔 button in the ride buttons on phones.
 * - Ride sounds (sfx.ts ride()): cycle tyre roll by surface, chain whirr, freewheel ticks, brake squeal;
 *   scooter starter, putt-putt engine that revs with speed and throttle; wind at speed.
 * - Birds, koels and peacock calls near the woods and gardens by day; crickets at night.
 * - The electric class bell at each period change of the NPC bell schedule (people.ts), louder near LTs, CEP and Labs.
 * - Canteen chatter near the Cafeteria, NesCafe, OAT and shops, loudest at meal times.
 * - Rain hiss and thunder from weather.ts.
 * - Master mute + volume in the ⚙️ settings sheet (saved); the ambience ducks while the radio plays.
 *
 * Cost: the synth (sfx.ts) is only imported after the first tap or key press. Muted or hidden tab →
 * the AudioContext is suspended and update() returns after a couple of comparisons. Audible: one
 * surface lookup per footstep (cached per 2 m cell) and layer targets 4× a second, well under 0.1 ms/frame.
 * No draw calls.
 *
 * Debug: `?audio=1` shows a live meter of every layer; `?audio=bell` also rings the class bell once
 * audio unlocks; `?audio=mute` starts muted. Fires `window` CustomEvent `verse:cycle-bell` (detail
 * `{ x, z }`) on each ring, and `verse:volume` (`{ volume, muted }`) when the settings change, for other modules.
 */
import type { Campus, Path, Area } from '../world/types';
import type { Places, Place } from '../systems/places';
import type { Shop } from '../systems/shops';
import type { Input } from '../player/input';
import type { Weather } from '../world/weather';
import { distToPolyline, pointInRing } from '../world/geo';
import type { Sfx, Surface } from './sfx';

export interface AmbiencePlayer { x: number; z: number; speed: number; vehicle: 'foot' | 'cycle' | 'scooter' }
export interface AmbienceOptions { campus: Campus; places: Places; shops: Shop[]; input: Input; weather: Weather }

const KEY = 'daiict-verse:audio';
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
/** IST hours when the class bell rings: the period changes in the NPC bell schedule (src/npc/people.ts PERIODS). */
const BELLS = [8, 9, 10, 11, 12, 14, 15, 16, 17];
const ACADEMIC = ['lt1', 'lt2', 'lt3', 'cep', 'lab'];
const FOOD = ['cafeteria', 'nescafe', 'oat'];
/** Meal-time crowd factor by IST hour (chatter is loudest at breakfast, lunch and dinner). */
const mealFactor = (h: number) => (h >= 7.5 && h < 9.5) || (h >= 12 && h < 14.5) || (h >= 19 && h < 21.5) ? 1 : h >= 6.5 && h < 23 ? 0.5 : 0.15;
const ROAD_KINDS = new Set(['service', 'tertiary', 'residential', 'primary', 'secondary', 'unclassified']);

export class Ambience {
  private sfx: Sfx | null = null;
  private loading = false;
  private volume: number;
  private muted: boolean;
  private debug: HTMLElement | null = null;
  private bellBtn: HTMLButtonElement | null = null;
  private stepAcc = 0;
  private lastSpeed = 0;
  private accel = 0;
  private envT = 0;
  private birdIn = 3;
  private peacockIn = 12;
  private lastHour = -1;
  private bellWanted: boolean;
  private shownVehicle = '';
  private surfaceCache = new Map<number, Surface>();
  private surface: Surface = 'grass';
  private paths: (Path & { box: [number, number, number, number] })[];
  private green: Area[];
  private parking: Area[];
  private food: Place[];
  private academic: Place[];
  private levels = { birds: 0, crickets: 0, chatter: 0, rain: 0, wind: 0, duck: 1, bell: 0 };
  private wet = false;
  private pos = { x: 0, z: 0 };

  constructor(private o: AmbienceOptions) {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}') as { volume?: number; muted?: boolean };
    const flag = new URLSearchParams(location.search).get('audio');
    this.volume = saved.volume ?? 0.1;
    this.muted = flag === 'mute' ? true : saved.muted ?? false;
    this.bellWanted = flag === 'bell';

    // Pre-pass the map once: path bounding boxes make the per-step surface lookup cheap.
    this.paths = o.campus.paths.map((p) => {
      const pad = p.width / 2 + 1;
      let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
      for (const [x, z] of p.points) { a = Math.min(a, x - pad); b = Math.min(b, z - pad); c = Math.max(c, x + pad); d = Math.max(d, z + pad); }
      return { ...p, box: [a, b, c, d] as [number, number, number, number] };
    });
    this.green = o.campus.areas.filter((a) => a.kind === 'wood' || a.kind === 'garden' || a.kind === 'pitch');
    this.parking = o.campus.areas.filter((a) => a.kind === 'parking');
    const pick = (ids: string[]) => ids.map((id) => o.places.get(id)).filter((p): p is Place => !!p);
    this.food = [...pick(FOOD), ...o.shops.map((s) => s.place)];
    this.academic = pick(ACADEMIC);

    // Audio may only start after a gesture; the entry form's "Enter" tap is usually the first one.
    const unlock = () => { void this.start(); };
    for (const ev of ['pointerdown', 'keydown', 'touchend']) addEventListener(ev, unlock, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => this.applyRunning());
    addEventListener('verse:thunder', () => { if (this.sfx && !this.muted) this.sfx.thunder(0.6 + Math.random() * 0.4); });

    this.mountSettings();
    this.mountBellButton();
    if (flag === '1' || flag === 'bell') this.debug = Object.assign(document.body.appendChild(document.createElement('pre')), { className: 'amb-debug' });
    if (this.debug) Object.assign(this.debug.style, {
      position: 'fixed', left: '8px', top: '64px', zIndex: '50', margin: '0', padding: '8px 10px', borderRadius: '10px',
      font: '11px/1.45 ui-monospace, monospace', color: '#fff', background: 'rgba(20,16,12,.72)', pointerEvents: 'none',
    });
  }

  private async start() {
    if (this.sfx || this.loading || this.muted) return;
    this.loading = true;
    try {
      const { Sfx } = await import('./sfx');
      this.sfx = new Sfx();
      this.sfx.setVolume(this.volume);
      this.applyRunning();
      if (this.bellWanted) { this.bellWanted = false; this.sfx.classBell(1); this.levels.bell = 3; }
    } catch (e) {
      console.warn('[audio] unavailable', e); // no Web Audio: the game stays silent
    } finally { this.loading = false; }
  }

  /** Suspend the context when muted or the tab is hidden, so audio costs nothing. */
  private applyRunning() {
    const ctx = this.sfx?.ctx;
    if (!ctx) return;
    if (this.muted || document.hidden) void ctx.suspend();
    else void ctx.resume();
  }

  setVolume(v: number, muted: boolean) {
    this.volume = v;
    this.muted = muted;
    localStorage.setItem(KEY, JSON.stringify({ volume: v, muted }));
    dispatchEvent(new CustomEvent('verse:volume', { detail: { volume: v, muted } }));
    if (!muted && !this.sfx) void this.start();
    this.sfx?.setVolume(v);
    this.applyRunning();
  }

  /** Call every frame. `sky` is main.ts's skyState; `playing` is false on the welcome screen. */
  update(dt: number, p: AmbiencePlayer, sky: { daylight: number; hour: number }, playing: boolean) {
    const spaceRingKey = p.vehicle !== 'foot' && this.o.input.tapped('Space');
    if (playing && p.vehicle !== this.shownVehicle) {
      this.shownVehicle = p.vehicle;
      if (this.bellBtn) {
        this.bellBtn.hidden = p.vehicle === 'foot';
        this.bellBtn.textContent = p.vehicle === 'scooter' ? '📯' : '🔔';
      }
    }
    if (playing && spaceRingKey) this.ring(p);
    this.pos.x = p.x; this.pos.z = p.z;

    // Class bell: works off the IST hour even while muted, so the first audible one isn't a stale replay.
    const h = sky.hour;
    if (this.lastHour >= 0 && h !== this.lastHour) {
      for (const b of BELLS) if (this.lastHour < b && h >= b && h - this.lastHour < 1) this.classBell(p);
    }
    this.lastHour = h;
    if (this.levels.bell > 0) this.levels.bell -= dt;

    const s = this.sfx;
    if (!s || this.muted || document.hidden) {
      if (this.debug) { if ((this.envT -= dt) <= 0) { this.envT = 0.25; this.updateEnvironment(p, sky, playing); } this.renderDebug(); }
      return;
    }

    // Riding: tyre roll, freewheel, engine. Smoothed acceleration tells pedalling/throttle from coasting/braking.
    const a = dt > 0 ? (p.speed - this.lastSpeed) / dt : 0;
    this.lastSpeed = p.speed;
    this.accel += (clamp(a, -15, 15) - this.accel) * Math.min(1, dt * 6);
    s.ride({ vehicle: playing ? p.vehicle : 'foot', speed: p.speed, accel: this.accel, surface: p.vehicle === 'foot' ? this.surface : this.surfaceAt(p.x, p.z) });

    // Footsteps: one per stride; strides get longer when running.
    if (playing && p.vehicle === 'foot' && p.speed > 0.4) {
      const stride = p.speed > 4 ? 1.15 : 0.72;
      this.stepAcc += (p.speed * dt) / stride;
      if (this.stepAcc >= 1) {
        this.stepAcc -= 1;
        s.step(this.surfaceAt(p.x, p.z), Math.min(1, p.speed / 7));
      }
    } else this.stepAcc = 0.6; // first step lands soon after you start walking

    if ((this.envT -= dt) <= 0) { this.envT = 0.25; this.updateEnvironment(p, sky, playing); }
    s.tick(this.levels.chatter > 0.02);

    // Birds and peacocks are one-shots spaced by how "birdy" this spot is.
    if (this.levels.birds > 0.05) {
      if ((this.birdIn -= dt) <= 0) {
        this.birdIn = (1.5 + Math.random() * 5) / this.levels.birds;
        if (sky.hour < 10 && Math.random() < 0.25) s.koel(this.levels.birds); else s.birdChirp(this.levels.birds);
      }
      if ((this.peacockIn -= dt) <= 0) {
        const dawnDusk = (sky.hour > 6 && sky.hour < 8.5) || (sky.hour > 17.5 && sky.hour < 19.5);
        this.peacockIn = (dawnDusk ? 15 : 35) + Math.random() * 30;
        s.peacock(Math.min(1, this.levels.birds * 1.3));
      }
    }
    if (this.debug) this.renderDebug();
  }

  private ring(p: AmbiencePlayer) {
    if (p.vehicle === 'foot') return;
    if (p.vehicle === 'scooter') this.sfx?.horn(); else this.sfx?.cycleBell();
    dispatchEvent(new CustomEvent('verse:cycle-bell', { detail: { x: p.x, z: p.z, vehicle: p.vehicle } }));
  }

  private classBell(p: { x: number; z: number }) {
    const d = Math.min(...this.academic.map((a) => this.distTo(a, p.x, p.z)), 400);
    const vol = Math.max(0.15, 1 - d / 180);
    this.levels.bell = 3;
    if (this.sfx && !this.muted) this.sfx.classBell(vol);
  }

  private updateEnvironment(p: AmbiencePlayer, sky: { daylight: number; hour: number }, playing: boolean) {
    const green = this.nearness(this.green, p.x, p.z, 60);
    const food = Math.max(0, ...this.food.map((f) => 1 - this.distTo(f, p.x, p.z) / 45));
    const w = this.o.weather.state;
    const rain = w.kind === 'rain' || w.kind === 'storm' ? Math.max(0.35, w.intensity) : 0;
    this.wet = rain > 0.2;
    const day = sky.daylight, night = 1 - day;
    const quiet = 1 - rain * 0.6; // birds hide and crickets go quiet in the rain
    const L = this.levels;
    L.birds = day * (0.25 + 0.75 * green) * quiet;
    L.crickets = night * (0.2 + 0.6 * green) * quiet;
    L.chatter = Math.pow(food, 1.5) * mealFactor(sky.hour) * 0.55;
    L.rain = rain * 0.55;
    L.wind = 0.08 + green * 0.1 * day;
    const radioOn = !!document.querySelector('.radio.playing');
    L.duck = (radioOn ? 0.3 : 1) * (playing ? 1 : 0.5);
    this.sfx?.setLayers({ crickets: L.crickets, chatter: L.chatter, rain: L.rain, wind: L.wind });
    this.sfx?.setAmbience(L.duck);
  }

  /** 1 inside any area, fading to 0 at `range` metres away. */
  private nearness(areas: Area[], x: number, z: number, range: number) {
    let best = 0;
    for (const a of areas) {
      if (pointInRing(x, z, a.ring)) return 1;
      const d = distToPolyline(x, z, [...a.ring, a.ring[0]]);
      if (d < range) best = Math.max(best, 1 - d / range);
    }
    return best;
  }

  private distTo(pl: Place, x: number, z: number) {
    if (!pl.ring) return Math.hypot(pl.center[0] - x, pl.center[1] - z);
    if (pointInRing(x, z, pl.ring)) return 0;
    return distToPolyline(x, z, [...pl.ring, pl.ring[0]]);
  }

  /** What's underfoot, cached per 2 m cell. */
  private surfaceAt(x: number, z: number): Surface {
    const key = (Math.round(x / 2) + 1000) * 4000 + Math.round(z / 2) + 1000;
    let s = this.surfaceCache.get(key);
    if (!s) {
      s = 'grass';
      let best = Infinity;
      for (const p of this.paths) {
        const [a, b, c, d] = p.box;
        if (x < a || x > c || z < b || z > d) continue;
        const dist = distToPolyline(x, z, p.points) - p.width / 2;
        if (dist < 0.6 && dist < best) { best = dist; s = ROAD_KINDS.has(p.kind) ? 'road' : 'path'; }
      }
      if (s === 'grass' && this.parking.some((a) => pointInRing(x, z, a.ring))) s = 'gravel';
      if (s === 'grass' && !pointInRing(x, z, this.o.campus.boundary)) s = 'road'; // the public road outside the gate
      this.surfaceCache.set(key, s);
    }
    this.surface = this.wet && s !== 'grass' ? 'wet' : s;
    return this.surface;
  }

  // ------------------------------------------------------------------ UI
  /** "Sound" section inside the ⚙️ settings sheet (built by ui/settings.ts), reusing its styles. */
  private mountSettings() {
    const card = document.querySelector('#settings .settings-card');
    if (!card) return;
    const box = document.createElement('div');
    box.className = 'amb-settings';
    box.innerHTML = `
      <label class="settings-row"><span>🔊 Sound</span><input type="checkbox" class="settings-switch amb-on"></label>
      <label class="settings-row" style="margin-top:0;border-top:0;padding-top:0;gap:12px">
        <span style="font-weight:600;opacity:.7">Volume</span>
        <input type="range" class="amb-vol" min="0" max="100" style="flex:1;accent-color:var(--leaf,#3d7a5a)" aria-label="Sound volume">
      </label>`;
    card.insertBefore(box, card.querySelector('.settings-keys'));
    const on = box.querySelector<HTMLInputElement>('.amb-on')!, vol = box.querySelector<HTMLInputElement>('.amb-vol')!;
    on.checked = !this.muted;
    vol.value = String(Math.round(this.volume * 100));
    on.addEventListener('change', () => this.setVolume(this.volume, !on.checked));
    vol.addEventListener('input', () => { on.checked = Number(vol.value) > 0; this.setVolume(Number(vol.value) / 100, !on.checked); });
    const keys = card.querySelector('.settings-keys dl');
    keys?.insertAdjacentHTML('beforeend', '<dt><kbd>Space</kbd></dt><dd>Jump on foot; cycle bell / scooter horn while riding</dd>');
  }

  /** Phones have no B key: a 🔔 button joins the cycle/scooter buttons while riding. */
  private mountBellButton() {
    const rides = document.querySelector('.rides');
    if (!rides) return;
    const b = this.bellBtn = Object.assign(document.createElement('button'), { type: 'button', className: 'bike', textContent: '🔔', title: 'Ring the bell (Space)', hidden: true });
    b.setAttribute('aria-label', 'Ring the bell');
    b.addEventListener('click', () => {
      void this.start();
      this.ring({ ...this.pos, speed: 0, vehicle: this.shownVehicle as AmbiencePlayer['vehicle'] });
      b.blur();
    });
    rides.append(b);
  }

  private renderDebug() {
    const L = this.levels, f = (v: number) => v.toFixed(2);
    const next = BELLS.find((b) => b > this.lastHour);
    this.debug!.textContent = [
      `🔊 audio ${this.sfx ? (this.muted ? 'muted' : this.sfx.ctx.state) : this.muted ? 'muted' : 'tap to unlock'} · vol ${Math.round(this.volume * 100)}`,
      `👣 surface  ${this.surfaceAt(this.pos.x, this.pos.z)}`,
      `🐦 birds    ${f(L.birds)}`, `🦗 crickets ${f(L.crickets)}`, `🍽 chatter  ${f(L.chatter)}`,
      `🌧 rain     ${f(L.rain)}`, `🍃 wind     ${f(L.wind)}`,
      `📻 duck     ${f(L.duck)}`,
      L.bell > 0 ? '🔔 CLASS BELL RINGING' : `🔔 next bell ${next !== undefined ? `${next}:00 IST` : 'tomorrow 8:00'}`,
    ].join('\n');
  }
}
