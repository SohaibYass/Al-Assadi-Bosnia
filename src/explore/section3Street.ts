import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// World x, z, and rotation toward the asphalt. Positions follow the modelâ€™s road
// edge polygons and leave openings for plot gates and paths.
const lamps: [number, number, number][] = [
  [-14.59, -49.49, -1.393],
  [-61.17, -26.58, 2.947],
  [-38.13, -22.03, 2.947],
  [-95.63, -36.4, 0.425],
  [-127.5, 5.16, 2.947],
  [-101.47, 10.3, 2.947],
  [-77.84, 11.67, -0.195],
  [-52.4, 19.99, 2.947],
  [-172.11, -5.15, 0.272],
  [-157.92, 44.0, 2.947],
  [-134.14, 45.4, -0.195],
  [-108.85, 53.69, 2.947],
  [-85.03, 55.09, -0.195],
  [-59.79, 63.38, 2.947],
  [-36.12, 64.74, -0.195],
  [-3.81, -22.77, 0.059],
  [22.21, -24.35, 0.071],
  [-21.01, 7.65, 1.403],
  [48.66, -25.94, -0.005],
  [60.07, -5.28, -1.515],
  [76.87, -21.5, 3.089],
  [103.19, -23.53, -0.215],
  [126.21, -9.74, -0.367],
  [149.95, -1.51, -0.288],
  [173.2, 4.24, -0.232],
  [212.46, 11.41, -0.179],
  [160.18, 33.47, 3.047],
  [186.94, 36.01, 3.047],
  [215.09, 35.42, -0.095],
  // River-facing edge of the gravel walk, from the bridge to the path end.
  [1.72, 79.57, 1.775], [-1.72, 60.71, 1.656], [4.15, 42.15, 0.927], [18.34, 28.94, 0.618],
  [36.48, 21.6, 0.146], [55.54, 19.56, 0.021], [74.68, 20.3, -0.096], [93.64, 23.46, -0.25],
  [111.93, 28.96, -0.318], [129.39, 37.34, -0.582], [144.41, 49.28, -0.721], [159.36, 60.55, -0.577],
  [176.43, 67.74, -0.312], [194.57, 70.66, 0.003], [213.07, 67.82, 0.172], [231.78, 65.48, 0.243],
  [251.14, 63.51, -0.156], [269.9, 67.67, -0.32],
];

// Center paths measured from the Section 3 asphalt edges, in world (x, z) metres.
// Separate runs leave clear space around intersections. The riverside bend is one
// continuous path so the dash spacing carries through the turn.
const roadCenters: [number, number][][] = [
  // Approach between Plots 01 and 02
  [[-21.37, -67], [-14.55, -29]],
  // Lane beside Plots 03 to 08
  [[-94.5, -34.82], [-21.7, -20.4]],
  // Across the block from the four-way junction
  [[-15.98, -12.7], [-20.8, 15.7]],
  // Lane through the middle row
  [[-170.5, -4.1], [-29.5, 22.9]],
  // Bridge approach
  [[-23.7, 32], [-27.5, 54.7]],
  // Lane beside Plots 21 to 32
  [[-174.5, 39.1], [-35.9, 66.45]],
  // From the four-way junction to the cul-de-sac junction
  [[-7.6, -20.04], [18.6, -21.61], [44.65, -23.48], [51.8, -23.45]],
  // Short cul-de-sac
  [[57.9, -16.3], [58.6, -2.8]],
  // Riverside street and the return around Plot 45
  [[64.6, -23.38], [73, -23.33], [98.8, -21.95], [113.3, -18.78], [116, -17.9],
   [118, -16.3], [119, -14.4], [119.7, -12],
   [121, -10], [122.5, -8.5], [138.1, -2.45],
   [153.5, 2.1], [177.6, 7.83], [195.8, 11.25], [208, 13.1],
   [218.85, 15.03], [220.7, 15.33], [222.35, 15.9],
   [223.8, 16.9], [225, 18.3], [225.85, 20], [226.35, 21.75],
   [226.15, 26.5], [225.6, 31], [225.1, 33.05], [224.35, 34.65],
   [223.1, 35.9], [221.6, 36.8], [219.9, 37.25],
   [217.95, 37.3], [138.2, 29.72]],
];

