import type { Vec2 } from '../world/geo';
import './map.css';

const ARRIVE_M = 6;

/** A single player-set waypoint, plus the HUD chip that shows the distance to it. */
export class Waypoint {
  pos: Vec2 | null = null;
  private chip: HTMLDivElement;
  private arrivedAt = 0;

  constructor(host: HTMLElement) {
    this.chip = document.createElement('div');
    this.chip.id = 'waypoint-chip';
    this.chip.hidden = true;
    this.chip.setAttribute('role', 'status');
    host.appendChild(this.chip);
  }

  set(pos: Vec2 | null) {
    this.pos = pos;
    this.arrivedAt = 0;
    this.chip.classList.remove('arrived');
    this.chip.hidden = !pos;
  }

  clear() { this.set(null); }

  /** Call every frame while playing. */
  update(px: number, pz: number) {
    const now = performance.now();
    if (this.arrivedAt) {
      if (now - this.arrivedAt > 1500) { this.chip.hidden = true; this.arrivedAt = 0; this.chip.classList.remove('arrived'); }
      return;
    }
    if (!this.pos) return;
    const d = Math.hypot(this.pos[0] - px, this.pos[1] - pz);
    if (d < ARRIVE_M) {
      this.pos = null;
      this.arrivedAt = now;
      this.chip.textContent = 'Arrived';
      this.chip.classList.add('arrived');
      return;
    }
    const text = `📍 ${Math.round(d)} m`;
    if (this.chip.textContent !== text) this.chip.textContent = text;
  }
}
