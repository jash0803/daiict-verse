import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { distToPolyline, mulberry32, pointInRing, ringBounds, type Ring, type Vec2 } from './geo';
import type { Building, Campus } from './types';
import { buildItems, type BuiltItems } from '../buildings';

/** Shape in the XY plane where y = -z, so rotateX(-PI/2) lays it on the ground with extrusion going up. */
function toShape(ring: Ring, holes: Ring[] = []): THREE.Shape {
  const shape = new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(x, -z)));
  for (const h of holes) shape.holes.push(new THREE.Path(h.map(([x, z]) => new THREE.Vector2(x, -z))));
  return shape;
}

function flatGeometry(ring: Ring, holes: Ring[], y: number): THREE.BufferGeometry {
  const g = new THREE.ShapeGeometry(toShape(ring, holes));
  g.rotateX(-Math.PI / 2);
  g.translate(0, y, 0);
  return g;
}

function colorize(g: THREE.BufferGeometry, color: THREE.Color): THREE.BufferGeometry {
  const n = g.getAttribute('position').count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c[i * 3] = color.r; c[i * 3 + 1] = color.g; c[i * 3 + 2] = color.b; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

/** Strip UVs / groups so geometries from different generators merge cleanly. */
function clean(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g;
  for (const name of Object.keys(ng.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'color') ng.deleteAttribute(name);
  ng.clearGroups();
  return ng;
}

const PALETTE = {
  academic: new THREE.Color('#e0cfae'),
  hostel: new THREE.Color('#d69a74'),
  women: new THREE.Color('#d9a38a'),
  student: new THREE.Color('#e6c38c'),
  house: new THREE.Color('#efe3cf'),
  utility: new THREE.Color('#b9b2a6'),
  shop: new THREE.Color('#f0d6a0'),
  roof: new THREE.Color('#8f8a82'),
  trim: new THREE.Color('#7a5a46'),
};

function buildingColor(b: Building): THREE.Color {
  const n = b.name.toLowerCase();
  if (/wing|block l|hor men/.test(n)) return PALETTE.hostel;
  if (/women/.test(n)) return PALETTE.women;
  if (/sac|student activity|oat|cafeteria/.test(n)) return PALETTE.student;
  if (/residence/.test(n) || b.kind === 'house') return PALETTE.house;
  if (/substation|dg room|net house/.test(n)) return PALETTE.utility;
  if (b.amenity || /nescafe|clinic/.test(n)) return PALETTE.shop;
  if (b.kind === 'yes') return PALETTE.utility;
  return PALETTE.academic;
}

export interface CampusWorld {
  group: THREE.Group;
  solids: Ring[];
  labels: { name: string; pos: THREE.Vector3; height: number }[];
  cameraBlockers: THREE.Object3D[];
  items: BuiltItems;
  /** Tree positions (x, z, scale); squirrels climb these. */
  trees: TreeSpot[];
}

export interface TreeSpot { x: number; z: number; s: number }

export function buildCampus(campus: Campus): CampusWorld {
  const group = new THREE.Group();
  const solids: Ring[] = [];
  const labels: CampusWorld['labels'] = [];
  // Detailed item modules (src/buildings) replace whatever they claim below.
  const items = buildItems(campus);
  group.add(items.group);
  const pathClaimed = (id: number) => items.claimedPaths === 'all' || items.claimedPaths.has(id);

  // ---------- ground ----------
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(1400, 48).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: '#b8a77a' }), // dry Gandhinagar scrub outside the wall
  );
  ground.receiveShadow = true;
  group.add(ground);

  const campusLawn = new THREE.Mesh(flatGeometry(campus.boundary, [], 0.02), new THREE.MeshLambertMaterial({ color: '#9fae6a' }));
  campusLawn.receiveShadow = true;
  group.add(campusLawn);

  // ---------- areas (layered by small y offsets to avoid z-fighting) ----------
  const AREA_STYLE: Record<string, { color: string; y: number }> = {
    wood: { color: '#7d9a52', y: 0.04 },
    garden: { color: '#86b35a', y: 0.06 },
    parking: { color: '#9a958c', y: 0.07 },
    pitch: { color: '#7fae4e', y: 0.08 },
    water: { color: '#4f8fa8', y: 0.1 },
  };
  const areaGeoms: THREE.BufferGeometry[] = [];
  for (const a of campus.areas) {
    if (items.claimedAreas.has(a.id)) continue;
    const s = AREA_STYLE[a.kind];
    areaGeoms.push(colorize(clean(flatGeometry(a.ring, a.holes, s.y)), new THREE.Color(s.color)));
    if (a.name) {
      const [minX, maxX, minZ, maxZ] = Object.values(ringBounds(a.ring));
      labels.push({ name: a.name, pos: new THREE.Vector3((minX + maxX) / 2, 0, (minZ + maxZ) / 2), height: 2 });
    }
  }
  if (areaGeoms.length) {
    const m = new THREE.Mesh(mergeGeometries(areaGeoms), new THREE.MeshLambertMaterial({ vertexColors: true }));
    m.receiveShadow = true;
    group.add(m);
  }

  // ---------- paths as flat ribbons ----------
  const pathGeoms: THREE.BufferGeometry[] = [];
  for (const a of campus.areas) {
    if (!items.claimedAreas.has(a.id) || !a.name) continue;
    const { minX, maxX, minZ, maxZ } = ringBounds(a.ring);
    labels.push({ name: a.name, pos: new THREE.Vector3((minX + maxX) / 2, 0, (minZ + maxZ) / 2), height: 2 });
  }
  for (const p of campus.paths) {
    if (pathClaimed(p.id)) continue;
    const color = new THREE.Color(p.kind === 'service' ? '#8d8780' : '#d4c3a6');
    const y = p.kind === 'service' ? 0.12 : 0.13;
    const pos: number[] = [];
    const half = p.width / 2;
    for (let i = 1; i < p.points.length; i++) {
      const [ax, az] = p.points[i - 1], [bx, bz] = p.points[i];
      const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz) || 1;
      const nx = (-dz / len) * half, nz = (dx / len) * half;
      // two triangles per segment + a small square joint cap at each end
      pos.push(ax + nx, y, az + nz, bx - nx, y, bz - nz, bx + nx, y, bz + nz);
      pos.push(ax + nx, y, az + nz, ax - nx, y, az - nz, bx - nx, y, bz - nz);
      // Round joint (octagon fan) so curves don't get sawtooth corners.
      const SEG = 8;
      for (let k = 0; k < SEG; k++) {
        const a0 = (k / SEG) * Math.PI * 2, a1 = ((k + 1) / SEG) * Math.PI * 2;
        pos.push(bx, y, bz, bx + Math.cos(a0) * half, y, bz + Math.sin(a0) * half, bx + Math.cos(a1) * half, y, bz + Math.sin(a1) * half);
      }
    }
    // Make every triangle wind counter-clockwise seen from above so it faces up.
    for (let i = 0; i < pos.length; i += 9) {
      const ux = pos[i + 3] - pos[i], uz = pos[i + 5] - pos[i + 2];
      const vx = pos[i + 6] - pos[i], vz = pos[i + 8] - pos[i + 2];
      if (uz * vx - ux * vz < 0) {
        for (let k = 0; k < 3; k++) [pos[i + 3 + k], pos[i + 6 + k]] = [pos[i + 6 + k], pos[i + 3 + k]];
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    pathGeoms.push(colorize(g, color));
  }
  if (pathGeoms.length) {
    const m = new THREE.Mesh(mergeGeometries(pathGeoms), new THREE.MeshLambertMaterial({ vertexColors: true }));
    m.receiveShadow = true;
    group.add(m);
  }

  // ---------- buildings ----------
  const wallGeoms: THREE.BufferGeometry[] = [];
  const roofGeoms: THREE.BufferGeometry[] = [];
  const poleGeoms: THREE.BufferGeometry[] = [];
  for (const b of campus.buildings) {
    if (items.claimedBuildings.has(b.id)) {
      if (b.name) {
        const { minX, maxX, minZ, maxZ } = ringBounds(b.footprint);
        labels.push({ name: b.name, pos: new THREE.Vector3((minX + maxX) / 2, 0, (minZ + maxZ) / 2), height: b.height });
      }
      continue;
    }
    if (b.kind === 'roof') {
      // Open-sided shed: roof slab on poles; walkable underneath.
      const slab = new THREE.ExtrudeGeometry(toShape(b.footprint), { depth: 0.25, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, b.height, 0);
      roofGeoms.push(colorize(clean(slab), PALETTE.roof));
      const step = Math.max(1, Math.floor(b.footprint.length / 6));
      for (let i = 0; i < b.footprint.length; i += step) {
        const [x, z] = b.footprint[i];
        poleGeoms.push(clean(new THREE.CylinderGeometry(0.08, 0.08, b.height, 5).translate(x, b.height / 2, z)));
      }
      continue;
    }
    const color = buildingColor(b);
    const body = new THREE.ExtrudeGeometry(toShape(b.footprint, b.holes), { depth: b.height, bevelEnabled: false }).rotateX(-Math.PI / 2);
    wallGeoms.push(colorize(clean(body), color));
    // Parapet/roof cap: slightly darker slab on top for a readable silhouette.
    const cap = new THREE.ExtrudeGeometry(toShape(b.footprint, b.holes), { depth: 0.35, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, b.height, 0);
    wallGeoms.push(colorize(clean(cap), color.clone().multiplyScalar(0.82)));
    // Floor bands every 3.5 m to hint at storeys.
    for (let y = 3.5; y < b.height - 0.5; y += 3.5) {
      const band = new THREE.ExtrudeGeometry(toShape(b.footprint, b.holes), { depth: 0.18, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y, 0);
      band.scale(1, 1, 1);
      wallGeoms.push(colorize(clean(band), color.clone().multiplyScalar(0.7)));
    }
    solids.push(b.footprint);
    if (b.name) {
      const { minX, maxX, minZ, maxZ } = ringBounds(b.footprint);
      labels.push({ name: b.name, pos: new THREE.Vector3((minX + maxX) / 2, 0, (minZ + maxZ) / 2), height: b.height });
    }
  }
  const walls = wallGeoms.length ? new THREE.Mesh(mergeGeometries(wallGeoms), new THREE.MeshLambertMaterial({ vertexColors: true })) : new THREE.Group();
  if ((walls as THREE.Mesh).isMesh) walls.castShadow = walls.receiveShadow = true;
  walls.name = 'buildings';
  group.add(walls);
  if (roofGeoms.length) {
    const roofs = new THREE.Mesh(mergeGeometries(roofGeoms), new THREE.MeshLambertMaterial({ vertexColors: true }));
    roofs.castShadow = roofs.receiveShadow = true;
    group.add(roofs);
    const poles = new THREE.Mesh(mergeGeometries(poleGeoms), new THREE.MeshLambertMaterial({ color: '#555' }));
    group.add(poles);
  }

  // ---------- perimeter wall (in short pieces, leaving the gate opening clear) ----------
  const wallPieces: THREE.BufferGeometry[] = [];
  const B = campus.boundary;
  const gateLine = campus.gate?.points;
  for (let i = 0; i < B.length; i++) {
    const [ax, az] = B[i], [bx, bz] = B[(i + 1) % B.length];
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.ceil(len / 2));
    const rot = -Math.atan2(bz - az, bx - ax);
    for (let k = 0; k < n; k++) {
      const t0 = k / n, t1 = (k + 1) / n;
      const cx = ax + (bx - ax) * (t0 + t1) / 2, cz = az + (bz - az) * (t0 + t1) / 2;
      if (gateLine && distToPolyline(cx, cz, gateLine) < 1.5) continue;
      const seg = new THREE.BoxGeometry(len / n + 0.02, 2.2, 0.3);
      seg.rotateY(rot);
      seg.translate(cx, 1.1, cz);
      wallPieces.push(clean(seg));
    }
  }
  const wall = new THREE.Mesh(mergeGeometries(wallPieces), new THREE.MeshLambertMaterial({ color: '#c9b9a0' }));
  wall.castShadow = true;
  group.add(wall);

  // ---------- main gate ----------
  if (campus.gate && !items.claimedGate) {
    const pts = campus.gate.points;
    const [ax, az] = pts[0], [bx, bz] = pts[pts.length - 1];
    const gate = new THREE.Group();
    const pillarMat = new THREE.MeshLambertMaterial({ color: '#a8553a' });
    for (const [x, z] of [[ax, az], [bx, bz]]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(1.2, 4.5, 1.2), pillarMat);
      p.position.set(x, 2.25, z);
      p.castShadow = true;
      gate.add(p);
    }
    const len = Math.hypot(bx - ax, bz - az);
    const arch = new THREE.Mesh(new THREE.BoxGeometry(len + 1.2, 0.9, 0.8), pillarMat);
    arch.position.set((ax + bx) / 2, 4.6, (az + bz) / 2);
    arch.rotation.y = -Math.atan2(bz - az, bx - ax);
    arch.castShadow = true;
    gate.add(arch);
    group.add(gate);
    labels.push({ name: 'Main Gate · DA-IICT', pos: new THREE.Vector3((ax + bx) / 2, 0, (az + bz) / 2), height: 5 });
  }

  // ---------- trees (instanced) ----------
  const cameraBlockers: THREE.Object3D[] = [walls];
  for (const r of items.results.values()) {
    solids.push(...r.colliders);
    cameraBlockers.push(...r.cameraBlockers);
    if (r.labels) labels.push(...r.labels);
  }
  // Trees avoid every building footprint (claimed or not) and every module collider.
  const keepClear = [...campus.buildings.filter((b) => b.kind !== 'roof').map((b) => b.footprint), ...solids];
  const trees = buildTrees(campus, keepClear);
  group.add(trees.group);

  return { group, solids, labels, cameraBlockers, items, trees: trees.spots };
}

function buildTrees(campus: Campus, solids: Ring[]): { group: THREE.Group; spots: TreeSpot[] } {
  const rand = mulberry32(2001); // DA-IICT founded 2001
  const spots: TreeSpot[] = [];
  const clear = (x: number, z: number, pad: number) => {
    if (!pointInRing(x, z, campus.boundary)) return false;
    if (campus.gate && distToPolyline(x, z, campus.gate.points) < 20) return false; // keep the gate apron clear
    for (const s of solids) if (pointInRing(x, z, s)) return false;
    for (const p of campus.paths) if (distToPolyline(x, z, p.points) < p.width / 2 + pad) return false;
    for (const a of campus.areas) if ((a.kind === 'pitch' || a.kind === 'water' || a.kind === 'parking') && pointInRing(x, z, a.ring)) return false;
    return true;
  };
  for (const a of campus.areas) {
    if (a.kind !== 'wood' && a.kind !== 'garden') continue;
    const { minX, maxX, minZ, maxZ } = ringBounds(a.ring);
    const area = (maxX - minX) * (maxZ - minZ);
    const n = Math.floor(area / (a.kind === 'wood' ? 55 : 160));
    for (let i = 0; i < n; i++) {
      const x = minX + rand() * (maxX - minX), z = minZ + rand() * (maxZ - minZ);
      if (pointInRing(x, z, a.ring) && clear(x, z, 1.2)) spots.push({ x, z, s: 0.7 + rand() * 0.7 });
    }
  }
  // Avenue trees along footpaths.
  for (const p of campus.paths) {
    if (p.kind !== 'footway' && p.kind !== 'service') continue;
    for (let i = 1; i < p.points.length; i++) {
      const [ax, az] = p.points[i - 1], [bx, bz] = p.points[i];
      const len = Math.hypot(bx - ax, bz - az);
      for (let t = 6; t < len; t += 11) {
        const side = rand() < 0.5 ? -1 : 1;
        const off = p.width / 2 + 2.2;
        const x = ax + ((bx - ax) * t) / len + (-(bz - az) / len) * off * side;
        const z = az + ((bz - az) * t) / len + ((bx - ax) / len) * off * side;
        if (rand() < 0.6 && clear(x, z, 1)) spots.push({ x, z, s: 0.8 + rand() * 0.5 });
      }
    }
  }

  const g = new THREE.Group();
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.28, 2.4, 6).translate(0, 1.2, 0), new THREE.MeshLambertMaterial({ color: '#6b4a34' }), spots.length);
  const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.9, 0).translate(0, 3.6, 0), new THREE.MeshLambertMaterial({ color: '#ffffff' }), spots.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
  const greens = ['#4f7a3a', '#5d8a3f', '#6b9445', '#45703a', '#7a9a4a'].map((c) => new THREE.Color(c));
  spots.forEach((t, i) => {
    q.setFromEuler(e.set(0, rand() * Math.PI * 2, 0));
    m.compose(v.set(t.x, 0, t.z), q, sc.set(t.s, t.s * (0.9 + rand() * 0.4), t.s));
    trunk.setMatrixAt(i, m);
    crown.setMatrixAt(i, m);
    crown.setColorAt(i, greens[Math.floor(rand() * greens.length)]);
  });
  trunk.castShadow = crown.castShadow = true;
  crown.receiveShadow = true;
  g.add(trunk, crown);
  return { group: g, spots };
}

export function nearestLabel(labels: CampusWorld['labels'], x: number, z: number, maxDist: number) {
  let best: CampusWorld['labels'][number] | null = null, bd = maxDist;
  for (const l of labels) {
    const d = Math.hypot(l.pos.x - x, l.pos.z - z);
    if (d < bd) { bd = d; best = l; }
  }
  return best;
}

export type { Vec2 };
