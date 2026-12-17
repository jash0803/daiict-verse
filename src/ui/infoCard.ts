import * as THREE from 'three';
import type { Campus } from '../world/types';
import { ringBounds, type Ring, type Vec2 } from '../world/geo';
import type { Places, Place } from '../systems/places';
import type { Shop } from '../systems/shops';
import type { Career } from '../systems/progress';
import type { Input } from '../player/input';
import type { Waypoint } from './waypoint';
import { GUIDE, GUIDE_TEXT, TOUR, TOUR_REWARD, type GuideEntry } from '../content/guide';

/**
 * F3 fresher guide: click/tap the "You're near" card (or press Tab) to toggle an info card with what
 * happens there, timings and fresher tips. Tapping the 3D world does not open it. Also runs the
 * "Fresher tour", a waypoint chain through TOUR that reuses the shared Waypoint.
 *
 * Near a building, F (or tapping the "You're near" card on phones) is the main way in.
 * Debug: `?guide=<entry id | Places id>` opens that card once you enter campus; `?guide=tour` starts the tour.
 */
export interface InfoCardOptions {
  campus: Campus;
  camera: THREE.Camera;
  canvas: HTMLElement;
  hud: HTMLElement;
  places: Places;
  shops: Shop[];
  waypoint: Waypoint;
  career: Career;
  input: Input;
  toast: (text: string, icon?: string) => void;
}

interface Target { name: string; ring?: Ring; height: number; box: { minX: number; maxX: number; minZ: number; maxZ: number } }

const TOUR_KEY = 'daiict-verse:tour';

export class InfoCard {
  private card: HTMLDivElement;
  private chip: HTMLButtonElement;
  private buildings: Target[] = [];
  private areas: Target[] = [];
  private byName = new Map<string, GuideEntry>();
  private byPlace = new Map<string, GuideEntry>();
  private live = 0;
  private px = 0;
  private pz = 0;
  private openId = '';
  private tour: { step: number; done: boolean; on: boolean };
  private chipText = '';
  private chipTimer = 0;
  private pending = new URLSearchParams(location.search).get('guide');

  constructor(private o: InfoCardOptions) {
    injectCss();
    for (const e of GUIDE) {
      for (const n of e.names ?? []) this.byName.set(n, e);
      for (const p of e.places ?? []) this.byPlace.set(p, e);
    }
    for (const b of o.campus.buildings) this.buildings.push({ name: b.name ?? '', ring: b.footprint, height: b.height ?? 7, box: ringBounds(b.footprint) });
    for (const a of o.campus.areas)
      if (a.name || a.kind === 'pitch') this.areas.push({ name: a.name || 'Sports courts', ring: a.ring, height: 0, box: ringBounds(a.ring) });

    this.card = document.createElement('div');
    this.card.id = 'info-card';
    this.card.hidden = true;
    this.card.setAttribute('role', 'dialog');
    // Sits just above the speed + radio row (anchored to the bottom-left stack).
    (o.hud.querySelector('.bottom-left') ?? o.hud).appendChild(this.card);

    this.chip = document.createElement('button');
    this.chip.id = 'tour-chip';
    this.chip.type = 'button';
    this.chip.hidden = true;
    this.chip.addEventListener('click', () => this.tourTarget() && this.o.waypoint.set(this.tourTarget()!.door));
    o.hud.appendChild(this.chip);

    const saved = JSON.parse(localStorage.getItem(TOUR_KEY) || 'null');
    this.tour = { step: saved?.step ?? 0, done: !!saved?.done, on: !!saved?.on };

    // "You're near" card doubles as the guide button.
    const near = document.querySelector<HTMLElement>('.place-card');
    if (near) {
      near.classList.add('guide-tappable');
      near.title = GUIDE_TEXT.tapHint;
      near.addEventListener('click', () => (this.card.hidden ? this.openNearest() : this.close()));
    }

    addEventListener('keydown', (e) => { if (e.code === 'Escape' && !this.card.hidden) this.close(); });
  }

