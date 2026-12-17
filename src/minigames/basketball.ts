/**
 * 🏀 Basketball (`?game=basketball`, or the 🏀 ring at centre court on the north basketball court).
 * 45 seconds of shooting from anywhere. Make one and you jump to a new random spot, miss and you shoot again from the
 * same spot. Inside the arc is 2, outside is 3. Three makes in a row and you're 🔥 ON FIRE: every basket counts double and the
 * green window gets a bit wider until you miss. A shot that leaves your hand before 0.0 and goes in is a BUZZER
 * BEATER, +3 bonus.
 *
 * Shooting (meter, aim ring, keys) is the shared engine in ./hoops/court.ts.
 * Debug: `?game=basketball&hoops=bot`.
 */
import type { Minigame, MinigameContext } from './types';
import { CALL, Court, MADE, type Outcome } from './hoops/court';

const TEXT = {
  name: 'Basketball',
  intro: '45 seconds. Andar 2, bahar 3. Teen lagaatar = 🔥 double points!',
  spot: (three: boolean, d: number) => `${three ? '3-pointer' : '2-pointer'} · ${d.toFixed(1)} m`,
  fire: ['ON FIRE! 🔥 Ab sab double', 'Haath garam hai! 🔥'],
  cold: ['Fire bujh gaya 🧯', 'Streak toot gayi'],
  buzzer: 'BUZZER BEATER! 📣 +3',
  end: (s: number) => s >= 60 ? 'Clutch legend! 🏆' : s >= 35 ? 'Badhiya run! 🔥' : s >= 15 ? 'Accha tha. Ek aur round?' : 'Rim aaj naraz hai 😅',
};
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const BOT = new URLSearchParams(location.search).get('hoops') === 'bot';
const CLOCK = 45, FIRE_AT = 3, BUZZER_BONUS = 3;

export function create(ctx: MinigameContext): Minigame {
  const court = new Court(ctx, { court: 'north', end: 1, bot: BOT });
  const baseSweet = court.sweet;
  const ui = document.createElement('div');
  ui.innerHTML = `<div class="hp-clock">45.0</div><div class="hp-tag"></div>`;
  const clockEl = ui.querySelector<HTMLDivElement>('.hp-clock')!;
  const tagEl = ui.querySelector<HTMLDivElement>('.hp-tag')!;

  let phase: 'intro' | 'play' | 'done' = 'intro';
  let t = 0, clock = CLOCK, pending = false;
  let points = 0, made = 0, taken = 0, streak = 0, best = 0, threes = 0, buzzer = false;
  let worth = 2;

  const onFire = () => streak >= FIRE_AT;
  const hud = () => ctx.hud(`🏀 ${points} pts${onFire() ? ' · 🔥' : streak ? ` · ${streak} in a row` : ''}`);
  const newSpot = () => {
    // Biased towards mid-range and threes: further = more points, but harder.
    const d = 2.8 + Math.random() * 4.9, a = (Math.random() - 0.5) * 140;
    court.setSpot(d, a);
    worth = court.isThree ? 3 : 2;
    tagEl.textContent = TEXT.spot(worth === 3, d);
  };

  const onResult = (o: Outcome, tag: unknown) => {
    pending = false;
    const late = clock <= 0, released = tag as { worth: number; fire: boolean; live: boolean };
    if (MADE(o)) {
      made++; streak++; best = Math.max(best, streak);
      if (released.worth === 3) threes++;
      let p = released.worth * (released.fire ? 2 : 1);
      if (late && released.live) { p += BUZZER_BONUS; buzzer = true; court.call(TEXT.buzzer, 'fire'); }
      else court.call(released.fire ? `${CALL[o]} ×2` : CALL[o], released.fire ? 'fire' : 'make');
      points += p;
      if (streak === FIRE_AT) ctx.toast(pick(TEXT.fire), '🔥');
      if (!late) newSpot();
    } else {
      if (onFire()) ctx.toast(pick(TEXT.cold), '🧯');
      streak = 0;
      court.call(CALL[o]);
    }
    court.sweet = onFire() ? baseSweet * 1.25 : baseSweet;
    court.style(onFire() ? 'fire' : 'plain');
    hud();
  };

  return {
    name: TEXT.name, icon: '🏀', unit: 'pts',
    enter() {
      court.enter();
      ctx.root.appendChild(ui);
      newSpot();
      hud();
      ctx.toast(TEXT.intro, '🏀');
    },

    update(dt, _time, input) {
      t += dt;
      if (phase === 'intro' && t > 1.2) phase = 'play';
      if (phase === 'play') {
        clock = Math.max(0, clock - dt);
        if (clock <= 0) { phase = 'done'; t = 0; tagEl.textContent = TEXT.end(points); }
      }
      court.update(dt, input, phase === 'play' && !pending, { worth, fire: onFire(), live: true }, () => { pending = true; taken++; hud(); }, onResult);
      clockEl.textContent = clock.toFixed(1);
      clockEl.classList.toggle('low', clock < 10 && phase !== 'done');
      if (phase === 'done' && !court.inAir && t > 1.4) { phase = 'intro'; t = -1e9; ctx.finish(); }
    },

    camera: (cam, dt) => court.camera(cam, dt),
    exit() { court.exit(); ui.remove(); },
    score: () => ({ score: points, detail: `${made}/${taken} made · ${threes} threes · best streak ${best}${buzzer ? ' · buzzer beater 📣' : ''}` }),
    reward: (s) => ({ rupees: Math.min(80, 6 + s), xp: 20 + Math.min(60, s) }),
  };
}
