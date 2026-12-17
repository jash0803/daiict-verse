/**
 * Live weather for Gandhinagar (C1 `weather-live`).
 *
 * - Reads Open-Meteo `current` for DA-IICT (23.1884, 72.6279) every 15 minutes. Offline or on any
 *   error it silently keeps the last known state (cached in localStorage for 30 min), else "clear".
 * - Rain/storm: GPU-animated instanced rain streaks around the camera (1 draw call), darker sky,
 *   thicker fog and dimmer lights, lightning flashes in a storm, wet (darker) ground and paths,
 *   puddles on the footpaths (more of them in the monsoon, Jun–Sep), and NPC umbrellas (1 draw call).
 *   Students without an umbrella walk faster until it stops.
 * - Fog: short fog distance and a pale sky.
 * - HUD chip next to the clock: "🌧 28°" (the city is in the tooltip).
 * - Debug: `?weather=clear|rain|storm|fog` forces a state and skips the network.
 * - A3 (audio-ambience) tie-in: listen for `verse:weather` on `window` ({ kind, intensity }) for rain/thunder
 *   sounds; `lightning` fires as `verse:thunder` a moment after each flash.
 *
 * Sky integration: main.ts rewrites the sky every 30 s (new `scene.background` Color each time). Each
 * frame this module notices a fresh sky, snapshots it as the base, and layers the weather mix on top,
 * so day/night and weather never fight.
 */
import * as THREE from 'three';
import type { Campus } from './types';
import { mulberry32 } from './geo';

export type WeatherKind = 'clear' | 'cloudy' | 'fog' | 'rain' | 'storm';
export interface WeatherState { kind: WeatherKind; tempC: number | null; intensity: number; live: boolean }

const LAT = 23.1884, LON = 72.6279;
const API = `https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}&current=temperature_2m,weather_code,precipitation&timezone=Asia%2FKolkata`;
const REFRESH_S = 15 * 60;
const CACHE_KEY = 'daiict-verse:weather';
const CACHE_MAX_MS = 30 * 60 * 1000;
const ICON: Record<WeatherKind, string> = { clear: '☀️', cloudy: '⛅', fog: '🌫️', rain: '🌧️', storm: '⛈️' };
const NIGHT_ICON: Partial<Record<WeatherKind, string>> = { clear: '🌙', cloudy: '☁️' };

/** Per-kind look. `mix` is how far the sky/fog colours move toward `tint`. */
const LOOK: Record<WeatherKind, { tint: string; mix: number; light: number; near: number; far: number; wet: number }> = {
  clear: { tint: '#9cc7e8', mix: 0, light: 1, near: 120, far: 700, wet: 0 },
  cloudy: { tint: '#a9b2ba', mix: 0.3, light: 0.85, near: 110, far: 600, wet: 0 },
  fog: { tint: '#c4c8c8', mix: 0.8, light: 0.5, near: 4, far: 75, wet: 0.25 },
  rain: { tint: '#7c848c', mix: 0.78, light: 0.45, near: 40, far: 320, wet: 1 },
  storm: { tint: '#3e4650', mix: 0.8, light: 0.38, near: 25, far: 220, wet: 1 },
};

/** WMO weather code → our kinds (https://open-meteo.com/en/docs). */
export function kindFromCode(code: number, precip = 0): { kind: WeatherKind; intensity: number } {
  if (code >= 95) return { kind: 'storm', intensity: 1 };
  if (code === 45 || code === 48) return { kind: 'fog', intensity: 1 };
  if ((code >= 51 && code <= 67) || (code >= 71 && code <= 86)) {
    // Drizzle (51–57) is light; heavy showers (65, 67, 82) are heavy.
    const heavy = code === 65 || code === 67 || code === 82 || precip > 4;
    return { kind: 'rain', intensity: code < 60 ? 0.4 : heavy ? 1 : 0.7 };
  }
  if (code === 2 || code === 3) return { kind: 'cloudy', intensity: 1 };
  return { kind: 'clear', intensity: 0 };
}

const isMonsoon = () => { const m = new Date().getMonth(); return m >= 5 && m <= 8; }; // Jun–Sep

