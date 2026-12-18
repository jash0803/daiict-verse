import { pointInRing, type Vec2 } from '../world/geo';
import type { Campus } from '../world/types';
import { drawCampusBase, drawPin, drawPlayerArrow, MAP_BG, type MapBase } from './mapBase';
import type { Destination } from './destinations';
import './map.css';

/** Club categories in panel order (keys are `ClubKind`). */
const CLUB_GROUPS: Record<string, string> = { tech: 'Technical', cultural: 'Cultural', hobby: 'Literary & hobby' };
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/**
 * Fullscreen north-up campus map with every building named. Click a building (on the map or in the Buildings
 * panel) to teleport to its door; click open ground to set a waypoint. Drag to pan, wheel / pinch to zoom.
 * Opening/closing by key (M, Esc) is handled by the game loop; this class owns the DOM and drawing.
 */
export class FullMap {
  open = false;
  private root: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private base: MapBase;
  private dpr = 1;
  /** View: world point at the canvas centre, and device pixels per metre. */
  private cx = 0;
  private cz = 0;
  private zoom = 1;
  private minZoom = 1;
  private pointers = new Map<number, { x: number; y: number }>();
  private dragDist = 0;
  private pinchDist = 0;
  private destinations: Destination[] = [];
  /** Destination under the pointer in the Go-to panel, outlined on the map. */
  private hot: Destination | null = null;
  /** Name tags drawn last frame, in canvas pixels, so tapping a name counts as tapping its building. */
  private tags: { d: Destination; box: [number, number, number, number] }[] = [];

