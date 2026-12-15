import * as THREE from 'three';
import type { Vec2 } from '../world/geo';

export type MarkerKind = 'quest' | 'raceStart' | 'checkpoint' | 'shop';
const COLORS: Record<MarkerKind, string> = { quest: '#f0b84a', raceStart: '#e2603f', checkpoint: '#4fc3d9', shop: '#8fd17a' };

const ringGeo = new THREE.RingGeometry(0.82, 1, 48).rotateX(-Math.PI / 2);
const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 24, 1, true).translate(0, 0.5, 0);

/** Glowing ground rings plus a faint light beam: quest targets, race starts, checkpoints and shop counters. */
export class Markers {
  readonly group = new THREE.Group();
  private pool: { ring: THREE.Mesh; beam: THREE.Mesh; kind: MarkerKind; used: boolean }[] = [];
  private mats = new Map<MarkerKind, { ring: THREE.MeshBasicMaterial; beam: THREE.MeshBasicMaterial }>();
  private t = 0;

  constructor() {
    this.group.name = 'systems-markers';
    for (const k of Object.keys(COLORS) as MarkerKind[]) {
      const c = new THREE.Color(COLORS[k]);
      this.mats.set(k, {
        ring: new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }),
        beam: new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, fog: false }),
      });
    }
  }

  /** Call once per frame before `place()` calls; unused markers are hidden by `end()`. */
  begin() { for (const m of this.pool) m.used = false; }

  place(kind: MarkerKind, at: Vec2, radius: number, beamHeight = 14) {
    let m = this.pool.find((p) => !p.used && p.kind === kind);
    if (!m) {
      const mats = this.mats.get(kind)!;
      m = { ring: new THREE.Mesh(ringGeo, mats.ring), beam: new THREE.Mesh(beamGeo, mats.beam), kind, used: false };
      m.ring.renderOrder = m.beam.renderOrder = 2;
      this.group.add(m.ring, m.beam);
      this.pool.push(m);
    }
    m.used = true;
    m.ring.visible = m.beam.visible = true;
    const pulse = 1 + Math.sin(this.t * 3) * 0.06;
    m.ring.position.set(at[0], 0.08, at[1]);
    m.ring.scale.setScalar(radius * pulse);
    m.beam.position.set(at[0], 0, at[1]);
    m.beam.scale.set(radius * 0.35, beamHeight, radius * 0.35);
    m.beam.visible = beamHeight > 0;
  }

  end(dt: number) {
    this.t += dt;
    for (const m of this.pool) if (!m.used) m.ring.visible = m.beam.visible = false;
  }

  hideAll() { this.begin(); this.end(0); }
}

/** A small roadside stall (counter, posts and a striped awning) for shops that have no building yet. */
export function makeStall(at: Vec2, faceTo: Vec2, awning = '#c2452f'): THREE.Group {
  const g = new THREE.Group();
  const wood = new THREE.MeshLambertMaterial({ color: '#8a5a36' });
  const top = new THREE.MeshLambertMaterial({ color: '#e9dcc0' });
  const cloth = new THREE.MeshLambertMaterial({ color: awning });
  const white = new THREE.MeshLambertMaterial({ color: '#f4efe4' });
  const counter = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1, 0.9), wood);
  counter.position.set(0, 0.5, 0);
  const slab = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.08, 1.05), top);
  slab.position.set(0, 1.04, 0);
  g.add(counter, slab);
  for (const sx of [-1.2, 1.2]) for (const sz of [-0.4, 0.9]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.4, 0.08), wood);
    post.position.set(sx, 1.2, sz);
    g.add(post);
  }
  for (let i = 0; i < 5; i++) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.06, 1.6), i % 2 ? white : cloth);
    strip.position.set(-1.08 + i * 0.54, 2.45, 0.25);
    strip.rotation.x = -0.12;
    g.add(strip);
  }
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true; });
  g.position.set(at[0], 0, at[1]);
  g.rotation.y = Math.atan2(faceTo[0] - at[0], faceTo[1] - at[1]);
  return g;
}
