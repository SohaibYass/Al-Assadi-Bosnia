import * as THREE from 'three';
import { pointInPoly, type Estate, type Plot, type V2 } from './estate';
import { addHoverDim } from './garden';
import { gardenFurnitureFootprints } from './picnicTables';
import { playGardenId, playGardenWorld } from './playGarden';
import playGardenBeds from './playGardenBeds.json';

type Species = 'lavender' | 'daisy' | 'grass';
type Clump = [side: number, along: number, scale: number];

// Metres across and along the paved approach, starting at the bottom step.
const beds: Record<Species, Clump[]> = {
  lavender: [
    [-1.48, 1.58, 0.94], [-1.96, 1.85, 1.04], [-1.23, 2.14, 0.97], [-1.68, 2.36, 1.12],
    [-2.10, 2.69, 1.02], [-1.28, 2.88, 1.07], [-1.76, 3.10, 1.06], [-1.49, 3.56, 0.95],
    [-2.05, 3.67, 1.05], [-1.29, 4.05, 0.91],
    [1.61, 1.63, 1.02], [1.24, 2.06, 0.95], [1.77, 2.25, 1.04], [1.48, 2.67, 1.06],
    [1.85, 2.98, 0.96], [1.30, 3.20, 0.94], [1.58, 3.67, 0.91],
  ],
  daisy: [
    [-1.16, 1.56, 0.79], [-2.07, 2.26, 0.97], [-2.34, 2.62, 0.91],
    [-1.19, 3.46, 0.81], [-1.72, 3.88, 0.98], [-1.57, 4.32, 0.86], [-1.13, 4.48, 0.82],
    [1.24, 1.59, 0.79], [1.96, 2.57, 0.98], [1.14, 2.63, 0.82], [1.34, 3.79, 0.93], [1.62, 4.08, 0.80],
  ],
  grass: [
    [-2.05, 1.43, 0.94], [-2.48, 1.95, 1.08], [-2.54, 3.16, 0.98], [-2.30, 3.72, 0.84],
    [-1.97, 4.38, 0.72], [2.05, 1.69, 0.87], [2.31, 2.30, 0.94], [2.05, 3.41, 0.77],
  ],
};

// Short paths have entrance pots close to the gate. Wrap small drifts around the outside of each pot.
const shortBeds: Record<Species, Clump[]> = {
  lavender: [[-2.00, 1.65, 0.84], [-2.30, 3.36, 0.91], [2.08, 2.64, 0.86], [2.57, 1.78, 0.80]],
  daisy: [[-2.02, 4.30, 0.79], [-2.54, 2.08, 0.78], [2.18, 4.15, 0.78]],
  grass: [[-2.86, 2.98, 0.82], [2.89, 3.26, 0.83]],
};

const up = new THREE.Vector3(0, 1, 0);

