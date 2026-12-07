import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

import { section3Lamps, section3RoadCenters } from './section3Street';
import { section12Lamps, section12RoadCenters } from './section12Streets';

const lamps = [...section3Lamps, ...section12Lamps];
const roadCenters = [...section3RoadCenters, ...section12RoadCenters];
export const streetLampPosts: [number, number, number][] = lamps.map(([x, z]) => [x, z, 0.13]);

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

export function streetDetails(heightAt: (x: number, z: number) => number | null, sun: THREE.Vector3) {
  const group = new THREE.Group();
  group.name = 'Estate street details';
  const poles = new THREE.InstancedMesh(lampGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true }), lamps.length);
  poles.name = 'Estate street lamps';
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
  addSurface('Estate lamp shadows', shadow, 0x232821, 0.28);
  addSurface('Estate road markings', paint, 0xe7e5d8, 0.9);
  return group;
}
