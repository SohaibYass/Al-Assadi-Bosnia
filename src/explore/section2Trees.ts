import type { ExtraPlant } from './plants';

// Two garden trees per residential plot, in world metres.
export const section2Trees: ExtraPlant[] = [
  // Plot 02A
  { kind: 'tree', v: 0, x: 129.54, z: 186.3, h: 3.3, rot: 5.6 },
  { kind: 'tree', v: 1, x: 139.42, z: 200.8, h: 3.7, rot: 3.17 },
  // Plot 02B
  { kind: 'tree', v: 0, x: 148.46, z: 175.16, h: 3.9, rot: 0.89 },
  { kind: 'tree', v: 1, x: 148.92, z: 183.82, h: 3.7, rot: 3.66 },
  // Plot 03
  { kind: 'tree', v: 2, x: 146.54, z: 211.22, h: 3.5, rot: 0.36 },
  { kind: 'tree', v: 0, x: 156.92, z: 222.56, h: 3.9, rot: 2.24 },
  // Plot 04
  { kind: 'tree', v: 1, x: 111.24, z: 215.78, h: 3.3, rot: 5.96 },
  { kind: 'tree', v: 0, x: 129.5, z: 204.14, h: 3.7, rot: 5.81 },
  // Plot 05
  { kind: 'tree', v: 2, x: 147.62, z: 235.74, h: 3.4, rot: 2.05 },
  { kind: 'tree', v: 0, x: 124.04, z: 234.62, h: 3.6, rot: 0.95 },
  // Plot 06A
  { kind: 'tree', v: 1, x: 58.22, z: 233.94, h: 3.8, rot: 3.82 },
  { kind: 'tree', v: 0, x: 74.58, z: 227.74, h: 4.2, rot: 0.73 },
  // Plot 06B
  { kind: 'tree', v: 0, x: 92.62, z: 209.58, h: 3.3, rot: 0.13 },
  { kind: 'tree', v: 1, x: 78.52, z: 219.3, h: 4.1, rot: 4.65 },
  // Plot 07
  { kind: 'tree', v: 2, x: 107.84, z: 255.66, h: 4.2, rot: 4.28 },
  { kind: 'tree', v: 1, x: 103.8, z: 228.62, h: 3.5, rot: 5.89 },
  // Plot 09
  { kind: 'tree', v: 0, x: 48.24, z: 237.82, h: 3.3, rot: 5.39 },
  { kind: 'tree', v: 1, x: 47.4, z: 258.8, h: 4.0, rot: 4.7 },
  // Plot 10
  { kind: 'tree', v: 1, x: 62.98, z: 266.7, h: 3.6, rot: 1.36 },
  { kind: 'tree', v: 2, x: 77.14, z: 295.74, h: 3.9, rot: 2.14 },
  // Plot 11
  { kind: 'tree', v: 2, x: 24.04, z: 258.46, h: 3.7, rot: 1.44 },
  { kind: 'tree', v: 1, x: 33.56, z: 283.58, h: 4.2, rot: 3.84 },
  // Plot 12
  { kind: 'tree', v: 2, x: 54.24, z: 280.36, h: 3.5, rot: 6.11 },
  { kind: 'tree', v: 1, x: 69.92, z: 305.98, h: 4.0, rot: 4.08 },
  // Plot 13
  { kind: 'tree', v: 0, x: 6.58, z: 289.76, h: 3.6, rot: 1.57 },
  { kind: 'tree', v: 0, x: 21.1, z: 306.96, h: 3.3, rot: 3.85 },
  // Plot 14A
  { kind: 'tree', v: 2, x: 43.2, z: 300.38, h: 3.6, rot: 2.9 },
  { kind: 'tree', v: 1, x: 37.64, z: 318.48, h: 4.2, rot: 5.86 },
  // Plot 14B
  { kind: 'tree', v: 1, x: 59.48, z: 330.52, h: 3.7, rot: 0.45 },
  { kind: 'tree', v: 2, x: 61.94, z: 311.3, h: 3.2, rot: 5.02 },
  // Plot 15
  { kind: 'tree', v: 0, x: 18.2, z: 318.2, h: 3.8, rot: 6.16 },
  { kind: 'tree', v: 1, x: -6.48, z: 324.44, h: 3.6, rot: 4.61 },
  // Plot 16
  { kind: 'tree', v: 1, x: 46.74, z: 334.76, h: 3.5, rot: 5.94 },
  { kind: 'tree', v: 2, x: 24.32, z: 335.3, h: 3.3, rot: 3.56 },
  // Plot 17
  { kind: 'tree', v: 0, x: -9.88, z: 354.82, h: 3.9, rot: 1.9 },
  { kind: 'tree', v: 1, x: 4.72, z: 362.06, h: 3.9, rot: 2.22 },
  // Plot 18A
  { kind: 'tree', v: 2, x: 29.34, z: 348.12, h: 4.0, rot: 2.09 },
  { kind: 'tree', v: 2, x: 28.08, z: 366.3, h: 3.3, rot: 5.93 },
  // Plot 18B
  { kind: 'tree', v: 1, x: 39.64, z: 366.64, h: 4.1, rot: 2.97 },
  { kind: 'tree', v: 2, x: 52.48, z: 365.06, h: 4.0, rot: 3.03 },
  // Plot 19A
  { kind: 'tree', v: 0, x: 73.38, z: 346.94, h: 3.6, rot: 4.85 },
  { kind: 'tree', v: 0, x: 61.26, z: 363.82, h: 3.3, rot: 3.21 },
  // Plot 19B
  { kind: 'tree', v: 2, x: 80.42, z: 329.48, h: 3.6, rot: 1.3 },
  { kind: 'tree', v: 2, x: 92.72, z: 345.34, h: 3.4, rot: 5.34 },
  // Plot 20
  { kind: 'tree', v: 1, x: 75.06, z: 370.8, h: 3.2, rot: 5.74 },
  { kind: 'tree', v: 1, x: 89.36, z: 380.2, h: 3.6, rot: 3.83 },
  // Plot 21A
  { kind: 'tree', v: 0, x: 121.22, z: 382.78, h: 4.0, rot: 0.55 },
  { kind: 'tree', v: 1, x: 91.86, z: 392.44, h: 3.3, rot: 0.29 },
  // Plot 21B
  { kind: 'tree', v: 0, x: 106.78, z: 402.36, h: 3.7, rot: 2.39 },
  { kind: 'tree', v: 2, x: 131.78, z: 397.94, h: 4.0, rot: 3.89 },
  // Plot 22A
  { kind: 'tree', v: 1, x: 134.9, z: 426.64, h: 3.2, rot: 1.36 },
  { kind: 'tree', v: 1, x: 146.2, z: 419.16, h: 4.0, rot: 1.52 },
  // Plot 22B
  { kind: 'tree', v: 0, x: 159.22, z: 446.62, h: 3.3, rot: 3.3 },
  { kind: 'tree', v: 0, x: 144.14, z: 430.7, h: 3.3, rot: 4.53 },
  // Plot 23
  { kind: 'tree', v: 0, x: 171.44, z: 458.52, h: 3.6, rot: 3.18 },
  { kind: 'tree', v: 2, x: 194.46, z: 461.26, h: 3.6, rot: 2.4 },
  // Plot 24
  { kind: 'tree', v: 1, x: 162.18, z: 405.3, h: 3.9, rot: 2.17 },
  { kind: 'tree', v: 2, x: 173.02, z: 431.14, h: 3.3, rot: 3.07 },
  // Plot 25
  { kind: 'tree', v: 0, x: 157.04, z: 390.46, h: 4.1, rot: 1.96 },
  { kind: 'tree', v: 2, x: 134.84, z: 378.3, h: 4.1, rot: 0.87 },
  // Plot 26
  { kind: 'tree', v: 0, x: 141.32, z: 356.24, h: 3.9, rot: 4.09 },
  { kind: 'tree', v: 2, x: 143.76, z: 343.28, h: 3.5, rot: 0.74 },
  // Plot 27A
  { kind: 'tree', v: 0, x: 112.9, z: 348.22, h: 3.7, rot: 5.6 },
  { kind: 'tree', v: 2, x: 102.3, z: 335.16, h: 3.3, rot: 4.48 },
  // Plot 27B
  { kind: 'tree', v: 1, x: 130.4, z: 317.12, h: 3.9, rot: 3.1 },
  { kind: 'tree', v: 2, x: 129.96, z: 337.9, h: 3.7, rot: 4.11 },
  // Plot 28
  { kind: 'tree', v: 0, x: 92.86, z: 320.02, h: 3.2, rot: 0.38 },
  { kind: 'tree', v: 2, x: 95.34, z: 302.92, h: 3.5, rot: 2.97 },
  // Plot 29
  { kind: 'tree', v: 2, x: 157.82, z: 348.74, h: 4.1, rot: 2.01 },
  { kind: 'tree', v: 1, x: 153.18, z: 334.6, h: 3.5, rot: 1.78 },
  // Plot 30
  { kind: 'tree', v: 2, x: 133.82, z: 301.86, h: 3.7, rot: 2.82 },
  { kind: 'tree', v: 1, x: 158.86, z: 298.96, h: 3.6, rot: 1.71 },
  // Plot 31
  { kind: 'tree', v: 1, x: 195.24, z: 292.3, h: 4.1, rot: 4.81 },
  { kind: 'tree', v: 0, x: 170.28, z: 298.34, h: 3.8, rot: 5.45 },
  // Plot 32
  { kind: 'tree', v: 1, x: 187.64, z: 251.38, h: 3.4, rot: 3.06 },
  { kind: 'tree', v: 2, x: 204.52, z: 263.6, h: 3.9, rot: 2.74 },
  // Plot 33A
  { kind: 'tree', v: 0, x: 173.24, z: 245.0, h: 4.0, rot: 3.62 },
  { kind: 'tree', v: 1, x: 170.22, z: 259.52, h: 4.2, rot: 2.09 },
  // Plot 33B
  { kind: 'tree', v: 1, x: 179.66, z: 281.88, h: 3.5, rot: 1.81 },
  { kind: 'tree', v: 2, x: 163.54, z: 268.6, h: 3.4, rot: 2.47 },
  // Plot 34A
  { kind: 'tree', v: 1, x: 139.16, z: 264.76, h: 3.7, rot: 4.69 },
  { kind: 'tree', v: 0, x: 151.86, z: 249.58, h: 4.0, rot: 3.56 },
  // Plot 34B
  { kind: 'tree', v: 2, x: 140.76, z: 276.6, h: 3.8, rot: 4.31 },
  { kind: 'tree', v: 0, x: 158.64, z: 284.46, h: 3.5, rot: 4.44 },
  // Plot 35
  { kind: 'tree', v: 0, x: 133.92, z: 283.38, h: 3.6, rot: 5.16 },
  { kind: 'tree', v: 0, x: 131.24, z: 270.42, h: 3.6, rot: 3.71 },
  // Plot 36
  { kind: 'tree', v: 2, x: 202.92, z: 246.22, h: 3.4, rot: 2.17 },
  { kind: 'tree', v: 1, x: 199.72, z: 227.82, h: 3.4, rot: 5.17 },
  // Plot 37
  { kind: 'tree', v: 0, x: 192.4, z: 213.48, h: 3.9, rot: 5.98 },
  { kind: 'tree', v: 0, x: 204.6, z: 218.92, h: 4.0, rot: 1.31 },
];
