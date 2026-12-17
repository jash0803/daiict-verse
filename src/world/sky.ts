import * as THREE from 'three';

/**
 * Sky dome: gradient, sun disc + glow, dusty horizon haze, drifting fbm clouds, moon and stars. One draw call.
 *
 * Colours come from the scene, so main.ts (day/night) and weather.ts (tints, lightning) keep driving them:
 * - horizon = `scene.fog.color`, zenith = `scene.background`. Read every frame, after weather has tinted them.
 * - three.js applies fog *after* tone mapping and the sRGB conversion, so fogged geometry shows the fog colour's raw
 *   linear numbers. The dome writes the horizon the same raw way, so the far ground melts into the sky with no seam.
 *   The zenith is sRGB-encoded (like a Color background is), so the overhead sky looks as it always did.
 */
const VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww; // always on the far plane
}`;

const FRAG = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uSunDir;
uniform vec3 uMoonDir;
uniform float uDay;
uniform float uDusk;
uniform float uCover;
uniform float uTime;
varying vec3 vDir;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + vec2(17.1, 9.3); a *= 0.5; }
  return v;
}
vec3 toSRGB(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }

void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  float up = max(h, 0.0);

  // Gradient: haze hugs the horizon (Gujarat's dusty air), clean colour overhead.
  vec3 zen = toSRGB(uZenith);
  vec3 hor = uHorizon;
  vec3 col = mix(hor, zen, pow(smoothstep(0.0, 0.62, up), 0.55));

  // Sun: wide warm glow (stronger toward the horizon and at dusk) + a tight disc.
  float sd = max(dot(d, uSunDir), 0.0);
  vec3 glowCol = mix(vec3(1.0, 0.86, 0.62), vec3(1.0, 0.52, 0.24), uDusk);
  float glow = pow(sd, 6.0) * (0.22 + 0.5 * uDusk) + pow(sd, 48.0) * 0.35;
  glow *= mix(1.0, 1.6, 1.0 - up);
  // Dusk: the whole horizon band on the sun's side warms up.
  float side = 0.5 + 0.5 * dot(normalize(d.xz + 1e-4), normalize(uSunDir.xz + 1e-4));
  col = mix(col, vec3(0.98, 0.62, 0.40), uDusk * side * (1.0 - smoothstep(0.0, 0.35, up)) * 0.55);
  float cover = clamp(uCover, 0.0, 1.0);
  float sunVis = uDay * (1.0 - cover * 0.85);
  col += glowCol * glow * sunVis;
  col = mix(col, vec3(1.0, 0.97, 0.9), smoothstep(0.9993, 0.9997, sd) * sunVis);

  // Night: stars (hashed cells on the dome) and the moon.
  float night = 1.0 - uDay;
  if (night > 0.01) {
    vec2 sp = d.xz / (d.y + 0.35) * 70.0;
    vec2 cell = floor(sp);
    float star = hash(cell);
    vec2 off = vec2(hash(cell + 7.1), hash(cell + 3.7)) - 0.5;
    float dist = length(fract(sp) - 0.5 - off * 0.6);
    float tw = 0.7 + 0.3 * sin(uTime * (1.5 + star * 3.0) + star * 40.0);
    float s = step(0.965, star) * smoothstep(0.09, 0.0, dist) * tw * smoothstep(0.05, 0.3, up);
    col += vec3(0.85, 0.9, 1.0) * s * night * (1.0 - cover);
    float md = dot(d, uMoonDir);
    float moon = smoothstep(0.99955, 0.9997, md);
    col += vec3(0.25, 0.28, 0.35) * pow(max(md, 0.0), 30.0) * night * 0.5;
    col = mix(col, vec3(0.92, 0.93, 0.86), moon * night * (1.0 - cover * 0.7));
  }

  // Clouds: fbm on a flat layer above the campus, drifting with the wind. Fade toward the horizon (aliasing + haze).
  if (h > 0.0) {
    vec2 cp = d.xz / (h + 0.08) * 1.6 + vec2(uTime * 0.012, uTime * 0.004);
    float n = fbm(cp);
    float th = mix(0.72, 0.28, cover);
    float c = smoothstep(th, th + 0.22, n) * smoothstep(0.02, 0.22, h);
    // Lit tops vs grey bellies; dusk paints them pink-orange, night keeps them faint grey-blue.
    float shade = smoothstep(th, th + 0.45, fbm(cp + vec2(0.06, 0.03)));
    float heavy = cover * cover; // rain/storm decks are grey all through, with slate bellies
    vec3 lit = mix(vec3(1.0, 0.99, 0.97), vec3(0.7, 0.73, 0.76), heavy);
    vec3 belly = mix(vec3(0.62, 0.66, 0.7), vec3(0.34, 0.37, 0.41), heavy);
    vec3 dayCloud = mix(lit, belly, shade * (0.4 + cover * 0.6));
    vec3 duskCloud = mix(vec3(1.0, 0.72, 0.55), vec3(0.55, 0.42, 0.48), shade);
    vec3 nightCloud = mix(vec3(0.16, 0.18, 0.24), vec3(0.08, 0.09, 0.12), shade);
    vec3 cc = mix(nightCloud, mix(dayCloud, duskCloud, uDusk), uDay);
    cc += glowCol * pow(sd, 8.0) * 0.4 * uDay; // silver lining near the sun
    // Overcast skies are mostly cloud: pull the cloud colour toward the (weather-tinted) sky.
    cc = mix(cc, mix(hor, zen, 0.5), cover * 0.35);
    col = mix(col, cc, c * (0.55 + 0.4 * cover));
  }

  // Below the horizon: exactly the fog colour, so fogged ground meets it without a line.
  col = mix(hor, col, smoothstep(-0.02, 0.015, h));
  gl_FragColor = vec4(col, 1.0);
}`;

