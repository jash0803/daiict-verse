import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { distToPolyline, mulberry32, pointInRing, type Ring, type Vec2 } from './geo';
import type { Campus } from './types';

/**
 * Lived-in clutter (refs: refs/features/realism-trees/web/gallery-12, -19): shrub beds hugging building walls and
 * lining walkways, plus rocks in the scrub. Instanced: 2 draw calls. Shrubs along walls get a small collider so you
 * can't walk through them; scattered rocks are too small to bother.
 */
const _v = new THREE.Vector3();

function lumpy(rnd: () => number, r: number, x: number, y: number, z: number, sy: number) {
  const g = new THREE.IcosahedronGeometry(r, 0);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const push = new Map<string, number>();
  for (let i = 0; i < p.count; i++) {
    _v.fromBufferAttribute(p, i);
    const key = `${_v.x.toFixed(3)},${_v.y.toFixed(3)},${_v.z.toFixed(3)}`;
    let k = push.get(key);
    if (k === undefined) { k = 0.8 + rnd() * 0.4; push.set(key, k); }
    p.setXYZ(i, _v.x * k, Math.max(_v.y * k * sy, -0.05), _v.z * k);
  }
  return g.translate(x, y, z);
}

/** Vertex colours: darker at the bottom and inside, lighter on top; with per-face jitter. */
function shade(g: THREE.BufferGeometry, base: string, rnd: () => number, dark = 0.55) {
  const ng = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(ng.attributes)) if (k !== 'position') ng.deleteAttribute(k);
  ng.computeVertexNormals();
  ng.computeBoundingBox();
  const { min, max } = ng.boundingBox!;
  const p = ng.getAttribute('position'), n = p.count, arr = new Float32Array(n * 3);
  const c = new THREE.Color(), hsl = { h: 0, s: 0, l: 0 };
  for (let t = 0; t < n; t += 3) {
    const y = (p.getY(t) + p.getY(t + 1) + p.getY(t + 2)) / 3;
    const h = (y - min.y) / Math.max(0.01, max.y - min.y);
    c.set(base).getHSL(hsl);
    c.setHSL(hsl.h + (rnd() - 0.5) * 0.03, hsl.s, hsl.l * (dark + (1 - dark + 0.2) * h) * (0.9 + rnd() * 0.2));
    for (let k = 0; k < 3; k++) { arr[(t + k) * 3] = c.r; arr[(t + k) * 3 + 1] = c.g; arr[(t + k) * 3 + 2] = c.b; }
  }
  ng.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return ng;
}

export interface ClutterOptions {
  campus: Campus;
  /** Building footprints and module colliders: shrubs go just outside these, never inside. */
  solids: Ring[];
  doors: Vec2[];
  groundAt: (x: number, z: number) => number;
}

