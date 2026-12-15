import * as THREE from 'three';

export interface Look { shirt: string; skin: string; pants: string }

/** Low-poly student built from primitives (no model files). */
export function makeCharacter(look: Look) {
  const root = new THREE.Group();
  const mat = (c: string) => new THREE.MeshLambertMaterial({ color: c });
  const skin = mat(look.skin), shirt = mat(look.shirt), pants = mat(look.pants);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.6, 0.28), shirt);
  torso.position.y = 1.15;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), skin);
  head.position.y = 1.62;
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat('#2a1d16'));
  hair.position.y = 1.66;
  const bag = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.42, 0.14), mat('#2e3b4e'));
  bag.position.set(0, 1.18, 0.2);

  const limb = (w: number, h: number, m: THREE.Material, x: number, y: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), m);
    mesh.position.y = -h / 2;
    pivot.add(mesh);
    return pivot;
  };
  const legL = limb(0.18, 0.85, pants, -0.12, 0.85);
  const legR = limb(0.18, 0.85, pants, 0.12, 0.85);
  const armL = limb(0.13, 0.6, shirt, -0.33, 1.42);
  const armR = limb(0.13, 0.6, shirt, 0.33, 1.42);

  root.add(torso, head, hair, bag, legL, legR, armL, armR);
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });

  // Bicycle (hidden until mounted).
  const bike = makeBicycle();
  bike.visible = false;
  root.add(bike);

  let phase = 0;
  return {
    root,
    bike,
    animate(dt: number, speed: number, riding: boolean) {
      if (riding) {
        phase += dt * speed * 1.2;
        legL.rotation.x = Math.sin(phase) * 0.6 - 0.9;
        legR.rotation.x = -Math.sin(phase) * 0.6 - 0.9;
        armL.rotation.x = armR.rotation.x = -1.0;
        return;
      }
      phase += dt * speed * 2.2;
      const swing = Math.min(1, speed / 4) * 0.7;
      legL.rotation.x = Math.sin(phase) * swing;
      legR.rotation.x = -Math.sin(phase) * swing;
      armL.rotation.x = -Math.sin(phase) * swing * 0.8;
      armR.rotation.x = Math.sin(phase) * swing * 0.8;
    },
  };
}

function makeBicycle() {
  const g = new THREE.Group();
  const frame = new THREE.MeshLambertMaterial({ color: '#b23a2e' });
  const black = new THREE.MeshLambertMaterial({ color: '#1d1d1d' });
  for (const z of [-0.55, 0.55]) {
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.04, 6, 18), black);
    wheel.rotation.y = Math.PI / 2;
    wheel.position.set(0, 0.36, z);
    g.add(wheel);
  }
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1.1), frame);
  bar.position.set(0, 0.7, 0);
  const seatPost = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.45, 0.05), frame);
  seatPost.position.set(0, 0.72, 0.25);
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.05, 0.05), black);
  handle.position.set(0, 1.05, -0.5);
  const fork = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.7, 0.05), frame);
  fork.position.set(0, 0.7, -0.52);
  g.add(bar, seatPost, handle, fork);
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  return g;
}
