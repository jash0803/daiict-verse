/**
 * Campus people: students who follow the class-bell schedule (hostel → LT/labs → Cafeteria → Ground…)
 * along the real footpaths, plus staff at fixed posts (Main Gate guard, Kaka, canteen staff, a strict
 * professor pacing the Faculty Blocks). Everyone is drawn with one InstancedMesh per body part.
 *
 * Coordinates are campus metres: x = east, z = south. Heading 0 faces -z (north), like the player.
 * Time comes from the same IST hour as the sky (respects ?hour=).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { closestOnSegment, mulberry32, pointInRing, ringBounds, ringCentroid, type Ring, type Vec2 } from '../world/geo';
import type { Collision } from '../world/collision';
import type { Building, Campus } from '../world/types';
import { WalkGraph } from './walkgraph';
import { NEAR_MISS_LINES, STAFF_LINES, STUDENT_LINES, pick, type StaffRole, type StudentMood } from '../content/lines';

type Role = 'student' | StaffRole;
type Mode = 'walk' | 'loiter' | 'inside' | 'post';
type PlaceKey = 'lt' | 'cep' | 'lab' | 'rc' | 'cafe' | 'nescafe' | 'hostel' | 'sac' | 'oat' | 'ground' | 'garden' | 'faculty';

/** A place someone can go: a building (walk to its door, then step inside) or an open area. */
interface Place { name: string; door: Vec2; node: number; area: Ring | null }

interface Person {
  role: Role;
  i: number;
  x: number; z: number;
  heading: number;
  speed: number;
  pace: number; // preferred walking speed
  mode: Mode;
  timer: number;
  route: Vec2[];
  wp: number;
  dest: Place | null;
  home: Place | null; // student's hostel wing
  lane: number; // sideways offset on paths so crowds don't walk single file
  scale: number;
  phase: number;
  stuck: number;
  period: number; // schedule period the current plan was made in
  replanAt: number; // > 0: bell rang, replan at this time
  settle: boolean; // walking the last few steps to a spot by the door; arriving there means loiter
  talk: number; // seconds left facing the player mid-conversation
  talkCooldown: number;
  hidden: boolean;
  post: Vec2 | null; // staff spot
  postHeading: number;
  patrol: Place[]; // professor's beat
  bike: boolean; // owns a cycle: rides between places, parks it by the door
  riding: boolean;
  parked: Vec2 | null; // where the cycle stands while its owner is off it
  parkHeading: number;
  bikePace: number;
  spin: number; // wheel angle
  build: number; // body width (0.9 slim .. 1.1 broad)
  idle: number; // standing pose: 0 phone, 1 hands in pockets, 2 chatting, 3 arms folded
}

export interface PeoplePlayer { x: number; z: number; speed: number; riding: boolean }
export interface PersonDot { x: number; z: number; role: Role }
export interface PeopleOptions {
  campus: Campus;
  collision: Collision;
  labels: { name: string; pos: { x: number; z: number } }[];
  /** Entrances from the detailed building modules (src/buildings). Preferred over guessed doors. */
  doors?: { name: string; pos: Vec2 }[];
  /** A line was spoken. `at` gives the speaker's head position, or null once they're out of sight. */
  onSay?: (at: () => THREE.Vector3 | null, text: string, seconds: number) => void;
}

const STUDENTS = 96;
const STAFF: StaffRole[] = ['guard', 'guard', 'kaka', 'canteen', 'canteen', 'professor'];
const RADIUS = 0.3;
/** Share of students who cycle between places (DA-IICT is flat and big; lots of people ride). */
const CYCLISTS = 0.3;
const WHEEL_R = 0.34;
/** Tyre thickness: the whole cycle sits this high so the tyres rest on the ground instead of in it. */
const TYRE = 0.035;
const BIKE_COLORS = ['#2f5f9a', '#1d1d1d', '#b23a2e', '#2e6b45', '#5a5f66', '#7a1f4a', '#c9c3b4'];

/**
 * Bell schedule (IST). Each period lists where students tend to go, by weight. The bell rings at each
 * `from` hour and everyone replans within ~40 s, so the paths fill up right after the bell.
 */
const PERIODS: { from: number; mood: StudentMood; w: Partial<Record<PlaceKey, number>> }[] = [
  { from: 0, mood: 'night', w: { hostel: 10, nescafe: 1 } },
  { from: 7, mood: 'food', w: { cafe: 5, hostel: 3, nescafe: 1, ground: 1 } },
  { from: 8, mood: 'class', w: { lt: 5, cep: 2, lab: 2, rc: 1, nescafe: 0.5 } },
  { from: 9, mood: 'class', w: { lt: 5, cep: 2, lab: 2, rc: 1, nescafe: 0.5 } },
  { from: 10, mood: 'class', w: { lt: 4, cep: 2, lab: 3, rc: 1, nescafe: 0.5 } },
  { from: 11, mood: 'class', w: { lt: 4, cep: 2, lab: 3, rc: 1, cafe: 0.5 } },
  { from: 12, mood: 'food', w: { cafe: 6, nescafe: 2, hostel: 2 } },
  { from: 13, mood: 'food', w: { cafe: 3, hostel: 3, rc: 1, nescafe: 1, garden: 1 } },
  { from: 14, mood: 'class', w: { lab: 4, lt: 3, cep: 2, rc: 1 } },
  { from: 15, mood: 'class', w: { lab: 4, lt: 3, cep: 2, rc: 1, nescafe: 0.5 } },
  { from: 16, mood: 'class', w: { lab: 3, lt: 2, rc: 2, nescafe: 1, cafe: 1 } },
  { from: 17, mood: 'evening', w: { ground: 4, sac: 2, oat: 2, nescafe: 2, garden: 2, cafe: 1, hostel: 1 } },
  { from: 19, mood: 'food', w: { cafe: 6, nescafe: 2, hostel: 2 } },
  { from: 20.5, mood: 'evening', w: { hostel: 4, nescafe: 2, rc: 2, oat: 1, garden: 1 } },
  { from: 23, mood: 'night', w: { hostel: 8, nescafe: 2 } },
];
const PLACE_RE: Record<Exclude<PlaceKey, 'ground' | 'garden'>, RegExp> = {
  lt: /lecture theatre/i, cep: /^cep block/i, lab: /^lab building/i, rc: /resource centre/i,
  cafe: /cafeteria/i, nescafe: /nescafe/i, hostel: /wing$|block l|house of residence/i,
  sac: /student activity/i, oat: /^oat$/i, faculty: /faculty block/i,
};

