import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { V2 } from './estate';
import { section1Benches } from './section1Benches';
import { privateDining, privateDiningFootprints } from './privateDining';
import { loadPhoto } from './textures';

// Lawn pockets beside the entrance and the river-facing path of s1-12_13.
const tables = [
  { x: 47.1, z: 171.6, yaw: -0.72 },
  { x: -2.0, z: 131.2, yaw: -0.62 },
];
type Placement = { x: number; z: number; yaw: number };

function footprint({ x, z, yaw }: Placement, halfLength: number, halfDepth: number): V2[] {
  return [[-halfLength, -halfDepth], [halfLength, -halfDepth], [halfLength, halfDepth], [-halfLength, halfDepth]]
    .map(([u, v]): V2 => [x + u * Math.cos(yaw) + v * Math.sin(yaw), z - u * Math.sin(yaw) + v * Math.cos(yaw)]);
}

export const gardenFurnitureFootprints = [
  ...privateDiningFootprints,
  ...tables.map(table => footprint(table, 1, 0.84)),
  ...section1Benches.map(bench => footprint(bench, 0.85, 0.35)),
];

type Board = (from: THREE.Vector3Tuple, to: THREE.Vector3Tuple, thickness: number, width: number) => void;

function oakGeometry(addBoards: (board: Board) => void, rounded: boolean) {
  const pieces: THREE.BufferGeometry[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  function board(from: THREE.Vector3Tuple, to: THREE.Vector3Tuple, thickness: number, width: number) {
    const start = new THREE.Vector3(...from), end = new THREE.Vector3(...to);
    const along = end.clone().sub(start).normalize();
    const across = along.clone().cross(up).normalize();
    const frame = new THREE.Matrix4().makeBasis(along, across.clone().cross(along), across);
    const length = start.distanceTo(end);
    const part = rounded ? new RoundedBoxGeometry(length, thickness, width, 1, 0.004) : new THREE.BoxGeometry(length, thickness, width);
    const pos = part.getAttribute('position'), uv = part.getAttribute('uv');
    // Cut a different strip from the oak photograph for each individual board.
    const strip = (pieces.length * 0.173) % 0.84, offset = (pieces.length * 0.291) % 1;
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, offset + pos.getX(i) / 2.4, strip + (pos.getZ(i) + pos.getY(i)) / 2.4);
    }
    part.applyMatrix4(frame.setPosition(start.lerp(end, 0.5)));
    pieces.push(part);
  }
  addBoards(board);
  const geo = mergeGeometries(pieces)!;
  pieces.forEach(part => part.dispose());
  return geo;
}

function picnicBoards(board: Board) {
  for (let i = -2; i <= 2; i++) {
    const z = i * 0.151;
    board([-1, 0.744, z], [1, 0.744, z], 0.045, 0.144);
  }
  for (const side of [-1, 1]) {
    for (const seat of [0.62, 0.77]) board([-1, 0.443, side * seat], [1, 0.443, side * seat], 0.044, 0.14);
  }
  for (const x of [-0.69, 0.69]) {
    for (const side of [-1, 1]) board([x, 0.015, side * 0.73], [x, 0.691, side * 0.23], 0.105, 0.084);
    board([x - 0.082, 0.365, -0.83], [x - 0.082, 0.365, 0.83], 0.112, 0.082);
    board([x, 0.68, -0.36], [x, 0.68, 0.36], 0.083, 0.095);
    board([x, 0.41, 0], [x * 0.22, 0.69, 0], 0.066, 0.064);
  }
}

// A slatted garden bench, with inward-facing seats and a gently raked back.
function benchBoards(board: Board) {
  for (const z of [-0.165, -0.055, 0.055, 0.165]) {
    board([-0.84, 0.435, z], [0.84, 0.435, z], 0.042, 0.1);
  }
  for (const y of [0.57, 0.71, 0.85]) {
    const z = -0.191 - 0.15 * (y - 0.435);
    board([-0.84, y, z], [0.84, y, z], 0.112, 0.032);
  }
  for (const x of [-0.70, 0.70]) {
    board([x, 0.012, -0.17], [x, 0.91, -0.305], 0.065, 0.065);
    board([x, 0.012, 0.22], [x, 0.62, 0.17], 0.065, 0.065);
    board([x, 0.38, -0.23], [x, 0.38, 0.215], 0.068, 0.07);
    board([x, 0.638, -0.26], [x, 0.638, 0.23], 0.04, 0.085);
  }
  board([-0.70, 0.24, -0.203], [0.70, 0.24, -0.203], 0.07, 0.045);
}

