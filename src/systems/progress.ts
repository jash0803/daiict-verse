import { LEVELS } from '../content/quests';
import type { Bus } from './bus';
import { istDay, save, type SaveData } from './save';

export const POCKET_MONEY = 50;

export function levelOf(xp: number): number {
  let lv = 0;
  for (let i = 0; i < LEVELS.length; i++) if (xp >= LEVELS[i].xp) lv = i;
  return lv;
}

/** XP levels (Fresher → Alumni) and the ₹ wallet. */
export class Career {
  constructor(private data: SaveData, private bus: Bus) {}

  get xp() { return this.data.xp; }
  get rupees() { return this.data.rupees; }
  get level() { return levelOf(this.data.xp); }
  get levelName() { return LEVELS[this.level].name; }

  /** 0..1 progress to the next level (1 at max level). */
  get levelProgress() {
    const lv = this.level;
    if (lv >= LEVELS.length - 1) return 1;
    const a = LEVELS[lv].xp, b = LEVELS[lv + 1].xp;
    return (this.data.xp - a) / (b - a);
  }
  get nextLevelXp(): number | null {
    return this.level >= LEVELS.length - 1 ? null : LEVELS[this.level + 1].xp;
  }

  addXp(amount: number, reason: string) {
    if (amount <= 0) return;
    const before = this.level;
    this.data.xp += amount;
    save(this.data);
    this.bus.emit('xp', { amount, reason });
    for (let lv = before + 1; lv <= this.level; lv++) {
      this.earn(100 * lv, `${LEVELS[lv].name} bonus`);
      this.bus.emit('levelUp', { level: lv });
    }
  }

  earn(amount: number, reason: string) {
    if (amount <= 0) return;
    this.data.rupees += amount;
    save(this.data);
    this.bus.emit('money', { amount, reason });
  }

  /** Returns false (and spends nothing) if the balance is too low. */
  spend(amount: number, reason: string): boolean {
    if (amount > this.data.rupees) return false;
    this.data.rupees -= amount;
    this.data.stats.spent += amount;
    save(this.data);
    this.bus.emit('money', { amount: -amount, reason });
    return true;
  }

  /** First session of each IST day: a little pocket money. Returns the amount paid (0 if already paid today). */
  pocketMoney(): number {
    const today = istDay();
    if (this.data.stats.lastPocketDay === today) return 0;
    const first = this.data.stats.lastPocketDay === null;
    this.data.stats.lastPocketDay = today;
    save(this.data);
    if (first) return 0; // the starting balance covers day one
    this.earn(POCKET_MONEY, 'Pocket money');
    return POCKET_MONEY;
  }
}