const SKINS = ['#8d5a3c', '#a86f4c', '#c08a64', '#d4a27c', '#7a4a30', '#b87d56', '#e0b48e'];
// What students actually wear on campus: mostly whites, blacks, greys, navy, olive, maroon, with the odd bright tee.
const SHIRTS = ['#f2f0ea', '#1f2328', '#2b3a55', '#7f8c8d', '#c9c1b0', '#8a2c33', '#3e6b8a', '#5b6b3a', '#d9d4c5', '#a7b8c9', '#e2b06a', '#2f6fa8', '#b5523b', '#f2f0ea', '#1f2328'];
/** Dec–Feb mornings and nights are cold in Gandhinagar: hoodies and jackets, full sleeves. */
const WINTER = ['#2a2d33', '#3b4a5e', '#5a2a2e', '#4a5240', '#6b6f75', '#1f2a38', '#7a5c3e', '#2f4f4f', '#8c8c8c', '#3a3a3a'];
const KURTAS = ['#d8a7b1', '#e9d8a6', '#a8c5b5', '#b23a48', '#f0e0d0', '#6a8caf', '#e7c35a', '#f4f1ea'];
const PANTS = ['#1f2a38', '#2b3a55', '#3d3d3d', '#5a4a3a', '#283c6b', '#6b5b4a', '#4a5a6e', '#c8bca8'];
const HAIR = ['#1b1410', '#2a1d16', '#3b2a1e', '#120d0a'];
const BAGS = ['#2e3b4e', '#7a1f1f', '#1d4d3a', '#3a3a3a', '#5a3d7a'];
const STAFF_LOOK: Record<StaffRole, { shirt: string; pants: string; cap: string | null }> = {
  guard: { shirt: '#8a7a4c', pants: '#5c5035', cap: '#3a3324' },
  kaka: { shirt: '#f2efe6', pants: '#f2efe6', cap: '#f7f5ee' }, // white kurta-pyjama and topi
  canteen: { shirt: '#e9e4d8', pants: '#3d3d3d', cap: '#ffffff' },
  professor: { shirt: '#d9e3ec', pants: '#4a4a4a', cap: null },
};

// Scratch objects so the per-frame update allocates nothing.
const _root = new THREE.Matrix4(), _m = new THREE.Matrix4(), _l = new THREE.Matrix4(), _q = new THREE.Quaternion();
const _p = new THREE.Vector3(), _s = new THREE.Vector3(), _zero = new THREE.Matrix4().makeScale(0, 0, 0), _up = new THREE.Vector3(0, 1, 0);

type Part = 'torso' | 'head' | 'hair' | 'braid' | 'bag' | 'cap' | 'legL' | 'legR' | 'armL' | 'armR' | 'bikeFrame' | 'bikeDark' | 'wheelF' | 'wheelR';
const LEG_PIVOT = { L: new THREE.Vector3(-0.12, 0.85, 0), R: new THREE.Vector3(0.12, 0.85, 0) };
const ARM_PIVOT = { L: new THREE.Vector3(-0.33, 1.42, 0), R: new THREE.Vector3(0.33, 1.42, 0) };

/**
 * Body part shapes. Same pivots and proportions as before (and the player in src/player/character.ts), but tapered and
 * rounded: shoulders, neck, a face (eyes, brows, nose, mouth, ears), shoes, hands. Faces look toward -z.
 * Every vertex carries `color` (a fixed tint, e.g. dark shoes and eyes) and `aSkin`: 1 = always skin (face, neck,
 * hands), 0.5 = skin only if this person wears short sleeves (forearms), 0 = the part's own colour.
 * The per-instance skin tone and sleeve flag live in the `iSkin` instance attribute (see personMaterial).
 */
type Piece = { g: THREE.BufferGeometry; tint?: number | [number, number, number]; skin?: number };
function assemble(pieces: Piece[]): THREE.BufferGeometry {
  return mergeGeometries(pieces.map(({ g, tint = 1, skin = 0 }) => {
    const ng = g.index ? g.toNonIndexed() : g;
    ng.deleteAttribute('uv');
    if (!ng.getAttribute('normal')) ng.computeVertexNormals();
    const n = ng.getAttribute('position').count, c = new Float32Array(n * 3), k = new Float32Array(n).fill(skin);
    const [r, gg, b] = typeof tint === 'number' ? [tint, tint, tint] : tint;
    for (let i = 0; i < n; i++) { c[i * 3] = r; c[i * 3 + 1] = gg; c[i * 3 + 2] = b; }
    ng.setAttribute('color', new THREE.BufferAttribute(c, 3));
    ng.setAttribute('aSkin', new THREE.BufferAttribute(k, 1));
    return ng;
  }));
}
const cyl = (rt: number, rb: number, h: number, seg = 8) => new THREE.CylinderGeometry(rt, rb, h, seg);
const ball = (r: number, w = 8, h = 6) => new THREE.SphereGeometry(r, w, h);

