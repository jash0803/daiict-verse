import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { distToPolyline, mulberry32, pointInRing, ringBounds, type Ring } from './geo';
import type { Campus } from './types';

/**
 * Campus trees: a species mix from the photo refs (refs/features/realism-trees).
 * - umbrella: gulmohar / rain tree. Forking dark trunk, wide flat canopy that arches over roads and paths.
 * - neem: round dense dark crown on a short trunk. Gardens and avenues.
 * - polyalthia: "ashoka" column, tall, narrow, drooping tiers. Avenues and building edges.
 * - babul: spindly scrub tree with a thin flat crown. The wild wood patches.
 * - palm: Livistona fan palm, waist-to-head height. Gardens and beside buildings.
 *
 * Each species is ONE InstancedMesh: trunk and leaves share a vertex-coloured geometry (leaves are lighter on top,
 * darker underneath), and the per-instance colour is a near-white tint for variety. Leaves sway in the wind in the
 * vertex shader (more in rain/storm). Every instance carries a global tree id in `userData.treeIds`, so the Quality
 * tier thins exactly the same trees in every species mesh and in the blob-shadow mesh.
 */
export type Species = 'umbrella' | 'neem' | 'polyalthia' | 'babul' | 'palm';
export interface TreeSpot { x: number; z: number; s: number }
interface Placed extends TreeSpot { sp: Species; id: number }

/** Blob-shadow radius per unit scale. */
const SHADE_R: Record<Species, number> = { umbrella: 4.4, neem: 3.1, polyalthia: 1.7, babul: 2.4, palm: 1.3 };
/** Trees animals can climb / hide in (palms and columns are too short or too dense). */
const CLIMBABLE: Species[] = ['umbrella', 'neem', 'babul'];

// ------------------------------------------------------------------ geometry helpers
const TRUNK = new THREE.Color('#4a3527');
const _v = new THREE.Vector3();

/** Non-indexed, flat-shaded, with every vertex coloured `c`. */
function paint(g: THREE.BufferGeometry, c: THREE.Color): THREE.BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(ng.attributes)) if (k !== 'position') ng.deleteAttribute(k);
  ng.computeVertexNormals();
  const n = ng.getAttribute('position').count, arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  ng.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return ng;
}

/** Lumpy leaf blob: an icosahedron with its corners pushed in/out (same push for shared corners, so no cracks). */
function blob(rnd: () => number, r: number, x: number, y: number, z: number, sy = 1, detail = 0): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(r, detail);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const push = new Map<string, number>();
  for (let i = 0; i < p.count; i++) {
    _v.fromBufferAttribute(p, i);
    const key = `${_v.x.toFixed(3)},${_v.y.toFixed(3)},${_v.z.toFixed(3)}`;
    let k = push.get(key);
    if (k === undefined) { k = 0.78 + rnd() * 0.42; push.set(key, k); }
    p.setXYZ(i, _v.x * k, _v.y * k * sy, _v.z * k);
  }
  return g.translate(x, y, z);
}

function limb(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r0: number, r1: number): THREE.BufferGeometry {
  const a = new THREE.Vector3(x0, y0, z0), b = new THREE.Vector3(x1, y1, z1);
  const len = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(r1, r0, len, 6, 1, true).translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
  return g.translate(x0, y0, z0);
}

/** Leaves: lighter on top (sky light), darker underneath and inside (self-shadow). */
function leaves(geos: THREE.BufferGeometry[], base: string, rnd: () => number): THREE.BufferGeometry {
  const g = mergeGeometries(geos.map((x) => paint(x, new THREE.Color(base))));
  g.computeBoundingBox();
  const { min, max } = g.boundingBox!;
  const p = g.getAttribute('position'), c = g.getAttribute('color') as THREE.BufferAttribute;
  const col = new THREE.Color(base), hsl = { h: 0, s: 0, l: 0 };
  for (let tri = 0; tri < p.count; tri += 3) {
    let y = 0;
    for (let k = 0; k < 3; k++) y += p.getY(tri + k);
    const t = (y / 3 - min.y) / Math.max(0.01, max.y - min.y);
    col.set(base).getHSL(hsl);
    // per-face jitter in hue/lightness gives a leafy dapple; height drives the light
    col.setHSL(hsl.h + (rnd() - 0.5) * 0.025, hsl.s * (0.9 + rnd() * 0.2), hsl.l * (0.62 + 0.55 * t) * (0.92 + rnd() * 0.16));
    for (let k = 0; k < 3; k++) c.setXYZ(tri + k, col.r, col.g, col.b);
  }
  return g;
}

