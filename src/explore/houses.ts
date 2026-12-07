import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Estate, Plot } from './estate';
import { applyPbr } from './pbr';
import { finishPlot02AMaterial, loadPlotReflection, pilotId } from './plot02A';
import { addHoverDim } from './garden';

// Each house type is stored once and repeated with instancing. Two levels of detail swap by distance.
interface TypeMeshes { lod0: THREE.InstancedMesh[]; lod1: THREE.InstancedMesh[]; ghost: THREE.InstancedMesh[]; plots: Plot[]; mats: THREE.Matrix4[] }

let LOD_NEAR = 95;   // metres: inside this the full model is used
let LOD_HYST = 12;
/** row 62 (phones): on foot the near houses were 2.5 M triangles a frame at 95 m; a phone shows the full model
 *  within 45 m (a house at 45-95 m is 60-120 px wide on a 412 px screen: the light model reads the same) */
export function setHouseDetailNear(m: number) { LOD_NEAR = m; LOD_HYST = Math.max(6, m * 0.13); }

function tuneMaterial(m: THREE.Material, hasPilot: boolean) {
  const s = m as THREE.MeshStandardMaterial;
  const n = (s.name || '').toLowerCase();
  if (n.includes('glass') && !n.includes('lamp') && !n.includes('glowing')) {
    // real glazing reads dark and reflective from outside (as in the Cycles render), with the room only faintly seen
    s.transparent = true; s.opacity = 0.5; s.roughness = 0.05; s.metalness = 0.0; s.depthWrite = false;
    s.color = new THREE.Color('#141c21'); s.envMapIntensity = 1.1; s.vertexColors = false;
    const ph = s as THREE.MeshPhysicalMaterial; if (ph.isMeshPhysicalMaterial) { ph.transmission = 0; ph.ior = 1.5; ph.specularIntensity = 1; }
  } else if (n.includes('lamp') || n.includes('glowing')) {
    s.emissive = new THREE.Color('#ffbe73'); s.emissiveIntensity = 0.6; s.vertexColors = false;
  } else {
    s.vertexColors = true;    // baked AO lives in the vertex colours
    s.envMapIntensity = 0.8;
  }
  if (s.map) { s.map.anisotropy = 8; s.map.colorSpace = THREE.SRGBColorSpace; }
  applyPbr(s);   // real roof, stone, plaster and timber (pbr.ts); the house's own photos stay where it has them
  if (hasPilot) finishPlot02AMaterial(s);
  addHoverDim(s);   // the section hover dims the other sections' houses too (garden.ts)
  s.needsUpdate = true;
}

async function loadType(loader: GLTFLoader, url: string, hasPilot: boolean): Promise<THREE.Mesh[]> {
  const g = await loader.loadAsync(url);
  const meshes: THREE.Mesh[] = [];
  g.scene.updateMatrixWorld(true);
  g.scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      // bake the node transform into the geometry so instances only carry the plot transform
      const geo = m.geometry.clone(); geo.applyMatrix4(m.matrixWorld);
      const mesh = new THREE.Mesh(geo, m.material);
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach(mat => tuneMaterial(mat, hasPilot));
      meshes.push(mesh);
    }
  });
  return meshes;
}

export interface Houses {
  group: THREE.Group;
  update: (camPos: THREE.Vector3) => boolean;
  setHighlight: (ids: Set<string> | null) => void;
  pickTargets: THREE.Object3D[];
  plotForInstance: (mesh: THREE.InstancedMesh, id: number) => Plot | undefined;
  footprint: (p: Plot) => [number, number][];
  loadDetail: (type: string) => Promise<void>;
}

