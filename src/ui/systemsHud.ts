import './systems.css';
import { COMMITTEES, type CommitteeId } from '../content/events';

/** Festivals the player can start from the Events panel. */
export type EventsData = { id: string; name: string; icon: string; blurb: string; color: string; committee: CommitteeId; live: boolean }[];
export interface ShopView {
  name: string;
  greeting: string;
  approx: boolean;
  items: { id: string; name: string; price: number; blurb: string; perk?: string }[];
}

type ToastKind = 'info' | 'gold' | 'xp' | 'money';
interface ToastMsg { text: string; icon: string; kind: ToastKind }

/** Same breakpoint as the phone HUD in systems.css / style.css. */
const PHONE = matchMedia('(max-width: 720px), (pointer: coarse)');

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** DOM for the Phase 5 systems: status chip, quest tracker, toasts, E prompt, shop and events. */
export class SystemsHud {
  private status: HTMLDivElement;
  /** Level, ₹ and XP; the quest line sits under it in the same card. */
  private statMain: HTMLDivElement;
  private tracker: HTMLDivElement;
  /** Compact card under the status chip; main.ts moves the tour and waypoint chips in here. */
  readonly infoSlot: HTMLDivElement;
  private toasts: HTMLDivElement;
  private prompt: HTMLButtonElement;
  private perk: HTMLDivElement;
  private shop: HTMLDivElement;
  private events: HTMLDivElement;
  private onAct: (() => void) | null = null;
  private eventsData: (() => EventsData) | null = null;
  private onFest: ((id: string | null) => void) | null = null;
  private onTracker: (() => void) | null = null;
  private onClubs: (() => void) | null = null;
  private onModal: (() => void) | null = null;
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
    const top = el('div', 'hud-top', stack); // level card | Events + Clubs
    this.status = el('div', 'sys-status', top);
    const actions = el('div', 'hud-actions', top);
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
    this.perk = el('div', 'sys-perk');
    this.perk.hidden = true;
    const eventsBtn = el<HTMLButtonElement>('button', 'sys-events-btn', actions);
    eventsBtn.innerHTML = '<span class="ico">🎉</span> <span>Events</span> <kbd>J</kbd>';
    eventsBtn.title = 'Events & festivals (J)';
    eventsBtn.addEventListener('click', () => this.toggleEvents());
    const clubsBtn = el<HTMLButtonElement>('button', 'sys-clubs-btn', actions);
    clubsBtn.innerHTML = '<span class="ico">🎪</span> <span>Clubs</span> <kbd>K</kbd>';
    clubsBtn.title = 'Clubs (K)';
    clubsBtn.addEventListener('click', () => this.onClubs?.());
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

  /** The Clubs button (opens the clubs directory, owned by systems/clubs.ts). */
  setClubsHandler(fn: () => void) { this.onClubs = fn; }
  /** Called before the shop or Events panel opens, so other panels can close. */
  setModalOpenHandler(fn: () => void) { this.onModal = fn; }

  /** Tapping the tracker (switches which quest is tracked). */
  setTrackerHandler(fn: () => void) { this.onTracker = fn; }

  /** One moment, one card: everything raised in the same tick is shown together, and its XP and ₹
   *  (step + reward + bonuses) are added up under the biggest message. */
  private batch: { msgs: ToastMsg[]; xp: number; rupees: number; reason: string } | null = null;

  toast(text: string, icon = '', kind: ToastKind = 'info') {
    this.pending().msgs.push({ text, icon, kind });
  }

  reward(xp: number, rupees: number, reason: string) {
    const b = this.pending();
    b.xp += xp;
    b.rupees += rupees;
    if (rupees) b.reason = reason; // names the card when no message came with the reward
  }

  private pending() {
    if (!this.batch) {
      this.batch = { msgs: [], xp: 0, rupees: 0, reason: '' };
      queueMicrotask(() => this.flush());
    }
    return this.batch;
  }

  private flush() {
    const { msgs, xp, rupees, reason } = this.batch!;
    this.batch = null;
    // Biggest last: it is the one left on phones (one card at a time) and on top on desktop.
    msgs.sort((a, b) => Number(a.kind === 'gold') - Number(b.kind === 'gold'));
    const main = msgs.pop();
    for (const m of msgs) this.show(m.text, m.icon, m.kind);
    if (main) return this.show(main.text, main.icon, main.kind, xp, rupees);
    if (!xp && !rupees) return;
    // Rewards only: top up the card that is still on screen, if it has none of its own yet or is reward-only.
    const cur = this.toasts.firstElementChild as HTMLDivElement | null;
    if (PHONE.matches && cur && !cur.classList.contains('out')) {
      this.setTotals(cur, Number(cur.dataset.xp) + xp, Number(cur.dataset.rupees) + rupees);
      return this.armPhoneToast(cur, cur.classList.contains('gold') ? 4200 : 2600);
    }
    this.show(reason, rupees ? '💰' : '✨', rupees ? 'money' : 'xp', xp, rupees);
  }

