/**
 * Campus animals: dogs, peacocks, squirrels and pigeon flocks, each driven by a small state machine
 * (idle / wander / flee plus a few species-specific states). One InstancedMesh per species body part.
 * Coordinates are campus metres: x = east, z = south. Heading 0 faces -z (north), like the player.
 */
import * as THREE from 'three';
import { mulberry32, pointInRing, ringBounds, type Ring, type Vec2 } from '../world/geo';
import type { Collision } from '../world/collision';
import type { Campus } from '../world/types';
import {
  dogMesh, peacockMesh, peacockTailMesh, pigeonMesh, pigeonWingsMesh, squirrelMesh,
  TAIL_PIVOT, WING_PIVOT, type Species,
} from './species';

type State = 'idle' | 'wander' | 'flee' | 'nap' | 'follow' | 'display' | 'climb' | 'perched' | 'descend' | 'fly';

interface Agent {
  sp: Species;
  i: number; // instance index within the species mesh
  x: number; z: number; y: number;
  heading: number;
  speed: number;
  state: State;
  timer: number;
  tx: number; tz: number;
  hx: number; hz: number; // home
  radius: number;
  phase: number; // gait phase
  pose: number; // 0..1: dog nap roll, peacock tail fan, squirrel climb pitch
  cooldown: number; // dog: seconds before it may follow again
  hidden: boolean;
  culled: boolean; // dropped by the quality tier (setShare)
  flock: Flock | null;
  ox: number; oz: number; // pigeon offset from flock centre
  sx: number; sz: number; // pigeon flight start
  tree: { x: number; z: number; s: number } | null;
}

interface Flock { culled: boolean; birds: Agent[]; roosts: Vec2[]; at: number; flying: boolean; t: number; dur: number }

export interface AnimalPlayer { x: number; z: number; speed: number; riding: boolean }
export interface AnimalDot { x: number; z: number; species: Species }
export interface TreeSpot { x: number; z: number; s: number }

export interface AnimalsOptions {
  campus: Campus;
  collision: Collision;
  /** Named places (buildings/areas) used to seat dogs and pigeons near the Cafeteria, wings, LTs... */
  labels: { name: string; pos: { x: number; z: number } }[];
  /** Tree positions. With them squirrels climb real trees; without, they just dart away. */
  trees?: TreeSpot[];
}

const COUNTS = { dog: 12, peacock: 24, squirrel: 18, flocks: 5, perFlock: 7 };
const FLEE_RADIUS: Record<Species, number> = { dog: 0, peacock: 8, squirrel: 6, pigeon: 7 };
const WALK: Record<Species, number> = { dog: 1.3, peacock: 0.6, squirrel: 1.6, pigeon: 0.5 };
const RUN: Record<Species, number> = { dog: 6.5, peacock: 4, squirrel: 5.5, pigeon: 1.5 };
const DOG_COATS = ['#c9955a', '#b07a45', '#e2c9a0', '#3a2f28', '#d9b98a', '#8a5a34', '#f0e6d6', '#a06a3c'];

// Scratch objects so the per-frame update allocates nothing.
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _p = new THREE.Vector3(), _s = new THREE.Vector3(), _zero = new THREE.Matrix4().makeScale(0, 0, 0);

export class Animals {
  readonly mesh = new THREE.Group();
  private agents: Agent[] = [];
  private flocks: Flock[] = [];
  /** Fresh layout every page load; ?animalSeed=N reproduces one. */
  readonly seed: number;
  private rand: () => number;
  private water: Ring[];
  private trees: TreeSpot[];
  private time = 0;
  private meshes: {
    dog: THREE.InstancedMesh; peacock: THREE.InstancedMesh; tail: THREE.InstancedMesh;
    squirrel: THREE.InstancedMesh; pigeon: THREE.InstancedMesh; wings: THREE.InstancedMesh;
  };

