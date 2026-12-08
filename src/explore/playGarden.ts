import dining from './playGardenDining.json';
import fenceRuns from './playGardenFence.json';
import type { ExtraPlant } from './plants';
import type { V2 } from './estate';

// Local axes follow the long parcel edge and its perpendicular in the exported model.
export function playGardenWorld(u: number, v: number): V2 {
  return [-26.136 + 0.75079774 * u + 0.66053217 * v, 131.439 + 0.66053217 * u - 0.75079774 * v];
}

// These open runs join the existing estate fences at the parcel corners.
export const playGardenRails = fenceRuns.flatMap(run => run.slice(1).map(([u, v], i) => {
  const [x0, z0] = playGardenWorld(run[i][0], run[i][1]);
  const [x1, z1] = playGardenWorld(u, v);
  return [x0, z0, x1, z1];
}));

export const playGardenId = 's1-12_13';
export const playGardenCenter = playGardenWorld(41, 10);
const gate = playGardenWorld(-1.6, 25.9);
const view = playGardenWorld(8.5, 17.1);
export const playGardenEntrance = { x: gate[0], z: gate[1], yaw: Math.atan2(gate[0] - view[0], gate[1] - view[1]), pitch: 0.015 };

// Existing instanced tree species frame the play zones and cast shade beside the benches.
export const playGardenTrees: ExtraPlant[] = [
  [5.15, 3.40, 5.2], [16.4, 3.15, 5.4], [24.0, 4.05, 5.8], [37.6, 4.42, 6.1],
  [48.3, 4.30, 5.4], [59.9, 14.5, 4.5], [66.1, 15.2, 4.6], [77.8, 8.6, 5.4],
  [30.4, 2.45, 5.7], [54.5, 2.55, 5.2], [68.2, 1.95, 4.9],
].map(([u, v, h], i) => {
  const [x, z] = playGardenWorld(u, v);
  return { kind: 'tree', x, z, h, v: i % 3, rot: i * 2.4 };
});

// Understory inside the planting islands, along the rear fence and beside the entry.
export const playGardenShrubs: ExtraPlant[] = [
  [7.4, 2.5], [9.6, 3.1], [13.7, 2.9], [17.6, 2.45], [20.4, 14.35],
  [22.0, 3.8], [24.8, 3.6], [35.9, 4.1], [39.1, 4.15], [40.0, 14.4],
  [46.4, 3.8], [49.3, 4.2], [55.6, 2.55], [59.0, 14.65], [61.6, 5.65],
  [61.5, 7.7], [64.45, 15.25], [66.95, 15.0], [68.0, 3.65], [71.1, 10.1],
  [73.35, 10.45], [77.6, 6.65], [79.7, 15.2], [6.8, 3.95],
].map(([u, v], i) => {
  const [x, z] = playGardenWorld(u, v);
  return { kind: 'shrub', x, z, h: 0.62 + 0.10 * (i % 5), v: i % 3, rot: i * 2.4 };
});

// Solid furnishings, slide, deck, climbing frame and banks on either side of the open rabbit tunnel.
const rectangles = [
  [6.47, 15.66, 7.23, 16.24],
  [3.36, 19.14, 3.58, 19.36], [3.36, 20.45, 3.58, 20.67],
  [5.73, 19.14, 5.95, 19.36], [5.73, 20.45, 5.95, 20.67],
  [23.62, 9.55, 25.48, 13.65], [29.93, 9.95, 31.38, 10.75],
  [9.58, 13.50, 11.46, 14.10],
  [13.68, 14.10, 15.56, 14.70],
  dining.hearthBounds,
  ...[...dining.shadedTables, dining.terraceTable].map(([u, v]) => [
    u - dining.tableWidth / 2, v - dining.tableLength / 2,
    u + dining.tableWidth / 2, v + dining.tableLength / 2,
  ]),
  [71.2, 3.88, 74.8, 4.42],
  [28.1, 10.35, 29.65, 16.2],
  [25.8, 7.45, 32.0, 9.95],
  [17.82, 7.82, 25.8, 9.58],
  [41.65, 6.9, 43.25, 12.95],
  [45.95, 6.9, 47.55, 12.95],
  [54.36, 6.65, 58.55, 10.25],
  [64.85, 12.38, 67.55, 12.92],
  [75.65, 12.18, 78.35, 12.72],
];
export const playGardenFootprints = rectangles.map(([u, v, r, t]) => [
  playGardenWorld(u, v), playGardenWorld(r, v), playGardenWorld(r, t), playGardenWorld(u, t),
]);
