import type { ExtraPlant } from './plants';

// Fixed garden positions in world metres. Each pair belongs to one Section 1 house.
export const section1Trees: ExtraPlant[] = [
  // Plot 01
  { kind: 'tree', v: 2, x: 185.04, z: 125.92, h: 3.5, rot: 0.82 },
  { kind: 'tree', v: 0, x: 189.3, z: 136.14, h: 3.6, rot: 4.33 },
  // Plot 02A
  { kind: 'tree', v: 1, x: 151.38, z: 151.92, h: 3.7, rot: 1.76 },
  { kind: 'tree', v: 2, x: 155.72, z: 153.2, h: 3.4, rot: 1.9 },
  // Plot 02B
  { kind: 'tree', v: 1, x: 166.26, z: 129.0, h: 3.6, rot: 4.54 },
  { kind: 'tree', v: 1, x: 178.0, z: 146.06, h: 4.1, rot: 3.38 },
  // Plot 03
  { kind: 'tree', v: 1, x: 141.74, z: 135.88, h: 4.2, rot: 1.1 },
  { kind: 'tree', v: 1, x: 138.62, z: 139.2, h: 3.9, rot: 5.52 },
  // Plot 04
  { kind: 'tree', v: 1, x: 108.62, z: 171.36, h: 3.6, rot: 1.23 },
  { kind: 'tree', v: 0, x: 97.64, z: 164.06, h: 3.6, rot: 4.96 },
  // Plot 05
  { kind: 'tree', v: 0, x: 67.64, z: 170.04, h: 3.5, rot: 1.28 },
  { kind: 'tree', v: 1, x: 82.0, z: 187.88, h: 4.1, rot: 0.3 },
  // Plot 06
  { kind: 'tree', v: 2, x: 52.7, z: 190.08, h: 4.2, rot: 5.91 },
  { kind: 'tree', v: 2, x: 48.18, z: 179.46, h: 3.8, rot: 2.48 },
  // Plot 07
  { kind: 'tree', v: 2, x: 55.42, z: 208.52, h: 3.8, rot: 2.4 },
  { kind: 'tree', v: 2, x: 33.7, z: 208.8, h: 3.7, rot: 3.17 },
  // Plot 08 + 09
  { kind: 'tree', v: 2, x: 28.86, z: 186.74, h: 4.1, rot: 6.1 },
  { kind: 'tree', v: 1, x: 11.6, z: 209.72, h: 3.6, rot: 6.06 },
  // Plot 10
  { kind: 'tree', v: 1, x: -11.84, z: 160.02, h: 4.0, rot: 2.04 },
  { kind: 'tree', v: 0, x: -20.0, z: 186.06, h: 3.8, rot: 4.76 },
  // Plot 11
  { kind: 'tree', v: 1, x: -42.06, z: 156.26, h: 3.1, rot: 1.29 },
  { kind: 'tree', v: 0, x: -15.72, z: 145.84, h: 3.3, rot: 2.45 },
  // Plot 14
  { kind: 'tree', v: 0, x: 53.68, z: 169.26, h: 3.3, rot: 3.11 },
  { kind: 'tree', v: 0, x: 64.48, z: 147.08, h: 3.6, rot: 0.9 },
  // Plot 15
  { kind: 'tree', v: 2, x: 74.8, z: 144.96, h: 4.0, rot: 4.35 },
  { kind: 'tree', v: 0, x: 73.1, z: 130.4, h: 3.9, rot: 3.73 },
  // Plot 16
  { kind: 'tree', v: 1, x: 102.96, z: 129.3, h: 3.8, rot: 3.71 },
  { kind: 'tree', v: 1, x: 121.62, z: 114.7, h: 3.6, rot: 0.71 },
  // Plot 17
  { kind: 'tree', v: 1, x: 147.16, z: 105.3, h: 3.9, rot: 4.43 },
  { kind: 'tree', v: 1, x: 151.0, z: 122.9, h: 3.3, rot: 6.16 },
  // Plot 18
  { kind: 'tree', v: 1, x: 164.32, z: 79.86, h: 3.8, rot: 5.79 },
  { kind: 'tree', v: 0, x: 169.44, z: 113.2, h: 3.2, rot: 4.35 },
  // Plot 19
  { kind: 'tree', v: 1, x: 197.48, z: 114.82, h: 4.1, rot: 5.27 },
  { kind: 'tree', v: 2, x: 182.74, z: 88.44, h: 4.2, rot: 4.61 },
  // Plot 20
  { kind: 'tree', v: 1, x: 224.92, z: 93.18, h: 3.9, rot: 0.68 },
  { kind: 'tree', v: 0, x: 211.78, z: 97.08, h: 3.4, rot: 2.07 },
  // Plot 21
  { kind: 'tree', v: 1, x: 144.02, z: 60.58, h: 3.0, rot: 4.88 },
  { kind: 'tree', v: 1, x: 124.1, z: 68.12, h: 4.2, rot: 2.23 },
  // Plot 22
  { kind: 'tree', v: 1, x: 114.44, z: 88.08, h: 3.7, rot: 5.82 },
  { kind: 'tree', v: 2, x: 107.54, z: 96.22, h: 4.1, rot: 3.93 },
  // Plot 23
  { kind: 'tree', v: 1, x: 86.72, z: 106.1, h: 3.2, rot: 2.2 },
  { kind: 'tree', v: 2, x: 79.18, z: 98.82, h: 3.3, rot: 2.7 },
  // Plot 24A
  { kind: 'tree', v: 1, x: 34.8, z: 138.24, h: 3.9, rot: 3.65 },
  { kind: 'tree', v: 0, x: 27.28, z: 121.02, h: 3.0, rot: 5.47 },
  // Plot 24B
  { kind: 'tree', v: 2, x: 55.62, z: 126.18, h: 3.8, rot: 0.38 },
  { kind: 'tree', v: 1, x: 35.3, z: 119.78, h: 3.0, rot: 4.7 },
  // Plot 25
  { kind: 'tree', v: 1, x: 5.42, z: 118.08, h: 4.1, rot: 2.94 },
  { kind: 'tree', v: 0, x: 7.46, z: 106.66, h: 3.0, rot: 2.62 },
  // Plot 26A
  { kind: 'tree', v: 1, x: 31.52, z: 87.7, h: 3.2, rot: 2.41 },
  { kind: 'tree', v: 2, x: 44.36, z: 102.38, h: 3.2, rot: 3.63 },
  // Plot 26B
  { kind: 'tree', v: 2, x: 41.44, z: 77.88, h: 3.5, rot: 2.68 },
  { kind: 'tree', v: 1, x: 51.92, z: 74.26, h: 3.1, rot: 5.59 },
  // Plot 27
  { kind: 'tree', v: 2, x: 61.04, z: 70.14, h: 3.8, rot: 0.31 },
  { kind: 'tree', v: 2, x: 80.5, z: 60.06, h: 4.1, rot: 5.33 },
  // Plot 28
  { kind: 'tree', v: 1, x: 90.96, z: 49.66, h: 4.2, rot: 4.79 },
  { kind: 'tree', v: 0, x: 105.82, z: 35.7, h: 3.3, rot: 1.11 },
  // Plot 29
  { kind: 'tree', v: 2, x: 84.04, z: 31.12, h: 3.6, rot: 0.68 },
  { kind: 'tree', v: 1, x: 53.36, z: 31.42, h: 3.2, rot: 2.51 },
  // Plot 30
  { kind: 'tree', v: 1, x: 47.44, z: 50.94, h: 3.3, rot: 3.38 },
  { kind: 'tree', v: 0, x: 31.86, z: 50.9, h: 3.6, rot: 4.65 },
  // Plot 31
  { kind: 'tree', v: 2, x: 17.86, z: 77.48, h: 3.2, rot: 4.82 },
  { kind: 'tree', v: 0, x: 12.76, z: 70.0, h: 4.1, rot: 3.76 },
];