  constructor(private o: AnimalsOptions) {
    const fixed = Number(new URLSearchParams(location.search).get('animalSeed'));
    this.seed = Number.isFinite(fixed) && fixed > 0 ? fixed >>> 0 : (Math.random() * 2 ** 32) >>> 0;
    if (import.meta.env.DEV) console.debug(`[animals] seed ${this.seed} (repro: ?animalSeed=${this.seed})`);
    this.rand = mulberry32(this.seed ^ 0x9e3779b9);
    this.water = o.campus.areas.filter((a) => a.kind === 'water').map((a) => a.ring);
    this.trees = o.trees ?? [];
    const birds = COUNTS.flocks * COUNTS.perFlock;
    this.meshes = {
      dog: dogMesh(COUNTS.dog), peacock: peacockMesh(COUNTS.peacock), tail: peacockTailMesh(COUNTS.peacock),
      squirrel: squirrelMesh(COUNTS.squirrel), pigeon: pigeonMesh(birds), wings: pigeonWingsMesh(birds),
    };
    for (const m of Object.values(this.meshes)) this.mesh.add(m);
    this.mesh.name = 'animals';
    this.spawn();
  }

  // ------------------------------------------------------------------ spawning
  private spawn() {
    const rnd = mulberry32(this.seed);
    const near = (re: RegExp) => this.o.labels.filter((l) => re.test(l.name)).map((l) => [l.pos.x, l.pos.z] as Vec2);
    const around = (c: Vec2, rMin: number, rMax: number, pad: number): Vec2 | null => {
      for (let k = 0; k < 30; k++) {
        const a = rnd() * Math.PI * 2, r = rMin + rnd() * (rMax - rMin);
        const x = c[0] + Math.cos(a) * r, z = c[1] + Math.sin(a) * r;
        if (this.free(x, z, pad)) return [x, z];
      }
      return null;
    };
    const greens = this.o.campus.areas.filter((a) => a.kind === 'wood' || a.kind === 'garden');
    const inGreen = (): Vec2 | null => {
      for (let k = 0; k < 60; k++) {
        const a = greens[Math.floor(rnd() * greens.length)];
        const b = ringBounds(a.ring);
        const x = b.minX + rnd() * (b.maxX - b.minX), z = b.minZ + rnd() * (b.maxZ - b.minZ);
        if (pointInRing(x, z, a.ring) && this.free(x, z, 0.6)) return [x, z];
      }
      return null;
    };
    const fallback = (): Vec2 => inGreen() ?? [this.o.campus.boundary[0][0] * 0.5, this.o.campus.boundary[0][1] * 0.5];

    // Dogs hang around food and hostels.
    const dogHomes = near(/cafeteria|nescafe|wing|block l|oat|kaka/i);
    for (let i = 0; i < COUNTS.dog; i++) {
      const c = dogHomes.length ? dogHomes[Math.floor(rnd() * dogHomes.length)] : fallback();
      const p = (dogHomes.length && around(c, 8, 16, 0.6)) || fallback();
      const a = this.add('dog', i, p, 0.35);
      a.state = 'nap';
      a.timer = 5 + rnd() * 30;
      a.pose = 1;
      this.meshes.dog.setColorAt(i, new THREE.Color(DOG_COATS[i % DOG_COATS.length]));
    }
    this.meshes.dog.instanceColor!.needsUpdate = true;

    for (let i = 0; i < COUNTS.peacock; i++) this.add('peacock', i, inGreen() ?? fallback(), 0.4);

    for (let i = 0; i < COUNTS.squirrel; i++) {
      let p: Vec2 | null = null, tree: TreeSpot | null = null;
      if (this.trees.length) {
        for (let k = 0; k < 20 && !p; k++) {
          tree = this.trees[Math.floor(rnd() * this.trees.length)];
          p = around([tree.x, tree.z], 1, 3, 0.2);
        }
      }
      const a = this.add('squirrel', i, p ?? inGreen() ?? fallback(), 0.15);
      a.tree = p ? tree : null;
    }

    // Pigeon flocks: each has three roosts (near a busy building) and hops between them.
    const flockHomes = near(/cafeteria|lecture theatre|resource centre/i);
    for (let k = flockHomes.length - 1; k > 0; k--) { // shuffle so each flock gets a different random home
      const j = Math.floor(rnd() * (k + 1));
      [flockHomes[k], flockHomes[j]] = [flockHomes[j], flockHomes[k]];
    }
    let bi = 0;
    for (let f = 0; f < COUNTS.flocks; f++) {
      const c = flockHomes.length ? flockHomes[f % flockHomes.length] : fallback();
      const roosts: Vec2[] = [];
      for (let k = 0; k < 3; k++) roosts.push(around(c, 14, 40, 2.5) ?? fallback());
      const flock: Flock = { culled: false, birds: [], roosts, at: 0, flying: false, t: 0, dur: 1 };
      for (let k = 0; k < COUNTS.perFlock; k++) {
        const ox = (rnd() - 0.5) * 3, oz = (rnd() - 0.5) * 3;
        const a = this.add('pigeon', bi++, [roosts[0][0] + ox, roosts[0][1] + oz], 0.1);
        a.flock = flock;
        a.ox = ox; a.oz = oz;
        a.heading = rnd() * Math.PI * 2;
        flock.birds.push(a);
      }
      this.flocks.push(flock);
    }
  }