function bark(geos: THREE.BufferGeometry[], color = TRUNK): THREE.BufferGeometry {
  return mergeGeometries(geos.map((x) => paint(x, color)));
}

// ------------------------------------------------------------------ species models (1 unit = 1 m at scale 1)
function umbrellaGeo(rnd: () => number) {
  const wood = [limb(0, 0, 0, 0.25, 3.1, 0.1, 0.32, 0.22)];
  const arms = 2; // the rest hide inside the canopy anyway
  for (let i = 0; i < arms; i++) {
    const a = (i / arms) * Math.PI * 2 + rnd();
    wood.push(limb(0.25, 2.9, 0.1, Math.cos(a) * 2.1, 4.6, Math.sin(a) * 2.1, 0.17, 0.08));
  }
  const crown: THREE.BufferGeometry[] = [blob(rnd, 2.3, 0.2, 5.4, 0, 0.5)];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + rnd() * 0.6, d = 2.4 + rnd() * 1.0;
    crown.push(blob(rnd, 2.0 + rnd() * 0.5, Math.cos(a) * d, 4.8 + rnd() * 0.7, Math.sin(a) * d, 0.46));
  }
  return mergeGeometries([bark(wood), leaves(crown, '#5f8c36', rnd)]);
}

function neemGeo(rnd: () => number) {
  const wood = [limb(0, 0, 0, 0.1, 2.6, 0, 0.27, 0.18)];
  const crown: THREE.BufferGeometry[] = [blob(rnd, 2.0, 0, 4.2, 0, 0.85)];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + rnd() * 0.6, d = 1.35 + rnd() * 0.4;
    crown.push(blob(rnd, 1.25 + rnd() * 0.4, Math.cos(a) * d, 3.5 + rnd() * 1.1, Math.sin(a) * d, 0.8));
  }
  return mergeGeometries([bark(wood), leaves(crown, '#4b7a31', rnd)]);
}

function polyalthiaGeo(rnd: () => number) {
  const wood = [limb(0, 0, 0, 0, 1.2, 0, 0.16, 0.12)];
  const tiers: THREE.BufferGeometry[] = [];
  const n = 6;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const r = 1.35 * (1 - t * 0.78), h = 2.2 - t * 0.6;
    const cone = new THREE.ConeGeometry(r, h, 7, 1, false, rnd() * 6).translate((rnd() - 0.5) * 0.1, 0.9 + i * 1.25 + h / 2, (rnd() - 0.5) * 0.1);
    tiers.push(cone);
  }
  return mergeGeometries([bark(wood), leaves(tiers, '#2f5b28', rnd)]);
}

function babulGeo(rnd: () => number) {
  const wood = [limb(0, 0, 0, 0.5, 2.6, 0.2, 0.13, 0.07), limb(0, 0, 0, -0.6, 2.4, -0.3, 0.11, 0.06), limb(0.3, 1.6, 0.1, 1.2, 2.5, 0.7, 0.06, 0.04)];
  const crown = [blob(rnd, 1.3, 0.6, 2.9, 0.3, 0.38), blob(rnd, 1.1, -0.7, 2.7, -0.4, 0.38), blob(rnd, 0.9, 1.3, 2.7, 0.9, 0.4)];
  return mergeGeometries([bark(wood, new THREE.Color('#3b3029')), leaves(crown, '#7b8a46', rnd)]);
}

function palmGeo(rnd: () => number) {
  const wood = [limb(0, 0, 0, 0.05, 1.1, 0, 0.17, 0.14)];
  const fans: THREE.BufferGeometry[] = [];
  const n = 9;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd() * 0.4;
    const tilt = 0.35 + rnd() * 0.6; // how far the fan leans out from upright
    const fan = new THREE.CircleGeometry(1.0 + rnd() * 0.25, 7, Math.PI / 2 - 0.85, 1.7); // a fan facing +z, opening up
    fan.rotateX(-tilt).rotateY(a).translate(0.05, 1.05, 0);
    fans.push(fan);
  }
  return mergeGeometries([bark(wood, new THREE.Color('#5a4a3a')), leaves(fans, '#4f8c3a', rnd)]);
}

