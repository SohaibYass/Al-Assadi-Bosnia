import * as THREE from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { World } from './world';
import { idle, loadPhoto } from './textures';
import { applyPbr } from './pbr';
import { gardenU } from './garden';
import { valleyU, VALLEY_GRADE_GLSL, NOISE_GLSL, CANOPY_GLSL, MEADOW_GLSL, FACILITY_GLSL } from './groundfx';
import { backdropU, BACKDROP_PARS, BACKDROP_GLSL } from './backdrop';

// Everything else that stands on the ground (pool, restaurant, playground, animal courtyard, bridges, river path,
// section furniture) plus the valley beyond the site. One GLB per group, the model's own materials, vertex AO.
const GROUPS = ['pool', 'restaurant', 'playground', 'courtyard', 'bridge', 'riverpath', 's1', 's2', 's3', 'other'];

let poolCut: { c0: number; c1: number; band: number; x0: number; x1: number; zmax: number; keep?: number[] } | undefined;
/** the band of the old pool screen run to hide (roadfences.ts), set before the pool group loads */
export function setPoolCut(c: typeof poolCut) { poolCut = c; }

function tune(m: THREE.Material, hasColor: boolean, g = '') {
  const s = m as THREE.MeshStandardMaterial; const n = (s.name || '').toLowerCase();
  if (/glass|water/.test(n) && !/lamp/.test(n)) {
    s.transparent = true; s.opacity = n.includes('water') ? 0.82 : 0.34; s.depthWrite = false; s.roughness = 0.05; s.vertexColors = false;
    // the restaurant's terrace tables are round glass tops: seen from above they mirrored the sky as pale discs on the
    // paving (preview 2026-12-07). Level faces of its glass draw as dark-stained teak instead; the windows stay glass.
    if (g === 'restaurant') s.onBeforeCompile = (sh) => {
      sh.vertexShader = 'varying float vUpN;\n' + sh.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n  vUpN = normalize(mat3(modelMatrix) * objectNormal).y;');
      sh.fragmentShader = 'varying float vUpN;\n' + sh.fragmentShader.replace('#include <opaque_fragment>',
        'if (abs(vUpN) > 0.8) { outgoingLight = vec3(0.075, 0.045, 0.022) * (0.55 + 0.45 * max(vUpN, 0.0)); diffuseColor.a = 1.0; }\n#include <opaque_fragment>');
    };
  } else s.vertexColors = hasColor;
  // the pool's old screen run (v13 moved it onto the road edge, fences.ts draws it there now): hidden where it stood
  if (g === 'pool' && poolCut && /\bLux\b/.test(s.name || '')) {
    const c = poolCut; const k = c.keep;
    // keep [x0, z0, x1, z1, r]: never hide what stands on the kept SW->NE screen's line
    const keep = k ? `vec2 kA = vec2(${k[0].toFixed(3)}, ${k[1].toFixed(3)}), kD = vec2(${(k[2] - k[0]).toFixed(3)}, ${(k[3] - k[1]).toFixed(3)});
  float kT = clamp(dot(vPcW.xz - kA, kD) / dot(kD, kD), 0.0, 1.0); bool kept = distance(vPcW.xz, kA + kD * kT) < ${k[4].toFixed(3)};` : 'bool kept = false;';
    s.onBeforeCompile = (sh) => {
      sh.vertexShader = 'varying vec3 vPcW;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vPcW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = 'varying vec3 vPcW;\n' + sh.fragmentShader.replace('void main() {', `void main() {
  ${keep}
  if (!kept && vPcW.x > ${c.x0.toFixed(3)} && vPcW.x < ${c.x1.toFixed(3)} && vPcW.z < ${c.zmax.toFixed(3)} && abs(vPcW.z - (${c.c0.toFixed(4)} + ${c.c1.toFixed(6)} * vPcW.x)) < ${c.band.toFixed(3)}) discard;`);
    };
    s.customProgramCacheKey = () => `valora-poolcut-${s.name}`;
  }
  if (s.map) s.map.colorSpace = THREE.SRGBColorSpace;
  // Kaiser ~14:20 (2026-12-07): "the stripes on the bridge road ... remove the stripes, they look ugly". Every road
  // surface of the bridge (deck, blend strips, end pieces) draws plain asphalt: no lane markings from the ID map
  if (g === 'bridge') s.userData.noPaint = true;
  applyPbr(s);   // real timber, stone, roofs, pool tiles, asphalt (pbr.ts)
  s.needsUpdate = true;
}

// fitted 2026-12-06 on the final ground render (photo emission 2.2 under AgX); see site-rehaul/data/valley_grade.json
// the valley is seen at grazing angles (steep slopes, low cameras): without anisotropic filtering its photo smears
// into streaks there (three caps this at what the GPU allows)
const VALLEY_ANISO = 8;
function fitUv(root: THREE.Object3D) {
  // least squares of u and v against (x, z, 1) over the ring's vertices (world space)
  const A = new THREE.Matrix3().set(0, 0, 0, 0, 0, 0, 0, 0, 0); const a = A.elements; const bu = [0, 0, 0], bv = [0, 0, 0];
  const v = new THREE.Vector3(); root.updateMatrixWorld(true);
  root.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh) return;
    const p = m.geometry.getAttribute('position'), uv = m.geometry.getAttribute('uv'); if (!p || !uv) return;
    const step = Math.max(1, Math.floor(p.count / 6000));
    for (let k = 0; k < p.count; k += step) {
      v.fromBufferAttribute(p, k).applyMatrix4(m.matrixWorld); const r = [v.x, v.z, 1]; const u = uv.getX(k), w = uv.getY(k);
      for (let i = 0; i < 3; i++) { bu[i] += r[i] * u; bv[i] += r[i] * w; for (let j = 0; j < 3; j++) a[j * 3 + i] += r[i] * r[j]; }
    }
  });
  const inv = A.clone().invert();
  valleyU.uValU.value.set(...bu as [number, number, number]).applyMatrix3(inv);
  valleyU.uValV.value.set(...bv as [number, number, number]).applyMatrix3(inv);
}

// The photographed valley, shown as it is (unlit, like the ground render). 'near' is the ring next to the estate
// (GEO_NEAR outside the ground box, part of the first view); 'far' is GEO_FAR, from about 1 km out, loaded later.
// box: the sharp ground render in scene coordinates [x0, z0, x1, z1]; the photo is cut away exactly there, so no big
// decimated triangle of the valley can lie over the sharp tiles
// Files: the near ring is geometry (near_terrain_geo.glb) plus its photo apart: near_lo.webp (small) in the first view,
// near_hi.webp swapped in afterwards by upgradeValley. The far valley is far_terrain_slim.glb (its photo inside).
export async function loadValley(loader: GLTFLoader, base: string, which: 'near' | 'far', box?: [number, number, number, number]): Promise<THREE.Object3D> {
  const [gl, photo] = await Promise.all([
    loader.loadAsync(`${base}ground/${which === 'near' ? 'near_terrain_geo' : 'far_terrain_slim'}.glb`),
    which === 'near' ? loadPhoto(`${base}ground/near_lo.webp`, VALLEY_ANISO) : Promise.resolve(null),
  ]);
  gl.scene.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh) return;
    const old = m.material as THREE.MeshStandardMaterial;
    if (photo) { old.map?.dispose(); old.map = photo; }
    if (old.map) { old.map.colorSpace = THREE.SRGBColorSpace; old.map.anisotropy = VALLEY_ANISO; }
    // pushed back a touch so the 36 sharp tiles always win where the ring overlaps their edge
    m.material = new THREE.MeshBasicMaterial({ map: old.map ?? null, color: old.map ? 0xffffff : old.color, toneMapped: false,
      polygonOffset: true, polygonOffsetFactor: which === 'near' ? 2 : 4, polygonOffsetUnits: which === 'near' ? 4 : 8 });
    old.dispose();
        // the measured grade (groundfx.ts) makes the photo outside the box meet the tiles; forest crowns added close up
    (m.material as THREE.MeshBasicMaterial).onBeforeCompile = (sh) => {
      sh.vertexShader = 'varying vec3 vWp;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vWp = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.uniforms.uGardenOn = gardenU.uGardenOn;   // the photo grades start with the lawn detail, on the tiles and here alike
      Object.assign(sh.uniforms, backdropU);        // the section stills instead of the raw valley (backdrop.ts)
      sh.fragmentShader = 'varying vec3 vWp;\nuniform float uGardenOn;\n' + NOISE_GLSL + FACILITY_GLSL + BACKDROP_PARS + sh.fragmentShader;
      // the ring runs 4 m in under the tiles' edge (they win by polygon offset): where the decimated ring and the tiles'
      // edge differ in height, the old 2 cm cut left a crack of sky along the seam (backdrop round 2, a dotted pale line)
      if (box) {
        sh.fragmentShader = sh.fragmentShader.replace('void main() {', `void main() {
  if (vWp.x > ${(box[0] + 4).toFixed(3)} && vWp.x < ${(box[2] - 4).toFixed(3)} && vWp.z > ${(box[1] + 4).toFixed(3)} && vWp.z < ${(box[3] - 4).toFixed(3)}) discard;`);
      }
      sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
  { vec3 c = diffuseColor.rgb; diffuseColor.rgb = ${VALLEY_GRADE_GLSL}; }
  if (uGardenOn > 0.5) {
    vec3 c0 = diffuseColor.rgb;
  ${MEADOW_GLSL}
  ${CANOPY_GLSL}
    diffuseColor.rgb = mix(diffuseColor.rgb, c0, facility(vWp.xz));   // row 29: the facility stays as photographed
  }
  ${BACKDROP_GLSL}`);
    };
    (m.material as THREE.MeshBasicMaterial).customProgramCacheKey = () => `valora-valley-bd-${box ? box.join(',') : ''}`;
    m.receiveShadow = false; m.castShadow = false; m.matrixAutoUpdate = false; m.updateMatrix();
  });
  gl.scene.name = `valley_${which}`;
  if (which === 'near' && photo) { fitUv(gl.scene); valleyU.uVal.value = photo; valleyU.uValOn.value = 1; }
  return gl.scene;
}