  private add(sp: Species, i: number, p: Vec2, radius: number): Agent {
    const a: Agent = {
      sp, i, x: p[0], z: p[1], y: 0, heading: this.rand() * Math.PI * 2, speed: 0, state: 'idle', timer: this.rand() * 4,
      tx: p[0], tz: p[1], hx: p[0], hz: p[1], radius, phase: this.rand() * 10, pose: 0, cooldown: 0, hidden: false, culled: false,
      flock: null, ox: 0, oz: 0, sx: 0, sz: 0, tree: null,
    };
    this.agents.push(a);
    return a;
  }

  /**
   * Keep only a share of the animals (quality tier). Every Nth dog/peacock/squirrel and every Nth
   * pigeon flock stays; since placement is random per load, the survivors are still spread randomly.
   */
  setShare(share: number) {
    const step = share >= 1 ? 1 : Math.max(1, Math.round(1 / share));
    this.flocks.forEach((f, k) => {
      f.culled = k % step !== 0;
      for (const b of f.birds) b.culled = f.culled;
    });
    for (const a of this.agents) if (a.sp !== 'pigeon') a.culled = a.i % step !== 0;
    for (const a of this.agents) if (a.culled) this.render(a, 0);
    for (const m of Object.values(this.meshes)) m.instanceMatrix.needsUpdate = true;
  }

  /** Open ground: inside the campus wall, not in a building, not in water. */
  private free(x: number, z: number, pad: number) {
    if (!pointInRing(x, z, this.o.campus.boundary)) return false;
    if (this.o.collision.isBlocked(x, z, pad)) return false;
    for (const w of this.water) if (pointInRing(x, z, w)) return false;
    return true;
  }

  private pickWander(a: Agent, range: number) {
    for (let k = 0; k < 8; k++) {
      const ang = this.rand() * Math.PI * 2, r = 2 + this.rand() * range;
      const x = a.hx + Math.cos(ang) * r, z = a.hz + Math.sin(ang) * r;
      if (this.free(x, z, a.radius + 0.2)) { a.tx = x; a.tz = z; return true; }
    }
    return false;
  }

