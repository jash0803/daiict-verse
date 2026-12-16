/**
 * Water features (item #3): the Lotus Pond ("LP"), the small square pond in the north-east, and the two
 * man_made=water_well nodes near Block L & M. See refs/buildings/water/NOTES.md.
 *
 * Draw calls: one merged GeoBag mesh (walls, rims, leaves, flowers, well frames) + one shared animated water mesh.
 * The water material is a MeshPhongMaterial patched with onBeforeCompile: a procedural normal ripple driven by
 * uTime (no textures) plus a light fresnel sky tint scaled by the scene lighting, so it darkens at night.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Ring, Vec2 } from '../world/geo';
import type { GeoBag } from './kit';
import type { ItemModule } from './types';

const LP = 'w340401815';     // Lotus Pond, ~161 m², centre of the garden roundabout west of the main gate
const POND2 = 'w1416039829';
const ISLAND = 'w1416059064'; // garden roundabout island around the Lotus Pond (read only, not claimed) // ~35 m² square pond north-east (faculty / women's hostel side)
/** man_made=water_well nodes (not in campus.json): lat/lon from .cache/osm.json, projected with fetch-osm's makeProjector. */
const WELLS: { id: string; pos: Vec2 }[] = [
  { id: 'n13013299605', pos: [-63.29, 321.94] },
  { id: 'n13013299606', pos: [-127.93, 319.21] },
];

// ---------------------------------------------------------------- shared animated water material
const waterUniforms = {
  uTime: { value: 0 },
  uSky: { value: new THREE.Color('#a9cde0') },
};
const waterMat = new THREE.MeshPhongMaterial({ vertexColors: true, specular: '#d8ecf2', shininess: 70 });
waterMat.onBeforeCompile = (s) => {
  Object.assign(s.uniforms, waterUniforms);
  s.vertexShader = 'varying vec3 vWPos;\n' + s.vertexShader.replace(
    '#include <project_vertex>',
    '#include <project_vertex>\n\tvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;',
  );
  s.fragmentShader = 'uniform float uTime;\nuniform vec3 uSky;\nvarying vec3 vWPos;\n' + s.fragmentShader
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
	vec2 wp = vWPos.xz;
	float rdx = 0.10 * cos(wp.x * 1.9 + uTime * 1.4) + 0.07 * cos((wp.x + wp.y) * 3.1 - uTime * 2.1) + 0.04 * cos(wp.x * 5.3 - wp.y * 2.7 + uTime * 2.9);
	float rdz = 0.10 * cos(wp.y * 2.2 - uTime * 1.2) + 0.07 * cos((wp.x - wp.y) * 2.7 + uTime * 1.7) + 0.04 * cos(wp.y * 4.9 + wp.x * 3.1 - uTime * 2.5);
	normal = normalize((viewMatrix * vec4(normalize(vec3(-rdx, 1.0, -rdz)), 0.0)).xyz);
	diffuseColor.rgb *= 0.92 + 0.6 * (rdx + rdz);`)
    .replace('#include <opaque_fragment>', `float fres = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
	vec3 irr = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) / max(diffuseColor.rgb, vec3(0.03));
	outgoingLight += uSky * (0.12 + 0.5 * fres) * clamp(dot(irr, vec3(0.333)), 0.0, 1.2);
	#include <opaque_fragment>`);
};
waterMat.customProgramCacheKey = () => 'daiict-water-v1';

/** Flat water polygon with a baked colour (deep vs. shaded water). */
function waterGeo(ring: Ring, y: number, color: string): THREE.BufferGeometry {
  const g = new THREE.ShapeGeometry(new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(x, -z)))).rotateX(-Math.PI / 2).translate(0, y, 0);
  const ng = g.toNonIndexed();
  ng.deleteAttribute('uv');
  const c = new THREE.Color(color), n = ng.getAttribute('position').count, arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  ng.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return ng;
}

