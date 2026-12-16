import * as THREE from 'three';
import campusData from './data/campus.json';
import { buildCampus, nearestLabel } from './world/campus';
import { Collision } from './world/collision';
import type { Campus } from './world/types';
import { Input } from './player/input';
import { makeCharacter, type Look } from './player/character';
import { Minimap } from './ui/minimap';
import { Labels } from './ui/labels';
import { Radio } from './ui/radio';
import { setNight } from './buildings/kit';
import { ringBounds } from './world/geo';
import { Animals } from './npc/animals';
import { People } from './npc/people';
import { Speech } from './ui/speech';
import { FullMap } from './ui/fullmap';
import { Waypoint } from './ui/waypoint';
import { PhotoMode } from './ui/photo';
import { Systems } from './systems';
import type { WingId } from './content/quests';

const campus = campusData as unknown as Campus;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

// ---------- renderer / scene ----------
const canvas = $<HTMLCanvasElement>('world');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.3, 2500);

const hemi = new THREE.HemisphereLight('#cfe3ff', '#8a7a55', 1.1);
const sun = new THREE.DirectionalLight('#fff1d6', 2.4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -90, right: 90, top: 90, bottom: -90, near: 1, far: 600 });
sun.shadow.bias = -0.0005;
scene.add(hemi, sun, sun.target);
const sunOffset = new THREE.Vector3(120, 200, -60);

const world = buildCampus(campus);
scene.add(world.group);
const collision = new Collision(world.solids, campus.boundary);
const animals = new Animals({ campus, collision, labels: world.labels, trees: world.trees });
scene.add(animals.mesh);
const speech = new Speech($('labels'));
const people = new People({
  campus, collision, labels: world.labels,
  doors: [...world.items.results.values()].flatMap((r) => r.doors ?? []),
  onSay: (at, text, seconds) => speech.say(at, text, seconds),
});
scene.add(people.mesh);

// ---------- day / night from real IST ----------
const DAY = { sky: new THREE.Color('#9cc7e8'), fog: new THREE.Color('#d8d2bd') };
const DUSK = { sky: new THREE.Color('#e9a46b'), fog: new THREE.Color('#c9946e') };
const NIGHT = { sky: new THREE.Color('#0f1a2e'), fog: new THREE.Color('#141c2c') };
scene.fog = new THREE.Fog(DAY.fog, 120, 700);
const hourOverride = new URLSearchParams(location.search).get('hour');
/** Latest sky state, read by the animals every frame. */
const skyState = { daylight: 1, hour: 12 };
function istHour(): number {
  if (hourOverride !== null) return Number(hourOverride);
  const now = new Date();
  return ((now.getUTCHours() + now.getUTCMinutes() / 60 + 5.5) % 24 + 24) % 24;
}
function updateSky(hour: number) {
  // Sun up ~06:30–18:30 in Gandhinagar. At night the same light becomes a high, cool moon
  // so the campus stays readable and nothing casts long dusk-angle shadows.
  const daylight = THREE.MathUtils.clamp((hour - 6) / 1.5, 0, 1) * THREE.MathUtils.clamp((19 - hour) / 1.5, 0, 1);
  const duskness = daylight > 0 && daylight < 1 ? 1 - Math.abs(daylight - 0.5) * 2 : 0;
  const sky = NIGHT.sky.clone().lerp(DAY.sky, daylight).lerp(DUSK.sky, duskness * 0.6);
  const fog = NIGHT.fog.clone().lerp(DAY.fog, daylight).lerp(DUSK.fog, duskness * 0.6);
  scene.background = sky;
  (scene.fog as THREE.Fog).color.copy(fog);
  if (daylight > 0) {
    const ang = Math.PI * THREE.MathUtils.clamp((hour - 6.5) / 12, 0.08, 0.92);
    sunOffset.set(Math.cos(ang) * 160, Math.sin(ang) * 220, -70);
    sun.color.set(duskness > 0.3 ? '#ffb27a' : '#fff1d6');
    sun.intensity = 0.6 + daylight * 1.8;
  } else {
    sunOffset.set(-60, 220, 80);
    sun.color.set('#9fb4ff');
    sun.intensity = 0.55;
  }
  hemi.color.set(daylight > 0 ? '#cfe3ff' : '#6f86c8');
  hemi.intensity = 0.7 + daylight * 0.5;
  renderer.toneMappingExposure = 0.9 + (1 - daylight) * 0.35;
  setNight(1 - daylight);
  world.items.props.setNight(1 - daylight);
  skyState.daylight = daylight;
  skyState.hour = hour;
  return { daylight };
}

