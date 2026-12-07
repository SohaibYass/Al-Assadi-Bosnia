import * as THREE from 'three';
import { applyPbr } from './pbr';
import type { Estate, V3 } from './estate';
import { NOISE_GLSL } from './groundfx';

// W07: house fences are built here from the plot edges of the final model (estate.json "fences" + "gates").
// One post and one panel design: black satin posts, thermo-timber horizontal boards, black top rail.
// The same dimensions are used by tools/ground.py to bake the fence shadows into the ground.
export const FENCE = {
  post: { w: 0.065, h: 0.92, below: 0.15 },   // 2026-12-06 round 2: 8 cm posts and 10 cm caps read chunky on foot
  cap: { w: 0.075, h: 0.012 },
  boards: { n: 6, h: 0.095, gap: 0.035, y0: 0.07, t: 0.026 },
  rail: { h: 0.05, t: 0.055 },
  maxSpan: 2.4,
  // the pool screen along the main road (v13, 1.88 m): the same posts, slats and rail, slats close together
  tall: { n: 17, gap: 0.01, postH: 1.88 },
};
type Design = { n: number; gap: number; postH: number };
const LOW: Design = { n: FENCE.boards.n, gap: FENCE.boards.gap, postH: FENCE.post.h };
const boardTop = (d: Design) => FENCE.boards.y0 + d.n * FENCE.boards.h + (d.n - 1) * d.gap;

function unitBoards(d: Design = LOW): THREE.BufferGeometry {
  // length 1 along +x from 0 to 1, centred in z
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < d.n; i++) {
    const g = new THREE.BoxGeometry(1, FENCE.boards.h, FENCE.boards.t);
    g.translate(0.5, FENCE.boards.y0 + i * (FENCE.boards.h + d.gap) + FENCE.boards.h / 2, 0);
    parts.push(g);
  }
  return merge(parts);
}
function unitRail(d: Design = LOW): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, FENCE.rail.h, FENCE.rail.t);
  g.translate(0.5, boardTop(d) + FENCE.rail.h / 2 + 0.005, 0);
  return g;
}
function postGeo(d: Design = LOW): THREE.BufferGeometry {
  const p = new THREE.BoxGeometry(FENCE.post.w, d.postH + FENCE.post.below, FENCE.post.w);
  p.translate(0, (d.postH - FENCE.post.below) / 2, 0);
  const c = new THREE.BoxGeometry(FENCE.cap.w, FENCE.cap.h, FENCE.cap.w);
  c.translate(0, d.postH + FENCE.cap.h / 2, 0);
  return merge([p, c]);
}
function gateFrame(d: Design = LOW): THREE.BufferGeometry {
  // unit-length frame: top and bottom bars and two stiles, plus a pull
  const top = new THREE.BoxGeometry(1, 0.045, 0.04); top.translate(0.5, boardTop(d) + 0.03, 0);
  const bot = new THREE.BoxGeometry(1, 0.045, 0.04); bot.translate(0.5, FENCE.boards.y0 - 0.02, 0);
  return merge([top, bot]);
}
function merge(gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let n = 0; gs.forEach((g) => { n += g.attributes.position.count; });
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3); const idx: number[] = [];
  let o = 0;
  for (const g of gs) {
    const gi = g.index ? g.index : null;
    pos.set(g.attributes.position.array as Float32Array, o * 3); nor.set(g.attributes.normal.array as Float32Array, o * 3);
    if (gi) for (let i = 0; i < gi.count; i++) idx.push(gi.getX(i) + o);
    o += g.attributes.position.count;
  }
  const m = new THREE.BufferGeometry();
  m.setAttribute('position', new THREE.BufferAttribute(pos, 3)); m.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  m.setIndex(idx); return m;
}

export interface FenceLayout { posts: THREE.Vector3[]; postTall: boolean[]; panels: { a: THREE.Vector3; b: THREE.Vector3; tall?: boolean }[]; gates: { a: THREE.Vector3; b: THREE.Vector3; tall?: boolean }[]; segments: [number, number, number, number][] }

export function layoutFences(estate: Estate): FenceLayout {
  const postKey = new Map<string, THREE.Vector3>(); const tallKey = new Set<string>();
  const addPost = (p: THREE.Vector3, tall = false) => {
    const k = `${Math.round(p.x * 20)},${Math.round(p.z * 20)}`;   // 5 cm weld: shared corners get one post
    if (!postKey.has(k)) postKey.set(k, p.clone());
    if (tall) tallKey.add(k);   // where the pool screen meets a plot fence the post is the screen's
    return postKey.get(k)!;
  };
  const panels: FenceLayout['panels'] = []; const segments: FenceLayout['segments'] = [];
  const v = (q: V3) => new THREE.Vector3(q[0], q[1], q[2]);
  estate.fences.forEach(([qa, qb], fi) => {
    const a = v(qa), b = v(qb); const tall = !!estate.fenceTall?.[fi];
    const L = a.distanceTo(b); if (L < 0.02) return;
    const n = Math.max(1, Math.ceil(L / FENCE.maxSpan));
    let prev = addPost(a, tall);
    for (let i = 1; i <= n; i++) {
      const p = i === n ? addPost(b, tall) : addPost(a.clone().lerp(b, i / n), tall);
      if (prev.distanceTo(p) > FENCE.post.w * 1.2) panels.push({ a: prev, b: p, tall });
      prev = p;
    }
    segments.push([a.x, a.z, b.x, b.z]);
  });
  const gates = estate.gates.map((g) => {
    const a = v(g.edge[0]), b = v(g.edge[1]);
    addPost(a, g.tall); addPost(b, g.tall);
    return { a, b, tall: g.tall };
  });
  return { posts: [...postKey.values()], postTall: [...postKey.keys()].map((k) => tallKey.has(k)), panels, gates, segments };
}