// ---------------------------------------------------------------- helpers
function centroid(ring: Ring): Vec2 {
  let x = 0, z = 0;
  for (const p of ring) { x += p[0]; z += p[1]; }
  return [x / ring.length, z / ring.length];
}
/** Distance from c to the ring along direction angle a (ray cast; rings here are star-shaped around c). */
function rayRadius(ring: Ring, c: Vec2, a: number): number {
  const dx = Math.cos(a), dz = Math.sin(a);
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length];
    const ex = q[0] - p[0], ez = q[1] - p[1];
    const den = dx * ez - dz * ex;
    if (Math.abs(den) < 1e-9) continue;
    const t = ((p[0] - c[0]) * ez - (p[1] - c[1]) * ex) / den;
    const u = ((p[0] - c[0]) * dz - (p[1] - c[1]) * dx) / den;
    if (t > 0 && u >= 0 && u <= 1) best = Math.min(best, t);
  }
  return best === Infinity ? 0 : best;
}
function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const circleRing = (c: Vec2, r: number, n: number): Ring =>
  Array.from({ length: n }, (_, i) => [c[0] + Math.cos((i / n) * Math.PI * 2) * r, c[1] - Math.sin((i / n) * Math.PI * 2) * r] as Vec2);

const LEAF = ['#3f7a35', '#4c8a3c', '#5a9645', '#3a6e33', '#6b9f4b', '#78a956'];
/** Lotus leaf: a flat disc with the characteristic notch, tilted slightly. */
function leaf(bag: GeoBag, x: number, y: number, z: number, r: number, R: () => number, tilt = 0.08) {
  const g = new THREE.CircleGeometry(r, 6, 0.25, Math.PI * 2 - 0.5)
    .rotateX(-Math.PI / 2).rotateX((R() - 0.5) * tilt).rotateZ((R() - 0.5) * tilt)
    .rotateY(R() * Math.PI * 2).translate(x, y, z);
  bag.addColor(LEAF[Math.floor(R() * LEAF.length)], g);
}
/** Open lotus flower: two inverted hexagonal petal cones (offset) and a yellow seed pod. */
function flower(bag: GeoBag, x: number, y: number, z: number, s: number, pink: boolean, R: () => number) {
  const rot = R() * Math.PI;
  const outer = pink ? '#e58aa9' : '#f3eef0', inner = pink ? '#f2b3c8' : '#ffffff';
  bag.addColor(outer, new THREE.ConeGeometry(0.2 * s, 0.2 * s, 6).rotateX(Math.PI).rotateY(rot).translate(x, y + 0.1 * s, z));
  bag.addColor(inner, new THREE.ConeGeometry(0.13 * s, 0.2 * s, 6).rotateX(Math.PI).rotateY(rot + Math.PI / 6).translate(x, y + 0.16 * s, z));
  bag.addColor('#e6c13c', new THREE.CylinderGeometry(0.045 * s, 0.035 * s, 0.05 * s, 6).translate(x, y + 0.27 * s, z));
}
/** Closed bud on a stalk. */
function bud(bag: GeoBag, x: number, y: number, z: number, h: number) {
  bag.addColor('#4c7a36', new THREE.CylinderGeometry(0.015, 0.015, h, 3).translate(x, y + h / 2, z));
  bag.addColor('#e07a9e', new THREE.ConeGeometry(0.07, 0.2, 5).translate(x, y + h + 0.08, z));
}

