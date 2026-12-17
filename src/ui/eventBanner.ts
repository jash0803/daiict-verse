/**
 * HUD banner for campus events: "🎉 Synapse live at OAT" plus a rotating line of chatter.
 * Tapping it sets a waypoint to the event (handled by the engine in src/systems/events.ts).
 * The styles are injected here so the feature stays in its own files.
 */

const CSS = `
.ev-banner {
  /* Under the level card + Events button, spanning both (owner 2026-12-17); the quest banner owns the top centre. */
  /* systems/index.ts moves it into .hud-stack, so it follows the level card's height. */
  position: relative; width: 370px; max-width: calc(100vw - 28px); box-sizing: border-box;
  display: flex; align-items: center; gap: 10px; padding: 7px 14px 7px 8px; border: 0; border-radius: 14px;
  background: var(--glass); backdrop-filter: blur(8px); color: var(--ink); box-shadow: 0 6px 18px rgba(0, 0, 0, 0.18);
  font: 500 12px 'DM Sans', sans-serif; text-align: left; cursor: pointer; animation: ev-in 0.35s ease-out;
}
.ev-banner[hidden] { display: none; }
.ev-banner .ev-icon {
  flex: none; display: grid; place-items: center; width: 34px; height: 34px; border-radius: 10px;
  background: var(--ev, #d6336c); font-size: 19px; box-shadow: 0 0 0 0 var(--ev, #d6336c);
}
.ev-banner.live .ev-icon { animation: ev-pulse 1.8s ease-out infinite; }
.ev-banner .ev-text { min-width: 0; display: grid; gap: 1px; }
.ev-banner strong { font: 700 13px 'DM Sans', sans-serif; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ev-banner.live strong::before { content: 'LIVE'; margin-right: 6px; padding: 1px 5px; border-radius: 4px; background: var(--ev, #d6336c); color: #fff; font-size: 9px; letter-spacing: 0.1em; vertical-align: 2px; }
.ev-banner em { font-style: normal; opacity: 0.7; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
@keyframes ev-in { from { opacity: 0; transform: translateY(-8px); } }
@keyframes ev-pulse { 70% { box-shadow: 0 0 0 9px transparent; } 100% { box-shadow: 0 0 0 0 transparent; } }
.ev-banner small { display: none; }
@media (max-width: 720px), (pointer: coarse) {
  /* Phones: a compact pill under the level card, sized to its text. Name on top, "LIVE · OAT" below. */
  .ev-banner { width: auto; max-width: calc(100vw - 24px); transform: none; padding: 4px 10px 4px 4px; gap: 6px; border-radius: 11px; animation: none; }
  .ev-banner .ev-icon { width: 24px; height: 24px; border-radius: 7px; font-size: 13px; }
  .ev-banner strong { font-size: 11px; line-height: 1.2; }
  .ev-banner strong span, .ev-banner.live strong::before, .ev-banner em { display: none; }
  .ev-banner small { display: block; font: 700 9px/1.2 'DM Sans', sans-serif; letter-spacing: 0.04em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; opacity: 0.75; }
  .ev-banner.live small { color: var(--ev, #d6336c); opacity: 1; }
}
@media (prefers-reduced-motion: reduce) { .ev-banner, .ev-banner.live .ev-icon { animation: none; } }
`;

/** `title` is "Synapse" + `rest` (" live at OAT"); `short` is the phone's second line ("LIVE · OAT"); `sub` is chatter. */
export interface BannerView { title: string; rest: string; short: string; sub: string; icon: string; color: string; live: boolean }

export class EventBanner {
  private el: HTMLButtonElement;
  private icon: HTMLSpanElement;
  private title: HTMLElement;
  private sub: HTMLElement;
  private short: HTMLElement;
  private key = '';

  constructor(host: HTMLElement, onTap: () => void) {
    if (!document.getElementById('ev-banner-css')) {
      const s = document.createElement('style');
      s.id = 'ev-banner-css';
      s.textContent = CSS;
      document.head.appendChild(s);
    }
    this.el = document.createElement('button');
    this.el.type = 'button';
    this.el.className = 'ev-banner';
    this.el.hidden = true;
    this.el.setAttribute('aria-live', 'polite');
    this.el.innerHTML = '<span class="ev-icon" aria-hidden="true"></span><span class="ev-text"><strong></strong><em></em><small></small></span>';
    this.icon = this.el.querySelector('.ev-icon')!;
    this.title = this.el.querySelector('strong')!;
    this.sub = this.el.querySelector('em')!;
    this.short = this.el.querySelector('small')!;
    this.el.addEventListener('click', onTap);
    host.appendChild(this.el);
  }

  /** Cheap to call every frame: only touches the DOM when something changed. */
  set(v: BannerView | null) {
    const key = v ? `${v.live}|${v.icon}|${v.title}|${v.rest}|${v.short}|${v.sub}|${v.color}` : '';
    if (key === this.key) return;
    this.key = key;
    this.el.hidden = !v;
    if (!v) return;
    this.el.classList.toggle('live', v.live);
    this.el.style.setProperty('--ev', v.color);
    this.icon.textContent = v.icon;
    this.title.textContent = v.title;
    this.title.appendChild(document.createElement('span')).textContent = v.rest;
    this.short.textContent = v.short;
    this.sub.textContent = v.sub;
    this.el.title = `${v.title}${v.rest}. Tap for a waypoint.`;
  }
}
