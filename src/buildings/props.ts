/**
 * Campus-wide instanced street furniture. Modules call props.add('bench', x, z, rotY) and everything of
 * one kind becomes a single InstancedMesh (one draw call for the whole campus).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALETTE } from './kit';

type Part = { g: THREE.BufferGeometry; color: string };
const B = (w: number, h: number, d: number, x: number, y: number, z: number, color: string, rx = 0): Part => ({
  g: new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z),
  color,
});
const C = (r: number, h: number, x: number, y: number, z: number, color: string, seg = 8): Part => ({
  g: new THREE.CylinderGeometry(r, r, h, seg).translate(x, y, z),
  color,
});

/** Frame paint of the stand cycles; the ridden bicycle borrows it when you take one. */
export const PARKED_CYCLE_COLOR = '#2f5f9a';

/** Prop kinds. Local frame: +z is "front", y = 0 is the ground. */
const KINDS = {
  /** Pedestrian lamp post, ~4 m. Head glows at night. */
  lampPost: () => [C(0.06, 4, 0, 2, 0, '#3a3d42'), B(0.5, 0.12, 0.5, 0, 4.05, 0, '#3a3d42')],
  /** Road streetlight, ~7 m with an arm reaching over the road towards +z. */
  streetLight: () => [C(0.09, 7, 0, 3.5, 0, '#5c6168'), B(0.08, 0.08, 1.6, 0, 6.95, 0.8, '#5c6168')],
  bench: () => [
    B(1.6, 0.08, 0.45, 0, 0.45, 0, PALETTE.wood), B(1.6, 0.4, 0.06, 0, 0.75, -0.2, PALETTE.wood),
    B(0.08, 0.45, 0.4, -0.7, 0.22, 0, '#3a3d42'), B(0.08, 0.45, 0.4, 0.7, 0.22, 0, '#3a3d42'),
  ],
  planter: () => [C(0.45, 0.6, 0, 0.3, 0, '#b9a88a', 10), { g: new THREE.IcosahedronGeometry(0.55, 0).scale(1, 0.8, 1).translate(0, 0.9, 0), color: '#5d8a3f' }],
  cycleStand: () => [B(2.4, 0.06, 0.06, 0, 0.7, 0, '#7f858c'), ...[-1, -0.33, 0.33, 1].map((x) => B(0.05, 0.7, 0.05, x, 0.35, 0, '#7f858c'))],
  parkedCycle: () => [
    { g: new THREE.TorusGeometry(0.33, 0.035, 5, 12).rotateY(Math.PI / 2).translate(0, 0.365, -0.52), color: '#1d1d1d' },
    { g: new THREE.TorusGeometry(0.33, 0.035, 5, 12).rotateY(Math.PI / 2).translate(0, 0.365, 0.52), color: '#1d1d1d' },
    B(0.05, 0.05, 1.0, 0, 0.68, 0, PARKED_CYCLE_COLOR), B(0.45, 0.04, 0.04, 0, 0.98, -0.46, '#1d1d1d'), B(0.18, 0.05, 0.25, 0, 0.92, 0.3, '#1d1d1d'),
  ],
  parkedBike: () => [
    { g: new THREE.TorusGeometry(0.3, 0.07, 5, 12).rotateY(Math.PI / 2).translate(0, 0.37, -0.6), color: '#1d1d1d' },
    { g: new THREE.TorusGeometry(0.3, 0.07, 5, 12).rotateY(Math.PI / 2).translate(0, 0.37, 0.6), color: '#1d1d1d' },
    B(0.35, 0.35, 1.1, 0, 0.67, 0, '#9a2a24'), B(0.3, 0.12, 0.6, 0, 0.91, 0.15, '#1d1d1d'), B(0.6, 0.05, 0.05, 0, 1.1, -0.5, '#1d1d1d'),
  ],
  bollard: () => [C(0.1, 0.8, 0, 0.4, 0, '#d8d2c6', 8), C(0.105, 0.1, 0, 0.65, 0, PALETTE.yellow, 8)],
  dustbin: () => [C(0.25, 0.8, 0, 0.4, 0, '#2f6a3c', 10)],
  signPost: () => [C(0.04, 2.2, 0, 1.1, 0, '#5c6168'), B(0.9, 0.35, 0.04, 0, 2.05, 0, PALETTE.accent)],
  /** Split-AC outdoor unit (0.85 × 0.6 × 0.32 m), fan grille on the front (+z). Back face at z = -0.16: wall-mount ~0.2 m out from the wall with y = mounting height, or stand on a roof. */
  acUnit: () => [
    B(0.85, 0.6, 0.32, 0, 0.3, 0, '#e6e3dc'),
    { g: new THREE.CylinderGeometry(0.2, 0.2, 0.02, 10).rotateX(Math.PI / 2).translate(0.13, 0.3, 0.165), color: '#4a4d52' },
    B(0.04, 0.04, 0.4, -0.32, -0.02, -0.02, '#7f858c'), B(0.04, 0.04, 0.4, 0.32, -0.02, -0.02, '#7f858c'),
  ],
} satisfies Record<string, () => Part[]>;
export type PropKind = keyof typeof KINDS;

/** Kinds that get a separate emissive "glow" instance at night. */
const GLOW: Partial<Record<PropKind, () => THREE.BufferGeometry>> = {
  lampPost: () => new THREE.BoxGeometry(0.4, 0.12, 0.4).translate(0, 3.93, 0),
  streetLight: () => new THREE.BoxGeometry(0.35, 0.1, 0.7).translate(0, 6.88, 1.45),
};

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);

