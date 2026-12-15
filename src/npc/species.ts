/**
 * Low-poly campus animals built from primitives. Each species is one merged, vertex-coloured
 * geometry used by an InstancedMesh, so the whole menagerie costs a handful of draw calls.
 * Models face -z (forward, same as the player) with their feet at y = 0.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type Species = 'dog' | 'peacock' | 'squirrel' | 'pigeon';

/** Dot colours for the full map legend. */
export const SPECIES_COLOR: Record<Species, string> = {
  dog: '#7a4a24',
  peacock: '#13838a',
  squirrel: '#e07b26',
  pigeon: '#6d7380',
};

function part(g: THREE.BufferGeometry, color: string, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.BufferGeometry {
  g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z);
  const ng = g.index ? g.toNonIndexed() : g;
  for (const name of Object.keys(ng.attributes)) if (name !== 'position' && name !== 'normal') ng.deleteAttribute(name);
  ng.clearGroups();
  const c = new THREE.Color(color), n = ng.getAttribute('position').count, arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  ng.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return ng;
}
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const ball = (r: number, sx = 1, sy = 1, sz = 1) => new THREE.IcosahedronGeometry(r, 1).scale(sx, sy, sz);
const cone = (r: number, h: number) => new THREE.ConeGeometry(r, h, 6);

function instanced(parts: THREE.BufferGeometry[], count: number, shadow = true): THREE.InstancedMesh {
  const m = new THREE.InstancedMesh(mergeGeometries(parts), new THREE.MeshLambertMaterial({ vertexColors: true }), count);
  m.castShadow = shadow;
  m.frustumCulled = false; // instances roam the whole campus; the bounding sphere of the base geometry is wrong
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return m;
}

/** Desi street dog. Coat colour comes from the per-instance colour (vertex colours are white on the coat). */
export function dogMesh(count: number) {
  const coat = '#ffffff', dark = '#3a2a20', nose = '#151515';
  const legs = [[-0.11, -0.26], [0.11, -0.26], [-0.11, 0.26], [0.11, 0.26]].map(([x, z]) => part(box(0.09, 0.34, 0.09), coat, x, 0.17, z));
  const m = instanced([
    part(box(0.3, 0.28, 0.72), coat, 0, 0.47, 0),
    part(box(0.24, 0.24, 0.26), coat, 0, 0.66, -0.43),
    part(box(0.14, 0.12, 0.16), coat, 0, 0.61, -0.62),
    part(box(0.06, 0.05, 0.04), nose, 0, 0.64, -0.71),
    part(box(0.07, 0.11, 0.05), dark, -0.08, 0.81, -0.42, 0, 0, 0.25),
    part(box(0.07, 0.11, 0.05), dark, 0.08, 0.81, -0.42, 0, 0, -0.25),
    part(box(0.06, 0.06, 0.32), coat, 0, 0.62, 0.44, 0.7),
    ...legs,
  ], count);
  return m;
}

/** Peacock body (the tail is a separate mesh so it can fan open). */
export function peacockMesh(count: number) {
  const blue = '#1d4fa0', green = '#1f7a62', grey = '#7c7466';
  return instanced([
    part(ball(0.2, 1, 0.9, 1.4), blue, 0, 0.62, 0),
    part(new THREE.CylinderGeometry(0.05, 0.08, 0.42, 6), blue, 0, 0.92, -0.18, -0.35),
    part(ball(0.08), blue, 0, 1.14, -0.27),
    part(cone(0.025, 0.1), '#d9c9a0', 0, 1.13, -0.36, -Math.PI / 2),
    part(cone(0.04, 0.12), blue, 0, 1.25, -0.26),
    part(box(0.26, 0.08, 0.36), green, 0, 0.66, 0.12),
    part(box(0.04, 0.42, 0.04), grey, -0.07, 0.21, 0.02),
    part(box(0.04, 0.42, 0.04), grey, 0.07, 0.21, 0.02),
  ], count);
}

