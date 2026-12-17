/**
 * Registry of detailed item modules. Each agent adds ONE import + one entry to MODULES, in queue order.
 * See "Adding new systems" in CONTRIBUTING.md for what a module looks like.
 */
import * as THREE from 'three';
import * as kit from './kit';
import { Props } from './props';
import type { BuildCtx, ItemModule, ItemResult } from './types';
import type { Campus } from '../world/types';
import { item as mainGate } from './main-gate';
import { item as roadsPaths } from './roads-paths';
import { item as water } from './water';
import { item as admin } from './admin';
import { item as resourceCentre } from './resource-centre';
import { item as facultyBlocks } from './faculty-blocks';
import { item as cepBlock } from './cep-block';
import { item as labBuilding } from './lab-building';
import { item as lectureTheatres } from './lecture-theatres';
import { item as boysHostels } from './boys-hostels';
import { item as cafeteriaShops } from './cafeteria-shops';
import { item as groundsSports } from './grounds-sports';
import { item as sacOat } from './sac-oat';
import { item as womenHostel } from './women-hostel';
import { item as sweep } from './sweep';

export const MODULES: ItemModule[] = [
  mainGate,
  roadsPaths,
  water,
  admin,
  resourceCentre,
  facultyBlocks,
  cepBlock,
  labBuilding,
  lectureTheatres,
  boysHostels,
  cafeteriaShops,
  groundsSports,
  sacOat,
  womenHostel,
  sweep,
  // 1 main-gate, 2 roads-paths, 3 water, 4 admin, ... (added by agents, in order)
];

export interface BuiltItems {
  group: THREE.Group;
  results: Map<string, ItemResult & { bounds: THREE.Box3; front: number; triangles: number; drawCalls: number }>;
  claimedBuildings: Set<string>;
  claimedAreas: Set<string>;
  claimedPaths: Set<number> | 'all';
  claimedGate: boolean;
  props: Props;
}

export function buildItems(campus: Campus): BuiltItems {
  const props = new Props();
  const claimedBuildings = new Set<string>(), claimedAreas = new Set<string>();
  let claimedPaths: Set<number> | 'all' = new Set();
  let claimedGate = false;
  for (const m of MODULES) {
    m.claims.buildings?.forEach((id) => claimedBuildings.add(id));
    m.claims.areas?.forEach((id) => claimedAreas.add(id));
    if (m.claims.paths === 'all') claimedPaths = 'all';
    else if (claimedPaths !== 'all') m.claims.paths?.forEach((id) => (claimedPaths as Set<number>).add(id));
    if (m.claims.gate) claimedGate = true;
  }

  const ctx: BuildCtx = {
    campus,
    building(id) {
      const b = campus.buildings.find((x) => x.id === id);
      if (!b) throw new Error(`Unknown building id ${id}`);
      return b;
    },
    area(id) {
      const a = campus.areas.find((x) => x.id === id);
      if (!a) throw new Error(`Unknown area id ${id}`);
      return a;
    },
    paths: campus.paths,
    kit,
    props,
  };

  const group = new THREE.Group();
  group.name = 'items';
  const results: BuiltItems['results'] = new Map();
  for (const m of MODULES) {
    try {
      const r = m.build(ctx);
      r.group.name ||= m.slug;
      group.add(r.group);
      let drawCalls = 0;
      r.group.traverse((o) => { if ((o as THREE.Mesh).isMesh) drawCalls++; });
      results.set(m.slug, { ...r, bounds: new THREE.Box3().setFromObject(r.group), front: m.front ?? 0, triangles: kit.triangles(r.group), drawCalls });
    } catch (e) {
      console.error(`[buildings] ${m.slug} failed to build`, e);
    }
  }
  group.add(props.build());
  return { group, results, claimedBuildings, claimedAreas, claimedPaths, claimedGate, props };
}
