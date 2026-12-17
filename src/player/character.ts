import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export interface Look { shirt: string; skin: string; pants: string; /** Graduating year, printed "CLASS OF …" on the hoodie's back. */ batch?: number }

/** College-hoodie print on a shirt-coloured canvas: "DA-IICT / ESTD.2001" on the front, "CLASS OF / <year>" on the back. */
function hoodiePrint(shirt: string, top: string, bottom: string, topSize: number, bottomSize: number, y: number) {
  const W = 250, H = 280; // same aspect as the chest box face (0.5 × 0.56)
  const c = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const g = c.getContext('2d')!;
  g.fillStyle = shirt; g.fillRect(0, 0, W, H);
  const col = new THREE.Color(shirt);
  const light = 0.2126 * col.r + 0.7152 * col.g + 0.0722 * col.b > 0.5; // white shirt gets navy ink
  g.fillStyle = light ? '#1f2a44' : '#f4f1ea';
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.font = `900 ${topSize}px 'Arial Black', Impact, 'DM Sans', sans-serif`;
  g.fillText(top, W / 2, y, W - 24);
  g.font = `800 ${bottomSize}px 'Arial Black', Impact, 'DM Sans', sans-serif`;
  g.fillText(bottom, W / 2, y + bottomSize + 10, W - 24);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return new THREE.MeshLambertMaterial({ map: tex });
}
export type Vehicle = 'foot' | 'cycle' | 'scooter';

/** Per-mode movement feel: top speeds (m/s), acceleration, braking and steering. */
export const MOVE: Record<Vehicle, { walk: number; sprint: number; accel: number; brake: number; coast: number; turn: number; radius: number }> = {
  foot:    { walk: 3.4, sprint: 6.2, accel: 9,   brake: 14, coast: 12,  turn: 11,  radius: 0.4 },
  cycle:   { walk: 8,   sprint: 11,  accel: 3.6, brake: 9,  coast: 1.6, turn: 2.8, radius: 0.5 },
  scooter: { walk: 15,  sprint: 21,  accel: 6.5, brake: 13, coast: 3,   turn: 2.3, radius: 0.6 },
};

// Rig dimensions (metres).
const HIP_Y = 0.9, THIGH = 0.45, SHIN = 0.42, UPPER_ARM = 0.3, FOREARM = 0.28;
/** Your own cycle's paint (the one C conjures away from any stand). */
const BIKE_COLOR = '#b23a2e';
/** Tyre tube radii: each vehicle is lifted by its tyre so the wheels rest on the ground, not in it. */
const CYCLE_TYRE = 0.035, SCOOTER_TYRE = 0.08;
const CYCLE_SEAT = 0.98 + CYCLE_TYRE, SCOOTER_SEAT = 0.86 + SCOOTER_TYRE;

/**
 * Low-poly student built from primitives (no model files), with a jointed rig
 * (hips, knees, ankles, shoulders, elbows, neck) so walking, running, pedalling
 * and riding all read as real body motion rather than swinging sticks.
 */