export const section3LampPosts: [number, number, number][] = lamps.map(([x, z]) => [x, z, 0.13]);

function lampGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  function part(geometry: THREE.BufferGeometry, color: number) {
    const tint = new THREE.Color(color);
    const colors = new Float32Array(geometry.getAttribute('position').count * 3);
    for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i);
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    parts.push(geometry);
  }
  const metal = 0x525a56;
  part(new THREE.CylinderGeometry(0.10, 0.13, 0.22, 10).translate(0, 0.11, 0), metal);
  part(new THREE.CylinderGeometry(0.049, 0.085, 4.65, 10).translate(0, 2.325, 0), metal);
  part(new THREE.CylinderGeometry(0.035, 0.05, 0.78, 8).rotateX(1.38).translate(0, 4.55, 0.38), metal);
  part(new THREE.SphereGeometry(1, 12, 8).scale(0.19, 0.09, 0.40).translate(0, 4.63, 0.86), 0x454c49);
  part(new THREE.SphereGeometry(1, 12, 6).scale(0.15, 0.035, 0.32).translate(0, 4.575, 0.86), 0xf3ecd5);
  const merged = mergeGeometries(parts)!;
  for (const piece of parts) piece.dispose();
  return merged;
}

export function section3StreetDetails(heightAt: (x: number, z: number) => number | null, sun: THREE.Vector3) {
  const group = new THREE.Group();
  group.name = 'Section 3 street details';
  const poles = new THREE.InstancedMesh(lampGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true }), lamps.length);
  poles.name = 'Section 3 lamps';
  const shadow: number[] = [], paint: number[] = [];

  // Fit each ribbon to the terrain; both the paint and the daylight shadows
  // are batched surfaces, with no light or shadow-map pass per lamp.
  function ribbon(vertices: number[], x: number, z: number, endX: number, endZ: number, width: number) {
    const length = Math.hypot(endX - x, endZ - z);
    if (!length) return;
    const nx = (endZ - z) / length * width / 2, nz = (x - endX) / length * width / 2;
    const corners = [[x - nx, z - nz], [x + nx, z + nz], [endX + nx, endZ + nz], [endX - nx, endZ - nz]];
    const heights = corners.map(([cx, cz]) => heightAt(cx, cz));
    if (heights.some(y => y === null)) return;
    for (const i of [0, 2, 1, 0, 3, 2]) vertices.push(corners[i][0], heights[i]! + 0.015, corners[i][1]);
  }

  const matrix = new THREE.Matrix4();
  let placed = 0;
  for (const [x, z, yaw] of lamps) {
    const y = heightAt(x, z);
    if (y === null) continue;
    matrix.makeRotationY(yaw).setPosition(x, y, z);
    poles.setMatrixAt(placed++, matrix);
    const k = 4.65 / Math.max(0.1, -sun.y);
    const tipX = x + sun.x * k, tipZ = z + sun.z * k;
    ribbon(shadow, x, z, tipX, tipZ, 0.13);
    ribbon(shadow, tipX, tipZ, tipX + Math.sin(yaw) * 1.15, tipZ + Math.cos(yaw) * 1.15, 0.23);
  }
  poles.count = placed;
  group.add(poles);

  for (const centers of roadCenters) {
    const path = new THREE.Path();
    path.moveTo(...centers[0]);
    for (const point of centers.slice(1)) path.lineTo(...point);
    const length = path.getLength();
    for (let offset = 0; offset + 2.4 <= length; offset += 5.4) {
      // CurvePath.getPoint measures distance across all constituent segments.
      const a = path.getPoint(offset / length);
      const b = path.getPoint((offset + 2.4) / length);
      ribbon(paint, a.x, a.y, b.x, b.y, 0.15);
    }
  }

  function addSurface(name: string, vertices: number[], color: number, opacity: number) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    const surface = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
      color, opacity, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
      polygonOffsetUnits: -2, side: THREE.DoubleSide, toneMapped: false,
    }));
    surface.name = name;
    group.add(surface);
  }
  addSurface('Section 3 lamp shadows', shadow, 0x232821, 0.28);
  addSurface('Section 3 centerline', paint, 0xe7e5d8, 0.9);
  return group;
}
