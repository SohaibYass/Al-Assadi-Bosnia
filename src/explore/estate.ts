// Estate data (built from the final model by tools/build_web_data.py). three.js coordinates: x east, y up, z = -north.
export function isFocusedSection(s: number) { return s === 1 || s === 2 || s === 3; }

export type V3 = [number, number, number];
export type V2 = [number, number];

export interface HouseType { name: string; short: string; blurb: string; footprint?: [number, number, number, number] }
export interface Section { name: string; note: string; bbox: [number, number, number, number]; houses: number }
export interface Plot {
  id: string;            // e.g. "s2-14a"
  section: number;
  plot: string;          // e.g. "14A"
  area: number;          // official schedule, m²
  outline: V2[];         // [x, z]
  center: V3;
  kind: 'house' | 'shared';
  type?: string;         // v001 | v003 | plan336
  road?: string;
  use?: string;
  house?: { pos: V3; rotY: number };
  path?: V2[];
}
export interface Estate {
  version: number;
  source: string;
  lawnY: number;
  types: Record<string, HouseType>;
  sections: Record<string, Section>;
  plots: Plot[];
  fences: [V3, V3][];
  fenceTall?: boolean[];   // per fence: the 1.88 m pool screen (roadfences.ts)
  gates: { section: number; plot: string; edge: [V3, V3]; tall?: boolean }[];
  poolCut?: { c0: number; c1: number; band: number; x0: number; x1: number; zmax: number; keep?: number[] };   // the old pool screen run, hidden (roadfences.ts)
  roads: V2[][];
  ground?: GroundMeta;
  river?: V2[][];
  amenities?: Record<string, number[]>;
}
export interface GroundMeta {
  box: [number, number, number, number, number]; // x0, y0 (blender), tile, nx, ny
  sun_dir: V3;            // blender light travel direction
  tiles: Record<string, { sections: number[] }>;
}

export function pointInPoly(x: number, z: number, poly: V2[]): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

export function plotAt(estate: Estate, x: number, z: number): Plot | undefined {
  for (const p of estate.plots) if (pointInPoly(x, z, p.outline)) return p;
  return undefined;
}

export function plotLabel(p: Plot): string { return `Plot ${p.plot}`; }
export function sectionLabel(s: number): string { return `Section ${s}`; }

export async function loadEstate(): Promise<Estate> {
  const r = await fetch(new URL('data/estate.json', document.baseURI).href);
  if (!r.ok) throw new Error(`Estate data could not load (${r.status}).`);
  return r.json();
}
