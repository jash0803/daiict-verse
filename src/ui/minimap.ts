import type { Vec2 } from '../world/geo';
import type { Campus } from '../world/types';
import { drawCampusBase, drawPin, drawPlayerArrow, MAP_BG, type MapBase } from './mapBase';

/** North-up minimap: the static campus is drawn once to an offscreen canvas, then panned around the player. */
export class Minimap {
  private base: MapBase;
  private ctx: CanvasRenderingContext2D;

  constructor(private canvas: HTMLCanvasElement, campus: Campus) {
    const dpr = Math.min(devicePixelRatio, 2);
    canvas.width = canvas.clientWidth * dpr || 360;
    canvas.height = canvas.clientHeight * dpr || 360;
    this.ctx = canvas.getContext('2d')!;
    this.base = drawCampusBase(campus, 1.6);
  }

  draw(px: number, pz: number, heading: number, waypoint: Vec2 | null = null) {
    const { ctx, canvas, base } = this;
    const w = canvas.width, h = canvas.height;
    const zoom = w / 260; // px per metre on screen; shows ~160 m across
    const u = w / 180; // UI unit so markers scale with the minimap size
    ctx.save();
    ctx.clearRect(0, 0, w, h);
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w / 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = MAP_BG;
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(zoom / base.scale, zoom / base.scale);
    ctx.drawImage(base.canvas, -(px - base.ox) * base.scale, -(pz - base.oz) * base.scale);
    ctx.restore();

    if (waypoint) {
      const dx = (waypoint[0] - px) * zoom, dz = (waypoint[1] - pz) * zoom;
      const r = w / 2, d = Math.hypot(dx, dz);
      if (d < r - 14 * u) drawPin(ctx, w / 2 + dx, h / 2 + dz, u);
      else {
        // Off the edge: a triangle on the rim pointing toward the waypoint.
        const a = Math.atan2(dz, dx), rr = r - 9 * u;
        ctx.save();
        ctx.translate(w / 2 + Math.cos(a) * rr, h / 2 + Math.sin(a) * rr);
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
    drawPlayerArrow(ctx, w / 2, h / 2, heading, u);
  }
}
