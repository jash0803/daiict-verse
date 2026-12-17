/**
 * Always-on minigame spots (owner request, 2026-12-17: "all the mini games playable all the time, no need of events").
 * Every minigame gets a permanent spot on campus: a pulsing ring, a floating icon, and an "I / tap" prompt that
 * starts it through the harness (`systems.minigames.start(id, 'spot')`).
 *  - A spot only shows if its game module exists (`minigames.has`), so games that other sessions add later
 *    (garba, canteen-rush, …) light up on their own. To add one, add a row to SPOTS.
 *  - While Concours or Navratri is live, the spots for the games they host step aside, so their own spot rings show instead.
 *  - Costs: one ring mesh plus one icon sprite per spot. Spots more than 70 m away are hidden, and no prompt is built until you're near one.
 * Reached as `systems.arcade`. Debug: `?game=<id>` still starts any game directly.
 */
import * as THREE from 'three';
import type { Places } from './places';
import type { Minigames } from '../minigames/harness';
import type { Vec2 } from '../world/geo';
import { volleyballCourt } from '../buildings/grounds-sports';
import { spotWorld } from '../minigames/hoops/court';

interface SpotDef {
  game: string;
  icon: string;
  label: string;
  /** For the Quests & games board. */
  name: string;
  blurb: string;
  unit: string;
  where: string;
  /** Event that hosts its own spot for this game; ours hides while it's live. */
  hostedBy?: string;
  at(p: Places, ground: Vec2): Vec2 | null;
}

/** Ground area centroid (what grounds-sports.ts lays the pitch out from). */
function groundCentre(p: Places): Vec2 | null {
  const ring = p.get('ground')?.ring;
  if (!ring || ring.length < 3) return p.get('ground')?.center ?? null;
  let a = 0, x = 0, z = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x0, z0] = ring[i], [x1, z1] = ring[(i + 1) % ring.length];
    const c = x0 * z1 - x1 * z0;
    a += c; x += (x0 + x1) * c; z += (z0 + z1) * c;
  }
  return [x / (3 * a), z / (3 * a)];
}

const SPOTS: SpotDef[] = [
  // Behind the batting crease at the SAC1 end of the strip, and the penalty spot in front of the SAC1 goal.
  { game: 'cricket', icon: '🏏', label: 'Nets: 6 balls khelo', name: 'Concours Nets', blurb: 'Ek over, 6 balls. Timing sahi = chakka.', unit: 'runs', where: 'Ground · batting crease', hostedBy: 'concours', at: (_, g) => [g[0] + 1.6, g[1] + 11.6] },
  { game: 'penalty', icon: '⚽', label: 'Penalty shootout lo', name: 'Penalty Shootout', blurb: '5 shots vs the bib-waala keeper. Swipe karo.', unit: 'goals', where: 'Ground · SAC1 goal', hostedBy: 'concours', at: (_, g) => [g[0], g[1] + 37] },
  // The north half of the Ground, clear of the pitch markings (Tarang's circle replaces it during Navratri).
  { game: 'garba', icon: '💃', label: 'Garba practice karo', name: 'Garba', blurb: 'Beat pe tap karo, combo banao.', unit: 'pts', where: 'Ground · north half', hostedBy: 'navratri', at: (_, g) => [g[0] - 18, g[1] - 26] },
  // Behind the SAC1-end baseline of the north volleyball court (where you serve from).
  { game: 'volleyball', icon: '🏐', label: 'Volleyball rally khelo', name: 'Volleyball Rally', blurb: '1-on-1, first to 7. Upar maaro = spike.', unit: 'points', where: 'Volleyball courts · SAC1 end', at: (p) => p.freeNear(volleyballCourt(1).toWorld(-0.8, -10.8), 3) },
  // Basketball: centre court on the north court.
  { game: 'basketball', icon: '🏀', label: 'Basketball khelo', name: 'Basketball', blurb: '45 seconds, kahin se bhi shoot karo. 3 lagaatar = 🔥 double.', unit: 'pts', where: 'Basketball courts · north', at: (p) => p.freeNear(spotWorld('north', 1, 12.4), 3) },
  // On the boulevard median just inside the Main Gate, clear of the guard's ID check at the gate itself.
  { game: 'campus-round', icon: '🛵', label: 'Campus Round: scooter lap', name: 'Campus Round', blurb: 'Gate se poora campus ka chakkar, scooter pe. Gaay, cones, mor aur speed breakers se bacho.', unit: 's', where: 'Main Gate · boulevard', at: (p) => { const g = p.get('gate')?.door; return g ? p.freeNear([g[0] - 17, g[1] - 1.6], 4) : null; } },
  { game: 'canteen-rush', icon: '🍛', label: 'Canteen Rush shift lo', name: 'Canteen Rush', blurb: '60 second ki shift. Orders match karo, tips kamao.', unit: '₹ tips', where: 'Cafeteria', at: (p) => p.get('cafeteria')?.door ?? null },
];

