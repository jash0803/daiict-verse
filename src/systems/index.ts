import * as THREE from 'three';
import type { Campus } from '../world/types';
import type { Collision } from '../world/collision';
import type { Input } from '../player/input';
import type { Waypoint } from '../ui/waypoint';
import { SystemsHud } from '../ui/systemsHud';
import { GUARD_ID_LINES, LEVELS, PROMPTS, TOASTS, type WingId } from '../content/quests';
import { pick } from '../content/lines';
import { Bus } from './bus';
import { load, reset, save, type SaveData } from './save';
import { Places } from './places';
import { buildShops, type Shop } from './shops';
import { Career } from './progress';
import { Quests, QUESTS, inWindow } from './quests';
import { Achievements } from './achievements';
import { Markers, makeStall } from './markers';
import { Events } from './events';
import { EVENTS } from '../content/events';
import { Minigames } from '../minigames/harness';
import { Arcade } from './arcade';
import { QuestBoard } from '../ui/questBoard';
import { Clubs } from './clubs';
import { GateCheck } from './gateCheck';
import type { Vec2 } from '../world/geo';

export interface SystemsOptions {
  scene: THREE.Scene;
  campus: Campus;
  collision: Collision;
  /** world.labels: shop labels are appended so the name tags and "You're near" card pick them up. */
  labels: { name: string; pos: THREE.Vector3; height: number }[];
  waypoint: Waypoint;
  hud: HTMLElement;
  input: Input;
  /** Called when a panel closes, to give focus back to the canvas. */
  onClose: () => void;
  name: () => string;
  /** Speech bubbles over a 3D point (ui/speech.ts), for club members' chatter. */
  say?: (at: () => THREE.Vector3 | null, text: string, seconds: number) => void;
}
export interface SystemsPlayer { x: number; z: number; riding: boolean; scooter?: boolean }

/** Phase 5: quests, ₹ wallet, XP levels and achievements. Everything is local and saved in localStorage. */
export class Systems {
  readonly data: SaveData;
  readonly bus = new Bus();
  readonly places: Places;
  readonly shops: Shop[];
  readonly career: Career;
  readonly quests: Quests;
  readonly achievements: Achievements;
  readonly markers = new Markers();
  readonly events: Events;
  readonly minigames: Minigames;
  readonly arcade: Arcade; // always-on minigame spots
  readonly board: QuestBoard; // Quests & games popup (tap the quest card, or Q)
  readonly clubs: Clubs;
  /** Main Gate ID check: press E outside the gate, the barriers lift (main.ts calls gate.constrain on the player). */
  readonly gate: GateCheck;
  readonly ui: SystemsHud;
  /** Lowest-priority I action set by the world each frame (e.g. ride / park a stand cycle). */
  sidePrompt: { label: string; act: () => void } | null = null;
  private perk: { mult: number; until: number; label: string } | null = null;
  private last: { x: number; z: number } | null = null;
  private movedAcc = 0;
  private zoneTimer = 0;
  private inZones = new Set<string>();
  private wpKey = '';
  private time = 0;
  private hour = 12;

