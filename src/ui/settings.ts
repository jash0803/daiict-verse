import { PRESETS, type Mode, type Quality } from '../systems/quality';
import './settings.css';

/** Every keyboard shortcut in the game (the old bottom help bar lives here now). */
const KEYS: [string, string][] = [
  ['W A S D / ←↑↓→', 'Move'], ['Shift', 'Run / boost'], ['Drag', 'Look around'], ['Scroll', 'Zoom'],
  ['C', 'Cycle on / off'], ['V', 'Scooter on / off'], ['I', 'Interact, shop, start race'], ['E', 'Events & festivals'],
  ['M', 'Campus map'], ['P', 'Photo mode'], ['R', 'Radio play / pause'], ['Esc', 'Close panels'],
  ['T', 'Cycle morning, afternoon, evening, night and real time'],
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
 * ⚙️ button in the top bar plus a small settings sheet: ride (cycle/scooter buttons, moved in from the HUD),
 * graphics preset, shadow toggle, live FPS, and the keyboard shortcuts list.
 * Debug: ?settings=1 opens the sheet on load.
 */
export class Settings {
  open = false;
  private root: HTMLDivElement;
  private btn: HTMLButtonElement;
  private status: HTMLElement;
  private shadowBox: HTMLInputElement;

  constructor(private q: Quality, private onClose: () => void, private time: { get(): { mode: string; hour: number }; set(mode: string): void }) {
    this.btn = Object.assign(document.createElement('button'), {
      type: 'button', className: 'settings-btn', title: 'Settings', textContent: '⚙️',
    });
    this.btn.setAttribute('aria-label', 'Settings');
    this.btn.addEventListener('click', () => this.toggle());
    const slot = document.querySelector('.topbar-right');
    if (slot) slot.prepend(this.btn);
    else document.body.append(this.btn);

    this.root = document.createElement('div');
    this.root.id = 'settings';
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
        <details class="settings-keys"><summary class="settings-label">Keyboard shortcuts</summary>
          <dl>${KEYS.map(([k, v]) => `<dt><kbd>${k}</kbd></dt><dd>${v}</dd>`).join('')}</dl>
        </details>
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

  show() {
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