  /** Step toward (tx, tz). Returns remaining distance; Infinity if the animal got stuck on a wall. */
  private steer(a: Agent, speed: number, dt: number, turn = 6): number {
    const dx = a.tx - a.x, dz = a.tz - a.z, d = Math.hypot(dx, dz);
    if (d < 0.05) { a.speed = 0; return 0; }
    const want = Math.atan2(-dx, -dz);
    let diff = want - a.heading;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    a.heading += diff * Math.min(1, dt * turn);
    a.speed += (speed - a.speed) * Math.min(1, dt * 5);
    const step = Math.min(a.speed * dt, d);
    const nx = a.x - Math.sin(a.heading) * step, nz = a.z - Math.cos(a.heading) * step;
    const [rx, rz] = this.o.collision.resolve(nx, nz, a.radius);
    let blocked = false;
    for (const w of this.water) if (pointInRing(rx, rz, w)) blocked = true;
    if (blocked) return Infinity;
    const moved = Math.hypot(rx - a.x, rz - a.z);
    a.x = rx; a.z = rz;
    if (step > 0.02 && moved < step * 0.25) return Infinity;
    return d - moved;
  }

  private fleeFrom(a: Agent, p: AnimalPlayer) {
    const dx = a.x - p.x, dz = a.z - p.z;
    const jitter = (this.rand() - 0.5) * 0.8;
    const ang = Math.atan2(dz, dx) + jitter;
    a.tx = a.x + Math.cos(ang) * 14;
    a.tz = a.z + Math.sin(ang) * 14;
    a.state = 'flee';
    a.timer = 3 + this.rand() * 2;
    a.sx = this.time; // flee start, for the peacock's take-off hop
  }

  private face(a: Agent, x: number, z: number, dt: number, turn: number) {
    let diff = Math.atan2(-(x - a.x), -(z - a.z)) - a.heading;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    a.heading += diff * Math.min(1, dt * turn);
  }

  // ------------------------------------------------------------------ per frame
  /**
   * @param active false on the welcome screen: animals keep living but ignore the (absent) player.
   * @param env daylight 0 (night) .. 1 (day) from updateSky, and the IST hour (respects ?hour=).
   */
  update(dt: number, player: AnimalPlayer, env: { daylight: number; hour: number }, active = true) {
    this.time += dt;
    const { daylight, hour } = env;
    const night = daylight < 0.2;
    const scare = player.riding || player.speed > 5 ? 1.6 : 1;
    for (const f of this.flocks) if (!f.culled) this.updateFlock(f, dt, player, night, active, scare);
    for (const a of this.agents) {
      if (a.culled) continue; // matrix already parked at zero scale by setShare
      const pd = Math.hypot(a.x - player.x, a.z - player.z);
      switch (a.sp) {
        case 'dog': this.updateDog(a, dt, player, pd, daylight, hour, active); break;
        case 'peacock': this.updatePeacock(a, dt, player, pd, night, active, scare); break;
        case 'squirrel': this.updateSquirrel(a, dt, player, pd, night, active, scare); break;
        case 'pigeon': break; // driven by its flock
      }
      this.render(a, dt);
    }
    for (const m of Object.values(this.meshes)) m.instanceMatrix.needsUpdate = true;
  }

  private idleOrWander(a: Agent, range: number, wanderChance: number) {
    if (this.rand() < wanderChance && this.pickWander(a, range)) { a.state = 'wander'; a.timer = 20; }
    else { a.state = 'idle'; a.timer = 2 + this.rand() * 5; }
  }

