import type { ExtraPlant } from './plants';

// Fixed garden positions in world metres. Each pair belongs to one Section 3 house.
export const section3Trees: ExtraPlant[] = [
  // Plot 01
  { kind: 'tree', v: 2, x: -0.8, z: -83.36, h: 3.6, rot: 4.7 },
  { kind: 'tree', v: 2, x: 4.22, z: -80.02, h: 3.6, rot: 0.24 },
  // Plot 02
  { kind: 'tree', v: 0, x: -50.18, z: -52.46, h: 3.3, rot: 0.48 },
  { kind: 'tree', v: 1, x: -30.76, z: -62.92, h: 3.1, rot: 5.75 },
  // Plot 03
  { kind: 'tree', v: 1, x: -65.86, z: -37.96, h: 3.1, rot: 0.4 },
  { kind: 'tree', v: 2, x: -72.74, z: -40.58, h: 3.2, rot: 5.13 },
  // Plot 04
  { kind: 'tree', v: 0, x: -28.02, z: -38.08, h: 4.1, rot: 3.0 },
  { kind: 'tree', v: 2, x: -30.08, z: -29.32, h: 4.0, rot: 4.92 },
  // Plot 05
  { kind: 'tree', v: 0, x: -109.62, z: -26.56, h: 3.3, rot: 3.48 },
  { kind: 'tree', v: 0, x: -111.1, z: -22.14, h: 3.2, rot: 1.42 },
  // Plot 06
  { kind: 'tree', v: 2, x: -74.52, z: -21.18, h: 3.3, rot: 5.11 },
  { kind: 'tree', v: 1, x: -70.92, z: -13.94, h: 3.2, rot: 4.89 },
  // Plot 07
  { kind: 'tree', v: 1, x: -60.42, z: -9.46, h: 3.9, rot: 2.72 },
  { kind: 'tree', v: 1, x: -64.2, z: -18.62, h: 3.2, rot: 3.24 },
  // Plot 08
  { kind: 'tree', v: 0, x: -21.9, z: -6.28, h: 4.0, rot: 5.8 },
  { kind: 'tree', v: 0, x: -22.62, z: -14.26, h: 4.2, rot: 4.05 },
  // Plot 09
  { kind: 'tree', v: 1, x: -142.26, z: -11.2, h: 3.9, rot: 2.02 },
  { kind: 'tree', v: 1, x: -138.78, z: -4.82, h: 3.4, rot: 3.15 },
  // Plot 10
  { kind: 'tree', v: 1, x: -115.64, z: -8.66, h: 3.8, rot: 0.55 },
  { kind: 'tree', v: 2, x: -113.8, z: 0.24, h: 3.2, rot: 4.56 },
  // Plot 11
  { kind: 'tree', v: 2, x: -77.34, z: -3.38, h: 4.0, rot: 3.09 },
  { kind: 'tree', v: 1, x: -80.66, z: 5.38, h: 4.1, rot: 1.67 },
  // Plot 12
  { kind: 'tree', v: 0, x: -64.64, z: 7.16, h: 3.9, rot: 1.78 },
  { kind: 'tree', v: 2, x: -68.02, z: 3.24, h: 3.6, rot: 0.34 },
  // Plot 13
  { kind: 'tree', v: 2, x: -28.56, z: 4.6, h: 4.0, rot: 1.52 },
  { kind: 'tree', v: 2, x: -27.58, z: 16.78, h: 4.1, rot: 2.73 },
  // Plot 14
  { kind: 'tree', v: 2, x: -202.52, z: 6.32, h: 4.1, rot: 5.11 },
  { kind: 'tree', v: 0, x: -189.06, z: 2.3, h: 3.0, rot: 2.23 },
  // Plot 15
  { kind: 'tree', v: 0, x: -161.08, z: 2.4, h: 4.1, rot: 4.07 },
  { kind: 'tree', v: 1, x: -166.94, z: 5.34, h: 3.8, rot: 4.02 },
  // Plot 16
  { kind: 'tree', v: 0, x: -128.66, z: 21.26, h: 3.8, rot: 1.77 },
  { kind: 'tree', v: 1, x: -129.9, z: 9.72, h: 3.6, rot: 1.45 },
  // Plot 17
  { kind: 'tree', v: 2, x: -116.56, z: 13.94, h: 3.9, rot: 5.26 },
  { kind: 'tree', v: 1, x: -123.14, z: 24.6, h: 3.0, rot: 0.96 },
  // Plot 18
  { kind: 'tree', v: 0, x: -81.74, z: 22.14, h: 4.0, rot: 3.18 },
  { kind: 'tree', v: 2, x: -85.26, z: 16.88, h: 3.6, rot: 0.16 },
  // Plot 19
  { kind: 'tree', v: 2, x: -70.4, z: 30.72, h: 3.1, rot: 5.1 },
  { kind: 'tree', v: 0, x: -66.68, z: 23.78, h: 3.2, rot: 0.23 },
  // Plot 20
  { kind: 'tree', v: 2, x: -32.46, z: 40.26, h: 3.5, rot: 0.25 },
  { kind: 'tree', v: 1, x: -33.94, z: 33.5, h: 3.5, rot: 5.08 },
  // Plot 21
  { kind: 'tree', v: 1, x: -164.68, z: 35.94, h: 3.8, rot: 5.63 },
  { kind: 'tree', v: 2, x: -168.56, z: 29.28, h: 3.2, rot: 1.07 },
  // Plot 22
  { kind: 'tree', v: 2, x: -131.5, z: 29.14, h: 3.3, rot: 5.15 },
  { kind: 'tree', v: 1, x: -135.02, z: 38.96, h: 3.7, rot: 4.9 },
  // Plot 23
  { kind: 'tree', v: 0, x: -120.3, z: 44.06, h: 3.6, rot: 2.02 },
  { kind: 'tree', v: 0, x: -123.6, z: 40.66, h: 3.7, rot: 4.1 },
  // Plot 24
  { kind: 'tree', v: 2, x: -85.1, z: 40.16, h: 3.6, rot: 0.15 },
  { kind: 'tree', v: 1, x: -87.38, z: 45.74, h: 3.7, rot: 2.35 },
  // Plot 25
  { kind: 'tree', v: 0, x: -70.08, z: 48.84, h: 3.7, rot: 3.75 },
  { kind: 'tree', v: 0, x: -76.3, z: 48.84, h: 3.7, rot: 3.62 },
  // Plot 26
  { kind: 'tree', v: 2, x: -38.72, z: 57.18, h: 3.2, rot: 3.67 },
  { kind: 'tree', v: 2, x: -34.8, z: 60.92, h: 4.1, rot: 2.4 },
  // Plot 27
  { kind: 'tree', v: 2, x: -174.54, z: 49.28, h: 4.1, rot: 0.4 },
  { kind: 'tree', v: 1, x: -178.8, z: 54.5, h: 4.2, rot: 3.87 },
  // Plot 28
  { kind: 'tree', v: 0, x: -138.76, z: 66.6, h: 3.5, rot: 2.86 },
  { kind: 'tree', v: 1, x: -135.08, z: 64.58, h: 3.9, rot: 4.42 },
  // Plot 29
  { kind: 'tree', v: 1, x: -126.12, z: 66.64, h: 4.0, rot: 3.95 },
  { kind: 'tree', v: 1, x: -128.34, z: 61.82, h: 3.3, rot: 5.13 },
  // Plot 30
  { kind: 'tree', v: 1, x: -85.94, z: 64.5, h: 3.9, rot: 2.83 },
  { kind: 'tree', v: 2, x: -88.68, z: 68.74, h: 3.7, rot: 6.27 },
  // Plot 31
  { kind: 'tree', v: 1, x: -70.54, z: 70.92, h: 3.6, rot: 2.18 },
  { kind: 'tree', v: 2, x: -60.62, z: 69.18, h: 3.6, rot: 3.17 },
  // Plot 32
  { kind: 'tree', v: 2, x: -39.58, z: 75.1, h: 3.5, rot: 1.66 },
  { kind: 'tree', v: 2, x: -20.9, z: 88.88, h: 3.1, rot: 0.46 },
  // Plot 33
  { kind: 'tree', v: 0, x: -12.98, z: 3.78, h: 4.0, rot: 0.81 },
  { kind: 'tree', v: 2, x: -12.44, z: -0.88, h: 3.4, rot: 2.45 },
  // Plot 34
  { kind: 'tree', v: 1, x: 19.24, z: 1.2, h: 3.6, rot: 0.91 },
  { kind: 'tree', v: 0, x: 6.7, z: -13.12, h: 2.8, rot: 5.44 },
  // Plot 36
  { kind: 'tree', v: 2, x: 27.86, z: -8.5, h: 3.3, rot: 5.95 },
  { kind: 'tree', v: 2, x: 32.04, z: -12.54, h: 3.1, rot: 5.07 },
  // Plot 37
  { kind: 'tree', v: 2, x: 34.14, z: 6.06, h: 3.9, rot: 1.17 },
  { kind: 'tree', v: 2, x: 28.98, z: 8.14, h: 3.9, rot: 5.89 },
  // Plot 38
  { kind: 'tree', v: 0, x: 77.42, z: -14.64, h: 3.4, rot: 2.51 },
  { kind: 'tree', v: 0, x: 83.28, z: -7.8, h: 3.3, rot: 1.56 },
  // Plot 39
  { kind: 'tree', v: 1, x: 64.92, z: -1.58, h: 3.8, rot: 0.47 },
  { kind: 'tree', v: 1, x: 89.76, z: 7.62, h: 3.5, rot: 3.15 },
  // Plot 40
  { kind: 'tree', v: 1, x: 93.62, z: -13.64, h: 3.9, rot: 5.41 },
  { kind: 'tree', v: 2, x: 100.2, z: 6.44, h: 3.8, rot: 1.77 },
  // Plot 41
  { kind: 'tree', v: 1, x: 131.26, z: 14.78, h: 4.0, rot: 5.0 },
  { kind: 'tree', v: 2, x: 130.66, z: 20.62, h: 4.1, rot: 5.44 },
  // Plot 42
  { kind: 'tree', v: 0, x: 149.78, z: 26.2, h: 3.1, rot: 1.53 },
  { kind: 'tree', v: 1, x: 140.42, z: 23.38, h: 3.8, rot: 5.16 },
  // Plot 43
  { kind: 'tree', v: 2, x: 156.24, z: 26.28, h: 4.0, rot: 2.63 },
  { kind: 'tree', v: 1, x: 170.4, z: 10.46, h: 3.2, rot: 0.53 },
  // Plot 44
  { kind: 'tree', v: 2, x: 176.34, z: 15.98, h: 3.3, rot: 0.74 },
  { kind: 'tree', v: 0, x: 192.36, z: 28.92, h: 3.8, rot: 5.87 },
  // Plot 45
  { kind: 'tree', v: 1, x: 218.28, z: 19.54, h: 3.7, rot: 6.08 },
  { kind: 'tree', v: 1, x: 199.38, z: 18.28, h: 3.1, rot: 4.92 },
  // Plot 46
  { kind: 'tree', v: 1, x: 169.58, z: 52.66, h: 3.1, rot: 1.81 },
  { kind: 'tree', v: 2, x: 153.48, z: 39.56, h: 3.4, rot: 0.59 },
  // Plot 47
  { kind: 'tree', v: 0, x: 179.42, z: 39.04, h: 3.3, rot: 4.38 },
  { kind: 'tree', v: 0, x: 177.76, z: 50.42, h: 4.0, rot: 3.61 },
  // Plot 48
  { kind: 'tree', v: 2, x: 220.44, z: 50.72, h: 4.1, rot: 4.16 },
  { kind: 'tree', v: 2, x: 221.84, z: 45.42, h: 3.1, rot: 4.26 },
];