export interface WeatherOptions {
  scene: THREE.Scene;
  camera: THREE.Camera;
  campus: Campus;
  /** The flat campus meshes (world.group); ground and paths get a wet tint. */
  ground: THREE.Object3D;
  /** People: umbrellas follow them. Reads `dots()`, plus the per-person list when available. */
  people: { dots(): Iterable<{ x: number; z: number; role: string }> };
  /** Element the HUD chip goes into (the topbar-right). */
  hud: HTMLElement | null;
}

/** The internal person shape in src/npc/people.ts (read for stable umbrella colours and pace). */
interface PersonLike { i: number; x: number; z: number; hidden: boolean; role: string; pace: number }

const RAIN_BOX = 70; // metres around the camera
const RAIN_TOP = 40;

export class Weather {
  state: WeatherState = { kind: 'clear', tempC: null, intensity: 0, live: false };
  private forced: WeatherKind | null;
  private refetchIn = 0;
  private fetching = false;
  /** Smoothed 0..1 blend of the current look, so changes fade in over a few seconds. */
  private blend = { mix: 0, light: 1, near: 120, far: 700, rain: 0, wet: 0, tint: new THREE.Color('#9cc7e8') };
  private base: { bg: THREE.Color; fog: THREE.Color; near: number; far: number; sun: number; hemi: number } | null = null;
  private bgRef: unknown = null;
  private sun: THREE.DirectionalLight | null = null;
  private hemi: THREE.HemisphereLight | null = null;
  private flash = 0;
  private nextFlash = 5;
  private rain: THREE.Mesh;
  private rainUniforms = { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uAmount: { value: 0 }, uColor: { value: new THREE.Color('#c8d4e0') } };
  private rainCount: number;
  private puddles: THREE.InstancedMesh;
  private puddleCount = 0;
  private umbrellas: THREE.InstancedMesh;
  private ground: { mat: THREE.MeshLambertMaterial; base: THREE.Color; road: boolean }[] = [];
  private basePace = new WeakMap<object, number>();
  private chip: HTMLElement | null = null;
  private lastChip = '';
  private dayish = true;

  constructor(private o: WeatherOptions) {
    const flag = new URLSearchParams(location.search).get('weather');
    this.forced = flag && flag in LOOK ? (flag as WeatherKind) : null;
    if (flag && !this.forced) console.warn(`[weather] unknown ?weather=${flag} (use clear|rain|storm|fog)`);

    o.scene.traverse((c) => {
      if (!this.sun && (c as THREE.DirectionalLight).isDirectionalLight) this.sun = c as THREE.DirectionalLight;
      if (!this.hemi && (c as THREE.HemisphereLight).isHemisphereLight) this.hemi = c as THREE.HemisphereLight;
    });

    // Phones get fewer streaks (they're also smaller on screen).
    const phone = matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 700;
    this.rainCount = phone ? 2200 : 5000;
    this.rain = this.makeRain();
    this.puddles = this.makePuddles();
    this.umbrellas = this.makeUmbrellas();
    o.scene.add(this.rain, this.puddles, this.umbrellas);
    this.findGround();

    if (o.hud) {
      this.chip = document.createElement('div');
      this.chip.className = 'clock weather-chip';
      this.chip.setAttribute('aria-live', 'polite');
      this.chip.style.whiteSpace = 'nowrap';
      this.chip.style.flexShrink = '0';
      o.hud.insertBefore(this.chip, o.hud.lastElementChild);
    }

    if (this.forced) this.set({ kind: this.forced, tempC: this.forced === 'clear' ? 33 : this.forced === 'fog' ? 16 : 27, intensity: this.forced === 'storm' || this.forced === 'fog' ? 1 : this.forced === 'rain' ? 0.8 : 0, live: false }, true);
    else {
      const cached = this.readCache();
      if (cached) this.set(cached, true);
      else this.renderChip();
    }
  }

  // ------------------------------------------------------------------ data
  private readCache(): WeatherState | null {
    try {
      const c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null') as (WeatherState & { at: number }) | null;
      if (c && Date.now() - c.at < CACHE_MAX_MS && c.kind in LOOK) {
        this.refetchIn = Math.max(5, (CACHE_MAX_MS / 2 - (Date.now() - c.at)) / 1000);
        return { kind: c.kind, tempC: c.tempC, intensity: c.intensity, live: true };
      }
    } catch { /* ignore */ }
    return null;
  }