  private updateDog(a: Agent, dt: number, p: AnimalPlayer, pd: number, daylight: number, hour: number, active: boolean) {
    a.cooldown -= dt;
    a.timer -= dt;
    const sleepy = daylight < 0.2 || (hour >= 12 && hour < 16) ? 0.75 : 0.35;
    // Napping dogs still notice a passer-by sometimes.
    if (active && a.state !== 'follow' && pd < 10 && a.cooldown <= 0) {
      if (this.rand() < 0.35) { a.state = 'follow'; a.timer = 15 + this.rand() * 10; }
      a.cooldown = 20;
    }
    a.pose += ((a.state === 'nap' ? 1 : 0) - a.pose) * Math.min(1, dt * 2);
    switch (a.state) {
      case 'nap':
        a.speed = 0;
        if (a.timer <= 0) this.idleOrWander(a, 25, 0.6);
        break;
      case 'idle':
        a.speed *= 0.9;
        if (a.timer <= 0) {
          if (this.rand() < sleepy) { a.state = 'nap'; a.timer = 20 + this.rand() * 60; }
          else this.idleOrWander(a, 25, 0.7);
        }
        break;
      case 'wander':
        if (this.steer(a, WALK.dog, dt) < 0.4 || a.timer <= 0) this.idleOrWander(a, 25, 0.2);
        break;
      case 'follow': {
        if (!active || a.timer <= 0 || pd > 25) { a.state = 'idle'; a.timer = 3; a.cooldown = 60; a.hx = a.x; a.hz = a.z; break; }
        // Trot to a spot ~2.5 m from the player, on the side the dog is already on.
        const k = 2.5 / (pd || 1);
        a.tx = p.x + (a.x - p.x) * k;
        a.tz = p.z + (a.z - p.z) * k;
        const want = pd > 3.2 ? Math.min(RUN.dog, Math.max(WALK.dog * 1.5, p.speed * 1.1)) : 0;
        if (want === 0) {
          a.speed *= 0.85;
          this.face(a, p.x, p.z, dt, 4);
        } else this.steer(a, want, dt, 8);
        break;
      }
      default:
        a.state = 'idle';
    }
  }

  private updatePeacock(a: Agent, dt: number, p: AnimalPlayer, pd: number, night: boolean, active: boolean, scare: number) {
    a.timer -= dt;
    if (active && a.state !== 'flee' && pd < FLEE_RADIUS.peacock * scare) this.fleeFrom(a, p);
    a.pose += ((a.state === 'display' ? 1 : 0) - a.pose) * Math.min(1, dt * 3);
    a.y = 0;
    switch (a.state) {
      case 'idle':
        a.speed *= 0.9;
        if (a.timer <= 0) {
          if (!night && this.rand() < 0.15) { a.state = 'display'; a.timer = 3 + this.rand() * 2; }
          else this.idleOrWander(a, 20, night ? 0.1 : 0.6);
        }
        break;
      case 'display':
        a.speed = 0;
        a.heading += Math.sin(this.time * 0.8 + a.phase) * dt * 0.6; // slow strut turn
        if (a.timer <= 0) { a.state = 'idle'; a.timer = 2 + this.rand() * 3; }
        break;
      case 'wander':
        if (this.steer(a, WALK.peacock, dt, 3) < 0.4 || a.timer <= 0) this.idleOrWander(a, 20, 0.3);
        break;
      case 'flee': {
        const rem = this.steer(a, RUN.peacock, dt, 7);
        const t = this.time - a.sx; // hop + flap in the first moments
        if (t < 0.7) a.y = Math.sin((t / 0.7) * Math.PI) * 0.6;
        if (rem === Infinity) this.fleeFrom(a, p);
        if (a.timer <= 0 || (rem < 0.5 && pd > FLEE_RADIUS.peacock * 1.5)) {
          a.state = 'idle'; a.timer = 3; a.hx = a.x; a.hz = a.z;
        }
        break;
      }
      default:
        a.state = 'idle';
    }
  }

