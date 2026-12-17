/**
 * Shared building kit for DA-IICT Verse item modules.
 *
 * Every helper writes geometry into a GeoBag keyed by material name. When a module is done it calls
 * bag.toGroup(), which merges everything per material: one draw call per material per item.
 * Coordinates are campus metres: x = east, z = south, y = up.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pointInRing, type Ring, type Vec2 } from '../world/geo';
import { addGroundAO } from '../world/ao';

// ---------------------------------------------------------------- palette & materials
/** DA-IICT palette: beige/cream plaster with darker concrete bands (decided in the spec). */
export const PALETTE = {
  plaster: '#e3d3b2',
  cream: '#f0e6cf',
  band: '#b8a684',
  concrete: '#a59e92',
  glass: '#3e4c58',
  frame: '#5a4a3d',
  brick: '#a8553a',
  metal: '#80868c',
  roof: '#cfc6b4',
  dark: '#2d2925',
  white: '#f7f4ee',
  wood: '#7a5638',
  tank: '#22252a',
  solar: '#23324d',
  grass: '#86b35a',
  paver: '#c9b597',
  asphalt: '#6c6862',
  kerb: '#d8d2c6',
  water: '#4f8fa8',
  stone: '#9b9384',
  accent: '#1f3b5c',
  red: '#b2362b',
  yellow: '#e2b33c',
} as const;
export type MatKey = keyof typeof PALETTE;

const materials = new Map<MatKey, THREE.MeshLambertMaterial>();
/** Shared plain Lambert material for a palette key (for meshes you build outside a GeoBag). */
export function mat(key: MatKey): THREE.MeshLambertMaterial {
  let m = materials.get(key);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color: PALETTE[key] });
    if (key !== 'glass') addGroundAO(m); // contact darkening at wall bases (world/ao.ts)
    else addWindowGlow(m);
    materials.set(key, m);
  }
  return m;
}
/**
 * Windows at night: each window (roughly a 3 m x 3.5 m wall cell) is lit or dark on its own, with warm bulbs or cool
 * tube lights. Fewer stay lit as the night wears on, and every window re-rolls every few minutes. No extra draws.
 */
