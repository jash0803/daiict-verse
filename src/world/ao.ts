import * as THREE from 'three';
import type { Campus } from './types';
import { offsetRing } from '../buildings/kit';

/**
 * Cheap ambient occlusion, no extra passes, no textures:
 * - `addGroundAO(material)`: walls darken within ~1.4 m of the ground (contact), tall walls get slightly darker toward
 *   their base (less sky), and downward-facing surfaces (eave soffits, slab undersides, chajja bellies) go darker.
 *   Done per pixel from world height and normal, so big two-triangle walls get a crisp band, not a smeared gradient.
 *   Floors and roofs (normal pointing up) are left alone.
 * - `footprintAO(campus, groundAt)`: a soft dark ring on the ground hugging every building footprint. One draw call.
 */
export function addGroundAO<T extends THREE.Material>(material: T): T {
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    prev?.call(material, shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAOPos;\nvarying vec3 vAONrm;')
      .replace('#include <project_vertex>', `#include <project_vertex>
  #ifdef USE_INSTANCING
    vAOPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
    vAONrm = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
  #else
    vAOPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
    vAONrm = normalize(mat3(modelMatrix) * objectNormal);
  #endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAOPos;\nvarying vec3 vAONrm;')
      .replace('#include <color_fragment>', `#include <color_fragment>
  {
    vec3 n = normalize(vAONrm);
    float wall = 1.0 - abs(n.y);
    float contact = mix(0.6, 1.0, smoothstep(0.0, 1.4, vAOPos.y));
    float sky = mix(0.86, 1.0, smoothstep(0.0, 10.0, vAOPos.y));
    float ao = mix(1.0, contact * sky, wall);
    ao *= mix(1.0, 0.7, smoothstep(0.3, 0.9, -n.y));
    diffuseColor.rgb *= ao;
  }`);
  };
  const prevKey = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => prevKey() + '|groundAO';
  material.needsUpdate = true;
  return material;
}

/** Soft dark strip on the ground around each building footprint, draped over lawn and paths. */
export function footprintAO(campus: Campus, groundAt: (x: number, z: number) => number, width = 1.8, strength = 0.32): THREE.Mesh {
  const pos: number[] = [], col: number[] = [];
  const push = (x: number, z: number, a: number) => { pos.push(x, groundAt(x, z) + 0.02, z); col.push(0, 0, 0, a); };
  for (const b of campus.buildings) {
    const inner = b.footprint;
    if (inner.length < 3) continue;
    const outer = offsetRing(inner, -width);
    if (outer === inner) continue; // degenerate ring (offsetRing gave up)
    for (let i = 0; i < inner.length; i++) {
      const j = (i + 1) % inner.length;
      const [ax, az] = inner[i], [bx, bz] = inner[j], [cx, cz] = outer[j], [dx, dz] = outer[i];
      // Subdivide long edges so the strip follows path/lawn height changes.
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 2.5));
      for (let s = 0; s < steps; s++) {
        const t0 = s / steps, t1 = (s + 1) / steps;
        const i0x = ax + (bx - ax) * t0, i0z = az + (bz - az) * t0, i1x = ax + (bx - ax) * t1, i1z = az + (bz - az) * t1;
        const o0x = dx + (cx - dx) * t0, o0z = dz + (cz - dz) * t0, o1x = dx + (cx - dx) * t1, o1z = dz + (cz - dz) * t1;
        push(i0x, i0z, strength); push(o0x, o0z, 0); push(i1x, i1z, strength);
        push(i1x, i1z, strength); push(o0x, o0z, 0); push(o1x, o1z, 0);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  const m = new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'footprint-ao';
  mesh.renderOrder = 1;
  return mesh;
}