/** Pools of light on the ground under each glowing head at night: [local head x, z, pool radius]. */
const POOL: Partial<Record<PropKind, [number, number, number]>> = { lampPost: [0, 0, 3.6], streetLight: [0, 1.45, 6.5] };
function poolTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, '#fff');
  grad.addColorStop(0.35, '#9a9a9a');
  grad.addColorStop(0.7, '#2a2a2a');
  grad.addColorStop(1, '#000');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function build(kind: PropKind): THREE.BufferGeometry {
  const parts = KINDS[kind]();
  const geos = parts.map(({ g, color }) => {
    const ng = g.index ? g.toNonIndexed() : g;
    ng.deleteAttribute('uv');
    const c = new THREE.Color(color);
    const n = ng.getAttribute('position').count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
    ng.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return ng;
  });
  return mergeGeometries(geos);
}

export type PropItem = { x: number; z: number; rotY: number; s: number; y: number };

export class Props {
  private items = new Map<PropKind, PropItem[]>();
  private meshes = new Map<PropKind, THREE.InstancedMesh>();
  private glowMat = new THREE.MeshLambertMaterial({ color: '#fff3d6', emissive: '#ffd9a0', emissiveIntensity: 0 });
  /** Additive warm light pools on the ground (one draw for every lamp on campus). */
  private poolMat = new THREE.MeshBasicMaterial({
    color: '#ffc477', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6,
  });

  /** rotY uses three.js convention: local +z (front) ends up pointing at (sin rotY, cos rotY). */
  add(kind: PropKind, x: number, z: number, rotY = 0, s = 1, y = 0) {
    (this.items.get(kind) ?? this.items.set(kind, []).get(kind)!).push({ x, z, rotY, s, y });
  }

  count(kind?: PropKind) {
    if (kind) return this.items.get(kind)?.length ?? 0;
    let n = 0;
    for (const l of this.items.values()) n += l.length;
    return n;
  }

  /** Every placement of `kind`, in instance order (index i = instance i of `mesh(kind)`). */
  list(kind: PropKind): readonly PropItem[] { return this.items.get(kind) ?? []; }

  /** The built InstancedMesh for `kind` (after build()). */
  mesh(kind: PropKind) { return this.meshes.get(kind); }

  /** Move instance `i` of `kind` (no glow kinds), or hide it with `null`. */
  place(kind: PropKind, i: number, at: { x: number; z: number; rotY: number } | null) {
    const mesh = this.meshes.get(kind), p = this.items.get(kind)?.[i];
    if (!mesh || !p) return;
    if (at) Object.assign(p, { x: at.x, z: at.z, rotY: at.rotY });
    _q.setFromAxisAngle(_up, p.rotY);
    mesh.setMatrixAt(i, _m.compose(_v.set(p.x, p.y, p.z), _q, _s.setScalar(at ? p.s : 0)));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere(); // a cycle can be dropped anywhere on campus; keep culling honest
  }

  /** Build all instanced meshes. Call once after every module has added its props. */
  build(): THREE.Group {
    const group = new THREE.Group();
    group.name = 'props';
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const pools: THREE.Matrix4[] = [];
    for (const [kind, list] of this.items) {
      if (!list.length) continue;
      const pool = POOL[kind];
      if (pool) {
        for (const p of list) {
          const [hx, hz, r] = pool, c = Math.cos(p.rotY), sn = Math.sin(p.rotY);
          const x = p.x + (hx * c + hz * sn) * p.s, z = p.z + (-hx * sn + hz * c) * p.s;
          pools.push(new THREE.Matrix4().makeScale(r * 2, 1, r * 2).setPosition(x, p.y + 0.19, z));
        }
      }
      const mesh = new THREE.InstancedMesh(build(kind), new THREE.MeshLambertMaterial({ vertexColors: true }), list.length);
      mesh.name = `props:${kind}`;
      list.forEach((p, i) => mesh.setMatrixAt(i, m.compose(v.set(p.x, p.y, p.z), q.setFromAxisAngle(up, p.rotY), s.setScalar(p.s))));
      mesh.castShadow = true;
      group.add(mesh);
      this.meshes.set(kind, mesh);
      const glow = GLOW[kind];
      if (glow) {
        const gm = new THREE.InstancedMesh(glow(), this.glowMat, list.length);
        gm.name = `props:${kind}:glow`;
        list.forEach((p, i) => gm.setMatrixAt(i, m.compose(v.set(p.x, p.y, p.z), q.setFromAxisAngle(up, p.rotY), s.setScalar(p.s))));
        group.add(gm);
      }
    }
    if (pools.length) {
      this.poolMat.alphaMap = poolTexture();
      const pm = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), this.poolMat, pools.length);
      pools.forEach((mm, i) => pm.setMatrixAt(i, mm));
      pm.name = 'props:lightPools';
      pm.renderOrder = 3;
      pm.visible = false;
      group.add(pm);
      this.pools = pm;
    }
    return group;
  }

  private pools: THREE.InstancedMesh | null = null;

  setNight(night: number) {
    this.glowMat.emissiveIntensity = night * 1.6;
    this.poolMat.opacity = Math.max(0, night - 0.2) * 0.5;
    if (this.pools) this.pools.visible = night > 0.2;
  }
}