/** The near ring's full photo, uploaded before it is swapped in (same sampler settings, so no new shader). */
export async function upgradeValley(valley: THREE.Object3D, base: string, renderer: THREE.WebGLRenderer) {
  const hi = await loadPhoto(`${base}ground/near_hi.webp`, VALLEY_ANISO);
  renderer.initTexture(hi);
  valley.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh) return;
    const mat = m.material as THREE.MeshBasicMaterial; const old = mat.map; mat.map = hi; if (old && old !== hi) old.dispose();
  });
  valleyU.uVal.value = hi;
}

export interface Extras { group: THREE.Group; far: THREE.Object3D | null }

/** The final model's ball trees (v13final2 ball_tree_spots.json, peer 2026-12-07): tree_small_02 at the pool planters,
 * round the restaurant (S02L08) and in the s1-12/13 shared garden, where the GLBs still carry round ball crowns. x, z
 * (three), h: total height in m (the tallest of each tree's parts). main.ts plants them; loadExtraGroup drops the balls. */
export const BALL_TREES: { g: string; x: number; z: number; h: number }[] = [
  { g: 'restaurant', x: 80.36, z: 266.07, h: 5.2 }, { g: 'restaurant', x: 97.47, z: 253.55, h: 5.66 },
  { g: 'restaurant', x: 68.25, z: 249.53, h: 5.09 }, { g: 'restaurant', x: 85.36, z: 237.01, h: 5.59 },
  { g: 'pool', x: 180.57, z: 170.37, h: 2 }, { g: 'pool', x: 170.58, z: 181.02, h: 2 }, { g: 'pool', x: 183.27, z: 172.9, h: 2 },
  { g: 'pool', x: 170.11, z: 175.02, h: 2 }, { g: 'pool', x: 190.31, z: 184.91, h: 2 }, { g: 'pool', x: 188.12, z: 187.24, h: 2 },
  { g: 'courtyard', x: -16.35, z: 124.16, h: 4.41 }, { g: 'courtyard', x: -10.52, z: 141.0, h: 4.6 }, { g: 'courtyard', x: 43.2, z: 174.55, h: 4.63 },
];
/** The shared garden's path border (peer 2026-12-07: "swap the low double-blob shrub ... for a proper plant model from
 * plants, same family as the nearby beds"). others_courtyard.glb carries 20 smooth double-sphere shrubs (Leaves 0/1/2,
 * 1.3 m long, 0.6 m high) in one row along the stone path, (0.0, 130.8) to (42.8, 168.5), every 2.25 / 1.98 m, long
 * axis 0.72 rad. They are hidden (loadExtraGroup) and two of the beds' own flowering perennials (plants.ts 'flower')
 * stand in each one's place, along its axis, each with its own variant, colour and turn. */
