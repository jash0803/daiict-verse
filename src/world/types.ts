import type { Ring, Vec2 } from './geo';

export interface Building {
  id: string;
  name: string;
  kind: string;
  amenity: string;
  height: number;
  footprint: Ring;
  holes: Ring[];
  area: number;
}
export interface Area { id: string; kind: 'pitch' | 'water' | 'wood' | 'garden' | 'parking'; name: string; ring: Ring; holes: Ring[] }
export interface Path { id: number; kind: string; name: string; width: number; points: Vec2[] }
export interface Campus {
  origin: { lat: number; lon: number };
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  boundary: Ring;
  gate: { name: string; points: Vec2[] } | null;
  buildings: Building[];
  areas: Area[];
  paths: Path[];
  pois: { id: number; name: string; kind: string; pos: Vec2 }[];
}
