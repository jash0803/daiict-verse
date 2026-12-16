import type { Vec2 } from '../world/geo';
import type { Campus } from '../world/types';

export const MAP_BG = '#c9b88d';
export const MAP_BG_DARK = '#1f3a30';

export type MapTheme = 'light' | 'dark';
const PALETTES = {
  light: {
    bg: MAP_BG, boundary: '#a9b97a', path: '#e8dcc4', service: '#6f6b66', building: '#e8d4b0', roof: '#9c968c', outline: true,
    areas: { wood: '#7f9d57', garden: '#93bd63', pitch: '#86b453', water: '#5d9db5', parking: '#a8a39a' } as Record<string, string>,
  },
  dark: {
    bg: MAP_BG_DARK, boundary: '#24423a', path: '#8f9a94', service: '#6c7772', building: '#e6d7b4', roof: '#bdb39c', outline: false,
    areas: { wood: '#2c4a3a', garden: '#335540', pitch: '#9a6a55', water: '#5d9db5', parking: '#3a4a44' } as Record<string, string>,
  },
};

/** Static campus drawn once to an offscreen canvas. Shared by the minimap and the full map. */
export interface MapBase {
  canvas: HTMLCanvasElement;
  /** World x/z of the canvas's top-left corner. */
  ox: number;
  oz: number;
  /** Pixels per metre. */
  scale: number;
}

export function drawCampusBase(campus: Campus, scale: number, pad = 40, theme: MapTheme = 'light'): MapBase {
  const C = PALETTES[theme];
  const b = campus.bounds;
  const ox = b.minX - pad, oz = b.minZ - pad;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil((b.maxX - b.minX + pad * 2) * scale);
  canvas.height = Math.ceil((b.maxZ - b.minZ + pad * 2) * scale);
  const g = canvas.getContext('2d')!;
  const P = (x: number, z: number): [number, number] => [(x - ox) * scale, (z - oz) * scale];
  const poly = (ring: Vec2[], fill: string) => {
    g.beginPath();
    ring.forEach(([x, z], i) => (i ? g.lineTo(...P(x, z)) : g.moveTo(...P(x, z))));
    g.closePath();
    g.fillStyle = fill;
    g.fill();
  };
  g.fillStyle = C.bg;
  g.fillRect(0, 0, canvas.width, canvas.height);
  poly(campus.boundary, C.boundary);
  for (const a of campus.areas) poly(a.ring, C.areas[a.kind]);
  g.lineCap = g.lineJoin = 'round';
  for (const p of campus.paths) {
    g.beginPath();
    p.points.forEach(([x, z], i) => (i ? g.lineTo(...P(x, z)) : g.moveTo(...P(x, z))));
    g.strokeStyle = p.kind === 'service' ? C.service : C.path;
    g.lineWidth = Math.max(1.5, p.width * scale * 0.8);
    g.stroke();
  }
  for (const bl of campus.buildings) poly(bl.footprint, bl.kind === 'roof' ? C.roof : C.building);
  if (!C.outline) return { canvas, ox, oz, scale };
  // Building outlines help the full map read at high zoom.
  g.strokeStyle = 'rgba(90, 70, 50, 0.35)';
  g.lineWidth = Math.max(0.5, scale * 0.25);
  for (const bl of campus.buildings) {
    g.beginPath();
    bl.footprint.forEach(([x, z], i) => (i ? g.lineTo(...P(x, z)) : g.moveTo(...P(x, z))));
    g.closePath();
    g.stroke();
  }
  return { canvas, ox, oz, scale };
}

/** Red player arrow centred at (x, y) in canvas pixels. heading uses the game convention (0 = facing north / -z). */
export function drawPlayerArrow(ctx: CanvasRenderingContext2D, x: number, y: number, heading: number, size: number, fill = '#c23b32', stroke = '#fff') {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-heading);
  ctx.beginPath();
  ctx.moveTo(0, -10 * size);
  ctx.lineTo(6 * size, 7 * size);
  ctx.lineTo(-6 * size, 7 * size);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 2;
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/** Teardrop map pin whose tip sits at (x, y). */
export function drawPin(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(-7 * size, -9 * size, -7 * size, -18 * size, 0, -18 * size);
  ctx.bezierCurveTo(7 * size, -18 * size, 7 * size, -9 * size, 0, 0);
  ctx.fillStyle = '#a8553a';
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2;
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -12.5 * size, 2.6 * size, 0, Math.PI * 2);
  ctx.fillStyle = '#fff';
  ctx.fill();
  ctx.restore();
}
