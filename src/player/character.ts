import * as THREE from 'three';

export interface Look { shirt: string; skin: string; pants: string }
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
  const skin = mat(look.skin), shirt = mat(look.shirt), pants = mat(look.pants);
  const shoe = mat('#2b2622'), hairM = mat('#2a1d16'), bagM = mat('#2e3b4e');

  const box = (w: number, h: number, d: number, m: THREE.Material, y = -h / 2, z = 0) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(0, y, z);
    return mesh;
  };
  const joint = (x: number, y: number, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); return g; };

  // body: everything above the ground; bobs, leans and banks as a unit.
  const body = new THREE.Group();
  root.add(body);

  const pelvis = joint(0, HIP_Y);
  pelvis.add(box(0.44, 0.2, 0.26, pants, 0));
  body.add(pelvis);

  const makeLeg = (x: number) => {
    const hip = joint(x, -0.04);
    hip.add(box(0.19, THIGH, 0.2, pants));
    const knee = joint(0, -THIGH);
    knee.add(box(0.17, SHIN, 0.18, pants));
    const ankle = joint(0, -SHIN);
    ankle.add(box(0.17, 0.08, 0.3, shoe, -0.04, -0.05));
    knee.add(ankle);
    hip.add(knee);
    pelvis.add(hip);
    return { hip, knee, ankle };
  };
  const legL = makeLeg(-0.12), legR = makeLeg(0.12);

  // spine pivots at the waist so the chest can twist against the hips.
  const spine = joint(0, 0.08);
  pelvis.add(spine);
  const chest = box(0.5, 0.56, 0.28, shirt, 0.28);
  spine.add(chest);
  const bag = box(0.36, 0.42, 0.14, bagM, 0.3, 0.21);
  spine.add(bag);

  const neck = joint(0, 0.58);
  spine.add(neck);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), skin);
  head.position.y = 0.17;
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), hairM);
  hair.position.y = 0.21;
  const nose = box(0.05, 0.06, 0.06, skin, 0.15, -0.17);
  neck.add(head, hair, nose);

  // Helmet for the scooter (it's the law, even on campus).
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.21, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), mat('#d8d4cc'));
  helmet.position.y = 0.19;
  helmet.visible = false;
  neck.add(helmet);

  const makeArm = (x: number) => {
    const shoulder = joint(x, 0.5);
    shoulder.add(box(0.13, UPPER_ARM, 0.14, shirt));
    const elbow = joint(0, -UPPER_ARM);
    elbow.add(box(0.11, FOREARM, 0.12, skin));
    elbow.add(box(0.11, 0.1, 0.12, skin, -FOREARM - 0.04));
    shoulder.add(elbow);
    spine.add(shoulder);
    return { shoulder, elbow };
  };
  const armL = makeArm(-0.33), armR = makeArm(0.33);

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

        // Vertical bob: lowest as the foot lands, highest passing over it.
        const bob = (Math.abs(s) * -1 + 0.5) * (0.035 + runW * 0.05) * walkW;
        const jumpHeight = jumpTime < 0 ? 0 : 4.2 * jumpTime * (0.52 - jumpTime);
        body.position.y = bob + (1 - walkW) * breathe * 0.006 - runW * 0.04 + jumpHeight;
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
