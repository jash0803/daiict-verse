import * as THREE from 'three';

/**
 * Soft round contact shadows ("blobs") on the ground under people, animals, the player and trees.
 * Works on every quality tier: Low has no shadow map, so this is what keeps things from floating there,
 * and on Medium/High it adds the dark contact the shadow map is too soft and coarse to give.
 * Two draw calls total: a static mesh (trees, set once) and a dynamic one (movers, refilled every frame).
 */
export interface BlobSpot { y?: number; x: number; z: number; r: number; a?: number }

let tex: THREE.CanvasTexture | null = null;
function blobTexture() {
  if (tex) return tex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  // alphaMap reads the green channel, so paint an opaque grey ramp (a transparent canvas loses its colour at alpha 0).
  grad.addColorStop(0, '#fff');
  grad.addColorStop(0.4, '#b0b0b0');
  grad.addColorStop(0.75, '#3a3a3a');
  grad.addColorStop(1, '#000');
  g.fillStyle = '#000';
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  tex = new THREE.CanvasTexture(c);
  return tex;
}

function blobMesh(max: number, opacity: number, name: string) {
  const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    color: '#000000', alphaMap: blobTexture(), transparent: true, opacity, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  const m = new THREE.InstancedMesh(geo, mat, max);
  m.name = name;
  m.count = 0;
  m.frustumCulled = false;
  m.renderOrder = 2;
  return m;
}

const _m = new THREE.Matrix4();

export class BlobShadows {
  readonly group = new THREE.Group();
  private dyn: THREE.InstancedMesh;
  private stat: THREE.InstancedMesh | null = null;

  constructor(private groundAt: (x: number, z: number) => number, maxDynamic = 400) {
    this.group.name = 'blob-shadows';
    this.dyn = blobMesh(maxDynamic, 0.5, 'blobs:dynamic');
    this.group.add(this.dyn);
  }

  /** Static blobs (trees): call once. */
  setStatic(spots: (BlobSpot & { id?: number })[], opacity = 0.5) {
    if (this.stat) { this.group.remove(this.stat); this.stat.dispose(); }
    const m = blobMesh(spots.length, opacity, 'blobs:static');
    spots.forEach((s, i) => m.setMatrixAt(i, _m.makeScale(s.r * 2, 1, s.r * 2).setPosition(s.x, this.groundAt(s.x, s.z) + 0.03, s.z)));
    m.count = spots.length;
    m.instanceMatrix.needsUpdate = true;
    if (spots.every((s) => s.id !== undefined)) m.userData.treeIds = spots.map((s) => s.id!); // Quality thins by id
    this.stat = m;
    this.group.add(m);
  }

  /** Refill the dynamic blobs from every source; only spots within `range` of the camera are drawn. */
  update(sources: Iterable<BlobSpot>[], cx: number, cz: number, range = 90) {
    const m = this.dyn, max = m.instanceMatrix.count, r2 = range * range;
    let n = 0;
    for (const src of sources) {
      for (const s of src) {
        if (n >= max) break;
        const dx = s.x - cx, dz = s.z - cz;
        if (dx * dx + dz * dz > r2) continue;
        const d = s.r * 2;
        m.setMatrixAt(n++, _m.makeScale(d, 1, d).setPosition(s.x, (s.y ?? this.groundAt(s.x, s.z)) + 0.035, s.z));
      }
    }
    m.count = n;
    m.instanceMatrix.needsUpdate = true;
  }
}
