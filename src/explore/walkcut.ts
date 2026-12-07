// Row 64 (Kaiser 2026-12-07 ~11:44, walk mode still shows "remains of the valley terrain instead of the panoramas"): on
// foot the 3D ends at the ESTATE's own edge, not at a 260 m circle. Everything past the edge (+ uCutM metres) is the
// section's panorama (walkpano.ts), with a light haze over the last metres of ground so the seam is soft.
// The edge: media/ground/estate_sdf.png (tools/estate_sdf.py, from the ground surface ID map: everything that is not the
// valley, the river/road tails beyond the site trimmed), a signed distance in metres (outside > 0) over the surface box.
// Independent of which panoramas are installed: a photoreal set swapped in later works the same (an image swap).
// What is cut: the ground tiles and their skirts (addWalkCut), plants outside the edge (plants.ts). Houses, fences and
// the amenities are all inside the estate.
// Widened the same day (Kaiser: "remove all like the outer terrain and valley and keep the panoramas"): the cut is on in
// every view once the edge map has loaded (main.ts waits for it before the first frame). Past the edge the map views
// show the backdrop shell wearing the stills (shell.ts); on foot the shell is hidden and the panorama shows. The seam
// haze is for on foot only (setWalkCut); in the map views the stills meet the tiles at the edge as they are.
// ?debug&walkcut=0 keeps the old radius-only cut; ?debug&cutm=<m> tries another margin.
import * as THREE from 'three';

const q = new URLSearchParams(location.search);
const CUT_M = (() => { const v = parseFloat(q.get('cutm') ?? ''); return q.has('debug') && v >= -10 && v <= 60 ? v : 6; })();
export const WALKCUT_OFF = q.has('debug') && q.get('walkcut') === '0';

export const cutU = {
  uCutSdf: { value: null as THREE.Texture | null },
  uCutBox: { value: new THREE.Vector4(-265, -125, 365, 505) },   // surfaces.json box: x0, z0, x1, z1 (three)
  uCutOn: { value: 0 }, uCutM: { value: CUT_M }, uCutHaze: { value: 0 },
};
export const CUT_GLSL = `uniform sampler2D uCutSdf; uniform vec4 uCutBox; uniform float uCutOn, uCutM, uCutHaze;
float cutD(vec2 xz) { vec2 u = (xz - uCutBox.xy) / (uCutBox.zw - uCutBox.xy);
  if (u.x <= 0.0 || u.y <= 0.0 || u.x >= 1.0 || u.y >= 1.0) return 1000.0;
  return (textureLod(uCutSdf, u, 0.0).r * 255.0 - 128.0) * 0.25; }
`;

export function loadWalkCut(base: string): Promise<void> {
  if (WALKCUT_OFF) return Promise.resolve();
  return new THREE.TextureLoader().loadAsync(`${base}ground/estate_sdf.png`).then((t) => {
    t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false;
    t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
    cutU.uCutSdf.value = t; cutU.uCutOn.value = 1;
  }).catch((e) => { console.warn('walkcut', e); });
}
/** on foot with a panorama: the last metres of ground before the edge take a light haze (the seam to the panorama) */
export function setWalkCut(on: boolean) { cutU.uCutHaze.value = on ? 0.35 : 0; }

/** the ground: fragments past the edge are dropped (the panorama shows), the last metres take the seam haze */
export function addWalkCut(m: THREE.Material) {
  const prev = m.onBeforeCompile; const key = m.customProgramCacheKey?.bind(m);
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    Object.assign(sh.uniforms, cutU);
    const has = /varying vec3 vWp;/.test(sh.fragmentShader);
    if (!has) {
      sh.vertexShader = 'varying vec3 vCutW;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vCutW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    }
    const W = has ? 'vWp' : 'vCutW';
    sh.fragmentShader = (has ? '' : 'varying vec3 vCutW;\n') + CUT_GLSL + sh.fragmentShader
      .replace('void main() {', `void main() {\n  float cutDd = uCutOn > 0.5 ? cutD(${W}.xz) : -1000.0;\n  if (cutDd > uCutM) discard;`)
      .replace('#include <fog_fragment>', `#ifdef USE_FOG
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, uCutHaze * smoothstep(uCutM - 24.0, uCutM, cutDd));
#endif
#include <fog_fragment>`);
  };
  m.customProgramCacheKey = () => `cut|${key ? key() : ''}`;
}