export class Sky {
  readonly mesh: THREE.Mesh;
  /** 0 clear .. 1 overcast. Set by weather each frame. */
  cover = 0.3;
  private u = {
    uZenith: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uMoonDir: { value: new THREE.Vector3(0, 1, 0) },
    uDay: { value: 1 },
    uDusk: { value: 0 },
    uCover: { value: 0.3 },
    uTime: { value: 0 },
  };

  constructor() {
    const mat = new THREE.ShaderMaterial({
      uniforms: this.u, vertexShader: VERT, fragmentShader: FRAG,
      side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 16), mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;
    this.mesh.name = 'sky';
    // Centre on whichever camera is rendering (the player camera moves after update() runs; photo mode has its own).
    this.mesh.onBeforeRender = (_r, _s, cam) => { this.mesh.position.copy(cam.position); this.mesh.updateMatrixWorld(); };
  }

  /** Sun direction and day/dusk amounts: call whenever main.ts recomputes the time of day. */
  setTime(hour: number, sunDir: THREE.Vector3, daylight: number, duskness: number) {
    this.u.uSunDir.value.copy(sunDir).normalize();
    this.u.uDay.value = daylight;
    this.u.uDusk.value = duskness;
    // A simple moon: rises in the east around 19:00, highest past midnight, sets in the west around 07:00.
    const a = Math.PI * THREE.MathUtils.clamp((((hour - 18.5 + 24) % 24)) / 12.5, 0.05, 0.95);
    this.u.uMoonDir.value.set(Math.cos(a) * 0.8, Math.sin(a) * 0.9, -0.35).normalize();
  }

  /** Every frame, after weather has tinted the scene colours. */
  update(scene: THREE.Scene, time: number) {
    if (scene.background instanceof THREE.Color) this.u.uZenith.value.copy(scene.background);
    const fog = scene.fog as THREE.Fog | null;
    if (fog) this.u.uHorizon.value.copy(fog.color);
    this.u.uCover.value = this.cover; // weather.ts already eases its blend
    this.u.uTime.value = time;
  }
}
