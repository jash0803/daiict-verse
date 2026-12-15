import * as THREE from 'three';

interface Label { name: string; pos: THREE.Vector3; height: number }

/** Floating DOM name tags above nearby named buildings. */
export class Labels {
  private els: HTMLDivElement[] = [];
  private v = new THREE.Vector3();
  constructor(private root: HTMLElement, private labels: Label[]) {
    for (const l of labels) {
      const el = document.createElement('div');
      el.className = 'tag';
      el.textContent = l.name;
      el.hidden = true;
      root.appendChild(el);
      this.els.push(el);
    }
  }
  update(camera: THREE.Camera, px: number, pz: number) {
    this.labels.forEach((l, i) => {
      const el = this.els[i];
      const d = Math.hypot(l.pos.x - px, l.pos.z - pz);
      if (d > 70) { el.hidden = true; return; }
      this.v.set(l.pos.x, l.height + 2.5, l.pos.z).project(camera);
      if (this.v.z > 1 || Math.abs(this.v.x) > 1.1 || Math.abs(this.v.y) > 1.1) { el.hidden = true; return; }
      el.hidden = false;
      el.style.transform = `translate(-50%, -100%) translate(${((this.v.x + 1) / 2) * innerWidth}px, ${((1 - this.v.y) / 2) * innerHeight}px)`;
      el.style.opacity = String(Math.min(1, (70 - d) / 20));
    });
  }
  hide() { this.els.forEach((e) => (e.hidden = true)); }
}
