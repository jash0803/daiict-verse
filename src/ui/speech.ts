import * as THREE from 'three';

interface Bubble { el: HTMLDivElement; at: () => THREE.Vector3 | null; until: number }

const MAX = 3;
const RANGE = 30; // m: bubbles farther than this from the camera are hidden

/** Speech bubbles over NPC heads. A new line replaces the oldest bubble once MAX are showing. */
export class Speech {
  private bubbles: Bubble[] = [];
  private v = new THREE.Vector3();
  private time = 0;
  constructor(private root: HTMLElement) {}

  say(at: () => THREE.Vector3 | null, text: string, seconds: number) {
    if (this.bubbles.length >= MAX) this.drop(this.bubbles[0]);
    const el = document.createElement('div');
    el.className = 'speech';
    el.textContent = text;
    this.root.appendChild(el);
    this.bubbles.push({ el, at, until: this.time + seconds });
  }

  private drop(b: Bubble) {
    b.el.remove();
    this.bubbles.splice(this.bubbles.indexOf(b), 1);
  }

  update(dt: number, camera: THREE.Camera) {
    this.time += dt;
    for (const b of [...this.bubbles]) {
      const p = b.at();
      if (!p || this.time > b.until) { this.drop(b); continue; }
      const d = p.distanceTo(camera.position);
      this.v.copy(p).project(camera);
      if (d > RANGE || this.v.z > 1 || Math.abs(this.v.x) > 1.05 || Math.abs(this.v.y) > 1.05) { b.el.hidden = true; continue; }
      b.el.hidden = false;
      b.el.style.transform = `translate(-50%, -100%) translate(${((this.v.x + 1) / 2) * innerWidth}px, ${((1 - this.v.y) / 2) * innerHeight}px)`;
      b.el.style.opacity = String(Math.min(1, (b.until - this.time) * 2, (RANGE - d) / 8));
    }
  }

  clear() { for (const b of [...this.bubbles]) this.drop(b); }
}