// ---------------------------------------------------------------- module
export const item: ItemModule = {
  slug: 'water',
  claims: { areas: [LP, POND2] },
  front: 0, // Lotus Pond photo (NAAC "Pond Front gate") is taken from the road on its south side, looking north
  build({ area, kit }) {
    const bag = new kit.GeoBag();
    const waters: THREE.BufferGeometry[] = [];
    const colliders: Ring[] = [];
    const R = rng(340401815);

    // ============================================================ Lotus Pond
    // Photo (NAAC 4.1.3 "Pond Front gate", geotag ≈ 15 m south of the OSM outline): a raised, smooth grey concrete
    // basin wall with a lower step on its outside, ringed by a dense band of tall lotus leaves; a low grey kerb
    // separates that band from the road. The water itself isn't visible over the wall: lotus leaves/flowers inside
    // are inferred from the name.
    {
      const lp = area(LP);
      const ring = lp.ring;
      const c = centroid(ring);
      const wallIn = ring, wallOut = kit.offsetRing(ring, -0.35);
      const WALL_H = 0.75, WATER_Y = 0.5;
      // Lower step / plinth ring outside the wall.
      const stepOut = kit.offsetRing(ring, -0.85);
      bag.add('concrete', kit.prism(stepOut, [wallOut], 0, 0.28));
      bag.addColor('#bdb8ad', kit.flat(stepOut, [wallOut], 0.281));
      // Basin wall + coping (slightly overhanging, lighter).
      bag.addColor('#aaa69c', kit.prism(wallOut, [wallIn], 0, WALL_H));
      bag.addColor('#c9c5bb', kit.prism(kit.offsetRing(ring, -0.42), [kit.offsetRing(ring, 0.06)], WALL_H, 0.08));
      // Dark basin floor below the water (seen only at grazing angles through the ripple).
      bag.addColor('#2c3a2c', kit.flat(wallIn, [], 0.05));
      waters.push(waterGeo(wallIn, WATER_Y, '#2f6b66'));

      // Lily-pad leaves floating inside + a few emergent leaves and flowers.
      for (let i = 0; i < 95; i++) {
        const a = R() * Math.PI * 2, rr = rayRadius(wallIn, c, a) - 0.35;
        const d = Math.sqrt(R()) * rr;
        const x = c[0] + Math.cos(a) * d, z = c[1] + Math.sin(a) * d;
        const emergent = R() < 0.25;
        leaf(bag, x, emergent ? WATER_Y + 0.2 + R() * 0.45 : WATER_Y + 0.02 + R() * 0.01, z, emergent ? 0.28 + R() * 0.15 : 0.22 + R() * 0.22, R, emergent ? 0.5 : 0.06);
      }
      for (let i = 0; i < 16; i++) {
        const a = R() * Math.PI * 2, d = Math.sqrt(R()) * (rayRadius(wallIn, c, a) - 0.6);
        const x = c[0] + Math.cos(a) * d, z = c[1] + Math.sin(a) * d;
        if (i < 11) flower(bag, x, WATER_Y + 0.05 + R() * 0.35, z, 1.2 + R() * 0.4, i % 4 !== 3, R);
        else bud(bag, x, WATER_Y, z, 0.3 + R() * 0.4);
      }

      // Dense lotus bed filling the roundabout island (OSM garden w1416059064, concentric with the pond) from the
      // basin step out to the island kerb, as in the photo. Leaves stand on stalks at 0.3–1 m.
      let island: Ring | null = null;
      try { island = area(ISLAND).ring; } catch { island = null; }
      const BAND0 = 0.95;
      const bandOuter = (a: number) => (island ? rayRadius(island, c, a) - 0.45 : rayRadius(ring, c, a) + 4);
      for (let i = 0; i < 980; i++) {
        const a = R() * Math.PI * 2, r0 = rayRadius(wallIn, c, a) + BAND0, r1 = bandOuter(a);
        if (r1 <= r0) continue;
        const d = Math.sqrt(r0 * r0 + R() * (r1 * r1 - r0 * r0)); // uniform over the annulus
        const x = c[0] + Math.cos(a) * d, z = c[1] + Math.sin(a) * d;
        const h = 0.3 + R() * 0.65;
        if (R() < 0.4) bag.addColor('#557a3a', new THREE.CylinderGeometry(0.02, 0.02, h, 3, 1, true).translate(x, h / 2, z));
        leaf(bag, x, h, z, 0.3 + R() * 0.18, R, 0.8);
      }
      for (let i = 0; i < 22; i++) {
        const a = R() * Math.PI * 2, r0 = rayRadius(wallIn, c, a) + BAND0, r1 = bandOuter(a);
        const d = r0 + R() * Math.max(0, r1 - r0);
        const x = c[0] + Math.cos(a) * d, z = c[1] + Math.sin(a) * d;
        if (i % 2) flower(bag, x, 0.9 + R() * 0.3, z, 1.1, i % 6 !== 1, R); else bud(bag, x, 0, z, 0.85 + R() * 0.3);
      }
      // Dark wet soil under the bed.
      const bed: Ring = [];
      for (let i = 0; i < 40; i++) { const a = -(i / 40) * Math.PI * 2, r = bandOuter(a) + 0.2; bed.push([c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r]); }
      bag.addColor('#3d5530', kit.flat(bed, [stepOut], 0.09));
      // The whole island is planted: block it (also keeps campus trees out of the bed).
      colliders.push(bed);
    }

    // ============================================================ Square pond (NE)
    // Matches NAAC 4.1.3 "Pond near girls hostel": a square ground-level pond with a white-washed, chunky
    // concrete rim, lily pads and a bare earth surround.
    {
      const p2 = area(POND2);
      const ring = p2.ring;
      const c = centroid(ring);
      const rimOut = kit.offsetRing(ring, -0.3), rimIn = kit.offsetRing(ring, 0.1);
      bag.addColor('#dcd8cc', kit.prism(rimOut, [rimIn], 0, 0.32));
      bag.addColor('#8a7a5e', kit.flat(kit.offsetRing(ring, -1.4), [rimOut], 0.075)); // trodden earth surround
      bag.addColor('#2c3a2c', kit.flat(rimIn, [], 0.03));
      waters.push(waterGeo(rimIn, 0.2, '#3a6d58'));
      const minX = Math.min(...ring.map((p) => p[0])) + 0.5, maxX = Math.max(...ring.map((p) => p[0])) - 0.5;
      const minZ = Math.min(...ring.map((p) => p[1])) + 0.5, maxZ = Math.max(...ring.map((p) => p[1])) - 0.5;
      for (let i = 0; i < 30; i++) leaf(bag, minX + R() * (maxX - minX), 0.215 + R() * 0.01, minZ + R() * (maxZ - minZ), 0.18 + R() * 0.16, R, 0.05);
      flower(bag, c[0] + 1.2, 0.25, c[1] - 0.6, 0.8, true, R);
      flower(bag, c[0] - 1.6, 0.25, c[1] + 0.9, 0.8, false, R);
      colliders.push(rimOut);
    }

    // ============================================================ Water wells
    // NEEDS PHOTOS: generic Gujarati campus well: round stone-faced parapet with a plaster coping, a safety
    // grille over the mouth and a steel pulley frame.
    for (const w of WELLS) {
      const [x, z] = w.pos;
      const outer = circleRing(w.pos, 1.35, 16), inner = circleRing(w.pos, 1.0, 16);
      bag.add('stone', kit.prism(outer, [inner], 0, 0.85));
      bag.add('cream', kit.prism(circleRing(w.pos, 1.42, 16), [circleRing(w.pos, 0.95, 16)], 0.85, 0.1));
      bag.add('paver', kit.flat(circleRing(w.pos, 2.4, 16), [outer], 0.08)); // apron
      bag.addColor('#141a18', kit.prism(inner, [], -0.6, 0.62)); // dark shaft lining seen from above
      waters.push(waterGeo(inner, 0.03, '#1d3a3a'));
      // Grille: parallel bars + a rim bar, just above the coping.
      for (let k = -3; k <= 3; k++) bag.add('metal', kit.box(0.04, 0.04, 2 * Math.sqrt(Math.max(0, 1.0 - (k * 0.28) ** 2)), x + k * 0.28, 0.97, z));
      bag.add('metal', kit.box(2.0, 0.05, 0.05, x, 0.99, z));
      // Pulley frame: two posts, a crossbar and a wheel.
      for (const s of [-1, 1]) bag.add('metal', kit.box(0.08, 2.1, 0.08, x + s * 1.18, 0.95 + 1.05, z));
      bag.add('metal', kit.box(2.44, 0.08, 0.08, x, 3.0, z));
      bag.add('dark', new THREE.TorusGeometry(0.18, 0.035, 4, 10).translate(x, 2.78, z));
      colliders.push(circleRing(w.pos, 1.45, 10));
    }

    const group = bag.toGroup('water', { castShadow: true });
    const water = new THREE.Mesh(mergeGeometries(waters), waterMat);
    water.name = 'water:surface';
    water.receiveShadow = true;
    group.add(water);

    return {
      group,
      colliders,
      cameraBlockers: [],
      update(_dt, time) { waterUniforms.uTime.value = time; },
    };
  },
};
