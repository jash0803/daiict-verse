/**
 * Main Gate ID check. Reached as `systems.gate`.
 *
 *  - Coming from outside, you can't walk (or ride) through the gate until you show your ID card: walk up to the gate,
 *    press E ("🪪 Show your ID card"), the guard says a line and both boom barriers lift.
 *  - The barriers drop again once you're past them (or you walk away, or after OPEN_SECS), so every entry needs the ID,
 *    every session (you always spawn outside the gate).
 *  - Leaving is free: the barriers lift by themselves when you walk up from inside.
 *  - Only the player is stopped (main.ts calls `constrain` after the player's collision); NPCs and teleports aren't.
 *
 * Geometry comes from `gateLayout()` in src/buildings/main-gate.ts, which draws the barrier posts; the red/white arms
 * are the two small meshes here (2 draw calls).
 */
import * as THREE from 'three';
import { gateLayout } from '../buildings/main-gate';
import type { Campus } from '../world/types';
import type { Vec2 } from '../world/geo';

/** Local x of the stop line, just outside the gate pillars (local +x = outward). */
const LINE = 0.6;
/** The stop line covers the gate opening plus this much either side (m). */
const SIDE = 2;
/** The ID prompt shows within this distance outside the line (m). */
const ASK = 9;
/** Barriers drop once you're this far inside (past the arms at x ≈ -5.4). */
const PASSED = -7.5;
const OPEN_SECS = 25;
const RAISED = 1.3;

export class GateCheck {
  private L: ReturnType<typeof gateLayout>;
  private arms: THREE.Mesh[] = [];
  private open = false;
  private openT = 0;
  private exiting = false;
  private angle = 0;

  constructor(campus: Campus, scene: THREE.Scene) {
    const L = (this.L = gateLayout(campus));
    if (!L) return;
    const root = new THREE.Group();
    root.name = 'gate-booms';
    root.position.set(L.O[0], 0, L.O[1]);
    root.rotation.y = L.th;
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const red = new THREE.Color('#c92a2a'), white = new THREE.Color('#f1ede4');
    for (const b of L.booms) {
      const seg = b.len / 8, parts: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 8; i++) {
        const g = new THREE.BoxGeometry(0.08, 0.1, seg).translate(0, 0, seg * (i + 0.5)).toNonIndexed();
        const col = i % 2 ? white : red, n = g.getAttribute('position').count, arr = new Float32Array(n * 3);
        for (let k = 0; k < n; k++) { arr[k * 3] = col.r; arr[k * 3 + 1] = col.g; arr[k * 3 + 2] = col.b; }
        g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
        parts.push(g);
      }
      const geo = mergeBoxes(parts);
      const arm = new THREE.Mesh(geo, mat);
      arm.position.set(b.x, 1.05, b.s);
      arm.castShadow = true;
      root.add(arm);
      this.arms.push(arm);
    }
    scene.add(root);
  }

  /** Where the player is in the gate frame: [outward x, along-gate s], and whether that's in front of the opening. */
  private local(x: number, z: number) {
    const [lx, ls] = this.L!.toLocal([x, z]);
    return { lx, ls, inGate: ls > this.L!.sN - SIDE && ls < this.L!.sS + SIDE };
  }

  /** True when the player stands outside, in front of the closed gate: E shows the ID card. */
  canShowId(x: number, z: number) {
    if (!this.L || this.open) return false;
    const p = this.local(x, z);
    return p.inGate && p.lx >= LINE - 0.5 && p.lx < LINE + ASK;
  }

  /** The ID was shown: lift the barriers. */
  letIn() {
    this.open = true;
    this.openT = 0;
  }

  /**
   * Keep the player from crossing the stop line inwards while the gate is shut. `from` is where they were before this
   * frame's move, `to` where collision put them; returns the allowed position.
   */
  constrain(from: Vec2, to: Vec2, r: number): Vec2 {
    if (!this.L || this.open) return to;
    if (Math.hypot(to[0] - from[0], to[1] - from[1]) > 3) return to; // a teleport (map), not a step
    const a = this.local(from[0], from[1]), b = this.local(to[0], to[1]);
    const stop = LINE + r;
    if (!b.inGate || a.lx < LINE || b.lx >= stop) return to;
    return this.L.toWorld([Math.max(b.lx, Math.min(a.lx, stop)), b.ls]);
  }

  update(dt: number, x: number, z: number) {
    if (!this.L) return;
    const p = this.local(x, z);
    if (this.open) {
      this.openT += dt;
      if (p.lx < PASSED || p.lx > LINE + ASK + 6 || !p.inGate || this.openT > OPEN_SECS) this.open = false;
    }
    // Walking out: lift for anyone coming from inside towards the gate.
    this.exiting = p.inGate && p.lx < LINE && p.lx > -16;
    const target = this.open || this.exiting ? RAISED : 0;
    this.angle += (target - this.angle) * Math.min(1, dt * 3);
    for (const arm of this.arms) arm.rotation.x = -this.angle;
  }
}

function mergeBoxes(parts: THREE.BufferGeometry[]) {
  let n = 0;
  for (const g of parts) n += g.getAttribute('position').count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let o = 0;
  for (const g of parts) {
    const c = g.getAttribute('position').count;
    pos.set(g.getAttribute('position').array as Float32Array, o * 3);
    nor.set(g.getAttribute('normal').array as Float32Array, o * 3);
    col.set(g.getAttribute('color').array as Float32Array, o * 3);
    o += c;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}
