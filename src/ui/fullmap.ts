import { pointInRing, type Vec2 } from '../world/geo';
import type { Campus } from '../world/types';
import { SPECIES_COLOR, type Species } from '../npc/species';
import { drawCampusBase, drawPin, drawPlayerArrow, MAP_BG, type MapBase } from './mapBase';
import './map.css';

export interface MapDot { x: number; z: number; species: Species }

const LEGEND: [Species, string][] = [['dog', 'Dogs'], ['peacock', 'Peacocks'], ['squirrel', 'Squirrels'], ['pigeon', 'Pigeons']];

/**
 * Fullscreen north-up campus map. Drag to pan, wheel / pinch to zoom, click to set a waypoint.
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

  constructor(
    private campus: Campus,
    private opts: { onWaypoint(pos: Vec2 | null): void; getWaypoint(): Vec2 | null; onClose(): void },
  ) {
    this.base = drawCampusBase(campus, 3);
    this.root = document.createElement('section');
    this.root.id = 'fullmap';
    this.root.hidden = true;
    this.root.setAttribute('aria-label', 'Campus map');
    this.root.innerHTML = `
      <canvas class="fullmap-canvas" aria-label="Campus map. Click to set a waypoint."></canvas>
      <header class="fullmap-head">
        <strong>DA-IICT campus map</strong>
        <button type="button" class="fullmap-close" aria-label="Close map">✕ <kbd>M</kbd></button>
      </header>
      <ul class="fullmap-legend">
        <li><i class="you"></i>You</li>
        <li><i class="pin"></i>Waypoint</li>
        ${LEGEND.map(([s, n]) => `<li><i style="background:${SPECIES_COLOR[s]}"></i>${n}</li>`).join('')}
      </ul>
      <div class="fullmap-hint">Click to set a waypoint · drag to pan · scroll to zoom · M / Esc to close</div>`;
    document.body.appendChild(this.root);
    this.canvas = this.root.querySelector('canvas')!;
    this.ctx = this.canvas.getContext('2d')!;
    this.root.querySelector('.fullmap-close')!.addEventListener('click', () => { this.hide(); this.opts.onClose(); });
    this.bindPointer();
    addEventListener('resize', () => { if (this.open) this.resize(); });
  }

  show(px: number, pz: number) {
    if (this.open) return;
    this.open = true;
    this.root.hidden = false;
    this.resize();
    const b = this.campus.bounds;
    // Fit the whole campus, centred on the player so "where am I" is instant.
    this.zoom = this.minZoom;
    this.cx = (b.minX + b.maxX) / 2 * 0.5 + px * 0.5;
    this.cz = (b.minZ + b.maxZ) / 2 * 0.5 + pz * 0.5;
    this.clampView();
  }

  hide() {
    this.open = false;
    this.root.hidden = true;
    this.pointers.clear();
  }

  private resize() {
    this.dpr = Math.min(devicePixelRatio, 2);
    this.canvas.width = Math.round(this.canvas.clientWidth * this.dpr);
    this.canvas.height = Math.round(this.canvas.clientHeight * this.dpr);
    const b = this.campus.bounds, pad = 30;
    this.minZoom = Math.min(this.canvas.width / (b.maxX - b.minX + pad * 2), this.canvas.height / (b.maxZ - b.minZ + pad * 2));
    this.clampView();
  }

  private clampView() {
    this.zoom = Math.min(Math.max(this.zoom, this.minZoom), 8 * this.dpr);
    const b = this.campus.bounds;
    this.cx = Math.min(Math.max(this.cx, b.minX), b.maxX);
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
      if (!prev) return;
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
    c.addEventListener('pointercancel', (e) => { this.pointers.delete(e.pointerId); this.dragDist = Infinity; });
  }

  private pinchSpan() {
    const [a, b] = [...this.pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  private click(sx: number, sy: number) {
    const [x, z] = this.toWorld(sx, sy);
    const wp = this.opts.getWaypoint();
    // Clicking on the existing pin removes it.
    if (wp && Math.hypot(wp[0] - x, wp[1] - z) * this.zoom < 14 * this.dpr) { this.opts.onWaypoint(null); return; }
    if (pointInRing(x, z, this.campus.boundary)) this.opts.onWaypoint([x, z]);
  }

  draw(player: { x: number; z: number; heading: number }, waypoint: Vec2 | null, dots: Iterable<MapDot>) {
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

    const r = Math.max(3.5, Math.min(6, z * 1.2)) * u;
    for (const d of dots) {
      ctx.beginPath();
      ctx.arc(sx(d.x), sy(d.z), r, 0, Math.PI * 2);
      ctx.fillStyle = SPECIES_COLOR[d.species];
      ctx.fill();
      ctx.lineWidth = 1 * u;
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.stroke();
    }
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
}
