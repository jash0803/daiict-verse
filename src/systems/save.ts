import type { WingId } from '../content/quests';

/** Everything the Phase 5 systems remember, in one versioned localStorage blob. */
export interface SaveData {
  v: 1;
  xp: number;
  rupees: number;
  wing: WingId | null;
  freeRoam: boolean;
  /** Quest progress by quest id. `doneDay` is set for daily quests so they come back the next IST day. */
  quests: Record<string, { step: number; done: boolean; doneDay?: string; stayed?: number }>;
  /** Quest shown in the tracker (null = pick automatically). */
  tracked: string | null;
  /** Achievement id → unlock time (ms). */
  achievements: Record<string, number>;
  /** `${raceId}:${mode}` → the player's own best times (ms), best first. */
  bests: Record<string, { name: string; ms: number; at: number }[]>;
  /** Daily wing tally: the player's own points for their wing today. */
  tally: { day: string; pts: number };
  stats: {
    walked: number;
    cycled: number;
    spent: number;
    buys: Record<string, number>; // item id → count
    shops: Record<string, number>; // shop id → count
    visited: string[];
    races: number;
    lastPocketDay: string | null;
  };
}

const KEY = 'daiict-verse:progress';
export const START_RUPEES = 150;

export function fresh(): SaveData {
  return {
    v: 1, xp: 0, rupees: START_RUPEES, wing: null, freeRoam: false, quests: {}, tracked: null, achievements: {}, bests: {},
    tally: { day: '', pts: 0 },
    stats: { walked: 0, cycled: 0, spent: 0, buys: {}, shops: {}, visited: [], races: 0, lastPocketDay: null },
  };
}

export function load(): SaveData {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (raw && raw.v === 1) {
      const base = fresh();
      return { ...base, ...raw, tally: { ...base.tally, ...raw.tally }, stats: { ...base.stats, ...raw.stats } };
    }
  } catch { /* corrupt save: start over */ }
  return fresh();
}

let timer = 0;
/** Debounced write; call as often as you like. */
export function save(data: SaveData, now = false) {
  clearTimeout(timer);
  const write = () => localStorage.setItem(KEY, JSON.stringify(data));
  if (now) write();
  else timer = window.setTimeout(write, 400);
}

export function reset() { localStorage.removeItem(KEY); }

/** Today's date in IST as YYYY-MM-DD (daily quests, pocket money and the wing tally roll over at IST midnight). */
export function istDay(date = new Date()): string {
  return new Date(date.getTime() + 5.5 * 3600e3).toISOString().slice(0, 10);
}
