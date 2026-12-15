import { RACE_TEXT, RACE_LINES, RIVAL_ROLES, WINGS, type WingId } from '../content/quests';
import { mulberry32, ringBounds, type Vec2 } from '../world/geo';
import type { Bus, RaceMode } from './bus';
import type { Places } from './places';
import { LT_IDS } from './places';
import { istDay, save, type SaveData } from './save';

export interface RaceDef { id: keyof typeof RACE_TEXT; route: () => Vec2[] | null }
export interface BoardEntry { name: string; ms: number; you: boolean }

export const START_R = 4;
const CHECK_R = { walk: 6, cycle: 8 };
const TIMEOUT_S = 180;
const COUNTDOWN_S = 3;

export function hashStr(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

type Running =
  | { phase: 'countdown'; def: RaceDef; mode: RaceMode; route: Vec2[]; t: number }
  | { phase: 'running'; def: RaceDef; mode: RaceMode; route: Vec2[]; t: number; idx: number };

/** Point-to-point races with checkpoints, local leaderboards, and the daily hostel-wing tally. */
export class Races {
  readonly defs: RaceDef[];
  run: Running | null = null;

  constructor(private data: SaveData, private bus: Bus, private places: Places, private name: () => string, private onToast: (t: string) => void) {
    const door = (id: string) => places.get(id)?.door ?? null;
    this.defs = [
      {
        id: 'bell',
        route: () => {
          const w = door(`wing-${data.wing ?? 'A'}`);
          if (!w) return null;
          const lt = places.nearest(LT_IDS, w[0], w[1]);
          return lt ? [w, lt.door] : null;
        },
      },
      { id: 'gate', route: () => { const a = door('gate'), b = door('cafeteria'); return a && b ? [a, b] : null; } },
      {
        id: 'pond',
        route: () => {
          const p = places.get('pond');
          if (!p?.ring) return null;
          const b = ringBounds(p.ring), cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
          const pad = 7;
          const s: Vec2 = places.freeNear([cx, b.maxZ + pad], 8), e: Vec2 = places.freeNear([b.maxX + pad, cz], 8);
          const n: Vec2 = places.freeNear([cx, b.minZ - pad], 8), w: Vec2 = places.freeNear([b.minX - pad, cz], 8);
          return [s, e, n, w, s];
        },
      },
      {
        id: 'hostel',
        route: () => {
          const pts = ['wing-A', 'wing-C', 'wing-E', 'wing-H'].map(door);
          return pts.every(Boolean) ? (pts as Vec2[]) : null;
        },
      },
    ];
  }

  /** Where each race starts (for markers and the E prompt). Routes are recomputed since the bell sprint depends on your wing. */
  starts(): { def: RaceDef; at: Vec2 }[] {
    const out: { def: RaceDef; at: Vec2 }[] = [];
    for (const def of this.defs) { const r = def.route(); if (r) out.push({ def, at: r[0] }); }
    return out;
  }

  /** Par time in ms, from the route length (walk ≈ 4 m/s, cycle ≈ 7 m/s along real paths). */
  par(def: RaceDef, mode: RaceMode): number {
    const r = def.route();
    if (!r) return 60000;
    let len = 0;
    for (let i = 1; i < r.length; i++) len += Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]);
    return Math.round((len * 1.3) / (mode === 'cycle' ? 9 : 5.2)) * 1000;
  }

  startAt(x: number, z: number): RaceDef | null {
    if (this.run) return null;
    for (const s of this.starts()) if (Math.hypot(s.at[0] - x, s.at[1] - z) <= START_R) return s.def;
    return null;
  }

  start(def: RaceDef, mode: RaceMode) {
    const route = def.route();
    if (!route || this.run) return;
    this.run = { phase: 'countdown', def, mode, route, t: COUNTDOWN_S };
  }

  cancel(reason: string = RACE_LINES.cancelled) {
    if (!this.run) return;
    this.run = null;
    this.onToast(reason);
  }

  /** True while the 3-2-1 countdown runs (the player is held in place). */
  get holding() { return this.run?.phase === 'countdown'; }

  /** The next checkpoint while racing. */
  get target(): Vec2 | null {
    return this.run?.phase === 'running' ? this.run.route[this.run.idx] : null;
  }

  /** Countdown label ("3", "2", "1", "GO!") or null. */
  countdownLabel(): string | null {
    const r = this.run;
    if (!r) return null;
    if (r.phase === 'countdown') return RACE_LINES.countdown[Math.min(2, Math.floor(COUNTDOWN_S - r.t))];
    return r.t < 0.8 ? RACE_LINES.countdown[3] : null;
  }

  update(dt: number, x: number, z: number, riding: boolean) {
    const r = this.run;
    if (!r) return;
    if ((riding ? 'cycle' : 'walk') !== r.mode) return this.cancel(RACE_LINES.modeSwitch);
    if (r.phase === 'countdown') {
      if (Math.hypot(r.route[0][0] - x, r.route[0][1] - z) > START_R + 1.5) return this.cancel(RACE_LINES.falseStart);
      r.t -= dt;
      if (r.t <= 0) {
        this.run = { phase: 'running', def: r.def, mode: r.mode, route: r.route, t: 0, idx: 1 };
        this.bus.emit('raceStart', { id: r.def.id, mode: r.mode });
      }
      return;
    }
    r.t += dt;
    if (r.t > TIMEOUT_S) return this.cancel(RACE_LINES.timeout);
    const cp = r.route[r.idx];
    if (Math.hypot(cp[0] - x, cp[1] - z) <= CHECK_R[r.mode]) {
      r.idx++;
      if (r.idx >= r.route.length) this.finish(r);
    }
  }

  private finish(r: Extract<Running, { phase: 'running' }>) {
    this.run = null;
    const ms = Math.round(r.t * 1000);
    const key = `${r.def.id}:${r.mode}`;
    const mine = (this.data.bests[key] ??= []);
    const prevBest = mine[0]?.ms ?? Infinity;
    mine.push({ name: this.name(), ms, at: Date.now() });
    mine.sort((a, b) => a.ms - b.ms);
    mine.length = Math.min(mine.length, 5);
    const board = this.board(r.def, r.mode);
    const rank = board.findIndex((e) => e.you && e.ms === ms) + 1; // 0 if off the board
    const par = this.par(r.def, r.mode);
    this.data.stats.races++;
    // Wing tally: finishing scores for your wing, more for beating par or topping the board.
    const today = istDay();
    if (this.data.tally.day !== today) this.data.tally = { day: today, pts: 0 };
    this.data.tally.pts += 10 + (ms <= par ? 10 : 0) + (rank === 1 ? 5 : 0);
    save(this.data);
    if (ms < prevBest && prevBest !== Infinity) this.onToast(RACE_LINES.newBest);
    this.bus.emit('raceFinish', { id: r.def.id, mode: r.mode, ms, par, rank });
  }

  /** Top 5: seeded rival times plus your own bests. */
  board(def: RaceDef, mode: RaceMode): BoardEntry[] {
    const par = this.par(def, mode);
    const rnd = mulberry32(hashStr(`${def.id}:${mode}`));
    const rivals: BoardEntry[] = [];
    for (let i = 0; i < 4; i++) {
      const wing = WINGS[Math.floor(rnd() * WINGS.length)];
      const role = RIVAL_ROLES[Math.floor(rnd() * RIVAL_ROLES.length)];
      rivals.push({ name: `${wing.name} ${role}`, ms: Math.round((par * (0.82 + rnd() * 0.5)) / 100) * 100, you: false });
    }
    const mine = (this.data.bests[`${def.id}:${mode}`] ?? []).map((e) => ({ name: e.name, ms: e.ms, you: true }));
    return [...rivals, ...mine].sort((a, b) => a.ms - b.ms).slice(0, 5);
  }

  /** Today's hostel-wing tally: rival wings get seeded daily points, your wing adds what you scored today. */
  tally(): { id: WingId; name: string; pts: number; yours: boolean }[] {
    const day = istDay();
    const rows = WINGS.map((w) => {
      const rnd = mulberry32(hashStr(`${day}:${w.id}`));
      const base = 15 + Math.floor(rnd() * 70);
      const yours = w.id === this.data.wing;
      return { id: w.id, name: w.name, pts: base + (yours && this.data.tally.day === day ? this.data.tally.pts : 0), yours };
    });
    return rows.sort((a, b) => b.pts - a.pts);
  }
}
