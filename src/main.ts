import * as THREE from 'three';
import { inject } from '@vercel/analytics';
import campusData from './data/campus.json';
import { buildCampus, nearestLabel } from './world/campus';
import { Collision } from './world/collision';
import { oatHeight } from './buildings/sac-oat';
import { BREAKER_SAFE, crossedBreaker } from './world/breakers';
import { makeGround } from './world/ground';
import type { Campus } from './world/types';
import { Input } from './player/input';
import { makeCharacter, MOVE, type Look, type Vehicle } from './player/character';
import { Minimap } from './ui/minimap';
import { Labels } from './ui/labels';
import { Radio } from './ui/radio';
import { setNight } from './buildings/kit';
import { ringBounds } from './world/geo';
import { gateSpawn } from './buildings/main-gate';
import { Animals } from './npc/animals';
import { People } from './npc/people';
import { Speech } from './ui/speech';
import { FullMap } from './ui/fullmap';
import { buildDestinations } from './ui/destinations';
import { Waypoint } from './ui/waypoint';
import { PhotoMode } from './ui/photo';
import { Systems } from './systems';
import type { WingId } from './content/quests';
import { Quality } from './systems/quality';
import { Settings } from './ui/settings';
import { loading } from './ui/loading';
import { Weather } from './world/weather';
import { Sky } from './world/sky';
import { updateTreeWind } from './world/trees';
import { BlobShadows } from './world/blobShadows';
import { footprintAO } from './world/ao';
import { Ambience } from './audio/ambience';
import { Mess } from './systems/mess';
import { InfoCard } from './ui/infoCard';
import { StandCycles, CYCLE_TEXT, SCOOTER_TEXT } from './world/standCycles';
import { PARKED_CYCLE_COLOR } from './buildings/props';

inject();

const campus = campusData as unknown as Campus;
const groundAt = makeGround(campus);
let groundY = 0.02;
/** Speed breaker jolt: height off the ground, vertical speed, and the shake that follows a hard hit. */
let hop = 0, hopV = 0, wobble = 0;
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

await loading.stage('campus');
const world = buildCampus(campus);
scene.add(world.group);
const collision = new Collision(world.solids, campus.boundary, campus.gate?.points, undefined, world.footOpen);
const stands = new StandCycles(world.items.props);
const parkedScooters = new StandCycles(world.items.props, 'parkedBike');
await loading.stage('people');
const animals = new Animals({ campus, collision, labels: world.labels, trees: world.trees });
scene.add(animals.mesh);
const speech = new Speech($('labels'));
const people = new People({
  campus, collision, labels: world.labels,
  doors: [...world.items.results.values()].flatMap((r) => r.doors ?? []),
  onSay: (at, text, seconds) => speech.say(at, text, seconds),
});
scene.add(people.mesh);
// Contact shadows + footprint AO: they ground everything on every tier (Low has no shadow map).
const blobs = new BlobShadows(groundAt);
blobs.setStatic(world.treeShade);
world.group.add(blobs.group); // inside world.group so Quality thins the tree blobs (by tree id) with the trees
scene.add(footprintAO(campus, groundAt));
const playerBlob = { x: 0, y: 0, z: 0, r: 0.42 };
const peopleBlobs = { *[Symbol.iterator]() { for (const d of people.dots()) yield { x: d.x, z: d.z, r: 0.38 }; } };
const animalBlobs = { [Symbol.iterator]: () => animals.shadowSpots() };
const quality = new Quality({ renderer, sun, people, world: world.group, animals });
const weather = new Weather({ scene, camera, campus, ground: world.group, people, hud: document.querySelector('.topbar-right') });