  constructor(
    private campus: Campus,
    private opts: { onWaypoint(pos: Vec2 | null): void; getWaypoint(): Vec2 | null; onClose(): void; onTeleport(d: Destination): void },
  ) {
    this.base = drawCampusBase(campus, 3);
    this.root = document.createElement('section');
    this.root.id = 'fullmap';
    this.root.hidden = true;
    this.root.setAttribute('aria-label', 'Campus map');
    this.root.innerHTML = `
      <canvas class="fullmap-canvas" aria-label="Campus map. Click a building to go there, or open ground to set a waypoint."></canvas>
      <header class="fullmap-head">
        <strong>DA-IICT campus map</strong>
        <button type="button" class="fullmap-close" aria-label="Close map">✕ <kbd>M</kbd></button>
      </header>
      <ul class="fullmap-legend">
        <li><i class="you"></i>You</li>
        <li><i class="pin"></i>Waypoint</li>
        <li><i class="game">🎮</i>Minigame</li>
        <li><i class="club"></i>Club</li>
      </ul>
      <div class="fullmap-side">
        <div class="fullmap-tabs" role="tablist" aria-label="Map lists">
          <button type="button" role="tab" data-tab="buildings">Buildings</button>
          <button type="button" role="tab" data-tab="clubs">Clubs</button>
          <button type="button" role="tab" data-tab="games">Games</button>
        </div>
        <nav class="fullmap-goto fullmap-buildings" aria-label="Buildings: pick a category, tap one to teleport there">
          <h2 class="fullmap-goto-title">Buildings</h2>
          <div class="fullmap-cats" role="tablist" aria-label="Building categories"></div>
          <div class="fullmap-goto-list"></div>
        </nav>
        <nav class="fullmap-goto fullmap-clubs" aria-label="Clubs: pick a category, tap one to go to its rep">
          <h2 class="fullmap-goto-title">Clubs</h2>
          <div class="fullmap-cats" role="tablist" aria-label="Club categories"></div>
          <div class="fullmap-goto-list"></div>
        </nav>
        <nav class="fullmap-goto fullmap-games" aria-label="Minigames: tap one to go to its spot">
          <h2 class="fullmap-goto-title">🎮 Minigames</h2>
          <div class="fullmap-goto-list"></div>
        </nav>
      </div>
      <div class="fullmap-hint">Click a building or club to go there · click ground for a waypoint · drag to pan · scroll to zoom · M / Esc to close</div>`;
    document.body.appendChild(this.root);
    this.canvas = this.root.querySelector('canvas')!;
    this.ctx = this.canvas.getContext('2d')!;
    this.root.querySelector('.fullmap-close')!.addEventListener('click', () => { this.hide(); this.opts.onClose(); });
    this.bindPointer();
    const pick = (e: Event) => this.destinations[Number((e.target as HTMLElement).closest<HTMLElement>('[data-i]')?.dataset.i ?? NaN)];
    for (const list of this.root.querySelectorAll<HTMLElement>('.fullmap-goto-list')) {
      list.addEventListener('pointerover', (e) => { this.hot = pick(e) ?? null; });
      list.addEventListener('pointerleave', () => { this.hot = null; });
      list.addEventListener('focusin', (e) => { this.hot = pick(e) ?? null; });
      list.addEventListener('click', (e) => {
        const d = pick(e);
        if (!d) return;
        this.hide();
        this.opts.onTeleport(d);
      });
    }
    this.root.querySelector('.fullmap-side')!.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-g], [data-club], [data-tab]');
      if (el?.dataset.g) this.showGroup(el.dataset.g);
      else if (el?.dataset.club) this.showClubs(el.dataset.club);
      else if (el?.dataset.tab) this.showTab(el.dataset.tab);
    });
    this.showTab('buildings');
    addEventListener('resize', () => { if (this.open) this.resize(); });
  }

  setDestinations(list: Destination[]) {
    this.destinations = list;
    // Minigames and clubs get their own lists; buildings and clubs are split into category chips.
    const games = list.map((d, i) => [d, i] as const).filter(([d]) => d.icon && !d.club);
    this.root.querySelector('.fullmap-games .fullmap-goto-list')!.innerHTML =
      `<ul>${games.map(([d, i]) => `<li><button type="button" data-i="${i}">${esc(d.name)}</button></li>`).join('')}</ul>`;
    const groups = [...new Set(list.filter((d) => !d.icon).map((d) => d.group))];
    this.root.querySelector('.fullmap-buildings .fullmap-cats')!.innerHTML = groups.map((g) => `<button type="button" role="tab" data-g="${esc(g)}">${esc(g)}</button>`).join('');
    this.showGroup(groups.includes(this.group) ? this.group : groups[0] ?? '');
    const kinds = Object.keys(CLUB_GROUPS).filter((k) => list.some((d) => d.club && d.group === k));
    this.root.querySelector('.fullmap-clubs .fullmap-cats')!.innerHTML = kinds.map((k) => `<button type="button" role="tab" data-club="${k}">${esc(CLUB_GROUPS[k])}</button>`).join('');
    this.showClubs(kinds.includes(this.clubKind) ? this.clubKind : kinds[0] ?? '');
  }

  /** Category shown in the Buildings panel (and tinted on the map). */
  private group = '';
  private showGroup(g: string) {
    this.group = g;
    for (const b of this.root.querySelectorAll<HTMLElement>('[data-g]')) b.setAttribute('aria-selected', String(b.dataset.g === g));
    const items = this.destinations.map((d, i) => [d, i] as const).filter(([d]) => !d.icon && d.group === g);
    this.root.querySelector('.fullmap-buildings .fullmap-goto-list')!.innerHTML =
      `<ul>${items.map(([d, i]) => `<li><button type="button" data-i="${i}">${esc(d.name)}</button></li>`).join('')}</ul>`;
  }

  /** Club category shown in the Clubs panel (and marked on the map). */
  private clubKind = '';
  private showClubs(kind: string) {
    this.clubKind = kind;
    for (const b of this.root.querySelectorAll<HTMLElement>('[data-club]')) b.setAttribute('aria-selected', String(b.dataset.club === kind));
    const items = this.destinations.map((d, i) => [d, i] as const).filter(([d]) => d.club && d.group === kind);
    this.root.querySelector('.fullmap-clubs .fullmap-goto-list')!.innerHTML =
      `<ul>${items.map(([d, i]) => `<li><button type="button" data-i="${i}">${d.icon} ${esc(d.name)}<small>${esc(d.club!.place)}</small></button></li>`).join('')}</ul>`;
  }

  /** Phones show one list at a time; on wide screens all three are visible and the tabs are hidden. */
  private tab = '';
  private showTab(tab: string) {
    this.tab = tab;
    this.root.dataset.tab = tab;
    for (const b of this.root.querySelectorAll<HTMLElement>('.fullmap-tabs [data-tab]')) b.setAttribute('aria-selected', String(b.dataset.tab === tab));
  }

  show() {
    if (this.open) return;
    this.open = true;
    this.root.hidden = false;
    this.resize();
    const b = this.campus.bounds;
    // Fit the whole campus (so you're always on screen) in the space beside the Buildings panel.
    this.zoom = this.minZoom;
    this.cx = (b.minX + b.maxX) / 2 - (this.panelInset() - this.rightInset()) / 2 / this.zoom;
    this.cz = (b.minZ + b.maxZ) / 2 + (this.bottomInset() - this.topInset()) / 2 / this.zoom;
    this.clampView();
  }

  hide() {
    this.open = false;
    this.root.hidden = true;
    this.pointers.clear();
    this.hot = null;
  }

  /** Canvas pixels covered by the lists on the left (0 on portrait phones, where they're a bottom sheet). */
  private panelInset() {
    if (this.portrait()) return 0;
    const nav = this.root.querySelector(this.compact() ? '.fullmap-side' : '.fullmap-buildings')!.getBoundingClientRect();
    return Math.max(0, nav.right - this.canvas.getBoundingClientRect().left) * this.dpr;
  }

  /** Canvas pixels covered by the Minigames + Clubs column (wide screens only). */
  private rightInset() {
    if (this.compact()) return 0;
    const nav = this.root.querySelector('.fullmap-clubs')!.getBoundingClientRect();
    return Math.max(0, this.canvas.getBoundingClientRect().right - nav.left) * this.dpr;
  }

  /** Same media queries as map.css: phones either way up, and the portrait ones with a bottom sheet. */
  private compact() { return matchMedia('(max-width: 700px), (max-height: 500px)').matches; }
  private portrait() { return matchMedia('(max-width: 700px) and (min-height: 501px)').matches; }
  private bottomInset() {
    if (!this.portrait()) return 0;
    const sheet = this.root.querySelector('.fullmap-side')!.getBoundingClientRect();
    return Math.max(0, this.canvas.getBoundingClientRect().bottom - sheet.top) * this.dpr;
  }
  private topInset() {
    if (!this.portrait()) return 0;
    const head = this.root.querySelector('.fullmap-head')!.getBoundingClientRect();
    return Math.max(0, head.bottom - this.canvas.getBoundingClientRect().top) * this.dpr;
  }

  private resize() {
    this.dpr = Math.min(devicePixelRatio, 2);
    this.canvas.width = Math.round(this.canvas.clientWidth * this.dpr);
    this.canvas.height = Math.round(this.canvas.clientHeight * this.dpr);
    const b = this.campus.bounds, pad = 30;
    const free = this.canvas.height - this.bottomInset() - this.topInset();
    this.minZoom = Math.min((this.canvas.width - this.panelInset() - this.rightInset()) / (b.maxX - b.minX + pad * 2), free / (b.maxZ - b.minZ + pad * 2));
    this.clampView();
  }

  private clampView() {
    this.zoom = Math.min(Math.max(this.zoom, this.minZoom), 8 * this.dpr);
    const b = this.campus.bounds;
    // Allow panning far enough that the campus's west edge can clear the Buildings panel.
    this.cx = Math.min(Math.max(this.cx, b.minX - this.panelInset() / this.zoom), b.maxX + this.rightInset() / this.zoom);
    this.cz = Math.min(Math.max(this.cz, b.minZ - this.topInset() / this.zoom), b.maxZ + this.bottomInset() / this.zoom);
  }

  private toWorld(sx: number, sy: number): Vec2 {
    const r = this.canvas.getBoundingClientRect();
    const x = (sx - r.left) * this.dpr, y = (sy - r.top) * this.dpr;
    return [this.cx + (x - this.canvas.width / 2) / this.zoom, this.cz + (y - this.canvas.height / 2) / this.zoom];
  }

  private zoomAt(sx: number, sy: number, factor: number) {
    const [wx, wz] = this.toWorld(sx, sy);
    const before = this.zoom;
    this.zoom = Math.min(Math.max(this.zoom * factor, this.minZoom), 8 * this.dpr);
    const k = before / this.zoom;
    // Keep the world point under the cursor fixed.
    this.cx = wx - (wx - this.cx) * k;
    this.cz = wz - (wz - this.cz) * k;
    this.clampView();
  }

  private bindPointer() {
    const c = this.canvas;
    c.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
    c.addEventListener('pointerdown', (e) => {
      c.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 1) this.dragDist = 0;
      if (this.pointers.size === 2) { this.pinchDist = this.pinchSpan(); this.dragDist = Infinity; }
    });
    c.addEventListener('pointermove', (e) => {
      const prev = this.pointers.get(e.pointerId);
      if (!prev) {
        // Plain hover (mouse): highlight the building under the cursor.
        if (e.pointerType === 'mouse') { this.hot = this.destAt(e.clientX, e.clientY); c.style.cursor = this.hot ? 'pointer' : ''; }
        return;
      }
      const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 1) {
        this.dragDist += Math.hypot(dx, dy);
        this.cx -= (dx * this.dpr) / this.zoom;
        this.cz -= (dy * this.dpr) / this.zoom;
        this.clampView();
      } else if (this.pointers.size === 2) {
        const span = this.pinchSpan();
        const [a, b] = [...this.pointers.values()];
        if (this.pinchDist > 0) this.zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, span / this.pinchDist);
        this.pinchDist = span;
      }
    });
    const up = (e: PointerEvent) => {
      if (!this.pointers.has(e.pointerId)) return;
      this.pointers.delete(e.pointerId);
      if (this.pointers.size === 0 && this.dragDist < 5) this.click(e.clientX, e.clientY);
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointerleave', () => { if (this.pointers.size === 0) { this.hot = null; c.style.cursor = ''; } });
    c.addEventListener('pointercancel', (e) => { this.pointers.delete(e.pointerId); this.dragDist = Infinity; });
  }

  private pinchSpan() {
    const [a, b] = [...this.pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  /** The destination whose name tag or footprint is under a screen point. */
  private destAt(sx: number, sy: number): Destination | null {
    const r = this.canvas.getBoundingClientRect();
    const px = (sx - r.left) * this.dpr, py = (sy - r.top) * this.dpr;
    for (const t of this.tags) if (px >= t.box[0] && px <= t.box[2] && py >= t.box[1] && py <= t.box[3]) return t.d;
    const [x, z] = this.toWorld(sx, sy);
    for (const d of this.destinations) {
      if (d.club) continue; // only the markers drawn this frame (in `tags`) can be tapped
      if (d.ring ? pointInRing(x, z, d.ring) : Math.hypot(d.center[0] - x, d.center[1] - z) * this.zoom < 14 * this.dpr) return d;
    }
    return null;
  }

  private click(sx: number, sy: number) {
    const [x, z] = this.toWorld(sx, sy);
    const wp = this.opts.getWaypoint();
    // Clicking on the existing pin removes it.
    if (wp && Math.hypot(wp[0] - x, wp[1] - z) * this.zoom < 14 * this.dpr) { this.opts.onWaypoint(null); return; }
    const d = this.destAt(sx, sy);
    if (d) { this.hide(); this.opts.onTeleport(d); return; }
    if (pointInRing(x, z, this.campus.boundary)) this.opts.onWaypoint([x, z]);
  }

  draw(player: { x: number; z: number; heading: number }, waypoint: Vec2 | null) {
    if (!this.open) return;
    const { ctx, canvas, base } = this;
    const w = canvas.width, h = canvas.height, z = this.zoom, u = this.dpr;
    const sx = (x: number) => w / 2 + (x - this.cx) * z;
    const sy = (y: number) => h / 2 + (y - this.cz) * z;
    ctx.fillStyle = MAP_BG;
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.translate(sx(base.ox), sy(base.oz));
    ctx.scale(z / base.scale, z / base.scale);
    ctx.drawImage(base.canvas, 0, 0);
    ctx.restore();

    this.drawGroup(sx, sy);
    this.drawNames(sx, sy);
    this.drawGames(sx, sy);
    this.drawClubs(sx, sy);
    if (this.hot) this.drawHot(this.hot, sx, sy);

    if (waypoint) {
      ctx.setLineDash([6 * u, 6 * u]);
      ctx.beginPath();
      ctx.moveTo(sx(player.x), sy(player.z));
      ctx.lineTo(sx(waypoint[0]), sy(waypoint[1]));
      ctx.strokeStyle = 'rgba(168, 85, 58, 0.8)';
      ctx.lineWidth = 2 * u;
      ctx.stroke();
      ctx.setLineDash([]);
      drawPin(ctx, sx(waypoint[0]), sy(waypoint[1]), 1.4 * u);
    }
    drawPlayerArrow(ctx, sx(player.x), sy(player.z), player.heading, 1.3 * u);
  }

  /** Every building's name at its centre, skipping ones that would overlap (zoom in to see them all). */
  private drawNames(sx: (x: number) => number, sy: (z: number) => number) {
    const { ctx, canvas } = this, u = this.dpr;
    const fs = Math.round(11 * u);
    ctx.save();
    ctx.font = `700 ${fs}px 'DM Sans', sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    this.tags = [];
    for (const d of this.destinations) {
      if (d === this.hot || d.icon) continue;
      const x = sx(d.center[0]), y = sy(d.center[1]);
      if (x < -60 * u || x > canvas.width + 60 * u || y < -20 * u || y > canvas.height + 20 * u) continue;
      const tw = ctx.measureText(d.name).width;
      const box: [number, number, number, number] = [x - tw / 2 - 3 * u, y - fs / 2 - 2 * u, x + tw / 2 + 3 * u, y + fs / 2 + 2 * u];
      if (this.tags.some(({ box: t }) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])) continue;
      this.tags.push({ d, box });
      ctx.lineWidth = 3.5 * u;
      ctx.strokeStyle = 'rgba(255, 250, 240, 0.92)';
      ctx.strokeText(d.name, x, y);
      ctx.fillStyle = '#2a2118';
      ctx.fillText(d.name, x, y);
    }
    ctx.restore();
  }

  /** Soft tint over every building in the category picked in the Buildings panel. */
  private drawGroup(sx: (x: number) => number, sy: (z: number) => number) {
    const { ctx } = this;
    ctx.save();
    ctx.fillStyle = 'rgba(168, 85, 58, 0.28)';
    ctx.strokeStyle = 'rgba(168, 85, 58, 0.85)';
    ctx.lineWidth = 1.5 * this.dpr;
    for (const d of this.destinations) {
      if (d.icon || d.group !== this.group || !d.ring) continue;
      ctx.beginPath();
      d.ring.forEach(([x, z], i) => (i ? ctx.lineTo(sx(x), sy(z)) : ctx.moveTo(sx(x), sy(z))));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Minigame spots: a gold-ringed emoji badge each. Tapping one (tags put it first) teleports you onto the spot. */
  private drawGames(sx: (x: number) => number, sy: (z: number) => number) {
    const { ctx } = this, u = this.dpr, r = 13 * u;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `${Math.round(14 * u)}px system-ui, "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
    for (const d of this.destinations) {
      if (!d.icon || d.club) continue;
      const x = sx(d.center[0]), y = sy(d.center[1]);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(43, 33, 27, 0.85)';
      ctx.fill();
      ctx.lineWidth = 2.5 * u;
      ctx.strokeStyle = '#f2c14e';
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.fillText(d.icon, x, y + u);
      this.tags.unshift({ d, box: [x - r, y - r, x + r, y + r] });
    }
    ctx.restore();
  }

  /** The picked club category: a badge in each club's colour where its rep stands. On phones, only on the Clubs tab. */
  private drawClubs(sx: (x: number) => number, sy: (z: number) => number) {
    if (this.compact() && this.tab !== 'clubs') return;
    const { ctx } = this, u = this.dpr, r = 11 * u;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `${Math.round(12 * u)}px system-ui, "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
    for (const d of this.destinations) {
      if (!d.club || d.group !== this.clubKind) continue;
      const x = sx(d.center[0]), y = sy(d.center[1]);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = '#fffaf0';
      ctx.fill();
      ctx.lineWidth = 3 * u;
      ctx.strokeStyle = d.club.color;
      ctx.stroke();
      ctx.fillStyle = '#2a2118';
      ctx.fillText(d.icon!, x, y + u);
      this.tags.unshift({ d, box: [x - r, y - r, x + r, y + r] });
    }
    ctx.restore();
  }

  /** Outline + name tag for the hovered destination (map or Buildings panel). */
  private drawHot(d: Destination, sx: (x: number) => number, sy: (z: number) => number) {
    const { ctx } = this, u = this.dpr;
    ctx.save();
    if (d.ring) {
      ctx.beginPath();
      d.ring.forEach(([x, z], i) => (i ? ctx.lineTo(sx(x), sy(z)) : ctx.moveTo(sx(x), sy(z))));
      ctx.closePath();
      ctx.fillStyle = 'rgba(168, 85, 58, 0.35)';
      ctx.fill();
      ctx.lineWidth = 3 * u;
      ctx.strokeStyle = '#a8553a';
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(sx(d.door[0]), sy(d.door[1]), 6 * u, 0, Math.PI * 2);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.lineWidth = 2.5 * u;
    ctx.strokeStyle = '#a8553a';
    ctx.stroke();
    ctx.font = `700 ${13 * u}px 'DM Sans', sans-serif`;
    const tw = ctx.measureText(d.name).width, x = sx(d.center[0]), y = sy(d.center[1]) - 18 * u;
    ctx.fillStyle = 'rgba(255, 250, 240, 0.95)';
    ctx.beginPath();
    ctx.roundRect(x - tw / 2 - 8 * u, y - 12 * u, tw + 16 * u, 22 * u, 8 * u);
    ctx.fill();
    ctx.fillStyle = '#2a2118';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(d.name, x, y);
    ctx.restore();
  }
}
