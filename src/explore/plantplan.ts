import type { Estate, Plot } from './estate';

// Where every plant goes (2026-12-06, Kaiser: "add the best real looking gardens and trees ... every single sector every
// single plot every single house"). Pure layout, no drawing: plants.ts draws it. One style for the whole estate, each
// plot a little different from a seed of its id. Never on a road, the river, a path, inside a house or in front of a door.
//   hedge  : a clipped evergreen along the side and back fences, just inside the plot (one shrub kind per plot)
//   bed    : flowers and ornamental grass on both sides of the front path and along the front fence
//   pot    : terracotta pots either side of the front door
//   tree   : one specimen tree in each back garden (bigger plots two), street trees in the verges, trees along the
//            riverbank and round the estate edge, conifers among them towards the slopes
export type Kind = 'hedge' | 'flower' | 'grass' | 'pot' | 'tree' | 'conifer' | 'shrub';
export interface Plant { kind: Kind; sp: number; x: number; z: number; rot: number; s: number; tint: number; plot?: string }

type P2 = [number, number];
// Centerline of the public gravel walk, measured from the river path surface.
const riverWalk: P2[] = [
  [5.7, 91.0], [0.17, 64.0], [-0.6, 55.0], [1.24, 50.0],
  [4.01, 45.0], [7.78, 40.0], [15.0, 33.27], [20.0, 29.73],
  [25.0, 26.89], [30.0, 24.66], [35.0, 23.43], [50.0, 21.27],
  [65.0, 20.96], [80.0, 22.43], [90.0, 24.19], [100.0, 26.73],
  [115.0, 31.65], [125.0, 36.5], [135.0, 43.11], [150.0, 56.34],
  [160.0, 62.88], [170.0, 67.34], [180.0, 70.57], [185.0, 71.72],
  [190.0, 72.26], [195.0, 72.26], [200.0, 71.72], [215.0, 69.11],
  [225.0, 68.34], [230.0, 67.57], [240.0, 65.11], [245.0, 64.65],
  [250.0, 64.95], [260.0, 66.49], [265.0, 67.72], [277.5, 71.88],
];

function rng(seed: string) {
  let h = 2166136261; for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}
function inPoly(x: number, z: number, poly: P2[]) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}
function segDist(x: number, z: number, a: P2, b: P2) {
  const dx = b[0] - a[0], dz = b[1] - a[1]; const L = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L));
  return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz);
}
interface Shape { poly: P2[]; bb: [number, number, number, number] }
const shape = (poly: P2[]): Shape => {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of poly) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  return { poly, bb: [x0, z0, x1, z1] };
};
const inShape = (x: number, z: number, s: Shape, pad = 0) =>
  x > s.bb[0] - pad && x < s.bb[2] + pad && z > s.bb[1] - pad && z < s.bb[3] + pad && inPoly(x, z, s.poly);
function nearPoly(x: number, z: number, s: Shape, d: number) {
  if (x < s.bb[0] - d || x > s.bb[2] + d || z < s.bb[1] - d || z > s.bb[3] + d) return false;
  if (inPoly(x, z, s.poly)) return true;
  for (let i = 0, j = s.poly.length - 1; i < s.poly.length; j = i++) if (segDist(x, z, s.poly[j], s.poly[i]) < d) return true;
  return false;
}