// ---------- day / night from real IST ----------
// `sky` is the zenith (an sRGB hex like any colour). `fog` is the horizon haze. three.js shows fog colours raw (it fogs
// after the sRGB step), so they're given as on-screen values here; the sky dome (world/sky.ts) uses both.
const shown = (r: number, g: number, b: number) => new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace);
const DAY = { sky: new THREE.Color('#5d9bd8'), fog: shown(0.8, 0.83, 0.82) };
const DUSK = { sky: new THREE.Color('#8a9cc4'), fog: shown(0.9, 0.66, 0.48) };
const NIGHT = { sky: new THREE.Color('#0a1222'), fog: shown(0.07, 0.09, 0.14) };
scene.fog = new THREE.Fog(DAY.fog, 120, 700);
const skyDome = new Sky();
scene.add(skyDome.mesh);
const _sunDir = new THREE.Vector3();
const hourOverride = new URLSearchParams(location.search).get('hour');
const TIME_HOURS: Record<string, number> = { morning: 8, afternoon: 13, evening: 17.5, night: 22 };
const realHour = () => {
  const now = new Date();
  return (now.getUTCHours() + now.getUTCMinutes() / 60 + 5.5) % 24;
};
// Opening default: real time from 06:00 to 18:00 IST, the night preset otherwise. ?hour= needs real mode.
let timeMode = hourOverride !== null || (realHour() >= 6 && realHour() < 18) ? 'real' : 'night';
let timeBaseHour = TIME_HOURS.night;
let timeBaseAt = Date.now();
function setTimeMode(mode: string) {
  timeMode = mode;
  if (mode !== 'real') {
    timeBaseHour = TIME_HOURS[mode];
    timeBaseAt = Date.now();
  }
  updateSky(currentHour());
  settings.refresh();
}
function currentHour(): number {
  if (hourOverride !== null && new URLSearchParams(location.search).has('view')) return Number(hourOverride); // debug shots
  if (timeMode !== 'real') return (timeBaseHour + (Date.now() - timeBaseAt) / 3_600_000) % 24;
  if (hourOverride !== null) return Number(hourOverride);
  return realHour();
}
/** Latest sky state, read by the animals every frame. */
const skyState = { daylight: 1, hour: 12 };
function istHour(): number {
  return currentHour();
}
const clockEl = $('campus-clock');
/** HH:MM:SS campus clock (IST). */
function setClock(hour: number) {
  const t = Math.floor(hour * 3600) % 86400;
  const p = (n: number) => String(n).padStart(2, '0');
  const text = `${p(Math.floor(t / 3600))}:${p(Math.floor(t / 60) % 60)}:${p(t % 60)}`;
  if (clockEl.textContent !== text) clockEl.textContent = text;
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
  const sunAng = Math.PI * (hour - 6.5) / 12;
  skyDome.setTime(hour, _sunDir.set(Math.cos(sunAng) * 160, Math.sin(sunAng) * 220, -70), daylight, duskness);
  hemi.color.set(daylight > 0 ? '#cfe3ff' : '#6f86c8');
  hemi.intensity = 0.7 + daylight * 0.5;
  renderer.toneMappingExposure = 0.9 + (1 - daylight) * 0.35;
  setNight(1 - daylight, hour, performance.now() / 1000);
  world.items.props.setNight(1 - daylight);
  skyState.daylight = daylight;
  skyState.hour = hour;
  setClock(hour);
  return { daylight };
}
// Esc with nothing open opens ⚙️ Settings. Panels close themselves on the same keydown, so snapshot "was anything
// open?" first: this window capture listener is registered before every panel's own, so it runs before they close.
let escHadPanel = true;
addEventListener('keydown', (e) => {
  if (e.code !== 'Escape') return;
  try {
    escHadPanel = settings.open || settings.keysOpen || photo.open || fullmap.open || systems.blocking || guide.isOpen;
  } catch { escHadPanel = true; } // before the panels exist
}, true);
const settings = new Settings(quality, () => canvas.focus(), {
  get: () => ({ mode: timeMode, hour: currentHour() }),
  set: setTimeMode,
});

