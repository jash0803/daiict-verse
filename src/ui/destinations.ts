import { ringCentroid, type Ring, type Vec2 } from '../world/geo';
import type { Campus } from '../world/types';
import type { Places } from '../systems/places';

/** A spot you can jump to from the campus map legend. */
export interface Destination {
  name: string;
  group: string;
  /** Footprint / outline, highlighted on the map when hovered. */
  ring?: Ring;
  center: Vec2;
  /** Walkable spot outside the place where the player lands. */
  door: Vec2;
  /** Minigame spots: drawn as an emoji badge on the map instead of a name. */
  icon?: string;
  /** Club spots (with `icon`): marker colour and the building the rep stands at. `group` is the club category. */
  club?: { color: string; place: string };
}

const GROUPS: [string, RegExp][] = [
  ['Academics', /^(Lecture Theatre|Faculty Block|Lab Building|CEP Block|Resource Centre)/],
  ['Hostels', /Wing$|^Block L & M|^House of Residence/],
  ['Food & hangouts', /^(Cafeteria|NesCafe|Student Activity|OAT)/],
  ['Faculty housing', /^Faculty Residence/],
  ['Outdoors', /^(Ground|Lotus Pond|Tulip Garden|LT Parking|Main Gate)$/],
];
const ORDER = [...GROUPS.map(([g]) => g), 'Admin & services'];
const RENAME: Record<string, string> = { 'Cafeteria Building': 'Cafeteria', 'House of Residence Women': 'HoR Women' };

const groupOf = (name: string) => GROUPS.find(([, re]) => re.test(name))?.[0] ?? 'Admin & services';

/** Every named building, the named open areas and the Main Gate, grouped and sorted for the legend. */
export function buildDestinations(campus: Campus, places: Places): Destination[] {
  const out: Destination[] = [];
  const seen = new Set<string>();
  for (const b of campus.buildings) {
    if (!b.name || seen.has(b.name)) continue;
    seen.add(b.name);
    const center = ringCentroid(b.footprint);
    out.push({ name: RENAME[b.name] ?? b.name, group: groupOf(b.name), ring: b.footprint, center, door: places.doorOf(b.footprint, center) });
  }
  for (const a of campus.areas) {
    if (!a.name || seen.has(a.name) || groupOf(a.name) !== 'Outdoors') continue;
    seen.add(a.name);
    const center = ringCentroid(a.ring);
    out.push({ name: a.name, group: 'Outdoors', ring: a.ring, center, door: places.freeNear(places.edgePoint(a.ring, center, 2), 8) });
  }
  const gate = places.get('gate');
  if (gate) out.push({ name: 'Main Gate', group: 'Outdoors', center: gate.center, door: gate.door });
  const num = new Intl.Collator('en', { numeric: true });
  return out.sort((a, b) => ORDER.indexOf(a.group) - ORDER.indexOf(b.group) || num.compare(a.name, b.name));
}
