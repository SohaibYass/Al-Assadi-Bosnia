import * as THREE from 'three';
import type { Estate } from './estate';

// Performance on slower computers (2026-12-07): a section's bird's-eye view is fixed
// at that section's still camera, so only that section is drawn in 3D. Everything the other two sections own (houses,
// plants, fences, the pool's and restaurant's pieces) is left out, and their ground shows the section's own still
// projected from its camera (water.ts, FOCUS_GLSL), which is what the still itself shows there: their fences, hedges and
// trees, and no houses (the section stills leave the other sections' houses out). Walk, terrace and the tour draw all.
//
// Who owns a spot: a 1.5 m grid. Every cell inside a plot takes the plot's section; the cells round them take the nearest
// plot's section out to 30 m (so the roads and the roadside trees between two sections split down the middle); further
// out a cell is nobody's (0) and stays drawn.

const CELL = 1.5, REACH = 30;

export interface SectionMap {
  at: (x: number, z: number) => number;
  /** one-hot RGB (sections 1-3), linear filtered: soft owner edges for the ground shader */
  tex: THREE.DataTexture;
  /** x0, z0, x1, z1 of the grid */
  box: THREE.Vector4;
}

export function buildSectionMap(estate: Estate): SectionMap {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const p of estate.plots) for (const [x, z] of p.outline) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  x0 -= REACH + 4; z0 -= REACH + 4; x1 += REACH + 4; z1 += REACH + 4;
  const W = Math.ceil((x1 - x0) / CELL), H = Math.ceil((z1 - z0) / CELL);
  const sec = new Uint8Array(W * H); const dist = new Float32Array(W * H).fill(Infinity);
  const queue: number[] = [];
  for (const p of estate.plots) {
    if (!(p.section >= 1 && p.section <= 3)) continue;
    const o = p.outline; let a0 = Infinity, b0 = Infinity, a1 = -Infinity, b1 = -Infinity;
    for (const [x, z] of o) { a0 = Math.min(a0, x); a1 = Math.max(a1, x); b0 = Math.min(b0, z); b1 = Math.max(b1, z); }
    const i0 = Math.max(0, Math.floor((a0 - x0) / CELL)), i1 = Math.min(W - 1, Math.ceil((a1 - x0) / CELL));
    const j0 = Math.max(0, Math.floor((b0 - z0) / CELL)), j1 = Math.min(H - 1, Math.ceil((b1 - z0) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = x0 + (i + 0.5) * CELL, z = z0 + (j + 0.5) * CELL;
      let inside = false;
      for (let k = 0, l = o.length - 1; k < o.length; l = k++) {
        const [xk, zk] = o[k], [xl, zl] = o[l];
        if ((zk > z) !== (zl > z) && x < ((xl - xk) * (z - zk)) / (zl - zk) + xk) inside = !inside;
      }
      if (inside && !sec[j * W + i]) { sec[j * W + i] = p.section; dist[j * W + i] = 0; queue.push(j * W + i); }
    }
  }
  // grow out to REACH (breadth first, 8 neighbours: the nearest plot's section wins)
  const steps = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [-1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, -1, Math.SQRT2]];
  for (let h = 0; h < queue.length; h++) {
    const c = queue[h]; const ci = c % W, cj = (c - ci) / W; const d = dist[c];
    for (const [di, dj, w] of steps) {
      const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= W || j >= H) continue;
      const n = j * W + i; const nd = d + w * CELL;
      if (nd < dist[n] && nd <= REACH) { dist[n] = nd; sec[n] = sec[c]; queue.push(n); }
    }
  }
  const rgb = new Uint8Array(W * H * 4);
  for (let n = 0; n < W * H; n++) { const s = sec[n]; if (s) rgb[n * 4 + s - 1] = 255; rgb[n * 4 + 3] = 255; }
  const tex = new THREE.DataTexture(rgb, W, H, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.flipY = false; tex.needsUpdate = true;
  return {
    at(x, z) {
      const i = Math.floor((x - x0) / CELL), j = Math.floor((z - z0) / CELL);
      return i < 0 || j < 0 || i >= W || j >= H ? 0 : sec[j * W + i];
    },
    tex, box: new THREE.Vector4(x0, z0, x0 + W * CELL, z0 + H * CELL),
  };
}