// ---------- player ----------
const LOOK_KEY = 'daiict-verse:look';
const savedLook: Look = JSON.parse(localStorage.getItem(LOOK_KEY) || 'null') || { shirt: '#2f6fa8', skin: '#c99b77', pants: '#1f2a38' };
let character = makeCharacter(savedLook);
scene.add(character.root);

// Spawn just inside the Main Gate, facing into campus (west).
const gateMid = campus.gate ? campus.gate.points[Math.floor(campus.gate.points.length / 2)] : [0, 0];
const player = { x: gateMid[0] - 8, z: gateMid[1], heading: Math.PI / 2, speed: 0, riding: false, vehicle: 'foot' as Vehicle, turnRate: 0 };
/** What the progress systems see: cycling counts as cycling; the scooter counts as neither. */
const sysPlayer = { x: 0, z: 0, riding: false, scooter: false };
/** Two-wheelers back up at a walking pace (m/s). */
const REVERSE_SPEED = 2.5;
/** `manual`: seconds left before auto-follow resumes after the player drags the view. */
const cam = { yaw: Math.PI / 2, pitch: 0.32, dist: 9, manual: 0 };
/** Every entry starts on the road outside the Main Gate, facing in. */
const spawn = gateSpawn(campus);
function placeAtSpawn() {
  setVehicle('foot');
  player.speed = 0;
  if (!spawn) return;
  [player.x, player.z] = spawn.pos;
  player.heading = cam.yaw = spawn.heading;
}

const input = new Input(canvas, $('stick'), $('knob'));
const minimap = new Minimap($<HTMLCanvasElement>('minimap'), campus, world.labels, $('discovered'));
const photo = new PhotoMode(() => canvas.focus());
/** The PMMC photowalk's "Shoot the …" prompt asks for a photo; the frame loop takes it (same path as P). */
let photoAsked = false;
addEventListener('verse:photo-request', () => { photoAsked = true; });
const waypoint = new Waypoint($('hud'));
await loading.stage('systems');
const systems = new Systems({
  scene, campus, collision, labels: world.labels, waypoint, hud: $('hud'), input,
  onClose: () => canvas.focus(), name: () => localStorage.getItem('daiict-verse:name') || 'You',
  say: (at, text, seconds) => speech.say(at, text, seconds), // club members chat in bubbles
});
systems.events.attach(people); // ?event=<id> forces a campus event
const fullmap = new FullMap(campus, {
  onWaypoint: (p) => waypoint.set(p),
  getWaypoint: () => waypoint.pos,
  onClose: () => canvas.focus(),
  onTeleport: (d) => {
    // Land on the doorstep facing the building, camera swung in behind you.
    [player.x, player.z] = d.door;
    player.heading = Math.atan2(-(d.center[0] - d.door[0]), -(d.center[1] - d.door[1]));
    player.speed = 0;
    player.turnRate = 0;
    cam.yaw = player.heading;
    input.keys.clear();
    canvas.focus();
  },
});
fullmap.setDestinations([
  // Minigame spots first: a badge each on the map, and a "Minigames" section at the top of the list.
  ...systems.arcade.mapSpots().map(({ icon, name, at }) => ({ name: `${icon} ${name}`, group: 'Minigames', center: at, door: at, icon })),
  ...buildDestinations(campus, systems.places),
  ...systems.clubs.mapSpots().map(({ name, icon, color, kind, place, at, door }) => ({ name, group: kind, center: at, door, icon, club: { color, place } })),
]);
function openMap() {
  fullmap.show();
  input.keys.clear(); // a held W must not keep walking behind the map
}
$('minimap-card').addEventListener('click', openMap);

if (import.meta.env.DEV) Object.assign(window, { __verse: { player, cam, collision, renderer, scene, animals, people, waypoint, fullmap, systems, stands } });