  private async fetchNow() {
    if (this.fetching || this.forced || !navigator.onLine) return;
    this.fetching = true;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 8000);
    try {
      const res = await fetch(API, { signal: ctl.signal });
      if (!res.ok) return;
      const j = await res.json() as { current?: { temperature_2m?: number; weather_code?: number; precipitation?: number } };
      const cur = j.current;
      if (!cur || typeof cur.weather_code !== 'number') return;
      const { kind, intensity } = kindFromCode(cur.weather_code, cur.precipitation ?? 0);
      const next: WeatherState = { kind, intensity, tempC: typeof cur.temperature_2m === 'number' ? Math.round(cur.temperature_2m) : null, live: true };
      this.set(next);
      try { localStorage.setItem(CACHE_KEY, JSON.stringify({ ...next, at: Date.now() })); } catch { /* quota */ }
    } catch {
      // Offline, blocked or timed out: keep whatever we have (clear by default). No console noise.
    } finally {
      clearTimeout(timer);
      this.fetching = false;
    }
  }

  private set(s: WeatherState, instant = false) {
    const changed = s.kind !== this.state.kind || s.intensity !== this.state.intensity;
    this.state = s;
    if (instant) this.snapBlend();
    this.layoutPuddles();
    this.renderChip();
    if (changed || instant) dispatchEvent(new CustomEvent('verse:weather', { detail: { kind: s.kind, intensity: s.intensity } }));
  }

  private renderChip() {
    if (!this.chip) return;
    const { kind, tempC } = this.state;
    const icon = (!this.dayish && NIGHT_ICON[kind]) || ICON[kind];
    const text = `${icon}${tempC === null ? '' : ` ${tempC}°`}`;
    if (text === this.lastChip) return;
    this.lastChip = text;
    this.chip.textContent = text;
    this.chip.setAttribute('aria-label', `Weather: ${kind}${tempC === null ? '' : `, ${tempC}°C`}, Gandhinagar`);
    this.chip.title = `Gandhinagar · ${this.forced ? `forced by ?weather=${this.forced}` : this.state.live ? 'live from Open-Meteo' : 'offline: showing clear skies'}`;
  }

  // ------------------------------------------------------------------ meshes
  private makeRain(): THREE.Mesh {
    // One thin quad per streak; the vertex shader drops it, wraps it around the camera and billboards it.
    const quad = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    const g = new THREE.InstancedBufferGeometry();
    g.index = quad.index;
    g.setAttribute('position', quad.getAttribute('position'));
    g.setAttribute('uv', quad.getAttribute('uv'));
    const rnd = mulberry32(77);
    const off = new Float32Array(this.rainCount * 4);
    for (let i = 0; i < this.rainCount; i++) {
      off[i * 4] = rnd() * RAIN_BOX;
      off[i * 4 + 1] = rnd() * RAIN_TOP;
      off[i * 4 + 2] = rnd() * RAIN_BOX;
      off[i * 4 + 3] = rnd(); // per-drop speed / visibility threshold
    }
    g.setAttribute('aOffset', new THREE.InstancedBufferAttribute(off, 4));
    g.instanceCount = this.rainCount;
    const mat = new THREE.ShaderMaterial({
      uniforms: this.rainUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide, // the billboard's winding flips with view direction
      fog: false,
      vertexShader: /* glsl */ `
        attribute vec4 aOffset;
        uniform float uTime; uniform vec3 uCam; uniform float uAmount;
        varying float vA; varying float vY;
        void main() {
          float box = ${RAIN_BOX.toFixed(1)}, top = ${RAIN_TOP.toFixed(1)};
          float speed = 16.0 + aOffset.w * 8.0;
          vec3 c = vec3(
            uCam.x + mod(aOffset.x - uCam.x, box) - box * 0.5,
            mod(aOffset.y - uTime * speed, top) + max(uCam.y - top * 0.6, -2.0),
            uCam.z + mod(aOffset.z - uCam.z, box) - box * 0.5);
          // Hide drops beyond the current intensity (so drizzle is sparse) and below the ground.
          float on = step(aOffset.w, uAmount) * step(0.0, c.y);
          // Cylindrical billboard: the quad faces the camera around the vertical axis, slight wind slant.
          vec3 toCam = normalize(vec3(uCam.x - c.x, 0.0, uCam.z - c.z) + 1e-4);
          vec3 side = vec3(-toCam.z, 0.0, toCam.x);
          float len = 0.55 + aOffset.w * 0.35;
          vec3 p = c + side * (position.x * 0.035) + vec3(0.12, 1.0, 0.05) * (position.y * len);
          vA = on; vY = position.y;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; varying float vA; varying float vY;
        void main() {
          if (vA < 0.5) discard;
          gl_FragColor = vec4(uColor, 0.55 * (0.3 + 0.7 * vY));
        }`,
    });
    const m = new THREE.Mesh(g, mat);
    m.frustumCulled = false;
    m.renderOrder = 10;
    m.visible = false;
    m.name = 'weather-rain';
    return m;
  }

  private makePuddles(): THREE.InstancedMesh {
    const g = new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2);
    const mat = new THREE.MeshLambertMaterial({
      color: '#4b5a66', transparent: true, opacity: 0.72, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    const max = 90;
    const m = new THREE.InstancedMesh(g, mat, max);
    m.name = 'weather-puddles';
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.visible = false;
    // Puddles sit on footpaths and service roads, at deterministic spots.
    const rnd = mulberry32(2025);
    const segs: [number, number, number, number, number, number][] = [];
    for (const p of this.o.campus.paths) {
      const y = p.kind === 'service' ? 0.12 : 0.13;
      for (let i = 1; i < p.points.length; i++) {
        const [ax, az] = p.points[i - 1], [bx, bz] = p.points[i];
        const len = Math.hypot(bx - ax, bz - az);
        if (len > 3) segs.push([ax, az, bx, bz, p.width, y]);
      }
    }
    const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), s = new THREE.Vector3();
    for (let i = 0; i < max && segs.length; i++) {
      const [ax, az, bx, bz, w, y] = segs[Math.floor(rnd() * segs.length)];
      const t = 0.15 + rnd() * 0.7;
      const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
      const side = (rnd() - 0.5) * Math.max(0, w * 0.5 - 0.6);
      pos.set(ax + dx * t + (-dz / len) * side, y + 0.015, az + dz * t + (dx / len) * side);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(dx, dz) + (rnd() - 0.5) * 0.6);
      const r = Math.min(w * 0.42, 0.6 + rnd() * 1.1);
      s.set(r * (0.5 + rnd() * 0.3), 1, r);
      m.setMatrixAt(i, mtx.compose(pos, q, s));
    }
    m.count = 0;
    return m;
  }

  private layoutPuddles() {
    const wet = LOOK[this.state.kind].wet >= 1;
    // More water lying around in the monsoon; a few after any shower.
    this.puddleCount = wet ? (isMonsoon() ? 90 : 40) : 0;
  }

  private makeUmbrellas(): THREE.InstancedMesh {
    // Canopy (white vertex colour → takes the instance colour) + dark stick, merged: 1 draw call.
    const canopy = new THREE.ConeGeometry(0.62, 0.28, 8, 1, true).translate(0, 2.05, 0);
    const stick = new THREE.CylinderGeometry(0.018, 0.018, 0.9, 4).translate(0, 1.55, 0);
    const paint = (geo: THREE.BufferGeometry, c: string) => {
      const col = new THREE.Color(c), n = geo.getAttribute('position').count, arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) col.toArray(arr, i * 3);
      geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      return geo.toNonIndexed();
    };
    const merged = mergeSimple([paint(canopy, '#ffffff'), paint(stick, '#2a2a2a')]);
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const m = new THREE.InstancedMesh(merged, mat, 400);
    for (let i = 0; i < m.count; i++) m.setColorAt(i, _c.set(UMB[(i * 7) % UMB.length])); // allocates instanceColor
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.castShadow = true;
    m.frustumCulled = false;
    m.count = 0;
    m.visible = false;
    m.name = 'weather-umbrellas';
    return m;
  }

  /** Flat campus meshes (lawn, areas, path ribbons) directly under the world group. */
  private findGround() {
    const box = new THREE.Box3();
    for (const child of this.o.ground.children) {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh || !(mesh.material instanceof THREE.MeshLambertMaterial)) continue;
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      box.copy(mesh.geometry.boundingBox!);
      if (box.max.y - box.min.y > 0.05 || box.max.y > 0.2) continue;
      this.ground.push({ mat: mesh.material, base: mesh.material.color.clone(), road: box.min.y >= 0.115 });
    }
  }

  // ------------------------------------------------------------------ frame
  private snapBlend() {
    const L = LOOK[this.state.kind];
    const b = this.blend;
    b.mix = L.mix; b.light = L.light; b.near = L.near; b.far = L.far; b.tint.set(L.tint);
    b.rain = this.rainAmount();
    b.wet = L.wet;
  }

  private rainAmount() {
    const k = this.state.kind;
    return k === 'storm' ? 1 : k === 'rain' ? Math.max(0.35, this.state.intensity) * 0.85 : 0;
  }

  update(dt: number, time: number) {
    if ((this.refetchIn -= dt) <= 0) {
      this.refetchIn = REFRESH_S;
      void this.fetchNow();
    }

    const L = LOOK[this.state.kind], b = this.blend;
    const k = Math.min(1, dt * 0.4); // ~5 s fades
    b.mix += (L.mix - b.mix) * k;
    b.light += (L.light - b.light) * k;
    b.near += (L.near - b.near) * k;
    b.far += (L.far - b.far) * k;
    b.tint.lerp(_c.set(L.tint), k);
    b.rain += (this.rainAmount() - b.rain) * k;
    // Ground gets wet fast and dries slowly (~3 min).
    b.wet += (L.wet - b.wet) * Math.min(1, dt * (L.wet > b.wet ? 0.3 : 0.006));

    this.applySky(dt);
    const active = b.rain > 0.01 || b.wet > 0.01 || b.mix > 0.01 || this.flash > 0;
    if (!active && !this.rain.visible && !this.umbrellas.visible && !this.puddles.visible) return;

    // Rain streaks.
    this.rain.visible = b.rain > 0.01;
    if (this.rain.visible) {
      const u = this.rainUniforms;
      u.uTime.value = time;
      u.uCam.value.copy(this.o.camera.position);
      u.uAmount.value = b.rain;
      u.uColor.value.set(this.dayish ? '#c8d4e0' : '#7d8aa0');
    }

    // Wet ground.
    for (const g of this.ground) g.mat.color.copy(g.base).multiplyScalar(1 - b.wet * (g.road ? 0.32 : 0.18)).lerp(_c.set('#5a6a80'), b.wet * (g.road ? 0.1 : 0.03));

    // Puddles (fade with wetness).
    const pc = Math.round(this.puddleCount * Math.min(1, b.wet * 1.2)) || (b.wet > 0.3 ? Math.round(30 * b.wet) : 0);
    this.puddles.count = Math.min(90, pc);
    this.puddles.visible = this.puddles.count > 0;
    (this.puddles.material as THREE.MeshLambertMaterial).color.set(this.dayish ? '#4b5a66' : '#1c2430');

    this.updatePeople(b.rain > 0.2);
  }

  /** Umbrellas over most people while it rains; the rest hurry. */
  private updatePeople(raining: boolean) {
    const list = (this.o.people as unknown as { people?: PersonLike[] }).people;
    const m = this.umbrellas;
    if (!raining) {
      if (m.visible) {
        m.visible = false;
        m.count = 0;
        if (list) for (const p of list) { const b = this.basePace.get(p); if (b !== undefined) { p.pace = b; this.basePace.delete(p); } }
      }
      return;
    }
    m.visible = true;
    let n = 0;
    const max = m.instanceMatrix.count;
    if (list) {
      for (const p of list) {
        const umbrella = p.role === 'student' ? (p.i * 2654435761 >>> 0) % 10 < 7 : p.role !== 'guard';
        if (!umbrella && p.role === 'student' && !this.basePace.has(p)) { this.basePace.set(p, p.pace); p.pace *= 1.45; }
        if (p.hidden || !umbrella || n >= max) continue;
        _m.makeTranslation(p.x + 0.12, 0, p.z);
        m.setMatrixAt(n, _m);
        // Colour follows the person (index p.i), not the slot.
        m.setColorAt(n, _c.set(UMB[(p.i * 7) % UMB.length]));
        n++;
      }
    } else {
      for (const d of this.o.people.dots()) {
        if (n >= max) break;
        if (d.role === 'guard') continue;
        m.setMatrixAt(n++, _m.makeTranslation(d.x + 0.12, 0, d.z));
      }
    }
    m.count = n;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }

  private applySky(dt: number) {
    const s = this.o.scene;
    const fog = s.fog as THREE.Fog | null;
    if (!(s.background instanceof THREE.Color) || !fog) return;
    if (s.background !== this.bgRef) {
      // main.ts just recomputed the sky: snapshot it as the new base.
      this.bgRef = s.background;
      // Fog distances are only ever set once by main.ts, so keep the first snapshot of them.
      this.base = {
        bg: s.background.clone(), fog: fog.color.clone(), near: this.base?.near ?? fog.near, far: this.base?.far ?? fog.far,
        sun: this.sun?.intensity ?? 1, hemi: this.hemi?.intensity ?? 1,
      };
      const lum = this.base.bg.r * 0.3 + this.base.bg.g * 0.59 + this.base.bg.b * 0.11;
      const wasDay = this.dayish;
      this.dayish = lum > 0.3;
      if (wasDay !== this.dayish) { this.lastChip = ''; this.renderChip(); }
    }
    const base = this.base!, b = this.blend;

    // Lightning in a storm: a quick double flicker every 6–16 s.
    if (this.state.kind === 'storm') {
      if ((this.nextFlash -= dt) <= 0) {
        this.nextFlash = 6 + Math.random() * 10;
        this.flash = 1;
        setTimeout(() => dispatchEvent(new CustomEvent('verse:thunder')), 600 + Math.random() * 1800);
      }
    }
    const f = this.flash > 0 ? this.flash * (0.6 + 0.4 * Math.sin(this.flash * 40)) : 0;
    this.flash = Math.max(0, this.flash - dt * 2.5);

    // Night skies are already dark: tint less so the night stays night.
    const mix = b.mix * (this.dayish ? 1 : 0.5);
    s.background.copy(base.bg).lerp(b.tint, mix).multiplyScalar(this.dayish ? 1 : 1 - b.mix * 0.3).lerp(_c.set('#e8ecff'), f * 0.6);
    // Fog colours are shown raw (see main.ts), so tint toward the tint's on-screen value.
    fog.color.copy(base.fog).lerp(_t.copy(b.tint).convertLinearToSRGB(), mix).multiplyScalar(this.dayish ? 1 : 1 - b.mix * 0.3).lerp(_c.set('#e8ecff').convertLinearToSRGB(), f * 0.5);
    const wide = base.far > 1000; // ?view= debug framing
    fog.near = wide ? base.near : Math.min(base.near, b.near);
    fog.far = wide ? base.far : Math.min(base.far, b.far);
    if (this.sun) this.sun.intensity = base.sun * b.light + f * 2.5;
    if (this.hemi) this.hemi.intensity = base.hemi * (0.55 + 0.45 * b.light) + f * 1.8;
  }

  /** 0 clear .. 1 overcast, for the sky dome's clouds. Follows the smoothed weather blend. */
  get cloudCover(): number {
    const k = this.state.kind;
    const extra = k === 'cloudy' ? 0.25 : k === 'rain' || k === 'storm' ? 0.35 : 0;
    return Math.min(1, 0.32 + this.blend.mix * 0.6 + extra);
  }

  /** For DEV/debug panels. */
  debug() { return { ...this.state, forced: this.forced, blend: { ...this.blend, tint: `#${this.blend.tint.getHexString()}` } }; }
}

const UMB = ['#1d1d1f', '#1f4e8c', '#b8322a', '#2f7d4f', '#7b4ea8', '#d8a33a', '#1d1d1f', '#3a3f6b', '#c25a8a', '#1d1d1f'];
const _c = new THREE.Color();
const _t = new THREE.Color();
const _m = new THREE.Matrix4();

/** Merge non-indexed geometries with the same attributes (position, normal, color). */
function mergeSimple(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color']) {
    const parts = geos.map((g) => g.getAttribute(name).array as Float32Array);
    const arr = new Float32Array(parts.reduce((n, a) => n + a.length, 0));
    let o = 0;
    for (const a of parts) { arr.set(a, o); o += a.length; }
    out.setAttribute(name, new THREE.BufferAttribute(arr, 3));
  }
  return out;
}
