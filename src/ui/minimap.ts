import type { Vec2 } from '../world/geo';
import type { Campus } from '../world/types';
import { drawCampusBase, drawPin, drawPlayerArrow, MAP_BG_DARK, type MapBase } from './mapBase';

interface MapLabel { name: string; pos: { x: number; z: number } }
interface Spot { name: string; x: number; z: number }

const DISCOVER_KEY = 'daiict-verse:discovered';
const DISCOVER_M = 30;

/**
 * North-up minimap card: the static campus is drawn once to an offscreen canvas, then panned around the player.
 * Named places show as dots; their names appear once the player has been near them ("discovered").
 */
export class Minimap {
  private base: MapBase;
  private ctx: CanvasRenderingContext2D;
  private spots: Spot[] = [];
  private seenLabels = -1;
  private discovered: Set<string>;
  private discoverTimer = 0;
  private lastCount = '';

  constructor(private canvas: HTMLCanvasElement, campus: Campus, private labels: MapLabel[], private counter?: HTMLElement) {
    const dpr = Math.min(devicePixelRatio, 2);
    canvas.width = canvas.clientWidth * dpr || 480;
    canvas.height = canvas.clientHeight * dpr || 400;
    this.ctx = canvas.getContext('2d')!;
    this.base = drawCampusBase(campus, 1.6, 40, 'dark');
    let saved: unknown = null;
    try { saved = JSON.parse(localStorage.getItem(DISCOVER_KEY) || 'null'); } catch { /* corrupt: start over */ }
    this.discovered = new Set(Array.isArray(saved) ? saved.filter((n): n is string => typeof n === 'string') : []);
  }

  /** Labels can be appended later (shops), so dedupe lazily whenever the list grows. */
  private refreshSpots() {
    if (this.labels.length === this.seenLabels) return;
    this.seenLabels = this.labels.length;
    const byName = new Map<string, Spot>();
    for (const l of this.labels) if (l.name && !byName.has(l.name)) byName.set(l.name, { name: l.name, x: l.pos.x, z: l.pos.z });
    this.spots = [...byName.values()];
    this.lastCount = '';
  }

  /** Mark places within DISCOVER_M as discovered and refresh the counter. Cheap; call every frame. */
  updateDiscovered(dt: number, px: number, pz: number) {
    this.refreshSpots();
    if ((this.discoverTimer -= dt) > 0) return;
    this.discoverTimer = 0.25;
    let changed = false;
    for (const s of this.spots) {
      if (!this.discovered.has(s.name) && Math.hypot(s.x - px, s.z - pz) <= DISCOVER_M) {
        this.discovered.add(s.name);
        changed = true;
      }
    }
    if (changed) localStorage.setItem(DISCOVER_KEY, JSON.stringify([...this.discovered]));
    const n = this.spots.filter((s) => this.discovered.has(s.name)).length;
    const text = `${n} / ${this.spots.length} places`;
    // " discovered" is its own span so the compact HUD can drop it and keep the line as narrow as the minimap.
    if (this.counter && text !== this.lastCount) this.counter.innerHTML = `${(this.lastCount = text)}<span class="mm-long"> discovered</span>`;
  }

  draw(px: number, pz: number, heading: number, waypoint: Vec2 | null = null) {
    const { ctx, canvas, base } = this;
    this.refreshSpots();
    const w = canvas.width, h = canvas.height;
    const zoom = w / 340; // px per metre on screen; shows ~340 m across
    const u = w / 240; // UI unit so markers and text scale with the card size
    const cx = w / 2, cy = h / 2;
    ctx.save();
    ctx.fillStyle = MAP_BG_DARK;
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(zoom / base.scale, zoom / base.scale);
    ctx.drawImage(base.canvas, -(px - base.ox) * base.scale, -(pz - base.oz) * base.scale);
    ctx.restore();

    // Place dots + names (names only once discovered), skipping names that would overlap.
    const fs = Math.round(11 * u);
    ctx.font = `600 ${fs}px 'DM Sans', sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.lineJoin = 'round';
    const taken: [number, number, number, number][] = [];
    // Nearest first, so the places around the player win collisions.
    const visible = this.spots
      .map((s) => ({ s, x: cx + (s.x - px) * zoom, y: cy + (s.z - pz) * zoom }))
      .filter((v) => v.x > -40 * u && v.x < w + 40 * u && v.y > -20 * u && v.y < h + 20 * u)
      .sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy));
    for (const v of visible) {
      ctx.beginPath();
      ctx.arc(v.x, v.y, 3 * u, 0, Math.PI * 2);
      ctx.fillStyle = '#f1e9d6';
      ctx.fill();
      ctx.lineWidth = 1.2 * u;
      ctx.strokeStyle = 'rgba(20, 30, 25, 0.6)';
      ctx.stroke();
      if (!this.discovered.has(v.s.name)) continue;
      const tw = ctx.measureText(v.s.name).width;
      const box: [number, number, number, number] = [v.x - tw / 2 - 2, v.y - 5 * u - fs, v.x + tw / 2 + 2, v.y - 5 * u];
      if (taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])) continue;
      taken.push(box);
      ctx.lineWidth = 3 * u;
      ctx.strokeStyle = 'rgba(20, 30, 25, 0.85)';
      ctx.strokeText(v.s.name, v.x, v.y - 5 * u);
      ctx.fillStyle = '#f1e9d6';
      ctx.fillText(v.s.name, v.x, v.y - 5 * u);
    }

    if (waypoint) {
      const dx = (waypoint[0] - px) * zoom, dz = (waypoint[1] - pz) * zoom;
      const m = 14 * u;
      if (Math.abs(dx) < cx - m && Math.abs(dz) < cy - m) drawPin(ctx, cx + dx, cy + dz, u);
      else {
        // Off the edge: a triangle on the card's edge pointing toward the waypoint.
        const a = Math.atan2(dz, dx);
        const inset = 10 * u;
        const t = Math.min((cx - inset) / Math.abs(Math.cos(a) || 1e-6), (cy - inset) / Math.abs(Math.sin(a) || 1e-6));
        ctx.save();
        ctx.translate(cx + Math.cos(a) * t, cy + Math.sin(a) * t);
        ctx.rotate(a);
        ctx.beginPath();
        ctx.moveTo(8 * u, 0);
        ctx.lineTo(-5 * u, 6 * u);
        ctx.lineTo(-5 * u, -6 * u);
        ctx.closePath();
        ctx.fillStyle = '#a8553a';
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }
    ctx.restore();
    drawPlayerArrow(ctx, cx, cy, heading, u, '#f4ecd8', 'rgba(20, 30, 25, 0.8)');
  }
}
