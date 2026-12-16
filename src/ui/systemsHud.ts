import './systems.css';

export interface JournalData {
  quests: { id: string; title: string; blurb: string; step: string; done: boolean; daily: boolean; tracked: boolean }[];
  achievements: { name: string; desc: string; icon: string; unlocked: boolean }[];
  races: { id: string; name: string; blurb: string; par: Record<'walk' | 'cycle', string>; boards: Record<'walk' | 'cycle', { name: string; time: string; you: boolean }[]> }[];
  tally: { name: string; pts: number; yours: boolean }[];
  summary: string;
  /** Festivals the player can start from the 🎉 tab. */
  fests?: { id: string; name: string; icon: string; blurb: string; live: boolean }[];
}
export interface ShopView {
  name: string;
  greeting: string;
  approx: boolean;
  items: { id: string; name: string; price: number; blurb: string; perk?: string }[];
}

type Tab = 'quests' | 'fests' | 'achievements' | 'races' | 'tally';
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** DOM for the Phase 5 systems: status chip, quest tracker, toasts, E prompt, race timer, shop and journal. */
export class SystemsHud {
  private status: HTMLDivElement;
  private tracker: HTMLDivElement;
  private toasts: HTMLDivElement;
  private prompt: HTMLButtonElement;
  private race: HTMLDivElement;
  private count: HTMLDivElement;
  private perk: HTMLDivElement;
  private shop: HTMLDivElement;
  private journal: HTMLDivElement;
  private onAct: (() => void) | null = null;
  private tab: Tab = 'quests';
  private journalData: (() => JournalData) | null = null;
  private onTrack: ((id: string) => void) | null = null;
  private onFest: ((id: string | null) => void) | null = null;
  private last = new Map<HTMLElement, string>();

