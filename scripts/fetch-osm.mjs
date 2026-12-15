// Fetches the DA-IICT campus from OpenStreetMap and bakes it into src/data/campus.json
// (local metres, x = east, z = south, origin at campus centroid).
// Usage: node scripts/fetch-osm.mjs [--refresh]
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, '.cache', 'osm.json');
const OUT = path.join(ROOT, 'src', 'data', 'campus.json');
const CAMPUS_WAY = 398144592;

const MIRRORS = [
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];
// Campus area plus a small margin so paths/buildings straddling the wall come through.
const QUERY = `[out:json][timeout:90];
way(${CAMPUS_WAY})->.b;
.b out geom;
.b map_to_area->.campus;
(nwr(area.campus);way(around.b:15)["highway"];);
out body geom;`;

async function overpass() {
  for (const url of MIRRORS) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'daiict-verse-build/0.1' },
          body: 'data=' + encodeURIComponent(QUERY),
        });
        const text = await res.text();
        if (!res.ok || !text.startsWith('{')) throw new Error(`HTTP ${res.status}`);
        const json = JSON.parse(text);
        if (!json.elements?.length) throw new Error('empty result');
        console.log(`✓ ${url} → ${json.elements.length} elements`);
        return json;
      } catch (e) {
        console.warn(`✗ ${url} (attempt ${attempt + 1}): ${e.message}`);
        await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
      }
    }
  }
  throw new Error('All Overpass mirrors failed. Try again later.');
}

async function load() {
  if (!process.argv.includes('--refresh')) {
    try { return JSON.parse(await fs.readFile(CACHE, 'utf8')); } catch {}
  }
  const json = await overpass();
  await fs.mkdir(path.dirname(CACHE), { recursive: true });
  await fs.writeFile(CACHE, JSON.stringify(json));
  return json;
}

// ---------- geometry helpers ----------
const r2 = (n) => Math.round(n * 100) / 100;
function makeProjector(lat0, lon0) {
  const kx = 111320 * Math.cos((lat0 * Math.PI) / 180);
  const kz = 110574;
  return ({ lat, lon }) => [r2((lon - lon0) * kx), r2(-(lat - lat0) * kz)];
}
function area(ring) {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += (ring[j][0] + ring[i][0]) * (ring[j][1] - ring[i][1]);
  return a / 2;
}
function centroid(ring) {
  let x = 0, z = 0;
  for (const p of ring) { x += p[0]; z += p[1]; }
  return [x / ring.length, z / ring.length];
}
function inside([x, z], ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}
function openRing(ring) {
  const r = ring.slice();
  const a = r[0], b = r[r.length - 1];
  if (r.length > 1 && a[0] === b[0] && a[1] === b[1]) r.pop();
  return r;
}
// Stitch relation member ways into closed rings.
function stitch(segments) {
  const segs = segments.map((s) => s.slice());
  const rings = [];
  const key = (p) => p[0] + ',' + p[1];
  while (segs.length) {
    let ring = segs.shift();
    let guard = 0;
    while (key(ring[0]) !== key(ring[ring.length - 1]) && guard++ < 1000) {
      const end = key(ring[ring.length - 1]);
      const i = segs.findIndex((s) => key(s[0]) === end || key(s[s.length - 1]) === end);
      if (i < 0) break;
      let s = segs.splice(i, 1)[0];
      if (key(s[0]) !== end) s = s.reverse();
      ring = ring.concat(s.slice(1));
    }
    rings.push(ring);
  }
  return rings;
}

// ---------- classification ----------
function buildingHeight(t) {
  if (t.height) return parseFloat(t.height);
  if (t['building:levels']) return parseFloat(t['building:levels']) * 3.5;
  if (t.building === 'roof') return 3.2;
  if (t.building === 'house') return 6;
  if (t.building === 'university' || t.building === 'public') return 7;
  return 4;
}
function areaKind(t) {
  if (t.leisure === 'pitch' || t.sport) return 'pitch';
  if (t.natural === 'water' || t.water) return 'water';
  if (t.natural === 'wood' || t.landuse === 'forest') return 'wood';
  if (t.leisure === 'garden' || t.leisure === 'park' || t.landuse === 'grass') return 'garden';
  if (t.amenity === 'parking') return 'parking';
  return null;
}
const PATH_WIDTH = { service: 5, footway: 2.4, path: 2, pedestrian: 4, residential: 6, unclassified: 6, tertiary: 7 };

