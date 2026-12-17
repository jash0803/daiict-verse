import * as THREE from 'three';

/**
 * Graphics quality presets for phones first.
 * - Low: 1× pixels, no shadows, half the trees.
 * - Medium: up to 1.5× pixels, 1024 shadow map, everything else full.
 * - High: up to 2× pixels, 2048 shadow map (the original look).
 * "Auto" guesses a tier from the device, then steps down if the measured FPS
 * stays low while playing. Saved in localStorage (not SaveData: it is per-device).
 * Debug: ?quality=low|med|high|auto forces a mode for this page load only.
 */
export type Tier = 'low' | 'med' | 'high';
export type Mode = Tier | 'auto';

export interface Preset { label: string; pixelRatio: number; shadows: boolean; shadowSize: number; studentShare: number; treeShare: number; animalShare: number }
export const PRESETS: Record<Tier, Preset> = {
  low: { label: 'Low', pixelRatio: 1, shadows: false, shadowSize: 512, studentShare: 1, treeShare: 0.5, animalShare: 1 },
  med: { label: 'Medium', pixelRatio: 1.5, shadows: true, shadowSize: 1024, studentShare: 1, treeShare: 1, animalShare: 1 },
  high: { label: 'High', pixelRatio: 2, shadows: true, shadowSize: 2048, studentShare: 1, treeShare: 1, animalShare: 1 },
};
const TIERS: Tier[] = ['low', 'med', 'high'];
const KEY = 'daiict-verse:quality';

interface Stored { mode: Mode; auto?: Tier; shadows?: boolean | null }

/** The bits of People we need. Its roster is private, so we only touch it structurally. */
interface Roster { people?: { role: string; i: number }[]; parts?: Record<string, THREE.InstancedMesh> }

export interface QualityOptions {
  renderer: THREE.WebGLRenderer;
  sun: THREE.DirectionalLight;
  /** The People instance (roster is preserved at every quality tier). */
  people: object;
  /** world.group: the tree InstancedMeshes are found inside it by their `userData.treeIds`. */
  world: THREE.Object3D;
  /** Campus animals (population is preserved at every quality tier). */
  animals?: { setShare(share: number): void };
}

/** First guess from the device alone, before any frame is measured. */
export function guessTier(): Tier {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const touch = matchMedia('(pointer: coarse)').matches;
  const cores = nav.hardwareConcurrency || 4;
  const mem = nav.deviceMemory ?? 4;
  if (!touch) return cores <= 2 ? 'med' : 'high';
  if (mem <= 4 || cores <= 4) return 'low';
  return 'med';
}

export class Quality {
  mode: Mode;
  tier: Tier;
  /** null = follow the preset; true/false = the player's own shadow toggle. */
  shadowOverride: boolean | null;
  /** Latest measured frames per second (0 until the first sample). */
  fps = 0;
  private forced: boolean;
  private listeners: (() => void)[] = [];
  private allPeople: Roster['people'];
  private trees: { mesh: THREE.InstancedMesh; ids: number[]; matrices: Float32Array; colors: Float32Array | null }[] = [];
  // FPS sampling (auto mode only, while playing)
  private warm = 0;
  private frames = 0;
  private sampleT = 0;
  private last = 0;
  private bad = 0;

  constructor(private o: QualityOptions) {
    const stored = this.read();
    const flag = new URLSearchParams(location.search).get('quality');
    const forced = flag === 'low' || flag === 'med' || flag === 'high' || flag === 'auto' ? flag : null;
    this.forced = forced !== null;
    this.mode = forced ?? stored.mode;
    this.tier = this.mode === 'auto' ? (forced ? guessTier() : stored.auto ?? guessTier()) : this.mode;
    this.shadowOverride = this.forced ? null : stored.shadows ?? null;

    this.allPeople = (o.people as Roster).people?.slice();
    o.world.traverse((obj) => {
      const m = obj as THREE.InstancedMesh;
      // Tree meshes (one per species + the tree blob shadows) tag each instance with a global tree id.
      const ids = (m as THREE.Object3D).userData.treeIds as number[] | undefined;
      if (m.isInstancedMesh && ids?.length) {
        this.trees.push({ mesh: m, ids, matrices: m.instanceMatrix.array.slice() as Float32Array, colors: m.instanceColor ? (m.instanceColor.array.slice() as Float32Array) : null });
      }
    });
    this.apply();
  }

  get preset(): Preset { return PRESETS[this.tier]; }
  get shadows(): boolean { return this.shadowOverride ?? this.preset.shadows; }

  onChange(fn: () => void) { this.listeners.push(fn); }