const labels = new Labels($('labels'), world.labels);
const mess = new Mess($('labels'), camera, systems.places); // ?mess=lunch|sat:dinner|old
const guide = new InfoCard({ campus, camera, canvas, hud: $('hud'), places: systems.places, shops: systems.shops, waypoint, career: systems.career, input, toast: (t, i) => systems.ui.toast(t, i) }); // ?guide=<place>|tour
const mmNav = Object.assign(document.createElement('div'), { id: 'mm-nav' }); $('discovered').before(mmNav); mmNav.append($('tour-chip'), $('waypoint-chip'), $('discovered')); // distance row under the minimap
const radio = new Radio($('radio-slot'));
const ambience = new Ambience({ campus, places: systems.places, shops: systems.shops, input, weather }); // ?audio=1 meter
const raycaster = new THREE.Raycaster();

// ---------- debug: ?view=<slug|osm id|campus>&angle=front|side|back|oblique|top, ?stats=1 ----------
const params = new URLSearchParams(location.search);
const viewTarget = params.get('view');
const viewAngle = params.get('angle') || 'oblique';
function viewBounds(target: string): { box: THREE.Box3; front: number } | null {
  const item = world.items.results.get(target);
  if (item) return { box: item.bounds, front: item.front };
  const spot = /^(-?[\d.]+),(-?[\d.]+),([\d.]+)$/.exec(target); // ?view=x,z,r frames any spot (close-up renders)
  if (spot) { const [x, z, r] = spot.slice(1).map(Number); return { box: new THREE.Box3(new THREE.Vector3(x - r, 0, z - r), new THREE.Vector3(x + r, 2, z + r)), front: 0 }; }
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
    (savedLook as unknown as Record<string, string>)[b.dataset.look!] = b.dataset.value!;
    rebuildCharacter();
  });
});
function rebuildCharacter() {
  scene.remove(character.root);
  character = makeCharacter(savedLook);
  character.setVehicle(player.vehicle);
  if (stands.riding) character.setBikeColor(PARKED_CYCLE_COLOR);
  scene.add(character.root);
}
// Batch: "CLASS OF <year>" on the hoodie's back. Defaults to this year; 2004 to 2040.
const batchSelect = $<HTMLSelectElement>('batch');
const thisYear = new Date().getFullYear();
for (let y = 2040; y >= 2004; y--) batchSelect.add(new Option(String(y), String(y)));
const clampBatch = (y: number) => Math.min(2040, Math.max(2004, y));
batchSelect.value = String(clampBatch(savedLook.batch ?? thisYear));
savedLook.batch = Number(batchSelect.value);
batchSelect.addEventListener('change', () => { savedLook.batch = Number(batchSelect.value); rebuildCharacter(); });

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
  welcome.hidden = true;
  hud.hidden = false;
  systems.setWing((localStorage.getItem('daiict-verse:wing') || null) as WingId | null);
  systems.begin();
  placeAtSpawn();
  playing = true;
  canvas.focus();
});
// "Enter campus ↵" has to work without the name box focused. Mouse clicks on the pickers don't take focus (so Enter
// still enters afterwards); buttons and links reached with Tab keep their own Enter.
document.querySelectorAll('.swatch, .wing').forEach((b) => b.addEventListener('mousedown', (e) => e.preventDefault()));
addEventListener('keydown', (e) => {
  if ((e.key !== 'Enter') || e.repeat || welcome.hidden || settings.open || settings.keysOpen) return;
  const t = e.target as HTMLElement;
  if (t !== document.body && t.tagName !== 'SELECT') return;
  e.preventDefault();
  $<HTMLFormElement>('entry-form').requestSubmit();
});
$('bike-btn').addEventListener('click', () => setVehicle('cycle'));
$('scooter-btn').addEventListener('click', () => setVehicle('scooter'));
/** Hop on `v`, or off it if already riding it. */
function setVehicle(v: Vehicle) {
  const next: Vehicle = v === 'foot' || player.vehicle === v ? 'foot' : v;
  if (next === player.vehicle) return;
  if (next !== 'foot' && oatHeight(player.x, player.z) > 0) { systems.ui.toast('No riding on the OAT steps!', '🚲'); return; }
  // A cycle taken from a stand gets parked again (back in a nearby rack slot, or right here).
  if (player.vehicle === 'cycle' && stands.riding) {
    const off = stands.drop(player.x, player.z, player.heading);
    [player.x, player.z] = collision.resolve(off.x, off.z, MOVE.foot.radius, true);
    player.speed = 0;
  }
  if (player.vehicle === 'scooter' && parkedScooters.riding) {
    const off = parkedScooters.drop(player.x, player.z, player.heading);
    [player.x, player.z] = collision.resolve(off.x, off.z, MOVE.foot.radius, true);
    player.speed = 0;
  }
  // Hopping on next to a parked cycle/scooter takes that one instead of conjuring one.
  const lot = next === 'cycle' ? stands : next === 'scooter' ? parkedScooters : null;
  const parked = lot ? lot.nearest(player.x, player.z) : null;
  if (lot && parked !== null) {
    const c = lot.take(parked);
    player.x = c.x; player.z = c.z; player.heading = c.heading;
    player.speed = player.turnRate = 0;
  }
  character.setBikeColor(stands.riding ? PARKED_CYCLE_COLOR : undefined);
  player.vehicle = next;
  player.riding = next !== 'foot';
  // Mounting/dismounting isn't instant: carry a little momentum, never a vehicle's speed on foot.
  player.speed = Math.min(player.speed, next === 'foot' ? MOVE.foot.walk : player.speed);
  character.setVehicle(next);
  $('bike-btn').classList.toggle('on', next === 'cycle');
  $('scooter-btn').classList.toggle('on', next === 'scooter');
}