export const COURTYARD_BEDS: { kind: 'flower'; v: number; x: number; z: number; h: number; rot: number; tint: number }[] = [];
for (let i = 0; i < 20; i++) for (const s of [-1, 1]) {
  const x = 0.03 + i * 2.2516 + s * 0.34 * Math.cos(0.721), z = 130.81 + i * 1.981 + s * 0.34 * Math.sin(0.721);
  COURTYARD_BEDS.push({ kind: 'flower', v: (i * 2 + (s > 0 ? 1 : 0)) * 7 % 13, x, z, h: 0.62, rot: i * 2.3 + s, tint: (i * 37 + (s > 0 ? 61 : 0)) % 128 });
}

/** take the ball crowns (within 1.6 m of a spot, above -7.6) and their trunks (within 0.3 m) out of a mesh by making
 * those triangles empty; the same materials carry hedges and benches elsewhere, so only these triangles go */
function dropBalls(m: THREE.Mesh, spots: { x: number; z: number }[], trunk: boolean) {
  const g = m.geometry; const p = g.getAttribute('position'); if (!p) return;
  const idx = g.index ? Array.from(g.index.array as ArrayLike<number>) : Array.from({ length: p.count }, (_, i) => i);
  const v = new THREE.Vector3(); const W = m.matrixWorld; let n = 0;
  const r = trunk ? 0.3 : 1.6, y0 = trunk ? -8.0 : -7.6;
  for (let t = 0; t + 2 < idx.length; t += 3) {
    let cx = 0, cy = 0, cz = 0;
    for (let k = 0; k < 3; k++) { v.fromBufferAttribute(p, idx[t + k]).applyMatrix4(W); cx += v.x / 3; cy += v.y / 3; cz += v.z / 3; }
    if (cy > y0 && spots.some((s) => Math.hypot(cx - s.x, cz - s.z) < r)) { idx[t + 1] = idx[t + 2] = idx[t]; n++; }
  }
  if (!n) return;
  m.geometry = g.clone(); m.geometry.setIndex(idx);
}