export async function createHouses(estate: Estate, loader: GLTFLoader, base: string, prepareDetail: (group: THREE.Group) => Promise<void>, onDetailReady: () => void, onProgress?: (f: number) => void): Promise<Houses> {
  const group = new THREE.Group(); group.name = 'houses';
  const byType = new Map<string, TypeMeshes>();
  const ghostMat = new THREE.MeshStandardMaterial({ color: '#efe9dc', roughness: 0.9, transparent: true, opacity: 0.38, depthWrite: false, name: 'ghost' });
  const types = ['v003', 'v001', 'plan336'];
  let reflectionRequested = false;
  const pilotType = estate.plots.find(plot => plot.id === pilotId)?.type;
  let done = 0;
  // first view: the light LOD1 houses only; full detail streams in only near the camera or when entering a house plot
  await Promise.all(types.map(async (t) => {
    const plots = estate.plots.filter((p) => p.kind === 'house' && p.type === t);
    const m1 = await loadType(loader, `${base}house_${t}_lod1.glb`, t === pilotType);
    done++; onProgress?.(done / types.length);
    const mats = plots.map((p) => {
      const h = p.house!;
      return new THREE.Matrix4().compose(new THREE.Vector3(...h.pos), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), h.rotY), new THREE.Vector3(1, 1, 1));
    });
    // houses that do not match a filter are drawn as pale stone ghosts, not hidden
    const ghost = m1.map((src) => {
      const im = new THREE.InstancedMesh(src.geometry, ghostMat, plots.length);
      im.count = 0; im.frustumCulled = false; im.castShadow = false; im.receiveShadow = false; im.renderOrder = 2;
      im.userData = { type: t, lod: 'ghost' }; group.add(im); return im;
    });
    byType.set(t, { lod0: [], lod1: mk(t, plots.length, m1, 1), ghost, plots, mats });
  }));
  function mk(t: string, n: number, src: THREE.Mesh[], lod: number, parent = group) {
    return src.map((s) => {
      const im = new THREE.InstancedMesh(s.geometry, s.material, n);
      im.castShadow = true; im.receiveShadow = true; im.count = 0; im.name = `house_${t}_lod${lod}`;
      im.frustumCulled = false; im.userData = { type: t, lod };
      parent.add(im); return im;
    });
  }

  const nearSet = new Map<string, boolean>(); // plot id -> currently lod0
  const lastCam = new THREE.Vector3(Infinity, 0, 0);
  const loading = new Map<string, Promise<void>>();
  const retryAfter = new Map<string, number>();
  function loadDetail(type: string): Promise<void> {
    const tm = byType.get(type);
    if (!tm || tm.lod0.length) return Promise.resolve();
    const pending = loading.get(type);
    if (pending) return pending;
    const job = loadType(loader, `${base}house_${type}.glb`, type === pilotType).then(async meshes => {
      const prepared = new THREE.Group();
      const batch = mk(type, tm.plots.length, meshes, 0, prepared);
      await prepareDetail(prepared);
      group.add(...batch);
      tm.lod0 = batch;
      lastCam.set(Infinity, 0, 0);
      onDetailReady();
    }).catch(error => {
      retryAfter.set(type, performance.now() + 30000);
      throw error;
    }).finally(() => loading.delete(type));
    loading.set(type, job);
    return job;
  }
  const tmp = new THREE.Vector3();
  let highlight: Set<string> | null = null;
  const order = new Map<THREE.InstancedMesh, Plot[]>();

  function rebuild(cam: THREE.Vector3) {
    for (const [type, tm] of byType) {
      const near: number[] = [], far: number[] = [], ghosts: number[] = [];
      tm.plots.forEach((p, i) => {
        tmp.set(p.house!.pos[0], p.house!.pos[1], p.house!.pos[2]);
        const d = tmp.distanceTo(cam);
        const was = nearSet.get(p.id) ?? false;
        const isNear = was ? d < LOD_NEAR + LOD_HYST : d < LOD_NEAR;
        nearSet.set(p.id, isNear);
        if (highlight && !highlight.has(p.id)) { ghosts.push(i); return; }
        if (isNear && p.id === pilotId && !reflectionRequested) {
          reflectionRequested = true;
          void loadPlotReflection(new URL('../site/pano/plot02a_glazing.webp', base).href)
            .then(onDetailReady).catch(error => console.warn('Plot 02A window reflection', error));
        }
        (isNear ? near : far).push(i);
      });
      const fill = (list: THREE.InstancedMesh[], idx: number[]) => {
        if (!list.length) return;
        const previous = order.get(list[0]);
        if (previous?.length === idx.length && idx.every((i, k) => tm.plots[i] === previous[k])) return;
        const plots = idx.map(i => tm.plots[i]);
        for (const im of list) {
          im.visible = idx.length > 0;
          idx.forEach((i, k) => im.setMatrixAt(k, tm.mats[i]));
          im.count = idx.length; im.instanceMatrix.needsUpdate = true;
          im.computeBoundingSphere();
          order.set(im, plots);
        }
      };
      if (!tm.lod0.length && near.length) {
        if (!loading.has(type) && performance.now() >= (retryAfter.get(type) ?? 0)) {
          void loadDetail(type).catch(error => console.warn('House detail', type, error));
        }
        far.push(...near); near.length = 0;
      }
      fill(tm.lod0, near); fill(tm.lod1, far); fill(tm.ghost, ghosts);
    }
  }
  return {
    group,
    pickTargets: [group],
    footprint(p: Plot) {
      // world-space corners of the house footprint (three xz) for walk collision and highlights
      const fp = estate.types[p.type!]?.footprint ?? [-6, -6, 6, 6];
      const h = p.house!; const c = Math.cos(h.rotY), s = Math.sin(h.rotY);
      return [[fp[0], fp[1]], [fp[2], fp[1]], [fp[2], fp[3]], [fp[0], fp[3]]].map(([x, z]) => [h.pos[0] + c * x + s * z, h.pos[2] - s * x + c * z] as [number, number]);
    },
    update(cam) {
      if (cam.distanceToSquared(lastCam) < 4) return false;
      lastCam.copy(cam); rebuild(cam); return true;
    },
    setHighlight(ids) { highlight = ids; lastCam.set(Infinity, 0, 0); },
    loadDetail,
    plotForInstance(mesh, id) { return order.get(mesh)?.[id]; },
  };
}