  constructor(private o: SystemsOptions) {
    if (import.meta.env.DEV && new URLSearchParams(location.search).has('reset-progress')) reset();
    this.data = load();
    this.places = new Places(o.campus, o.collision);
    const { shops, newLabels } = buildShops(this.places, o.labels);
    this.shops = shops;
    o.labels.push(...newLabels);
    for (const s of shops) if (s.approx) {
      const cafe = this.places.get('cafeteria')?.center ?? [s.place.center[0] + 1, s.place.center[1]];
      o.scene.add(makeStall(s.place.center, cafe as Vec2, ['#c2452f', '#2f6fa8', '#3d7a5a', '#d8a33a', '#7b4ea8'][shops.indexOf(s) % 5]));
    }
    o.scene.add(this.markers.group);

    this.ui = new SystemsHud(o.hud, o.onClose);
    const toast = (t: string, icon?: string) => this.ui.toast(t, icon);
    this.career = new Career(this.data, this.bus);
    this.quests = new Quests(this.data, this.bus, this.career, this.places, toast);
    this.achievements = new Achievements(this.data, this.bus, this.career, (t, icon) => this.ui.toast(t, icon, 'gold'));
    this.events = new Events({ scene: o.scene, places: this.places, career: this.career, bus: this.bus, hud: o.hud, waypoint: o.waypoint, toast });
    o.hud.querySelector('.hud-stack')?.append(...o.hud.querySelectorAll('.ev-banner')); // event banner flows under the level card
    this.minigames = new Minigames({ scene: o.scene, places: this.places, career: this.career, input: o.input, onClose: o.onClose, name: o.name }); // ?game=<id>
    this.arcade = new Arcade({ scene: o.scene, places: this.places, minigames: this.minigames, hud: o.hud, liveEvent: () => this.events.active?.id ?? null });
    this.clubs = new Clubs({ scene: o.scene, places: this.places, quests: this.quests, data: this.data, bus: this.bus, waypoint: o.waypoint, toast, say: o.say, onClose: o.onClose }); // ?club=<id>[:bug|stage|show|join]|reset
    this.gate = new GateCheck(o.campus, o.scene);
    this.board = new QuestBoard({ quests: this.quests, arcade: this.arcade, minigames: this.minigames, onTrack: (t) => { this.wpKey = ''; toast(t); }, onClose: o.onClose, busy: () => this.ui.modalOpen || this.minigames.active || this.clubs.open }); // ?board=1
    o.hud.querySelector('.sys-status')?.addEventListener('click', () => this.board.toggle()); // …or the level/₹ card
    this.ui.setFestHandler((id) => this.events.choose(id)); // Events panel picks the festival
    this.ui.setClubsHandler(() => this.toggleClubs()); // Clubs button (or K): every club and its quest
    this.ui.setModalOpenHandler(() => { this.clubs.close(); this.board.close(); }); // one panel at a time
    this.ui.setEventsSource(() => EVENTS.map((e) => ({ id: e.id, name: e.name, icon: e.icon, blurb: e.blurb, color: e.color, committee: e.committee, live: this.events.active?.id === e.id })));

    this.bus.on('xp', ({ amount }) => this.ui.reward(amount, 0, ''));
    this.bus.on('money', ({ amount, reason }) => { if (amount > 0) this.ui.reward(0, amount, reason); });
    this.bus.on('levelUp', ({ level }) => this.ui.toast(TOASTS.levelUp(LEVELS[level].name), '🎓', 'gold'));
    this.bus.on('questStep', () => { this.wpKey = ''; });
    this.bus.on('questDone', () => { this.wpKey = ''; });
  }

  setWing(w: WingId | null) {
    if (!w || this.data.wing === w) return;
    this.data.wing = w;
    save(this.data, true);
    this.wpKey = '';
  }

  /** Call when the player enters campus from the welcome screen. */
  begin() {
    const paid = this.career.pocketMoney();
    if (paid) this.ui.toast(TOASTS.pocketMoney, '🏠', 'money');
    this.last = null;
    this.wpKey = '';
    this.achievements.check();
  }

  /** Call when the player leaves to the welcome screen. */
  stop() {
    this.ui.closeModals();
    this.minigames.quit();
    this.ui.setPrompt(null, null);
    this.markers.hideAll();
  }

  /** Clubs directory: closes the shop / Events / quest board first so only one panel is open. */
  toggleClubs() {
    if (this.minigames.active) return;
    if (!this.clubs.open) { this.ui.closeModals(); this.board.close(); }
    this.clubs.toggleDirectory();
  }

  get blocking() { return this.ui.modalOpen || this.minigames.active || this.clubs.open || this.board.open; }

  /** Speed multiplier from chai/coffee/juice perks. */
  speedMult() { return this.perk && this.time < this.perk.until ? this.perk.mult : 1; }