const MODELS: Record<Species, (rnd: () => number) => THREE.BufferGeometry> = {
  umbrella: umbrellaGeo, neem: neemGeo, polyalthia: polyalthiaGeo, babul: babulGeo, palm: palmGeo,
};

// ------------------------------------------------------------------ wind
const wind = { uTime: { value: 0 }, uWind: { value: 1 } };
/** Call every frame. `strength` 1 = a normal breeze; rain ~1.8, storm ~3. */
export function updateTreeWind(time: number, strength = 1) {
  wind.uTime.value = time;
  wind.uWind.value += (strength - wind.uWind.value) * 0.02;
}

function windMaterial(doubleSide: boolean) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: doubleSide ? THREE.DoubleSide : THREE.FrontSide });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, wind);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uWind;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  #ifdef USE_INSTANCING
  {
    vec2 at = instanceMatrix[3].xz;
    float ph = at.x * 0.13 + at.y * 0.17;
    float bend = max(0.0, position.y - 1.6) * 0.022 * uWind;
    float gust = 0.6 + 0.4 * sin(uTime * 0.31 + at.x * 0.01);
    transformed.x += (sin(uTime * 1.3 + ph) + 0.35 * sin(uTime * 3.1 + ph * 2.3)) * bend * gust;
    transformed.z += (cos(uTime * 1.1 + ph * 1.3) + 0.35 * sin(uTime * 2.7 + ph)) * bend * gust * 0.7;
  }
  #endif`);
  };
  m.customProgramCacheKey = () => `treeWind${doubleSide ? 2 : 1}`;
  return m;
}

// ------------------------------------------------------------------ placement
export interface TreesResult { group: THREE.Group; spots: TreeSpot[]; shade: (TreeSpot & { r: number; id: number })[]; count: number }