  private updateSquirrel(a: Agent, dt: number, p: AnimalPlayer, pd: number, night: boolean, active: boolean, scare: number) {
    a.timer -= dt;
    const tree = a.tree;
    if (night && a.state !== 'perched') { a.hidden = true; a.state = 'perched'; a.timer = 1; return; }
    const grounded = a.state === 'idle' || a.state === 'wander';
    if (active && grounded && pd < FLEE_RADIUS.squirrel * scare) {
      if (tree) { a.state = 'flee'; a.tx = tree.x; a.tz = tree.z; a.timer = 6; }
      else this.fleeFrom(a, p);
    }
    switch (a.state) {
      case 'idle':
        a.speed = 0;
        a.y = 0;
        a.pose = 0;
        if (a.timer <= 0) this.idleOrWander(a, 8, 0.7);
        break;
      case 'wander':
        // Squirrels move in quick dashes.
        if (this.steer(a, WALK.squirrel * (Math.sin(this.time * 6 + a.phase) > 0 ? 2 : 0.2), dt, 10) < 0.3 || a.timer <= 0) {
          a.state = 'idle'; a.timer = 0.5 + this.rand() * 3;
        }
        break;
      case 'flee': {
        const rem = this.steer(a, RUN.squirrel, dt, 12);
        if (tree && rem < 0.45) { a.state = 'climb'; a.timer = 0; }
        else if (rem === Infinity || a.timer <= 0) {
          if (tree) { a.state = 'climb'; a.timer = 0; } // close enough, just go up
          else { a.state = 'idle'; a.timer = 2; a.hx = a.x; a.hz = a.z; }
        }
        break;
      }
      case 'climb':
        a.speed = 0;
        a.pose = 1;
        a.y += dt * 3;
        if (tree) { a.x = tree.x + Math.sin(a.heading) * 0.28; a.z = tree.z + Math.cos(a.heading) * 0.28; }
        if (a.y > 2.6 * (tree?.s ?? 1)) { a.state = 'perched'; a.hidden = true; a.timer = 5 + this.rand() * 5; }
        break;
      case 'perched':
        if (a.timer <= 0 && !night && (!active || pd > 8)) { a.hidden = false; a.state = 'descend'; a.heading += Math.PI; }
        break;
      case 'descend':
        a.pose = -1;
        a.y -= dt * 2;
        if (a.y <= 0) { a.y = 0; a.pose = 0; a.heading += Math.PI; a.state = 'idle'; a.timer = 1 + this.rand() * 2; }
        break;
      default:
        a.state = 'idle';
    }
  }

  private updateFlock(f: Flock, dt: number, p: AnimalPlayer, night: boolean, active: boolean, scare: number) {
    for (const b of f.birds) b.hidden = night;
    if (night) return;
    if (!f.flying) {
      const c = f.roosts[f.at];
      if (active && Math.hypot(c[0] - p.x, c[1] - p.z) < FLEE_RADIUS.pigeon * scare + 1.5) {
        // Take off for the roost farthest from the player.
        let best = f.at, bd = -1;
        f.roosts.forEach((r, k) => { const d = Math.hypot(r[0] - p.x, r[1] - p.z); if (k !== f.at && d > bd) { bd = d; best = k; } });
        const dest = f.roosts[best];
        f.dur = Math.max(2, Math.hypot(dest[0] - c[0], dest[1] - c[1]) / 9);
        f.at = best;
        f.flying = true;
        f.t = 0;
        for (const b of f.birds) {
          b.sx = b.x; b.sz = b.z;
          b.tx = dest[0] + b.ox; b.tz = dest[1] + b.oz;
          b.state = 'fly';
          b.heading = Math.atan2(-(b.tx - b.sx), -(b.tz - b.sz));
          b.timer = this.rand() * 0.25; // staggered take-off
        }
        return;
      }
      // Pecking around: tiny shuffles near their spot.
      for (const b of f.birds) {
        b.timer -= dt;
        b.y = 0;
        if (b.state === 'wander') {
          if (this.steer(b, WALK.pigeon, dt, 6) < 0.1) { b.state = 'idle'; b.timer = 1 + this.rand() * 3; }
        } else if (b.timer <= 0) {
          b.tx = c[0] + b.ox + (this.rand() - 0.5) * 2; b.tz = c[1] + b.oz + (this.rand() - 0.5) * 2;
          b.state = 'wander';
        } else b.speed = 0;
      }
      return;
    }
    f.t += dt;
    let landed = 0;
    for (const b of f.birds) {
      const t = THREE.MathUtils.clamp((f.t - b.timer) / f.dur, 0, 1);
      const s = t * t * (3 - 2 * t);
      b.x = b.sx + (b.tx - b.sx) * s;
      b.z = b.sz + (b.tz - b.sz) * s;
      b.y = Math.sin(t * Math.PI) * 8 + (t > 0 && t < 1 ? 0.3 : 0);
      b.speed = t > 0 && t < 1 ? 9 : 0;
      if (t >= 1) { landed++; b.y = 0; }
    }
    if (landed === f.birds.length) {
      f.flying = false;
      for (const b of f.birds) { b.state = 'idle'; b.timer = 1 + this.rand() * 2; }
    }
  }

