import { playGardenShrubs, playGardenTrees } from './playGarden';
import { createFlowerBeds } from './flowerBeds';
import { section1Trees } from './section1Trees';
import { section2Trees } from './section2Trees';
import { section3Trees } from './section3Trees';
import * as THREE from 'three';
import type { Estate, Plot, V2 } from './estate';
import type { World } from './world';
import { idle, loadPhoto } from './textures';
import { gardenU } from './garden';
import { pbrU } from './pbr';
import { cutU, CUT_GLSL } from './walkcut';

// Gardens and trees (2026-12-06, Kaiser: "add the best real looking gardens and trees ... I want colors, I want art, I
// want everything to look beautiful about every single sector every single plot every single house").
// Where: web/public/data/plants.bin, baked from plantplan.ts by tools/plants_plan.mjs (17,000 plants: hedges inside the
// side and back fences, beds by the front path and fence, pots by the door, a specimen tree in each back garden, street
// trees, the riverbank and the estate edge, deep borders in the shared gardens).
// What: CC0 Poly Haven models (assets_src/polyhaven, HANDOVER.md), rendered on the PC as side and top pictures
// (tools/plant_impostors.py, plant_atlas.mjs). Each plant is three crossed side cards and one top card, all of one kind
// and variant in one instanced draw. Unlit like the ground (both are Blender renders), cut out at the leaf edge.
//   - flowers take a colour from a short palette per plant (lavender, rose, hydrangea blue and pink, white), petals only
//   - no wind: the plants stand still (Kaiser 2026-12-07 ~14:05, performance)
//   - small plants fade in as the camera comes closer (the leaf edges grow in, nothing pops); trees always show
//   - the hover light of sections and plots (garden.ts) applies to the plants too
//   - a soft shadow under each tree, cast away from the sun
export interface Plants { group: THREE.Group; update: (cam: THREE.Vector3, t: number) => void }

const KINDS = ['hedge', 'flower', 'grass', 'pot', 'tree', 'conifer', 'shrub'] as const;
type K = (typeof KINDS)[number];
interface Cell { side_span: number; foot: number; height: number; top_span: number; width: number }
interface Meta { cells: Record<K, number>; kinds: Record<K, Cell[]> }
// size on the ground (m): height, and the width the crown is drawn at (null: as the model, scaled with the height)
const SIZE: Record<K, { h: number; w: number | null; topAt: number; sway: number; fade: [number, number] | null }> = {
  tree: { h: 7.6, w: null, topAt: 0.66, sway: 0.16, fade: null },
  conifer: { h: 10.5, w: null, topAt: 0.55, sway: 0.1, fade: null },
  hedge: { h: 1.3, w: 1.2, topAt: 0.86, sway: 0.012, fade: [330, 520] },
  shrub: { h: 1.5, w: 1.5, topAt: 0.8, sway: 0.03, fade: [260, 420] },
  flower: { h: 0.55, w: 1.05, topAt: 0.8, sway: 0.035, fade: [150, 260] },
  grass: { h: 0.9, w: 1.0, topAt: 0.75, sway: 0.08, fade: [170, 280] },
  pot: { h: 1.0, w: null, topAt: 0.75, sway: 0.02, fade: [130, 220] },
};
const CX = 24, CZ = 187;   // tools/plants_plan.mjs

const plantU = { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uReduce: { value: 0 }, uPSun: pbrU.uPSun };

