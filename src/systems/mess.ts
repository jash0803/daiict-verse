import * as THREE from 'three';
import { MEAL_HOURS, MEAL_ICON, MEAL_NAME, MESS, MESS_LINES, MESS_TEXT, type Day, type Meal } from '../content/mess';
import { STAFF_LINES, pick } from '../content/lines';
import type { Places } from './places';

const DAYS: Day[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MEALS: Meal[] = ['breakfast', 'lunch', 'snacks', 'dinner'];
const STALE_DAYS = 14;
const SHOW_M = 70; // same range as the building name tags
const BOARD_Y = 3;

export interface MessNow { meal: Meal; day: Day; dishes: string; serving: boolean; tomorrow: boolean; stale: boolean }

/** IST day of the week, independent of the browser's time zone. `hour` (IST) past midnight is already today. */
function istDay(): number { return new Date(Date.now() + 5.5 * 3600e3).getUTCDay(); }
function istDate(): number { const d = new Date(Date.now() + 5.5 * 3600e3); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); }
const clock = (h: number) => { const hh = Math.floor(h), mm = Math.round((h - hh) * 60); return `${((hh + 11) % 12) + 1}${mm ? `:${String(mm).padStart(2, '0')}` : ''} ${hh < 12 ? 'AM' : 'PM'}`; };

/**
 * F1 mess-menu: picks today's meal from src/content/mess.ts by IST day and hour, shows it as a small tag under
 * the Cafeteria door (a floating menu board under its name label), and mixes it into what the canteen staff say (STAFF_LINES.canteen, used by People).
 * Debug: `?mess=lunch`, `?mess=sat:dinner`, `?mess=old` (force the "menu may be old" note); combine with commas.
 */
export class Mess {
  private el: HTMLDivElement;
  private at: THREE.Vector3 | null = null;
  private v = new THREE.Vector3();
  private baseLines = [...STAFF_LINES.canteen];
  private key = '';
  private timer = 0;
  private force: { meal?: Meal; day?: Day; old?: boolean } = {};
  current: MessNow | null = null;

  constructor(root: HTMLElement, private camera: THREE.Camera, places: Places) {
    // A menu board at the Cafeteria's front door, at eye level, so it sits mid-screen on phones (not under the HUD).
    const cafe = places.get('cafeteria');
    if (cafe) this.at = new THREE.Vector3(cafe.door[0], BOARD_Y, cafe.door[1]);
    this.el = document.createElement('div');
    this.el.className = 'tag';
    this.el.hidden = true;
    Object.assign(this.el.style, {
      font: "600 11px 'DM Sans', sans-serif", background: 'rgba(255, 248, 230, 0.92)', color: '#2b211b',
      whiteSpace: 'normal', maxWidth: 'min(240px, 60vw)', textAlign: 'center', lineHeight: '1.3', padding: '4px 10px',
    });
    root.appendChild(this.el);

    for (const tok of (new URLSearchParams(location.search).get('mess') ?? '').toLowerCase().split(',')) {
      const [a, b] = tok.split(':');
      if (tok === 'old') this.force.old = true;
      else if (b) { if (DAYS.includes(a as Day)) this.force.day = a as Day; if (MEALS.includes(b as Meal)) this.force.meal = b as Meal; }
      else if (MEALS.includes(a as Meal)) this.force.meal = a as Meal;
      else if (DAYS.includes(a as Day)) this.force.day = a as Day;
    }
  }

  /** The meal being served now, or the next one coming up. `hour` is the game's IST hour (respects ?hour=). */
  pick(hour: number): MessNow {
    const today = DAYS.indexOf(this.force.day ?? DAYS[istDay()]);
    const stale = !!this.force.old || (istDate() - Date.parse(MESS.updated)) / 86400e3 > STALE_DAYS;
    const at = (meal: Meal, d: number, serving: boolean, tomorrow: boolean): MessNow =>
      ({ meal, day: DAYS[d], dishes: MESS.week[DAYS[d]][meal], serving, tomorrow, stale });
    if (this.force.meal) return at(this.force.meal, today, true, false);
    for (const m of MEALS) {
      const [open, close] = MEAL_HOURS[m];
      if (hour >= open && hour < close) return at(m, today, true, false);
      if (hour < open) return at(m, today, false, false);
    }
    return at('breakfast', (today + 1) % 7, false, true);
  }

  update(dt: number, hour: number, px: number, pz: number) {
    if ((this.timer -= dt) <= 0) {
      this.timer = 20;
      const n = (this.current = this.pick(hour));
      const key = `${n.day}:${n.meal}:${n.serving}:${n.stale}`;
      if (key !== this.key) this.refresh(n, key);
    }
    const el = this.el, at = this.at;
    if (!at) return;
    const d = Math.hypot(at.x - px, at.z - pz);
    if (d > SHOW_M) { el.hidden = true; return; }
    this.v.copy(at).project(this.camera);
    if (this.v.z > 1 || Math.abs(this.v.x) > 1.1 || Math.abs(this.v.y) > 1.1) { el.hidden = true; return; }
    el.hidden = false;
    // Phones: the HUD cards cover the top ~30% of a portrait screen, so keep the board below them.
    const y = ((1 - this.v.y) / 2) * innerHeight, minY = innerWidth < 700 ? innerHeight * 0.3 : 0;
    el.style.transform = `translate(-50%, -100%) translate(${((this.v.x + 1) / 2) * innerWidth}px, ${Math.max(y, minY)}px)`;
    el.style.opacity = String(Math.min(1, (SHOW_M - d) / 20));
  }

  hide() { this.el.hidden = true; }

  private refresh(n: MessNow, key: string) {
    this.key = key;
    const text = n.serving ? MESS_TEXT.now(n.meal, n.dishes) : MESS_TEXT.next(n.meal, clock(MEAL_HOURS[n.meal][0]), n.dishes, n.tomorrow);
    this.el.textContent = `${MEAL_ICON[n.meal]} ${text}${n.stale ? ` · ⚠️ ${MESS_TEXT.old}` : ''}`;
    // Canteen staff: half their lines become about the menu (People picks from this array each time they talk).
    const fill = (s: string) => { const t = s.replace('{meal}', MEAL_NAME[n.meal]).replace('{dishes}', n.dishes.toLowerCase()); return t[0].toUpperCase() + t.slice(1); };
    const menu = (n.serving ? MESS_LINES.now : MESS_LINES.next).map(fill);
    if (n.stale) menu.push(MESS_LINES.old);
    STAFF_LINES.canteen.length = 0;
    STAFF_LINES.canteen.push(...this.baseLines, ...menu, ...menu);
    if (import.meta.env.DEV) Object.assign(window, { __mess: { ...n, line: pick(menu) } });
  }
}
