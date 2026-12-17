import { PRESETS, type Mode, type Quality } from '../systems/quality';
import './settings.css';

/** Every keyboard shortcut in the game, shown in its own ⌨️ sheet. */
const KEYS: [string, string][] = [
  ['W A S D / ←↑↓→', 'Move'], ['Shift', 'Run / boost'], ['Space', 'Jump (on foot) · bell / horn (on a cycle or scooter)'],
  ['Drag', 'Look around'], ['Scroll', 'Zoom'],
  ['E', 'Interact, shop, start a race or minigame'], ['Tab', 'Info about the building you\'re near'],
  ['C', 'Cycle on / off (takes a parked cycle if you stand by one)'], ['V', 'Scooter on / off (takes a parked scooter if you stand by one)'],
  ['M', 'Campus map'], ['Q', 'Quests & games'], ['J', 'Events & festivals'], ['K', 'Clubs'], ['P', 'Photo mode'], ['R', 'Radio play / pause'],
  ['G', 'Throw colour (during Holi)'],
  ['T', 'Cycle morning, afternoon, evening, night and real time'], ['Esc', 'Close a panel · open settings if none is open'],
  ['?', 'This list of shortcuts'],
  ['Minigames', ''], ['←→↑↓ / W A S D', 'Move or aim'], ['Space / Enter', 'Shoot, hit, throw'], ['Esc ', 'Quit the minigame'],
];

const TIMES = [
  { id: 'morning', label: 'Morning' }, { id: 'afternoon', label: 'Afternoon' },
  { id: 'evening', label: 'Evening' }, { id: 'night', label: 'Night' }, { id: 'real', label: 'Real time' },
] as const;

const MODES: { mode: Mode; label: string; hint: string }[] = [
  { mode: 'auto', label: 'Auto', hint: 'Picks for your phone, drops lower if it lags' },
  { mode: 'low', label: 'Low', hint: 'No shadows, fewer students and trees' },
  { mode: 'med', label: 'Medium', hint: 'Softer resolution, smaller shadows' },
  { mode: 'high', label: 'High', hint: 'Full look. Best on laptops' },
];

/**
 * ⚙️ button at the right end of the top bar plus a small settings sheet: time of day, graphics preset,
 * shadow toggle and live FPS. Next to it, a ⌨️ button (keyboards only) opens the shortcuts sheet (also `?`).
 * Debug: ?settings=1 opens the sheet on load.
 */
export class Settings {
  open = false;
  private root: HTMLDivElement;
  private btn: HTMLButtonElement;
  private status: HTMLElement;
  private shadowBox: HTMLInputElement;
  private keys: HTMLDivElement;
  private keysBtn: HTMLButtonElement;