  /** Ground contact spots for the blob shadows (world/blobShadows.ts): skips anything up a tree or in the air. */
  *shadowSpots(): Generator<{ x: number; z: number; r: number }> {
    for (const a of this.agents) {
      if (a.hidden || a.culled || a.y > 0.45) continue;
      yield { x: a.x, z: a.z, r: a.sp === 'dog' ? 0.5 : a.sp === 'peacock' ? 0.45 : a.sp === 'squirrel' ? 0.14 : 0.12 };
    }
  }

  // ------------------------------------------------------------------ rendering
  private render(a: Agent, dt: number) {
    const M = this.meshes;
    const body = a.sp === 'dog' ? M.dog : a.sp === 'peacock' ? M.peacock : a.sp === 'squirrel' ? M.squirrel : M.pigeon;
    if (a.hidden || a.culled) {
      body.setMatrixAt(a.i, _zero);
      if (a.sp === 'peacock') M.tail.setMatrixAt(a.i, _zero);
      if (a.sp === 'pigeon') M.wings.setMatrixAt(a.i, _zero);
      return;
    }
    a.phase += dt * (2 + a.speed * 3);
    const moving = Math.min(1, a.speed / 1.5);
    let pitch = 0, roll = 0, bob = Math.abs(Math.sin(a.phase)) * 0.05 * moving;
    let sy = 1;
    if (a.sp === 'dog') {
      roll = a.pose * Math.PI * 0.5;
      bob = bob * (1 - a.pose) + a.pose * 0.17;
      sy = 1 - a.pose * 0.1;
      if (a.state === 'nap') sy += Math.sin(this.time * 1.6 + a.phase) * 0.015; // breathing
    } else if (a.sp === 'squirrel') {
      pitch = a.pose * Math.PI * 0.5; // nose up the trunk (or down when descending)
      bob = a.pose ? 0 : bob * 2;
    } else if (a.sp === 'pigeon') {
      pitch = a.state === 'fly' ? 0 : a.speed > 0.05 ? Math.sin(a.phase * 2) * 0.15 : 0; // head-bob walk
    }
    _e.set(pitch, a.heading, roll);
    _q.setFromEuler(_e);
    _m.compose(_p.set(a.x, a.y + bob, a.z), _q, _s.set(1, sy, 1));
    body.setMatrixAt(a.i, _m);

    if (a.sp === 'peacock') {
      // Folded: lies back along the body and squeezed. Open: upright fan.
      const t = a.pose;
      _e.set(THREE.MathUtils.lerp(1.35, -0.05, t), 0, 0);
      _q.setFromEuler(_e);
      _m2.compose(TAIL_PIVOT, _q, _s.set(THREE.MathUtils.lerp(0.16, 1, t), THREE.MathUtils.lerp(1.1, 1, t), 1));
      M.tail.setMatrixAt(a.i, _m2.premultiply(_m));
    } else if (a.sp === 'pigeon') {
      const flying = a.state === 'fly' && a.y > 0.05;
      _q.identity();
      _m2.compose(WING_PIVOT, _q, flying ? _s.set(1, Math.sin(this.time * 22 + a.phase), 1) : _s.set(0.3, 1, 1));
      M.wings.setMatrixAt(a.i, _m2.premultiply(_m));
    }
  }

  /** Visible animals, for the full map. */
  *dots(): Generator<AnimalDot> {
    for (const a of this.agents) if (!a.hidden && !a.culled) yield { x: a.x, z: a.z, species: a.sp };
  }
}
