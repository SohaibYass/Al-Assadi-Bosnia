import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { loadPhoto, idle } from './textures';
import { addWater } from './water';
import { addWalkCut } from './walkcut';

// Ground: one heightfield cut into tiles. Colour is a top-down Cycles render of the site with clear-day light and the
// shadows of every house, fence and building baked in. A 2048 whole-estate image shows first (sharp enough for the
// opening view), the 4096 one replaces it in the background (upgrade), and sharp tiles load per section.
export interface GroundOpts {
  base: string; box: [number, number, number, number, number]; renderer: THREE.WebGLRenderer;
  /** ground that must be flat lawn: vertices inside these outlines (three xz) higher than y + 0.4 m go down to y */
  flat?: { polys: [number, number][][]; y: number; levelParcel?: [number, number][] };
  /** phones (row 62): the sharp 2048 tiles are decoded at this width (1024: 5.6 MB of GPU memory a tile instead of 22) */
  tileMax?: number;
  /** row 64: only these tiles (r{r}_c{c}); the rest lie wholly past the estate edge and are never loaded (shell.ts) */
  only?: Set<string> | null;
}
export interface Ground {
  group: THREE.Group;
  meshes: THREE.Mesh[];
  loadSharp: (keys: string[], overview?: boolean) => Promise<void>;
  upgrade: (nextBatch?: () => Promise<void>) => Promise<void>;
  setFlightDetail: (moving: boolean) => boolean;
  tilesForBox: (x0: number, z0: number, x1: number, z1: number) => string[];
  heightAt: (x: number, z: number) => number | null;
}

