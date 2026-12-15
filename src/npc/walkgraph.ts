/**
 * A walkable graph built from the OSM footways and service roads, so NPCs follow real campus paths
 * instead of cutting across lawns. Points are densified, near-duplicates merged, path ends snapped to
 * nearby paths (OSM junctions are often a metre or two apart), and stray islands linked to the main
 * network. Routes come from A*.
 */
import type { Vec2 } from '../world/geo';
import type { Path } from '../world/types';

const MERGE = 1.5; // m: nodes closer than this become one
const STEP = 5; // m: max segment length after densifying
const SNAP = 7; // m: a path end joins the nearest node of another path within this
const CROSS = 2.5; // m: nodes of different paths this close are linked (crossings)
const LINK_ISLAND = 45; // m: islands farther than this from the main network are dropped

export class WalkGraph {
  readonly x: number[] = [];
  readonly z: number[] = [];
  private path: number[] = []; // which OSM path each node came from
  readonly adj: number[][] = [];
  private grid = new Map<string, number[]>();
  private static CELL = 8;

  /**
   * @param inBounds points outside (beyond the campus wall) are dropped, so routes never leave campus.
   * @param blocked points inside a building footprint; kept as pass-through only.
   */
  constructor(paths: Path[], inBounds: (x: number, z: number) => boolean, blocked: (x: number, z: number) => boolean) {
    this.inBounds = inBounds;
    const ends: number[] = [];
    paths.forEach((p, pi) => {
      let prev = -1;
      for (let k = 0; k < p.points.length; k++) {
        const [x1, z1] = p.points[k];
        if (k > 0) {
          const [x0, z0] = p.points[k - 1];
          const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / STEP);
          for (let s = 1; s < n; s++) prev = this.link(prev, this.node(x0 + ((x1 - x0) * s) / n, z0 + ((z1 - z0) * s) / n, pi));
        }
        prev = this.link(prev, this.node(x1, z1, pi));
        if ((k === 0 || k === p.points.length - 1) && prev >= 0) ends.push(prev);
      }
    });
    // Snap dangling ends and link crossings between different paths.
    for (const e of ends) {
      const n = this.nearest(this.x[e], this.z[e], SNAP, (j) => this.path[j] !== this.path[e]);
      if (n >= 0) this.connect(e, n);
    }
    for (let i = 0; i < this.x.length; i++) {
      for (const j of this.around(this.x[i], this.z[i], CROSS)) {
        if (j > i && this.path[j] !== this.path[i] && Math.hypot(this.x[i] - this.x[j], this.z[i] - this.z[j]) < CROSS) this.connect(i, j);
      }
    }
    this.joinIslands();
    // Nodes inside a building footprint are only usable as pass-through (indoor corridors).
    this.inside = this.x.map((x, i) => blocked(x, this.z[i]));
    this.usable = this.usable.filter((i) => !this.inside[i]);
  }

  private inside: boolean[] = [];
  private inBounds: (x: number, z: number) => boolean;
  /** Nodes in the main network that are out in the open. */
  usable: number[] = [];

  private key(x: number, z: number) { return Math.floor(x / WalkGraph.CELL) + ',' + Math.floor(z / WalkGraph.CELL); }

  private *around(x: number, z: number, r: number) {
    const C = WalkGraph.CELL;
    for (let cx = Math.floor((x - r) / C); cx <= Math.floor((x + r) / C); cx++)
      for (let cz = Math.floor((z - r) / C); cz <= Math.floor((z + r) / C); cz++)
        yield* this.grid.get(cx + ',' + cz) ?? [];
  }

  private node(x: number, z: number, pi: number): number {
    if (!this.inBounds(x, z)) return -1;
    for (const j of this.around(x, z, MERGE)) if (Math.hypot(this.x[j] - x, this.z[j] - z) < MERGE) return j;
    const i = this.x.length;
    this.x.push(x); this.z.push(z); this.path.push(pi); this.adj.push([]);
    const k = this.key(x, z);
    (this.grid.get(k) ?? this.grid.set(k, []).get(k)!).push(i);
    return i;
  }

  private connect(a: number, b: number) {
    if (a === b || a < 0 || b < 0 || this.adj[a].includes(b)) return;
    this.adj[a].push(b); this.adj[b].push(a);
  }

  private link(prev: number, cur: number) { this.connect(prev, cur); return cur; }

  /** Nearest node within r (optionally filtered), or -1. */
  nearest(x: number, z: number, r: number, ok: (j: number) => boolean = () => true): number {
    let best = -1, bd = r;
    for (const j of this.around(x, z, r)) {
      const d = Math.hypot(this.x[j] - x, this.z[j] - z);
      if (d < bd && ok(j)) { bd = d; best = j; }
    }
    return best;
  }

  /** Nearest usable (main network, outdoors) node, searching outward until one is found. */
  closest(x: number, z: number): number {
    for (let r = 10; r < 2000; r *= 2) {
      const n = this.nearest(x, z, r, (j) => this.main[j] && !this.inside[j]);
      if (n >= 0) return n;
    }
    return this.usable[0] ?? 0;
  }

  private main: boolean[] = [];

  private joinIslands() {
    const n = this.x.length, comp = new Array<number>(n).fill(-1), sizes: number[] = [];
    for (let s = 0; s < n; s++) {
      if (comp[s] >= 0) continue;
      const c = sizes.length, stack = [s];
      comp[s] = c;
      let size = 0;
      while (stack.length) {
        const i = stack.pop()!;
        size++;
        for (const j of this.adj[i]) if (comp[j] < 0) { comp[j] = c; stack.push(j); }
      }
      sizes.push(size);
    }
    const big = sizes.indexOf(Math.max(...sizes));
    // Link each island by its closest pair of nodes to the main component (brute force; the graph is small).
    for (let c = 0; c < sizes.length; c++) {
      if (c === big) continue;
      let bi = -1, bj = -1, bd = LINK_ISLAND;
      for (let i = 0; i < n; i++) {
        if (comp[i] !== c) continue;
        for (const j of this.around(this.x[i], this.z[i], LINK_ISLAND)) {
          if (comp[j] !== big) continue;
          const d = Math.hypot(this.x[i] - this.x[j], this.z[i] - this.z[j]);
          if (d < bd) { bd = d; bi = i; bj = j; }
        }
      }
      if (bi >= 0) {
        this.connect(bi, bj);
        for (let i = 0; i < n; i++) if (comp[i] === c) comp[i] = big;
      }
    }
    this.main = comp.map((c) => c === big);
    this.usable = [];
    for (let i = 0; i < n; i++) if (this.main[i]) this.usable.push(i);
  }

  /** A* from node a to node b. Returns the node list (including both ends), or null. */
  route(a: number, b: number): number[] | null {
    if (a === b) return [a];
    const n = this.x.length;
    const g = new Float64Array(n).fill(Infinity), from = new Int32Array(n).fill(-1), closed = new Uint8Array(n);
    const h = (i: number) => Math.hypot(this.x[i] - this.x[b], this.z[i] - this.z[b]);
    // Small binary heap on f = g + h.
    const heap: number[] = [], f = new Float64Array(n);
    const push = (i: number) => {
      heap.push(i);
      let k = heap.length - 1;
      while (k > 0) { const p = (k - 1) >> 1; if (f[heap[p]] <= f[i]) break; heap[k] = heap[p]; k = p; }
      heap[k] = i;
    };
    const pop = () => {
      const top = heap[0], last = heap.pop()!;
      if (heap.length) {
        let k = 0;
        for (;;) {
          const l = 2 * k + 1, r = l + 1;
          let m = k, mv = f[last];
          if (l < heap.length && f[heap[l]] < mv) { m = l; mv = f[heap[l]]; }
          if (r < heap.length && f[heap[r]] < mv) m = r;
          if (m === k) break;
          heap[k] = heap[m]; k = m;
        }
        heap[k] = last;
      }
      return top;
    };
    g[a] = 0; f[a] = h(a); push(a);
    while (heap.length) {
      const i = pop();
      if (closed[i]) continue;
      if (i === b) break;
      closed[i] = 1;
      for (const j of this.adj[i]) {
        // Indoor corridor nodes cost more, so routes prefer open paths.
        const w = Math.hypot(this.x[i] - this.x[j], this.z[i] - this.z[j]) * (this.inside[j] ? 3 : 1);
        if (g[i] + w < g[j]) { g[j] = g[i] + w; from[j] = i; f[j] = g[j] + h(j); push(j); }
      }
    }
    if (from[b] < 0) return null;
    const out = [b];
    for (let i = b; i !== a; ) { i = from[i]; out.push(i); }
    return out.reverse();
  }

  pos(i: number): Vec2 { return [this.x[i], this.z[i]]; }
}
