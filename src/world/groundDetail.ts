import * as THREE from 'three';
import type { Campus } from './types';

/**
 * Ground realism, all in the fragment shader of materials that already exist (no extra draw calls):
 * - Lawns (`addLawnDetail`): patchy grass from world-space noise (lush / dry yellow-green), scuffed red-brown soil along
 *   path edges, and bare earth with leaf litter under tree canopies.
 * - Roads & paths (`addSurfaceDetail`): running-bond paver bricks with grout and per-brick shade on the salmon footways,
 *   grain and darker repair patches on asphalt, and leaf litter under trees. Surfaces are told apart by their baked
 *   vertex colour, so roads-paths keeps a single mesh.
 * Both read one small "wear map" (1 texel per metre over the campus): R = trampled path edge, G = tree shade.
 * Colours sampled from the photo refs (refs/buildings/roads-paths/web, refs/features/realism-ground).
 */
const wear = {
  uWear: { value: null as THREE.Texture | null },
  uWearBox: { value: new THREE.Vector4(0, 0, 1, 1) },
};

/** Stamp the wear map once, after trees are placed. Cheap: discs stamped along paths and under trees. */
export function buildWearMap(campus: Campus, trees: { x: number; z: number; r: number }[]) {
  const xs = campus.boundary.map((p) => p[0]), zs = campus.boundary.map((p) => p[1]);
  const minX = Math.floor(Math.min(...xs)) - 8, minZ = Math.floor(Math.min(...zs)) - 8;
  const W = Math.ceil(Math.max(...xs) - minX) + 16, H = Math.ceil(Math.max(...zs) - minZ) + 16;
  const data = new Uint8Array(W * H * 4);
  const stamp = (ch: 0 | 1, cx: number, cz: number, r: number, inner: number, amount: number) => {
    const x0 = Math.max(0, Math.floor(cx - r - minX)), x1 = Math.min(W - 1, Math.ceil(cx + r - minX));
    const z0 = Math.max(0, Math.floor(cz - r - minZ)), z1 = Math.min(H - 1, Math.ceil(cz + r - minZ));
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        const d = Math.hypot(x + minX + 0.5 - cx, z + minZ + 0.5 - cz);
        if (d >= r) continue;
        const v = Math.round(255 * amount * (d <= inner ? 1 : 1 - (d - inner) / (r - inner)));
        const k = (z * W + x) * 4 + ch;
        if (v > data[k]) data[k] = v;
      }
    }
  };
  for (const p of campus.paths) {
    const half = p.width / 2, worn = p.kind === 'footway' ? 1.8 : 1.3;
    for (let i = 1; i < p.points.length; i++) {
      const [ax, az] = p.points[i - 1], [bx, bz] = p.points[i];
      const len = Math.hypot(bx - ax, bz - az);
      for (let t = 0; t <= len; t += 0.8) {
        const f = t / (len || 1);
        stamp(0, ax + (bx - ax) * f, az + (bz - az) * f, half + worn, half, 1);
      }
    }
  }
  for (const t of trees) stamp(1, t.x, t.z, t.r * 0.95, t.r * 0.35, 1);
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  wear.uWear.value = tex;
  wear.uWearBox.value.set(minX, minZ, W, H);
}

const NOISE = /* glsl */ `
uniform sampler2D uWear;
uniform vec4 uWearBox;
varying vec3 vGDPos;
float gdHash(vec2 p) { p = fract(p * vec2(234.34, 435.345)); p += dot(p, p + 34.23); return fract(p.x * p.y); }
float gdNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(gdHash(i), gdHash(i + vec2(1, 0)), u.x), mix(gdHash(i + vec2(0, 1)), gdHash(i + vec2(1, 1)), u.x), u.y);
}
vec4 gdWear(vec2 w) {
  vec2 uv = (w - uWearBox.xy) / uWearBox.zw;
  if (uWearBox.z < 2.0 || uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec4(0.0);
  return texture2D(uWear, uv);
}
// Leaf litter: small dry-leaf speckles where the wear map says "under a tree".
vec3 gdLitter(vec3 c, vec2 w, float shade) {
  float s = gdHash(floor(w * 5.0));
  float leaf = step(1.0 - shade * 0.45, s);
  vec3 lc = mix(vec3(0.30, 0.20, 0.07), vec3(0.42, 0.36, 0.10), gdHash(floor(w * 5.0) + 3.1));
  return mix(c * (1.0 - shade * 0.12), lc, leaf * 0.85);
}
`;