export function makeCharacter(look: Look) {
  const root = new THREE.Group();
  const mat = (c: string) => new THREE.MeshLambertMaterial({ color: c });
  const shade = (c: string, k: number) => '#' + new THREE.Color(c).multiplyScalar(k).getHexString();
  const skin = mat(look.skin), shirt = mat(look.shirt), pants = mat(look.pants);
  const shirtDark = mat(shade(look.shirt, 0.82)); // ribbed cuffs, waistband, pocket and hood lining
  const pantsSeam = mat(shade(look.pants, 0.8));
  const shoe = mat('#2b2622'), soleM = mat('#ecebe6'), hairM = mat('#1e1510'), eyeM = mat('#1a1411'), lipM = mat(shade(look.skin, 0.78));
  const stringM = mat('#f1eee6');

  const at = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number) => { o.position.set(x, y, z); return o; };
  const box = (w: number, h: number, d: number, m: THREE.Material, y = -h / 2, z = 0) => at(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m), 0, y, z);
  const rbox = (w: number, h: number, d: number, r: number, m: THREE.Material | THREE.Material[]) => new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, r), m);
  /** A limb segment hanging down from its joint: capsule of total length `len`, slightly squashed front-to-back. */
  const limb = (r: number, len: number, m: THREE.Material, depth = 1) => {
    const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(0.01, len - 2 * r), 4, 10), m);
    mesh.position.y = -len / 2; mesh.scale.z = depth;
    return mesh;
  };
  const ball = (r: number, m: THREE.Material, ws = 12, hs = 10) => new THREE.Mesh(new THREE.SphereGeometry(r, ws, hs), m);
  const joint = (x: number, y: number, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); return g; };

  // body: everything above the ground; bobs, leans and banks as a unit.
  const body = new THREE.Group();
  root.add(body);

  // Hips: jeans with a belt line where the hoodie hem sits.
  const pelvis = joint(0, HIP_Y);
  pelvis.add(at(rbox(0.38, 0.2, 0.24, 0.07, pants), 0, -0.01, 0));
  body.add(pelvis);

  const makeLeg = (x: number) => {
    const hip = joint(x, -0.04);
    hip.add(limb(0.095, THIGH + 0.04, pants, 1.05));
    const knee = joint(0, -THIGH);
    knee.add(ball(0.08, pants, 10, 8));
    knee.add(limb(0.078, SHIN + 0.02, pants));
    knee.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.084, 0.088, 0.06, 10), pantsSeam), 0, -SHIN + 0.04, 0)); // hem
    const ankle = joint(0, -SHIN);
    // Sneaker: rounded upper on a white sole. `sole` is the planting reference (its box is measured every frame).
    const sole = box(0.15, 0.08, 0.3, shoe, -0.04, -0.05);
    sole.visible = false;
    ankle.add(sole);
    ankle.add(at(rbox(0.14, 0.085, 0.27, 0.04, shoe), 0, -0.035, -0.055));
    ankle.add(at(rbox(0.152, 0.03, 0.3, 0.012, soleM), 0, -0.065, -0.05));
    ankle.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.075, 0.07, 10), shoe), 0, 0.0, 0)); // collar
    knee.add(ankle);
    hip.add(knee);
    pelvis.add(hip);
    return { hip, knee, ankle, sole };
  };
  const legL = makeLeg(-0.11), legR = makeLeg(0.11);

  // spine pivots at the waist so the chest can twist against the hips.
  const spine = joint(0, 0.08);
  pelvis.add(spine);
  // The shirt is the DA-IICT college hoodie. Box faces: +x, −x, +y, −y, +z (back), −z (front, the nose side).
  const batch = look.batch ?? new Date().getFullYear();
  const front = hoodiePrint(look.shirt, 'DA-IICT', 'ESTD.2001', 58, 26, 112);
  const back = hoodiePrint(look.shirt, 'CLASS OF', String(batch), 40, 72, 104);
  // Torso: a rounded block, a little broader at the shoulders than the waist.
  const torsoGeo = new RoundedBoxGeometry(0.46, 0.56, 0.25, 3, 0.07);
  const tp = torsoGeo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < tp.count; i++) {
    const k = 0.9 + 0.1 * THREE.MathUtils.clamp((tp.getY(i) + 0.28) / 0.56, 0, 1); // 0.9 at the hem → 1 at the shoulders
    tp.setX(i, tp.getX(i) * k);
  }
  torsoGeo.computeVertexNormals();
  const chest = at(new THREE.Mesh(torsoGeo, [shirt, shirt, shirt, shirt, back, front]), 0, 0.29, 0);
  spine.add(chest);
  spine.add(at(rbox(0.43, 0.07, 0.25, 0.03, shirtDark), 0, 0.03, 0)); // ribbed hem
  spine.add(at(rbox(0.3, 0.13, 0.025, 0.012, shirtDark), 0, 0.12, -0.128)); // kangaroo pocket
  // Hood: a soft roll lying on the shoulders behind the neck, with drawstrings hanging down the front.
  const hood = at(new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.055, 8, 16, Math.PI * 1.35), shirt), 0, 0.57, 0.02);
  hood.rotation.set(Math.PI / 2, 0, Math.PI * 0.82);
  hood.scale.set(1.25, 1.15, 1);
  spine.add(hood);
  for (const sx of [-0.045, 0.045]) {
    const str = at(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.17, 5), stringM), sx, 0.47, -0.132);
    str.rotation.z = sx * 0.6;
    spine.add(str, at(ball(0.012, stringM, 6, 4), sx * 1.1, 0.385, -0.133));
  }

  const neck = joint(0, 0.58);
  spine.add(neck);
  neck.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.066, 0.12, 10), skin), 0, 0.02, 0));
  // Head: an egg (taller than wide), jaw, ears, eyes, brows, nose and mouth so it reads as a face, not a ball.
  const head = at(ball(0.145, skin, 16, 12), 0, 0.2, 0);
  head.scale.set(0.92, 1.12, 1);
  const jaw = at(ball(0.11, skin, 12, 8), 0, 0.13, -0.035);
  jaw.scale.set(1, 0.8, 1);
  const face = new THREE.Group();
  for (const sx of [-1, 1]) {
    const ear = at(ball(0.035, skin, 8, 6), sx * 0.134, 0.19, 0.005);
    ear.scale.set(0.45, 1, 0.75);
    const eye = at(ball(0.017, eyeM, 8, 6), sx * 0.05, 0.215, -0.13);
    const brow = at(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.012, 0.015), hairM), sx * 0.05, 0.248, -0.133);
    brow.rotation.z = -sx * 0.12;
    face.add(ear, eye, brow);
  }
  const noseGeo = new THREE.ConeGeometry(0.024, 0.06, 4);
  const nose = at(new THREE.Mesh(noseGeo, skin), 0, 0.175, -0.15);
  nose.rotation.x = -0.35;
  const mouth = at(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.01, 0.01), lipM), 0, 0.128, -0.128);
  face.add(nose, mouth);
  // Hair: a cap over the top and back, a fringe over the forehead and short sideburns.
  const hair = new THREE.Group();
  // Cap stops above the brows; the back half drops lower to the nape.
  const cap = at(new THREE.Mesh(new THREE.SphereGeometry(0.153, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.4), hairM), 0, 0.205, 0.006);
  cap.scale.set(0.95, 1.14, 1.03);
  const nape = at(new THREE.Mesh(new THREE.SphereGeometry(0.152, 16, 6, 0, Math.PI, Math.PI * 0.38, Math.PI * 0.3), hairM), 0, 0.205, 0.008);
  nape.scale.set(0.95, 1.14, 1.03);
  const fringe = at(rbox(0.18, 0.035, 0.05, 0.015, hairM), 0.01, 0.29, -0.115);
  fringe.rotation.set(0.35, 0, -0.08);
  hair.add(cap, nape, fringe);
  for (const sx of [-1, 1]) hair.add(at(rbox(0.02, 0.06, 0.04, 0.008, hairM), sx * 0.13, 0.205, -0.025));
  neck.add(head, jaw, face, hair);

  // Helmet for the scooter (it's the law, even on campus).
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), mat('#d8d4cc'));
  helmet.position.y = 0.22;
  helmet.scale.set(0.95, 1.05, 1.05);
  helmet.visible = false;
  neck.add(helmet);

  const makeArm = (x: number) => {
    const shoulder = joint(x, 0.49);
    shoulder.add(ball(0.062, shirt, 10, 8));
    shoulder.add(limb(0.058, UPPER_ARM + 0.03, shirt));
    const elbow = joint(0, -UPPER_ARM);
    elbow.add(limb(0.052, FOREARM, shirt));
    elbow.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.05, 10), shirtDark), 0, -FOREARM + 0.03, 0)); // cuff
    // Hand: a palm with a thumb, slightly cupped toward the body.
    const hand = joint(0, -FOREARM - 0.005);
    const palm = at(rbox(0.06, 0.1, 0.085, 0.028, skin), 0, -0.045, 0);
    const thumb = at(limb(0.016, 0.055, skin), -Math.sign(x) * 0.028, -0.01, -0.03);
    thumb.rotation.z = Math.sign(x) * 0.5;
    hand.add(palm, thumb);
    elbow.add(hand);
    shoulder.add(elbow);
    spine.add(shoulder);
    return { shoulder, elbow };
  };
  const armL = makeArm(-0.27), armR = makeArm(0.27);

  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });

  const bike = makeBicycle();
  const scooter = makeScooter();
  bike.group.visible = scooter.group.visible = false;
  bike.group.position.y = CYCLE_TYRE;
  scooter.group.position.y = SCOOTER_TYRE;
  root.add(bike.group, scooter.group);

  // ---- animation state
  let stride = 0;      // walk-cycle phase (radians; 2π = two steps)
  let crank = 0;       // pedal phase
  let t = 0;           // idle clock
  let lean = 0, bank = 0, prevSpeed = 0;
  let vehicle: Vehicle = 'foot';
  let jumpTime = -1;

  const damp = (cur: number, target: number, rate: number, dt: number) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
  const sstep = (a: number, b: number, x: number) => { const k = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };

  // Foot planting: the leg chain (hip 0.86 − thigh − shin − shoe) ends ~9 cm below the root, and bent knees shorten
  // it further, so a fixed body height always sinks or floats. Instead, each frame the lowest shoe corner is measured
  // and the body is lifted so that sole sits exactly on the root (the ground).
  const corner = new THREE.Vector3(), rootInv = new THREE.Matrix4();
  const shoeBox = new THREE.Box3().setFromBufferAttribute(legL.sole.geometry.getAttribute('position') as THREE.BufferAttribute);
  function lowestSole() {
    root.updateWorldMatrix(true, true);
    rootInv.copy(root.matrixWorld).invert();
    let min = Infinity;
    for (const s of [legL.sole, legR.sole]) {
      for (let i = 0; i < 8; i++) {
        corner.set(i & 1 ? shoeBox.max.x : shoeBox.min.x, i & 2 ? shoeBox.max.y : shoeBox.min.y, i & 4 ? shoeBox.max.z : shoeBox.min.z)
          .applyMatrix4(s.matrixWorld).applyMatrix4(rootInv);
        if (corner.y < min) min = corner.y;
      }
    }
    return min;
  }

  function pose(p: { hipL: number; kneeL: number; ankleL: number; hipR: number; kneeR: number; ankleR: number; shL: number; elL: number; shR: number; elR: number }) {
    legL.hip.rotation.x = p.hipL; legL.knee.rotation.x = p.kneeL; legL.ankle.rotation.x = p.ankleL;
    legR.hip.rotation.x = p.hipR; legR.knee.rotation.x = p.kneeR; legR.ankle.rotation.x = p.ankleR;
    armL.shoulder.rotation.x = p.shL; armL.elbow.rotation.x = p.elL;
    armR.shoulder.rotation.x = p.shR; armR.elbow.rotation.x = p.elR;
  }

  return {
    root,
    setVehicle(v: Vehicle) {
      vehicle = v;
      if (v !== 'foot') jumpTime = -1;
      bike.group.visible = v === 'cycle';
      scooter.group.visible = v === 'scooter';
      helmet.visible = v === 'scooter';
      hair.visible = v !== 'scooter';
      armL.shoulder.rotation.z = armR.shoulder.rotation.z = 0;
      pelvis.position.z = 0;
      spine.rotation.set(0, 0, 0);
      body.position.set(0, 0, 0);
      body.rotation.set(0, 0, 0);
      bike.group.rotation.z = scooter.group.rotation.z = 0;
      lean = bank = 0;
    },
    /** Frame colour of the bicycle (a borrowed stand cycle keeps its own paint). */
    setBikeColor(c = BIKE_COLOR) { bike.frame.color.set(c); },
    jump() { if (vehicle === 'foot' && jumpTime < 0) jumpTime = 0; },
    /**
     * @param speed  current ground speed (m/s)
     * @param turnRate heading change (rad/s), for leaning into corners
     */
    animate(dt: number, speed: number, turnRate = 0) {
      t += dt;
      if (jumpTime >= 0) {
        jumpTime += dt;
        if (jumpTime >= 0.52) jumpTime = -1;
      }
      const accel = dt > 0 ? (speed - prevSpeed) / dt : 0;
      prevSpeed = speed;

      if (vehicle === 'foot') {
        // Step length grows with speed, so feet stay planted instead of sliding.
        const stepLen = THREE.MathUtils.clamp(0.45 + speed * 0.16, 0.45, 1.5);
        stride += (speed / stepLen) * Math.PI * dt;
        const s = Math.sin(stride), c = Math.cos(stride);
        const walkW = sstep(0.05, 2.2, speed);      // 0 idle → 1 walking
        const runW = sstep(3.8, 6, speed);          // 0 walking → 1 running

        const thighAmp = (0.42 + runW * 0.33) * walkW;
        const kneeSwing = (0.55 + runW * 0.85) * walkW; // knee folds as the leg swings through
        const swingL = Math.max(0, c), swingR = Math.max(0, -c);
        const hipL = s * thighAmp + runW * 0.12;
        const hipR = -s * thighAmp + runW * 0.12;
        const kneeL = -(0.06 * walkW + swingL * kneeSwing + runW * 0.25);
        const kneeR = -(0.06 * walkW + swingR * kneeSwing + runW * 0.25);

        const armAmp = (0.35 + runW * 0.5) * walkW;
        const elbowBase = 0.12 + walkW * 0.18 + runW * 1.05;
        const breathe = Math.sin(t * 1.9);
        pose({
          hipL, kneeL, ankleL: -(hipL + kneeL) * 0.7,
          hipR, kneeR, ankleR: -(hipR + kneeR) * 0.7,
          shL: -s * armAmp + breathe * 0.02 * (1 - walkW),
          shR: s * armAmp + breathe * 0.02 * (1 - walkW),
          elL: elbowBase + Math.max(0, -s) * 0.35 * walkW,
          elR: elbowBase + Math.max(0, s) * 0.35 * walkW,
        });
        armL.shoulder.rotation.z = -0.06 - runW * 0.08;
        armR.shoulder.rotation.z = 0.06 + runW * 0.08;

        const jumpHeight = jumpTime < 0 ? 0 : 4.2 * jumpTime * (0.52 - jumpTime);
        // Lean into speed and acceleration, bank into turns.
        lean = damp(lean, -(0.03 * walkW + runW * 0.17 + THREE.MathUtils.clamp(accel * 0.012, -0.06, 0.08)), 6, dt);
        bank = damp(bank, THREE.MathUtils.clamp(-turnRate * speed * 0.012, -0.22, 0.22), 6, dt);
        body.rotation.x = lean;
        body.rotation.z = bank + s * 0.035 * walkW;
        body.position.x = 0;
        pelvis.rotation.y = s * (0.12 + runW * 0.08) * walkW;
        spine.rotation.y = -s * (0.18 + runW * 0.1) * walkW;
        spine.rotation.x = 0;
        neck.rotation.x = -lean * 0.7;
        neck.rotation.y = -spine.rotation.y * 0.8 - pelvis.rotation.y * 0.8 + Math.sin(t * 0.35) * 0.25 * (1 - walkW);
        // Plant the lower shoe on the ground (the walk bob falls out of the leg geometry), then add the jump.
        body.position.y = 0;
        body.position.y = 0.005 - lowestSole() + jumpHeight;
        return;
      }

      // ---- riding: lean into corners like a two-wheeler.
      const lean2w = THREE.MathUtils.clamp(-turnRate * speed * 0.045, -0.45, 0.45);
      bank = damp(bank, lean2w, 5, dt);
      body.rotation.z = bank;
      pelvis.rotation.y = 0;
      spine.rotation.y = 0;
      neck.rotation.y = THREE.MathUtils.clamp(-turnRate * 0.25, -0.4, 0.4);

      if (vehicle === 'cycle') {
        bike.group.rotation.z = bank;
        bike.spin(speed, dt, turnRate);
        crank += speed * dt * 1.7;
        const effort = sstep(0.1, 1, speed);
        const a = crank, b = crank + Math.PI;
        // Two-segment pedal approximation: thigh rises as the knee folds.
        const leg = (ph: number) => ({ hip: 1.05 + Math.sin(ph) * 0.42, knee: -(1.15 + Math.sin(ph) * 0.55) });
        const L = effort > 0.01 ? leg(a) : { hip: 0.75, knee: -0.9 };
        const R = effort > 0.01 ? leg(b) : { hip: 1.1, knee: -1.6 };
        pose({
          hipL: L.hip, kneeL: L.knee, ankleL: -(L.hip + L.knee) * 0.6,
          hipR: R.hip, kneeR: R.knee, ankleR: -(R.hip + R.knee) * 0.6,
          shL: 1.1, elL: 0.35, shR: 1.1, elR: 0.35,
        });
        body.position.y = CYCLE_SEAT - HIP_Y + Math.abs(Math.sin(crank)) * 0.015 * effort;
        body.position.x = 0;
        pelvis.position.z = 0.24;
        lean = damp(lean, -0.32 - THREE.MathUtils.clamp(accel * 0.02, 0, 0.12), 5, dt);
        spine.rotation.x = lean;
        neck.rotation.x = -lean * 0.8;
        // Rocking side to side when pushing hard from standstill.
        body.rotation.z += Math.sin(crank) * 0.04 * THREE.MathUtils.clamp(accel * 0.25, 0, 1);
        return;
      }

      // scooter: upright, knees forward, feet flat on the floorboard.
      scooter.group.rotation.z = bank;
      scooter.spin(speed, dt, turnRate);
      pose({
        hipL: 1.5, kneeL: -1.7, ankleL: 0.2,
        hipR: 1.5, kneeR: -1.7, ankleR: 0.2,
        shL: 0.85, elL: 0.55, shR: 0.85, elR: 0.55,
      });
      // Engine buzz and a slight tuck at speed.
      body.position.y = SCOOTER_SEAT - HIP_Y + Math.sin(t * 60) * 0.003 * sstep(0, 3, speed);
      pelvis.position.z = 0.18;
      lean = damp(lean, -0.06 - sstep(10, 21, speed) * 0.12 + THREE.MathUtils.clamp(accel * -0.01, -0.06, 0.08), 5, dt);
      spine.rotation.x = lean;
      neck.rotation.x = -lean * 0.8;
    },
  };
}

