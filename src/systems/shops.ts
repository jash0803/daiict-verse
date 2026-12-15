import * as THREE from 'three';
import type { Vec2 } from '../world/geo';
import { SHOPS, type ShopText } from '../content/quests';
import type { Places, Place } from './places';

export interface Shop extends ShopText { place: Place; approx: boolean }

/**
 * Where each shop is. Cafeteria and NesCafe come from OSM. The others are not mapped yet, so they sit at
 * APPROX spots near the Cafeteria / NesCafe until the cafeteria-shops building module (or a real label
 * with the shop's name) gives them a proper home. Fix the offsets here if you know better.
 */
const APPROX: Record<string, { from: string; offset: Vec2; label: RegExp }> = {
  kakas: { from: 'nescafe', offset: [6, -8], label: /kaka/i },
  amul: { from: 'cafeteria', offset: [12, -10], label: /amul/i },
  juice: { from: 'cafeteria', offset: [16, -2], label: /juice/i },
  laxmi: { from: 'cafeteria', offset: [12, 8], label: /laxmi|bakery/i },
  kpp: { from: 'nescafe', offset: [-8, -10], label: /k\+\+/i },
};

type Label = { name: string; pos: THREE.Vector3 };

export function buildShops(places: Places, labels: Label[]): { shops: Shop[]; newLabels: { name: string; pos: THREE.Vector3; height: number }[] } {
  const shops: Shop[] = [];
  const newLabels: { name: string; pos: THREE.Vector3; height: number }[] = [];
  for (const text of SHOPS) {
    const mapped = places.get(text.id);
    if (mapped) { shops.push({ ...text, place: mapped, approx: false }); continue; }
    const a = APPROX[text.id];
    const base = a && places.get(a.from);
    if (!a || !base) continue;
    const real = labels.find((l) => a.label.test(l.name));
    const at: Vec2 = real ? [real.pos.x, real.pos.z] : [base.door[0] + a.offset[0], base.door[1] + a.offset[1]];
    const place = places.addPoint(text.id, text.name, at, 4);
    shops.push({ ...text, place, approx: !real });
    if (!real) newLabels.push({ name: text.name, pos: new THREE.Vector3(place.center[0], 0, place.center[1]), height: 1 });
  }
  return { shops, newLabels };
}