/** One group's GLB (others_<g>.glb) with its materials tuned; named extras_<g>. */
export async function loadExtraGroup(loader: GLTFLoader, base: string, g: string): Promise<THREE.Object3D> {
  const gl = await loader.loadAsync(`${base}others/others_${g}.glb`);
  const balls = BALL_TREES.filter((b) => b.g === g && g !== 'pool'); if (balls.length) gl.scene.updateMatrixWorld(true);
  gl.scene.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh) return;
    if (balls.length) {
      const names = (Array.isArray(m.material) ? m.material : [m.material]).map((x) => x.name || '');
      if (names.some((x) => /^Leaves \d/.test(x))) dropBalls(m, balls, false);
      else if (names.includes('Warm weathered timber')) dropBalls(m, balls, true);
    }
    const hasColor = !!m.geometry.getAttribute('color');
    (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => tune(x, hasColor, g));
    // v13final2 bridge_join (peer 2026-12-07). The trimmed road pieces and the deck's road paint lie at the ground
    // render's own height (-8.69) and flickered with it: pulled forward so they always win. The file also carries the
    // whole river path (gravel, timber slats, earth bank; x -2..278), which the site never showed in 3D (the ground
    // render has it): its layers are coplanar (gravel patches over flat untextured slats) and a planted tree stands in
    // it, so it stays hidden; the ground render keeps showing the path.
    if (g === 'bridge') (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => {
      const n = x.name || '';
      if (/^(RIVER PATH|S03 Lux thermo timber|TRIAL subtle earth|TRIAL road paint)/.test(n)) m.visible = false;   // road paint: the dashed centre line (Kaiser ~14:20)
      else if (/^(S01 Road\.002|Road surface\.002|TRIAL road paint)/.test(n)) { x.polygonOffset = true; x.polygonOffsetFactor = -2; x.polygonOffsetUnits = -4; }
    });
    // the restaurant (Kaiser 2026-12-07, walk screenshot: "restaurant and parking looks like ass"). In the file: oak
    // furniture legs standing inside both floors with no seats or tops (bare orange sticks across every window), parasols
    // up at the first floor poking out of the facade, and stone planters with their leaves hanging in the air at the
    // first-floor corners. Their triangles go (local model space: the building stands in |x| < 5.3, -10.3 < z < 0.3,
    // ground at y 2.8): oak and parasols inside the building or above 7 m local (the ground terrace's own parasols and
    // furniture stay), planters and leaves above 4.5 (the ones on the ground by the doors stay).
    // v13b run 2 (2026-12-07, keepflat): the export now carries the flat ground pieces round the restaurant too (car park
    // apron + bay lines, gravel side paths and terrace links, the playground link path). The ground render already shows
    // them at the same height, so in 3D they would only flicker against it: hidden (the peer's "hide the 3D apron").
    if (g === 'restaurant' && !Array.isArray(m.material) && /^(S02 Road asphalt|S02L08R bay line|RIVER PATH fine gravel|S03 Trial stone path)/.test(m.material.name || '')) m.visible = false;
    // v13b run 2 (nodens + keepflat): seats, cushions, table tops, place settings, both interior floors and the terrace's
    // limestone paving now come with the model, and the first-floor parasols and planters are gone in the file, so the
    // earlier oak/parasol/planter cuts are gone too (walk proof checks/restaurant_v13b_2026-12-07/r2_nocut). The clay roof
    // underlay hangs out below the eaves at the front corners as red slabs. Without densify it is a few large triangles,
    // so a height cut can't trim it; it lies under the tiles everywhere else, so it is hidden whole.
    if (g === 'restaurant' && !Array.isArray(m.material) && /^Clay roof underlay/.test(m.material.name || '')) m.visible = false;
    // the 'Foundation plinth' (peer 2026-12-07: "grey stepped line at the restaurant's wall base"): a 10 x 10 m stone slab
    // right under the walls whose top follows the terrain at 2.78-2.905 m local, i.e. within a few cm of the lawn (2.87),
    // so the uneven web ground cut through it in zigzag bits. The walls already start at 2.78, below the lawn, so it is
    // dropped: its triangles are the stone-coping ones lying wholly below 3.0 m inside the wall footprint (the terrace
    // paving tops sit at 3.06, the sills and copings higher still).
    if (g === 'restaurant' && !Array.isArray(m.material) && /^Warm limestone copings/.test(m.material.name || '') && m.geometry.index) {
      const pos = m.geometry.getAttribute('position'), a = m.geometry.index.array; const keep: number[] = [];
      for (let t = 0; t < a.length; t += 3) {
        let low = true, inFoot = true;
        for (let k = 0; k < 3; k++) { const i = a[t + k]; if (pos.getY(i) >= 3.0) low = false; if (Math.abs(pos.getX(i)) > 5.05 || pos.getZ(i) < -10.05 || pos.getZ(i) > 0.05) inFoot = false; }
        if (!(low && inFoot)) keep.push(a[t], a[t + 1], a[t + 2]);
      }
      if (keep.length < a.length) m.geometry.setIndex(keep);
    }
    // the pool deck's 16 'S02POOL Track 00-07(.001)' (brushed stainless, 23 m, four with 60 cm spikes: Kaiser's "pool lines
    // on each side"); hidden in v13b too (2026-12-07). Their material is theirs alone
    if (g === 'pool' && !Array.isArray(m.material) && /^Brushed stainless tracks/.test(m.material.name || '')) m.visible = false;
    // the shared garden's double-blob path shrubs give way to flowering perennials (COURTYARD_BEDS); its ball crowns
    // are already empty (dropBalls), so every leaf triangle left in the file is one of those shrubs
    if (g === 'courtyard' && (Array.isArray(m.material) ? m.material : [m.material]).some((x) => /^Leaves \d/.test(x.name || ''))) m.visible = false;
    // the pool's olive ball crowns give way to tree_small_02 (main.ts POOL_TREES, plants.ts)
    if (g === 'pool' && (Array.isArray(m.material) ? m.material : [m.material]).some((x) => /olive (foliage|trunk)/i.test(x.name || ''))) m.visible = false;
    m.castShadow = true; m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix();
  });
  // the restaurant's first-floor ceiling ("Non-walkable first floor ceiling") is not in the GLB: through the first-floor
  // windows the roof's underlay showed as maroon panels (rest3, 2026-12-07). An off-white ceiling at the eaves (local)
  if (g === 'restaurant') {
    let host: THREE.Object3D | null = null;
    gl.scene.traverse((o) => { const m = o as THREE.Mesh; if (!host && m.isMesh && !Array.isArray(m.material) && /restaurant frames/i.test(m.material.name || '')) host = m.parent; });
    if (host) {
      const c = new THREE.Mesh(new THREE.PlaneGeometry(9.7, 9.6).rotateX(Math.PI / 2),
        new THREE.MeshStandardMaterial({ name: 'Restaurant first floor ceiling', color: 0xe6dfd2, roughness: 0.92, side: THREE.DoubleSide }));
      c.position.set(0, 9.75, -5.0); c.matrixAutoUpdate = false; c.updateMatrix(); (host as THREE.Object3D).add(c);
    }
  }
  if (g === 'pool') poolPlanters(gl.scene);
  if (g === 'courtyard') courtyardBoxes(gl.scene);
  gl.scene.name = `extras_${g}`;
  return gl.scene;
}

