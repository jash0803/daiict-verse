import './systems.css';

/** Festivals the player can start from the Events panel. */
export type EventsData = { id: string; name: string; icon: string; blurb: string; live: boolean }[];
export interface ShopView {
  name: string;
  greeting: string;
  approx: boolean;
  items: { id: string; name: string; price: number; blurb: string; perk?: string }[];
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** DOM for the Phase 5 systems: status chip, quest tracker, toasts, E prompt, race timer, shop and events. */
export class SystemsHud {
  private status: HTMLDivElement;
  /** Level, ₹ and XP; the quest line sits under it in the same card. */
  private statMain: HTMLDivElement;
  private tracker: HTMLDivElement;
  /** Compact card under the status chip; main.ts moves the tour and waypoint chips in here. */
  readonly infoSlot: HTMLDivElement;
  private toasts: HTMLDivElement;
  private prompt: HTMLButtonElement;
  private race: HTMLDivElement;
  private count: HTMLDivElement;
  private perk: HTMLDivElement;
  private shop: HTMLDivElement;
  private events: HTMLDivElement;
  private onAct: (() => void) | null = null;
  private eventsData: (() => EventsData) | null = null;
  private onFest: ((id: string | null) => void) | null = null;
  private onTracker: (() => void) | null = null;
  private last = new Map<HTMLElement, string>();

  constructor(host: HTMLElement, private onClose: () => void) {
    const el = <T extends HTMLElement>(tag: string, cls: string, parent: HTMLElement = host) => {
      const e = document.createElement(tag) as T;
      e.className = cls;
      parent.appendChild(e);
      return e;
    };
    // Top-left column: status card, then one compact card holding the quest + tour + waypoint lines.
    const stack = el('div', 'hud-stack');
    this.status = el('div', 'sys-status', stack);
    this.statMain = el('div', 'sys-stat-main', this.status);
    this.infoSlot = el('div', 'hud-info', stack);
    this.tracker = el('div', 'sys-tracker sys-qline', this.status); // one quest line at the bottom of the level card (owner 2026-12-17)
    this.tracker.hidden = true;
    this.tracker.setAttribute('role', 'button');
    this.tracker.title = 'Quests & games (Q)';
    this.tracker.addEventListener('click', () => this.onTracker?.());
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
    const eventsBtn = el<HTMLButtonElement>('button', 'sys-events-btn');
    eventsBtn.innerHTML = '<span class="ico">🎉</span> <span>Events</span> <kbd>E</kbd>';
    eventsBtn.addEventListener('click', () => this.toggleEvents());
    this.shop = el('div', 'sys-modal sys-shop', document.body);
    this.shop.hidden = true;
    this.events = el('div', 'sys-modal sys-events', document.body);
    this.events.hidden = true;
    for (const m of [this.shop, this.events]) {
      m.setAttribute('role', 'dialog');
      m.addEventListener('pointerdown', (e) => { if (e.target === m) this.closeModals(); });
    }
    addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && this.modalOpen) { e.stopPropagation(); this.closeModals(); }
    }, true);
  }

  get modalOpen() { return !this.shop.hidden || !this.events.hidden; }

  private setHtml(e: HTMLElement, html: string) {
    if (this.last.get(e) === html) return;
    this.last.set(e, html);
    e.innerHTML = html;
  }

  setStatus(level: string, progress: number, xpText: string, rupees: number) {
    this.setHtml(this.statMain, `<strong class="sys-level">${esc(level)} <kbd title="Quests & games">Q</kbd></strong>
      <div class="sys-rupees">₹${rupees}</div>
      <div class="sys-xpbar"><i style="width:${Math.round(progress * 100)}%"></i></div>
      <span class="sys-xp">${esc(xpText)}</span>`);
  }

  setTracker(t: { title: string; step: string; extra?: string; of?: string } | null) {
    this.tracker.hidden = !t;
    if (t) {
      this.setHtml(this.tracker, `📍 ${esc(t.step)}${t.extra ? ` <em>· ${esc(t.extra)}</em>` : ''}`);
      this.tracker.title = `${t.title}: ${t.step}${t.extra ? ` · ${t.extra}` : ''} (Q for quests & games)`;
    }
    this.tracker.classList.toggle('multi', !!t?.of);
  }

  /** Tapping the tracker (switches which quest is tracked). */
  setTrackerHandler(fn: () => void) { this.onTracker = fn; }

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
    if (label) this.setHtml(this.prompt, `<kbd>I</kbd> ${esc(label)}`);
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
    this.events.hidden = true;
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

  /** Called with a festival id (or null to stop) from the Events panel. */
  setFestHandler(fn: (id: string | null) => void) { this.onFest = fn; }

  setEventsSource(data: () => EventsData) { this.eventsData = data; }

  toggleEvents() {
    if (!this.events.hidden) return this.closeModals();
    this.shop.hidden = true;
    this.events.hidden = false;
    this.prompt.hidden = true;
    this.renderEvents();
  }

  closeModals() {
    if (!this.modalOpen) return;
    this.shop.hidden = this.events.hidden = true;
    this.onClose();
  }

  private renderEvents() {
    const f = this.eventsData?.();
    if (!f) return;
    const none = !f.some((x) => x.live);
    const row = (icon: string, name: string, blurb: string, id: string, on: boolean, label: string) =>
      `<li><span class="ico">${icon}</span><div><strong>${esc(name)}</strong><span>${esc(blurb)}</span></div><button data-fest="${id}" class="${on ? 'on' : ''}">${label}</button></li>`;
    this.events.innerHTML = `<div class="sys-card wide"><header><div><small>EVENTS</small><h2>What's on campus</h2></div><button class="sys-x" aria-label="Close">✕ <kbd>Esc</kbd></button></header>
      <div class="sys-body"><p>Pick a fest and campus dresses up for it. A waypoint shows you where.</p><ul class="sys-quests sys-fests">
        ${row('🚫', 'No festival', 'A regular day on campus.', '', none, none ? 'On' : 'Stop')}
        ${f.map((x) => row(x.icon, x.name, x.blurb, x.id, x.live, x.live ? 'Live' : 'Start')).join('')}</ul></div></div>`;
    this.events.querySelector('.sys-x')!.addEventListener('click', () => this.closeModals());
    this.events.querySelectorAll<HTMLButtonElement>('[data-fest]').forEach((b) => b.addEventListener('click', () => { this.onFest?.(b.dataset.fest || null); this.renderEvents(); }));
  }
}