  update(dt: number, player: SystemsPlayer, hour: number) {
    this.time += dt;
    this.hour = hour;
    const { x, z } = player;

    // Distance walked / cycled (ignore teleports).
    if (this.last) {
      const d = Math.hypot(x - this.last.x, z - this.last.z);
      if (d < 5) {
        if (player.scooter) { /* motor miles don't count toward walking or cycling */ } else if (player.riding) this.data.stats.cycled += d; else this.data.stats.walked += d;
        this.movedAcc += d;
        if (this.movedAcc > 25) { this.movedAcc = 0; save(this.data); this.bus.emit('moved', { metres: d, riding: player.riding }); }
      }
    }
    this.last = { x, z };

    // Places entered (Explorer + arrive events), a few times a second.
    if ((this.zoneTimer -= dt) <= 0) {
      this.zoneTimer = 0.25;
      for (const p of this.places.all.values()) {
        const inside = this.places.inside(p, x, z);
        if (inside && !this.inZones.has(p.id)) {
          this.inZones.add(p.id);
          if (!this.data.stats.visited.includes(p.id)) { this.data.stats.visited.push(p.id); save(this.data); }
          this.bus.emit('arrive', { place: p.id });
        } else if (!inside) this.inZones.delete(p.id);
      }
    }

    const questPrompt = this.quests.update(dt, x, z, hour);

    // ---- what E does here: quest interaction > shop > club > world side prompt
    let label: string | null = null, act: (() => void) | null = null;
    this.gate.update(dt, x, z);
    if (this.gate.canShowId(x, z)) { label = PROMPTS.idCard; act = () => this.showId(); }
    else if (questPrompt && !this.clubs.owns(questPrompt.quest)) { label = PROMPTS.guard; act = () => this.interact(questPrompt.quest); }
    else {
      // Counter shops (Kaka's, Amul…) are point spots on the Cafeteria's wall, inside its 6 m building zone:
      // the nearest point spot you're standing in beats a whole-building zone.
      const here = this.shops.filter((s) => this.places.inside(s.place, x, z));
      const dist = (s: Shop) => Math.hypot(s.place.center[0] - x, s.place.center[1] - z);
      const shop = here.filter((s) => !s.place.ring).sort((a, b) => dist(a) - dist(b))[0] ?? here[0];
      if (shop) { label = PROMPTS.shop(shop.name); act = () => this.openShop(shop); }
    }
    const club = this.clubs.update(dt, x, z, hour, questPrompt?.quest, !!act); if (club) ({ label, act } = club);
    if (!act && this.sidePrompt) ({ label, act } = this.sidePrompt);
    this.ui.setPrompt(label, act);
    if (act && !this.ui.modalOpen && this.o.input.tapped('KeyE')) act();
    else this.o.input.tapped('KeyE');
    if (this.o.input.tapped('KeyJ')) this.ui.toggleEvents();
    if (this.o.input.tapped('KeyK')) this.toggleClubs();

    this.updateGuidance(dt, x, z);
    this.events.update(dt, x, z, hour);
    this.minigames.update(dt, x, z);
    this.arcade.update(this.time, x, z);
    this.board.update();
    this.updateHud();
  }

  /** ID shown at the Main Gate: the guard waves you in, and any quest step waiting on the gate (first day) completes. */
  private showId() {
    this.ui.toast(`Guard: ${pick(GUARD_ID_LINES)}`, '💂');
    this.gate.letIn();
    for (const q of QUESTS) {
      const st = this.data.quests[q.id];
      if (st?.done) continue;
      const s = q.steps[st?.step ?? 0];
      if (s?.kind === 'interact' && s.targets(this.data).includes('gate')) this.quests.interact(q.id);
    }
  }

  private interact(questId: string) {
    this.ui.toast(`Guard: ${pick(GUARD_ID_LINES)}`, '💂');
    this.quests.interact(questId);
  }

