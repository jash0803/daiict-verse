import type * as THREE from 'three';
import type { Ring, Vec2 } from '../world/geo';
import type { Area, Building, Campus, Path } from '../world/types';
import type * as Kit from './kit';
import type { Props } from './props';

export interface Label { name: string; pos: THREE.Vector3; height: number }

/** What a module takes over from the default OSM renderer in src/world/campus.ts. */
export interface Claims {
  /** Building ids from campus.json, e.g. 'w378474613', 'r5968838'. Their default extrusion, collider and camera blocker are skipped. */
  buildings?: string[];
  /** Area ids from campus.json (water, pitch, garden...). Their default flat fill is skipped. */
  areas?: string[];
  /** Path ids from campus.json, or 'all'. Their default ribbon is skipped. */
  paths?: number[] | 'all';
  /** The default Main Gate placeholder is skipped. */
  gate?: boolean;
}

export interface BuildCtx {
  campus: Campus;
  building(id: string): Building;
  area(id: string): Area;
  paths: Path[];
  kit: typeof Kit;
  /** Shared instanced props (lamp posts, benches...). One draw call per prop kind for the whole campus. */
  props: Props;
}

export interface ItemResult {
  group: THREE.Group;
  /** Footprints the player can't walk through (2D rings, metres). */
  colliders: Ring[];
  /** Solid for NPCs and vehicles, open to the player on foot (steps they can climb). */
  footOpen?: Ring[];
  /** Meshes the third-person camera should not pass through (usually the main walls mesh). */
  cameraBlockers: THREE.Object3D[];
  /** Extra floating labels. Claimed named buildings keep their default label automatically. */
  labels?: Label[];
  /** Entrances, used later for quests and "enter building" prompts. */
  doors?: { name: string; pos: Vec2 }[];
  /** Per-frame animation (water, flags...). */
  update?(dt: number, time: number): void;
}

export interface ItemModule {
  slug: string;
  claims: Claims;
  /** Direction (radians, same convention as camera yaw) the main facade faces; used by ?view=<slug>&angle=front. 0 = facing +z (south). */
  front?: number;
  build(ctx: BuildCtx): ItemResult;
}