async function main() {
  const osm = await load();
  const els = osm.elements;
  const boundaryEl = els.find((e) => e.type === 'way' && e.id === CAMPUS_WAY && e.geometry);
  if (!boundaryEl) throw new Error('Campus boundary way missing from response');

  const lat0 = boundaryEl.geometry.reduce((s, p) => s + p.lat, 0) / boundaryEl.geometry.length;
  const lon0 = boundaryEl.geometry.reduce((s, p) => s + p.lon, 0) / boundaryEl.geometry.length;
  const proj = makeProjector(lat0, lon0);
  const boundary = openRing(boundaryEl.geometry.map(proj));
  const inCampus = (ring) => inside(centroid(ring), boundary);

  const buildings = [], areas = [], paths = [], pois = [];
  let gate = null;

  for (const e of els) {
    const t = e.tags || {};
    if (e.id === CAMPUS_WAY && e.type === 'way') continue;

    // Outer/inner rings for ways and multipolygon relations.
    let outers = [], inners = [];
    if (e.type === 'way' && e.geometry) {
      const ring = e.geometry.map(proj);
      const closed = e.nodes ? e.nodes[0] === e.nodes[e.nodes.length - 1] : ring.length > 3 && ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1];
      if (closed) outers = [openRing(ring)];
      else if (t.highway && PATH_WIDTH[t.highway] !== undefined) {
        paths.push({ id: e.id, kind: t.highway, name: t.name || '', width: PATH_WIDTH[t.highway], points: ring });
        continue;
      } else if (t.barrier === 'gate' && !gate) {
        gate = { name: t.name || 'Main Gate', points: ring };
        continue;
      } else continue;
    } else if (e.type === 'relation' && e.members) {
      const seg = (role) => e.members.filter((m) => m.role === role && m.geometry).map((m) => m.geometry.map(proj));
      outers = stitch(seg('outer')).map(openRing);
      inners = stitch(seg('inner')).map(openRing);
    } else if (e.type === 'node' && t.name && (t.amenity || t.shop || t.tourism || t.leisure)) {
      const p = proj(e);
      if (inside(p, boundary)) pois.push({ id: e.id, name: t.name, kind: t.amenity || t.shop || t.tourism || t.leisure, pos: p });
      continue;
    } else continue;

    for (const outer of outers) {
      if (outer.length < 3 || !inCampus(outer)) continue;
      const holes = inners.filter((h) => inside(centroid(h), outer));
      if (t.building) {
        buildings.push({
          id: `${e.type[0]}${e.id}`,
          name: t.name || '',
          kind: t.building,
          amenity: t.amenity || t.shop || '',
          height: r2(buildingHeight(t)),
          footprint: outer,
          holes,
          area: Math.round(Math.abs(area(outer))),
        });
      } else {
        const kind = areaKind(t);
        if (kind) areas.push({ id: `${e.type[0]}${e.id}`, kind, name: t.name || '', ring: outer, holes });
      }
    }
  }

  const xs = boundary.map((p) => p[0]), zs = boundary.map((p) => p[1]);
  const out = {
    source: 'OpenStreetMap contributors (ODbL)',
    origin: { lat: lat0, lon: lon0 },
    bounds: { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) },
    boundary,
    gate,
    buildings: buildings.sort((a, b) => b.area - a.area),
    areas,
    paths,
    pois,
  };
  await fs.mkdir(path.dirname(OUT), { recursive: true });
  await fs.writeFile(OUT, JSON.stringify(out));
  console.log(`Wrote ${path.relative(ROOT, OUT)}: ${buildings.length} buildings (${buildings.filter((b) => b.name).length} named), ${areas.length} areas, ${paths.length} paths, ${pois.length} POIs, gate=${!!gate}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