  setMode(mode: Mode) {
    this.mode = mode;
    this.tier = mode === 'auto' ? guessTier() : mode;
    this.resetSampling();
    this.apply();
  }

  setShadows(on: boolean | null) {
    this.shadowOverride = on;
    this.apply();
  }

  /** Call once a frame. Costs a few additions; only samples FPS in auto mode while playing. */
  update(_dt: number, playing: boolean) {
    const now = performance.now();
    const gap = this.last ? now - this.last : 0;
    this.last = now;
    this.frames++;
    this.sampleT += gap / 1000;
    if (gap > 250) { this.frames = 0; this.sampleT = 0; return; } // tab was hidden or a hitch: throw the window away
    if (this.sampleT < 2) return;
    this.fps = this.frames / this.sampleT;
    this.frames = 0;
    this.sampleT = 0;
    this.listeners.forEach((fn) => fn());
    if (this.mode !== 'auto' || !playing || this.tier === 'low') return;
    if ((this.warm += 2) <= 4) return; // first seconds of play compile shaders: ignore them
    // Two slow windows in a row (about 4 s under 26 fps) steps one tier down.
    this.bad = this.fps < 26 ? this.bad + 1 : 0;
    if (this.bad >= 2) {
      this.tier = TIERS[TIERS.indexOf(this.tier) - 1];
      this.resetSampling();
      this.apply();
    }
  }

  private resetSampling() { this.bad = 0; this.warm = 0; }

  private apply() {
    const { renderer, sun } = this.o;
    const p = this.preset;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, p.pixelRatio));
    renderer.setSize(innerWidth, innerHeight);

    const shadows = this.shadows;
    renderer.shadowMap.enabled = shadows;
    sun.castShadow = shadows; // changes the light hash, so materials recompile without shadow sampling
    if (sun.shadow.mapSize.x !== p.shadowSize) {
      sun.shadow.mapSize.set(p.shadowSize, p.shadowSize);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
    renderer.shadowMap.needsUpdate = true;

    this.thinStudents(p.studentShare);
    this.thinTrees(p.treeShare);
    // Decorative scrub rocks (no colliders) are the first thing phones on Low can skip.
    this.o.world.traverse((o) => { if (o.name === 'clutter:rocks') o.visible = this.tier !== 'low'; });
    this.o.animals?.setShare(p.animalShare);
    this.save();
    this.listeners.forEach((fn) => fn());
  }

  /** Drops every other student from the People update loop (staff always stay). */
  private thinStudents(share: number) {
    const roster = this.o.people as Roster;
    if (!this.allPeople || !roster.people) return;
    const step = share >= 1 ? 1 : Math.round(1 / share);
    let n = 0;
    const kept = this.allPeople.filter((p) => p.role !== 'student' || n++ % step === 0);
    roster.people = kept;
    if (!roster.parts) return;
    // Dropped students are no longer rendered by People, so park their instances at zero scale.
    const keep = new Set(kept.map((p) => p.i));
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (const m of Object.values(roster.parts)) {
      for (const p of this.allPeople) if (!keep.has(p.i)) m.setMatrixAt(p.i, zero);
      m.instanceMatrix.needsUpdate = true;
    }
  }

  /** Compacts the tree instances to every Nth tree and lowers the draw count (fewer vertices and shadow casters). */
  private thinTrees(share: number) {
    const step = share >= 1 ? 1 : Math.round(1 / share);
    for (const t of this.trees) {
      const mat = t.mesh.instanceMatrix.array as Float32Array;
      const col = t.mesh.instanceColor?.array as Float32Array | undefined;
      let k = 0;
      // Keep every Nth tree by its global id, so all species meshes and the blob shadows agree on which trees stay.
      for (let i = 0; i < t.ids.length; i++) {
        if (t.ids[i] % step !== 0) continue;
        mat.set(t.matrices.subarray(i * 16, i * 16 + 16), k * 16);
        if (col && t.colors) col.set(t.colors.subarray(i * 3, i * 3 + 3), k * 3);
        k++;
      }
      t.mesh.count = k;
      t.mesh.instanceMatrix.needsUpdate = true;
      if (t.mesh.instanceColor) t.mesh.instanceColor.needsUpdate = true;
    }
  }

  private read(): Stored {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || 'null') as Stored | null;
      if (s && ['auto', ...TIERS].includes(s.mode)) return s;
    } catch { /* corrupt value: fall back to auto */ }
    return { mode: 'auto' };
  }

  private save() {
    if (this.forced) return; // a debug flag must not stick to the next visit
    const s: Stored = { mode: this.mode, shadows: this.shadowOverride };
    if (this.mode === 'auto') s.auto = this.tier;
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ }
  }
}