const NEAR_R = 2.4;
const SHOW_R = 70;

interface Spot { def: SpotDef; at: Vec2; ring: THREE.Mesh; icon: THREE.Sprite }

export class Arcade {
  private group = new THREE.Group();
  private spots: Spot[] = [];
  private btn: HTMLButtonElement | null = null;
  private here: Spot | null = null;
  private ringMat = new THREE.MeshBasicMaterial({ color: '#f2c14e', transparent: true, opacity: 0.7, depthWrite: false });
  private ringGeo = new THREE.RingGeometry(NEAR_R - 0.35, NEAR_R, 32).rotateX(-Math.PI / 2);
  private built = false;

  constructor(private o: { scene: THREE.Scene; places: Places; minigames: Minigames; hud: HTMLElement; liveEvent: () => string | null }) {
    this.group.name = 'arcade-spots';
    addEventListener('keydown', (e) => {
      if (e.code !== 'KeyE' || e.repeat || !this.here || this.o.minigames.active) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      this.launch();
    });
  }

  /** Built lazily on the first update, once the harness's module list is known. */
  private build() {
    this.built = true;
    const g = groundCentre(this.o.places);
    for (const def of SPOTS) {
      if (!this.o.minigames.has(def.game)) continue;
      // Ground spots (the ones an event also hosts) need the Ground; the rest only need their own place.
      const at = g ? def.at(this.o.places, g) : def.hostedBy ? null : def.at(this.o.places, [0, 0]);
      if (!at) continue;
      const ring = new THREE.Mesh(this.ringGeo, this.ringMat);
      ring.position.set(at[0], 0.14, at[1]);
      const icon = new THREE.Sprite(new THREE.SpriteMaterial({ map: emojiTexture(def.icon), depthWrite: false }));
      icon.scale.set(1.1, 1.1, 1);
      icon.position.set(at[0], 2.2, at[1]);
      this.group.add(ring, icon);
      this.spots.push({ def, at, ring, icon });
    }
    this.o.scene.add(this.group);
  }

  /** Where each game's spot is, for the campus map (its badges and the Minigames list). */
  mapSpots(): { game: string; icon: string; name: string; at: Vec2 }[] {
    if (!this.built) this.build();
    return this.spots.map((s) => ({ game: s.def.game, icon: s.def.icon, name: s.def.name, at: s.at }));
  }

  /** Every playable game (with or without a spot), for the Quests & games board. */
  catalogue(): { id: string; icon: string; name: string; blurb: string; unit: string; where: string; best: number | null }[] {
    const ids = this.o.minigames.ids();
    const known = SPOTS.filter((s) => ids.includes(s.game)).map((s) => ({ id: s.game, icon: s.icon, name: s.name, blurb: s.blurb, unit: s.unit, where: s.where }));
    const extra = ids.filter((id) => !SPOTS.some((s) => s.game === id)).map((id) => ({ id, icon: '🎮', name: id.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()), blurb: 'Naya game!', unit: 'pts', where: 'Anywhere' }));
    return [...known, ...extra].map((g) => ({ ...g, best: this.o.minigames.record(g.id)?.best ?? null }));
  }

  private launch() {
    if (this.here) this.o.minigames.start(this.here.def.game, 'spot');
  }

  update(time: number, x: number, z: number) {
    if (!this.built) this.build();
    const live = this.o.liveEvent();
    const playing = this.o.minigames.active;
    let next: Spot | null = null;
    for (const s of this.spots) {
      const d = Math.hypot(x - s.at[0], z - s.at[1]);
      const on = !playing && d < SHOW_R && !(s.def.hostedBy && s.def.hostedBy === live);
      s.ring.visible = s.icon.visible = on;
      if (on) s.icon.position.y = 2.2 + Math.sin(time * 2 + s.at[0]) * 0.12;
      if (on && d < NEAR_R) next = s;
    }
    this.ringMat.opacity = 0.45 + Math.sin(time * 3) * 0.25;
    if (next !== this.here) {
      this.here = next;
      if (next && !this.btn) {
        this.btn = this.o.hud.appendChild(document.createElement('button'));
        this.btn.className = 'sys-prompt';
        this.btn.addEventListener('click', () => this.launch());
      }
      if (this.btn) {
        this.btn.hidden = !next;
        if (next) this.btn.innerHTML = `${next.def.icon} <span></span> <kbd>E</kbd>`;
        if (next) this.btn.querySelector('span')!.textContent = next.def.label;
      }
    }
  }
}

function emojiTexture(emoji: string) {
  const c = Object.assign(document.createElement('canvas'), { width: 128, height: 128 });
  const g = c.getContext('2d')!;
  g.fillStyle = 'rgba(43,33,27,0.75)';
  g.beginPath(); g.arc(64, 64, 60, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#f2c14e'; g.lineWidth = 6; g.stroke();
  g.font = '72px system-ui, "Apple Color Emoji", "Noto Color Emoji", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(emoji, 64, 70);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