function partGeometry(p: Part): THREE.BufferGeometry {
  switch (p) {
    case 'torso': return assemble([
      { g: cyl(0.235, 0.2, 0.5, 10).scale(1, 1, 0.58).translate(0, 1.12, 0) },
      { g: new THREE.CapsuleGeometry(0.1, 0.34, 3, 8).rotateZ(Math.PI / 2).scale(1, 1, 0.78).translate(0, 1.37, 0) },
      { g: cyl(0.2, 0.205, 0.12, 10).scale(1, 1, 0.62).translate(0, 0.88, 0), tint: 0.9 }, // untucked hem
      { g: cyl(0.055, 0.062, 0.13).translate(0, 1.48, 0), skin: 1 },                     // neck
    ]);
    case 'head': return assemble([
      { g: ball(0.15, 12, 10).scale(1, 1.15, 1.05).translate(0, 1.64, 0) },
      { g: new THREE.ConeGeometry(0.022, 0.05, 4).rotateX(-Math.PI / 2).translate(0, 1.625, -0.163) },
      { g: ball(0.032, 5, 4).scale(0.6, 1, 1).translate(-0.15, 1.635, 0) },
      { g: ball(0.032, 5, 4).scale(0.6, 1, 1).translate(0.15, 1.635, 0) },
      { g: ball(0.019, 5, 4).translate(-0.052, 1.668, -0.136), tint: 0.06 },             // eyes
      { g: ball(0.019, 5, 4).translate(0.052, 1.668, -0.136), tint: 0.06 },
      { g: new THREE.BoxGeometry(0.055, 0.013, 0.02).translate(-0.054, 1.703, -0.137), tint: 0.12 }, // brows
      { g: new THREE.BoxGeometry(0.055, 0.013, 0.02).translate(0.054, 1.703, -0.137), tint: 0.12 },
      { g: new THREE.BoxGeometry(0.05, 0.01, 0.02).translate(0, 1.575, -0.146), tint: [0.62, 0.36, 0.34] }, // mouth
    ]);
    // Hair cap tilted back: clears the brow in front, covers the back of the head down to the nape.
    case 'hair': return assemble([{ g: new THREE.SphereGeometry(0.163, 12, 7, 0, Math.PI * 2, 0, Math.PI * 0.52).scale(1.02, 1.12, 1.08).rotateX(0.36).translate(0, 1.66, 0.012) }]);
    // Long hair falling down the back.
    case 'braid': return assemble([{ g: cyl(0.135, 0.09, 0.42, 8).scale(1, 1, 0.42).translate(0, 1.44, 0.11) }]);
    case 'bag': return assemble([
      { g: new THREE.BoxGeometry(0.32, 0.4, 0.13).translate(0, 1.15, 0.2) },
      { g: new THREE.BoxGeometry(0.26, 0.12, 0.05).translate(0, 1.02, 0.28), tint: 0.85 },   // front pocket
      { g: new THREE.BoxGeometry(0.035, 0.44, 0.02).translate(-0.11, 1.17, -0.142), tint: 0.7 }, // straps over the chest
      { g: new THREE.BoxGeometry(0.035, 0.44, 0.02).translate(0.11, 1.17, -0.142), tint: 0.7 },
    ]);
    case 'cap': return assemble([
      { g: cyl(0.163, 0.17, 0.09, 12).translate(0, 1.77, 0) },
      { g: new THREE.BoxGeometry(0.2, 0.018, 0.1).translate(0, 1.735, -0.18), tint: 0.8 }, // peak
    ]);
    case 'legL': case 'legR': return assemble([
      { g: cyl(0.095, 0.068, 0.78).translate(0, -0.39, 0) },
      { g: new THREE.BoxGeometry(0.105, 0.075, 0.24).translate(0, -0.812, -0.04), tint: 0.16 }, // shoe
      { g: new THREE.BoxGeometry(0.108, 0.02, 0.245).translate(0, -0.84, -0.04), tint: 0.9 },  // sole
    ]);
    case 'armL': case 'armR': return assemble([
      { g: cyl(0.068, 0.058, 0.3).translate(0, -0.15, 0) },
      { g: cyl(0.052, 0.044, 0.26).translate(0, -0.42, 0), skin: 0.5 },   // forearm: bare in short sleeves
      { g: ball(0.05, 6, 5).scale(0.8, 1.25, 0.95).translate(0, -0.6, 0), skin: 1 }, // hand
    ]);
    // Cycle: same layout as the player's (src/player/character.ts makeBicycle). Local +z is the back.
    case 'bikeFrame': return assemble([
      tube(0.85, 0.22, 0.88, -0.48), tube(0.36, 0.02, 0.85, -0.48), tube(0.36, 0.02, 0.92, 0.24),
      tube(0.36, 0.02, WHEEL_R, 0.55), tube(0.88, 0.22, WHEEL_R, 0.55), tube(WHEEL_R, -0.55, 1.05, -0.45),
    ].map((g) => ({ g })));
    case 'bikeDark': return assemble([
      new THREE.BoxGeometry(0.16, 0.05, 0.26).translate(0, 0.95, 0.26), // seat
      new THREE.BoxGeometry(0.56, 0.05, 0.05).translate(0, 1.05, -0.43), // handlebar
      new THREE.BoxGeometry(0.3, 0.04, 0.04).translate(0, 0.36, 0.02), // pedals
    ].map((g) => ({ g })));
    case 'wheelF': case 'wheelR': {
      const geos: THREE.BufferGeometry[] = [new THREE.TorusGeometry(WHEEL_R, 0.035, 5, 16).rotateY(Math.PI / 2)];
      for (let k = 0; k < 3; k++) geos.push(new THREE.BoxGeometry(0.015, WHEEL_R * 2, 0.015).rotateX((k / 3) * Math.PI));
      return assemble(geos.map((g) => ({ g })));
    }
  }
}

/** One Lambert material for every part: instance colour x vertex tint, with skin areas swapped to the instance's skin tone. */
function personMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aSkin;\nattribute vec4 iSkin;')
      .replace('#include <color_vertex>', `#include <color_vertex>
  #ifdef USE_INSTANCING_COLOR
  {
    float sk = aSkin > 0.75 ? 1.0 : (aSkin > 0.25 ? iSkin.a : 0.0);
    vColor.rgb = mix(vColor.rgb, color.rgb * iSkin.rgb, sk);
  }
  #endif`);
  };
  m.customProgramCacheKey = () => 'personSkin';
  return m;
}

