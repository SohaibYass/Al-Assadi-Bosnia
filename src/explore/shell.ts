import * as THREE from 'three';
import { backdropU, BACKDROP_PARS } from './backdrop';
import { cutU, CUT_GLSL } from './walkcut';

// Row 64 (Kaiser 2026-12-07: "remove all like the outer terrain and valley and keep the panoramas. When we add the 4K
// stills, so that we're not drawing extra stuff."): the 3D valley (near_terrain_geo.glb 90k + far_terrain_slim.glb 60k
// triangles, two photos) is gone. Outside the estate edge (walkcut.ts) the only thing drawn is this shell: one ~4.7k
// triangle polar grid at the old terrain's height (data/shell.json, tools/shell_heights.py), untextured, wearing the
// section/hero stills by projection (backdrop.ts) in the map views; on foot it is hidden and the panorama shows instead.
// A still swapped in later (the 4K set) is a pure image swap: nothing here knows which picture it shows.
// Under the estate it is cut away (6 m under the tiles' edge, pushed back so the tiles always win there).
export interface Shell { mesh: THREE.Mesh; heightAt: (x: number, z: number) => number | null; tiles: Set<string> | null }
interface ShellData { cx: number; cz: number; segs: number; r: number[]; h: (number)[][]; tiles?: string[] }

const SINK = 0.6;   // m below the sampled height: the coarse grid never pokes up through the tiles at the seam

export async function loadShell(url: string): Promise<Shell> {
  const d: ShellData = await fetch(url).then((r) => { if (!r.ok) throw new Error(`shell ${r.status}`); return r.json(); });
  const S = d.segs, R = d.r; const P: number[] = []; const I: number[] = [];
  P.push(d.cx, d.h[0][0] - SINK, d.cz);   // ring 0: the centre
  for (let i = 1; i < R.length; i++) for (let k = 0; k < S; k++) {
    const a = (k / S) * Math.PI * 2; P.push(d.cx + Math.cos(a) * R[i], d.h[i][k] - SINK, d.cz + Math.sin(a) * R[i]);
  }
  const at = (i: number, k: number) => (i === 0 ? 0 : 1 + (i - 1) * S + (k % S));
  for (let k = 0; k < S; k++) I.push(0, at(1, k + 1), at(1, k));
  for (let i = 1; i < R.length - 1; i++) for (let k = 0; k < S; k++) {
    const a = at(i, k), b = at(i, k + 1), c = at(i + 1, k), e = at(i + 1, k + 1);
    I.push(a, b, c, b, e, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
  g.computeBoundingBox(); g.computeBoundingSphere();
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 4 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, backdropU, cutU);
    sh.vertexShader = 'varying vec3 vWp;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vWp = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'varying vec3 vWp;\n' + BACKDROP_PARS + CUT_GLSL + sh.fragmentShader
      .replace('void main() {', 'void main() {\n  if (cutD(vWp.xz) < uCutM - 6.0) discard;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n  diffuseColor.rgb = uBdN > 0 ? bdAt(vWp) : uBdHaze;');
  };
  mat.customProgramCacheKey = () => 'valora-shell';
  const mesh = new THREE.Mesh(g, mat); mesh.name = 'shell'; mesh.matrixAutoUpdate = false; mesh.updateMatrix();
  mesh.castShadow = false; mesh.receiveShadow = false; mesh.frustumCulled = false;
  // the height under (x, z): the grid's own surface (bilinear in ring and angle), for the map camera's hill guard
  const heightAt = (x: number, z: number) => {
    const dx = x - d.cx, dz = z - d.cz; const r = Math.hypot(dx, dz); if (r >= R[R.length - 1]) return null;
    let i = 0; while (i < R.length - 2 && R[i + 1] < r) i++;
    const t = (r - R[i]) / (R[i + 1] - R[i]); let a = Math.atan2(dz, dx); if (a < 0) a += Math.PI * 2;
    const f = (a / (Math.PI * 2)) * S; const k = Math.floor(f) % S, u = f - Math.floor(f);
    const h = (ii: number, kk: number) => (ii === 0 ? d.h[0][0] : d.h[ii][kk % S]);
    const lo = h(i, k) * (1 - u) + h(i, k + 1) * u, hi = h(i + 1, k) * (1 - u) + h(i + 1, k + 1) * u;
    return lo * (1 - t) + hi * t - SINK;
  };
  return { mesh, heightAt, tiles: d.tiles ? new Set(d.tiles) : null };
}
