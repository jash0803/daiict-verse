/**
 * Quests & games board (owner request, 2026-12-17: "let the quest be also a popup and in that mini games are also
 * listed along with the quests they can choose").
 *
 * Opened by tapping the level/₹ card in the HUD, or with Q (there's no quest card in the HUD any more). Two tabs (owner, 2026-12-17: tabs, not stacked sections):
 *  - 📜 Quests: every unlocked quest with its current step, reward and a Track button. Tracking a quest closes
 *    the board so the waypoint shows the way. Finished quests sink to the bottom, and dailies are tagged.
 *  - 🎮 Minigames: every game the harness can load, with its blurb, your best score, where its campus spot is,
 *    and a Play button that starts it right away (`minigames.start(id, 'board')`).
 * Reuses the systems modal styles (`.sys-modal`, `.sys-card`, `.sys-quests`) plus a few rules in questBoard.css.
 * The tab you used last is remembered for the session. If no quest is open it starts on Minigames.
 * Debug: `?board=1` opens it once you enter campus, and `?board=games` opens it on the Minigames tab.
 */
import { inWindow, type Quests } from '../systems/quests';
import type { Arcade } from '../systems/arcade';
import type { Minigames } from '../minigames/harness';
import './questBoard.css';

const TEXT = {
  kicker: 'JOURNAL',
  title: 'Quests & games',
  quests: '📜 Quests',
  games: '🎮 Minigames',
  tabs: 'Quests or minigames',
  gamesNote: 'Kabhi bhi khelo. Har game ka campus pe ek spot bhi hai.',
  noQuests: 'Aaj ke saare quests ho gaye. Ab thoda khel lo 😌',
  track: 'Track', tracking: 'Tracking', done: 'Done ✓', daily: 'DAILY',
  play: 'Play',
  best: (b: string) => `Best: ${b}`,
  fresh: 'Abhi tak nahi khela',
  step: (n: number, of: number) => `Step ${n} of ${of}`,
  opens: (h: number) => `Opens ${String(h).padStart(2, '0')}:00 IST`,
  tracked: (t: string) => `Tracking: ${t}`,
};
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const BOARD_FLAG = new URLSearchParams(location.search).get('board');
type Tab = 'quests' | 'games';

export interface QuestBoardOptions {
  quests: Quests;
  arcade: Arcade;
  minigames: Minigames;
  /** After a quest is tracked (reset the waypoint). */
  onTrack: (title: string) => void;
  /** Give focus back to the canvas. */
  onClose: () => void;
  /** True while something else owns the screen (shop/events modal, a minigame, a race). */
  busy: () => boolean;
}

export class QuestBoard {
  private el: HTMLDivElement;
  private flagged = !BOARD_FLAG;
  private tab: Tab | null = BOARD_FLAG === 'games' ? 'games' : null;