  constructor(host: HTMLElement, private onClose: () => void) {
    const el = <T extends HTMLElement>(tag: string, cls: string, parent: HTMLElement = host) => {
      const e = document.createElement(tag) as T;
      e.className = cls;
      parent.appendChild(e);
      return e;
    };
    this.status = el('div', 'sys-status');
    this.tracker = el('div', 'sys-tracker');
    this.tracker.hidden = true;
    this.toasts = el('div', 'sys-toasts');
    this.toasts.setAttribute('aria-live', 'polite');
    this.prompt = el<HTMLButtonElement>('button', 'sys-prompt');
    this.prompt.hidden = true;
    this.prompt.addEventListener('click', () => this.onAct?.());
    this.race = el('div', 'sys-race');
    this.race.hidden = true;
    this.count = el('div', 'sys-count');
    this.count.hidden = true;
    this.perk = el('div', 'sys-perk');
    this.perk.hidden = true;
    const journalBtn = el<HTMLButtonElement>('button', 'sys-journal-btn');
    journalBtn.innerHTML = '📓 <span>Journal</span> <kbd>J</kbd>';
    journalBtn.addEventListener('click', () => this.toggleJournal());
    this.shop = el('div', 'sys-modal sys-shop', document.body);
    this.shop.hidden = true;
    this.journal = el('div', 'sys-modal sys-journal', document.body);
    this.journal.hidden = true;
    for (const m of [this.shop, this.journal]) {
      m.setAttribute('role', 'dialog');
      m.addEventListener('pointerdown', (e) => { if (e.target === m) this.closeModals(); });
    }
    addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && this.modalOpen) { e.stopPropagation(); this.closeModals(); }
    }, true);
  }

  get modalOpen() { return !this.shop.hidden || !this.journal.hidden; }

  private setHtml(e: HTMLElement, html: string) {
    if (this.last.get(e) === html) return;
    this.last.set(e, html);
    e.innerHTML = html;
  }

  setStatus(level: string, progress: number, xpText: string, rupees: number) {
    this.setHtml(this.status, `<strong class="sys-level">${esc(level)}</strong>
      <div class="sys-rupees">₹${rupees}</div>
      <div class="sys-xpbar"><i style="width:${Math.round(progress * 100)}%"></i></div>
      <span class="sys-xp">${esc(xpText)}</span>`);
  }

  setTracker(t: { title: string; step: string; extra?: string } | null) {
    this.tracker.hidden = !t;
    if (t) this.setHtml(this.tracker, `<small>QUEST · ${esc(t.title.toUpperCase())}</small><strong>${esc(t.step)}</strong>${t.extra ? `<em>${esc(t.extra)}</em>` : ''}`);
  }

  toast(text: string, icon = '', kind: 'info' | 'gold' | 'xp' | 'money' = 'info') {
    const t = document.createElement('div');
    t.className = `sys-toast ${kind}`;
    t.innerHTML = `${icon ? `<span class="ico">${icon}</span>` : ''}<span>${esc(text)}</span>`;
    this.toasts.prepend(t);
    while (this.toasts.children.length > 5) this.toasts.lastElementChild!.remove();
    setTimeout(() => t.classList.add('out'), kind === 'gold' ? 4200 : 2600);
    setTimeout(() => t.remove(), kind === 'gold' ? 4700 : 3100);
  }

  setPrompt(label: string | null, act: (() => void) | null) {
    this.onAct = act;
    this.prompt.hidden = !label || this.modalOpen;
    if (label) this.setHtml(this.prompt, `<kbd>E</kbd> ${esc(label)}`);
  }

  setRace(r: { name: string; time: string; cp: string } | null, countdown: string | null) {
    this.race.hidden = !r;
    if (r) this.setHtml(this.race, `<small>${esc(r.name.toUpperCase())}</small><strong>${r.time}</strong><span>${esc(r.cp)}</span>`);
    this.count.hidden = !countdown;
    if (countdown) this.setHtml(this.count, esc(countdown));
  }

  setPerk(text: string | null) {
    this.perk.hidden = !text;
    if (text) this.setHtml(this.perk, esc(text));
  }

  openShop(view: ShopView, rupees: number, onBuy: (id: string) => void) {
    this.journal.hidden = true;
    this.shop.hidden = false;
    this.last.delete(this.shop);
    this.shop.innerHTML = `<div class="sys-card">
      <header><div><small>SHOP${view.approx ? ' · LOCATION APPROXIMATE' : ''}</small><h2>${esc(view.name)}</h2><p class="greet">“${esc(view.greeting)}”</p></div>
      <div class="sys-wallet">₹<b>${rupees}</b></div><button class="sys-x" aria-label="Close">✕ <kbd>Esc</kbd></button></header>
      <ul class="sys-menu">${view.items.map((i) => `<li><div><strong>${esc(i.name)}</strong><span>${esc(i.blurb)}</span>${i.perk ? `<em>⚡ ${esc(i.perk)}</em>` : ''}</div>
        <button data-buy="${i.id}" ${i.price > rupees ? 'class="poor"' : ''}>₹${i.price}</button></li>`).join('')}</ul></div>`;
    this.shop.querySelector('.sys-x')!.addEventListener('click', () => this.closeModals());
    this.shop.querySelectorAll<HTMLButtonElement>('[data-buy]').forEach((b) => b.addEventListener('click', () => onBuy(b.dataset.buy!)));
    this.prompt.hidden = true;
  }

  /** Refresh the balance and affordability after a purchase without rebuilding the shop. */
  updateShopWallet(rupees: number, prices: Record<string, number>) {
    const w = this.shop.querySelector('.sys-wallet b');
    if (w) w.textContent = String(rupees);
    this.shop.querySelectorAll<HTMLButtonElement>('[data-buy]').forEach((b) => b.classList.toggle('poor', prices[b.dataset.buy!] > rupees));
  }

  /** Called with a festival id (or null to stop) from the Journal's Festivals tab. */
  setFestHandler(fn: (id: string | null) => void) { this.onFest = fn; }

  setJournalSource(data: () => JournalData, onTrack: (id: string) => void) {
    this.journalData = data;
    this.onTrack = onTrack;
  }

  toggleJournal() {
    if (!this.journal.hidden) return this.closeModals();
    this.shop.hidden = true;
    this.journal.hidden = false;
    this.prompt.hidden = true;
    this.renderJournal();
  }

  closeModals() {
    if (!this.modalOpen) return;
    this.shop.hidden = this.journal.hidden = true;
    this.onClose();
  }

  private renderJournal() {
    const d = this.journalData?.();
    if (!d) return;
    const tabs: [Tab, string][] = [['quests', 'Quests'], ['fests', '🎉 Festivals'], ['achievements', `Achievements ${d.achievements.filter((a) => a.unlocked).length}/${d.achievements.length}`], ['races', 'Races'], ['tally', 'Wing tally']];
    let body = '';
    if (this.tab === 'quests') {
      body = d.quests.length ? `<ul class="sys-quests">${d.quests.map((q) => `<li class="${q.done ? 'done' : ''}">
        <div><strong>${q.done ? '✓ ' : ''}${esc(q.title)}${q.daily ? ' <span class="pill">DAILY</span>' : ''}</strong><span>${esc(q.blurb)}</span>${q.done ? '' : `<em>→ ${esc(q.step)}</em>`}</div>
        ${q.done ? (q.daily ? '<small>Back tomorrow</small>' : '') : `<button data-track="${q.id}" class="${q.tracked ? 'on' : ''}">${q.tracked ? 'Tracking' : 'Track'}</button>`}</li>`).join('')}</ul>` : '<p>No quests.</p>';
    } else if (this.tab === 'fests') {
      const f = d.fests ?? [], none = !f.some((x) => x.live);
      body = `<p>Pick a fest and campus dresses up for it. A waypoint shows you where.</p><ul class="sys-quests">
        <li><span class="ico" style="font-size:22px;width:30px;text-align:center;opacity:1;flex:none">🚫</span><div><strong>No festival</strong><span>A regular day on campus.</span></div><button data-fest="" class="${none ? 'on' : ''}">${none ? 'On' : 'Stop'}</button></li>
        ${f.map((x) => `<li><span class="ico" style="font-size:22px;width:30px;text-align:center;opacity:1;flex:none">${x.icon}</span><div><strong>${esc(x.name)}</strong><span>${esc(x.blurb)}</span></div><button data-fest="${x.id}" class="${x.live ? 'on' : ''}">${x.live ? 'Live' : 'Start'}</button></li>`).join('')}</ul>`;
    } else if (this.tab === 'achievements') {
      body = `<ul class="sys-ach">${d.achievements.map((a) => `<li class="${a.unlocked ? 'on' : ''}"><span class="ico">${a.unlocked ? a.icon : '🔒'}</span><div><strong>${esc(a.name)}</strong><span>${esc(a.desc)}</span></div></li>`).join('')}</ul>`;
    } else if (this.tab === 'races') {
      body = d.races.length ? d.races.map((r) => `<section class="sys-board"><h3>${esc(r.name)}</h3><p>${esc(r.blurb)} Start at the red ring and press E.</p>
        <div class="cols">${(['walk', 'cycle'] as const).map((m) => `<div><h4>${m === 'walk' ? '🚶 On foot' : '🚲 Cycle'} <small>par ${r.par[m]}</small></h4><ol>${r.boards[m].map((e) => `<li class="${e.you ? 'you' : ''}"><span>${esc(e.name)}</span><b>${e.time}</b></li>`).join('')}</ol></div>`).join('')}</div></section>`).join('')
        : '<p>Races unlock after your first day.</p>';
    } else {
      body = `<p>Today's standings (resets at midnight IST). Finish races to score for your wing: +10 per finish, +10 under par, +5 for the top spot.</p>
        <ol class="sys-tally">${d.tally.map((t, i) => `<li class="${t.yours ? 'you' : ''}"><span>${i + 1}. ${esc(t.name)}${t.yours ? ' (you)' : ''}</span><b>${t.pts}</b></li>`).join('')}</ol>`;
    }
    this.journal.innerHTML = `<div class="sys-card wide"><header><div><small>JOURNAL</small><h2>${esc(d.summary)}</h2></div><button class="sys-x" aria-label="Close">✕ <kbd>Esc</kbd></button></header>
      <nav class="sys-tabs">${tabs.map(([t, l]) => `<button data-tab="${t}" class="${t === this.tab ? 'on' : ''}">${esc(l)}</button>`).join('')}</nav><div class="sys-body">${body}</div></div>`;
    this.journal.querySelector('.sys-x')!.addEventListener('click', () => this.closeModals());
    this.journal.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => b.addEventListener('click', () => { this.tab = b.dataset.tab as Tab; this.renderJournal(); }));
    this.journal.querySelectorAll<HTMLButtonElement>('[data-fest]').forEach((b) => b.addEventListener('click', () => { this.onFest?.(b.dataset.fest || null); this.renderJournal(); }));
    this.journal.querySelectorAll<HTMLButtonElement>('[data-track]').forEach((b) => b.addEventListener('click', () => { this.onTrack?.(b.dataset.track!); this.renderJournal(); }));
  }
}
