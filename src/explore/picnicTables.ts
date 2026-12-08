import * as THREE from 'three';
import { groundShadow, oakGeometry, type Board } from './gardenWoodwork';
import { plot35Terrace, plot35FurnitureFootprints } from './plot35Terrace';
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
  ...plot35FurnitureFootprints,
  ...tables.map(table => footprint(table, 1, 0.84)),
  ...section1Benches.map(bench => footprint(bench, 0.85, 0.35)),
];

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
  const gardens = new THREE.Group();
  gardens.name = 'Estate garden furniture';
  gardens.add(group, await plot35Terrace(base, groundY, material, sun));
  return gardens;
}