// ---------- player ----------
const LOOK_KEY = 'daiict-verse:look';
const savedLook: Look = JSON.parse(localStorage.getItem(LOOK_KEY) || 'null') || { shirt: '#2f6fa8', skin: '#c99b77', pants: '#1f2a38' };
let character = makeCharacter(savedLook);
scene.add(character.root);

// Spawn just inside the Main Gate, facing into campus (west).
const gateMid = campus.gate ? campus.gate.points[Math.floor(campus.gate.points.length / 2)] : [0, 0];
const player = { x: gateMid[0] - 8, z: gateMid[1], heading: Math.PI / 2, speed: 0, riding: false };
const cam = { yaw: Math.PI / 2, pitch: 0.32, dist: 9 };
const RADIUS = 0.4;

const input = new Input(canvas, $('stick'), $('knob'));
const minimap = new Minimap($<HTMLCanvasElement>('minimap'), campus, world.labels, $('discovered'));
const photo = new PhotoMode(() => canvas.focus());
const waypoint = new Waypoint($('hud'));
const fullmap = new FullMap(campus, {
  onWaypoint: (p) => waypoint.set(p),
  getWaypoint: () => waypoint.pos,
  onClose: () => canvas.focus(),
});
const systems = new Systems({
  scene, campus, collision, labels: world.labels, waypoint, hud: $('hud'), input,
  onClose: () => canvas.focus(), name: () => localStorage.getItem('daiict-verse:name') || 'You',
});
function openMap() {
  systems.onMapOpen();
  fullmap.show(player.x, player.z);
  input.keys.clear(); // a held W must not keep walking behind the map
}
$('minimap-card').addEventListener('click', openMap);

if (import.meta.env.DEV) Object.assign(window, { __verse: { player, cam, renderer, animals, people, waypoint, fullmap, systems } });

const labels = new Labels($('labels'), world.labels);
const radio = new Radio($('radio-slot'));
const raycaster = new THREE.Raycaster();

// ---------- debug: ?view=<slug|osm id|campus>&angle=front|side|back|oblique|top, ?stats=1 ----------
const params = new URLSearchParams(location.search);
const viewTarget = params.get('view');
const viewAngle = params.get('angle') || 'oblique';
function viewBounds(target: string): { box: THREE.Box3; front: number } | null {
  const item = world.items.results.get(target);
  if (item) return { box: item.bounds, front: item.front };
  const ring = campus.buildings.find((b) => b.id === target)?.footprint ?? campus.areas.find((a) => a.id === target)?.ring;
  const h = campus.buildings.find((b) => b.id === target)?.height ?? 1;
  const gatePad = (pts: [number, number][]) => pts.flatMap(([x, z]) => [[x - 12, z - 12], [x + 12, z + 12]] as [number, number][]);
  const r = target === 'campus' ? campus.boundary : target === 'gate' && campus.gate ? gatePad(campus.gate.points) : ring;
  if (!r) return null;
  const b = ringBounds(r);
  return { box: new THREE.Box3(new THREE.Vector3(b.minX, 0, b.minZ), new THREE.Vector3(b.maxX, h, b.maxZ)), front: 0 };
}
const view = viewTarget ? viewBounds(viewTarget) : null;
if (viewTarget && !view) console.error(`[view] unknown target ${viewTarget}`);
const statsEl = params.has('stats') ? Object.assign(document.body.appendChild(document.createElement('div')), { className: 'stats' }) : null;
let fpsFrames = 0, fpsTime = 0, fps = 0;
Object.assign(window, {
  __items: Object.fromEntries([...world.items.results].map(([k, r]) => [k, { triangles: r.triangles, drawCalls: r.drawCalls }])),
});

