import type { Estate, V3 } from './estate';

// Main-road fences from the final .blend (v13, 2026-12-07; data/road_fences.json from tools/road_fences.py).
// Rule: every fence facing the main road stands on the road edge, side fences run up to it, gates sit in the line, no
// gaps, no doubles. Plot fences ~0.9 m; the pool screen along the road 1.88 m. estate.json stays as it is: the old
// road-facing runs are dropped here, the new lines and the 13 side pieces added, and the 13 road gates moved, before
// the fences are built (fences.ts), so walking, the gates and the garden strips all follow the new lines.
export interface RoadFences {
  remove: number[];
  segs: [number, number, number, number, number][];   // x0, z0, x1, z1, tall
  gates: { id: string; i: number; section: number; plot: string; a: [number, number]; b: [number, number]; tall: boolean }[];
  poolCut: { c0: number; c1: number; band: number; x0: number; x1: number; zmax: number; keep?: number[] };
}

export function loadRoadFences(): Promise<RoadFences | null> {
  if (new URLSearchParams(location.search).has('oldfences')) return Promise.resolve(null);   // the before picture
  return fetch(new URL('data/road_fences.json', document.baseURI).href).then((r) => (r.ok ? r.json() : null)).catch(() => null);
}

/** inside the band of the old pool screen run (its fence parts in others_pool.glb are hidden there, extras.ts) */
export function inPoolCut(c: RoadFences['poolCut'], x: number, z: number): boolean {
  return x > c.x0 && x < c.x1 && z < c.zmax && Math.abs(z - (c.c0 + c.c1 * x)) < c.band;
}

const SPAN = 2.4;   // fences.ts FENCE.maxSpan: each new piece is cut to posts at most this far apart, each on the ground
export function applyRoadFences(estate: Estate, rf: RoadFences | null, heightAt: (x: number, z: number) => number | null) {
  if (!rf) return;
  const y = (x: number, z: number) => heightAt(x, z) ?? estate.lawnY;
  const drop = new Set(rf.remove);
  // the old pool run also stood in estate.json as a plot fence along the same line: it goes with it
  estate.fences.forEach(([a, b], i) => { if (inPoolCut(rf.poolCut, a[0], a[2]) && inPoolCut(rf.poolCut, b[0], b[2])) drop.add(i); });
  const kept = estate.fences.filter((_, i) => !drop.has(i));
  const tall: boolean[] = kept.map(() => false);
  for (const [x0, z0, x1, z1, t] of rf.segs) {
    const L = Math.hypot(x1 - x0, z1 - z0); if (L < 0.02) continue;
    const n = Math.max(1, Math.ceil(L / SPAN));
    for (let k = 0; k < n; k++) {
      const ax = x0 + (x1 - x0) * k / n, az = z0 + (z1 - z0) * k / n, bx = x0 + (x1 - x0) * (k + 1) / n, bz = z0 + (z1 - z0) * (k + 1) / n;
      kept.push([[ax, y(ax, az), az], [bx, y(bx, bz), bz]]); tall.push(!!t);
    }
  }
  estate.fences = kept; estate.fenceTall = tall;
  for (const g of rf.gates) {
    const edge: [V3, V3] = [[g.a[0], y(g.a[0], g.a[1]), g.a[1]], [g.b[0], y(g.b[0], g.b[1]), g.b[1]]];
    if (g.i >= 0 && estate.gates[g.i]) { estate.gates[g.i].edge = edge; estate.gates[g.i].tall = g.tall; }
    else estate.gates.push({ section: g.section, plot: g.plot, edge, tall: g.tall });
  }
  estate.poolCut = rf.poolCut;
}