  /** True while a building info card is showing. */
  get isOpen() { return !this.card.hidden; }

  /** True while the game loop is calling update() (i.e. playing). */
  private get active() { return performance.now() - this.live < 1500; }

  /** Call every frame while playing. */
  update(dt: number, px: number, pz: number) {
    this.live = performance.now();
    this.px = px; this.pz = pz;
    if (this.pending) {
      const p = this.pending;
      this.pending = null;
      if (p === 'tour') this.startTour(true);
      else this.openEntry(this.byId(p), this.o.places.get(p)?.name ?? (this.byId(p)?.title.replace('{name}', '') || p), this.o.places.get(p) ?? null);
    }
    if (this.o.input.tapped('Tab')) this.card.hidden ? this.openNearest() : this.close();

    if (!this.tour.on) return;
    const stop = this.tourTarget();
    if (!stop) { this.finishTour(); return; }
    if (this.o.places.inside(stop, px, pz)) { this.arrive(stop); return; }
    if ((this.chipTimer -= dt) <= 0) {
      this.chipTimer = 0.3;
      const d = Math.round(Math.hypot(stop.door[0] - px, stop.door[1] - pz));
      const text = `🧭 ${this.tour.step + 1}/${TOUR.length} · ${stop.name} · ${d} m`;
      if (text !== this.chipText) { this.chipText = text; this.chip.textContent = text; }
      this.chip.hidden = false;
    }
  }

  private openTarget(t: Target) {
    const e = this.byName.get(t.name) ?? (t.name === 'Sports courts' ? this.byId('courts') : undefined);
    const place = [...this.o.places.all.values()].find((p) => p.ring === t.ring) ?? null;
    if (!t.name) return; // unnamed sheds etc.: no card
    this.openEntry(e, t.name, place);
  }

  private openShop(s: Shop) { this.openEntry(this.byPlace.get(s.id), s.name, s.place); }

  private openNearest() {
    if (!this.active) return;
    const name = document.getElementById('place')?.textContent ?? '';
    const shop = this.o.shops.find((s) => s.name === name || s.place.name === name);
    if (shop) return this.openShop(shop);
    const b = this.buildings.find((x) => x.name === name) ?? this.areas.find((x) => x.name === name);
    if (b) return this.openTarget(b);
    const place = [...this.o.places.all.values()].find((p) => p.name === name);
    if (place) return this.openEntry(this.byPlace.get(place.id), place.name, place);
    // Label didn't match (e.g. "Main Gate · DA-IICT"): nearest place the guide knows, by door distance.
    let best: Place | null = null, bd = 60;
    for (const p of this.o.places.all.values()) {
      const d = Math.hypot(p.door[0] - this.px, p.door[1] - this.pz);
      if (d < bd && (this.byPlace.has(p.id) || this.byName.has(p.name))) { bd = d; best = p; }
    }
    if (best) return this.openEntry(this.byPlace.get(best.id) ?? this.byName.get(best.name), best.name, best);
    this.o.toast(GUIDE_TEXT.tapHint, 'ℹ️');
  }

  private byId(id: string) { return GUIDE.find((e) => e.id === id) ?? this.byPlace.get(id) ?? this.byName.get(this.o.places.get(id)?.name ?? ''); }