  private show(text: string, icon: string, kind: ToastKind, xp = 0, rupees = 0) {
    const t = document.createElement('div');
    t.className = `sys-toast ${kind}`;
    t.innerHTML = `${icon ? `<span class="ico">${icon}</span>` : ''}<span class="sys-toast-body">${text ? `<span>${esc(text)}</span>` : ''}<span class="sys-totals"></span></span>`;
    this.setTotals(t, xp, rupees);
    if (PHONE.matches) {
      this.toasts.replaceChildren(t);
      return this.armPhoneToast(t, kind === 'gold' ? 4200 : 2600);
    }
    this.toasts.prepend(t);
    while (this.toasts.children.length > 5) this.toasts.lastElementChild!.remove();
    setTimeout(() => t.classList.add('out'), kind === 'gold' ? 4200 : 2600);
    setTimeout(() => t.remove(), kind === 'gold' ? 4700 : 3100);
  }

  private setTotals(t: HTMLDivElement, xp: number, rupees: number) {
    t.dataset.xp = String(xp);
    t.dataset.rupees = String(rupees);
    t.querySelector('.sys-totals')!.textContent = [xp && `+${xp} XP`, rupees && `+₹${rupees}`].filter(Boolean).join(' · ');
  }

  /** Phones: one card at a time, never a stack. */
  private phoneTimers: number[] = [];
  private armPhoneToast(t: HTMLDivElement, ms: number) {
    this.phoneTimers.forEach(clearTimeout);
    this.phoneTimers = [
      window.setTimeout(() => t.classList.add('out'), ms),
      window.setTimeout(() => t.remove(), ms + 500),
    ];
  }

  setPrompt(label: string | null, act: (() => void) | null) {
    this.onAct = act;
    this.prompt.hidden = !label || this.modalOpen;
    if (label) this.setHtml(this.prompt, `<kbd>E</kbd> ${esc(label)}`);
  }

  setPerk(text: string | null) {
    this.perk.hidden = !text;
    if (text) this.setHtml(this.perk, esc(text));
  }

  openShop(view: ShopView, rupees: number, onBuy: (id: string) => void) {
    this.onModal?.();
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
    this.onModal?.();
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
    const live = f.find((x) => x.live);
    const row = (x: EventsData[number]) =>
      `<li class="${x.live ? 'live' : ''}" style="--ev:${x.color}"><span class="ico">${x.icon}</span><div><strong>${esc(x.name)}${x.live ? ' <i class="pill">LIVE</i>' : ''}</strong><span>${esc(x.blurb)}</span></div><button data-fest="${x.live ? '' : x.id}" class="${x.live ? 'on' : ''}">${x.live ? 'Stop' : 'Start'}</button></li>`;
    const groups = COMMITTEES.map((c) => {
      const evs = f.filter((x) => x.committee === c.id);
      if (!evs.length) return '';
      return `<section class="sys-committee" style="--cm:${c.color}"><h3>${esc(c.name)}<small>${evs.length} event${evs.length > 1 ? 's' : ''}</small></h3>
        <ul class="sys-quests sys-fests">${evs.map(row).join('')}</ul></section>`;
    }).join('');
    this.events.innerHTML = `<div class="sys-card wide"><header><div><small>EVENTS</small><h2>What's on campus</h2></div><button class="sys-x" aria-label="Close">✕ <kbd>Esc</kbd></button></header>
      <div class="sys-body"><p>Pick a fest and campus dresses up for it. A waypoint shows you where.</p>
        <div class="sys-fest-now"><span class="ico">${live ? live.icon : '🌤️'}</span><div><small>NOW</small><strong>${live ? esc(live.name) : 'A regular day on campus'}</strong></div>${none ? '' : '<button data-fest="">Stop</button>'}</div>
        ${groups}</div></div>`;
    this.events.querySelector('.sys-x')!.addEventListener('click', () => this.closeModals());
    this.events.querySelectorAll<HTMLButtonElement>('[data-fest]').forEach((b) => b.addEventListener('click', () => { this.onFest?.(b.dataset.fest || null); this.renderEvents(); }));
  }
}