// 2026-12-06: hedges are clipped box hedges, not loose shrubs (as cards the clump's stems read as pale reeds along every
// fence). One block per plant, set along its fence edge (plantplan.ts gives the edge's direction), overlapping its
// neighbours into one continuous hedge; every face wears the dense middle of the clump's top view (leaves seen face on,
// as a clipped hedge shows them), a slightly narrower top, the sun side lighter (the material is unlit).
function hedgeBox(n: number, col: number): THREE.BufferGeometry {
  const L = 0.62, W = 0.42, Wt = 0.37, H = 1.22;   // half length, half width at the foot and at the top, height (m)
  const u0 = col / n, du = 1 / n;
  // the hedge atlas is all one seamless, fully opaque leaf tile (out/plants_hedge1k/hedge_leaf_tile.png,
  // the dense middle of shrub_04's 1k top view at true scale: one tile = 1.24 m, a box's length), so neighbouring
  // boxes run on without a join; the ends (0.84 m) and the top (0.74 m deep) take their share of it
  const win = (f: number) => f < 2 ? [u0, u0 + du, 0.5, 1.0] : f < 4 ? [u0, u0 + du * 0.68, 0.5, 1.0] : [u0, u0 + du, 0.5, 0.5 + 0.5 * 0.6];
  const pos: number[] = [], uv: number[] = [], nor: number[] = [], hr: number[] = [], idx: number[] = [];
  const quad = (p: number[][], f: number, h: number[]) => {
    const b = pos.length / 3; p.forEach((v) => pos.push(...v));
    const [ua, ub, va, vb] = win(f); uv.push(ua, vb, ub, vb, ub, va, ua, va);
    const e1 = p[1].map((v, i) => v - p[0][i]), e2 = p[3].map((v, i) => v - p[0][i]);
    const nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
    const nl = Math.hypot(nx, ny, nz) || 1; for (let i = 0; i < 4; i++) nor.push(nx / nl, ny / nl, nz / nl);
    hr.push(...h); idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  const f0 = [[-L, 0, W], [L, 0, W], [L, 0, -W], [-L, 0, -W]], t0 = [[-L, H, Wt], [L, H, Wt], [L, H, -Wt], [-L, H, -Wt]];
  quad([f0[0], f0[1], t0[1], t0[0]], 0, [0, 0, 1, 1]);   // the two long sides
  quad([f0[2], f0[3], t0[3], t0[2]], 1, [0, 0, 1, 1]);
  quad([f0[1], f0[2], t0[2], t0[1]], 2, [0, 0, 1, 1]);   // the ends (hidden inside a row, seen at its ends and gates)
  quad([f0[3], f0[0], t0[0], t0[3]], 3, [0, 0, 1, 1]);
  quad([t0[0], t0[1], t0[2], t0[3]], 4, [1, 1, 1, 1]);   // the clipped top
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aH', new THREE.Float32BufferAttribute(hr, 1));
  g.setIndex(idx); return g;
}

function cards(c: Cell, n: number, col: number, k: K): THREE.BufferGeometry {
  if (k === 'hedge') return hedgeBox(n, col);
  // unit plant: three vertical cards 60 degrees apart, then the top card; uv into the kind's atlas (flipY false: v=0 is
  // the top row = side views, v=0.5..1 the top views)
  const S = SIZE[k]; const scale = S.h / c.height;
  const sw = S.w ? S.w / (c.width * scale) : 1;            // widen or narrow the crown, keep the height
  const span = c.side_span * scale, foot = c.foot * scale, top = c.top_span * scale * sw;
  const u0 = col / n, u1 = (col + 1) / n;
  const pos: number[] = [], uv: number[] = [], hr: number[] = [], idx: number[] = [];
  const quad = (p: number[][], t: number[][], h: number[]) => {
    const b = pos.length / 3; p.forEach((v) => pos.push(...v)); t.forEach((v) => uv.push(...v)); hr.push(...h);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  const half = (span * sw) / 2, y0 = -foot, y1 = span - foot;
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI) / 3, cx = Math.cos(a) * half, cz = Math.sin(a) * half;
    quad([[-cx, y0, -cz], [cx, y0, cz], [cx, y1, cz], [-cx, y1, -cz]], [[u0, 0.5], [u1, 0.5], [u1, 0], [u0, 0]], [0, 0, 1, 1]);
  }
  const ty = S.h * S.topAt, th = top / 2;
  quad([[-th, ty, th], [th, ty, th], [th, ty, -th], [-th, ty, -th]], [[u0, 1], [u1, 1], [u1, 0.5], [u0, 0.5]], [S.topAt, S.topAt, S.topAt, S.topAt]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aH', new THREE.Float32BufferAttribute(hr.map((v) => v * (k === 'tree' || k === 'conifer' ? 1 : 1)), 1));
  g.setIndex(idx); return g;
}

function material(map: THREE.Texture, k: K): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ map, toneMapped: false, alphaTest: 0.5, side: k === 'hedge' ? THREE.FrontSide : THREE.DoubleSide });
  const S = SIZE[k];
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, plantU, gardenU, cutU);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        ${CUT_GLSL}
        attribute float aH; attribute vec2 aTint;
        uniform float uTime, uReduce; uniform vec3 uCam;
        uniform sampler2D uGarden, uSec; uniform float uGardenOn; uniform vec4 uGBox, uPlotBox; uniform vec3 uSecHover; uniform vec2 uPlotHover;
        varying float vH, vFade, vOther, vHs, vPh; varying vec2 vTint; varying vec3 vNw;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        // no wind (Kaiser ~14:05, 2026-12-07: "the trees don't have to move ... they can stand still")
        vH = aH; vTint = aTint; vNw = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
        float d = distance(uCam, ip);
        vFade = ${S.fade ? `1.0 - smoothstep(${S.fade[0].toFixed(1)}, ${S.fade[1].toFixed(1)}, d)` : '1.0'};
        if (uCutOn > 0.5 && cutD(ip.xz) > uCutM) vFade = 0.0;   // row 64: on foot, nothing past the estate edge (walkcut.ts)
        vOther = 0.0; vHs = 0.0; vPh = 0.0;
        if (uGardenOn > 0.5) {
          vec2 gu = (ip.xz - uGBox.xy) / (uGBox.zw - uGBox.xy);
          float gr = textureLod(uGarden, gu, 0.0).r;
          vec3 sm = textureLod(uSec, gu, 0.0).rgb; float hs = dot(sm, uSecHover);
          float anyH = max(max(uSecHover.x, uSecHover.y), uSecHover.z);
          float est = smoothstep(0.05, 0.12, gr);
          vOther = anyH * (1.0 - clamp(hs / max(anyH, 1e-3), 0.0, 1.0)) * est; vHs = hs;
          float inBox = step(uPlotBox.x, ip.x) * step(ip.x, uPlotBox.z) * step(uPlotBox.y, ip.z) * step(ip.z, uPlotBox.w);
          vPh = (1.0 - step(0.5, abs(gr * 255.0 - uPlotHover.x))) * inBox * uPlotHover.y;
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uPSun; varying float vH, vFade, vOther, vHs, vPh; varying vec2 vTint; varying vec3 vNw;`)
      .replace('#include <alphatest_fragment>', `
        // grow in with distance: the leaf edges first, the whole plant last (never a pop)
        if (diffuseColor.a < mix(1.02, alphaTest, vFade)) discard;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 c = diffuseColor.rgb; float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          ${k === 'flower' ? `
          // the flowers are real (gazania, periwinkle, celandine: their own orange, blue and gold); half the plants keep that,
          // the other half take lavender, rose or cream on the petals (not green, some colour or near white), leaves as the model
          float green = c.g - max(c.r, c.b); float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
          float petal = smoothstep(0.01, -0.05, green) * max(smoothstep(0.08, 0.2, sat), smoothstep(0.45, 0.6, l));
          int pi = int(floor(vTint.x * 5.99));
          if (pi >= 3) {
            vec3 pal = pi == 3 ? vec3(0.50, 0.40, 0.72) : pi == 4 ? vec3(0.78, 0.36, 0.45) : vec3(0.90, 0.87, 0.80);
            float pl = dot(pal, vec3(0.2126, 0.7152, 0.0722));
            c = mix(c, pal * clamp(l / pl, 0.55, 1.35), petal);
          }` : ''}
          ${k === 'grass' ? `c = mix(c, vec3(0.62, 0.55, 0.36) * (l / 0.5), 0.06 + 0.16 * vTint.x);   // ornamental grass: green, a few tipped bronze (2026-12-06: mostly straw read pale and dry beside the hedges)` : ''}
          ${k === 'hedge' || k === 'shrub' ? `
          // 2026-12-06: the clump leaves (shrub_04 / shrub_01 scans) are a grey olive: as hedges they read pale, like dry
          // reeds, against the rich lawn. Box and privet hedges are a deep green: the hue goes there, the leaf's own light
          // and shade kept
          c = mix(c, vec3(0.17, 0.33, 0.11) * clamp(l / 0.28, 0.35, 1.6), 0.5) * 0.9;` : ''}
          ${k === 'hedge' || k === 'shrub' || k === 'tree' || k === 'conifer' ? `c *= mix(vec3(0.93, 0.97, 0.92), vec3(1.06, 1.03, 0.95), vTint.x);   // a little life between plants` : ''}
          c *= mix(0.72, 1.0, smoothstep(0.0, 0.45, vH));   // the base sits in its own shade
          ${k === 'hedge' ? `c *= vNw.y > 0.7 ? 1.0 : 0.62 + 0.38 * max(dot(normalize(vNw), normalize(uPSun)), 0.0);   // sun side lighter` : ''}
          vec3 g = vec3(dot(c, vec3(0.2126, 0.7152, 0.0722)));
          c = mix(c, mix(c, g, 0.5) * 0.6, vOther);   // (matches the ground's stronger hover, garden.ts)
          c *= mix(vec3(1.0), vec3(1.16, 1.10, 0.92), vHs);
          c *= mix(vec3(1.0), vec3(1.13, 1.08, 0.94), vPh);
          diffuseColor.rgb = c;
        }`);
  };
  m.customProgramCacheKey = () => 'valora-plant-' + k;
  return m;
}

/** a soft round shadow, dark in the middle */
function blobTexture(): THREE.Texture {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.75)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); return t;
}

// Small broadleaf trees flanking the approach to Section 3, Plot 35.
const plot35Trees: ExtraPlant[] = [
  { kind: 'tree', v: 0, x: -11, z: 9.7, h: 3.4, rot: 0.6 },
  { kind: 'tree', v: 1, x: -8, z: 24, h: 4.1, rot: 2.1 },
];

const gardenTrees = [...plot35Trees, ...section1Trees, ...section2Trees, ...section3Trees, ...playGardenTrees];

const trunkRadius = (height: number) => Math.min(0.8, Math.max(0.35, height * 0.06));

/** The trunks of the trees and conifers (x, z, radius in m) from the same plants.bin, for the walker: on foot you go round
 * a tree, and no standing spot ("Walk this plot", a tap on a house) is ever inside one (fence mirror check 12-07). */
export async function loadTrunks(base: string): Promise<[number, number, number][]> {
  const buf = await fetch(`${base}../data/plants.bin`).then((r) => { if (!r.ok) throw new Error('plants.bin ' + r.status); return r.arrayBuffer(); });
  const a = new Int16Array(buf); const out: [number, number, number][] = [];
  for (let o = 0; o + 5 < a.length; o += 6) {
    const k = KINDS[a[o]]; if (k !== 'tree' && k !== 'conifer') continue;
    const h = SIZE[k].h * (a[o + 5] / 1000);
    out.push([a[o + 2] / 50 + CX, a[o + 3] / 50 + CZ, trunkRadius(h)]);
  }
  for (const tree of gardenTrees) out.push([tree.x, tree.z, trunkRadius(tree.h)]);
  return out;
}

/** A plant added on the site only, on top of plants.bin (which stays as baked: the stills are made from it). */
export interface ExtraPlant { kind: 'tree' | 'flower' | 'shrub'; v: number; x: number; z: number; h: number; rot: number; tint?: number }

export async function createPlants(base: string, estate: Estate, world: World, footprint: (plot: Plot) => V2[],
  heightAt: (x: number, z: number) => number | null, extra: ExtraPlant[] = [], nextBatch = idle): Promise<Plants> {
  const [buf, meta] = await Promise.all([
    fetch(`${base}../data/plants.bin`).then((r) => { if (!r.ok) throw new Error('plants.bin ' + r.status); return r.arrayBuffer(); }),
    fetch(`${base}plants/plants.json`).then((r) => { if (!r.ok) throw new Error('plants.json ' + r.status); return r.json() as Promise<Meta>; }),
  ]);
  const additions = [...extra, ...gardenTrees, ...playGardenShrubs];
  const a0 = new Int16Array(buf); const a = new Int16Array(a0.length + additions.length * 6); a.set(a0);
  additions.forEach((e, i) => {   // the same record as plants.bin: kind, variant (+ tint << 8), x, z (cm/2 from CX, CZ), rot, scale
    const o = a0.length + i * 6; a[o] = KINDS.indexOf(e.kind); a[o + 1] = e.v | ((e.tint ?? 64) << 8);
    a[o + 2] = Math.round((e.x - CX) * 50); a[o + 3] = Math.round((e.z - CZ) * 50); a[o + 4] = Math.round(e.rot * 1000); a[o + 5] = Math.round(e.h / SIZE[e.kind].h * 1000);
  });
  const n = a.length / 6;
  const aniso = Math.min(4, world.renderer.capabilities.getMaxAnisotropy());
  const maps = new Map<K, THREE.Texture>();
  await Promise.all(KINDS.filter((k) => meta.kinds[k]?.length).map(async (k) => {
    const t = await loadPhoto(`${base}plants/${k}.webp`, aniso, THREE.ClampToEdgeWrapping); maps.set(k, t);
  }));
  const group = new THREE.Group(); group.name = 'plants';
  const contactTexture = blobTexture();
  const fixed = [];
  for (let i = 0; i < a.length; i += 6) {
    const kind = KINDS[a[i]];
    if (kind === 'pot' || kind === 'tree' || kind === 'conifer') {
      fixed.push({ x: a[i + 2] / 50 + CX, z: a[i + 3] / 50 + CZ, radius: kind === 'pot' ? 0.32 : 0.5 });
    }
  }
  const beds = await createFlowerBeds(estate, footprint, fixed, heightAt, contactTexture, nextBatch);
  beds.update(world.camera.position);
  group.add(beds.group);
  // sort the plants into (kind, variant)
  const lists = new Map<string, number[]>();
  for (let i = 0; i < n; i++) {
    const k = KINDS[a[i * 6]]; const vs = meta.kinds[k]?.length ?? 0; if (!vs) continue;
    if (k === 'flower' || k === 'shrub' || k === 'grass') {
      const x = a[i * 6 + 2] / 50 + CX, z = a[i * 6 + 3] / 50 + CZ;
      if (beds.replaces(x, z, k)) continue;
    }
    const v = (a[i * 6 + 1] & 255) % vs; const key = k + ':' + v;
    (lists.get(key) ?? lists.set(key, []).get(key)!).push(i);
  }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const lawn = estate.lawnY;
  const trees: { x: number; y: number; z: number; h: number; w: number }[] = [];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches; plantU.uReduce.value = reduce ? 1 : 0;
  for (const [key, ids] of lists) {
    const [k, vStr] = key.split(':') as [K, string]; const v = +vStr; const c = meta.kinds[k][v];
    const geo = cards(c, meta.kinds[k].length, v, k);
    const tint = new Float32Array(ids.length * 2);
    const mat = material(maps.get(k)!, k);
    const im = new THREE.InstancedMesh(geo, mat, ids.length); im.name = `plants_${k}_${v}`;
    let sliceStart = performance.now();
    for (let j = 0; j < ids.length; j++) {
      if (j === 0 || performance.now() - sliceStart > 8) { await nextBatch(); sliceStart = performance.now(); }
      const i = ids[j];
      const o = i * 6; const x = a[o + 2] / 50 + CX, z = a[o + 3] / 50 + CZ;
      const big = k === 'tree' || k === 'conifer';
      const y = big ? (heightAt(x, z) ?? lawn) : lawn;
      const sc = a[o + 5] / 1000;
      q.setFromAxisAngle(up, a[o + 4] / 1000); s.setScalar(sc); p.set(x, y, z);
      m4.compose(p, q, s); im.setMatrixAt(j, m4);
      tint[j * 2] = (a[o + 1] >> 8) / 127; tint[j * 2 + 1] = 0;
      if (big) {
        const S = SIZE[k]; const scale = S.h / c.height;
        trees.push({ x, y, z, h: S.h * sc, w: c.width * scale * sc });
      }
    }
    geo.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 2));
    im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.frustumCulled = true;
    im.castShadow = false; im.receiveShadow = false;
    (im as THREE.Object3D & { kind?: K }).kind = k;
    group.add(im);
  }
  // soft shadows on the ground under the trees, stretched away from the sun (the ground is a baked render and takes no
  // live shadow)
  if (trees.length) {
    const sd = world.sunDir; const hor = new THREE.Vector2(sd.x, sd.z); const tan = hor.length() / Math.max(0.2, -sd.y); hor.normalize();
    const ang = Math.atan2(hor.y, hor.x);
    const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ map: contactTexture, color: 0x000000, transparent: true, opacity: 0.34, depthWrite: false,
      toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const im = new THREE.InstancedMesh(geo, mat, trees.length); im.name = 'plants_shadow'; im.renderOrder = 1;
    const qq = new THREE.Quaternion().setFromAxisAngle(up, -ang);
    trees.forEach((t, j) => {
      const reach = t.h * 0.55 * tan;   // the crown's centre, cast along the sun
      p.set(t.x + hor.x * reach * 0.6, t.y + 0.06, t.z + hor.y * reach * 0.6);
      s.set(t.w * 0.85 + reach * 0.7, 1, t.w * 0.8);
      m4.compose(p, qq, s); im.setMatrixAt(j, m4);
    });
    im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); group.add(im);
  }
  return {
    group,
    update(cam, t) {
      beds.update(cam);
      plantU.uTime.value = t; plantU.uCam.value.copy(cam);
      // kinds that have faded out entirely are not drawn at all (the estate view costs nothing for the beds)
      for (const ch of group.children) {
        const k = (ch as THREE.Object3D & { kind?: K }).kind; if (!k) continue; const f = SIZE[k].fade;
        if (!f) continue;
        const sph = (ch as THREE.InstancedMesh).boundingSphere!;
        ch.visible = cam.distanceTo(sph.center) - sph.radius < f[1];
      }
    },
  };
}