  // ---------- card ----------
  private openEntry(e: GuideEntry | undefined, name: string, place: Place | null) {
    const shownName = name === 'Cafeteria Building' ? 'Cafeteria' : name;
    const title = e ? e.title.replace('{name}', shownName) : shownName;
    const shop = this.o.shops.find((s) => s.id === e?.id || s.id === place?.id);
    const tourLabel = this.tour.on ? null : this.tour.step > 0 && !this.tour.done ? GUIDE_TEXT.tourResume : GUIDE_TEXT.tour;

    this.card.replaceChildren();
    const head = el('div', 'ic-head');
    head.append(el('span', 'ic-icon', e?.icon ?? '📍'));
    const h = el('div', 'ic-title');
    h.append(el('small', '', e?.kind ?? 'Campus'), el('strong', '', title));
    const x = el('button', 'ic-x', '✕') as HTMLButtonElement;
    x.setAttribute('aria-label', GUIDE_TEXT.close);
    x.addEventListener('click', () => this.close());
    head.append(h, x);
    this.card.append(head);

    if (e) {
      this.card.append(el('p', 'ic-what', e.what), el('div', 'ic-time', `🕒 ${e.timings}`));
      const ul = el('ul', 'ic-tips');
      for (const t of e.tips) ul.append(el('li', '', t));
      this.card.append(ul);
    } else this.card.append(el('p', 'ic-what', GUIDE_TEXT.unknown));
    if (shop) {
      const m = el('div', 'ic-menu');
      m.append(el('small', '', GUIDE_TEXT.menuHead));
      for (const i of shop.menu.slice(0, 3)) m.append(el('span', '', `${i.name} · ₹${i.price}`));
      this.card.append(m);
    }

    const acts = el('div', 'ic-acts');
    if (tourLabel) {
      const b = el('button', 'ic-btn alt', tourLabel) as HTMLButtonElement;
      b.addEventListener('click', () => { this.startTour(false); this.close(); });
      acts.append(b);
    }
    if (acts.childElementCount) this.card.append(acts);
    this.card.hidden = false;
    this.openId = e?.id ?? name;
  }

  close() {
    this.card.hidden = true;
    this.openId = '';
    this.o.canvas.focus();
  }

  // ---------- tour ----------
  private tourTarget(): Place | null {
    for (let i = this.tour.step; i < TOUR.length; i++) {
      const p = this.o.places.get(TOUR[i].place);
      if (p) { this.tour.step = i; return p; }
    }
    return null;
  }

  private startTour(restart: boolean) {
    if (restart || this.tour.done) this.tour.step = 0;
    this.tour.on = true;
    this.tour.done = this.tour.done && !restart ? this.tour.done : false;
    this.saveTour();
    this.o.toast(GUIDE_TEXT.tourStart, '🧭');
    const t = this.tourTarget();
    if (t) this.o.waypoint.set(t.door);
  }

  private arrive(stop: Place) {
    const n = this.tour.step;
    const id = TOUR[n].place;
    this.o.toast(`${GUIDE_TEXT.tourStop(n + 1, TOUR.length, stop.name)} · ${TOUR[n].line}`, '🧭');
    const e = this.byId(id);
    if (this.openId !== (e?.id ?? stop.name)) this.openEntry(e, stop.name, stop);
    this.tour.step = n + 1;
    this.saveTour();
    const next = this.tourTarget();
    if (next) { this.o.waypoint.set(next.door); this.chipTimer = 0; }
    else this.finishTour();
  }

  private finishTour() {
    const first = !this.tour.done;
    this.tour = { step: TOUR.length, done: true, on: false };
    this.saveTour();
    this.chip.hidden = true;
    this.o.toast(GUIDE_TEXT.tourDone, '🎓');
    if (first) { this.o.career.addXp(TOUR_REWARD.xp, 'Fresher tour'); this.o.career.earn(TOUR_REWARD.rupees, 'Fresher tour'); }
  }

  private saveTour() { localStorage.setItem(TOUR_KEY, JSON.stringify(this.tour)); }
}