/** The pool's six olive planters (peer 2026-12-07, queued after Kaiser's three items: "a real material ... no flat
 * beige"). In the file they are ~1 m teak cubes in the same material as the loungers and the deck, so the teak photo
 * drew them as flat pale boxes. Their triangles (within 0.75 m of a BALL_TREES pool spot, lowest 0.9 m) move to their
 * own two meshes: dark thermo-timber sides with long grain (pbr.ts 'planter thermo timber') and an earth top (the
 * upward faces in the top 6 cm, 'planter earth'). The loungers and deck keep the teak. In the file four of the boxes
 * hang 0.3-0.8 m above the ground (the trunk showed under them like a sign on a post) and two sit 0.4 m into it: each
 * box is moved so its foot is 3 cm under the ground render (PLANTER_GROUND: the ground's height at each spot, measured
 * from the baked tiles, ground.heightAt, 2026-12-07), where its tree (main.ts) already stands. */
const PLANTER_GROUND = [-8.47, -8.46, -8.66, -8.5, -8.69, -8.69];   // BALL_TREES pool spots, in order
const PLANTER_R = [0.75, 0.75, 1.0, 0.75, 0.75, 0.75];   // box reach: the third box is larger and turned (1.45 m across); 0.75-1.0 m from the fourth are lounger feet
function poolPlanters(root: THREE.Object3D) {
  const spots = BALL_TREES.filter((b) => b.g === 'pool'); root.updateMatrixWorld(true);
  let teak: THREE.Mesh | null = null;
  root.traverse((o) => { const m = o as THREE.Mesh; if (!teak && m.isMesh && !Array.isArray(m.material) && /^S02 Pool teak/.test(m.material.name || '')) teak = m; });
  if (!teak) return; const m = teak as THREE.Mesh; const g = m.geometry; const p = g.getAttribute('position'); if (!p || !g.index) return;
  const a = g.index.array; const W = m.matrixWorld; const v = new THREE.Vector3(); const q = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const box = spots.map(() => ({ y0: Infinity, y1: -Infinity })); const which: number[] = [];   // per triangle: its planter or -1
  for (let t = 0; t < a.length; t += 3) {
    let cx = 0, cz = 0;
    for (let k = 0; k < 3; k++) { v.fromBufferAttribute(p, a[t + k]).applyMatrix4(W); cx += v.x / 3; cz += v.z / 3; }
    which.push(spots.findIndex((s, i) => Math.hypot(cx - s.x, cz - s.z) < PLANTER_R[i]));
  }
  for (let t = 0; t < a.length; t += 3) { const i = which[t / 3]; if (i < 0) continue;
    for (let k = 0; k < 3; k++) { v.fromBufferAttribute(p, a[t + k]).applyMatrix4(W); box[i].y0 = Math.min(box[i].y0, v.y); } }
  const keep: number[] = [], side: number[] = [], top: number[] = [];
  for (let t = 0; t < a.length; t += 3) {
    let i = which[t / 3];
    if (i >= 0) { let hi = -Infinity; for (let k = 0; k < 3; k++) { v.fromBufferAttribute(p, a[t + k]).applyMatrix4(W); hi = Math.max(hi, v.y); } if (hi > box[i].y0 + 0.9) i = -1; }
    if (i < 0) { keep.push(a[t], a[t + 1], a[t + 2]); continue; }
    for (let k = 0; k < 3; k++) { q[k].fromBufferAttribute(p, a[t + k]).applyMatrix4(W); box[i].y1 = Math.max(box[i].y1, q[k].y); }
    side.push(a[t], a[t + 1], a[t + 2]);
  }
  if (!side.length) return;
  // the earth: upward faces at the top of each box (the box tops in the file are flat, one level per box)
  const side2: number[] = []; const n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  for (let t = 0; t < side.length; t += 3) {
    for (let k = 0; k < 3; k++) q[k].fromBufferAttribute(p, side[t + k]).applyMatrix4(W);
    n.crossVectors(e1.subVectors(q[1], q[0]), e2.subVectors(q[2], q[0])).normalize();
    const cx = (q[0].x + q[1].x + q[2].x) / 3, cz = (q[0].z + q[1].z + q[2].z) / 3, cy = (q[0].y + q[1].y + q[2].y) / 3;
    const i = spots.findIndex((s, i) => Math.hypot(cx - s.x, cz - s.z) < PLANTER_R[i]);
    if (Math.abs(n.y) > 0.9 && i >= 0 && cy > box[i].y1 - 0.06) top.push(side[t], side[t + 1], side[t + 2]); else side2.push(side[t], side[t + 1], side[t + 2]);
  }
  // the boxes' own vertices, moved so each foot meets the ground (they are separate boxes: no vertex is shared with the
  // loungers, and the parts get their own copy of the positions)
  const pos2 = (p as THREE.BufferAttribute).clone(); const inv = W.clone().invert(); const moved = new Set<number>();
  for (const t of [...side2, ...top]) {
    if (moved.has(t)) continue; moved.add(t);
    v.fromBufferAttribute(p, t).applyMatrix4(W); const i = spots.findIndex((s) => Math.hypot(v.x - s.x, v.z - s.z) < 1.0); if (i < 0) continue;
    v.y += PLANTER_GROUND[i] - 0.03 - box[i].y0; v.applyMatrix4(inv); pos2.setXYZ(t, v.x, v.y, v.z);
  }
  const part = (idx: number[], mat: THREE.MeshStandardMaterial) => {
    const pg = new THREE.BufferGeometry(); for (const [k, at] of Object.entries(g.attributes)) pg.setAttribute(k, k === 'position' ? pos2 : at); pg.setIndex(idx);
    pg.computeBoundingBox(); pg.computeBoundingSphere();
    const pm = new THREE.Mesh(pg, mat); pm.name = `${m.name}_${mat.name}`; pm.matrix.copy(m.matrix); pm.matrixAutoUpdate = false;
    pm.castShadow = true; pm.receiveShadow = true; m.parent?.add(pm);
  };
  const timber = new THREE.MeshStandardMaterial({ name: 'Pool planter thermo timber', color: 0x5b4231, roughness: 0.78, metalness: 0 });
  const earth = new THREE.MeshStandardMaterial({ name: 'Pool planter earth', color: 0x3a2e24, roughness: 0.97, metalness: 0 });
  tune(timber, false, 'pool'); tune(earth, false, 'pool');
  const g2 = g.clone(); g2.setIndex(keep); m.geometry = g2;
  part(side2, timber); if (top.length) part(top, earth);
}