const windowGlow = { uLitShare: { value: 0.7 }, uGlow: { value: 0 }, uClock: { value: 0 } };
function addWindowGlow(m: THREE.MeshLambertMaterial) {
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, windowGlow);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWinPos;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  vWinPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uLitShare;
uniform float uGlow;
uniform float uClock;
varying vec3 vWinPos;
float winHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  {
    vec3 cell = floor(vWinPos / vec3(3.0, 3.5, 3.0));
    float h = winHash(cell);
    float epoch = floor((uClock + h * 400.0) / 400.0);       // each window re-rolls every ~7 min, at its own time
    float lit = step(winHash(cell + epoch * 7.13), uLitShare);
    vec3 tint = mix(vec3(1.0, 0.78, 0.48), vec3(0.86, 0.93, 1.0), step(0.55, winHash(cell + 3.7))); // bulb vs tube light
    totalEmissiveRadiance = tint * uGlow * (0.06 + 0.94 * lit) * (0.85 + 0.3 * winHash(cell + 1.3));
  }`);
  };
  m.customProgramCacheKey = () => 'windowGlow';
}

/** Windows glow at night. Called by main.ts when day/night changes; `hour` (IST) sets how many are still lit. */
export function setNight(night: number, hour = 21, clock = 0) {
  const g = mat('glass');
  g.emissive.set('#ffffff');
  windowGlow.uGlow.value = night * 0.75;
  // ~75% lit in the evening, tailing off after midnight; a few night owls (and corridor lights) till dawn
  const h = (hour + 24 - 12) % 24; // 0 = noon
  windowGlow.uLitShare.value = h < 11 ? 0.75 : h < 13 ? 0.75 - (h - 11) * 0.2 : h < 17 ? 0.35 - (h - 13) * 0.05 : 0.15;
  windowGlow.uClock.value = clock;
}

// ---------------------------------------------------------------- geometry bag
/** One shared vertex-coloured material for all opaque item geometry campus-wide. */
const solidMat = addGroundAO(new THREE.MeshLambertMaterial({ vertexColors: true }));
/** Keys that get their own (shared) material instead of vertex colours, e.g. glass for the night glow. */
const SEPARATE: MatKey[] = ['glass'];

function clean(g: THREE.BufferGeometry, color?: THREE.Color): THREE.BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g;
  for (const name of Object.keys(ng.attributes)) if (name !== 'position' && name !== 'normal') ng.deleteAttribute(name);
  if (!ng.getAttribute('normal')) ng.computeVertexNormals();
  ng.clearGroups();
  if (color) {
    const n = ng.getAttribute('position').count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = color.r; arr[i * 3 + 1] = color.g; arr[i * 3 + 2] = color.b; }
    ng.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  }
  return ng;
}

/**
 * Collects geometry by palette key. toGroup() bakes palette colours into vertices and merges everything into
 * ONE opaque mesh (+ one glass mesh), so a whole building costs ~2 draw calls regardless of how many parts it has.
 */
export class GeoBag {
  private solid: THREE.BufferGeometry[] = [];
  private separate = new Map<MatKey, THREE.BufferGeometry[]>();
  add(key: MatKey, g: THREE.BufferGeometry) {
    if (SEPARATE.includes(key)) (this.separate.get(key) ?? this.separate.set(key, []).get(key)!).push(clean(g));
    else this.solid.push(clean(g, new THREE.Color(PALETTE[key])));
    return this;
  }
  /** Add with an arbitrary colour (for one-off colours not in the palette). */
  addColor(color: THREE.ColorRepresentation, g: THREE.BufferGeometry) {
    this.solid.push(clean(g, new THREE.Color(color)));
    return this;
  }
  toGroup(name = 'item', opts: { castShadow?: boolean; receiveShadow?: boolean } = {}): THREE.Group {
    const group = new THREE.Group();
    group.name = name;
    const make = (list: THREE.BufferGeometry[], m: THREE.Material, suffix: string) => {
      if (!list.length) return;
      const mesh = new THREE.Mesh(mergeGeometries(list), m);
      mesh.name = `${name}:${suffix}`;
      mesh.castShadow = opts.castShadow ?? true;
      mesh.receiveShadow = opts.receiveShadow ?? true;
      group.add(mesh);
    };
    make(this.solid, solidMat, 'solid');
    for (const [key, list] of this.separate) make(list, mat(key), key);
    return group;
  }
}

// ---------------------------------------------------------------- primitives
/** Shape in XY with y = -z so rotateX(-PI/2) lays it on the ground and extrudes upward. */
export function toShape(ring: Ring, holes: Ring[] = []): THREE.Shape {
  const s = new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(x, -z)));
  for (const h of holes) s.holes.push(new THREE.Path(h.map(([x, z]) => new THREE.Vector2(x, -z))));
  return s;
}

/** Vertical prism from a footprint, between y0 and y0 + height. */
export function prism(ring: Ring, holes: Ring[], y0: number, height: number): THREE.BufferGeometry {
  return new THREE.ExtrudeGeometry(toShape(ring, holes), { depth: height, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y0, 0);
}

/** Flat horizontal polygon at height y (for lawns, water surfaces, slabs seen from above). */
export function flat(ring: Ring, holes: Ring[], y: number): THREE.BufferGeometry {
  return new THREE.ShapeGeometry(toShape(ring, holes)).rotateX(-Math.PI / 2).translate(0, y, 0);
}

/** Box centred at (x, y, z), width along local x, rotated by rotY around Y. */
export function box(w: number, h: number, d: number, x: number, y: number, z: number, rotY = 0): THREE.BufferGeometry {
  return new THREE.BoxGeometry(w, h, d).rotateY(rotY).translate(x, y, z);
}

export function cylinder(rTop: number, rBottom: number, h: number, x: number, y: number, z: number, seg = 10): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(rTop, rBottom, h, seg).translate(x, y, z);
}

/** rotY that aligns a box's local x axis with the direction a→b. */
export function yawAlong(a: Vec2, b: Vec2) {
  return -Math.atan2(b[1] - a[1], b[0] - a[0]);
}

// ---------------------------------------------------------------- footprint edges
export interface Edge {
  a: Vec2; b: Vec2;
  len: number;
  /** Unit direction a→b. */
  dir: Vec2;
  /** Unit outward normal (points away from the building). */
  normal: Vec2;
  rotY: number;
  mid: Vec2;
}

/** Edges of a footprint ring with outward normals. Skips edges shorter than minLen. */
export function edges(ring: Ring, minLen = 0): Edge[] {
  const out: Edge[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
    if (len < Math.max(minLen, 1e-3)) continue;
    const dir: Vec2 = [dx / len, dz / len];
    let normal: Vec2 = [dz / len, -dx / len];
    const mid: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (pointInRing(mid[0] + normal[0] * 0.2, mid[1] + normal[1] * 0.2, ring)) normal = [-normal[0], -normal[1]];
    out.push({ a, b, len, dir, normal, rotY: yawAlong(a, b), mid });
  }
  return out;
}

/** Point along an edge at distance t from a, pushed out by `out` metres. */
export function onEdge(e: Edge, t: number, out = 0): Vec2 {
  return [e.a[0] + e.dir[0] * t + e.normal[0] * out, e.a[1] + e.dir[1] * t + e.normal[1] * out];
}

/** Inset (or outset with negative d) a ring by moving each vertex along its averaged edge normals. Good for parapets/plinths on simple shapes. */
export function offsetRing(ring: Ring, d: number): Ring {
  const es = edges(ring);
  if (es.length !== ring.length) return ring;
  return ring.map((p, i) => {
    const e1 = es[(i - 1 + es.length) % es.length], e2 = es[i];
    let nx = e1.normal[0] + e2.normal[0], nz = e1.normal[1] + e2.normal[1];
    const l = Math.hypot(nx, nz) || 1;
    nx /= l; nz /= l;
    const cos = Math.max(0.35, nx * e2.normal[0] + nz * e2.normal[1]);
    return [p[0] - (nx * d) / cos, p[1] - (nz * d) / cos] as Vec2;
  });
}

// ---------------------------------------------------------------- building parts
export interface WindowOpts {
  floors: number;
  floorH?: number;      // default 3.5
  y0?: number;          // ground floor base, default 0
  spacing?: number;     // centre-to-centre, default 3
  w?: number;           // window width, default 1.4
  h?: number;           // window height, default 1.5
  sill?: number;        // sill height above floor, default 0.9
  margin?: number;      // keep clear of corners, default 1.2
  chajja?: number;      // sunshade depth above each window (0 = none), default 0.5
  skipFloors?: number[];// e.g. [0] for a ground floor with no windows
}

/** Rows of windows along one edge: glass + sill + optional chajja, all slightly proud of the wall. */
export function windowRow(bag: GeoBag, e: Edge, o: WindowOpts) {
  const floorH = o.floorH ?? 3.5, y0 = o.y0 ?? 0, spacing = o.spacing ?? 3, w = o.w ?? 1.4, h = o.h ?? 1.5;
  const sill = o.sill ?? 0.9, margin = o.margin ?? 1.2, chajja = o.chajja ?? 0.5;
  const usable = e.len - margin * 2;
  if (usable < w) return;
  const n = Math.max(1, Math.floor(usable / spacing) + 1);
  const step = n > 1 ? usable / (n - 1) : 0;
  for (let f = 0; f < o.floors; f++) {
    if (o.skipFloors?.includes(f)) continue;
    const base = y0 + f * floorH + sill;
    for (let i = 0; i < n; i++) {
      const t = n > 1 ? margin + i * step : e.len / 2;
      const [x, z] = onEdge(e, t, 0.03);
      bag.add('glass', box(w, h, 0.08, x, base + h / 2, z, e.rotY));
      const [sx, sz] = onEdge(e, t, 0.08);
      bag.add('frame', box(w + 0.2, 0.08, 0.18, sx, base - 0.04, sz, e.rotY));
      if (chajja > 0) {
        const [cx, cz] = onEdge(e, t, chajja / 2);
        bag.add('band', box(w + 0.5, 0.1, chajja, cx, base + h + 0.25, cz, e.rotY));
      }
    }
  }
}

/** Horizontal band (floor slab edge / chajja strip) running the whole length of an edge. */
export function bandAlong(bag: GeoBag, e: Edge, y: number, depth = 0.25, thick = 0.2, key: MatKey = 'band') {
  const [x, z] = onEdge(e, e.len / 2, depth / 2);
  bag.add(key, box(e.len + depth, thick, depth, x, y, z, e.rotY));
}

/** Parapet wall around the roof edge of a footprint. */
export function parapet(bag: GeoBag, ring: Ring, top: number, h = 0.9, thick = 0.2, key: MatKey = 'band') {
  for (const e of edges(ring)) {
    const [x, z] = onEdge(e, e.len / 2, -thick / 2);
    bag.add(key, box(e.len, h, thick, x, top + h / 2, z, e.rotY));
  }
}

/** Columns along an edge, `out` metres in front of the wall (verandas, porches). */
export function columnRow(bag: GeoBag, e: Edge, o: { out: number; spacing: number; h: number; size?: number; y0?: number; key?: MatKey; margin?: number }) {
  const size = o.size ?? 0.35, margin = o.margin ?? 0.5, y0 = o.y0 ?? 0;
  const n = Math.max(2, Math.floor((e.len - margin * 2) / o.spacing) + 1);
  const step = (e.len - margin * 2) / (n - 1);
  for (let i = 0; i < n; i++) {
    const [x, z] = onEdge(e, margin + i * step, o.out);
    bag.add(o.key ?? 'concrete', box(size, o.h, size, x, y0 + o.h / 2, z, e.rotY));
  }
}

/** Door: dark opening with a frame, set into the wall at distance t along edge e. */
export function door(bag: GeoBag, e: Edge, t: number, w = 1.8, h = 2.4) {
  const [x, z] = onEdge(e, t, 0.04);
  bag.add('dark', box(w, h, 0.1, x, h / 2, z, e.rotY));
  const [fx, fz] = onEdge(e, t, 0.08);
  bag.add('frame', box(w + 0.3, 0.2, 0.16, fx, h + 0.1, fz, e.rotY));
}

/**
 * Flight of steps. (x, z) is the middle of the bottom step's front edge; `up` is the unit direction
 * you walk to climb (e.g. -edge.normal to climb towards a building's door).
 */
export function stairs(bag: GeoBag, o: { x: number; z: number; up: Vec2; width: number; steps: number; rise?: number; run?: number; key?: MatKey }) {
  const rise = o.rise ?? 0.15, run = o.run ?? 0.3;
  const rotY = yawAlong([0, 0], [-o.up[1], o.up[0]]); // box width runs across the stairs
  for (let i = 0; i < o.steps; i++) {
    const h = rise * (i + 1);
    const c = run * (i + 0.5);
    bag.add(o.key ?? 'concrete', box(o.width, h, run, o.x + o.up[0] * c, h / 2, o.z + o.up[1] * c, rotY));
  }
}

/** Sloped ramp as a wedge. (x, z) is the low end's middle; climbs `rise` over `length` in direction `up`. */
export function ramp(bag: GeoBag, o: { x: number; z: number; up: Vec2; width: number; length: number; rise: number; key?: MatKey }) {
  const [ux, uz] = o.up, px = -uz, pz = ux; // across
  const w = o.width / 2, L = o.length, r = o.rise;
  const P = (s: number, t: number, y: number) => [o.x + px * s + ux * t, y, o.z + pz * s + uz * t];
  const a = P(-w, 0, 0), b = P(w, 0, 0), c = P(w, L, r), d = P(-w, L, r), e = P(w, L, 0), f = P(-w, L, 0);
  const tri = (...p: number[][]) => p.flat();
  const v = [
    ...tri(a, b, c), ...tri(a, c, d), // slope
    ...tri(f, d, c), ...tri(f, c, e), // back
    ...tri(a, d, f), ...tri(b, e, c), // sides
  ];
  // Orient every face away from the wedge's centre so it renders front-side.
  const cx = o.x + ux * L * 0.66, cy = r * 0.33, cz = o.z + uz * L * 0.66;
  for (let i = 0; i < v.length; i += 9) {
    const e1 = [v[i + 3] - v[i], v[i + 4] - v[i + 1], v[i + 5] - v[i + 2]];
    const e2 = [v[i + 6] - v[i], v[i + 7] - v[i + 1], v[i + 8] - v[i + 2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const m = [(v[i] + v[i + 3] + v[i + 6]) / 3 - cx, (v[i + 1] + v[i + 4] + v[i + 7]) / 3 - cy, (v[i + 2] + v[i + 5] + v[i + 8]) / 3 - cz];
    if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0) for (let k = 0; k < 3; k++) [v[i + 3 + k], v[i + 6 + k]] = [v[i + 6 + k], v[i + 3 + k]];
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  bag.add(o.key ?? 'concrete', g);
}

/** Black Sintex-style rooftop water tank (very Indian roofline). */
export function waterTank(bag: GeoBag, x: number, y: number, z: number, r = 0.8, h = 1.4) {
  bag.add('tank', cylinder(r, r, h, x, y + h / 2 + 0.3, z, 12));
  bag.add('concrete', box(r * 2.2, 0.3, r * 2.2, x, y + 0.15, z));
}

/** Stair/lift tower ("mumty") sticking out of the roof. */
export function stairTower(bag: GeoBag, x: number, z: number, roofY: number, w = 3.5, d = 4, h = 3, rotY = 0) {
  bag.add('plaster', box(w, h, d, x, roofY + h / 2, z, rotY));
  bag.add('band', box(w + 0.3, 0.2, d + 0.3, x, roofY + h + 0.1, z, rotY));
}

/** Tilted solar panel array (rows of panels on a frame). */
export function solarArray(bag: GeoBag, x: number, y: number, z: number, w: number, d: number, rotY = 0, tilt = 0.35) {
  const rows = Math.max(1, Math.floor(d / 2.2));
  for (let i = 0; i < rows; i++) {
    const oz = -d / 2 + 1.1 + i * 2.2;
    const g = new THREE.BoxGeometry(w, 0.06, 1.8).rotateX(-tilt).translate(0, 0.9, oz).rotateY(rotY).translate(x, y, z);
    bag.add('solar', g);
    bag.add('metal', box(w, 0.6, 0.06, x + Math.sin(rotY) * oz, y + 0.3, z + Math.cos(rotY) * oz, rotY));
  }
}

// ---------------------------------------------------------------- signs & logos (separate meshes, each its own draw call; use sparingly)
/** Name board with text rendered to a CanvasTexture. Returns a Mesh; position/rotate it yourself. */
export function signBoard(text: string, o: { w?: number; h?: number; bg?: string; fg?: string; font?: string; sub?: string } = {}): THREE.Mesh {
  const w = o.w ?? 4, h = o.h ?? 0.8;
  const c = document.createElement('canvas');
  const px = 128;
  c.width = Math.round(w * px); c.height = Math.round(h * px);
  const g = c.getContext('2d')!;
  g.fillStyle = o.bg ?? PALETTE.accent;
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = o.fg ?? '#ffffff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const size = o.sub ? c.height * 0.42 : c.height * 0.55;
  g.font = o.font ?? `700 ${size}px "DM Sans", system-ui, sans-serif`;
  g.fillText(text, c.width / 2, o.sub ? c.height * 0.38 : c.height / 2, c.width * 0.94);
  if (o.sub) {
    g.font = `500 ${c.height * 0.24}px "DM Sans", system-ui, sans-serif`;
    g.fillText(o.sub, c.width / 2, c.height * 0.76, c.width * 0.94);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: tex }));
  mesh.name = `sign:${text}`;
  return mesh;
}

/** Logo plate from an image URL under /public (e.g. '/textures/logos/daiict.png'). Transparent PNGs supported. */
export function logoPlate(url: string, w: number, h: number): THREE.Mesh {
  const tex = new THREE.TextureLoader().load(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: tex, transparent: true, alphaTest: 0.05 }));
  mesh.name = `logo:${url}`;
  return mesh;
}

/** Place a plane mesh flat against an edge, facing outward, centred at distance t, bottom at y. */
export function mountOnEdge(mesh: THREE.Mesh, e: Edge, t: number, y: number, out = 0.06) {
  const [x, z] = onEdge(e, t, out);
  const h = (mesh.geometry as THREE.PlaneGeometry).parameters?.height ?? 1;
  mesh.position.set(x, y + h / 2, z);
  mesh.rotation.y = Math.atan2(e.normal[0], e.normal[1]);
  return mesh;
}

/** Triangle count of everything under an object (for budget checks). */
export function triangles(obj: THREE.Object3D): number {
  let n = 0;
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const g = m.geometry;
    const count = g.index ? g.index.count : g.getAttribute('position').count;
    n += (count / 3) * ((m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh).count : 1);
  });
  return Math.round(n);
}