// One indexed mesh per species. Stems, petals and leaves retain their silhouettes from overhead and on foot.
function plantGeometry(kind: Species) {
  let seed = { lavender: 1183, daisy: 641, grass: 2039 }[kind];
  const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const pos: number[] = [], rgb: number[] = [], indices: number[] = [];
  const color = new THREE.Color();
  function vertex(p: THREE.Vector3, hex: number, light = 1) {
    const index = pos.length / 3;
    pos.push(p.x, p.y, p.z); color.setHex(hex).multiplyScalar(light); rgb.push(color.r, color.g, color.b);
    return index;
  }
  function strip(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, width: THREE.Vector3, hex: number, root = 0.47) {
    // Fold down the edges and lift the centre vein. Broader near the middle, tapered at both ends.
    const bottom = vertex(a, hex, root);
    const left = vertex(b.clone().sub(width), hex, 0.83), ridge = vertex(b.clone().addScaledVector(up, width.length() * 0.32), hex);
    const right = vertex(b.clone().add(width), hex, 0.91), tip = vertex(c, hex, 1.03);
    indices.push(bottom, left, ridge, bottom, ridge, right, left, tip, ridge, ridge, tip, right);
  }
  // Ribbon with two bends so the ornamental blades arch over at the tip.
  function grassBlade(angle: number, reach: number, height: number, width: number, hex: number) {
    const twist = (rand() - 0.5) * 0.48;
    const foot = vertex(polar(angle, reach * 0.18, 0.012), hex, 0.32);
    const knee = polar(angle, reach * 0.40, height * 0.79);
    const arch = polar(angle + twist * 0.55, reach * 0.70, height);
    const w = polar(angle + Math.PI / 2, width, 0);
    const a = vertex(knee.clone().sub(w), hex, 0.68), b = vertex(knee.clone().add(w), hex, 0.85);
    w.multiplyScalar(0.55);
    const c = vertex(arch.clone().sub(w), hex, 0.92), d = vertex(arch.clone().add(w), hex);
    const tip = vertex(polar(angle + twist, reach, height * (0.50 + 0.43 * rand())), hex, 1.06);
    indices.push(foot, a, b, a, c, b, b, c, d, c, tip, d);
  }
  function stalk(a: THREE.Vector3, b: THREE.Vector3, r: number, hex: number) {
    const start = pos.length / 3;
    for (let k = 0; k < 3; k++) {
      const t = k * 2 * Math.PI / 3, edge = new THREE.Vector3(Math.cos(t) * r, 0, Math.sin(t) * r);
      vertex(a.clone().add(edge), hex, 0.72); vertex(b.clone().addScaledVector(edge, 0.64), hex);
    }
    for (let k = 0; k < 3; k++) {
      const i = start + 2 * k, j = start + 2 * ((k + 1) % 3); indices.push(i, i + 1, j, j, i + 1, j + 1);
    }
  }
  function grain(center: THREE.Vector3, radius: number, height: number, hex: number, phase: number) {
    const bottom = vertex(center.clone().addScaledVector(up, -height * 0.49), hex, 0.60);
    const top = vertex(center.clone().addScaledVector(up, height * 0.51), hex, 1.10);
    for (let i = 0; i < 5; i++) {
      const a = i * 2 * Math.PI / 5 + phase;
      vertex(center.clone().add(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius)), hex, 0.89 + 0.12 * Math.cos(a));
    }
    for (let i = 0; i < 5; i++) { const j = bottom + 2 + i, k = bottom + 2 + (i + 1) % 5; indices.push(bottom, j, k, j, top, k); }
  }
  const polar = (angle: number, r: number, y: number) => new THREE.Vector3(r * Math.cos(angle), y, r * Math.sin(angle));
  const greens = kind === 'lavender' ? [0x405441, 0x52654d, 0x68765b, 0x475f49] :
    kind === 'grass' ? [0x4a603a, 0x657342, 0x808452, 0x90905e] : [0x405e35, 0x526e41, 0x688852];
  const leafCount = kind === 'grass' ? 102 : kind === 'lavender' ? 48 : 46;
  for (let i = 0; i < leafCount; i++) {
    const angle = i * 2.39996 + rand() * 0.4, spread = 0.1 + 0.24 * Math.sqrt(rand());
    const height = kind === 'grass' ? 0.23 + 0.39 * rand() : kind === 'lavender' ? 0.11 + 0.14 * rand() : 0.10 + 0.11 * rand();
    if (kind === 'grass') {
      grassBlade(angle, spread * 1.1, height, 0.004 + rand() * 0.006, greens[i % greens.length]);
      continue;
    }
    const width = kind === 'daisy' ? 0.019 : 0.006 + rand() * 0.005;
    const a = polar(angle, spread * (0.12 + 0.24 * rand()), 0.012), b = polar(angle, spread * 0.64, height);
    const c = polar(angle + 0.12 * rand(), spread, height * (0.71 + 0.32 * rand()));
    strip(a, b, c, polar(angle + Math.PI / 2, width, 0), greens[i % greens.length]);
  }
  const spikes = [0x665080, 0x8570a0, 0x644d79, 0x9d87ab, 0x78628c];
  const stalkCounts = { lavender: 32, daisy: 8, grass: 6 };
  for (let i = 0; i < stalkCounts[kind]; i++) {
    const angle = i * 2.39996 + rand() * 0.45, spread = 0.06 + 0.275 * Math.sqrt(rand());
    const h = kind === 'grass' ? 0.55 + rand() * 0.23 : kind === 'daisy' ? 0.26 + rand() * 0.17 : 0.37 + rand() * 0.16;
    const root = polar(angle, spread * 0.24, 0.028), head = polar(angle, spread, h);
    stalk(root, head, kind === 'daisy' ? 0.0045 : 0.0038, kind === 'grass' ? 0x92895a : 0x6d8059);
    if (kind === 'lavender') {
      // Narrow, opposite leaves part way up each shoot and a bare neck below the flowers.
      for (let pair = 0; pair < 3; pair++) {
        const joint = root.clone().lerp(head, 0.17 + pair * 0.14);
        const turn = angle + pair * 1.35;
        for (const sign of [-1, 1]) {
          const vector = polar(turn, (0.058 + 0.019 * rand()) * sign, 0.034);
          const mid = joint.clone().addScaledVector(vector, 0.59);
          const side = polar(turn + Math.PI / 2, 0.006, 0);
          strip(joint, mid, joint.clone().add(vector), side, greens[(i + pair) % greens.length]);
        }
      }
    }
    if (kind === 'daisy') {
      // Each head tilts separately. The rays dish back around a raised golden disc.
      const normal = polar(angle, 0.22 + rand() * 0.46, 0.85).normalize();
      const right = new THREE.Vector3().crossVectors(normal, up).normalize(), forward = new THREE.Vector3().crossVectors(normal, right);
      for (let j = 0; j < 13; j++) {
        const a = j * 2 * Math.PI / 13 + 0.06 * rand(), reach = 0.032 + rand() * 0.01;
        const axis = right.clone().multiplyScalar(Math.cos(a)).addScaledVector(forward, Math.sin(a));
        const width = normal.clone().cross(axis).multiplyScalar(0.0075);
        strip(head.clone().addScaledVector(axis, 0.006), head.clone().addScaledVector(axis, reach * 0.68).addScaledVector(normal, 0.004),
          head.clone().addScaledVector(axis, reach).addScaledVector(normal, -0.006), width, j % 3 === 0 ? 0xe4ddc6 : 0xfff8e6, 0.84);
      }
      grain(head.clone().addScaledVector(normal, 0.006), 0.012, 0.014, 0xd7a13e, angle);
    } else {
      const axis = head.clone().sub(root).normalize();
      const levels = kind === 'lavender' ? 5 : 4;
      for (let j = 0; j < levels; j++) {
        const taper = 1 - j / (levels + 1), point = head.clone().addScaledVector(axis, j * (kind === 'lavender' ? 0.016 : 0.023));
        if (kind === 'grass') point.addScaledVector(polar(angle, 1, 0), j * 0.009);
        grain(point, kind === 'lavender' ? 0.010 + 0.007 * taper : 0.006, kind === 'lavender' ? 0.022 : 0.028,
          kind === 'lavender' ? spikes[(i + j % 2) % spikes.length] : 0xb3a47b, angle + j);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}


const species = ['lavender', 'daisy', 'grass'] as const;
type HeightAt = (x: number, z: number) => number | null;
type FixedPlant = { x: number; z: number; radius: number };
type Garden = {
  center: THREE.Vector3;
  level: number;
  plants: { kind: Species; pose: THREE.Matrix4; shadow: THREE.Matrix4 }[];
  replaces?: (x: number, z: number) => boolean;
};

function edgeDistance(x: number, z: number, a: V2, b: V2) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const t = THREE.MathUtils.clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz);
}