/** The courtyard's flat "Dark metal" boxes (the top session's review of the planter/shrub proof, 2026-12-07). In the file
 * the one 'Dark metal' mesh also carries the sheds' roofs and gates. Two kinds of plain box drew as untextured pale
 * blue (the sky in a smooth dark top):
 * - ten 0.45 m blocks in pairs along the old shrub bed (on its axis, under the hidden blob shrubs): strays now that the
 *   bed is flowers, one read as a post on the path. Dropped.
 * - two 1 x 1.8 m boxes 0.65 m tall standing in the arena by its fence: the animals' troughs. Their own mesh in weathered
 *   thermo timber with grain (pbr.ts 'trough thermo timber'), closed like the file's box. */
const TROUGHS: [number, number][] = [[41.2, 170.0], [21.35, 168.7]];
function courtyardBoxes(root: THREE.Object3D) {
  root.updateMatrixWorld(true); let dm: THREE.Mesh | null = null;
  root.traverse((o) => { const m = o as THREE.Mesh; if (!dm && m.isMesh && !Array.isArray(m.material) && /^Dark metal/.test(m.material.name || '')) dm = m; });
  if (!dm) return; const m = dm as THREE.Mesh; const g = m.geometry; const p = g.getAttribute('position'); if (!p || !g.index) return;
  const a = g.index.array; const W = m.matrixWorld; const v = new THREE.Vector3();
  const LX = 2.2516, LZ = 1.981, L2 = LX * LX + LZ * LZ;   // the bed's axis (COURTYARD_BEDS)
  const keep: number[] = [], trough: number[] = []; let dropped = 0;
  for (let t = 0; t < a.length; t += 3) {
    let cx = 0, cy = 0, cz = 0;
    for (let k = 0; k < 3; k++) { v.fromBufferAttribute(p, a[t + k]).applyMatrix4(W); cx += v.x / 3; cy += v.y / 3; cz += v.z / 3; }
    const s = ((cx - 0.03) * LX + (cz - 130.81) * LZ) / L2;
    const d = Math.hypot(cx - (0.03 + s * LX), cz - (130.81 + s * LZ));
    if (cy < -8.0 && d < 0.4 && s > 0 && s < 20) { dropped++; continue; }
    if (cy < -7.9 && TROUGHS.some(([x, z]) => Math.hypot(cx - x, cz - z) < 1.6)) { trough.push(a[t], a[t + 1], a[t + 2]); continue; }
    keep.push(a[t], a[t + 1], a[t + 2]);
  }
  if (!dropped && !trough.length) return;
  if (trough.length) {
    // timber all round (a water top tried 2026-12-07 read as a blue or black lid on a closed box)
    const pg = new THREE.BufferGeometry(); for (const [k, at] of Object.entries(g.attributes)) pg.setAttribute(k, at); pg.setIndex(trough);
    pg.computeBoundingBox(); pg.computeBoundingSphere();
    const mat = new THREE.MeshStandardMaterial({ name: 'Courtyard trough thermo timber', color: 0x5b4231, roughness: 0.8, metalness: 0 }); tune(mat, false, 'courtyard');
    const pm = new THREE.Mesh(pg, mat); pm.name = `${m.name}_trough`; pm.matrix.copy(m.matrix); pm.matrixAutoUpdate = false;
    pm.castShadow = true; pm.receiveShadow = true; m.parent?.add(pm);
  }
  const g2 = g.clone(); g2.setIndex(keep); m.geometry = g2;
}