// ---------- UI ----------
const welcome = $('welcome'), hud = $('hud');
const nameInput = $<HTMLInputElement>('name');
nameInput.value = localStorage.getItem('daiict-verse:name') || '';
document.querySelectorAll<HTMLButtonElement>('.swatch').forEach((b) => {
  b.style.background = b.dataset.value!;
  if (savedLook[b.dataset.look as keyof Look] === b.dataset.value) b.classList.add('on');
  b.addEventListener('click', () => {
    document.querySelectorAll(`.swatch[data-look="${b.dataset.look}"]`).forEach((s) => s.classList.remove('on'));
    b.classList.add('on');
    savedLook[b.dataset.look as keyof Look] = b.dataset.value!;
    scene.remove(character.root);
    character = makeCharacter(savedLook);
    scene.add(character.root);
  });
});
document.querySelectorAll<HTMLButtonElement>('.wing').forEach((b) => {
  if (localStorage.getItem('daiict-verse:wing') === b.dataset.wing) b.classList.add('on');
  b.addEventListener('click', () => {
    document.querySelectorAll('.wing').forEach((w) => w.classList.remove('on'));
    b.classList.add('on');
    localStorage.setItem('daiict-verse:wing', b.dataset.wing!);
  });
});
let playing = false;
$('entry-form').addEventListener('submit', (e) => {
  e.preventDefault();
  localStorage.setItem('daiict-verse:name', nameInput.value.trim());
  localStorage.setItem(LOOK_KEY, JSON.stringify(savedLook));
  $('player-name').textContent = nameInput.value.trim() || 'Fresher';
  welcome.hidden = true;
  hud.hidden = false;
  systems.setWing((localStorage.getItem('daiict-verse:wing') || null) as WingId | null);
  systems.begin();
  playing = true;
  canvas.focus();
});
$('home').addEventListener('click', () => { playing = false; photo.hide(); systems.stop(); speech.clear(); fullmap.hide(); hud.hidden = true; welcome.hidden = false; });
$('bike-btn').addEventListener('click', () => toggleBike());
function toggleBike() {
  player.riding = !player.riding;
  character.bike.visible = player.riding;
  $('bike-btn').classList.toggle('on', player.riding);
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ---------- loop ----------
const clock = new THREE.Clock();
const camTarget = new THREE.Vector3();
const desired = new THREE.Vector3();
let skyTimer = 0;
updateSky(istHour());
$('loading').hidden = true;
if (view) {
  welcome.hidden = true;
  hud.hidden = true;
  character.root.visible = false;
  (scene.fog as THREE.Fog).far = 3000; // wide debug shots (e.g. the whole road network) must not fog out
}
let frame = 0;

renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  const time = clock.elapsedTime;
  for (const r of world.items.results.values()) r.update?.(dt, time);
  animals.update(dt, player, skyState, playing);
  people.update(dt, player, skyState, playing);

  if ((skyTimer -= dt) <= 0) {
    skyTimer = 30;
    const h = istHour();
    updateSky(h);
    const hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
    $('campus-clock').textContent = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')} IST`;
  }

  if (playing) {
    if (input.tapped('KeyC')) toggleBike();
    if (input.tapped('KeyR')) radio.toggle();
    if (input.tapped('KeyP')) {
      if (photo.open) photo.hide();
      else if (!fullmap.open && !systems.blocking) { photo.take(renderer, scene, camera, $('place').textContent || 'DA-IICT campus'); input.keys.clear(); }
    }
    if (input.tapped('KeyM') && !photo.open) fullmap.open ? fullmap.hide() : openMap();
    if (input.tapped('Escape')) { if (photo.open) photo.hide(); else if (fullmap.open) fullmap.hide(); }
    const look = input.consumeLook();
    // While the map is open the world keeps running, but the player stands still.
    if (fullmap.open || photo.open || systems.blocking) look.x = look.y = look.zoom = 0;
    cam.yaw -= look.x * 0.005;
    cam.pitch = THREE.MathUtils.clamp(cam.pitch + look.y * 0.004, 0.05, 1.2);
    cam.dist = THREE.MathUtils.clamp(cam.dist + look.zoom * 1.2, 3.5, 30);

    const { x: ax, y: ay } = fullmap.open || photo.open || systems.blocking ? { x: 0, y: 0 } : input.axes();
    const sprint = input.keys.has('ShiftLeft') || input.keys.has('ShiftRight');
    const maxSpeed = (player.riding ? (sprint ? 11 : 8) : sprint ? 6 : 3.4) * systems.speedMult();
    const moving = ax !== 0 || ay !== 0;
    if (moving) {
      // Camera-relative movement.
      const fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw);
      const rx = -fz, rz = fx;
      const dx = fx * ay + rx * ax, dz = fz * ay + rz * ax;
      const targetHeading = Math.atan2(-dx, -dz);
      let diff = targetHeading - player.heading;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      player.heading += diff * Math.min(1, dt * (player.riding ? 5 : 10));
      player.speed = THREE.MathUtils.lerp(player.speed, maxSpeed * Math.min(1, Math.hypot(ax, ay)), dt * 6);
    } else player.speed = THREE.MathUtils.lerp(player.speed, 0, dt * 8);

    const nx = player.x - Math.sin(player.heading) * player.speed * dt;
    const nz = player.z - Math.cos(player.heading) * player.speed * dt;
    [player.x, player.z] = collision.resolve(nx, nz, RADIUS);
  } else {
    // Welcome screen: slow orbit around the campus centre.
    cam.yaw += dt * 0.05;
  }

  character.root.position.set(player.x, player.riding ? 0.25 : 0, player.z);
  character.root.rotation.y = player.heading;
  character.animate(dt, player.speed, player.riding);

  if (view) {
    const c = view.box.getCenter(new THREE.Vector3()), size = view.box.getSize(new THREE.Vector3());
    const radius = Math.max(size.x, size.z, size.y * 1.5) * 0.5;
    const yaw = view.front + ({ front: 0, side: Math.PI / 2, back: Math.PI, oblique: Math.PI / 4, top: 0 } as Record<string, number>)[viewAngle];
    const p = ({ front: 0.18, side: 0.18, back: 0.18, oblique: 0.55, top: 1.45 } as Record<string, number>)[viewAngle] ?? 0.5;
    const d = radius * 2.3 + 10;
    camera.position.set(c.x + Math.sin(yaw) * Math.cos(p) * d, c.y + Math.sin(p) * d, c.z + Math.cos(yaw) * Math.cos(p) * d);
    camera.lookAt(c);
    sun.target.position.copy(c);
    sun.position.copy(c).add(sunOffset);
    renderer.render(scene, camera);
    if (++frame === 3) Object.assign(window, { __ready: true, __stats: { ...renderer.info.render } });
    return;
  }

  // Third-person camera with wall avoidance.
  const focus = playing ? camTarget.set(player.x, 1.6, player.z) : camTarget.set(-60, 0, 30);
  const dist = playing ? cam.dist : 260;
  const pitch = playing ? cam.pitch : 0.55;
  desired.set(
    focus.x + Math.sin(cam.yaw) * Math.cos(pitch) * dist,
    focus.y + Math.sin(pitch) * dist,
    focus.z + Math.cos(cam.yaw) * Math.cos(pitch) * dist,
  );
  if (playing) {
    const dir = desired.clone().sub(focus);
    const len = dir.length();
    raycaster.set(focus, dir.normalize());
    raycaster.far = len;
    const hit = raycaster.intersectObjects(world.cameraBlockers, false)[0];
    if (hit) desired.copy(focus).addScaledVector(dir, Math.max(1.2, hit.distance - 0.4));
    camera.position.lerp(desired, Math.min(1, dt * 12));
  } else camera.position.copy(desired);
  camera.lookAt(focus);

  // Shadow camera follows the player.
  sun.target.position.set(player.x, 0, player.z);
  sun.position.copy(sun.target.position).add(sunOffset);

  if (playing) {
    const here = nearestLabel(world.labels, player.x, player.z, 45);
    $('place').textContent = here ? here.name : 'DA-IICT campus';
    if (fullmap.open) fullmap.draw(player, waypoint.pos, animals.dots());
    else minimap.draw(player.x, player.z, player.heading, waypoint.pos);
    minimap.updateDiscovered(dt, player.x, player.z);
    systems.update(dt, player, skyState.hour);
    waypoint.update(player.x, player.z);
    labels.update(camera, player.x, player.z);
    speech.update(dt, camera);
  } else labels.hide();

  renderer.render(scene, camera);
  if (statsEl) {
    fpsFrames++; fpsTime += dt;
    if (fpsTime > 0.5) { fps = fpsFrames / fpsTime; fpsFrames = 0; fpsTime = 0; }
    const i = renderer.info.render;
    statsEl.textContent = `${fps.toFixed(0)} fps · ${i.calls} calls · ${(i.triangles / 1000).toFixed(0)}k tris`;
    Object.assign(window, { __stats: { ...i, fps } });
  }
  if (++frame === 3) Object.assign(window, { __ready: true });
});