export function buildTrees(campus: Campus, solids: Ring[]): TreesResult {
  const rand = mulberry32(2001); // DA-IICT founded 2001
  const placed: Placed[] = [];
  const pick = (table: [Species, number][]): Species => {
    let r = rand();
    for (const [sp, w] of table) { if ((r -= w) <= 0) return sp; }
    return table[table.length - 1][0];
  };
  const clear = (x: number, z: number, pad: number) => {
    if (!pointInRing(x, z, campus.boundary)) return false;
    if (campus.gate && distToPolyline(x, z, campus.gate.points) < 20) return false; // keep the gate apron clear
    for (const s of solids) if (pointInRing(x, z, s)) return false;
    for (const p of campus.paths) if (distToPolyline(x, z, p.points) < p.width / 2 + pad) return false;
    for (const a of campus.areas) if ((a.kind === 'pitch' || a.kind === 'water' || a.kind === 'parking') && pointInRing(x, z, a.ring)) return false;
    return true;
  };
  const add = (sp: Species, x: number, z: number, s: number) => placed.push({ sp, x, z, s, id: placed.length });

  // Gardens and the wild wood patches.
  for (const a of campus.areas) {
    if (a.kind !== 'wood' && a.kind !== 'garden') continue;
    const { minX, maxX, minZ, maxZ } = ringBounds(a.ring);
    const area = (maxX - minX) * (maxZ - minZ);
    const wood = a.kind === 'wood';
    const n = Math.floor(area / (wood ? 60 : 150));
    for (let i = 0; i < n; i++) {
      const x = minX + rand() * (maxX - minX), z = minZ + rand() * (maxZ - minZ);
      if (!pointInRing(x, z, a.ring) || !clear(x, z, 1.2)) continue;
      const sp = wood ? pick([['babul', 0.45], ['neem', 0.3], ['umbrella', 0.25]]) : pick([['neem', 0.35], ['umbrella', 0.3], ['palm', 0.2], ['polyalthia', 0.15]]);
      add(sp, x, z, sp === 'palm' ? 0.8 + rand() * 0.6 : 0.75 + rand() * 0.55);
    }
  }

  // Avenues: umbrella trees arch over the roads; footpaths get a mix with ashoka columns.
  for (const p of campus.paths) {
    const road = p.kind === 'tertiary' || p.kind === 'residential';
    if (!road && p.kind !== 'footway' && p.kind !== 'service') continue;
    const every = road ? 13 : 11;
    for (let i = 1; i < p.points.length; i++) {
      const [ax, az] = p.points[i - 1], [bx, bz] = p.points[i];
      const len = Math.hypot(bx - ax, bz - az);
      for (let t = 6; t < len; t += every) {
        const side = rand() < 0.5 ? -1 : 1;
        const sp = road ? pick([['umbrella', 0.7], ['neem', 0.2], ['polyalthia', 0.1]]) : pick([['umbrella', 0.4], ['neem', 0.3], ['polyalthia', 0.3]]);
        const off = p.width / 2 + (sp === 'polyalthia' ? 1.6 : road ? 3.2 : 2.4);
        const x = ax + ((bx - ax) * t) / len + (-(bz - az) / len) * off * side;
        const z = az + ((bz - az) * t) / len + ((bx - ax) / len) * off * side;
        if (rand() < (road ? 0.75 : 0.6) && clear(x, z, 1)) add(sp, x, z, 0.8 + rand() * 0.45);
      }
    }
  }

  // Fan palms and ashoka columns planted beside buildings (as in the refs: palms by entrances and walkways).
  for (const b of campus.buildings) {
    if (!b.name) continue;
    const ring = b.footprint, n = ring.length;
    for (let k = 0; k < 3; k++) {
      const i = Math.floor(rand() * n), j = (i + 1) % n;
      const t = 0.2 + rand() * 0.6;
      const mx = ring[i][0] + (ring[j][0] - ring[i][0]) * t, mz = ring[i][1] + (ring[j][1] - ring[i][1]) * t;
      const ex = ring[j][0] - ring[i][0], ez = ring[j][1] - ring[i][1], el = Math.hypot(ex, ez) || 1;
      for (const side of [1, -1]) {
        const x = mx + (-ez / el) * 3.2 * side, z = mz + (ex / el) * 3.2 * side;
        if (pointInRing(x, z, ring)) continue;
        if (clear(x, z, 0.8)) { add(rand() < 0.75 ? 'palm' : 'polyalthia', x, z, 0.8 + rand() * 0.5); break; }
      }
    }
  }

  // ---- meshes
  const group = new THREE.Group();
  group.name = 'trees';
  const solidMat = windMaterial(false), palmMat = windMaterial(true);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
  const tint = new THREE.Color();
  // Two variants per species (different random lumps) so neighbours don't look stamped.
  for (const sp of Object.keys(MODELS) as Species[]) {
    const list = placed.filter((p) => p.sp === sp);
    if (!list.length) continue;
    const variants = [MODELS[sp](mulberry32(sp.length * 101)), MODELS[sp](mulberry32(sp.length * 977 + 3))];
    variants.forEach((geo, vi) => {
      const mine = list.filter((_, k) => k % 2 === vi);
      if (!mine.length) return;
      const mesh = new THREE.InstancedMesh(geo, sp === 'palm' ? palmMat : solidMat, mine.length);
      mesh.name = `trees:${sp}${vi}`;
      mine.forEach((t, i) => {
        q.setFromEuler(e.set((rand() - 0.5) * 0.06, rand() * Math.PI * 2, (rand() - 0.5) * 0.06));
        const sy = sp === 'polyalthia' ? 0.85 + rand() * 0.35 : 0.9 + rand() * 0.25;
        m4.compose(v.set(t.x, 0, t.z), q, sc.set(t.s, t.s * sy, t.s));
        mesh.setMatrixAt(i, m4);
        // near-white tint: a little lighter/darker/yellower per tree
        const l = 0.88 + rand() * 0.22;
        mesh.setColorAt(i, tint.setRGB(l * (0.96 + rand() * 0.08), l, l * (0.9 + rand() * 0.1)));
      });
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.treeIds = mine.map((t) => t.id);
      mesh.computeBoundingSphere();
      group.add(mesh);
    });
  }

  return {
    group,
    spots: placed.filter((p) => CLIMBABLE.includes(p.sp)).map(({ x, z, s }) => ({ x, z, s })),
    shade: placed.map((p) => ({ x: p.x, z: p.z, s: p.s, r: SHADE_R[p.sp] * p.s, id: p.id })),
    count: placed.length,
  };
}