// lawn(x, z): optional test from the estate picture (true on grass), used where the data has no outline for paving and
// paths (the shared gardens round the restaurant, courtyard and pool). The build tool passes it; without it, all pass.
// road: the main-road fences of the final model (v13, tools/road_fences.py): their lines and the moved gates. A front bed
// that ran along an old road-facing fence goes onto the new line instead (same band, plot side, cut at gates and paths);
// the old loop still runs and draws its numbers, so every other plant keeps its place.
export interface RoadBeds { lines: P2[][]; gates: P2[]; fences: [number, number, number, number][]; removed?: number[] }   // removed: indices into estate.fences   // fences: every new piece (lines and sides)
function polyProject(P: P2[], x: number, z: number): { d: number; s: number } {
  let best = { d: Infinity, s: 0 }, acc = 0;
  for (let i = 0; i + 1 < P.length; i++) {
    const a = P[i], b = P[i + 1]; const dx = b[0] - a[0], dz = b[1] - a[1]; const L = Math.hypot(dx, dz) || 1e-9;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (L * L)));
    const d = Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz); if (d < best.d) best = { d, s: acc + t * L };
    acc += L;
  }
  return best;
}
function polyAt(P: P2[], s: number): { x: number; z: number; ex: number; ez: number } {
  let acc = 0;
  for (let i = 0; i + 1 < P.length; i++) {
    const a = P[i], b = P[i + 1]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9;
    if (s <= acc + L || i + 2 === P.length) { const t = Math.max(0, Math.min(1, (s - acc) / L)); return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, ex: (b[0] - a[0]) / L, ez: (b[1] - a[1]) / L }; }
    acc += L;
  }
  return { x: P[0][0], z: P[0][1], ex: 1, ez: 0 };
}