function inject<T extends THREE.Material>(material: T, key: string, fragment: string): T {
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    prev?.call(material, shader, renderer);
    Object.assign(shader.uniforms, wear);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGDPos;')
      .replace('#include <project_vertex>', `#include <project_vertex>
  vGDPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${fragment}`);
  };
  const prevKey = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${prevKey()}|${key}`;
  material.needsUpdate = true;
  return material;
}

/**
 * Lawn / scrub detail. `bare` (0..1) adds random bare-soil patches (wood scrub ~0.5, lawns ~0.15);
 * `paths` turns on the trampled path edges and under-tree soil from the wear map.
 */
export function addLawnDetail<T extends THREE.Material>(material: T, opts: { bare?: number; paths?: boolean } = {}): T {
  const bare = (opts.bare ?? 0.15).toFixed(3);
  return inject(material, `lawn${bare}${opts.paths !== false ? 'p' : ''}`, `
  {
    vec2 w = vGDPos.xz;
    float n1 = gdNoise(w / 24.0), n2 = gdNoise(w / 6.5 + 17.0), n3 = gdNoise(w / 1.6 + 41.0);
    vec3 c = diffuseColor.rgb;
    // dry yellow-green patches (Gandhinagar lawns are never one green) + fine clumpy variation
    c = mix(c, c * vec3(1.22, 1.06, 0.62), smoothstep(0.42, 0.78, n1 * 0.7 + n2 * 0.3) * 0.85);
    c = mix(c, c * vec3(0.82, 0.92, 0.78), smoothstep(0.55, 0.85, n2) * 0.5); // lusher, darker clumps
    c *= 0.88 + 0.16 * n3 + 0.08 * n2;
    vec3 soil = vec3(0.3, 0.21, 0.13) * (0.8 + 0.35 * n3); // dusty brown, a touch red
    float scrub = smoothstep(0.62, 0.86, n1 * 0.55 + n3 * 0.45) * ${bare};
    float b = scrub;
    ${opts.paths !== false ? `
    vec4 wm = gdWear(w);
    float edge = smoothstep(0.4, 0.95, wm.r * (0.25 + 1.1 * n2 * n1 * 1.6)); // broken, not a stripe
    float under = smoothstep(0.25, 0.85, wm.g * (0.5 + 0.7 * n2));
    b = max(b, max(edge * 0.7, under * 0.55));
    c = mix(c, soil, b);
    c = gdLitter(c, w, wm.g * 0.8);` : `c = mix(c, soil, b);`}
    diffuseColor.rgb = c;
  }`);
}

/** Pavers, asphalt and leaf litter on the roads-paths mesh (surfaces picked out by their baked colour). */
export function addSurfaceDetail<T extends THREE.Material>(material: T): T {
  return inject(material, 'surface', `
  {
    vec2 w = vGDPos.xz;
    vec3 c = diffuseColor.rgb;
    float warm = c.r - c.b;                       // salmon pavers are clearly warm; asphalt and kerbs are grey
    float lum = dot(c, vec3(0.3, 0.59, 0.11));
    float up = step(0.3, vGDPos.y) < 0.5 ? 1.0 : 0.0; // only the walking surfaces, not kerb tops
    float paver = smoothstep(0.12, 0.2, warm) * up;
    float asphalt = (1.0 - smoothstep(0.03, 0.06, abs(warm))) * (1.0 - smoothstep(0.12, 0.16, lum)) * up;
    float fade = 1.0 - smoothstep(25.0, 60.0, length(vGDPos - cameraPosition)); // patterns alias far away
    if (paver > 0.0) {
      // running bond: 0.2 x 0.1 m bricks with grout lines, every brick a slightly different fired colour
      vec2 b = w / vec2(0.2, 0.1);
      b.x += step(1.0, mod(floor(b.y), 2.0)) * 0.5;
      vec2 cell = floor(b), f = fract(b);
      float grout = 1.0 - smoothstep(0.0, 0.06, min(min(f.x, 1.0 - f.x) * 2.0, min(f.y, 1.0 - f.y)));
      float tone = 0.86 + 0.24 * gdHash(cell);
      vec3 pc = c * tone * mix(1.0, 0.72, grout);
      c = mix(c, pc, paver * fade);
      c *= 1.0 - 0.1 * gdNoise(w / 3.0) * paver; // grime
    }
    if (asphalt > 0.0) {
      float g = gdNoise(w * 2.3) * 0.6 + gdNoise(w * 9.0) * 0.4;
      c *= mix(1.0, 0.9 + 0.2 * g, asphalt * (0.4 + 0.6 * fade));
      // repair patches: blocky darker rectangles here and there
      vec2 pcell = floor(w / vec2(4.0, 2.5));
      float patchy = step(0.9, gdHash(pcell)) * asphalt;
      vec2 pf = fract(w / vec2(4.0, 2.5));
      patchy *= step(0.15, pf.x) * step(pf.x, 0.85) * step(0.2, pf.y) * step(pf.y, 0.8);
      c = mix(c, c * vec3(0.9, 0.92, 0.95), patchy); // a slightly fresher, bluer-black patch
      // lighter dusty tyre lanes
      c = mix(c, c * 1.08 + 0.01, smoothstep(0.55, 0.8, gdNoise(w / 7.0)) * asphalt * 0.6);
    }
    vec4 wm = gdWear(w);
    c = gdLitter(c, w, wm.g * 0.7 * up * (paver + asphalt));
    diffuseColor.rgb = c;
  }`);
}