/** A frame tube from (y1, z1) to (y2, z2) in the bike's side plane. */
function tube(y1: number, z1: number, y2: number, z2: number) {
  const len = Math.hypot(y2 - y1, z2 - z1);
  return new THREE.BoxGeometry(0.055, 0.055, len).rotateX(-Math.atan2(y2 - y1, z2 - z1)).translate(0, (y1 + y2) / 2, (z1 + z2) / 2);
}
const PARTS: Part[] = ['torso', 'head', 'hair', 'braid', 'bag', 'cap', 'legL', 'legR', 'armL', 'armR', 'bikeFrame', 'bikeDark', 'wheelF', 'wheelR'];
const BIKE_PARTS = ['bikeFrame', 'bikeDark', 'wheelF', 'wheelR'] as const;
const WHEEL_AXLE = { F: new THREE.Vector3(0, WHEEL_R, -0.55), R: new THREE.Vector3(0, WHEEL_R, 0.55) };
const _bike = new THREE.Matrix4(), _r2 = new THREE.Matrix4(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _l2 = new THREE.Matrix4(), _l3 = new THREE.Matrix4(), _pe = new THREE.Euler();
/** Height the head pivots about (top of the neck). */
const NECK = 1.5;

export class People {
  readonly mesh = new THREE.Group();
  private people: Person[] = [];
  private parts = {} as Record<Part, THREE.InstancedMesh>;
  private graph: WalkGraph;
  private places = {} as Record<PlaceKey, Place[]>;
  private rand = mulberry32(31);
  private time = 0;
  private period = -1;
  private ambientT = 4;
  private has = { bag: [] as boolean[], braid: [] as boolean[], cap: [] as boolean[] };
  private crowd: { place: Place; share: number } | null = null;
  /** Events hook (src/systems/events.ts): send `share` of students' plans to an area; null clears. Students replan within ~40 s. */
  setCrowd(c: { name: string; at: Vec2; area: Ring | null; share: number } | null) {
    this.crowd = c && { share: c.share, place: { name: c.name, door: c.at, node: this.graph.closest(c.at[0], c.at[1]), area: c.area } };
    for (const p of this.people) if (p.role === 'student') p.replanAt = this.time + this.rand() * 40;
  }

  constructor(private o: PeopleOptions) {
    this.graph = new WalkGraph(o.campus.paths, (x, z) => pointInRing(x, z, o.campus.boundary), (x, z) => o.collision.isBlocked(x, z, 0));
    this.findPlaces();
    const total = STUDENTS + STAFF.length;
    const mat = personMaterial();
    for (const p of PARTS) {
      const geo = partGeometry(p);
      geo.setAttribute('iSkin', new THREE.InstancedBufferAttribute(new Float32Array(total * 4), 4));
      const m = new THREE.InstancedMesh(geo, mat, total);
      m.castShadow = true;
      m.frustumCulled = false; // instances roam the whole campus
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.name = p;
      this.parts[p] = m;
      this.mesh.add(m);
    }
    this.mesh.name = 'people';
    this.spawn();
  }

  // ------------------------------------------------------------------ places
  private findPlaces() {
    const { campus } = this.o;
    for (const [key, re] of Object.entries(PLACE_RE) as [PlaceKey, RegExp][]) {
      this.places[key] = campus.buildings.filter((b) => re.test(b.name)).map((b) => this.buildingPlace(b));
    }
    const areaPlace = (name: string, ring: Ring): Place => {
      const c = ringCentroid(ring);
      const node = this.graph.closest(c[0], c[1]);
      return { name, door: this.graph.pos(node), node, area: ring };
    };
    this.places.ground = campus.areas.filter((a) => a.kind === 'pitch' && a.name).map((a) => areaPlace(a.name, a.ring));
    this.places.garden = campus.areas.filter((a) => a.kind === 'garden').map((a) => areaPlace(a.name || 'Garden', a.ring));
    // Anything missing falls back to somewhere sensible so a period never has nowhere to go.
    for (const k of Object.keys(this.places) as PlaceKey[]) {
      if (!this.places[k].length) this.places[k] = this.places.cafe.length ? this.places.cafe : this.places.garden;
    }
  }

  /** Door: a module's entrance if one matches, else the footprint edge closest to the path network. */
  private buildingPlace(b: Building): Place {
    const n = b.name.toLowerCase();
    const modDoor = this.o.doors?.find((d) => d.name.toLowerCase() === n || n.startsWith(d.name.toLowerCase()));
    if (modDoor) return { name: b.name, door: modDoor.pos, node: this.graph.closest(modDoor.pos[0], modDoor.pos[1]), area: null };
    const g = this.graph, bb = ringBounds(b.footprint);
    let best = { node: -1, d: Infinity, ex: 0, ez: 0 };
    for (const i of g.usable) {
      const x = g.x[i], z = g.z[i];
      if (x < bb.minX - 40 || x > bb.maxX + 40 || z < bb.minZ - 40 || z > bb.maxZ + 40) continue;
      const r = b.footprint;
      for (let k = 0, j = r.length - 1; k < r.length; j = k++) {
        const c = closestOnSegment(x, z, r[j], r[k]);
        if (c.d2 < best.d) best = { node: i, d: c.d2, ex: c.x, ez: c.z };
      }
    }
    if (best.node < 0) {
      const c = ringCentroid(b.footprint), node = g.closest(c[0], c[1]);
      return { name: b.name, door: g.pos(node), node, area: null };
    }
    // Stand just outside the wall, on the side facing the path.
    const nx = g.x[best.node] - best.ex, nz = g.z[best.node] - best.ez, len = Math.hypot(nx, nz) || 1;
    const off = Math.min(1.2, len);
    let door: Vec2 = [best.ex + (nx / len) * off, best.ez + (nz / len) * off];
    if (this.o.collision.isBlocked(door[0], door[1], RADIUS)) door = g.pos(best.node);
    return { name: b.name, door, node: best.node, area: null };
  }

  private nearLabel(re: RegExp): Vec2 | null {
    const l = this.o.labels.find((x) => re.test(x.name));
    return l ? [l.pos.x, l.pos.z] : null;
  }

  // ------------------------------------------------------------------ spawning
  private spawn() {
    const rnd = mulberry32(4242); // looks are deterministic
    const total = STUDENTS + STAFF.length;
    const col = new THREE.Color();
    const hostels = this.places.hostel;
    const women = hostels.filter((h) => /women/i.test(h.name));
    const bikeRnd = mulberry32(919); // separate stream so the looks above stay the same
    const month = new Date().getMonth();
    const winter = month === 11 || month <= 1;
    for (let i = 0; i < total; i++) {
      const role: Role = i < STUDENTS ? 'student' : STAFF[i - STUDENTS];
      const female = role === 'student' ? rnd() < 0.35 : role === 'professor' && rnd() < 0.5;
      const look = role === 'student' ? null : STAFF_LOOK[role];
      const set = (p: Part, c: string) => this.parts[p].setColorAt(i, col.set(c));
      const cold = winter && rnd() < 0.65;
      const kurta = female && !cold && rnd() < 0.3;
      const top = cold ? WINTER : kurta ? KURTAS : SHIRTS;
      const shirt = look?.shirt ?? top[Math.floor(rnd() * top.length)];
      const pants = look?.pants ?? (kurta && rnd() < 0.5 ? '#f2efe6' : PANTS[Math.floor(rnd() * PANTS.length)]);
      const skin = SKINS[Math.floor(rnd() * SKINS.length)];
      const hair = role === 'professor' && rnd() < 0.5 ? '#8a8580' : HAIR[Math.floor(rnd() * HAIR.length)];
      set('torso', shirt); set('armL', shirt); set('armR', shirt);
      set('legL', pants); set('legR', pants);
      set('head', skin); set('hair', hair); set('braid', hair);
      // Second colour for every part: the skin tone, plus whether the forearms are bare (short sleeves).
      const sleeves = cold || role === 'professor' || role === 'kaka' || rnd() < 0.3 ? 0 : 1;
      col.set(skin);
      for (const m of Object.values(this.parts)) (m.geometry.getAttribute('iSkin') as THREE.InstancedBufferAttribute).setXYZW(i, col.r, col.g, col.b, sleeves);
      set('bag', BAGS[Math.floor(rnd() * BAGS.length)]);
      set('cap', look?.cap ?? '#000');
      set('bikeFrame', BIKE_COLORS[Math.floor(bikeRnd() * BIKE_COLORS.length)]);
      set('bikeDark', '#1d1d1d'); set('wheelF', '#222222'); set('wheelR', '#222222');
      this.has.bag[i] = role === 'student' && rnd() < 0.8;
      this.has.braid[i] = female;
      this.has.cap[i] = !!look?.cap;

      const p: Person = {
        role, i, x: 0, z: 0, heading: rnd() * Math.PI * 2, speed: 0, pace: 1.15 + rnd() * 0.4, mode: 'inside', timer: 0,
        route: [], wp: 0, dest: null, home: null, lane: (rnd() - 0.5) * 1.4, scale: 0.92 + rnd() * 0.14,
        phase: rnd() * 10, stuck: 0, period: -1, replanAt: 0, settle: false, talk: 0, talkCooldown: 0, hidden: true,
        post: null, postHeading: 0, patrol: [],
        bike: role === 'student' && bikeRnd() < CYCLISTS, riding: false, parked: null, parkHeading: 0,
        bikePace: 3.6 + bikeRnd() * 1.4, spin: 0,
        build: 0.9 + rnd() * 0.2, idle: Math.floor(rnd() * 4),
      };
      if (female) p.scale *= 0.95;
      if (role === 'student') {
        p.home = female && women.length ? women[Math.floor(rnd() * women.length)] : hostels[Math.floor(rnd() * hostels.length)] ?? null;
      } else this.setupStaff(p, rnd);
      this.people.push(p);
    }
    for (const m of Object.values(this.parts)) {
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.geometry.getAttribute('iSkin').needsUpdate = true;
    }
  }

  private setupStaff(p: Person, rnd: () => number) {
    const g = this.graph;
    const placeAt = (pos: Vec2 | null, fallback: Place | undefined, offset: number): Vec2 => {
      const base = pos ?? fallback?.door ?? g.pos(g.usable[0]);
      for (let k = 0; k < 12; k++) {
        const a = rnd() * Math.PI * 2;
        const x = base[0] + Math.cos(a) * offset, z = base[1] + Math.sin(a) * offset;
        if (!this.o.collision.isBlocked(x, z, RADIUS + 0.2) && pointInRing(x, z, this.o.campus.boundary)) return [x, z];
      }
      return base;
    };
    const gate = this.o.campus.gate?.points;
    const gateMid: Vec2 | null = gate ? gate[Math.floor(gate.length / 2)] : null;
    const guards = this.people.filter((q) => q.role === 'guard').length;
    switch (p.role) {
      case 'guard': {
        const cabin = this.o.doors?.find((d) => /security cabin/i.test(d.name))?.pos ?? null;
        // First guard at the cabin, second standing in the gateway (just inside, west of it).
        const spot: Vec2 | null = guards === 0 ? cabin ?? gateMid : gateMid ? [gateMid[0] - 4, gateMid[1] + 3] : null;
        p.post = placeAt(spot, undefined, guards === 0 ? 0.6 : 1);
        p.postHeading = -Math.PI / 2; // facing east, toward the road
        break;
      }
      case 'kaka': {
        const shop = this.nearLabel(/kaka/i);
        p.post = placeAt(shop, this.places.nescafe[0], shop ? 3 : 4);
        p.postHeading = rnd() * Math.PI * 2;
        break;
      }
      case 'canteen':
        p.post = placeAt(null, this.places.cafe[0], 2.5);
        p.postHeading = rnd() * Math.PI * 2;
        break;
      case 'professor':
        p.patrol = this.places.faculty.length ? this.places.faculty : this.places.lt;
        p.pace = 1.0;
        break;
    }
    if (p.post) { [p.x, p.z] = p.post; p.heading = p.postHeading; p.mode = 'post'; }
  }

  // ------------------------------------------------------------------ schedule
  private periodOf(hour: number) {
    let k = 0;
    for (let i = 0; i < PERIODS.length; i++) if (hour >= PERIODS[i].from) k = i;
    return k;
  }

  private choosePlace(p: Person): Place | null {
    if (this.crowd && this.rand() < this.crowd.share) return this.crowd.place;
    const w = PERIODS[p.period].w;
    let total = 0;
    for (const v of Object.values(w)) total += v!;
    let r = this.rand() * total;
    for (const [k, v] of Object.entries(w) as [PlaceKey, number][]) {
      if ((r -= v) > 0) continue;
      if (k === 'hostel') return p.home;
      const list = this.places[k];
      return list[Math.floor(this.rand() * list.length)] ?? null;
    }
    return p.home;
  }

  /** Pick the next activity and set off, or (at spawn) start there already. */
  private plan(p: Person, spawning = false) {
    const dest = this.choosePlace(p);
    if (!dest) return;
    if (spawning && this.rand() < 0.35) {
      // Already there: inside a building, or hanging out on the lawn.
      p.dest = dest;
      if (dest.area) this.arrive(p, true);
      else { p.mode = 'inside'; p.hidden = true; p.timer = this.rand() * this.dwell(p); [p.x, p.z] = dest.door; this.park(p); }
      return;
    }
    if (spawning) {
      const n = this.graph.usable[Math.floor(this.rand() * this.graph.usable.length)];
      [p.x, p.z] = this.graph.pos(n);
    } else if (p.mode === 'inside' && p.dest) [p.x, p.z] = p.dest.door; // step out of the building
    this.go(p, dest);
  }

  private go(p: Person, dest: Place) {
    const g = this.graph;
    p.dest = dest;
    const target = dest.area ? this.spotIn(dest.area) ?? dest.door : dest.door;
    const nodes = g.route(g.closest(p.x, p.z), dest.node) ?? [];
    p.route = nodes.map((n, k) => {
      // Keep to one side of the path, like people do.
      const a = g.pos(nodes[Math.max(0, k - 1)]), b = g.pos(nodes[Math.min(nodes.length - 1, k + 1)]);
      const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
      const x = g.x[n] - (dz / len) * p.lane, z = g.z[n] + (dx / len) * p.lane;
      return this.o.collision.isBlocked(x, z, RADIUS) ? g.pos(n) : [x, z] as Vec2;
    });
    p.route.push(target);
    p.wp = 0;
    // Cyclists walk back to where they left the cycle first (if it's not right here), then ride.
    if (p.bike && p.parked) {
      if (Math.hypot(p.parked[0] - p.x, p.parked[1] - p.z) > 0.8) p.route.unshift(p.parked);
      else this.mount(p);
    } else p.riding = p.bike;
    p.mode = 'walk';
    p.settle = false;
    p.hidden = false;
    p.stuck = 0;
  }

  private spotIn(ring: Ring): Vec2 | null {
    const b = ringBounds(ring);
    for (let k = 0; k < 20; k++) {
      const x = b.minX + this.rand() * (b.maxX - b.minX), z = b.minZ + this.rand() * (b.maxZ - b.minZ);
      if (pointInRing(x, z, ring) && !this.o.collision.isBlocked(x, z, RADIUS + 0.3)) return [x, z];
    }
    return null;
  }

  private dwell(p: Person) {
    const mood = PERIODS[p.period].mood;
    return mood === 'night' ? 300 + this.rand() * 900 : mood === 'class' ? 120 + this.rand() * 420 : 60 + this.rand() * 240;
  }

  /** Leave the cycle on its stand just beside where its owner is, at a slight angle to the path. */
  private park(p: Person) {
    if (!p.bike) return;
    p.riding = false;
    const side = p.lane >= 0 ? 1 : -1;
    const x = p.x + Math.cos(p.heading) * 0.7 * side, z = p.z - Math.sin(p.heading) * 0.7 * side;
    p.parked = this.o.collision.isBlocked(x, z, 0.2) ? [p.x, p.z] : [x, z];
    p.parkHeading = p.heading + 0.5 * side;
  }

  private mount(p: Person) {
    if (p.parked) { [p.x, p.z] = p.parked; p.heading = p.parkHeading; }
    p.parked = null;
    p.riding = true;
  }

  private arrive(p: Person, spawning = false) {
    if (p.riding) this.park(p);
    p.mode = 'loiter';
    p.speed = 0;
    if (p.dest?.area) {
      p.timer = 30 + this.rand() * 120;
      if (spawning) { const s = this.spotIn(p.dest.area) ?? p.dest.door; [p.x, p.z] = s; this.park(p); }
    } else {
      // Hang around the door for a bit (chatting, finishing chai) before going in.
      p.timer = PERIODS[p.period].mood === 'class' ? 4 + this.rand() * 16 : 20 + this.rand() * 70;
      if (p.dest) {
        // Gather in a loose knot around the door rather than on one spot.
        const a = this.rand() * Math.PI * 2, r = 1 + this.rand() * 3;
        const x = p.dest.door[0] + Math.cos(a) * r, z = p.dest.door[1] + Math.sin(a) * r;
        if (spawning) { [p.x, p.z] = p.dest.door; this.park(p); }
        if (!this.o.collision.isBlocked(x, z, RADIUS)) { p.route = [[x, z]]; p.wp = 0; p.mode = 'walk'; p.settle = true; }
      }
    }
    p.hidden = false;
  }

  // ------------------------------------------------------------------ per frame
  /**
   * @param active false on the welcome screen: people keep living but ignore the (absent) player.
   * @param env daylight 0..1 and the IST hour, from updateSky.
   */
  update(dt: number, player: PeoplePlayer, env: { daylight: number; hour: number }, active = true) {
    this.time += dt;
    const period = this.periodOf(env.hour);
    if (period !== this.period) {
      const first = this.period < 0;
      this.period = period;
      for (const p of this.people) {
        if (p.role !== 'student') continue;
        if (first) { p.period = period; this.plan(p, true); }
        else p.replanAt = this.time + this.rand() * 40; // the bell: everyone heads off within ~40 s
      }
    }
    for (const p of this.people) {
      if (p.role === 'student') this.updateStudent(p, dt, period);
      else this.updateStaff(p, dt, env.hour);
      if (active) this.react(p, dt, player);
      this.render(p, dt);
    }
    if (active) this.ambient(dt, player);
    for (const m of Object.values(this.parts)) m.instanceMatrix.needsUpdate = true;
  }

  private updateStudent(p: Person, dt: number, period: number) {
    if (p.replanAt > 0 && this.time >= p.replanAt) {
      p.replanAt = 0;
      p.period = period;
      this.plan(p);
      return;
    }
    if (p.talk > 0) return;
    p.timer -= dt;
    switch (p.mode) {
      case 'walk': this.walk(p, dt, PERIODS[p.period].mood === 'class' && p.replanAt === 0 ? 1.25 : 1); break;
      case 'loiter':
        p.speed *= 0.85;
        if (p.timer <= 0) {
          if (p.dest && !p.dest.area) { p.mode = 'inside'; p.hidden = true; p.timer = this.dwell(p); }
          else { p.period = period; this.plan(p); }
        }
        break;
      case 'inside':
        if (p.timer <= 0) { p.period = period; this.plan(p); }
        break;
    }
  }

  private updateStaff(p: Person, dt: number, hour: number) {
    const onDuty = p.role === 'guard' || (p.role === 'kaka' ? hour >= 7 || hour < 1 : p.role === 'canteen' ? hour >= 7 && hour < 22 : hour >= 8 && hour < 18);
    if (!onDuty) { p.hidden = true; p.speed = 0; return; }
    if (p.role === 'professor') {
      if (p.hidden || !p.dest) { // start of the day: step out of a faculty block
        const start = p.patrol[Math.floor(this.rand() * p.patrol.length)];
        [p.x, p.z] = start.door;
        p.dest = start;
        p.mode = 'loiter';
        p.timer = 5;
        p.hidden = false;
      }
      if (p.talk > 0) return;
      p.timer -= dt;
      if (p.mode === 'walk') this.walk(p, dt, 1);
      else if (p.timer <= 0) {
        const next = p.patrol.filter((q) => q !== p.dest);
        this.go(p, next[Math.floor(this.rand() * next.length)] ?? p.dest);
      } else p.speed *= 0.85;
      return;
    }
    p.hidden = false;
    if (p.talk > 0 || !p.post) return;
    // Stay on post; drift back if nudged, and look around now and then.
    const dx = p.post[0] - p.x, dz = p.post[1] - p.z;
    if (Math.hypot(dx, dz) > 0.3) { p.route = [p.post]; p.wp = 0; this.walk(p, dt, 0.8); }
    else {
      p.speed = 0;
      const look = p.postHeading + Math.sin(this.time * 0.25 + p.phase) * 0.6;
      this.turnTo(p, look, dt, 1.5);
    }
  }

  private turnTo(p: Person, heading: number, dt: number, rate: number) {
    let diff = heading - p.heading;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    p.heading += diff * Math.min(1, dt * rate);
  }

  private walk(p: Person, dt: number, hurry: number) {
    const t = p.route[p.wp];
    if (!t) { this.arrive(p); return; }
    const last = p.wp === p.route.length - 1;
    const dx = t[0] - p.x, dz = t[1] - p.z, d = Math.hypot(dx, dz);
    if (p.parked && !p.riding && t === p.parked) {
      // Heading back to the cycle: mount up on arrival.
      if (d < 0.5) { this.mount(p); p.wp++; return; }
    } else if (d < (last ? 0.35 : p.riding ? 1.8 : 1.2)) {
      p.stuck = 0;
      if (last) {
        if (p.settle) { p.settle = false; p.mode = 'loiter'; p.speed = 0; }
        else if (p.role === 'student' || p.role === 'professor') this.arrive(p);
        else { p.mode = 'post'; p.speed = 0; }
      }
      else p.wp++;
      return;
    }
    this.turnTo(p, Math.atan2(-dx, -dz), dt, p.riding ? 4 : 7);
    // Riders ease off into tight turns instead of pivoting on the spot.
    let diff = Math.atan2(-dx, -dz) - p.heading;
    diff = Math.abs(Math.atan2(Math.sin(diff), Math.cos(diff)));
    const want = p.riding ? p.bikePace * hurry * (1 - Math.min(0.75, diff * 0.6)) * (last ? Math.min(1, 0.3 + d / 4) : 1) : p.pace * hurry;
    p.speed += (want - p.speed) * Math.min(1, dt * (p.riding ? 2 : 4));
    const step = Math.min(p.speed * dt, d);
    const nx = p.x - Math.sin(p.heading) * step, nz = p.z - Math.cos(p.heading) * step;
    const [rx, rz] = this.o.collision.resolve(nx, nz, RADIUS);
    const moved = Math.hypot(rx - p.x, rz - p.z);
    p.x = rx; p.z = rz;
    // Snagged on a corner: skip ahead, and after a while just pop to the waypoint.
    p.stuck = step > 0.01 && moved < step * 0.3 ? p.stuck + dt : Math.max(0, p.stuck - dt);
    if (p.stuck > 1.5 && !last) { p.wp++; p.stuck = 0.8; }
    else if (p.stuck > 4) { [p.x, p.z] = t; p.stuck = 0; if (p.parked && t === p.parked) this.mount(p); }
  }

  // ------------------------------------------------------------------ talking
  private say(p: Person, text: string, seconds = 3.5) {
    this.o.onSay?.(() => (p.hidden ? null : _p.set(p.x, 1.95 * p.scale + (this.has.cap[p.i] ? 0.12 : 0), p.z).clone()), text, seconds);
  }

  /** Greet or scold the player when they come close; dodge a speeding cycle. */
  private react(p: Person, dt: number, pl: PeoplePlayer) {
    p.talkCooldown -= dt;
    if (p.talk > 0) {
      p.talk -= dt;
      p.speed *= 0.8;
      this.turnTo(p, Math.atan2(-(pl.x - p.x), -(pl.z - p.z)), dt, 6);
      return;
    }
    if (p.hidden) return;
    const d = Math.hypot(pl.x - p.x, pl.z - p.z);
    if (d < 1.6 && pl.speed > 5.5 && p.talkCooldown <= 0) {
      p.talkCooldown = 8;
      p.talk = 1.2;
      this.say(p, pick(NEAR_MISS_LINES, this.rand), 2.5);
      return;
    }
    const range = p.role === 'student' ? 2.6 : 4;
    if (d < range && pl.speed < 4 && p.talkCooldown <= 0) {
      p.talkCooldown = 25 + this.rand() * 20;
      p.talk = 3;
      const lines = p.role === 'student' ? STUDENT_LINES[this.mood(p)] : STAFF_LINES[p.role];
      this.say(p, pick(lines, this.rand));
    }
  }

  private mood(p: Person): StudentMood {
    const m = PERIODS[p.period]?.mood ?? 'idle';
    if (m === 'class' && p.mode === 'walk') return 'rush';
    return this.rand() < 0.25 ? 'idle' : m;
  }

  /** Overheard chatter: now and then someone hanging around nearby says something. */
  private ambient(dt: number, pl: PeoplePlayer) {
    if ((this.ambientT -= dt) > 0) return;
    this.ambientT = 6 + this.rand() * 6;
    const near = this.people.filter((p) => p.role === 'student' && !p.hidden && p.mode === 'loiter' && p.talk <= 0 && Math.hypot(p.x - pl.x, p.z - pl.z) < 18);
    if (!near.length) return;
    const p = near[Math.floor(this.rand() * near.length)];
    this.say(p, pick(STUDENT_LINES[this.mood(p)], this.rand), 3);
  }

  // ------------------------------------------------------------------ rendering
  private render(p: Person, dt: number) {
    const P = this.parts, i = p.i;
    this.renderBike(p, dt);
    if (p.hidden) { for (const m of Object.values(P)) if (!(BIKE_PARTS as readonly string[]).includes(m.name)) m.setMatrixAt(i, _zero); return; }
    if (p.riding) { this.renderRider(p); return; }
    p.phase += dt * p.speed * 2.2;
    const walk = Math.min(1, p.speed / 1.2);
    const swing = Math.min(1, p.speed / 4) * 0.7, s = Math.sin(p.phase);
    const bob = Math.abs(Math.cos(p.phase)) * 0.04 * Math.min(1, p.speed);
    const t = this.time + p.i * 1.7;
    // Walking: hips roll side to side over the planted foot. Standing: a slow weight shift.
    const roll = s * 0.035 * walk + Math.sin(t * 0.5) * 0.018 * (1 - walk);
    _q.setFromEuler(_pe.set(0, p.heading, roll, 'YXZ'));
    _root.compose(_p.set(p.x, bob, p.z), _q, _s.set(p.scale * p.build, p.scale, p.scale * p.build));
    const idle = 1 - walk;
    const pose = p.talk > 0 ? 2 : p.mode === 'post' ? (p.role === 'guard' ? 4 : 1) : p.idle;
    // Torso twists against the stride; head looks down at a phone, nods while chatting, or glances around.
    _l.makeRotationY(-s * 0.13 * swing);
    P.torso.setMatrixAt(i, _m.multiplyMatrices(_root, _l));
    let pitch = 0, yaw = 0;
    if (pose === 0) pitch = -0.38 * idle;
    else if (pose === 2) { pitch = Math.sin(t * 2.1) * 0.05 * idle; yaw = Math.sin(t * 0.6) * 0.25 * idle; }
    else yaw = Math.sin(t * 0.23) * 0.35 * idle;
    _l.makeRotationFromEuler(_pe.set(pitch, yaw, 0, 'YXZ'));
    _l2.makeTranslation(0, -NECK, 0).premultiply(_l).premultiply(_l3.makeTranslation(0, NECK, 0));
    _m.multiplyMatrices(_root, _l2);
    P.head.setMatrixAt(i, _m); P.hair.setMatrixAt(i, _m);
    P.braid.setMatrixAt(i, this.has.braid[i] ? _m : _zero);
    P.cap.setMatrixAt(i, this.has.cap[i] ? _m : _zero);
    P.bag.setMatrixAt(i, this.has.bag[i] ? _root : _zero);
    const limb = (m: THREE.InstancedMesh, pivot: THREE.Vector3, ax: number, az = 0) => {
      _l.makeRotationFromEuler(_pe.set(ax, 0, az, 'XYZ')).setPosition(pivot);
      m.setMatrixAt(i, _m.multiplyMatrices(_root, _l));
    };
    limb(P.legL, LEG_PIVOT.L, s * swing, 0.02);
    limb(P.legR, LEG_PIVOT.R, -s * swing, -0.02);
    // Arms: walkers swing; standers hold a pose (blended in as they slow down).
    const POSES: [number, number, number, number][] = [
      [1.15, 0.32, 1.05, -0.38],                                   // 0 phone in both hands, at the chest
      [0.06, 0.1, 0.06, -0.1],                                     // 1 hands in pockets
      [0.25, 0.04, 0.55 + Math.sin(t * 2.3) * 0.35, -0.15],        // 2 chatting: one hand talks
      [0.95, 0.62, 0.95, -0.62],                                   // 3 arms folded
      [-0.35, 0.05, -0.35, -0.05],                                 // 4 guard: hands behind the back
    ];
    const [lx, lz, rx, rz] = POSES[pose];
    limb(P.armL, ARM_PIVOT.L, -s * swing * 0.8 * walk + lx * idle, 0.05 + lz * idle);
    limb(P.armR, ARM_PIVOT.R, s * swing * 0.8 * walk + rx * idle, -0.05 + rz * idle);
  }

  /** The cycle: under its rider, on its stand where it was parked, or not drawn at all. */
  private renderBike(p: Person, dt: number) {
    const P = this.parts, i = p.i;
    if (!p.bike || (!p.riding && !p.parked)) { for (const k of BIKE_PARTS) P[k].setMatrixAt(i, _zero); return; }
    if (p.riding) {
      p.spin -= (p.speed / WHEEL_R) * dt;
      p.phase += p.speed * dt * 1.7; // crank
      _q.setFromAxisAngle(_up, p.heading);
      _bike.compose(_p.set(p.x, TYRE, p.z), _q, _s.setScalar(1));
    } else {
      _q.setFromEuler(_e.set(0, p.parkHeading, 0.12)); // resting on its stand
      _bike.compose(_p.set(p.parked![0], TYRE, p.parked![1]), _q, _s.setScalar(1));
    }
    P.bikeFrame.setMatrixAt(i, _bike);
    P.bikeDark.setMatrixAt(i, _bike);
    for (const [k, axle] of [['wheelF', WHEEL_AXLE.F], ['wheelR', WHEEL_AXLE.R]] as const) {
      _l.makeRotationX(p.spin).setPosition(axle);
      P[k].setMatrixAt(i, _m.multiplyMatrices(_bike, _l));
    }
  }

  /** Seated on the cycle (whose matrix renderBike just left in _bike): leaning forward, hands on the bar, pedalling. */
  private renderRider(p: Person) {
    const P = this.parts, i = p.i, hip = LEG_PIVOT.L.y * p.scale;
    // Pivot the lean about the hips, which sit on the saddle.
    _l.makeTranslation(0, 0.98, 0.26);
    _r2.makeRotationX(-0.28);
    _m.makeTranslation(0, -hip, 0).premultiply(_r2).premultiply(_l);
    _root.multiplyMatrices(_bike, _m).multiply(_l.makeScale(p.scale, p.scale, p.scale));
    for (const part of ['torso', 'head', 'hair'] as const) P[part].setMatrixAt(i, _root);
    P.braid.setMatrixAt(i, this.has.braid[i] ? _root : _zero);
    P.bag.setMatrixAt(i, this.has.bag[i] ? _root : _zero);
    P.cap.setMatrixAt(i, this.has.cap[i] ? _root : _zero);
    const limb = (m: THREE.InstancedMesh, pivot: THREE.Vector3, angle: number) => {
      _l.makeRotationX(angle).setPosition(pivot);
      m.setMatrixAt(i, _m.multiplyMatrices(_root, _l));
    };
    // Legs are one rigid piece, so keep them raised toward the pedals: with the -0.28 lean they sit
    // 0.55..1.05 rad from vertical, putting the feet 0.25..0.55 m up (pedal height), never in the ground.
    const pedal = Math.min(1, p.speed) * 0.25, s = Math.sin(p.phase);
    limb(P.legL, LEG_PIVOT.L, 1.08 + s * pedal);
    limb(P.legR, LEG_PIVOT.R, 1.08 - s * pedal);
    limb(P.armL, ARM_PIVOT.L, 1.2);
    limb(P.armR, ARM_PIVOT.R, 1.2);
  }

  /** Visible people, for the full map. */
  *dots(): Generator<PersonDot> {
    for (const p of this.people) if (!p.hidden) yield { x: p.x, z: p.z, role: p.role };
  }

  /** Debug: counts by mode. */
  stats() {
    const out: Record<string, number> = {};
    for (const p of this.people) out[p.mode] = (out[p.mode] ?? 0) + 1;
    const walkers = this.people.filter((p) => p.mode === 'walk');
    const left = walkers.map((p) => p.route.length - p.wp);
    return {
      period: PERIODS[this.period]?.from, t: Math.round(this.time), nodes: this.graph.x.length, ...out,
      stuck: walkers.filter((p) => p.stuck > 0.5).length, avgSpeed: +(walkers.reduce((s, p) => s + p.speed, 0) / (walkers.length || 1)).toFixed(2),
      wpLeft: left.reduce((s, n) => s + n, 0),
    };
  }
}