/** A wheel in a pivot group so it can spin around its axle (local X). */
function makeWheel(r: number, tube: number, black: THREE.Material, hub: THREE.Material, z: number, spokes: number) {
  const axle = new THREE.Group();
  axle.position.set(0, r, z);
  const tyre = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 6, 20), black);
  tyre.rotation.y = Math.PI / 2;
  axle.add(tyre);
  for (let i = 0; i < spokes; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.015, r * 2 - tube, 0.015), hub);
    spoke.rotation.x = (i / spokes) * Math.PI;
    axle.add(spoke);
  }
  return axle;
}

function makeBicycle() {
  const g = new THREE.Group();
  const frame = new THREE.MeshLambertMaterial({ color: BIKE_COLOR });
  const black = new THREE.MeshLambertMaterial({ color: '#1d1d1d' });
  const steel = new THREE.MeshLambertMaterial({ color: '#9aa0a6' });
  const R = 0.34;
  const rear = makeWheel(R, 0.035, black, steel, 0.55, 4);
  const steer = new THREE.Group(); // fork + handlebar + front wheel turn together
  steer.position.set(0, 0, -0.55);
  const front = makeWheel(R, 0.035, black, steel, 0, 4);
  steer.add(front);
  const fork = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.72, 0.05), frame);
  fork.position.set(0, 0.68, 0.03);
  fork.rotation.x = -0.25;
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.05, 0.05), black);
  handle.position.set(0, 1.05, 0.12);
  steer.add(fork, handle);

  const p = (y1: number, z1: number, y2: number, z2: number) => {
    const len = Math.hypot(y2 - y1, z2 - z1);
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, len), frame);
    m.position.set(0, (y1 + y2) / 2, (z1 + z2) / 2);
    m.rotation.x = -Math.atan2(y2 - y1, z2 - z1);
    return m;
  };
  const top = p(0.85, 0.22, 0.88, -0.48);
  const down = p(0.36, 0.02, 0.85, -0.48);
  const seatTube = p(0.36, 0.02, 0.92, 0.24);
  const stay = p(0.36, 0.02, R, 0.55);
  const seatStay = p(0.88, 0.22, R, 0.55);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.26), black);
  seat.position.set(0, 0.95, 0.26);
  const crankArm = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.32, 0.04), steel);
  crankArm.position.set(0.14, 0.36, 0.02);
  g.add(rear, steer, top, down, seatTube, stay, seatStay, seat, crankArm);
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  return {
    group: g,
    frame,
    spin(speed: number, dt: number, turnRate: number) {
      rear.rotation.x -= (speed / R) * dt;
      front.rotation.x -= (speed / R) * dt;
      crankArm.rotation.x -= speed * dt * 1.7;
      steer.rotation.y = THREE.MathUtils.clamp(turnRate * 0.25, -0.5, 0.5);
    },
  };
}

