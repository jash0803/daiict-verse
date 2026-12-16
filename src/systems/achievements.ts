import { ACHIEVEMENT_TEXT, LEVELS, SHOPS, TOASTS } from '../content/quests';
import type { Bus } from './bus';
import type { Career } from './progress';
import type { Races } from './races';
import { save, type SaveData } from './save';

interface Def { id: keyof typeof ACHIEVEMENT_TEXT; test: (d: SaveData) => boolean; xp: number; rupees: number }

const q = (d: SaveData, id: string) => !!d.quests[id] && (d.quests[id].done || d.quests[id].step > 0);

export class Achievements {
  readonly defs: Def[];
  /** Flags set from events that the save stats don't capture directly. */
  private flags = new Set<string>();

  constructor(private data: SaveData, bus: Bus, private career: Career, races: Races, private onToast: (t: string, icon: string) => void) {
    const d = data;
    this.defs = [
      { id: 'firstSteps', test: () => d.stats.walked + d.stats.cycled >= 100, xp: 10, rupees: 0 },
      { id: 'idVerified', test: () => q(d, 'first-day'), xp: 20, rupees: 0 },
      { id: 'homeWing', test: () => !!d.quests['first-day'] && (d.quests['first-day'].done || d.quests['first-day'].step >= 2), xp: 30, rupees: 20 },
      { id: 'freeRoam', test: () => d.freeRoam, xp: 50, rupees: 50 },
      { id: 'neverLate', test: () => this.flags.has('neverLate'), xp: 80, rupees: 40 },
      { id: 'maggiMonk', test: () => (d.stats.buys.maggi ?? 0) >= 5, xp: 60, rupees: 0 },
      { id: 'shopHopper', test: () => SHOPS.every((s) => (d.stats.shops[s.id] ?? 0) > 0), xp: 100, rupees: 50 },
      { id: 'bigSpender', test: () => d.stats.spent >= 1000, xp: 100, rupees: 100 },
      { id: 'twoWheels', test: () => d.stats.cycled >= 5000, xp: 80, rupees: 30 },
      { id: 'explorer', test: () => d.stats.visited.length >= 20, xp: 120, rupees: 60 },
      { id: 'goldenHour', test: () => !!d.quests.sunset?.doneDay, xp: 40, rupees: 0 },
      { id: 'nightOwl', test: () => !!d.quests['night-owl']?.doneDay, xp: 40, rupees: 0 },
      { id: 'podium', test: () => this.flags.has('podium'), xp: 100, rupees: 50 },
      { id: 'wingPride', test: () => !!d.wing && races.tally()[0]?.yours === true && d.tally.pts > 0, xp: 100, rupees: 50 },
      { id: 'alumni', test: () => d.xp >= LEVELS[LEVELS.length - 1].xp, xp: 0, rupees: 500 },
      { id: 'festTee', test: () => !!d.quests.synapse?.done, xp: 50, rupees: 0 }, // D2 synapse; B2 gives the fest tee
      { id: 'clubJoined', test: () => Object.keys(d.quests).some((k) => k.startsWith('club-') && d.quests[k].done), xp: 50, rupees: 0 }, // D9 clubs
      { id: 'clubHopper', test: () => Object.keys(d.quests).filter((k) => k.startsWith('club-') && d.quests[k].done).length >= 3, xp: 100, rupees: 50 },
    ];
    bus.on('raceFinish', ({ id, ms, par, rank }) => {
      if (id === 'bell' && ms <= par) this.flags.add('neverLate');
      if (rank === 1) this.flags.add('podium');
      this.check();
    });
    for (const ev of ['questStep', 'questDone', 'purchase', 'arrive', 'levelUp', 'moved'] as const) bus.on(ev, () => this.check());
  }

  unlocked(id: string) { return id in this.data.achievements; }

  check() {
    for (const a of this.defs) {
      if (this.unlocked(a.id) || !a.test(this.data)) continue;
      this.data.achievements[a.id] = Date.now();
      save(this.data);
      const t = ACHIEVEMENT_TEXT[a.id];
      this.onToast(TOASTS.achievement(t.name), t.icon);
      this.career.addXp(a.xp, t.name);
      this.career.earn(a.rupees, t.name);
    }
  }
}