/** the ground shader's focus uniforms (water.ts): uFocusSec one-hot of the drawn section, zero = everything drawn */
export const focusU = {
  uFocusMap: { value: null as THREE.Texture | null }, uFocusBox: { value: new THREE.Vector4() },
  uFocusSec: { value: new THREE.Vector3() },
};

export const FOCUS_PARS = `uniform sampler2D uFocusMap; uniform vec4 uFocusBox; uniform vec3 uFocusSec;`;
/** at the start of the ground colour (needs vWp and backdrop.ts's bdSample / uBdOrder): how much of this pixel is ground
 * another section owns (fOther) and the current place's still there (fS, a = the still sees it). A pixel that is wholly
 * the still skips the ground's own colour work (FOCUS_SKIP) */
export const FOCUS_PRE = `
  float fOther = 0.0; vec4 fS = vec4(0.0);
  if (uBdOn > 0.0 && uBdN > 0 && uFocusSec.x + uFocusSec.y + uFocusSec.z > 0.5) {
    vec3 fm = texture2D(uFocusMap, (vWp.xz - uFocusBox.xy) / (uFocusBox.zw - uFocusBox.xy)).rgb;
    fOther = clamp(dot(fm, vec3(1.0) - uFocusSec), 0.0, 1.0) * uBdOn;
    if (fOther > 0.001) fS = bdSample(int(uBdOrder.x), vWp);
  }`;
export const FOCUS_SKIP = `fOther * fS.a < 0.999`;
/** after the ground colour is final: that ground shows the still, where the still sees it; past its frame the ground stays */
export const FOCUS_GLSL = `
  if (fOther > 0.001) diffuseColor.rgb = mix(diffuseColor.rgb, fS.rgb, fOther * fS.a);`;

/** an InstancedMesh whose instances can be cut to one section: the kept ones move to the front and count drops.
 * The full set is snapshotted when the focus goes on and put back as it was when it goes off (gates keep their state). */
export function focusable(im: THREE.InstancedMesh, map: SectionMap): (s: number) => void {
  const n = im.count; const own = new Uint8Array(n); const e = im.instanceMatrix.array as Float32Array;
  for (let i = 0; i < n; i++) own[i] = map.at(e[i * 16 + 12], e[i * 16 + 14]);
  const inst = () => Object.values(im.geometry.attributes).filter((a): a is THREE.InstancedBufferAttribute => (a as THREE.InstancedBufferAttribute).isInstancedBufferAttribute);
  let saved: { m: Float32Array; at: Float32Array[] } | null = null; let cur = 0;
  return (s: number) => {
    if (s === cur) return;
    if (saved) {   // back to the full set first
      e.set(saved.m); inst().forEach((a, k) => (a.array as Float32Array).set(saved!.at[k])); im.count = n;
    }
    if (!s) saved = null;
    else {
      saved = { m: e.slice(0, n * 16), at: inst().map((a) => (a.array as Float32Array).slice()) };
      const keep: number[] = []; for (let i = 0; i < n; i++) if (!own[i] || own[i] === s) keep.push(i);
      keep.forEach((i, k) => {
        if (i !== k) e.copyWithin(k * 16, i * 16, i * 16 + 16);
        inst().forEach((a) => { const z = a.itemSize; (a.array as Float32Array).copyWithin(k * z, i * z, i * z + z); });
      });
      im.count = keep.length;
    }
    cur = s;
    im.instanceMatrix.needsUpdate = true; inst().forEach((a) => (a.needsUpdate = true)); im.computeBoundingSphere();
    im.visible = im.count > 0;   // plants.ts re-decides its own kinds' visibility each frame (and keeps empty ones off)
  };
}