function makeScooter() {
  const g = new THREE.Group();
  const body = new THREE.MeshLambertMaterial({ color: '#c8402f' });
  const black = new THREE.MeshLambertMaterial({ color: '#1b1b1b' });
  const grey = new THREE.MeshLambertMaterial({ color: '#6e7378' });
  const chrome = new THREE.MeshLambertMaterial({ color: '#c9ccd0' });
  const lamp = new THREE.MeshBasicMaterial({ color: '#fff6d8' });
  const tail = new THREE.MeshBasicMaterial({ color: '#d0281c' });
  const R = 0.24;
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rx = 0) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.rotation.x = rx;
    g.add(mesh);
    return mesh;
  };

  const rear = makeWheel(R, 0.08, black, grey, 0.58, 3);
  g.add(rear);
  // Floorboard, rear body panel with seat, front apron/leg-shield, headset.
  add(new THREE.BoxGeometry(0.42, 0.08, 0.62), grey, 0, 0.27, -0.12);
  add(new THREE.BoxGeometry(0.46, 0.34, 0.78), body, 0, 0.5, 0.42);
  add(new THREE.BoxGeometry(0.4, 0.12, 0.62), black, 0, 0.73, 0.36);        // seat
  add(new THREE.BoxGeometry(0.06, 0.08, 0.06), tail, 0, 0.55, 0.82);        // tail-light
  add(new THREE.BoxGeometry(0.5, 0.75, 0.1), body, 0, 0.62, -0.46, -0.18);  // leg shield
  add(new THREE.BoxGeometry(0.2, 0.3, 0.06), body, 0, 0.42, -0.56, -0.3);   // nose
  add(new THREE.BoxGeometry(0.4, 0.06, 0.12), body, 0, 0.32, 0.86);         // rear fender

  const steer = new THREE.Group();
  steer.position.set(0, 0, -0.62);
  const front = makeWheel(R, 0.08, black, grey, 0, 3);
  const fender = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.05, 0.42), body);
  fender.position.set(0, 0.5, 0);
  const column = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.6, 0.08), grey);
  column.position.set(0, 0.8, 0.06);
  column.rotation.x = -0.22;
  const headset = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.16), body);
  headset.position.set(0, 1.1, 0.13);
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.045, 0.045), chrome);
  bar.position.set(0, 1.12, 0.2);
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.04, 12), lamp);
  head.rotation.x = Math.PI / 2;
  head.position.set(0, 1.1, 0.04);
  const mirrors = [-1, 1].map((sx) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 0.02), chrome);
    m.position.set(sx * 0.3, 1.32, 0.18);
    return m;
  });
  steer.add(front, fender, column, headset, bar, head, ...mirrors);
  g.add(steer);
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  return {
    group: g,
    spin(speed: number, dt: number, turnRate: number) {
      rear.rotation.x -= (speed / R) * dt;
      front.rotation.x -= (speed / R) * dt;
      steer.rotation.y = THREE.MathUtils.clamp(turnRate * 0.18, -0.4, 0.4);
    },
  };
}
