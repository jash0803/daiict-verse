/**
 * Minigame harness (E1). Reached as `systems.minigames`.
 *  - `start(id, from)` lazy-loads `src/minigames/<camelId>.ts` (its own chunk; nothing loads until a game starts),
 *    freezes the player (via `systems.blocking`) and the camera (unless the game's `camera()` takes it over),
 *    and gives the game a full-screen overlay plus unified touch/keyboard input.
 *  - When the game calls `ctx.finish()`, a result card shows the score, the saved local best, ₹ and XP
 *    (₹ only for the first 3 rounds per game per IST day), and "Share result" (a 1080×1920 story card through
 *    the native share sheet, falling back to a download).
 *  - Event modules start games with the `verse:minigame` window event (`{ id, from, handled }`, see concours.ts
 *    and navratri.ts): if a module exists for `id`, the harness sets `handled`, cancels the event and starts it.
 *  - Debug: `?game=<id>` starts a game as soon as you enter campus; add `&score=<n>` to jump to its result card.
 *    `?game=demo` is a built-in 20 s tap game ("Samosa Snatch") for testing the harness itself.
 * Best scores live in localStorage `daiict-verse:minigames`, not in SaveData.
 */
import type * as THREE from 'three';
import type { Places } from '../systems/places';
import type { Career } from '../systems/progress';
import { istDay } from '../systems/save';
import type { Input } from '../player/input';
import type { Minigame, MinigameContext, MinigameFinish, MinigameInput, MinigameModule, MinigameRecord, MgKey } from './types';
import '../ui/minigame.css';

const MODULES = import.meta.glob<MinigameModule>(['./*.ts', '!./harness.ts', '!./types.ts']);
const STORE = 'daiict-verse:minigames';
const PAID_ROUNDS = 3;
const params = new URLSearchParams(location.search);
const FORCE = params.get('game');
const FORCE_SCORE = params.get('score');

const TEXT = {
  loading: 'Loading…',
  failed: 'Game load nahi hua. Network check karo?',
  newBest: '🏆 New best!',
  best: (b: string) => `Best: ${b}`,
  first: 'First try. Ab yeh hi best hai.',
  quota: 'Aaj ka ₹ quota khatam. XP still milega.',
  again: '↻ Play again',
  share: '📤 Share result',
  done: 'Done',
  quit: 'Quit game',
  shareText: (name: string, score: string) => `${score} in ${name} on DA-IICT Verse. Beat that 😤`,
  shared: 'Story card ready 📸',
};

/** `canteen-rush` → `./canteenRush.ts` */
const fileOf = (id: string) => `./${id.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())}.ts`;

function records(): Record<string, MinigameRecord & { day?: string; paid?: number }> {
  try { return JSON.parse(localStorage.getItem(STORE) || '{}') ?? {}; } catch { return {}; }
}

export interface MinigamesOptions {
  scene: THREE.Scene;
  places: Places;
  career: Career;
  input: Input;
  /** Give focus back to the canvas. */
  onClose: () => void;
  name: () => string;
}

const KEYMAP: Record<string, MgKey> = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down', Space: 'action', Enter: 'action',
};
const PAD_ICON: Record<MgKey, string> = { left: '◀', up: '▲', down: '▼', right: '▶', action: '●' };

class InputState implements MinigameInput {
  down = new Set<MgKey>();
  fresh = new Set<MgKey>();
  taps: { x: number; y: number; target: Element | null }[] = [];
  swipes: { dx: number; dy: number; ms: number }[] = [];
  pointer: { x: number; y: number } | null = null;
  pressed(k: MgKey) { return this.fresh.has(k); }
  held(k: MgKey) { return this.down.has(k); }
  press(k: MgKey) { if (!this.down.has(k)) this.fresh.add(k); this.down.add(k); }
  frameEnd() { this.fresh.clear(); this.taps.length = 0; this.swipes.length = 0; }
  reset() { this.down.clear(); this.frameEnd(); this.pointer = null; }
}

