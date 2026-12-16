import { pointInRing, type Vec2 } from '../world/geo';
import type { Campus } from '../world/types';
import { drawCampusBase, drawPin, drawPlayerArrow, MAP_BG, type MapBase } from './mapBase';
import type { Destination } from './destinations';
import './map.css';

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
      </ul>
      <nav class="fullmap-goto" aria-label="Buildings: tap one to teleport there">
        <h2 class="fullmap-goto-title">Buildings</h2>
        <div class="fullmap-goto-list"></div>
      </nav>
      <div class="fullmap-hint">Click a building to go there · click ground for a waypoint · drag to pan · scroll to zoom · M / Esc to close</div>`;
    document.body.appendChild(this.root);
    this.canvas = this.root.querySelector('canvas')!;
    this.ctx = this.canvas.getContext('2d')!;
    this.root.querySelector('.fullmap-close')!.addEventListener('click', () => { this.hide(); this.opts.onClose(); });
    this.bindPointer();
    const nav = this.root.querySelector<HTMLElement>('.fullmap-goto')!;
    const list = nav.querySelector<HTMLElement>('.fullmap-goto-list')!;
    const pick = (e: Event) => this.destinations[Number((e.target as HTMLElement).closest<HTMLElement>('[data-i]')?.dataset.i ?? NaN)];
    list.addEventListener('pointerover', (e) => { this.hot = pick(e) ?? null; });
    list.addEventListener('pointerleave', () => { this.hot = null; });
    list.addEventListener('focusin', (e) => { this.hot = pick(e) ?? null; });
    list.addEventListener('click', (e) => {
      const d = pick(e);
      if (!d) return;
      this.hide();
      this.opts.onTeleport(d);
    });
    addEventListener('resize', () => { if (this.open) this.resize(); });
  }

  setDestinations(list: Destination[]) {
    this.destinations = list;
    const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    let html = '', group = '';
    list.forEach((d, i) => {
      if (d.group !== group) { html += `${group ? '</ul>' : ''}<h3>${esc(d.group)}</h3><ul>`; group = d.group; }
      html += `<li><button type="button" data-i="${i}">${esc(d.name)}</button></li>`;
    });
    this.root.querySelector('.fullmap-goto-list')!.innerHTML = html + (group ? '</ul>' : '');
  }

  show() {
    if (this.open) return;
    this.open = true;
    this.root.hidden = false;
    this.resize();
    const b = this.campus.bounds;
    // Fit the whole campus (so you're always on screen) in the space beside the Buildings panel.
    this.zoom = this.minZoom;
    this.cx = (b.minX + b.maxX) / 2 - this.panelInset() / 2 / this.zoom;
    this.cz = (b.minZ + b.maxZ) / 2;
    this.clampView();
  }

  hide() {
    this.open = false;
    this.root.hidden = true;
    this.pointers.clear();
    this.hot = null;
  }

  /** Canvas pixels covered by the Buildings panel on the left. */
  private panelInset() {
    const nav = this.root.querySelector('.fullmap-goto')!.getBoundingClientRect();
    return Math.max(0, nav.right - this.canvas.getBoundingClientRect().left) * this.dpr;
  }

  private resize() {
    this.dpr = Math.min(devicePixelRatio, 2);
    this.canvas.width = Math.round(this.canvas.clientWidth * this.dpr);
    this.canvas.height = Math.round(this.canvas.clientHeight * this.dpr);
    const b = this.campus.bounds, pad = 30;
    this.minZoom = Math.min((this.canvas.width - this.panelInset()) / (b.maxX - b.minX + pad * 2), this.canvas.height / (b.maxZ - b.minZ + pad * 2));
    this.clampView();
  }

  private clampView() {
    this.zoom = Math.min(Math.max(this.zoom, this.minZoom), 8 * this.dpr);
    const b = this.campus.bounds;
    // Allow panning far enough that the campus's west edge can clear the Buildings panel.
    this.cx = Math.min(Math.max(this.cx, b.minX - this.panelInset() / this.zoom), b.maxX);
    this.cz = Math.min(Math.max(this.cz, b.minZ), b.maxZ);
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

    this.drawNames(sx, sy);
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
      if (d === this.hot) continue;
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