  constructor(private q: Quality, private onClose: () => void, private time: { get(): { mode: string; hour: number }; set(mode: string): void }) {
    this.btn = Object.assign(document.createElement('button'), {
      type: 'button', className: 'settings-btn', title: 'Settings', textContent: '⚙️',
    });
    this.btn.setAttribute('aria-label', 'Settings');
    this.btn.addEventListener('click', () => this.toggle());
    this.keysBtn = Object.assign(document.createElement('button'), {
      type: 'button', className: 'settings-btn keys-btn', title: 'Keyboard shortcuts (?)', textContent: '⌨️',
    });
    this.keysBtn.setAttribute('aria-label', 'Keyboard shortcuts');
    this.keysBtn.addEventListener('click', () => (this.keys.hidden ? this.showKeys() : this.hideKeys()));
    (document.querySelector('.topbar-right') ?? document.body).append(this.keysBtn, this.btn);

    this.keys = document.createElement('div');
    this.keys.id = 'shortcuts';
    this.keys.className = 'settings-sheet';
    this.keys.hidden = true;
    this.keys.innerHTML = `
      <div class="settings-card" role="dialog" aria-modal="true" aria-labelledby="shortcuts-title">
        <header><h2 id="shortcuts-title">Keyboard shortcuts</h2><button type="button" class="settings-x" aria-label="Close">✕</button></header>
        <dl class="settings-keys">${KEYS.map(([k, v]) => (v ? `<dt><kbd>${k.trim()}</kbd></dt><dd>${v}</dd>` : `<dt class="settings-keys-head">${k}</dt>`)).join('')}</dl>
      </div>`;
    document.body.append(this.keys);
    this.keys.addEventListener('click', (e) => { if (e.target === this.keys) this.hideKeys(); });
    this.keys.querySelector('.settings-x')!.addEventListener('click', () => this.hideKeys());
    addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.key === '?') this.keys.hidden ? this.showKeys() : this.hideKeys();
      else if (e.code === 'Escape' && !this.keys.hidden) { e.stopPropagation(); this.hideKeys(); }
    }, true);

    this.root = document.createElement('div');
    this.root.id = 'settings';
    this.root.className = 'settings-sheet';
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="settings-card" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <header><h2 id="settings-title">Settings</h2><button type="button" class="settings-x" aria-label="Close">✕</button></header>
        <p class="settings-label">Time of day <span class="settings-time"></span></p>
        <div class="settings-seg settings-time-seg" role="group" aria-label="Time of day">
          ${TIMES.map((t) => `<button type="button" data-time="${t.id}">${t.label}</button>`).join('')}
        </div>
        <p class="settings-label">Graphics</p>
        <div class="settings-seg" role="radiogroup" aria-label="Graphics quality">
          ${MODES.map((m) => `<button type="button" role="radio" data-mode="${m.mode}">${m.label}</button>`).join('')}
        </div>
        <p class="settings-hint"></p>
        <label class="settings-row"><span>Shadows</span><input type="checkbox" class="settings-switch"></label>
        <p class="settings-status"></p>
      </div>`;
    document.body.append(this.root);
    this.status = this.root.querySelector('.settings-status')!;
    this.shadowBox = this.root.querySelector('.settings-switch')!;
    this.root.querySelectorAll<HTMLButtonElement>('[data-time]').forEach((b) =>
      b.addEventListener('click', () => { this.time.set(b.dataset.time!); this.render(); }));

    this.root.addEventListener('click', (e) => { if (e.target === this.root) this.hide(); });
    this.root.querySelector('.settings-x')!.addEventListener('click', () => this.hide());
    this.root.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((b) =>
      b.addEventListener('click', () => q.setMode(b.dataset.mode as Mode)));
    this.shadowBox.addEventListener('change', () => {
      // Matching the preset again clears the override, so "Auto" keeps full control.
      const on = this.shadowBox.checked;
      q.setShadows(on === q.preset.shadows ? null : on);
    });
    addEventListener('keydown', (e) => { if (this.open && e.code === 'Escape') { e.stopPropagation(); this.hide(); } }, true);
    q.onChange(() => this.render());
    this.render();
    if (new URLSearchParams(location.search).has('settings')) this.show();
  }

  toggle() { this.open ? this.hide() : this.show(); }
  /** True while the ⌨️ shortcuts sheet is showing. */
  get keysOpen() { return !this.keys.hidden; }

  private showKeys() {
    this.hide();
    this.keys.hidden = false;
    this.keysBtn.classList.add('on');
  }

  private hideKeys() {
    if (this.keys.hidden) return;
    this.keys.hidden = true;
    this.keysBtn.classList.remove('on');
    this.onClose();
  }

  show() {
    this.hideKeys();
    this.open = true;
    this.root.hidden = false;
    this.btn.classList.add('on');
    this.render();
  }

  hide() {
    if (!this.open) return;
    this.open = false;
    this.root.hidden = true;
    this.btn.classList.remove('on');
    this.onClose();
  }

  tick() {
    if (!this.open) return;
    const hour = this.time.get().hour;
    this.root.querySelector('.settings-time')!.textContent = `${String(Math.floor(hour)).padStart(2, '0')}:${String(Math.floor((hour % 1) * 60)).padStart(2, '0')}`;
  }

  refresh() { this.render(); }

  private render() {
    const q = this.q;
    this.root.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((b) => {
      const on = b.dataset.mode === q.mode;
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', String(on));
    });
    this.root.querySelector('.settings-hint')!.textContent = MODES.find((m) => m.mode === q.mode)!.hint;
    this.shadowBox.checked = q.shadows;
    const time = this.time.get();
    this.root.querySelector('.settings-time')!.textContent = `${String(Math.floor(time.hour)).padStart(2, '0')}:${String(Math.floor((time.hour % 1) * 60)).padStart(2, '0')}`;
    this.root.querySelectorAll<HTMLButtonElement>('[data-time]').forEach((b) => {
      const on = b.dataset.time === time.mode;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    if (!this.open) return;
    const picked = q.mode === 'auto' ? `Auto picked ${PRESETS[q.tier].label}` : PRESETS[q.tier].label;
    this.status.textContent = q.fps ? `${picked} · ${q.fps.toFixed(0)} fps` : picked;
  }
}