// Speedometer: km/h plus what you're on; only touches the DOM when the number changes.
const SPEEDO_MODE: Record<Vehicle, string> = { foot: '🚶 Walking', cycle: '🚲 Cycle', scooter: '🛵 Scooter' };
let speedoShown = -1, speedoMode = '';
function updateSpeedo() {
  const kmh = Math.round(Math.abs(player.speed) * 3.6);
  const mode = player.vehicle === 'foot' && player.speed > MOVE.foot.walk + 0.3 ? '🏃 Running' : player.speed < 0.2 && player.vehicle === 'foot' ? '🧍 Standing' : SPEEDO_MODE[player.vehicle];
  if (kmh !== speedoShown) {
    speedoShown = kmh;
    $('speedo-val').textContent = String(kmh);
    $('speedo').classList.toggle('fast', player.speed > MOVE[player.vehicle].walk + 0.5);
  }
  if (mode !== speedoMode) $('speedo-mode').textContent = speedoMode = mode;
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
void loading.done();
if (view) {
  welcome.hidden = true;
  hud.hidden = true;
  character.root.visible = false;
  (scene.fog as THREE.Fog).far = 3000; // wide debug shots (e.g. the whole road network) must not fog out
}
let frame = 0;
let inGame = false;

renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  const time = clock.elapsedTime;
  settings.tick();
  // Minigames play in a fixed scene: no NPCs, animals, event sets/crowds, labels or the player's own avatar in the shot.
  if (systems.minigames.active !== inGame) {
    inGame = systems.minigames.active;
    people.mesh.visible = animals.mesh.visible = systems.events.root.visible = !inGame;
    character.root.visible = !inGame && !view;
    $('labels').hidden = inGame;
  }
  for (const r of world.items.results.values()) r.update?.(dt, time);
  animals.update(dt, player, skyState, playing);
  people.update(dt, player, skyState, playing);
  quality.update(dt, playing);
  playerBlob.x = character.root.position.x; playerBlob.z = character.root.position.z; playerBlob.y = groundY;
  blobs.update(character.root.visible ? [peopleBlobs, animalBlobs, [playerBlob]] : [peopleBlobs, animalBlobs],
    camera.position.x, camera.position.z, view ? 500 : 90);

  if ((skyTimer -= dt) <= 0) {
    skyTimer = 30;
    updateSky(istHour());
  }
  setClock(istHour());
  weather.update(dt, time); // after the sky so rain/fog layer on top of day/night
  skyDome.cover = weather.cloudCover;
  skyDome.update(scene, time);
  updateTreeWind(time, ({ rain: 1.8, storm: 3, cloudy: 1.3 } as Record<string, number>)[weather.state.kind] ?? 1);
  ambience.update(dt, player, skyState, playing);

  if (playing) {
    if (input.tapped('KeyT')) {
      const modes = ['morning', 'afternoon', 'evening', 'night', 'real'];
      setTimeMode(modes[(modes.indexOf(timeMode) + 1) % modes.length]);
      settings.refresh();
    }
    if (input.tapped('KeyC')) setVehicle('cycle');
    if (input.tapped('KeyV')) setVehicle('scooter');
    if (input.tapped('Space') && player.vehicle === 'foot') character.jump();
    if (input.tapped('KeyR')) radio.toggle();
    if (input.tapped('KeyP') || photoAsked) {
      if (photo.open && !photoAsked) photo.hide();
      else if (!photo.open && !fullmap.open && !systems.blocking) { photo.take(renderer, scene, camera, $('place').textContent || 'DA-IICT campus'); input.keys.clear(); }
      photoAsked = false;
    }
    if (input.tapped('KeyM') && !photo.open) fullmap.open ? fullmap.hide() : openMap();
    if (input.tapped('Escape')) { if (photo.open) photo.hide(); else if (fullmap.open) fullmap.hide(); else if (!escHadPanel) settings.toggle(); }
    const look = input.consumeLook();
    // While the map is open the world keeps running, but the player stands still.
    if (fullmap.open || photo.open || systems.blocking) look.x = look.y = look.zoom = 0;
    cam.yaw -= look.x * 0.005;
    cam.manual = look.x || look.y ? 1.2 : Math.max(0, cam.manual - dt);
    cam.pitch = THREE.MathUtils.clamp(cam.pitch + look.y * 0.004, 0.05, 1.2);
    cam.dist = THREE.MathUtils.clamp(cam.dist + look.zoom * 1.2, 3.5, 30);

    const { x: ax, y: ay } = fullmap.open || photo.open || systems.blocking ? { x: 0, y: 0 } : input.axes();
    const sprint = input.keys.has('ShiftLeft') || input.keys.has('ShiftRight');
    const m = MOVE[player.vehicle];
    const onFoot = player.vehicle === 'foot';
    const throttle = Math.min(1, Math.hypot(ax, ay));
    const maxSpeed = (sprint ? m.sprint : m.walk) * systems.speedMult();
    const prevHeading = player.heading;
    let target = 0;
    if (throttle > 0) {
      // Camera-relative movement.
      const fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw);
      const rx = -fz, rz = fx;
      const dx = fx * ay + rx * ax, dz = fz * ay + rz * ax;
      let diff = Math.atan2(-dx, -dz) - player.heading;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      if (onFoot) {
        // People pivot quickly, but a hard reversal at a run costs momentum.
        player.heading += diff * Math.min(1, dt * m.turn);
        target = maxSpeed * throttle * (Math.abs(diff) > 2 && player.speed > 4 ? 0.4 : 1);
      } else if (ay < 0 && Math.abs(diff) > 1.9) {
        // Back/S pressed on a two-wheeler: brake, then roll backwards slowly. A/D swing the rear left/right.
        target = -REVERSE_SPEED * Math.min(1, -ay + 0.3);
        if (player.speed < 0) player.heading += ax * m.turn * 0.6 * Math.min(1, -player.speed / 1.5) * dt;
      } else {
        // Two-wheelers steer with a limited turn rate (tighter when slow) and brake for U-turns.
        const rate = m.turn * (0.55 + 0.45 / (1 + player.speed * 0.08));
        player.heading += THREE.MathUtils.clamp(diff * 4, -rate, rate) * dt;
        target = Math.abs(diff) > 1.9 ? Math.min(3, maxSpeed) : maxSpeed * throttle * (1 - Math.min(0.5, Math.abs(diff) * 0.3));
      }
    }
    // Accelerate toward the target; brake harder than you speed up; vehicles coast when you let go.
    const reversing = target < 0 && player.speed <= 0;
    const rate = throttle === 0 ? m.coast : reversing ? m.accel : target > player.speed ? m.accel * (onFoot ? 1 : 1 - 0.5 * player.speed / m.sprint) : m.brake;
    player.speed = target > player.speed ? Math.min(target, player.speed + rate * dt) : Math.max(target, player.speed - rate * dt);
    // Auto-follow: while moving, swing the camera round behind the player (so going left/right turns the view too).
    // Skipped right after a manual drag, and when walking back toward the camera so it doesn't flip around.
    if (cam.manual === 0 && Math.abs(player.speed) > 0.5) {
      const behind = Math.atan2(Math.sin(player.heading - cam.yaw), Math.cos(player.heading - cam.yaw));
      if (Math.abs(behind) < 2.4) cam.yaw += behind * Math.min(1, dt * 1.6 * Math.min(1, Math.abs(player.speed) / 4));
    }
    player.turnRate = THREE.MathUtils.lerp(player.turnRate, Math.atan2(Math.sin(player.heading - prevHeading), Math.cos(player.heading - prevHeading)) / Math.max(dt, 1e-4), Math.min(1, dt * 10));

    // Sub-step so fast scooters can't tunnel through thin walls.
    const travel = player.speed * dt;
    const steps = Math.max(1, Math.ceil(travel / 0.25));
    let px = player.x, pz = player.z;
    for (let i = 0; i < steps; i++) {
      const from: [number, number] = [px, pz];
      [px, pz] = collision.resolve(px - Math.sin(player.heading) * travel / steps, pz - Math.cos(player.heading) * travel / steps, m.radius, true, onFoot);
      [px, pz] = systems.gate.constrain(from, [px, pz], m.radius); // Main Gate stays shut until you show your ID (E)
    }
    // Hitting something scrubs speed: you keep only what actually got you forward.
    const moved = Math.hypot(px - player.x, pz - player.z);
    if (Math.abs(travel) > 0.001 && moved < Math.abs(travel) * 0.6) player.speed *= Math.max(0.2, moved / Math.abs(travel));
    if (!onFoot && crossedBreaker(player.x, player.z, px, pz)) {
      if (Math.abs(player.speed) > BREAKER_SAFE) {
        player.speed *= 0.45; hopV = 3.2; wobble = 0.7;
        systems.ui.toast('Speed breaker pe uchhle! 🫨', '🫨');
        navigator.vibrate?.(80);
      } else hopV = 1.2;
    }
    player.x = px; player.z = pz;
  } else {
    // Welcome screen: slow orbit around the campus centre.
    cam.yaw += dt * 0.05;
  }

  // Stand on the surface underneath (paths sit 13 cm above the lawn); eased so path edges don't pop.
  groundY += (Math.max(groundAt(player.x, player.z), oatHeight(player.x, player.z)) - groundY) * Math.min(1, dt * 14);
  hopV -= 14 * dt; hop = Math.max(0, hop + hopV * dt); if (hop === 0 && hopV < 0) hopV = 0;
  wobble = Math.max(0, wobble - dt * 1.4);
  const shake = performance.now() / 1000;
  character.root.position.set(player.x, groundY + hop, player.z);
  character.root.rotation.y = player.heading + Math.sin(shake * 30) * 0.15 * wobble;
  character.animate(dt, player.speed, playing ? player.turnRate + Math.sin(shake * 22) * 2 * wobble : 0);

  if (view) {
    const c = view.box.getCenter(new THREE.Vector3()), size = view.box.getSize(new THREE.Vector3());
    const radius = Math.max(size.x, size.z, size.y * 1.5) * 0.5;
    const yaw = view.front + ({ front: 0, side: Math.PI / 2, back: Math.PI, oblique: Math.PI / 4, top: 0, eye: Math.PI / 4, close: Math.PI / 5 } as Record<string, number>)[viewAngle];
    const p = ({ front: 0.18, side: 0.18, back: 0.18, oblique: 0.55, top: 1.45, eye: 0.03, close: 0.12 } as Record<string, number>)[viewAngle] ?? 0.5;
    const d = viewAngle === 'eye' || viewAngle === 'close' ? radius : radius * 2.3 + 10; // eye: standing at the ring's edge, looking across (shows the sky)
    camera.position.set(c.x + Math.sin(yaw) * Math.cos(p) * d, c.y + Math.sin(p) * d, c.z + Math.cos(yaw) * Math.cos(p) * d);
    if (viewAngle === 'eye') { camera.position.y = 1.7; camera.lookAt(c.x, 6, c.z); } else if (viewAngle === 'close') { camera.position.y = 1.5; camera.lookAt(c.x, 1.1, c.z); } else camera.lookAt(c);
    sun.target.position.copy(c);
    sun.position.copy(c).add(sunOffset);
    renderer.render(scene, camera);
    if (++frame === 3) Object.assign(window, { __ready: true, __stats: { ...renderer.info.render } });
    return;
  }

  // Third-person camera with wall avoidance.
  const focus = playing ? camTarget.set(player.x, 1.6 + groundY + hop * 0.5, player.z) : camTarget.set(-60, 0, 30);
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
  systems.minigames.frame(camera, dt); // a minigame may take the camera over

  // Shadow camera follows the player.
  sun.target.position.set(player.x, 0, player.z);
  sun.position.copy(sun.target.position).add(sunOffset);

  if (playing) {
    const here = nearestLabel(world.labels, player.x, player.z, 45);
    $('place').textContent = here ? here.name : 'DA-IICT campus';
    if (fullmap.open) fullmap.draw(player, waypoint.pos);
    else minimap.draw(player.x, player.z, player.heading, waypoint.pos);
    minimap.updateDiscovered(dt, player.x, player.z);
    // I near a stand: take the cycle on foot; ride up to an empty slot to park it.
    // Same for parked scooters (E or V).
    const onFoot = player.vehicle === 'foot';
    const cycleNear = onFoot && stands.nearest(player.x, player.z) !== null;
    const scooterNear = onFoot && !cycleNear && parkedScooters.nearest(player.x, player.z) !== null;
    const canPark = player.vehicle === 'cycle' && stands.canPark(player.x, player.z, player.speed);
    const canParkScooter = player.vehicle === 'scooter' && parkedScooters.canPark(player.x, player.z, player.speed);
    systems.sidePrompt = cycleNear ? { label: CYCLE_TEXT.take, act: () => setVehicle('cycle') }
      : scooterNear ? { label: SCOOTER_TEXT.take, act: () => setVehicle('scooter') }
      : canPark ? { label: CYCLE_TEXT.park, act: () => setVehicle('foot') }
      : canParkScooter ? { label: SCOOTER_TEXT.park, act: () => setVehicle('foot') } : null;
    Object.assign(sysPlayer, { x: player.x, z: player.z, riding: player.vehicle === 'cycle', scooter: player.vehicle === 'scooter' });
    systems.update(dt, sysPlayer, skyState.hour);
    waypoint.update(player.x, player.z);
    updateSpeedo();
    labels.update(camera, player.x, player.z);
    speech.update(dt, camera);
    mess.update(dt, skyState.hour, player.x, player.z);
    if (!fullmap.open && !photo.open) guide.update(dt, player.x, player.z);
  } else { labels.hide(); mess.hide(); }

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