function nearEdge(x: number, z: number, poly: V2[], margin: number) {
  return poly.some((a, i) => edgeDistance(x, z, a, poly[(i + 1) % poly.length]) < margin);
}

function addPlant(plants: Garden['plants'], pose: THREE.Object3D, kind: Species, x: number, y: number, z: number,
  scale: number, turn: number, variation: number) {
  pose.position.set(x, y, z);
  pose.rotation.y = turn;
  pose.scale.set(scale, scale * (0.94 + 0.09 * Math.cos(variation * 1.73)), scale);
  pose.updateMatrix();
  const matrix = pose.matrix.clone();
  pose.position.y += 0.018;
  pose.scale.set(0.86 * scale, 1, 0.80 * scale);
  pose.updateMatrix();
  plants.push({ kind, pose: matrix, shadow: pose.matrix.clone() });
}

function entranceGarden(plot: Plot, house: V2[], gate: V2[] | undefined, fixed: FixedPlant[], heightAt: HeightAt): Garden | undefined {
  const path = plot.path;
  if (!path || path.length < 4) return;
  const [a, b, c, d] = path;
  const step = new THREE.Vector2((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
  // On the dogleg at plot 39, c and d mark the first bend. Plant the straight approach to the steps.
  const end = new THREE.Vector2((c[0] + d[0]) / 2, (c[1] + d[1]) / 2);
  const axis = end.clone().sub(step), length = axis.length();
  if (length < 1.5) return;
  axis.normalize();
  const right = new THREE.Vector2(axis.y, -axis.x);
  const baseY = heightAt(step.x, step.y) ?? plot.center[1];
  // Three terrain samples capture the grade of these small beds without raycasting every stem or clump.
  const slope = ((heightAt(end.x, end.y) ?? baseY) - baseY) / length;
  const crossSlope = ((heightAt(step.x + 2 * right.x, step.y + 2 * right.y) ?? baseY) - baseY) / 2;
  const existing = fixed.filter(p => Math.hypot(p.x - step.x, p.z - step.y) < length + 4);
  const furniture = plot.section === 3 ? [] : gardenFurnitureFootprints.filter(poly =>
    Math.hypot(poly[0][0] - step.x, poly[0][1] - step.y) < length + 5);
  const plants: Garden['plants'] = [];
  const first = Math.min(1.43, Math.max(0.7, length * 1.43 / 6.2));
  const last = length - THREE.MathUtils.clamp(length * 1.72 / 6.2, 0.9, 1.72);
  const layout = length < 3.2 ? shortBeds : beds;
  const pose = new THREE.Object3D();
  // The longest Section 1 and 2 approaches get repeated drifts at the original planting density.
  const repeats = plot.section === 3 ? 1 : Math.max(1, Math.round((last - first) / 6));
  const gap = 0.85;
  const span = (last - first - (repeats - 1) * gap) / repeats;
  for (let drift = 0; drift < repeats; drift++) {
    for (const kind of species) {
      for (const [i, [side, along, scale]] of layout[kind].entries()) {
        if (layout === beds && length < 5.3 && i % 2 !== 0) continue;
        const s = first + drift * (span + gap) + span * (along - 1.43) / (4.48 - 1.43);
        const x = step.x + axis.x * s + right.x * side, z = step.y + axis.y * s + right.y * side;
        const radius = 0.38 * scale;
        if (!pointInPoly(x, z, plot.outline) || nearEdge(x, z, plot.outline, radius + 0.11)) continue;
        if (pointInPoly(x, z, house) || nearEdge(x, z, house, radius + 0.1)) continue;
        if (pointInPoly(x, z, path) || nearEdge(x, z, path, radius + 0.225)) continue;
        if (gate && edgeDistance(x, z, gate[0], gate[1]) < radius + 0.48) continue;
        if (existing.some(p => Math.hypot(x - p.x, z - p.z) < radius + p.radius)) continue;
        if (furniture.some(poly => pointInPoly(x, z, poly) || nearEdge(x, z, poly, radius + 0.15))) continue;
        addPlant(plants, pose, kind, x, baseY + slope * s + crossSlope * side, z, scale, i * 2.39996 + side + drift, i);
      }
    }
  }
  if (!plants.length) return;
  return {
    center: new THREE.Vector3((step.x + end.x) / 2, baseY, (step.y + end.y) / 2), level: -1, plants,
    replaces(x, z) {
      const dx = x - step.x, dz = z - step.y;
      if (Math.abs(dx) > length + 3 || Math.abs(dz) > length + 3) return false;
      const s = dx * axis.x + dz * axis.y, t = dx * right.x + dz * right.y;
      // Preserve the established planting against the front fence and other parcels.
      const inBed = s > first - 0.43 && s < last + 0.30 && Math.abs(t) < 2.57;
      const alongPath = plot.section !== 3 && s > 1.4 && s < length - 1.16 && Math.abs(t) < 1.38;
      return (inBed || alongPath) && pointInPoly(x, z, plot.outline);
    },
  };
}

// Aerial silhouettes. A few leaf fans and flower heads retain the colour and height of each plant at a distance.
function distantPlant(kind: Species) {
  const positions: number[] = [], colors: number[] = [];
  const c = new THREE.Color();
  function tip(angle: number, radius: number, y: number, width: number, height: number, hex: number) {
    const x = Math.cos(angle), z = Math.sin(angle), px = x * radius, pz = z * radius;
    positions.push(px - z * width, y, pz + x * width, px + z * width, y, pz - x * width, px + x * 0.05, y + height, pz + z * 0.05);
    c.setHex(hex);
    for (const shade of [0.71, 0.84, 1]) colors.push(c.r * shade, c.g * shade, c.b * shade);
  }
  for (let i = 0; i < 15; i++) {
    const a = i * 2.39996, spread = 0.08 + 0.11 * (1 + Math.cos(i * 1.8)) / 2;
    tip(a, spread, 0.02, kind === 'grass' ? 0.027 : 0.085, kind === 'grass' ? 0.34 + 0.14 * Math.sin(i) : 0.19, kind === 'grass' ? 0x79824d : 0x516a48);
    if (i % 2) {
      const y = (kind === 'daisy' ? 0.26 : kind === 'grass' ? 0.46 : 0.36) + 0.05 * Math.sin(i);
      tip(a, spread, 0.12, 0.009, y - 0.1, 0x76815e);
      tip(a, spread + 0.045, y, kind === 'daisy' ? 0.036 : 0.018, kind === 'daisy' ? 0.016 : 0.09,
        kind === 'lavender' ? 0x8a749e : kind === 'daisy' ? 0xf6efd9 : 0xaf9e72);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

export async function createFlowerBeds(estate: Estate, footprint: (plot: Plot) => V2[], fixed: FixedPlant[],
  heightAt: HeightAt, groundShadow: THREE.Texture, nextBatch: () => Promise<void>) {
  const gardens: Garden[] = [];
  let started = performance.now();
  for (const plot of estate.plots) {
    if (plot.kind !== 'house' || !plot.house) continue;
    if (performance.now() - started > 8) { await nextBatch(); started = performance.now(); }
    const gate = estate.gates.find(g => g.section === plot.section && g.plot === plot.plot);
    const garden = entranceGarden(plot, footprint(plot), gate?.edge.map(([x, , z]) => [x, z]), fixed, heightAt);
    if (garden) gardens.push(garden);
  }
  const entrances = gardens.slice();
  const playground = estate.plots.find(plot => plot.id === playGardenId);
  if (playground) {
    // Measured positions in the existing soil islands, visitor-path border and fence pockets.
    // These are small groups so a walker only gets detailed petals in nearby beds.
    const pose = new THREE.Object3D();
    const mix: Species[] = ['lavender', 'daisy', 'lavender', 'grass', 'daisy', 'lavender', 'grass'];
    const y = estate.lawnY + 0.026;
    playGardenBeds.forEach((locations, bed) => {
      const plants: Garden['plants'] = [];
      const center = new THREE.Vector3();
      locations.forEach(([u, v], i) => {
        const [x, z] = playGardenWorld(u, v);
        const seed = i + bed * 7;
        const scale = 0.79 + 0.15 * (0.5 + 0.5 * Math.sin(seed * 3.74));
        addPlant(plants, pose, mix[(i + bed) % mix.length], x, y, z, scale, seed * 2.39996, seed);
        center.x += x; center.z += z;
      });
      center.divideScalar(plants.length); center.y = y;
      gardens.push({ plants, center, level: -1 });
    });
  }
  const group = new THREE.Group();
  group.name = 'Estate flower beds';
  const mat = new THREE.MeshPhysicalMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.96, specularIntensity: 0.19 });
  addHoverDim(mat);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: groundShadow, color: 0x192413, transparent: true, opacity: 0.36, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false,
  });
  const capacity = { lavender: 0, daisy: 0, grass: 0 };
  for (const garden of gardens) for (const plant of garden.plants) capacity[plant.kind]++;
  function batch(name: string, geo: THREE.BufferGeometry, material: THREE.Material, size: number) {
    const mesh = new THREE.InstancedMesh(geo, material, size);
    mesh.name = name;
    mesh.count = 0;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(mesh);
    return mesh;
  }
  const models = new Map<Species, THREE.InstancedMesh[]>();
  for (const kind of species) {
    const near = batch(kind + ' detail', plantGeometry(kind), mat, capacity[kind]);
    const far = batch(kind + ' aerial', distantPlant(kind), mat, capacity[kind]);
    near.receiveShadow = far.receiveShadow = true;
    models.set(kind, [near, far]);
  }
  const shadows = batch('Entrance ground shadows', new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    shadowMat, capacity.lavender + capacity.daisy + capacity.grass);
  shadows.renderOrder = 1;
  const batches = [...models.values()].flat().concat(shadows);
  const lastCamera = new THREE.Vector3(Infinity, 0, 0);
  return {
    group,
    replaces: (x: number, z: number, kind: string) =>
      (kind === 'flower' && playground && pointInPoly(x, z, playground.outline)) ||
      entrances.some(g => g.replaces!(x, z)),
    update(camera: THREE.Vector3) {
      if (camera.distanceToSquared(lastCamera) < 1) return;
      lastCamera.copy(camera);
      let changed = false;
      for (const g of gardens) {
        const d = camera.distanceToSquared(g.center);
        const near = g.level === 0 ? 22 : 19;
        const far = g.level === 2 ? 150 : 165;
        const level = d < near * near ? 0 : d < far * far ? 1 : 2;
        if (level !== g.level) { changed = true; g.level = level; }
      }
      if (!changed) return;
      for (const mesh of batches) mesh.count = 0;
      for (const garden of gardens) {
        if (garden.level === 2) continue;
        for (const plant of garden.plants) {
          const mesh = models.get(plant.kind)![garden.level];
          mesh.setMatrixAt(mesh.count++, plant.pose);
          shadows.setMatrixAt(shadows.count++, plant.shadow);
        }
      }
      for (const mesh of batches) {
        mesh.visible = mesh.count > 0;
        if (!mesh.visible) continue;
        mesh.instanceMatrix.clearUpdateRanges();
        mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16);
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
    },
  };
}