export class Minigames {
  private root: HTMLDivElement;
  private stage: HTMLDivElement;
  private hudEl: HTMLDivElement;
  private padEl: HTMLDivElement;
  private card: HTMLDivElement;
  private toasts: HTMLDivElement;
  private game: Minigame | null = null;
  private id = '';
  private from = '';
  private state: 'off' | 'loading' | 'playing' | 'result' = 'off';
  private token = 0;
  private time = 0;
  private pos: [number, number] = [0, 0];
  private inp = new InputState();
  private drag: { id: number; x: number; y: number; t: number } | null = null;
  private forced = !FORCE;
  private last: MinigameFinish | null = null;
  private listeners: ((r: MinigameFinish) => void)[] = [];

  constructor(private o: MinigamesOptions) {
    this.root = document.body.appendChild(document.createElement('div'));
    this.root.id = 'minigame';
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="mg-top"><span class="mg-title"></span><span class="mg-hud"></span><button type="button" class="mg-quit" aria-label="${TEXT.quit}">✕</button></div>
      <div class="mg-stage"></div>
      <div class="mg-toasts" aria-live="polite"></div>
      <div class="mg-pad" hidden></div>
      <div class="mg-card" role="dialog" aria-label="Result" hidden></div>`;
    this.stage = this.root.querySelector('.mg-stage')!;
    this.hudEl = this.root.querySelector('.mg-hud')!;
    this.padEl = this.root.querySelector('.mg-pad')!;
    this.card = this.root.querySelector('.mg-card')!;
    this.toasts = this.root.querySelector('.mg-toasts')!;
    this.root.querySelector('.mg-quit')!.addEventListener('click', () => this.quit());

    // Pointer: taps fire on touch-down (snappy on phones), swipes on release.
    this.stage.addEventListener('pointerdown', (e) => {
      const r = this.stage.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      this.inp.taps.push({ x, y, target: e.target as Element });
      this.inp.pointer = { x, y };
      this.drag = { id: e.pointerId, x, y, t: performance.now() };
      this.stage.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    this.stage.addEventListener('pointermove', (e) => {
      if (!this.drag || e.pointerId !== this.drag.id) return;
      const r = this.stage.getBoundingClientRect();
      this.inp.pointer = { x: e.clientX - r.left, y: e.clientY - r.top };
    });
    const up = (e: PointerEvent) => {
      if (!this.drag || e.pointerId !== this.drag.id) return;
      const r = this.stage.getBoundingClientRect();
      const dx = e.clientX - r.left - this.drag.x, dy = e.clientY - r.top - this.drag.y;
      if (Math.hypot(dx, dy) > 30) this.inp.swipes.push({ dx, dy, ms: performance.now() - this.drag.t });
      this.drag = null;
      this.inp.pointer = null;
    };
    this.stage.addEventListener('pointerup', up);
    this.stage.addEventListener('pointercancel', up);
    this.padEl.addEventListener('pointerdown', (e) => {
      const k = (e.target as HTMLElement).closest<HTMLElement>('[data-k]')?.dataset.k as MgKey | undefined;
      if (k) { this.inp.press(k); e.preventDefault(); }
    });
    const padUp = (e: PointerEvent) => {
      const k = (e.target as HTMLElement).closest<HTMLElement>('[data-k]')?.dataset.k as MgKey | undefined;
      if (k) this.inp.down.delete(k);
    };
    this.padEl.addEventListener('pointerup', padUp);
    this.padEl.addEventListener('pointerleave', padUp, true);

    // Keys: captured before the game's Input sees them, so E/P/M/R don't open panels mid-game.
    addEventListener('keydown', (e) => {
      if (this.state === 'off') return;
      e.stopPropagation();
      if (e.code === 'Escape') { if (this.state === 'result') this.close(); else this.quit(); return; }
      if (this.state === 'result') {
        if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); this.close(); }
        return;
      }
      const k = KEYMAP[e.code];
      if (k) { e.preventDefault(); if (!e.repeat) this.inp.press(k); }
    }, true);
    addEventListener('keyup', (e) => { const k = KEYMAP[e.code]; if (k) this.inp.down.delete(k); });

    addEventListener('verse:minigame', (e) => {
      const d = (e as CustomEvent<{ id: string; from?: string; handled?: boolean }>).detail;
      if (!d || d.handled || !this.has(d.id)) return;
      d.handled = true;
      e.preventDefault();
      this.start(d.id, d.from ?? 'event');
    });
    if (FORCE && !this.has(FORCE)) console.error(`[minigames] unknown ?game=${FORCE}. Known: ${this.ids().join(', ')}`);
  }

  /** True while a game is loading, running or showing its result: the player and camera are frozen. */
  get active() { return this.state !== 'off'; }
  get current() { return this.state === 'off' ? null : this.id; }

  has(id: string) { return id === 'demo' || fileOf(id) in MODULES; }
  ids() { return ['demo', ...Object.keys(MODULES).map((k) => k.slice(2, -3).replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`))]; }

  /** Called after every finished round (E3's "Kaka approves" etc. hook in here). */
  onFinish(fn: (r: MinigameFinish) => void) { this.listeners.push(fn); }

  /** The player's saved record for a game. */
  record(id: string): MinigameRecord | null { return records()[id] ?? null; }

  start(id: string, from = 'menu'): boolean {
    if (!this.has(id)) return false;
    this.teardown();
    const token = ++this.token;
    this.id = id;
    this.from = from;
    this.state = 'loading';
    this.o.input.keys.clear();
    this.inp.reset();
    this.card.hidden = true;
    this.padEl.hidden = true;
    this.root.hidden = false;
    this.root.classList.remove('mg-show-result');
    document.body.classList.add('mg-on');
    this.setTitle('⏳', TEXT.loading);
    this.hudEl.textContent = '';
    const ctx = this.context(id, from, token);
    const load: Promise<MinigameModule> = id === 'demo' ? Promise.resolve({ create: demo }) : MODULES[fileOf(id)]();
    load.then(async (m) => {
      if (token !== this.token) return;
      const g = m.create(ctx);
      this.game = g;
      this.setTitle(g.icon, g.name);
      await g.enter();
      if (token !== this.token) return;
      this.state = 'playing';
      if (FORCE_SCORE !== null && id === FORCE) this.finish(token, Number(FORCE_SCORE) || 0);
    }).catch((err) => {
      console.error(`[minigames] ${id} failed`, err);
      if (token !== this.token) return;
      this.teardown();
      this.close();
      this.toastOut(TEXT.failed);
    });
    return true;
  }

  /** Called from Systems.update while playing. */
  update(dt: number, x: number, z: number) {
    this.pos = [x, z];
    if (!this.forced) { this.forced = true; if (FORCE && this.has(FORCE)) this.start(FORCE, 'debug'); }
    this.time += dt;
    if (this.state === 'playing' && this.game) this.game.update(dt, this.time, this.inp);
    this.inp.frameEnd();
  }

  /** main.ts calls this after it placed the follow camera; the game may take the camera over. */
  frame(cam: THREE.PerspectiveCamera, dt: number) {
    if ((this.state === 'playing' || this.state === 'result') && this.game?.camera) this.game.camera(cam, dt);
  }

  /** Leave without a result (✕, Esc, or the home button). */
  quit() {
    if (this.state === 'off') return;
    this.token++;
    this.teardown();
    this.close();
  }

  private context(id: string, from: string, token: number): MinigameContext {
    return {
      id, from, root: this.stage, scene: this.o.scene, places: this.o.places, player: [...this.pos] as [number, number],
      look: () => JSON.parse(localStorage.getItem('daiict-verse:look') || 'null') ?? { shirt: '#2f6fa8', skin: '#c99b77', pants: '#1f2a38' },
      wing: () => localStorage.getItem('daiict-verse:wing'),
      pad: (keys) => {
        this.padEl.innerHTML = keys.map((k) => `<button type="button" class="mg-key mg-${k}" data-k="${k}" aria-label="${k}">${PAD_ICON[k]}</button>`).join('');
        this.padEl.hidden = keys.length === 0;
      },
      hud: (t) => { if (token === this.token && this.hudEl.textContent !== t) this.hudEl.textContent = t; },
      toast: (t, icon) => { if (token === this.token) this.toast(t, icon); },
      finish: () => this.finish(token),
    };
  }

  private finish(token: number, forced?: number) {
    const g = this.game;
    if (token !== this.token || !g || this.state !== 'playing') return;
    this.state = 'result';
    const res = g.score();
    const score = forced ?? res.score;
    const all = records();
    const prev = all[this.id];
    const better = !prev || (g.lowerIsBetter ? score < prev.best : score > prev.best);
    const day = istDay();
    const paid = prev?.day === day ? prev.paid ?? 0 : 0;
    const base = g.reward?.(score) ?? { rupees: Math.min(60, Math.max(0, Math.round(score))), xp: 20 + Math.min(40, Math.max(0, Math.round(score))) };
    const rupees = paid < PAID_ROUNDS ? Math.max(0, Math.min(100, Math.round(base.rupees))) : 0;
    const xp = Math.max(0, Math.min(80, Math.round(base.xp)));
    all[this.id] = { best: better ? score : prev!.best, plays: (prev?.plays ?? 0) + 1, last: Date.now(), day, paid: paid + 1 };
    localStorage.setItem(STORE, JSON.stringify(all));
    this.o.career.earn(rupees, g.name);
    this.o.career.addXp(xp, g.name);
    const r: MinigameFinish = { id: this.id, score, best: all[this.id].best, newBest: better && !!prev, rupees, xp, from: this.from };
    this.last = r;
    for (const fn of this.listeners) fn(r);
    this.showCard(g, r, res.detail, !prev, paid >= PAID_ROUNDS);
  }

  private showCard(g: Minigame, r: MinigameFinish, detail: string | undefined, first: boolean, noCash: boolean) {
    const fmt = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1)} ${g.unit}`;
    this.padEl.hidden = true;
    this.card.innerHTML = `
      <div class="mg-card-icon">${g.icon}</div>
      <h2>${g.name}</h2>
      <div class="mg-score">${fmt(r.score)}</div>
      ${detail ? `<p class="mg-detail"></p>` : ''}
      <p class="mg-best ${r.newBest ? 'new' : ''}">${r.newBest ? TEXT.newBest : first ? TEXT.first : TEXT.best(fmt(r.best))}</p>
      <div class="mg-reward"><span>+₹${r.rupees}</span><span>+${r.xp} XP</span></div>
      ${noCash ? `<p class="mg-note">${TEXT.quota}</p>` : ''}
      <div class="mg-actions">
        <button type="button" class="mg-btn" data-a="again">${TEXT.again}</button>
        <button type="button" class="mg-btn" data-a="share">${TEXT.share}</button>
        <button type="button" class="mg-btn primary" data-a="done">${TEXT.done} <kbd>↵</kbd></button>
      </div>`;
    if (detail) this.card.querySelector('.mg-detail')!.textContent = detail;
    this.card.querySelector('[data-a=again]')!.addEventListener('click', () => this.start(this.id, this.from));
    const share = this.prepareShare(g, r, detail);
    this.card.querySelector('[data-a=share]')!.addEventListener('click', () => void share());
    this.card.querySelector('[data-a=done]')!.addEventListener('click', () => this.close());
    this.card.hidden = false;
    this.root.classList.add('mg-show-result');
    (this.card.querySelector('[data-a=done]') as HTMLButtonElement).focus({ preventScroll: true });
  }

  /** Story card (1080×1920). A4's photo frames can replace this by assigning `minigames.shareWith`. */
  shareWith: ((card: HTMLCanvasElement, title: string, text: string) => Promise<void>) | null = null;

  /**
   * Draws the story card as soon as the result shows, so the Share tap can call `navigator.share` with no
   * await in between (iOS Safari drops the user gesture otherwise). Falls back to a PNG download.
   */
  private prepareShare(g: Minigame, r: MinigameFinish, detail?: string) {
    const score = `${Number.isInteger(r.score) ? r.score : r.score.toFixed(1)} ${g.unit}`;
    const canvas = storyCard({
      icon: g.icon, name: g.name, score, detail, newBest: r.newBest, best: `${r.best} ${g.unit}`,
      player: this.o.name(), wing: localStorage.getItem('daiict-verse:wing'), level: this.o.career.levelName,
    });
    const text = TEXT.shareText(g.name, score);
    let file: File | null = null;
    canvas.toBlob((b) => { if (b) file = new File([b], `daiict-verse-${this.id}-${r.score}.png`, { type: 'image/png' }); }, 'image/png');
    return async () => {
      if (this.shareWith) return this.shareWith(canvas, g.name, text);
      if (!file) return; // still encoding (a few ms); the next tap works
      try {
        if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: 'DA-IICT Verse', text }); return; }
      } catch (err) {
        if ((err as DOMException).name === 'AbortError') return; // user closed the sheet
      }
      const url = URL.createObjectURL(file);
      Object.assign(document.createElement('a'), { href: url, download: file.name }).click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      this.toast(TEXT.shared);
    };
  }

  private close() {
    this.teardown();
    this.state = 'off';
    this.root.hidden = true;
    this.card.hidden = true;
    this.card.innerHTML = '';
    this.toasts.innerHTML = '';
    document.body.classList.remove('mg-on');
    this.o.input.keys.clear();
    this.o.onClose();
  }

  private teardown() {
    const g = this.game;
    this.game = null;
    if (g) { try { g.exit(); } catch (err) { console.error('[minigames] exit failed', err); } }
    this.stage.innerHTML = '';
    this.padEl.innerHTML = '';
    this.inp.reset();
  }

  private setTitle(icon: string, name: string) { this.root.querySelector('.mg-title')!.textContent = `${icon} ${name}`; }

  private toast(text: string, icon = '') {
    const el = this.toasts.appendChild(document.createElement('div'));
    el.className = 'mg-toast';
    el.textContent = icon ? `${icon} ${text}` : text;
    setTimeout(() => el.classList.add('out'), 1600);
    setTimeout(() => el.remove(), 2200);
  }

  /** A toast after the overlay is gone: put it on the body briefly. */
  private toastOut(text: string) {
    const el = document.body.appendChild(document.createElement('div'));
    el.className = 'mg-toast mg-toast-solo';
    el.textContent = text;
    setTimeout(() => el.remove(), 3000);
  }

  /** Last finished round (for tests and for A4 stickers). */
  get lastResult() { return this.last; }
}

// ---------- share card ----------
function storyCard(o: { icon: string; name: string; score: string; detail?: string; newBest: boolean; best: string; player: string; wing: string | null; level: string }) {
  const W = 1080, H = 1920;
  const c = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const g = c.getContext('2d')!;
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#a8553a');
  bg.addColorStop(0.55, '#6e3322');
  bg.addColorStop(1, '#2b211b');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  // Brick courses, a nod to the campus walls.
  g.globalAlpha = 0.07;
  g.fillStyle = '#fff';
  for (let y = 0; y < H; y += 64) for (let x = (y / 64) % 2 ? -60 : 0; x < W; x += 120) g.fillRect(x + 4, y + 4, 112, 56);
  g.globalAlpha = 1;
  g.textAlign = 'center';
  g.fillStyle = '#f6efe2';
  g.font = 'italic 600 72px Fraunces, Georgia, serif';
  g.fillText('DA-IICT Verse', W / 2, 200);
  g.font = '220px system-ui, "Apple Color Emoji", "Noto Color Emoji", sans-serif';
  g.fillText(o.icon, W / 2, 560);
  g.font = '700 84px "DM Sans", system-ui, sans-serif';
  g.fillText(o.name, W / 2, 720);
  // Score slab.
  g.fillStyle = '#f6efe2';
  roundRect(g, 120, 800, W - 240, 420, 48);
  g.fill();
  g.fillStyle = '#2b211b';
  g.font = '800 170px "DM Sans", system-ui, sans-serif';
  fit(g, o.score, W / 2, 1010, W - 320);
  g.font = '500 48px "DM Sans", system-ui, sans-serif';
  g.fillStyle = '#6b5a4e';
  if (o.detail) fit(g, o.detail, W / 2, 1090, W - 320);
  g.fillStyle = o.newBest ? '#b5651d' : '#6b5a4e';
  g.font = `${o.newBest ? 800 : 600} 50px "DM Sans", system-ui, sans-serif`;
  g.fillText(o.newBest ? '🏆 NEW PERSONAL BEST' : `Best ${o.best}`, W / 2, 1170);
  // Who.
  g.fillStyle = '#f6efe2';
  g.font = '700 64px "DM Sans", system-ui, sans-serif';
  fit(g, o.player || 'Fresher', W / 2, 1400, W - 200);
  g.font = '500 44px "DM Sans", system-ui, sans-serif';
  g.globalAlpha = 0.85;
  g.fillText([o.wing ? `Wing ${o.wing}` : '', o.level].filter(Boolean).join(' · '), W / 2, 1470);
  const d = new Date(Date.now() + 5.5 * 3600e3);
  g.fillText(d.toISOString().slice(0, 10).split('-').reverse().join('/') + ' · Gandhinagar', W / 2, 1530);
  g.globalAlpha = 1;
  g.font = '800 56px "DM Sans", system-ui, sans-serif';
  g.fillStyle = '#f6d28a';
  g.fillText('Beat that 😤', W / 2, 1720);
  g.font = '500 38px "DM Sans", system-ui, sans-serif';
  g.fillStyle = '#f6efe2';
  g.globalAlpha = 0.7;
  g.fillText(location.host || 'daiict-verse', W / 2, 1800);
  g.globalAlpha = 1;
  return c;
}
function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
function fit(g: CanvasRenderingContext2D, text: string, x: number, y: number, max: number) {
  const w = g.measureText(text).width;
  if (w > max) { g.save(); g.translate(x, y); g.scale(max / w, 1); g.fillText(text, 0, 0); g.restore(); }
  else g.fillText(text, x, y);
}

// ---------- built-in test game: Samosa Snatch (?game=demo) ----------
/** 20 s: tap the samosas before they go cold; 🌶 golden ones are +3, ☕ steals a second. DOM only, 0 draw calls. */
function demo(ctx: MinigameContext): Minigame {
  const ROUND = 20;
  let left = ROUND, score = 0, spawnT = 0, hits = 0, misses = 0, ended = false;
  const items: { el: HTMLElement; ttl: number; pts: number }[] = [];
  const spawn = () => {
    const r = ctx.root.getBoundingClientRect();
    const roll = Math.random();
    const pts = roll < 0.12 ? 3 : roll < 0.22 ? -1 : 1;
    const el = ctx.root.appendChild(document.createElement('button'));
    el.type = 'button';
    el.className = 'mg-demo-item';
    el.textContent = pts === 3 ? '🌶️' : pts < 0 ? '☕' : '🥟';
    el.style.left = `${8 + Math.random() * 84}%`;
    el.style.top = `${Math.max(14, 12 + Math.random() * 76)}%`;
    if (r.height < 500) el.style.top = `${18 + Math.random() * 64}%`;
    items.push({ el, ttl: 1.6 - Math.min(0.7, (ROUND - left) * 0.03), pts });
  };
  return {
    name: 'Samosa Snatch', icon: '🥟', unit: 'samosas',
    enter() { ctx.hud(`⏱ ${ROUND}s · 0`); ctx.toast('Garam samosa tap karo! ☕ mat chhuna.', '🥟'); },
    update(dt, _t, input) {
      if (ended) return;
      left -= dt;
      if ((spawnT -= dt) <= 0) { spawnT = 0.45 + Math.random() * 0.35; spawn(); }
      for (const tap of input.taps) {
        const i = items.findIndex((it) => it.el === tap.target);
        if (i < 0) { misses++; continue; }
        const it = items[i];
        score = Math.max(0, score + it.pts);
        if (it.pts > 0) hits++;
        if (it.pts < 0) { left -= 1; ctx.toast('Chai spill! −1s', '☕'); }
        it.el.classList.add(it.pts < 0 ? 'bad' : 'got');
        setTimeout(() => it.el.remove(), 200);
        items.splice(i, 1);
      }
      for (let i = items.length - 1; i >= 0; i--) {
        if ((items[i].ttl -= dt) > 0) continue;
        items[i].el.remove();
        items.splice(i, 1);
      }
      ctx.hud(`⏱ ${Math.max(0, Math.ceil(left))}s · ${score}`);
      if (left <= 0) { ended = true; ctx.finish(); }
    },
    exit() { for (const it of items) it.el.remove(); items.length = 0; },
    score: () => ({ score, detail: `${hits} grabbed · ${misses} missed taps` }),
    reward: (s) => ({ rupees: Math.min(40, s * 2), xp: 15 + Math.min(30, s) }),
  };
}
