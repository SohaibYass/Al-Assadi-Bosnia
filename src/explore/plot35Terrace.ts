import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { V2 } from './estate';
import { groundShadow, oakGeometry, type Board } from './gardenWoodwork';
import { loadPhoto } from './textures';
import { makeAssadiTablePlaque } from './assadiTablePlaque';

// Local +Z points from this garden to the nearest point of the river bend.
const site = { x: 12, z: 15.5, yaw: 0.5248, width: 4.5, depth: 3.4 };
const chairs = [{ x: -0.98, z: -0.13, yaw: 0.24 }, { x: 0.98, z: -0.13, yaw: -0.24 }];
const table = { x: 0, z: 0.16, radius: 0.36 };

function rotatePoint(x: number, z: number, yaw: number): V2 {
  return [x * Math.cos(yaw) + z * Math.sin(yaw), -x * Math.sin(yaw) + z * Math.cos(yaw)];
}

function estatePoint(x: number, z: number): V2 {
  const [dx, dz] = rotatePoint(x, z, site.yaw);
  return [site.x + dx, site.z + dz];
}

export const plot35FurnitureFootprints: V2[][] = chairs.map(chair =>
  [[-.43, -.85], [.43, -.85], [.43, 1.01], [-.43, 1.01]].map(([x, z]) => {
    const [dx, dz] = rotatePoint(x, z, chair.yaw);
    return estatePoint(chair.x + dx, chair.z + dz);
  })
);
plot35FurnitureFootprints.push(Array.from({ length: 16 }, (_, i) => {
  const a = i * Math.PI / 8;
  return estatePoint(table.x + table.radius * Math.cos(a), table.z + table.radius * Math.sin(a));
}));

function loungeBoards(board: Board) {
  // Longitudinal oak slats follow the reclined back, seat and gently dropped footrest.
  const profile = [[-.80, 1.03], [-.29, .365], [.24, .425], [.60, .414], [.99, .28]];
  for (let i = 0; i < 7; i++) {
    const x = (i - 3) * .102;
    for (let j = 1; j < profile.length; j++) {
      const [z0, y0] = profile[j - 1], [z1, y1] = profile[j];
      board([x, y0, z0], [x, y1, z1], .034, .094);
    }
  }
  for (const side of [-1, 1]) {
    const x = side * .362;
    board([x, .025, -.58], [x, .61, -.34], .061, .055);
    board([x, .025, .57], [x, .593, .34], .061, .055);
    board([x, .614, -.47], [x, .584, .41], .039, .124);
    board([x, .31, -.39], [x, .377, .60], .069, .055);
    board([x, .31, -.31], [x, .998, -.833], .059, .053);
  }
  for (const [z, y] of [[-.31, .315], [.37, .369], [.82, .29], [-.70, .83]]) {
    board([-.372, y, z], [.372, y, z], .055, .061);
  }
}

function tripodBoards(board: Board) {
  for (let i = 0; i < 3; i++) {
    const a = i * 2 * Math.PI / 3;
    const x = Math.cos(a), z = Math.sin(a);
    board([x * .255, .018, z * .255], [x * .18, .415, z * .18], .058, .053);
  }
}

export async function plot35Terrace(base: string, groundY: (x: number, z: number) => number | null,
  oak: THREE.MeshStandardMaterial, sun: THREE.Vector3) {
  const garden = new THREE.Group();
  garden.name = 'Plot 35 riverside terrace';
  garden.userData.plotId = 's3-35';
  const corners = [[0, 0], ...[-1, 1].flatMap(sx => [-1, 1].map(sz => [sx * site.width / 2, sz * site.depth / 2]))];
  const heights = corners.map(([x, z]) => groundY(...estatePoint(x, z)));
  if (!heights.every((y): y is number => y !== null)) return garden;
  const surface = Math.max(...heights) + .043;
  const thickness = surface - Math.min(...heights) + .035;
  garden.position.set(site.x, surface, site.z);
  garden.rotation.y = site.yaw;

  const plaqueReady = makeAssadiTablePlaque(base);
  const paving = new THREE.MeshStandardMaterial({ color: 0xbbafa0, roughness: .97 });
  try {
    const map = await loadPhoto(base + 'pbr/pavement_02_d512.webp', 4);
    map.repeat.set(site.width / 1.9, site.depth / 1.9);
    paving.map = map;
    paving.color.setHex(0xf4eee2);
  } catch (error) { console.warn('Plot 35 paving texture', error); }
  const edge = new THREE.MeshStandardMaterial({ color: 0x918779, roughness: 1 });
  const slab = new THREE.Mesh(new THREE.BoxGeometry(site.width, thickness, site.depth), [edge, edge, paving, edge, edge, edge]);
  slab.name = 'Garden stone paving';
  slab.position.y = -thickness / 2;
  slab.receiveShadow = true;
  garden.add(slab);

  const chairGeometry = oakGeometry(loungeBoards, true);
  const pillowGeometry = new RoundedBoxGeometry(.49, .16, .089, 2, .039);
  const fabric = new THREE.MeshStandardMaterial({ color: 0xb5b39a, roughness: 1 });
  for (const { x, z, yaw } of chairs) {
    const chair = new THREE.Mesh(chairGeometry, oak);
    chair.name = 'River-facing timber lounger';
    chair.position.set(x, 0, z);
    chair.rotation.y = yaw;
    chair.castShadow = chair.receiveShadow = true;
    const pillow = new THREE.Mesh(pillowGeometry, fabric);
    pillow.position.set(0, .927, -.653);
    pillow.rotation.x = -.65;
    pillow.castShadow = pillow.receiveShadow = true;
    chair.add(pillow, groundShadow(chairGeometry, sun, site.yaw + yaw));
    garden.add(chair);
  }
  const legs = oakGeometry(tripodBoards, true);
  const sideTable = new THREE.Mesh(legs, oak);
  sideTable.name = 'Low round oak table';
  sideTable.position.set(table.x, 0, table.z);
  sideTable.castShadow = sideTable.receiveShadow = true;
  const topY = .429, topThickness = .041;
  const top = new THREE.CylinderGeometry(table.radius, table.radius - .008, topThickness, 40);
  top.translate(0, topY, 0);
  const topMesh = new THREE.Mesh(top, oak);
  topMesh.castShadow = topMesh.receiveShadow = true;
  const plaque = await plaqueReady;
  if (plaque) {
    plaque.position.y = topY + topThickness / 2 + .0006;
    topMesh.add(plaque);
  }
  sideTable.add(topMesh, groundShadow(top, sun, site.yaw));
  garden.add(sideTable);
  return garden;
}
