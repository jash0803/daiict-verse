import { QUEST_TEXT, WINGS, TOASTS } from '../content/quests';
import type { Bus } from './bus';
import type { Career } from './progress';
import { FB_IDS, LT_IDS, type Place, type Places } from './places';
import { istDay, save, type SaveData } from './save';

type StepKind = 'arrive' | 'interact' | 'stay' | 'buy' | 'race';
interface StepDef {
  kind: StepKind;
  /** Place ids that satisfy this step (any one of them). */
  targets: (d: SaveData) => string[];
  /** Seconds to stay (kind 'stay'). */
  secs?: number;
  /** IST hours [from, to); wraps past midnight when from > to. */
  window?: [number, number];
  /** Item id that must be bought (kind 'buy'); any item if unset. */
  item?: string;
  /** Race id (kind 'race'). */
  race?: string;
  /** Extra XP on completing this step. */
  bonus?: (hour: number) => number;
}
interface QuestDef {
  id: string;
  text: { title: string; blurb: string; steps: readonly string[] };
  steps: StepDef[];
  reward: { xp: number; rupees: number };
  daily?: boolean;
  /** Only after the first-day chain. */
  freeRoam?: boolean;
}

/** Class periods (IST): reaching an LT then earns bonus XP. */
const inClass = (h: number) => (h >= 8 && h < 13) || (h >= 14 && h < 18);
export const inWindow = (h: number, w?: [number, number]) => !w || (w[0] <= w[1] ? h >= w[0] && h < w[1] : h >= w[0] || h < w[1]);
const wingPlace = (d: SaveData) => [`wing-${d.wing ?? 'A'}`];

export const QUESTS: QuestDef[] = [
  {
    id: 'first-day', text: QUEST_TEXT.firstDay, reward: { xp: 150, rupees: 100 },
    steps: [
      { kind: 'interact', targets: () => ['gate'] },
      { kind: 'arrive', targets: wingPlace },
      { kind: 'arrive', targets: () => LT_IDS, bonus: (h) => (inClass(h) ? 40 : 0) },
      { kind: 'buy', targets: () => ['cafeteria'] },
    ],
  },
  { id: 'kaka', text: QUEST_TEXT.kaka, daily: true, freeRoam: true, reward: { xp: 40, rupees: 0 }, steps: [{ kind: 'buy', targets: () => ['kakas'], item: 'maggi' }] },
  { id: 'library', text: QUEST_TEXT.library, daily: true, freeRoam: true, reward: { xp: 60, rupees: 20 }, steps: [{ kind: 'stay', targets: () => ['rc'], secs: 60 }] },
  { id: 'sunset', text: QUEST_TEXT.sunset, daily: true, freeRoam: true, reward: { xp: 80, rupees: 30 }, steps: [{ kind: 'arrive', targets: () => ['pond'], window: [17, 19] }] },
  {
    id: 'faculty', text: QUEST_TEXT.faculty, freeRoam: true, reward: { xp: 120, rupees: 50 },
    steps: FB_IDS.map((id) => ({ kind: 'arrive' as const, targets: () => [id] })),
  },
  { id: 'night-owl', text: QUEST_TEXT.nightOwl, daily: true, freeRoam: true, reward: { xp: 60, rupees: 0 }, steps: [{ kind: 'buy', targets: () => ['nescafe'], item: 'coffee', window: [22, 4] }] },
  { id: 'oat', text: QUEST_TEXT.oat, freeRoam: true, reward: { xp: 40, rupees: 20 }, steps: [{ kind: 'stay', targets: () => ['oat'], secs: 30 }] },
  { id: 'gate-dash', text: QUEST_TEXT.gateDash, freeRoam: true, reward: { xp: 80, rupees: 40 }, steps: [{ kind: 'race', targets: () => ['gate'], race: 'gate' }] },
];

export interface TrackedStep { quest: QuestDef; step: number; text: string; targets: Place[] }

const STEP_XP = 15;

export class Quests {
  private dayCheck = 0;