export function buildClutter(o: ClutterOptions): { group: THREE.Group; colliders: Ring[] } {
  const rnd = mulberry32(4242);
  const { campus } = o;
  const group = new THREE.Group();
  group.name = 'clutter';
  const colliders: Ring[] = [];

  const onPath = (x: number, z: number, pad: number) => campus.paths.some((p) => distToPolyline(x, z, p.points) < p.width / 2 + pad);
  const blocked = (x: number, z: number, pad: number) =>
    !pointInRing(x, z, campus.boundary) ||
    o.solids.some((s) => pointInRing(x, z, s)) ||
    onPath(x, z, pad) ||
    o.doors.some(([dx, dz]) => Math.hypot(dx - x, dz - z) < 4.5) ||
    campus.areas.some((a) => (a.kind === 'pitch' || a.kind === 'water' || a.kind === 'parking') && pointInRing(x, z, a.ring));

  // ---- shrubs: beds along building walls, with gaps; some along footways
  const shrubSpots: { x: number; z: number; s: number; rot: number }[] = [];
  for (const b of campus.buildings) {
    if (b.kind === 'roof' || !b.name) continue;
    const ring = b.footprint;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], c = ring[(i + 1) % ring.length];
      const dx = c[0] - a[0], dz = c[1] - a[1], len = Math.hypot(dx, dz);
      if (len < 4) continue;
      let nx = dz / len, nz = -dx / len;
      const mx = (a[0] + c[0]) / 2, mz = (a[1] + c[1]) / 2;
      if (pointInRing(mx + nx * 0.3, mz + nz * 0.3, ring)) { nx = -nx; nz = -nz; }
      if (rnd() < 0.35) continue; // not every wall has a bed
      const start = 1 + rnd() * 2, stop = len - 1 - rnd() * 2;
      for (let t = start; t < stop; t += 1.1 + rnd() * 0.5) {
        if (rnd() < 0.12) { t += 2 + rnd() * 3; continue; } // gaps in the bed
        const off = 1.0 + rnd() * 0.5;
        const x = a[0] + (dx / len) * t + nx * off, z = a[1] + (dz / len) * t + nz * off;
        if (blocked(x, z, 0.6)) continue;
        shrubSpots.push({ x, z, s: 0.75 + rnd() * 0.5, rot: rnd() * Math.PI * 2 });
      }
    }
  }
  for (const p of campus.paths) {
    if (p.kind !== 'footway') continue;
    for (let i = 1; i < p.points.length; i++) {
      const [ax, az] = p.points[i - 1], [bx, bz] = p.points[i];
      const len = Math.hypot(bx - ax, bz - az);
      for (let t = 2; t < len; t += 2.5 + rnd() * 6) {
        if (rnd() < 0.55) continue;
        const side = rnd() < 0.5 ? -1 : 1, off = p.width / 2 + 0.9 + rnd() * 0.6;
        const x = ax + ((bx - ax) * t) / len + (-(bz - az) / len) * off * side;
        const z = az + ((bz - az) * t) / len + ((bx - ax) / len) * off * side;
        if (blocked(x, z, 0.5)) continue;
        // a little cluster of 1–3
        const k = 1 + Math.floor(rnd() * 3);
        for (let j = 0; j < k; j++) shrubSpots.push({ x: x + (rnd() - 0.5) * 1.2, z: z + (rnd() - 0.5) * 1.2, s: 0.6 + rnd() * 0.5, rot: rnd() * 6.3 });
      }
    }
  }

  const shrubGeo = shade(mergeGeometries([
    lumpy(rnd, 0.7, 0, 0.45, 0, 0.8), lumpy(rnd, 0.5, 0.5, 0.35, 0.15, 0.8), lumpy(rnd, 0.5, -0.45, 0.32, -0.1, 0.8),
  ].map((g) => g.toNonIndexed())), '#3f6f2c', rnd, 0.45);
  const shrubs = new THREE.InstancedMesh(shrubGeo, new THREE.MeshLambertMaterial({ vertexColors: true }), Math.max(1, shrubSpots.length));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const tint = new THREE.Color();
  shrubSpots.forEach((s, i) => {
    q.setFromAxisAngle(up, s.rot);
    m.compose(pos.set(s.x, o.groundAt(s.x, s.z), s.z), q, sc.set(s.s, s.s * (0.8 + rnd() * 0.4), s.s));
    shrubs.setMatrixAt(i, m);
    // a few flowering ones (bougainvillea magenta, yellow allamanda) among the green
    const f = rnd();
    if (f < 0.06) shrubs.setColorAt(i, tint.set('#d65aa0'));
    else if (f < 0.09) shrubs.setColorAt(i, tint.set('#e8d070'));
    else { const l = 0.85 + rnd() * 0.3; shrubs.setColorAt(i, tint.setRGB(l, l, l * 0.92)); }
    const r = 0.55 * s.s;
    colliders.push([[s.x - r, s.z - r], [s.x + r, s.z - r], [s.x + r, s.z + r], [s.x - r, s.z + r]]);
  });
  shrubs.count = shrubSpots.length;
  shrubs.castShadow = shrubs.receiveShadow = true;
  shrubs.name = 'clutter:shrubs';
  shrubs.computeBoundingSphere();
  group.add(shrubs);

  // ---- rocks: scattered in the wood scrub and at lawn edges
  const rockSpots: { x: number; z: number; s: number }[] = [];
  for (const a of campus.areas) {
    if (a.kind !== 'wood') continue;
    const xs = a.ring.map((p) => p[0]), zs = a.ring.map((p) => p[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs);
    const n = Math.floor(((maxX - minX) * (maxZ - minZ)) / 140);
    for (let i = 0; i < n; i++) {
      const x = minX + rnd() * (maxX - minX), z = minZ + rnd() * (maxZ - minZ);
      if (!pointInRing(x, z, a.ring) || blocked(x, z, 0.4)) continue;
      rockSpots.push({ x, z, s: 0.25 + rnd() * rnd() * 0.7 });
    }
  }
  const rockGeo = shade(lumpy(rnd, 1, 0, 0.15, 0, 0.55).toNonIndexed(), '#8d7d6a', rnd, 0.6);
  const rocks = new THREE.InstancedMesh(rockGeo, new THREE.MeshLambertMaterial({ vertexColors: true }), Math.max(1, rockSpots.length));
  rockSpots.forEach((r, i) => {
    q.setFromAxisAngle(up, rnd() * 6.3);
    m.compose(pos.set(r.x, o.groundAt(r.x, r.z) - 0.05, r.z), q, sc.set(r.s * (0.8 + rnd() * 0.5), r.s, r.s * (0.8 + rnd() * 0.5)));
    rocks.setMatrixAt(i, m);
  });
  rocks.count = rockSpots.length;
  rocks.castShadow = rocks.receiveShadow = true;
  rocks.name = 'clutter:rocks';
  rocks.computeBoundingSphere();
  group.add(rocks);

  return { group, colliders };
}