function el(tag: string, cls: string, text?: string) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** F3 owns no stylesheet, so the card's few rules are injected once. */
function injectCss() {
  if (document.getElementById('info-card-css')) return;
  const s = document.createElement('style');
  s.id = 'info-card-css';
  s.textContent = `
.place-card.guide-tappable { pointer-events: auto; cursor: pointer; }
.place-card.guide-tappable small::after { content: ' · PRESS TAB FOR INFO'; }
#info-card {
  position: absolute; left: 0; bottom: calc(100% + 8px); width: min(380px, calc(100vw - 28px));
  max-height: calc(100vh - 340px); overflow: auto; padding: 14px 16px; border-radius: 16px; pointer-events: auto;
  background: var(--glass); backdrop-filter: blur(10px); color: var(--ink); box-shadow: 0 10px 30px rgba(0,0,0,.25);
  font: 400 14px 'DM Sans', sans-serif; animation: ic-in .18s ease-out;
}
@keyframes ic-in { from { opacity: 0; transform: translateY(6px); } }
.ic-head { display: flex; align-items: center; gap: 10px; }
.ic-icon { font-size: 28px; line-height: 1; }
.ic-title { flex: 1; min-width: 0; }
.ic-title small { display: block; font-size: 10px; letter-spacing: .16em; text-transform: uppercase; opacity: .6; }
.ic-title strong { font: 600 20px Fraunces, serif; line-height: 1.15; }
.ic-x { border: 0; background: rgba(0,0,0,.07); border-radius: 50%; width: 32px; height: 32px; font-size: 14px; cursor: pointer; color: inherit; flex: none; }
.ic-what { margin: 10px 0 6px; line-height: 1.4; }
.ic-time { font-weight: 700; font-size: 13px; color: var(--leaf); margin-bottom: 6px; }
.ic-tips { margin: 6px 0 0; padding-left: 18px; line-height: 1.35; font-size: 13px; }
.ic-tips li { margin: 3px 0; }
.ic-menu { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; align-items: center; }
.ic-menu small { width: 100%; font-size: 10px; letter-spacing: .16em; text-transform: uppercase; opacity: .6; }
.ic-menu span { background: rgba(168,85,58,.12); color: var(--brick); border-radius: 999px; padding: 4px 10px; font-size: 12px; font-weight: 700; }
.ic-acts { display: flex; gap: 8px; margin-top: 12px; flex-wrap: wrap; }
.ic-btn { flex: 1; min-height: 40px; border: 0; border-radius: 10px; background: var(--brick); color: #fff; font: 700 13px 'DM Sans', sans-serif; cursor: pointer; padding: 8px 12px; }
.ic-btn.alt { background: var(--leaf); }
#tour-chip {
  position: absolute; right: 14px; bottom: 394px; padding: 8px 14px; border-radius: 12px; border: 0; pointer-events: auto; cursor: pointer;
  background: var(--leaf); color: #fff; box-shadow: 0 6px 18px rgba(0,0,0,.15); font: 700 13px 'DM Sans', sans-serif; font-variant-numeric: tabular-nums;
  max-width: calc(100% - 28px); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
@media (max-width: 700px) {
  #tour-chip { bottom: 318px; }
  /* Phones: exactly as wide as the speed/radio row below it, compact type, short so the map stays visible. */
  #info-card { right: 0; width: auto; min-width: 200px; max-height: min(42vh, calc(100vh - 260px)); padding: 9px 11px; border-radius: 12px; font-size: 11.5px; }
  .ic-head { gap: 7px; }
  .ic-icon { font-size: 20px; }
  .ic-title small { font-size: 8.5px; letter-spacing: .12em; }
  .ic-title strong { font-size: 15px; }
  .ic-x { width: 24px; height: 24px; font-size: 11px; }
  .ic-what { margin: 6px 0 4px; line-height: 1.3; }
  .ic-time { font-size: 11px; margin-bottom: 4px; }
  .ic-tips { font-size: 11px; padding-left: 15px; line-height: 1.3; }
  .ic-menu { gap: 4px; margin-top: 6px; }
  .ic-menu span { font-size: 10.5px; padding: 3px 8px; }
  .ic-acts { gap: 6px; margin-top: 8px; }
  .ic-btn { min-height: 32px; font-size: 11.5px; padding: 6px 10px; border-radius: 8px; }
  .place-card.guide-tappable small::after { content: ' · TAP FOR INFO'; }
}`;
  document.head.appendChild(s);
}