export async function createGround(loader: GLTFLoader, o: GroundOpts, onProgress?: (f: number) => void): Promise<Ground> {
  const [X0, Y0, T, NX, NY] = o.box;
  const group = new THREE.Group(); group.name = 'ground';
  const maxAniso = o.renderer.capabilities.getMaxAnisotropy();
  const clamp = THREE.ClampToEdgeWrapping;
  const overview = await loadPhoto(`${o.base}ground/overview_2k.webp`, maxAniso, clamp);
  const crop = (src: THREE.Texture, r: number, c: number) => {
    const t = src.clone(); t.repeat.set(1 / NX, 1 / NY); t.offset.set(c / NX, (NY - 1 - r) / NY); t.needsUpdate = true; return t;
  };
  const meshes: THREE.Mesh[] = [];
  const byKey = new Map<string, THREE.Mesh>();
  const flightTiles: { full: THREE.Mesh; light: THREE.Mesh }[] = [];
  let inFlight = false;
  let n = 0;
  const keys: [number, number][] = [];
  for (let r = 0; r < NY; r++) for (let c = 0; c < NX; c++) if (!o.only || o.only.has(`r${r}_c${c}`)) keys.push([r, c]);
  await Promise.all(keys.map(async ([r, c]) => {
    const g = await loader.loadAsync(`${o.base}ground/ground_r${r}_c${c}.glb`);
    let mesh: THREE.Mesh | undefined;
    g.scene.traverse((x) => { if ((x as THREE.Mesh).isMesh) mesh = x as THREE.Mesh; });
    if (!mesh) return;
    mesh.updateMatrixWorld(true);
    const geo = mesh.geometry.clone(); geo.applyMatrix4(mesh.matrixWorld);
    if (o.flat) flatten(geo, o.flat.polys, o.flat.y, o.flat.levelParcel);
    const mat = new THREE.MeshBasicMaterial({ map: crop(overview, r, c), toneMapped: false, side: THREE.DoubleSide });   // double: the edge curtain below
    addWater(mat, [X0, -(Y0 + T * NY), X0 + T * NX, -Y0]);
    addWalkCut(mat);   // row 64: on foot the ground ends at the estate edge (walkcut.ts)
    const m = new THREE.Mesh(geo, mat); m.name = `ground_r${r}_c${c}`;
    m.receiveShadow = false; m.castShadow = false; m.matrixAutoUpdate = false;
    group.add(m); meshes.push(m);
    const lightGeometry = flightGrid(geo);
    if (lightGeometry) {
      const light = new THREE.Mesh(lightGeometry, mat);
      light.visible = false; light.matrixAutoUpdate = false; light.raycast = () => {};
      group.add(light); flightTiles.push({ full: m, light });
    }
    byKey.set(`r${r}_c${c}`, m);
    const sk = skirt(geo, [X0, -(Y0 + T * NY), X0 + T * NX, -Y0]);
    if (sk) { const s = new THREE.Mesh(sk, mat); s.name = `ground_skirt_r${r}_c${c}`; s.matrixAutoUpdate = false; s.raycast = () => {}; group.add(s); }
    n++; onProgress?.(n / keys.length);
  }));
  const tileWidths = new Map<string, number>();
  const pending = new Map<string, Promise<void>>();
  let uploadQueue = Promise.resolve();
  let upgraded = false;
  function loadTile(key: string, width: number): Promise<void> {
    const mesh = byKey.get(key);
    if (!mesh || (tileWidths.get(key) ?? 0) >= width) return Promise.resolve();
    const id = key + ':' + width;
    const existing = pending.get(key + ':2048') ?? pending.get(id);
    if (existing) return existing;
    const job = loadPhoto(`${o.base}ground/tile_${key}.webp`, maxAniso, clamp, width).then(async texture => {
      const upload = uploadQueue.then(async () => {
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        await idle();
        if ((tileWidths.get(key) ?? 0) >= width) { texture.dispose(); return; }
        o.renderer.initTexture(texture);
        const material = mesh.material as THREE.MeshBasicMaterial;
        const old = material.map; material.map = texture; old?.dispose();
        tileWidths.set(key, width);
      });
      uploadQueue = upload.catch(() => {});
      await upload;
    }).catch(error => console.warn('Ground tile', key, error)).finally(() => pending.delete(id));
    pending.set(id, job);
    return job;
  }
  const ray = new THREE.Raycaster(); const down = new THREE.Vector3(0, -1, 0); const from = new THREE.Vector3();
  return {
    group, meshes,
    setFlightDetail(moving) {
      if (inFlight === moving) return false;
      inFlight = moving;
      for (const { full, light } of flightTiles) { full.visible = !moving; light.visible = moving; }
      return true;
    },
    tilesForBox(x0, z0, x1, z1) {
      // three (x, z) -> blender (x, -z)
      const out: string[] = [];
      const bx0 = Math.min(x0, x1), bx1 = Math.max(x0, x1), by0 = Math.min(-z0, -z1), by1 = Math.max(-z0, -z1);
      for (let r = 0; r < NY; r++) for (let c = 0; c < NX; c++) {
        const tx0 = X0 + c * T, ty0 = Y0 + r * T;
        if (tx0 + T < bx0 || tx0 > bx1 || ty0 + T < by0 || ty0 > by1) continue;
        out.push(`r${r}_c${c}`);
      }
      return out;
    },
    async loadSharp(list, overview = false) {
      // Ten texels per metre in section views; inspected plots and walks use the full tile.
      const width = Math.min(o.tileMax ?? 2048, overview ? 1024 : 2048);
      await Promise.all(list.map(key => loadTile(key, width)));
    },
    async upgrade(nextBatch = idle) {   // the 4096 whole-estate image, uploaded once, then swapped into every tile not yet sharp
      if (upgraded) return; upgraded = true;
      const big = await loadPhoto(`${o.base}ground/overview.webp`, maxAniso, clamp);
      await nextBatch();
      // the crops share one image: the first upload sends it to the GPU, the rest reuse it (same sampler settings)
      for (let r = 0; r < NY; r++) for (let c = 0; c < NX; c++) {
        const k = `r${r}_c${c}`; const m = byKey.get(k); if (!m || tileWidths.has(k)) continue;
        const mat = m.material as THREE.MeshBasicMaterial; const old = mat.map;
        const t = crop(big, r, c); o.renderer.initTexture(t); mat.map = t; old?.dispose();
      }
      big.dispose();   // never uploaded itself: this drops only the uncropped handle
    },
    heightAt(x, z) {
      from.set(x, 400, z); ray.set(from, down); ray.far = 900;
      const hit = ray.intersectObjects(meshes, false)[0];
      return hit ? hit.point.y : null;
    },
  };
}

/** Reuse the tile's original positions and UVs at three-cell intervals for aerial flights.
 * The detailed meshes remain the source for picking, ground height and stationary views. */