  constructor(private o: QuestBoardOptions) {
    this.el = document.body.appendChild(document.createElement('div'));
    this.el.className = 'sys-modal qb-modal';
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', TEXT.title);
    this.el.hidden = true;
    this.el.addEventListener('pointerdown', (e) => { if (e.target === this.el) this.close(); });
    this.el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!b) return;
      if (b.classList.contains('sys-x')) this.close();
      else if (b.dataset.track) this.track(b.dataset.track);
      else if (b.dataset.play) this.play(b.dataset.play);
      else if (b.dataset.tab) { this.tab = b.dataset.tab as Tab; this.render(); }
    });
    addEventListener('keydown', (e) => {
      if (this.open && e.code === 'Escape') { e.stopPropagation(); this.close(); return; }
      if (e.code !== 'KeyQ' || e.repeat || e.metaKey || e.ctrlKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      if (document.getElementById('welcome') && !document.getElementById('welcome')!.hidden) return;
      this.toggle();
    }, true);
  }

  get open() { return !this.el.hidden; }

  toggle(tab?: Tab) {
    if (this.open && !tab) return this.close();
    if (this.o.busy()) return;
    if (tab) this.tab = tab;
    this.render();
    this.el.hidden = false;
    (this.el.querySelector('.sys-x') as HTMLButtonElement | null)?.focus({ preventScroll: true });
  }

  close() {
    if (!this.open) return;
    this.el.hidden = true;
    this.o.onClose();
  }

  /** Per frame from Systems (only does work for the debug flag). */
  update() {
    if (!this.flagged) { this.flagged = true; this.toggle(); }
  }

  private track(id: string) {
    const q = this.o.quests.listed().find((x) => x.quest.id === id);
    if (!q) return;
    this.o.quests.track(id);
    this.close();
    this.o.onTrack(TEXT.tracked(q.quest.text.title));
  }

  private play(id: string) {
    this.el.hidden = true; // no onClose: the harness takes focus
    this.o.minigames.start(id, 'board');
  }

  private render() {
    const trackedId = this.o.quests.tracked()?.quest.id;
    // Club quests live in the Clubs popup (K), not here; they still drive the tracker and waypoint.
    const list = this.o.quests.listed().filter((x) => !x.quest.id.startsWith('club-')).sort((a, b) => Number(a.done) - Number(b.done));
    const quests = list.map(({ quest: q, done, step }) => {
      const on = q.id === trackedId;
      const w = q.steps[step]?.window, stay = done ? null : this.o.quests.stayProgress(q);
      const live = done ? '' : w && !inWindow(this.o.quests.hour, w) ? TEXT.opens(w[0]) : stay && stay.stayed > 0 ? `${Math.floor(stay.stayed)} / ${stay.secs} s` : q.steps.length > 1 ? TEXT.step(step + 1, q.steps.length) : '';
      const stepLine = done ? q.text.blurb : `${this.o.quests.stepText(q, step)}${live ? ` · ${live}` : ''}`;
      const reward = [q.reward.xp ? `+${q.reward.xp} XP` : '', q.reward.rupees ? `+₹${q.reward.rupees}` : ''].filter(Boolean).join(' · ');
      return `<li class="${done ? 'done' : ''}${on ? ' qb-on' : ''}"><span class="ico">${done ? '✅' : on ? '📍' : '📜'}</span>
        <div><strong>${esc(q.text.title)}${q.daily ? ` <span class="pill">${TEXT.daily}</span>` : ''}</strong><span>${esc(stepLine)}</span>${reward && !done ? `<em>${reward}</em>` : ''}</div>
        ${done ? `<button disabled>${TEXT.done}</button>` : `<button data-track="${q.id}" class="${on ? 'on' : ''}">${on ? TEXT.tracking : TEXT.track}</button>`}</li>`;
    }).join('');
    const anyOpen = list.some((x) => !x.done);
    const games = this.o.arcade.catalogue().map((g) => {
      const best = g.best === null ? TEXT.fresh : TEXT.best(`${Number.isInteger(g.best) ? g.best : g.best.toFixed(1)} ${g.unit}`);
      return `<li><span class="ico">${g.icon}</span><div><strong>${esc(g.name)}</strong><span>${esc(g.blurb)}</span><em>${esc(best)} · 📍 ${esc(g.where)}</em></div>
        <button data-play="${g.id}" class="qb-play">${TEXT.play} ▶</button></li>`;
    }).join('');
    const tab: Tab = this.tab ?? (anyOpen ? 'quests' : 'games');
    const open = list.filter((x) => !x.done).length, nGames = this.o.arcade.catalogue().length;
    const tabBtn = (id: Tab, label: string, n: number) =>
      `<button type="button" role="tab" data-tab="${id}" aria-selected="${tab === id}" class="${tab === id ? 'on' : ''}">${label} <b>${n}</b></button>`;
    this.el.innerHTML = `<div class="sys-card wide qb-card">
      <header><div><small>${TEXT.kicker}</small><h2>${TEXT.title}</h2></div><button class="sys-x" aria-label="Close">✕ <kbd>Esc</kbd></button></header>
      <div class="qb-tabs" role="tablist" aria-label="${TEXT.tabs}">${tabBtn('quests', TEXT.quests, open)}${tabBtn('games', TEXT.games, nGames)}</div>
      <div class="sys-body" role="tabpanel">${tab === 'quests'
        ? `${anyOpen ? '' : `<p class="qb-note">${TEXT.noQuests}</p>`}<ul class="sys-quests sys-fests">${quests}</ul>`
        : `<p class="qb-note">${TEXT.gamesNote}</p><ul class="sys-quests sys-fests qb-games">${games}</ul>`}
      </div></div>`;
  }
}