// The terrain uses baked lighting. Project the tabletop, seats and legs onto a
// small transparent patch in the same daylight direction as the rest of the site.
function groundShadow(geo: THREE.BufferGeometry, sun: THREE.Vector3, yaw: number) {
  const side = 4;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  const localSun = sun.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), -yaw);
  const pos = geo.getAttribute('position');
  const indices = geo.index;
  for (let t = 0; t < (indices?.count ?? pos.count); t += 3) {
    ctx.beginPath();
    for (let k = 0; k < 3; k++) {
      const i = indices ? indices.getX(t + k) : t + k;
      const travel = pos.getY(i) / -localSun.y;
      const x = (0.5 + (pos.getX(i) + localSun.x * travel) / side) * canvas.width;
      const z = (0.5 + (pos.getZ(i) + localSun.z * travel) / side) * canvas.height;
      if (k === 0) ctx.moveTo(x, z); else ctx.lineTo(x, z);
    }
    ctx.fill();
  }
  const mat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), opacity: 0.29,
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
  const patch = new THREE.Mesh(new THREE.PlaneGeometry(side, side).rotateX(-Math.PI / 2), mat);
  patch.position.y = 0.014;
  return patch;
}

export async function gardenFurniture(base: string, groundY: (x: number, z: number) => number | null, sun: THREE.Vector3) {
  const group = new THREE.Group();
  group.name = 'Section 1 garden furniture';
  const picnicGroup = new THREE.Group();
  picnicGroup.name = 'Section 1 garden picnic tables';
  group.add(picnicGroup);
  const geometry = oakGeometry(picnicBoards, true);
  const material = new THREE.MeshStandardMaterial({ color: 0xcfbfa8, roughness: 0.88 });
  try {
    material.map = await loadPhoto(base + 'pbr/oak_wood_planks_d512.webp', 4);
  } catch (error) { console.warn('Garden furniture oak texture', error); }
  for (const { x, z, yaw } of tables) {
    const y = groundY(x, z);
    if (y === null) continue;
    const table = new THREE.Mesh(geometry, material);
    table.name = 'Timber picnic table';
    table.position.set(x, y, z); table.rotation.y = yaw;
    table.castShadow = table.receiveShadow = true;
    table.add(groundShadow(geometry, sun, yaw));
    picnicGroup.add(table);
  }

  const benches = new THREE.InstancedMesh(oakGeometry(benchBoards, false), material, section1Benches.length);
  benches.name = 'Section 1 oak garden benches';
  benches.castShadow = benches.receiveShadow = true;
  const shadows = new THREE.InstancedMesh(new THREE.PlaneGeometry(3.2, 2.8).rotateX(-Math.PI / 2),
    new THREE.ShadowMaterial({ opacity: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }), section1Benches.length);
  shadows.name = 'Section 1 bench ground shadows';
  shadows.receiveShadow = true;
  const pose = new THREE.Object3D();
  const plotIds: string[] = [];
  for (const { plot, x, z, yaw } of section1Benches) {
    const y = groundY(x, z);
    if (y === null) continue;
    const index = plotIds.length;
    pose.position.set(x, y, z);
    pose.rotation.y = yaw;
    pose.updateMatrix();
    benches.setMatrixAt(index, pose.matrix);
    pose.position.y += 0.015;
    pose.updateMatrix();
    shadows.setMatrixAt(index, pose.matrix);
    plotIds.push(plot);
  }
  benches.userData.plotIds = plotIds;
  benches.count = shadows.count = plotIds.length;
  group.add(benches, shadows, privateDining(groundY, oakGeometry(picnicBoards, false), material));
  return group;
}