function flightGrid(geometry: THREE.BufferGeometry): THREE.BufferGeometry | null {
  const pos = geometry.getAttribute('position');
  const side = Math.sqrt(pos.count);
  if (!Number.isInteger(side) || side < 4) return null;
  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox!;
  const dx = (bounds.max.x - bounds.min.x) / (side - 1);
  const dz = (bounds.max.z - bounds.min.z) / (side - 1);
  if (!dx || !dz) return null;
  const grid = new Int32Array(pos.count).fill(-1);
  for (let i = 0; i < pos.count; i++) {
    const x = (pos.getX(i) - bounds.min.x) / dx, z = (pos.getZ(i) - bounds.min.z) / dz;
    const c = Math.round(x), r = Math.round(z), k = r * side + c;
    if (Math.abs(x - c) > 0.1 || Math.abs(z - r) > 0.1 || grid[k] !== -1) return null;
    grid[k] = i;
  }
  const indices: number[] = [];
  for (let z = 0; z < side - 1; z += 3) for (let x = 0; x < side - 1; x += 3) {
    const ex = Math.min(x + 3, side - 1), ez = Math.min(z + 3, side - 1);
    const a = grid[z * side + x], b = grid[z * side + ex], c = grid[ez * side + x], d = grid[ez * side + ex];
    indices.push(a, c, b, b, c, d);
  }
  const light = new THREE.BufferGeometry();
  light.setAttribute('position', pos); light.setAttribute('uv', geometry.getAttribute('uv')); light.setIndex(indices);
  light.boundingSphere = geometry.boundingSphere;
  return light;
}

/** The ground mesh is a height field cast down onto the final model's surfaces, and a few of the shared places' own
 * parts were taken as ground: under the restaurant it rose up to 9.5 m in dark spikes that showed round and through the
 * building (Kaiser, 2026-12-06), with smaller bumps under the pool house and the courtyard building. A scan of every
 * plot found nothing else. Inside the shared plots the true ground is the lawn, so those vertices go back to it. */
function flatten(geo: THREE.BufferGeometry, polys: [number, number][][], y: number, levelParcel?: [number, number][]) {
  const p = geo.getAttribute('position') as THREE.BufferAttribute; let n = 0;
  const boxes = polys.map((q) => { let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [x, z] of q) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } return [x0, z0, x1, z1]; });
  const inside = (x: number, z: number, q: [number, number][]) => {
    let c = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
      const [xi, zi] = q[i], [xj, zj] = q[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
    } return c;
  };
  for (let i = 0; i < p.count; i++) {
    const vy = p.getY(i); if (vy <= y) continue;
    const x = p.getX(i), z = p.getZ(i);
    if (polys.some((q, k) => { const b = boxes[k]; return (q === levelParcel || vy > y + 0.4) && x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3] && inside(x, z, q); })) { p.setY(i, y); n++; }
  }
  if (n) { p.needsUpdate = true; geo.computeBoundingBox(); geo.computeBoundingSphere(); }
}

/** A curtain hanging 30 m down from the tile's edges that lie on the render box's border. The valley photo meets the box
 * at its own (decimated) height, so from low angles a crack opened along the box and the sky showed through as a bright
 * line (2026-12-06 round 2). The curtain is coloured like the edge (the shader fades the box edge into the valley photo). */
function skirt(geo: THREE.BufferGeometry, box: [number, number, number, number]): THREE.BufferGeometry | null {
  const pos = geo.getAttribute('position'); const uv = geo.getAttribute('uv'); if (!pos) return null;
  const idx = geo.index ? Array.from(geo.index.array as ArrayLike<number>) : [...Array(pos.count).keys()];
  const onB = (i: number) => { const x = pos.getX(i), z = pos.getZ(i);
    return Math.abs(x - box[0]) < 0.3 || Math.abs(x - box[2]) < 0.3 || Math.abs(z - box[1]) < 0.3 || Math.abs(z - box[3]) < 0.3; };
  const key = (x: number, z: number) => `${Math.round(x * 100)},${Math.round(z * 100)}`;
  const cnt = new Map<string, { a: number; b: number; n: number }>();
  for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = idx[t + e], b = idx[t + (e + 1) % 3];
    if (!onB(a) || !onB(b)) continue;
    const ka = key(pos.getX(a), pos.getZ(a)), kb = key(pos.getX(b), pos.getZ(b)); const k = ka < kb ? ka + '|' + kb : kb + '|' + ka;
    const c = cnt.get(k); if (c) c.n++; else cnt.set(k, { a, b, n: 1 });
  }
  const P: number[] = [], U: number[] = [];
  for (const { a, b, n } of cnt.values()) {
    if (n !== 1) continue;
    const ax = pos.getX(a), ay = pos.getY(a), az = pos.getZ(a), bx = pos.getX(b), by = pos.getY(b), bz = pos.getZ(b);
    const ua = uv ? [uv.getX(a), uv.getY(a)] : [0, 0], ub = uv ? [uv.getX(b), uv.getY(b)] : [0, 0];
    P.push(ax, ay, az, bx, by, bz, bx, by - 30, bz, ax, ay, az, bx, by - 30, bz, ax, ay - 30, az);
    U.push(...ua, ...ub, ...ub, ...ua, ...ub, ...ua);
  }
  if (!P.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  return g;
}
