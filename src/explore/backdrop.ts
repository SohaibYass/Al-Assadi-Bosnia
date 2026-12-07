import * as THREE from 'three';
import { valleyU, VALLEY_GRADE_GLSL } from './groundfx';

// The valley is never shown raw (Kaiser 20:45; the top session's plan 2026-12-06 ~22:10). Outside the sharp ground
// render, the valley ring wears the photoreal section stills instead of its satellite drape: each still is projected
// back onto the terrain from the camera it was rendered from. Seen from that camera the 3D and the still are the same
// picture; when the visitor moves (inward only, tilt limited: the fence in camera.ts) every still pixel stays on the
// ground it shows, so there is no dome-style drift; the only error is terrain the still camera could not see (behind a
// rise), which takes the colour of what hid it. A point no still sees goes to haze. At the seam the sharp tiles' own
// edge strip (water.ts, 24 m) fades into the same stills, so the two meet without a line. Up to 4 stills (the 3 sections + the hero when known); the first that sees a
// point wins, nearest section first.
export const MAX_BD = 4;
export const backdropU = {
  uBd0: { value: null as THREE.Texture | null }, uBd1: { value: null as THREE.Texture | null },
  uBd2: { value: null as THREE.Texture | null }, uBd3: { value: null as THREE.Texture | null },
  uBdVP: { value: [0, 1, 2, 3].map(() => new THREE.Matrix4()) },
  uVal: valleyU.uVal, uBdTerrainReady: { value: 0 },
  uBdN: { value: 0 }, uBdOn: { value: 0 },
  uBdHaze: { value: new THREE.Color(0.58, 0.63, 0.66) },   // linear; the stills' far haze, sRGB ~200,208,212
  uBdBox: { value: new THREE.Vector4() },                   // the sharp render box x0, z0, x1, z1 (seam haze)
  uBdOrder: { value: new THREE.Vector4(0, 1, 2, 3) },       // which still to try first (nearest section)
};

export const BACKDROP_PARS = `
uniform sampler2D uBd0, uBd1, uBd2, uBd3; uniform mat4 uBdVP[4]; uniform int uBdN; uniform float uBdOn;
uniform sampler2D uVal; uniform float uBdTerrainReady;
uniform vec3 uBdHaze; uniform vec4 uBdBox; uniform vec4 uBdOrder;
vec4 bdSample(int k, vec3 p) {
  vec4 q = uBdVP[k] * vec4(p, 1.0); if (q.w <= 0.0) return vec4(0.0);
  vec2 uv = q.xy / q.w * 0.5 + 0.5; if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return vec4(0.0);
  vec2 e = min(uv, 1.0 - uv); float edge = smoothstep(0.0, 0.03, min(e.x, e.y));   // soft frame edge
  vec3 c = k == 0 ? texture(uBd0, uv).rgb : k == 1 ? texture(uBd1, uv).rgb : k == 2 ? texture(uBd2, uv).rgb : texture(uBd3, uv).rgb;
  return vec4(c, edge);
}
// Composite only valid portions of each projected photo.
vec4 bdCover(vec3 p) {
  vec3 acc = vec3(0.0); float cov = 0.0;
  for (int i = 0; i < 4; i++) {
    if (i >= uBdN || cov > 0.999) break;
    vec4 s = bdSample(int(uBdOrder[i]), p); float a = s.a * (1.0 - cov); acc += s.rgb * a; cov += a;
  }
  return vec4(acc, cov);
}
vec3 bdAt(vec3 p) {
  vec4 cover = bdCover(p);
  if (cover.a >= 0.999) return cover.rgb;
  vec3 terrain = uBdHaze;
  if (uBdTerrainReady > 0.5) {
    // UV transform fitted to GEO_NEAR in the estate Blender model (Three.js world X/Z).
    vec3 worldXZ = vec3(p.xz, 1.0);
    vec2 uv = vec2(dot(worldXZ, vec3(0.0003035750, -0.0000127236, 0.4760181)),
                   dot(worldXZ, vec3(-0.0000119284, -0.0002846016, 0.5493626)));
    uv = (uv - 0.125) / 0.75; // the web texture crops 1/8 from every side of the source
    vec2 edge = min(uv, 1.0 - uv);
    float margin = min(edge.x, edge.y);
    if (margin > 0.0) {
      vec3 c = texture(uVal, uv).rgb;
      // Match the surrounding sunlit meadow in the stills; retain the orthophoto's local contrast.
      vec3 meadow = ${VALLEY_GRADE_GLSL} * vec3(2.30, 1.85, 0.76);
      terrain = mix(uBdHaze, meadow, smoothstep(0.0, 0.025, margin));
    }
  }
  return cover.rgb + terrain * (1.0 - cover.a);
}`;

/** fragment snippet for the valley ring: needs vWp and diffuseColor */
export const BACKDROP_GLSL = `
  if (uBdOn > 0.0 && uBdN > 0) diffuseColor.rgb = mix(diffuseColor.rgb, bdAt(vWp), uBdOn);`;

export interface BackdropStill { tex: THREE.Texture; vp: THREE.Matrix4; key: string }

/** a still's view-projection: Blender camera -> three, the still's own frame (its own aspect, not the window's) */
export function stillVP(pos: THREE.Vector3, target: THREE.Vector3, vfovDeg: number, aspect: number, shift?: [number, number]): THREE.Matrix4 {
  const c = new THREE.PerspectiveCamera(vfovDeg, aspect, 1, 20000);
  c.position.copy(pos); c.lookAt(target); c.updateMatrixWorld(true);
  const P = c.projectionMatrix.clone();
  if (shift) {   // off-axis frame (lens shift, tangent units): the frame centre is shift away from the lens axis
    const hy = Math.tan(THREE.MathUtils.degToRad(vfovDeg / 2)), hx = hy * aspect;
    P.elements[8] = shift[0] / hx; P.elements[9] = shift[1] / hy;
  }
  return new THREE.Matrix4().multiplyMatrices(P, c.matrixWorldInverse);
}

export async function loadStillTexture(src: string, renderer: THREE.WebGLRenderer, picture?: HTMLImageElement): Promise<THREE.Texture | null> {
  try {
    let t: THREE.Texture;
    if (picture && picture.src === new URL(src, document.baseURI).href) {
      await picture.decode();
      t = new THREE.Texture(picture);
      t.needsUpdate = true;
    } else {
      t = await new THREE.TextureLoader().loadAsync(src);
    }
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy(); renderer.initTexture(t); return t;
  } catch { return null; }
}

export function setBackdrop(stills: BackdropStill[], box: [number, number, number, number]) {
  const U = backdropU; const n = Math.min(MAX_BD, stills.length);
  (['uBd0', 'uBd1', 'uBd2', 'uBd3'] as const).forEach((k, i) => { U[k].value = stills[i]?.tex ?? stills[0]?.tex ?? null; });
  for (let i = 0; i < n; i++) U.uBdVP.value[i].copy(stills[i].vp);
  U.uBdN.value = n; U.uBdBox.value.set(box[0], box[1], box[2], box[3]); U.uBdOn.value = n ? 1 : 0;
}

/** try the still of the section nearest the camera's target first */
export function orderBackdrop(first: number) {
  const n = backdropU.uBdN.value; const o = [first, ...[0, 1, 2, 3].filter((i) => i !== first)].map((i) => Math.min(i, Math.max(0, n - 1)));
  backdropU.uBdOrder.value.set(o[0], o[1], o[2], o[3]);
}