  private openShop(shop: Shop) {
    const prices = Object.fromEntries(shop.menu.map((i) => [i.id, i.price]));
    this.ui.openShop({
      name: shop.name, greeting: pick(shop.greeting), approx: shop.approx,
      items: shop.menu.map((i) => ({ id: i.id, name: i.name, price: i.price, blurb: i.blurb, perk: i.perk ? `${i.perk.label}: +${Math.round((i.perk.mult - 1) * 100)}% speed for ${i.perk.secs}s` : undefined })),
    }, this.career.rupees, (id) => {
      const item = shop.menu.find((i) => i.id === id)!;
      if (!this.career.spend(item.price, `${shop.name}: ${item.name}`)) { this.ui.toast(`${shop.name}: ${shop.broke}`, '🙅'); return; }
      const s = this.data.stats;
      s.buys[item.id] = (s.buys[item.id] ?? 0) + 1;
      s.shops[shop.id] = (s.shops[shop.id] ?? 0) + 1;
      if (item.perk) this.perk = { mult: item.perk.mult, until: this.time + item.perk.secs, label: item.perk.label };
      save(this.data);
      this.ui.toast(`${item.name} · −₹${item.price}`, '🧾');
      this.career.addXp(5, item.name);
      this.bus.emit('purchase', { shop: shop.id, item: item.id, price: item.price });
      this.ui.updateShopWallet(this.career.rupees, prices);
    });
  }

  /** Waypoint + ground markers: the tracked quest's target, and shop counters nearby. */
  private updateGuidance(dt: number, x: number, z: number) {
    const m = this.markers;
    m.begin();
    const t = this.quests.tracked();
    if (t && t.targets.length) {
      const s = t.quest.steps[t.step];
      const open = inWindow(this.hour, s.window);
      let best = t.targets[0], bd = Infinity;
      for (const p of t.targets) { const d = Math.hypot(p.door[0] - x, p.door[1] - z); if (d < bd) { bd = d; best = p; } }
      if (open) m.place('quest', best.door, best.ring ? 3 : Math.min(best.radius, 4));
      const key = `q:${t.quest.id}:${t.step}:${best.id}`;
      if (key !== this.wpKey) { this.wpKey = key; this.o.waypoint.set(open ? best.door : null); }
    } else if (this.wpKey) this.wpKey = '';
    for (const s of this.shops) if (Math.hypot(s.place.center[0] - x, s.place.center[1] - z) < 120) m.place('shop', s.place.door, s.place.ring ? 2 : 1.6, 0);
    m.end(dt);
  }

  private updateHud() {
    const c = this.career;
    const next = c.nextLevelXp;
    this.ui.setStatus(c.levelName, c.levelProgress, next === null ? `${c.xp} XP` : `${c.xp} / ${next} XP`, c.rupees);

    const t = this.quests.tracked(); // one line in the level card (owner 2026-12-17); tap the card → journal
    if (t) {
      const s = t.quest.steps[t.step];
      let extra = '';
      const stay = this.quests.stayProgress(t.quest);
      if (!inWindow(this.hour, s.window) && s.window) extra = `Opens ${String(s.window[0]).padStart(2, '0')}:00 IST`;
      else if (stay && stay.stayed > 0) extra = `${Math.floor(stay.stayed)} / ${stay.secs} s`;
      else if (t.quest.steps.length > 1) extra = `Step ${t.step + 1} of ${t.quest.steps.length}`;
      const act = this.quests.active();
      const of = act.length > 1 ? `${act.indexOf(t.quest) + 1}/${act.length}` : undefined;
      this.ui.setTracker({ title: t.quest.text.title, step: t.text, extra, of });
    } else this.ui.setTracker(null);

    const left = this.perk ? this.perk.until - this.time : 0;
    this.ui.setPerk(left > 0 ? `⚡ ${this.perk!.label} · ${Math.ceil(left)}s` : null);
  }
}

export { QUESTS };