export interface Fences {
  group: THREE.Group; layout: FenceLayout;
  setGate: (i: number, open: number, side: number) => void;   // open 0..1, side +1/-1 = which way the leaf swings
}

export function buildFences(estate: Estate): Fences {
  const layout = layoutFences(estate);
  const group = new THREE.Group(); group.name = 'fences';
  const metal = new THREE.MeshStandardMaterial({ color: '#2a2d2c', roughness: 0.55, metalness: 0.4, envMapIntensity: 0.6, name: 'fence anthracite satin' });
  // size: the timber photo's repeat in m. The tall pool screen takes it finer: at 2.2 m a 1.88 m wall of slats showed the
  // veneer's big swirls up close (fence proof 12-07)
  const mkTimber = (size: number) => {
    const timber = new THREE.MeshStandardMaterial({ color: '#7a5538', roughness: 0.72, metalness: 0, name: 'fence thermo timber' });
    // thermo-timber boards: grain along each board, a tone of its own per board, fine fibres when close
    timber.onBeforeCompile = (sh) => {
      sh.vertexShader = 'varying vec3 vGrain;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
    { vec4 gw = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
      vec3 bx = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * vec3(1.0, 0.0, 0.0));
      vGrain = vec3(dot(gw.xyz, bx), gw.y, float(gl_InstanceID)); }`);
      sh.fragmentShader = 'varying vec3 vGrain;\n' + NOISE_GLSL + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
    { float board = floor(vGrain.y / ${(FENCE.boards.h + FENCE.boards.gap).toFixed(3)});
      float bid = wh(vec2(board, vGrain.z));
      float g = wn(vec2(vGrain.x * 1.3 + bid * 40.0, vGrain.y * 95.0));
      float f = wn(vec2(vGrain.x * 7.0, vGrain.y * 420.0));
      float knot = smoothstep(0.93, 0.98, wn(vec2(vGrain.x * 2.2 + bid * 13.0, board * 3.1)));
      diffuseColor.rgb *= (0.8 + 0.32 * bid) * (0.84 + 0.26 * g + 0.1 * f) * (1.0 - 0.35 * knot); }`);
    };
    timber.customProgramCacheKey = () => `valora-fence-timber`;
    // real timber grain (pbr.ts, the teak veneer photo: long grain, no plank seams that read as brick), brought to the fence's own brown
    applyPbr(timber, { world: true, rule: { re: /fence/, fam: 'teak', mode: 'tex', size, to: '#6b5643', n: 0.9 } });
    return timber;
  };
  const timber = mkTimber(2.2), timberTall = mkTimber(0.7);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const TALL: Design = { n: FENCE.tall.n, gap: FENCE.tall.gap, postH: FENCE.tall.postH };
  const postsOf = (tall: boolean) => {
    const list = layout.posts.filter((_, i) => layout.postTall[i] === tall);
    const im = new THREE.InstancedMesh(postGeo(tall ? TALL : LOW), metal, Math.max(1, list.length)); im.count = list.length;
    list.forEach((p, i) => { m.makeTranslation(p.x, p.y, p.z); im.setMatrixAt(i, m); });
    return im;
  };
  const place = (im: THREE.InstancedMesh, i: number, a: THREE.Vector3, b: THREE.Vector3, inset: number, extra = 0) => {
    const d = new THREE.Vector3().subVectors(b, a); const L = d.length();
    q.setFromAxisAngle(up, Math.atan2(-d.z, d.x) + extra);
    const len = Math.max(0.01, L - 2 * inset);
    const start = a.clone().addScaledVector(d.normalize(), inset);
    s.set(len, 1, 1); m.compose(start, q, s); im.setMatrixAt(i, m);
  };
  const span = (list: { a: THREE.Vector3; b: THREE.Vector3 }[], geo: THREE.BufferGeometry, mat: THREE.Material, inset: number) => {
    const im = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length)); im.count = list.length;
    list.forEach(({ a, b }, i) => place(im, i, a, b, inset));
    return im;
  };
  const GI = FENCE.post.w / 2 + 0.02;
  const lowP = layout.panels.filter((p) => !p.tall), tallP = layout.panels.filter((p) => p.tall);
  const lowG = layout.gates.filter((g) => !g.tall), tallG = layout.gates.filter((g) => g.tall);
  // each gate's place in its own design's meshes (setGate below)
  const gIdx = layout.gates.map((g) => (g.tall ? tallG : lowG).indexOf(g));
  const gb = [span(lowG, unitBoards(), timber, GI), span(tallG, unitBoards(TALL), timberTall, GI)];
  const gf = [span(lowG, gateFrame(), metal, GI), span(tallG, gateFrame(TALL), metal, GI)];
  const all = [postsOf(false), postsOf(true),
    span(lowP, unitBoards(), timber, FENCE.post.w / 2), span(lowP, unitRail(), metal, FENCE.post.w / 2),
    span(tallP, unitBoards(TALL), timberTall, FENCE.post.w / 2), span(tallP, unitRail(TALL), metal, FENCE.post.w / 2), ...gb, ...gf];
  for (const im of all) {
    if (!im.count) { im.dispose(); continue; }
    im.castShadow = true; im.receiveShadow = true; im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); group.add(im);
  }
  return {
    group, layout,
    setGate(i, open, side) {
      const g = layout.gates[i]; if (!g) return;
      const ang = side * open * THREE.MathUtils.degToRad(92); const k = g.tall ? 1 : 0;
      place(gb[k], gIdx[i], g.a, g.b, GI, ang); place(gf[k], gIdx[i], g.a, g.b, GI, ang);
      gb[k].instanceMatrix.needsUpdate = true; gf[k].instanceMatrix.needsUpdate = true;
    },
  };
}
