import { LOADING_TIPS } from '../content/tips';

/**
 * Loading screen (feature A2). This module is the page entry (index.html loads it first), so the overlay is alive
 * while the big main chunk (three.js + campus.json) downloads on a phone. It then imports main.ts, which reports
 * its own stages with `await loading.stage(...)` so the bar shows real progress and gets a paint between steps.
 *
 * Debug: `?loading=hold` keeps the overlay up (at 100%) after the campus is ready, for screenshots.
 */

type StageId = 'modules' | 'campus' | 'people' | 'systems' | 'frame';
/** `at` is where the bar sits when the stage starts. The next stage's `at` is where it ends. */
const STAGES: Record<StageId, { at: number; label: string }> = {
  modules: { at: 4, label: 'Downloading the campus' },
  campus: { at: 50, label: 'Laying roads, LTs and hostels' },
  people: { at: 78, label: 'Waking up students (and the dogs)' },
  systems: { at: 88, label: 'Counting your ₹ and quests' },
  frame: { at: 96, label: 'Unlocking the main gate' },
};
const MODULES_END = STAGES.campus.at - 4;
const TIP_MS = 3200;

const params = new URLSearchParams(location.search);
const hold = params.get('loading') === 'hold';

/** Resolves after the browser has had a chance to paint. Never hangs in a background tab (no rAF there). */
function paint(): Promise<void> {
  return new Promise((resolve) => {
    if (document.hidden) return resolve();
    let done = false;
    const go = () => { if (!done) { done = true; resolve(); } };
    requestAnimationFrame(() => setTimeout(go, 0));
    setTimeout(go, 120);
  });
}

class Loading {
  private root = document.getElementById('loading') as HTMLElement | null;
  private fill: HTMLElement | null = null;
  private labelEl: HTMLElement | null = null;
  private pctEl: HTMLElement | null = null;
  private tipEl: HTMLElement | null = null;
  private pct = 0;
  private stageId: StageId = 'modules';
  private tipIndex = Math.floor(Math.random() * LOADING_TIPS.length);
  private tipTimer = 0;
  private creepTimer = 0;
  private finished = false;

  constructor() {
    if (!this.root) return;
    this.root.classList.add('ld');
    this.root.setAttribute('aria-busy', 'true');
    // index.html ships the same markup so the very first paint already looks right. Build it if it's missing.
    if (!this.root.querySelector('.ld-bar')) {
      this.root.innerHTML = `<div class="ld-card"><div class="ld-logo"><span class="ld-mark">D</span><span class="ld-word">DA-IICT <b>VERSE</b></span></div>`
        + `<div class="ld-bar"><i class="ld-fill"></i></div><div class="ld-meta"><span class="ld-label"></span><span class="ld-pct"></span></div>`
        + `<p class="ld-tip"></p></div>`;
    }
    this.fill = this.root.querySelector('.ld-fill');
    this.labelEl = this.root.querySelector('.ld-label');
    this.pctEl = this.root.querySelector('.ld-pct');
    this.tipEl = this.root.querySelector('.ld-tip');
    this.showTip();
    this.tipTimer = window.setInterval(() => this.showTip(1), TIP_MS);
    this.enterStage('modules');

    // While the main chunk downloads, ease the bar toward the end of the "modules" stage and show how many files
    // have actually arrived. It can never pass MODULES_END on its own: only main.ts moves it further.
    const t0 = performance.now();
    this.creepTimer = window.setInterval(() => {
      if (this.stageId !== 'modules') return clearInterval(this.creepTimer);
      const k = 1 - Math.exp(-(performance.now() - t0) / 3500);
      this.set(STAGES.modules.at + (MODULES_END - STAGES.modules.at) * k);
      const files = performance.getEntriesByType('resource').length;
      if (this.labelEl && files > 2) this.labelEl.textContent = `${STAGES.modules.label} · ${files} files`;
    }, 200);
  }

  /** main.ts calls this right before each heavy step. Marks the previous step done and lets the bar paint. */
  stage(id: StageId): Promise<void> {
    this.enterStage(id);
    return paint();
  }

  /** Called once main.ts has set everything up. Hides the overlay after the first real frame is on screen. */
  async done(): Promise<void> {
    if (this.finished || !this.root) return;
    this.finished = true;
    this.enterStage('frame');
    if (params.has('view')) return this.close(true); // debug renders (npm run shoot) want the scene immediately
    await paint();
    await paint(); // first frame rendered behind the overlay, so there's no flash of empty sky
    this.set(100);
    if (this.labelEl) this.labelEl.textContent = 'Welcome to campus';
    if (hold) { clearInterval(this.tipTimer); this.root.setAttribute('aria-busy', 'false'); return; }
    setTimeout(() => this.close(false), 220);
  }

  /** Something went wrong before the campus could start (offline chunk, no WebGL…). Offer a reload. */
  fail(err: unknown): void {
    console.error(err);
    if (!this.root) return;
    clearInterval(this.tipTimer);
    clearInterval(this.creepTimer);
    this.root.hidden = false;
    this.root.classList.add('ld-error');
    const webgl = /webgl|context/i.test(String(err));
    if (this.labelEl) this.labelEl.textContent = webgl ? 'Your browser couldn\'t start 3D graphics.' : 'Network ne dhoka de diya. The campus didn\'t load.';
    if (this.pctEl) this.pctEl.textContent = '';
    if (this.tipEl) {
      this.tipEl.textContent = '';
      const btn = Object.assign(document.createElement('button'), { type: 'button', className: 'ld-retry', textContent: 'Try again ↻' });
      btn.addEventListener('click', () => location.reload());
      this.tipEl.append(btn);
    }
  }

  private enterStage(id: StageId) {
    this.stageId = id;
    const s = STAGES[id];
    if (s.at > this.pct) this.set(s.at);
    if (this.labelEl) this.labelEl.textContent = s.label;
  }

  private set(pct: number) {
    this.pct = Math.max(this.pct, Math.min(100, pct));
    if (this.fill) this.fill.style.transform = `scaleX(${this.pct / 100})`;
    if (this.pctEl) this.pctEl.textContent = `${Math.round(this.pct)}%`;
  }

  private showTip(step = 0) {
    if (!this.tipEl || !LOADING_TIPS.length) return;
    this.tipIndex = (this.tipIndex + step) % LOADING_TIPS.length;
    const el = this.tipEl;
    if (step === 0) { el.textContent = LOADING_TIPS[this.tipIndex]; return; }
    el.classList.add('swap');
    setTimeout(() => { el.textContent = LOADING_TIPS[this.tipIndex]; el.classList.remove('swap'); }, 250);
  }

  private close(instant: boolean) {
    const root = this.root!;
    clearInterval(this.tipTimer);
    clearInterval(this.creepTimer);
    root.setAttribute('aria-busy', 'false');
    if (instant || document.hidden) { root.hidden = true; return; }
    root.classList.add('out');
    root.addEventListener('transitionend', () => { root.hidden = true; }, { once: true });
    setTimeout(() => { root.hidden = true; }, 700); // in case transitionend never fires
  }
}

export const loading = new Loading();

// Boot the game. main.ts imports `loading` back, which is fine: this module has already finished evaluating.
import('../main').catch((err) => loading.fail(err));