  constructor(private data: SaveData, private bus: Bus, private career: Career, private places: Places, private onToast: (t: string) => void) {
    bus.on('purchase', ({ shop, item }) => {
      for (const q of this.active()) {
        const s = q.steps[this.state(q).step];
        if (s.kind === 'buy' && s.targets(this.data).includes(shop) && (!s.item || item.includes(s.item)) && inWindow(this.hour, s.window)) this.advance(q);
      }
    });
    bus.on('raceFinish', ({ id }) => {
      for (const q of this.active()) {
        const s = q.steps[this.state(q).step];
        if (s.kind === 'race' && s.race === id) this.advance(q);
      }
    });
  }

  hour = 12;

  state(q: QuestDef) {
    return (this.data.quests[q.id] ??= { step: 0, done: false });
  }

  /** Unlocked and not finished (today, for dailies). */
  active(): QuestDef[] {
    return QUESTS.filter((q) => (!q.freeRoam || this.data.freeRoam) && !this.state(q).done);
  }

  /** Quests to list in the journal. */
  listed(): { quest: QuestDef; done: boolean; step: number }[] {
    return QUESTS.filter((q) => !q.freeRoam || this.data.freeRoam).map((q) => ({ quest: q, done: this.state(q).done, step: this.state(q).step }));
  }

  stepText(q: QuestDef, step: number) {
    const wing = WINGS.find((w) => w.id === this.data.wing)?.name ?? 'your wing';
    return (q.text.steps[step] ?? '').replace('{wing}', wing);
  }

  tracked(): TrackedStep | null {
    const act = this.active();
    const q = act.find((x) => x.id === this.data.tracked) ?? act[0];
    if (!q) return null;
    const step = this.state(q).step;
    const s = q.steps[step];
    const targets = s.targets(this.data).map((id) => this.places.get(id)).filter((p): p is Place => !!p);
    return { quest: q, step, text: this.stepText(q, step), targets };
  }

  track(id: string | null) { this.data.tracked = id; save(this.data); }

  /** Per frame. Returns the interact prompt (if the player stands where an 'interact' step happens). */
  update(dt: number, x: number, z: number, hour: number): { quest: string; place: string } | null {
    this.hour = hour;
    if ((this.dayCheck -= dt) <= 0) {
      this.dayCheck = 5;
      const day = istDay();
      for (const q of QUESTS) {
        const s = this.state(q);
        if (q.daily && s.done && s.doneDay !== day) Object.assign(s, { step: 0, done: false, stayed: 0 });
      }
    }
    let prompt: { quest: string; place: string } | null = null;
    for (const q of this.active()) {
      const st = this.state(q);
      const s = q.steps[st.step];
      if (!inWindow(hour, s.window)) continue;
      const here = s.targets(this.data).find((id) => { const p = this.places.get(id); return p && this.places.inside(p, x, z); });
      if (s.kind === 'arrive' && here) this.advance(q);
      else if (s.kind === 'stay') {
        st.stayed = here ? (st.stayed ?? 0) + dt : 0;
        if ((st.stayed ?? 0) >= (s.secs ?? 30)) { st.stayed = 0; this.advance(q); }
      } else if (s.kind === 'interact' && here && !prompt) prompt = { quest: q.id, place: here };
    }
    return prompt;
  }

  /** Seconds stayed so far on a 'stay' step (for the tracker). */
  stayProgress(q: QuestDef): { stayed: number; secs: number } | null {
    const s = q.steps[this.state(q).step];
    return s.kind === 'stay' ? { stayed: this.state(q).stayed ?? 0, secs: s.secs ?? 30 } : null;
  }

  interact(questId: string) {
    const q = QUESTS.find((x) => x.id === questId);
    if (q && q.steps[this.state(q).step].kind === 'interact') this.advance(q);
  }

  private advance(q: QuestDef) {
    const st = this.state(q);
    const s = q.steps[st.step];
    this.career.addXp(STEP_XP + (s.bonus?.(this.hour) ?? 0), q.text.title);
    st.step++;
    if (st.step >= q.steps.length) {
      st.done = true;
      st.step = q.steps.length - 1;
      if (q.daily) st.doneDay = istDay();
      if (q.id === 'first-day') this.data.freeRoam = true;
      this.onToast(TOASTS.questDone(q.text.title));
      this.career.addXp(q.reward.xp, q.text.title);
      this.career.earn(q.reward.rupees, q.text.title);
      if (this.data.tracked === q.id) this.data.tracked = null;
      this.bus.emit('questDone', { id: q.id });
    } else this.bus.emit('questStep', { id: q.id, step: st.step });
    save(this.data);
  }
}