export function plantPlan(estate: Estate, footprint: (p: Plot) => P2[], dense: boolean, lawn: (x: number, z: number) => boolean = () => true, road?: RoadBeds): Plant[] {
  const out: Plant[] = [];
  const plots = estate.plots.map((p) => ({ p, s: shape(p.outline as P2[]) }));
  const roads = (estate.roads as unknown as P2[][]).map(shape);
  const river = ((estate as unknown as { river: P2[][] }).river ?? []).map(shape);
  const houses = estate.plots.filter((p) => p.house).map((p) => shape(footprint(p)));
  const paths = estate.plots.filter((p) => p.path && p.path.length >= 4).map((p) => shape(p.path as P2[]));
  const am = (estate.amenities ?? {}) as Record<string, number[]>;
  const amBoxes = Object.entries(am).filter(([k, b]) => k.endsWith('_box') && b.length >= 4)
    .map(([, b]) => shape([[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]]));
  const blocked = (x: number, z: number, pad: number) =>
    roads.some((r) => nearPoly(x, z, r, pad)) || river.some((r) => nearPoly(x, z, r, pad)) ||
    houses.some((h) => nearPoly(x, z, h, pad + 1)) || paths.some((q) => nearPoly(x, z, q, pad));
  const plotAt = (x: number, z: number) => plots.find((q) => inShape(x, z, q.s));
  const gates = estate.gates.map((g) => [(g.edge[0][0] + g.edge[1][0]) / 2, (g.edge[0][2] + g.edge[1][2]) / 2] as P2);
  // Peer 2026-12-07: every plant that lined an old road-facing fence (front beds, hedges, the shared gardens' borders)
  // moves onto the matching new v13 line, on the inside, cut at gates and paths, nothing along side fences.
  // An edge is matched piece by piece (every 0.5 m): a piece goes with the nearest new line within maxD that runs
  // parallel there (|cos| >= 0.94) and is not across a road (the strip between them is not road). An old edge can so
  // move onto two lines (it ran past a corner or a gate). A plant on an edge whose nearest old fence was taken away
  // (road_fences 'remove') is dropped even where no line matched (the little jogs of the old run).
  type Run = { P: P2[]; t0: number; t1: number; s0: number; s1: number };
  type Relay = Run & { tag: string; i: number };
  const trash: Plant[] = [];
  const oldF = (estate.fences as unknown as number[][][]).map(([a, b]) => [a[0], a[2], b[0], b[2]]);
  const gone = new Set(road?.removed ?? []);
  const removedAt = (x: number, z: number) => {
    if (!gone.size) return false;
    let bi = -1, bd = 0.8;
    for (let k = 0; k < oldF.length; k++) { const f = oldF[k]; const d = segDist(x, z, [f[0], f[1]], [f[2], f[3]]); if (d < bd) { bd = d; bi = k; } }
    return bi >= 0 && gone.has(bi);
  };
  const matchEdge = (a: P2, ex: number, ez: number, L: number, maxD: number): Run[] => {
    const res: Run[] = []; if (!road) return res; let cur: Run | null = null;
    for (let t = 0.25; t < L; t += 0.5) {
      const x = a[0] + ex * t, z = a[1] + ez * t; let best: { P: P2[]; s: number; d: number } | null = null;
      for (const P of road.lines) {
        if (P.length < 2) continue;
        const pr = polyProject(P, x, z); if (pr.d > maxD || (best && pr.d >= best.d)) continue;
        const m = polyAt(P, pr.s); if (Math.abs(m.ex * ex + m.ez * ez) < 0.94) continue;
        if ([0.25, 0.5, 0.75].some((f) => roads.some((rd) => inShape(x + (m.x - x) * f, z + (m.z - z) * f, rd)))) continue;
        best = { P, s: pr.s, d: pr.d };
      }
      if (best && cur && cur.P === best.P) { cur.t1 = t; cur.s0 = Math.min(cur.s0, best.s); cur.s1 = Math.max(cur.s1, best.s); }
      else { if (cur) res.push(cur); cur = best ? { P: best.P, t0: t, t1: t, s0: best.s, s1: best.s } : null; }
    }
    if (cur) res.push(cur);
    return res.filter((m) => m.t1 - m.t0 >= 0.9).map((m) => ({ ...m, t0: m.t0 - 0.25, t1: m.t1 + 0.25, s0: m.s0 - 0.25, s1: m.s1 + 0.25 }));
  };
  // a plot's pieces on the same line and of the same kind joined into one stretch (gaps under 2.5 m: the short edges)
  const mergeRuns = (list: Relay[]) => {
    const res: Relay[] = [];
    for (const m of [...list].sort((u, v) => u.s0 - v.s0)) {
      const o = res.find((k) => k.P === m.P && k.tag === m.tag && m.s0 <= k.s1 + 2.5 && m.s1 >= k.s0 - 2.5);
      if (o) { o.s0 = Math.min(o.s0, m.s0); o.s1 = Math.max(o.s1, m.s1); } else res.push({ ...m });
    }
    return res;
  };
  // one row along a new line, on the plot side (cx, cz: the plot's centroid), cut at the moved gates, the paths and
  // anything blocked, never on a side fence; mk(x, z, at, t) makes the plant (null = skip), t from the stretch's start
  const layLine = (o: { P: P2[]; s0: number; s1: number }, cx: number, cz: number, rr: () => number, t0: number, dt: number, inset: number, gap: number, pad: number,
    mk: (x: number, z: number, at: { x: number; z: number; ex: number; ez: number }, t: number) => Plant | null) => {
    for (let t = o.s0 + t0; t < o.s1 - 0.3; t += dt) {
      const at = polyAt(o.P, t); let ix = -at.ez, iz = at.ex; if ((cx - at.x) * ix + (cz - at.z) * iz < 0) { ix = -ix; iz = -iz; }
      const k = inset + (rr() - 0.5) * 0.1; const x = at.x + ix * k, z = at.z + iz * k; const pl = mk(x, z, at, t - o.s0);
      if (!pl) continue;
      if (road!.gates.some((g) => Math.hypot(g[0] - x, g[1] - z) < gap)) continue;
      if (blocked(x, z, pad)) continue;
      if (road!.fences.some((f) => segDist(x, z, [f[0], f[1]], [f[2], f[3]]) < 0.3)) continue;   // never on a side fence
      out.push(pl);
    }
  };

  // ---------- gardens, one per house plot ----------
  for (const { p, s } of plots) {
    if (p.kind !== 'house' || !p.house) continue;
    const r = rng(p.id);
    const r2 = rng(p.id + '|bed2'); const r3 = rng(p.id + '|bed3');   // the second bed row (2026-12-07) has its own draws: every older plant keeps its place
    const hedgeSp = Math.floor(r() * 4);              // this garden's hedge shrub
    const bedMix = r();                                // flower / grass balance of the beds
    const poly = s.poly; const n = poly.length;
    const hx = p.house.pos[0], hz = p.house.pos[2];
    // the front: from the door (path start) towards the gate
    const q = p.path as P2[] | undefined;
    const door: P2 = q && q.length >= 4 ? [(q[0][0] + q[1][0]) / 2, (q[0][1] + q[1][1]) / 2] : [hx, hz];
    const gate: P2 = q && q.length >= 4 ? [(q[2][0] + q[3][0]) / 2, (q[2][1] + q[3][1]) / 2] : door;
    let fx = gate[0] - door[0], fz = gate[1] - door[1]; const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
    // centroid to tell inside from outside along each edge
    let cx = 0, cz = 0; for (const [x, z] of poly) { cx += x; cz += z; } cx /= n; cz /= n;
    const relay: Relay[] = [];
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1.5) continue;
      const ex = (b[0] - a[0]) / L, ez = (b[1] - a[1]) / L;
      let nx = -ez, nz = ex; const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      if ((cx - mx) * nx + (cz - mz) * nz < 0) { nx = -nx; nz = -nz; }   // inward normal
      // front edge = the one facing the gate direction (its inward normal points back at the house)
      const front = -(nx * fx + nz * fz) > 0.7 && segDist(gate[0], gate[1], a, b) < 3;
      const step = front ? 1.15 : 0.78;
      // an edge on the main road (front bed or hedge): its plants go onto the new v13 line(s) it moved to; the old band
      // is still laid out (same draws, so every other plant keeps its place) but dropped there
      const runs = matchEdge(a, ex, ez, L, 6);
      for (const m of runs) relay.push({ ...m, tag: front ? 'front' : 'hedge', i });
      const sinkAt = (t: number) => (runs.some((m) => t >= m.t0 - 0.45 && t <= m.t1 + 0.45) || removedAt(a[0] + ex * t, a[1] + ez * t) ? trash : out);
      for (let t = step / 2; t < L - 0.3; t += step) {
        const jit = (r() - 0.5) * 0.12;
        const x = a[0] + ex * t + nx * (0.65 + jit), z = a[1] + ez * t + nz * (0.65 + jit);
        if (gates.some((g) => Math.hypot(g[0] - x, g[1] - z) < 2.2)) continue;
        if (blocked(x, z, 0.5) || !inShape(x, z, s)) continue;
        if (front) {
          // 2026-12-07 (Kaiser via the review session: no dirt, no dry tufts): the front bed's first row is green shrubs
          r();   // the old grass/flower draw, kept so every later plant keeps its place
          sinkAt(t).push({ kind: 'shrub', sp: Math.floor(r() * 3), x, z, rot: r() * 6.283, s: 0.46 + r() * 0.2, tint: r(), plot: p.id });
        } else {
          // clipped box hedge (plants.ts hedgeBox): along the edge (its local x = the edge direction), one height per row
          // (the r() for the old random turn is still drawn, so every later plant keeps its place)
          sinkAt(t).push({ kind: 'hedge', sp: hedgeSp, x, z, rot: (r(), (Math.atan2(-ez, ex) + 6.2832) % 6.2832), s: 0.99 + r() * 0.02, tint: r(), plot: p.id });
        }
      }
      // the front bed fully planted (Kaiser 2026-12-07: "why does dirt show in the gardens ... lush, real gardens"): a
      // staggered row between the first, at the fence side and the lawn side of the 1.3 m strip in turn, mixing low
      // shrubs, flowers and grasses
      // A continuous planted band (review 2026-12-07): shrubs every ~0.58 m along the fence (this row sits between the
      // first row's shrubs, nearer the fence), and periwinkle in front of them on the lawn side, no lawn inside the bed
      if (front) {
        for (let t = step; t < L - 0.3; t += step) {
          const inset = 0.38 + (r2() - 0.5) * 0.1;
          const x = a[0] + ex * t + nx * inset, z = a[1] + ez * t + nz * inset;
          r2(); const sp = Math.floor(r2() * 3), rot = r2() * 6.283, sc = r2(), tint = r2();
          if (gates.some((g) => Math.hypot(g[0] - x, g[1] - z) < 2.2)) continue;
          if (blocked(x, z, 0.35) || !inShape(x, z, s)) continue;
          sinkAt(t).push({ kind: 'shrub', sp, x, z, rot, s: 0.44 + sc * 0.2, tint, plot: p.id });
        }
        for (let t = step / 4; t < L - 0.3; t += step / 2) {
          const inset = 1.02 + (r3() - 0.5) * 0.1;
          const x = a[0] + ex * t + nx * inset, z = a[1] + ez * t + nz * inset;
          const sp = 1 + Math.floor(r3() * 2), rot = r3() * 6.283, sc = r3(), tint = r3();
          if (gates.some((g) => Math.hypot(g[0] - x, g[1] - z) < 2.0)) continue;
          if (blocked(x, z, 0.3) || !inShape(x, z, s)) continue;
          sinkAt(t).push({ kind: 'flower', sp, x, z, rot, s: 0.75 + sc * 0.35, tint, plot: p.id });
        }
      }
    }
    // the moved stretches: the front band (shrubs at 0.65 m and 0.38 m in, periwinkle at 1.02 m, rng '|road<i>') and the
    // clipped hedge (0.65 m in, along the line, the garden's own shrub, rng '|roadh<i>'), never a hedge on a front stretch
    const moved = mergeRuns(relay); const fronts = moved.filter((m) => m.tag === 'front');
    for (const m of moved) {
      if (m.tag === 'front') {
        const rr = rng(p.id + '|road' + m.i), step = 1.15;
        layLine(m, cx, cz, rr, step / 2, step, 0.65, 2.2, 0.5, (x, z) => ({ kind: 'shrub', sp: Math.floor(rr() * 3), x, z, rot: rr() * 6.283, s: 0.46 + rr() * 0.2, tint: rr(), plot: p.id }));
        layLine(m, cx, cz, rr, step, step, 0.38, 2.2, 0.35, (x, z) => ({ kind: 'shrub', sp: Math.floor(rr() * 3), x, z, rot: rr() * 6.283, s: 0.44 + rr() * 0.2, tint: rr(), plot: p.id }));
        layLine(m, cx, cz, rr, step / 4, step / 2, 1.02, 2.0, 0.3, (x, z) => ({ kind: 'flower', sp: 1 + Math.floor(rr() * 2), x, z, rot: rr() * 6.283, s: 0.75 + rr() * 0.35, tint: rr(), plot: p.id }));
      } else {
        const rr = rng(p.id + '|roadh' + m.i), step = 0.78;
        layLine(m, cx, cz, rr, step / 2, step, 0.65, 2.2, 0.5, (x, z, at, t) => {
          const pl: Plant = { kind: 'hedge', sp: hedgeSp, x, z, rot: (Math.atan2(-at.ez, at.ex) + 6.2832) % 6.2832, s: 0.99 + rr() * 0.02, tint: rr(), plot: p.id };
          return fronts.some((f) => f.P === m.P && m.s0 + t > f.s0 - 0.5 && m.s0 + t < f.s1 + 0.5) ? null : pl;
        });
      }
    }
    // beds both sides of the front path, a pot either side of the door
    if (q && q.length >= 4) {
      const px = -fz, pz = fx;
      for (let t = 1.6; t < fl - 1.2; t += 1.25) for (const side of [-1, 1]) {
        if (r() < 0.12) continue;
        const x = door[0] + fx * t + px * side * (1.15 + r() * 0.2), z = door[1] + fz * t + pz * side * (1.15 + r() * 0.2);
        if (blocked(x, z, 0.35) || !inShape(x, z, s)) continue;
        const g = r() < 0.25 + bedMix * 0.35;   // path beds: green shrubs and periwinkle, never dry grass tufts
        out.push({ kind: g ? 'shrub' : 'flower', sp: Math.floor(r() * 3), x, z, rot: r() * 6.283, s: g ? 0.44 + r() * 0.2 : 0.7 + r() * 0.45, tint: r(), plot: p.id });
      }
      for (const side of [-1, 1]) {
        const x = door[0] + fx * 0.9 + px * side * 1.25, z = door[1] + fz * 0.9 + pz * side * 1.25;
        if (!houses.some((h) => inShape(x, z, h))) out.push({ kind: 'pot', sp: 0, x, z, rot: r() * 6.283, s: 0.85 + r() * 0.2, tint: r(), plot: p.id });
      }
    }
    // specimen tree(s) in the back garden: behind the house, off to one side, clear of fences and the house
    const area = p.area ?? 800; const nTree = area > 1100 ? 2 : 1;
    for (let k = 0, tries = 0; k < nTree && tries < 40; tries++) {
      const back = 6 + r() * 10, side = (r() - 0.5) * 16;
      const x = hx - fx * back - fz * side, z = hz - fz * back + fx * side;
      if (!inShape(x, z, s) || blocked(x, z, 3)) continue;
      let edge = Infinity; for (let i = 0; i < n; i++) edge = Math.min(edge, segDist(x, z, poly[i], poly[(i + 1) % n]));
      if (edge < 3.2) continue;
      out.push({ kind: 'tree', sp: Math.floor(r() * 3), x, z, rot: r() * 6.283, s: 0.85 + r() * 0.35, tint: r(), plot: p.id }); k++;
    }
  }

  // ---------- common areas: the shared gardens get the richest planting ----------
  // a deep mixed border along every edge (flowers, grasses, flowering shrubs in drifts) and three to five ornamental
  // trees a few metres in from the edge, each with a drift of shrubs and flowers at its foot
  // the amenity buildings themselves (their boxes are loose): a circle round each model's origin
  const core: [number, number, number][] = [['pool', 24], ['restaurant', 20], ['playground', 9], ['courtyard', 34]]
    .filter(([k]) => Array.isArray(am[k as string])).map(([k, rad]) => [am[k as string][0], am[k as string][2], rad as number]);
  for (const { p, s } of plots) {
    if (p.kind === 'house') continue;
    const r = rng('common-' + p.id); const poly = s.poly; const n = poly.length;
    let cx = 0, cz = 0; for (const [x, z] of poly) { cx += x; cz += z; } cx /= n; cz /= n;
    const relay: Relay[] = [];
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1.5) continue;
      const ex = (b[0] - a[0]) / L, ez = (b[1] - a[1]) / L;
      let nx = -ez, nz = ex; if ((cx - (a[0] + b[0]) / 2) * nx + (cz - (a[1] + b[1]) / 2) * nz < 0) { nx = -nx; nz = -nz; }
      // a border along an old road-facing fence (the pool's old screen run) moves onto the new line (the pool screen
      // L010/L011 and its east end), up to 9 m away (the pool garden's edge stood 6-8.5 m in from the new screen)
      const runs = matchEdge(a, ex, ez, L, 9);
      for (const m of runs) relay.push({ ...m, tag: 'border', i });
      const sinkAt = (t: number) => (runs.some((m) => t >= m.t0 - 0.45 && t <= m.t1 + 0.45) || removedAt(a[0] + ex * t, a[1] + ez * t) ? trash : out);
      for (let t = 0.5; t < L - 0.3; t += 0.9) for (const row of [0.8, 1.9]) {   // two rows: low at the front, taller behind
        const drift = Math.sin((t + i * 7) * 0.35) * 0.5 + 0.5;                    // drifts, not a checkerboard
        const x = a[0] + ex * t + nx * (row + (r() - 0.5) * 0.3), z = a[1] + ez * t + nz * (row + (r() - 0.5) * 0.3);
        if (gates.some((g) => Math.hypot(g[0] - x, g[1] - z) < 2.5) || blocked(x, z, 0.5) || !inShape(x, z, s) || !lawn(x, z)) continue;
        const kind: Kind = row > 1 ? (drift > 0.55 ? 'shrub' : 'grass') : (drift > 0.3 ? 'flower' : 'grass');
        sinkAt(t).push({ kind, sp: Math.floor(r() * 3), x, z, rot: r() * 6.283, s: 0.8 + r() * 0.5, tint: r(), plot: p.id });
      }
    }
    for (const m of mergeRuns(relay)) {
      const rr = rng('common-' + p.id + '|road' + m.i);
      for (const row of [0.8, 1.9]) layLine(m, cx, cz, rr, 0.5, 0.9, row, 2.5, 0.5, (x, z, _at, t) => {
        const drift = Math.sin((t + m.i * 7) * 0.35) * 0.5 + 0.5;
        const kind: Kind = row > 1 ? (drift > 0.55 ? 'shrub' : 'grass') : (drift > 0.3 ? 'flower' : 'grass');
        const pl: Plant = { kind, sp: Math.floor(rr() * 3), x, z, rot: rr() * 6.283, s: 0.8 + rr() * 0.5, tint: rr(), plot: p.id };
        return lawn(x, z) ? pl : null;
      });
    }
    const nT = Math.min(5, Math.max(3, Math.round((p.area ?? 1000) / 380))); const placed: P2[] = [];
    for (let k = 0, tries = 0; k < nT && tries < 200; tries++) {
      const [x0, z0, x1, z1] = s.bb; const x = x0 + r() * (x1 - x0), z = z0 + r() * (z1 - z0);
      if (!inShape(x, z, s) || blocked(x, z, 3) || placed.some(([a, b]) => Math.hypot(a - x, b - z) < 12)) continue;
      if (core.some(([ax, az, rad]) => Math.hypot(ax - x, az - z) < rad)) continue;
      let edge = Infinity; for (let i = 0; i < n; i++) edge = Math.min(edge, segDist(x, z, poly[i], poly[(i + 1) % n]));
      if (edge < 3.5 || edge > 6) continue;
      let grass = true; for (let a = 0; a < 6.28 && grass; a += 0.785) grass = lawn(x + Math.cos(a) * 2.5, z + Math.sin(a) * 2.5);
      if (!grass || !lawn(x, z)) continue;
      placed.push([x, z]); out.push({ kind: 'tree', sp: Math.floor(r() * 3), x, z, rot: r() * 6.283, s: 0.95 + r() * 0.35, tint: r(), plot: p.id }); k++;
      for (let j = 0; j < 5; j++) {   // a drift of shrubs and flowers round each tree's foot
        const ang = r() * 6.283, d = 2.2 + r() * 1.6; const sx = x + Math.cos(ang) * d, sz = z + Math.sin(ang) * d;
        if (inShape(sx, sz, s) && !blocked(sx, sz, 0.5) && lawn(sx, sz) && !core.some(([ax, az, rad]) => Math.hypot(ax - sx, az - sz) < rad))
          out.push({ kind: j < 2 ? 'shrub' : 'flower', sp: Math.floor(r() * 3), x: sx, z: sz, rot: r() * 6.283, s: 0.8 + r() * 0.4, tint: r(), plot: p.id });
      }
    }
  }

  // ---------- trees outside the plots: verges, riverbank, estate edge ----------
  const outside = (x: number, z: number, pad: number) => !plotAt(x, z) && !blocked(x, z, pad) && !amBoxes.some((b) => inShape(x, z, b, 2));
  const spaced: P2[] = [];
  const free = (x: number, z: number, d: number) => !spaced.some(([a, b]) => (a - x) ** 2 + (b - z) ** 2 < d * d);
  const add = (kind: Kind, x: number, z: number, r: () => number, sMin = 0.9, sVar = 0.5) => {
    spaced.push([x, z]); out.push({ kind, sp: Math.floor(r() * 3), x, z, rot: r() * 6.283, s: sMin + r() * sVar, tint: r() });
  };
  const rr = rng('valora-trees');
  // street trees: along every road outline, in the verge 3.5 m out
  for (const rd of roads) {
    const poly = rd.poly; let acc = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.01) continue;
      const ex = (b[0] - a[0]) / L, ez = (b[1] - a[1]) / L;
      for (let t = 0; t < L; t += 1) {
        acc += 1; if (acc < (dense ? 17 : 24)) continue;
        for (const sgn of [1, -1]) {
          const x = a[0] + ex * t - ez * 3.5 * sgn, z = a[1] + ez * t + ex * 3.5 * sgn;
          if (outside(x, z, 2.5) && free(x, z, 9)) { add('tree', x, z, rr, 1.0, 0.4); acc = 0; break; }
        }
      }
    }
  }
  // riverbank: both banks, 5-9 m from the water, in loose groups
  for (const rv of river) {
    const poly = rv.poly;
    for (let i = 0; i < poly.length; i += dense ? 6 : 9) {
      const a = poly[i], b = poly[Math.min(poly.length - 1, i + 1)];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; const ex = (b[0] - a[0]) / L, ez = (b[1] - a[1]) / L;
      for (const sgn of [1, -1]) {
        if (rr() < 0.35) continue;
        const o = 5 + rr() * 4; const x = a[0] - ez * o * sgn, z = a[1] + ex * o * sgn;
        if (outside(x, z, 1.5) && free(x, z, 7)) add(rr() < 0.2 ? 'conifer' : 'tree', x, z, rr, 0.9, 0.6);
      }
    }
  }
  // estate edge: just outside plot edges that face open land, more conifers there (towards the slopes)
  for (const { s } of plots) {
    const poly = s.poly;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 4) continue;
      const ex = (b[0] - a[0]) / L, ez = (b[1] - a[1]) / L;
      for (let t = 3; t < L - 2; t += dense ? 9 : 13) {
        for (const sgn of [1, -1]) {
          const o = 4 + rr() * 5; const x = a[0] + ex * t - ez * o * sgn, z = a[1] + ez * t + ex * o * sgn;
          if (outside(x, z, 2) && free(x, z, 8) && !roads.some((r) => nearPoly(x, z, r, 6))) { add(rr() < 0.45 ? 'conifer' : 'tree', x, z, rr, 0.9, 0.7); break; }
        }
      }
    }
  }
  // inside every garden (a plot's plants): no tan grass tufts and no gazania, they read as dry ground from the air
  // (review session 2026-12-07; the Blender bake makes the same swap). Grass becomes periwinkle; every flower is a
  // periwinkle (variants 1, 2 of the flower atlas). Grass outside the plots (verges, river bank) stays.
  for (const q of out) {
    if (!q.plot) continue;
    if (q.kind === 'grass') { q.kind = 'flower'; q.sp = 1 + (q.sp % 2); }
    else if (q.kind === 'flower' && q.sp % 3 === 0) q.sp = 1 + (Math.floor(q.tint * 97) % 2);
  }
  // Exclude only public trees along the sidewalk after all layout draws. Other
  // trees retain their positions when the packed planting plan is rebuilt.
  return out.filter(p => p.plot || (p.kind !== 'tree' && p.kind !== 'conifer') ||
    plotAt(p.x, p.z) || !riverWalk.some((b, i) => i > 0 && segDist(p.x, p.z, riverWalk[i - 1], b) <= 6.4));
}