/** skip: groups already loaded elsewhere (the bridge comes with the first view, main.ts) */
export async function createExtras(loader: GLTFLoader, base: string, world: World, box?: [number, number, number, number], skip: string[] = [], nextBatch = idle): Promise<Extras> {
  const group = new THREE.Group(); group.name = 'extras';
  const list: string[] = await fetch(`${base}others/index.json`).then((r) => (r.ok ? r.json() : GROUPS)).catch(() => GROUPS);
  for (const g of list.filter(g => !skip.includes(g))) {
    await nextBatch();
    try { group.add(await loadExtraGroup(loader, base, g)); } catch { /* a missing group is not fatal */ }
  }
  // row 64: no far valley any more (far_terrain_slim.glb): past the estate edge the shell wears the stills (shell.ts)
  void box;
  world.requestRender();
  return { group, far: null };
}

// A coarse "highest ground" grid of a terrain (max height per cell), so the map camera can be kept above the hills
// without ray casts. Built once from the vertices; lookups are O(1).
export function heightGrid(obj: THREE.Object3D, cell = 20): (x: number, z: number) => number | null {
  const m = new Map<number, number>(); const v = new THREE.Vector3();
  const key = (i: number, j: number) => i * 100003 + j;
  obj.updateMatrixWorld(true);
  obj.traverse((o) => {
    const me = o as THREE.Mesh; if (!me.isMesh) return;
    const p = me.geometry.getAttribute('position');
    for (let k = 0; k < p.count; k++) {
      v.fromBufferAttribute(p, k).applyMatrix4(me.matrixWorld);
      const id = key(Math.floor(v.x / cell), Math.floor(v.z / cell)); const h = m.get(id);
      if (h === undefined || v.y > h) m.set(id, v.y);
    }
  });
  return (x, z) => {
    const i = Math.floor(x / cell), j = Math.floor(z / cell); let best: number | null = null;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const h = m.get(key(i + a, j + b)); if (h !== undefined && (best === null || h > best)) best = h; }
    return best;
  };
}