/**
 * Peacock train as a half-disc fan in the XY plane, pivot at the origin.
 * Placed at TAIL_PIVOT; folded = rotated back about X and squeezed in x.
 */
export const TAIL_PIVOT = new THREE.Vector3(0, 0.62, 0.2);
export function peacockTailMesh(count: number) {
  const g = new THREE.CircleGeometry(1.15, 18, 0, Math.PI).toNonIndexed();
  g.deleteAttribute('uv');
  const pos = g.getAttribute('position'), cols = new Float32Array(pos.count * 3);
  const inner = new THREE.Color('#1f6e4e'), mid = new THREE.Color('#2f9a6a'), eye = new THREE.Color('#1c3f8f'), rim = new THREE.Color('#c9b04a');
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const r = Math.hypot(pos.getX(i), pos.getY(i)) / 1.15;
    const a = Math.atan2(pos.getY(i), pos.getX(i));
    if (r < 0.35) c.copy(inner);
    else if (r > 0.95) c.copy(Math.sin(a * 18) > 0 ? eye : rim);
    else c.copy(mid).lerp(rim, (r - 0.35) * 0.5);
    c.toArray(cols, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  // Double-sided so the fan reads from behind too.
  const m = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), count);
  m.castShadow = true;
  m.frustumCulled = false;
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return m;
}

/** Indian palm squirrel: grey-brown with three pale back stripes and a bushy tail. */
export function squirrelMesh(count: number) {
  const fur = '#8c7a66', pale = '#efe4cf', dark = '#2b2420';
  return instanced([
    part(ball(0.07, 1, 0.85, 1.7), fur, 0, 0.09, 0),
    part(ball(0.05, 1, 0.95, 1.2), fur, 0, 0.13, -0.12),
    part(box(0.012, 0.012, 0.18), pale, 0, 0.155, 0.0),
    part(box(0.012, 0.012, 0.16), pale, -0.035, 0.145, 0.0),
    part(box(0.012, 0.012, 0.16), pale, 0.035, 0.145, 0.0),
    part(ball(0.012), dark, -0.03, 0.15, -0.16),
    part(ball(0.012), dark, 0.03, 0.15, -0.16),
    part(ball(0.045, 0.9, 0.9, 2.6), fur, 0, 0.2, 0.15, -0.9),
  ], count, false);
}

/** Rock pigeon body (wings separate so they can flap). */
export function pigeonMesh(count: number) {
  const grey = '#8b909b', dark = '#4a4f5c', neck = '#3f6e66';
  return instanced([
    part(ball(0.09, 1, 0.9, 1.5), grey, 0, 0.13, 0),
    part(ball(0.06, 1, 1, 1), neck, 0, 0.21, -0.1),
    part(ball(0.05), dark, 0, 0.26, -0.13),
    part(cone(0.012, 0.05), '#d9a24a', 0, 0.25, -0.19, -Math.PI / 2),
    part(box(0.1, 0.02, 0.12), dark, 0, 0.12, 0.16, 0.25),
    part(box(0.02, 0.08, 0.02), '#b8504a', -0.03, 0.04, 0),
    part(box(0.02, 0.08, 0.02), '#b8504a', 0.03, 0.04, 0),
  ], count, false);
}

/** Two wings as a shallow V around the origin (place at WING_PIVOT). Scale y in [-1, 1] to flap; scale x down to fold. */
export const WING_PIVOT = new THREE.Vector3(0, 0.16, 0.01);
export function pigeonWingsMesh(count: number) {
  const grey = '#767c88';
  return instanced([
    part(box(0.28, 0.015, 0.13), grey, -0.15, 0.04, 0, 0, 0, -0.28),
    part(box(0.28, 0.015, 0.13), grey, 0.15, 0.04, 0, 0, 0, 0.28),
  ], count, false);
}
