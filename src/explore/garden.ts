import * as THREE from 'three';
import type { Estate } from './estate';
import { layerOf } from './pbr';

// Lawn and garden edges on the photographed ground (2026-12-06 round 2: "the lawn and plots read as flat solid green,
// like a board game"). A small top-down plot map is drawn once in the browser from estate.json, after the first frame:
//   R: each house plot's own lawn tone (0 outside plots), G: a planting strip just inside the fences (gaps at the gates),
//   B: the garden path from the gate to the door, wider than the render's thin line.
// The ground shader (water.ts) reads it: grass detail at every scale (finer as you come closer, never shimmering), a
// slight tone per plot, the planting strip and the paths. Baked light and shadow are kept (everything is scaled by the
// render's own brightness). Trees and the model are not touched.
// uLawnK: one gain on the estate's lawns (ground_web_rf 2026-12-07: the no-sheds valley ring is darker, so grade_lawn pulled
// the lawns to kv 0.68 and the 3D lawns read ~8 luma darker than the final stills; the still is the reference)
export const LAWN_K = 1.0;   // 1.53 (= 1.04 / 0.68) only got a third of the way: the lawns are re-graded at the source instead (peer, grade_lawn)
// uLawnTint (linear): the estate's lawns toward the photoreal stills' yellow-green (top session 2026-12-07 evening: graded
// lawn pixels, still vs 3D, desktop + phone: R and G within a few %, the 3D ~30 % bluer: ~57 vs ~44 of 255). Subtle.
export const LAWN_TINT = new THREE.Vector3(1.0, 0.96, 0.66);
export const gardenU = { uGarden: { value: null as THREE.Texture | null }, uGardenOn: { value: 0 }, uGBox: { value: new THREE.Vector4() }, uLawnK: { value: LAWN_K },
  uLawnTint: { value: LAWN_TINT.clone() },
  uGN: { value: 2048 }, uGoldFocus: { value: 0 }, uPerimeterTile: { value: new THREE.Vector2() },
  // hover craft (hover.ts): section masks (R, G, B = sections 1-3, blurred by their mips for the raised edge), the
  // hovered section's strength per section, the hovered plot's code and strength, and its box (stray edge texels stay out)
  uSec: { value: null as THREE.Texture | null }, uSecHover: { value: new THREE.Vector3() },
  uPlotHover: { value: new THREE.Vector2() }, uPlotBox: { value: new THREE.Vector4() } };
/** plot id -> its code in the plot map's R channel (house plots: 90 + index, unique) */
export const plotCode = new Map<string, number>();

// Each ring follows the exterior of the section parcels after closing 4 m road gaps.
export const sectionPerimeters = [
  [
    [-45.8, 156.4], [-26.9, 186.3], [-9.6, 207.6], [9.1, 216.8], [18.7, 218.9],
    [29.1, 220.6], [49.0, 218.5], [63.5, 213.2], [100.5, 187.8], [115.5, 179.0],
    [121.6, 173.9], [136.8, 163.5], [150.9, 157.7], [161.7, 154.3], [181.4, 151.0],
    [193.8, 150.5], [216.4, 152.6], [214.1, 137.4], [204.4, 109.3], [205.1, 105.9],
    [206.9, 104.6], [242.5, 93.9], [272.6, 89.9], [275.5, 78.5], [256.2, 72.1],
    [247.6, 70.5], [235.5, 69.4], [224.5, 69.6], [210.7, 71.7], [197.8, 75.1],
    [199.2, 79.4], [199.1, 81.7], [197.3, 83.8], [194.6, 84.2], [191.2, 82.2],
    [163.5, 74.7], [162.0, 73.0], [161.7, 70.7], [162.7, 68.6], [165.0, 67.1],
    [153.5, 61.0], [136.7, 46.0], [128.8, 40.9], [117.1, 34.7], [104.8, 30.3],
    [90.8, 26.6], [76.3, 24.0], [66.2, 23.0], [51.9, 23.3], [29.8, 25.8],
    [12.0, 37.8], [5.8, 57.1], [6.6, 72.0], [8.7, 79.0], [8.0, 91.9],
    [9.5, 94.4], [9.1, 97.1], [-5.2, 108.4], [-6.2, 110.1], [-5.9, 114.1],
    [-6.7, 116.3], [-8.3, 117.5], [-13.8, 118.9], [-26.1, 131.4],
  ],
  [
    [-15.1, 332.7], [-16.2, 347.4], [-12.8, 365.8], [35.5, 370.7], [57.4, 370.3],
    [106.3, 409.5], [108.5, 412.2], [118.0, 418.5], [133.9, 431.0], [167.5, 469.0],
    [182.4, 467.2], [200.8, 466.6], [194.5, 435.3], [178.0, 410.7], [169.0, 402.4],
    [162.3, 383.8], [158.4, 370.1], [159.3, 367.9], [194.9, 326.3], [196.1, 323.3],
    [208.2, 285.4], [208.3, 283.2], [209.7, 281.0], [211.7, 274.2], [209.5, 268.2],
    [209.1, 264.5], [208.6, 242.9], [210.0, 223.5], [215.9, 183.0], [217.9, 179.5],
    [232.7, 164.0], [221.1, 169.8], [217.9, 168.8], [216.7, 165.9], [181.0, 166.3],
    [162.8, 167.9], [149.5, 172.0], [134.6, 178.2], [124.7, 183.7], [65.2, 223.1],
    [35.0, 233.9], [28.0, 232.6], [22.4, 250.2], [11.2, 264.9], [3.0, 277.6],
    [-7.1, 300.3], [-9.2, 305.3],
  ],
  [
    [-227.0, -3.5], [-203.1, 9.7], [-173.0, 21.6], [-171.2, 23.0], [-170.6, 26.4],
    [-175.5, 36.1], [-175.9, 39.0], [-177.1, 40.7], [-183.5, 59.7], [-166.8, 65.9],
    [-151.9, 67.0], [-146.2, 68.8], [-130.2, 76.2], [-125.9, 77.2], [-104.6, 76.9],
    [-88.6, 75.2], [-79.0, 75.1], [-72.5, 75.9], [-45.2, 82.3], [-32.8, 89.6],
    [-27.1, 91.5], [-20.2, 91.9], [-18.5, 90.1], [-17.3, 86.9], [-16.5, 83.9],
    [-16.6, 80.5], [-16.9, 77.7], [-19.4, 72.7], [-20.7, 71.5], [-27.3, 70.1],
    [-29.3, 68.3], [-29.8, 66.1], [-28.5, 63.0], [-29.0, 58.9], [-28.3, 56.6],
    [-25.4, 54.9], [-23.9, 51.6], [-18.5, 45.7], [-14.1, 38.2], [-8.5, 31.9],
    [-3.8, 28.9], [4.5, 25.7], [9.8, 21.4], [15.5, 18.1], [26.1, 13.9],
    [28.0, 12.0], [32.2, 11.1], [42.6, 10.6], [48.8, 9.4], [61.2, 8.4],
    [65.7, 9.6], [73.3, 9.3], [87.4, 10.9], [105.0, 14.3], [132.4, 27.2],
    [137.1, 28.1], [138.4, 29.7], [138.8, 31.8], [147.2, 39.1], [154.7, 47.5],
    [162.5, 53.1], [166.8, 54.8], [184.8, 60.4], [191.5, 61.4], [212.0, 57.9],
    [226.7, 57.9], [225.6, 44.5], [226.2, 40.1], [222.8, 39.1], [221.4, 36.4],
    [221.7, 34.5], [223.5, 31.0], [224.3, 21.7], [223.7, 19.6], [221.8, 17.7],
    [177.1, 9.7], [153.2, 4.1], [137.7, -0.5], [118.1, -8.1], [116.7, -9.9],
    [115.5, -15.2], [112.7, -16.8], [98.4, -20.0], [72.8, -21.3], [63.8, -21.2],
    [59.4, -18.4], [57.5, -18.0], [55.6, -18.6], [52.2, -21.2], [44.7, -21.5],
    [-8.1, -18.0], [-10.7, -17.3], [-14.3, -14.6], [-17.7, -15.1], [-19.9, -17.6],
    [-20.4, -19.4], [-20.0, -21.3], [-17.8, -23.8], [-17.2, -25.7], [-21.1, -48.0],
    [-21.0, -50.0], [-19.9, -51.7], [-18.2, -52.6], [-15.5, -52.4], [5.9, -56.6],
    [10.2, -89.1], [9.3, -95.2], [-12.7, -77.6], [-19.3, -73.0], [-19.9, -70.9],
    [-21.3, -69.5], [-23.2, -69.0], [-24.9, -69.3], [-33.5, -64.1], [-93.7, -36.7],
    [-94.7, -34.9], [-96.2, -33.8], [-100.2, -33.8], [-152.1, -10.9], [-166.5, -6.2],
    [-167.2, -2.9], [-171.5, -0.2], [-174.9, -0.4], [-177.6, -3.1], [-190.1, 0.3],
    [-195.6, 3.1], [-198.0, 3.4], [-224.2, -8.7],
  ],
];

export function buildGarden(estate: Estate, box: [number, number, number, number], phone: boolean): THREE.Texture {
  const [x0, z0, x1, z1] = box; const N = phone ? 1536 : 2048;
  const sx = N / (x1 - x0), sz = N / (z1 - z0);
  const layer = () => { const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, N, N); return { c, g }; };
  const P = (g: CanvasRenderingContext2D, pts: number[][]) => { g.beginPath(); pts.forEach(([x, z], i) => { const X = (x - x0) * sx, Y = (z - z0) * sz; if (i) g.lineTo(X, Y); else g.moveTo(X, Y); }); };
  const R = layer(), G = layer(), B = layer();
  // R: the estate (roads, apron, shared places: 0.12, plots of shared places 0.16), house plots their own lawn tone
  // (0.35-1, stable per id). Outside the estate (0) the photo grades for fields and forest apply.
  R.g.strokeStyle = 'rgb(30,30,30)'; R.g.lineWidth = 14 * sx; R.g.lineJoin = 'round';
  for (const p of estate.plots) { P(R.g, p.outline); R.g.closePath(); R.g.stroke(); }
  R.g.fillStyle = 'rgb(40,40,40)';
  for (const p of estate.plots) { if (p.kind !== 'house') { P(R.g, p.outline); R.g.closePath(); R.g.fill(); } }
  for (const [k, b] of Object.entries(estate.amenities ?? {})) {
    if (!k.endsWith('_box') || b.length < 4) continue;
    R.g.fillRect((b[0] - 4 - x0) * sx, (b[1] - 4 - z0) * sz, (b[2] - b[0] + 8) * sx, (b[3] - b[1] + 8) * sz);
  }
  // house plots: a unique code each (90 + index); the shader turns it into the plot's own lawn tone and finds the hovered plot
  let i = 0;
  for (const p of estate.plots) {
    if (p.kind !== 'house') continue;
    const v = 90 + i++; plotCode.set(p.id, v);
    R.g.fillStyle = `rgb(${v},${v},${v})`; P(R.g, p.outline); R.g.closePath(); R.g.fill();
  }
  // section masks, 1.2 m a pixel, mipmapped (the blurred levels give the soft raised edge)
  { const M = 512, c = document.createElement('canvas'); c.width = c.height = M; const g = c.getContext('2d')!;
    g.fillStyle = '#000'; g.fillRect(0, 0, M, M); g.globalCompositeOperation = 'lighter'; const k = M / (x1 - x0);
    const col = ['#000', '#f00', '#0f0', '#00f'];
    for (const p of estate.plots) {
      if (!(p.section >= 1 && p.section <= 3)) continue;
      g.beginPath(); p.outline.forEach(([x, z], j) => { const X = (x - x0) * k, Y = (z - z0) * k; if (j) g.lineTo(X, Y); else g.moveTo(X, Y); }); g.closePath();
      g.fillStyle = col[p.section]; g.fill();
    }
    const st = new THREE.CanvasTexture(c); st.flipY = false; st.generateMipmaps = true; st.minFilter = THREE.LinearMipmapLinearFilter;
    st.wrapS = st.wrapT = THREE.ClampToEdgeWrapping; gardenU.uSec.value = st; }
  // G: planting strip along the fences, 1.3 m each side (the shader keeps only the side inside a plot), gaps at the gates
  G.g.strokeStyle = '#fff'; G.g.lineCap = 'butt'; G.g.lineWidth = 2.6 * sx;
  for (const [a, b] of estate.fences) { P(G.g, [[a[0], a[2]], [b[0], b[2]]]); G.g.stroke(); }
  G.g.strokeStyle = '#000'; G.g.lineWidth = 3.2 * sx; G.g.lineCap = 'round';
  for (const gt of estate.gates) { const [a, b] = gt.edge; const mx = (a[0] + b[0]) / 2, mz = (a[2] + b[2]) / 2; P(G.g, [[mx, mz], [mx + 0.01, mz]]); G.g.stroke(); }
  // B: garden paths, 1.3 m wide, along the centre line of the model's own path
  B.g.strokeStyle = '#fff'; B.g.lineCap = 'butt'; B.g.lineWidth = 1.3 * sx;
  for (const p of estate.plots) {
    const q = (p as { path?: number[][] }).path; if (!q || q.length < 4) continue;
    const m1 = [(q[0][0] + q[1][0]) / 2, (q[0][1] + q[1][1]) / 2], m2 = [(q[2][0] + q[3][0]) / 2, (q[2][1] + q[3][1]) / 2];
    P(B.g, [m1, m2]); B.g.stroke();
  }
  // planting gaps where the path meets the fence
  G.g.strokeStyle = '#000'; G.g.lineWidth = 2.2 * sx;
  for (const p of estate.plots) {
    const q = (p as { path?: number[][] }).path; if (!q || q.length < 4) continue;
    const m1 = [(q[0][0] + q[1][0]) / 2, (q[0][1] + q[1][1]) / 2], m2 = [(q[2][0] + q[3][0]) / 2, (q[2][1] + q[3][1]) / 2];
    P(G.g, [m1, m2]); G.g.stroke();
  }
  const out = R.g.getImageData(0, 0, N, N); const o = out.data;
  const gd = G.g.getImageData(0, 0, N, N).data, bd = B.g.getImageData(0, 0, N, N).data;
  // The spare alpha channel holds three half-size tiles, one perimeter per section.
  R.g.fillStyle = '#000'; R.g.fillRect(0, 0, N, N);
  sectionPerimeters.forEach((ring, index) => {
    R.g.save();
    R.g.translate((index % 2) * N / 2, Math.floor(index / 2) * N / 2);
    R.g.scale(0.5, 0.5);
    P(R.g, ring); R.g.closePath(); R.g.lineJoin = 'round';
    for (const [width, grey] of [[6, 20], [4, 56], [2.4, 120], [1.2, 220]]) {
      R.g.lineWidth = width * sx; R.g.strokeStyle = `rgb(${grey},${grey},${grey})`; R.g.stroke();
    }
    R.g.restore();
  });
  const perimeter = R.g.getImageData(0, 0, N, N).data;
  for (let i = 0; i < o.length; i += 4) { o[i + 1] = gd[i]; o[i + 2] = bd[i]; o[i + 3] = perimeter[i]; }
  const t = new THREE.DataTexture(o, N, N, THREE.RGBAFormat);
  t.flipY = false; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 4; t.needsUpdate = true;
  gardenU.uGBox.value.set(x0, z0, x1, z1); gardenU.uGN.value = N;
  return t;
}

/** GLSL, run on the ground colour `diffuseColor.rgb` (linear) at world position vWp (needs wn() from water.ts). */
export const GARDEN_GLSL = `
  if (uGardenOn > 0.5) {
    vec2 gu = (vWp.xz - uGBox.xy) / (uGBox.zw - uGBox.xy);
    vec4 gardenMask = texture2D(uGarden, gu);
    vec3 gm = gardenMask.rgb;
    vec3 c = diffuseColor.rgb;
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    // lawn: clearly green and not deep shade or forest-dark (the graded lawn is ~0.09 in luminance)
    float green = clamp((c.g / (max(c.r, c.b) + 0.004) - 1.2) * 2.5, 0.0, 1.0) * smoothstep(0.035, 0.065, lum);
    vec2 p = vWp.xz;
    float mpp = max(length(fwidth(p)), 1e-4);            // metres per pixel here: each octave fades before it can shimmer
    float o1 = 1.0 - smoothstep(0.03, 0.09, mpp), o2 = 1.0 - smoothstep(0.12, 0.35, mpp), o3 = 1.0 - smoothstep(0.5, 1.4, mpp);
    float inPlot = smoothstep(0.2, 0.32, gm.r);
    // grass: blades (stretched, 6 cm), tufts (30 cm), patches (1.5 m), drifts (7 m); the drifts stay at every distance
    float n1 = wn(vec2(p.x * 16.0 + p.y * 5.0, p.y * 16.0 - p.x * 5.0) * vec2(1.0, 0.35)) - 0.5;
    float n2 = wn(p * 3.3 + 17.0) - 0.5, n3 = wn(p * 0.66 - 5.0) - 0.5, n4 = wn(p * 0.14 + 3.0) - 0.5;
    float tone = (wh(vec2(floor(gm.r * 255.0 + 0.5), 7.0)) - 0.5) * 0.22 * inPlot;   // the plot's own lawn: a few percent lighter or darker
    float k = 1.0 + n1 * 0.34 * o1 + n2 * 0.2 * o2 + n3 * 0.16 * o3 + n4 * 0.12 + tone;
    vec3 lawn = c * k * mix(1.0, uLawnK, smoothstep(0.08, 0.11, gm.r));   // the estate's lawns (house + shared plots)
    lawn *= mix(vec3(1.0), uLawnTint, smoothstep(0.08, 0.11, gm.r));   // toward the photo stills' yellow-green
    lawn = mix(lawn, lawn * vec3(1.07, 1.04, 0.86), clamp(n4 * 1.6 + 0.12 - tone, 0.0, 1.0) * 0.3);   // drier, warmer drifts (2026-12-06: softer, they turned the lawn khaki from the side)
    lawn = mix(lawn, lawn * vec3(0.82, 1.02, 1.08), clamp(-n3 * 2.0, 0.0, 1.0) * 0.35 * o3);         // lusher, cooler patches
    vec3 col = mix(c, lawn, green);
    vec3 sm = texture2D(uSec, gu).rgb;
    // Use the surface material to keep the meadow tint off paving and garden paths.
    float residentialLawn = max(sm.r, max(sm.g, sm.b)) * inPlot;
    if (uSOn > 0.5 && residentialLawn > 0.0) {
      vec2 surfaceUV = (p - uSBox.xy) / (uSBox.zw - uSBox.xy);
      int surfaceID = int(texture2D(uSid, surfaceUV).r * 255.0 + 0.5);
      float layer = texelFetch(uSlut, ivec2(surfaceID, 0), 0).r * 255.0 - 1.0;
      if (abs(layer - ${layerOf('grass')}.0) < 0.5) {
        float sunlit = smoothstep(0.025, 0.10, lum);
        float meadow = residentialLawn * sunlit * (1.0 - gm.b);
        col *= vec3(1.0) + meadow * vec3(0.52, 0.27, -0.035) * (1.0 + 0.40 * n4);
        col = plot02ALawn(col, p, gm.b, gm.g);
      }
    }
    float shade = clamp(lum / 0.092, 0.3, 1.2);
    // planting strip inside the fences: mulch, low shrubs in clumps, a few muted flowers when close
    float bedM = gm.g * inPlot;
    float bed = smoothstep(0.38, 0.62, bedM + (wn(p * 2.2 + 9.0) - 0.5) * 0.45) * green;
    if (bed > 0.0) {
      float cl = wn(p * 1.9) * 0.65 + wn(p * 5.3 + 2.0) * 0.35;
      // 2026-12-07 (Kaiser: "why does dirt show in the gardens"): the leaf cover took ~half the strip and the rest was warm
      // bark. Then (Kaiser ~03:10, "yes no dirt please on the website"): no soil, no bark, no dark mulch anywhere; the gaps
      // between plants are low green ground cover, a shade deeper than the lawn beside it
      float shrub = smoothstep(0.10, 0.30, cl);
      vec3 mulch = mix(lawn * vec3(0.74, 0.86, 0.72), vec3(0.028, 0.066, 0.022), 0.3) * (0.92 + 0.16 * wn(p * 11.0));   // ground cover, never earth
      vec3 leaf = mix(vec3(0.020, 0.052, 0.018), vec3(0.055, 0.105, 0.030), wn(p * 7.5 + 4.0)) * (0.8 + 0.4 * (wn(p * 21.0) * o1 + 0.5 * (1.0 - o1)));
      // painted flower colour only from the map's distance: close up the real 3D flowers take over (walk height showed
      // these flat pale blobs as paper litter, 2026-12-07); warm rose and gold, never pale white
      float fl = smoothstep(0.78, 0.84, wn(p * 13.0 + 31.0)) * shrub * o2 * (1.0 - o1);
      vec3 flower = mix(vec3(0.30, 0.09, 0.15), vec3(0.40, 0.31, 0.08), step(0.5, wn(p * 0.8 + 50.0)));
      vec3 bc = mix(mix(mulch, leaf, shrub), flower, fl * 0.7);
      col = mix(col, bc * shade, bed);
    }
    // garden path: pale stone, slabs when close, a darker joint line along each edge
    float pa = smoothstep(0.3, 0.6, gm.b) * inPlot;
    if (pa > 0.0) {
      float slab = wn(floor(p * 1.6) + 0.5);
      vec3 stone = vec3(0.30, 0.285, 0.25) * (0.9 + 0.18 * slab * o2 + 0.08 * (wn(p * 25.0) - 0.5) * o1);
      float edge = (1.0 - smoothstep(0.55, 0.75, gm.b)) * o2;
      if (uPOn > 0.0) stone = mix(stone, texture(uPD, vec3(p / uPSz[${layerOf('path')}], ${layerOf('path')}.0)).rgb * 0.62, uPOn);   // real flagstones
      stone *= 1.0 - edge * 0.3;
      col = mix(col, stone * min(shade, 1.0), pa);
    }
    // hover: the hovered section warms and reads raised (bright inner edge, soft shadow just outside), the other
    // sections ease darker and greyer; the hovered plot warms
    {
      vec3 smb = textureLod(uSec, gu, 3.5).rgb;
      float hs = dot(sm, uSecHover), hb = dot(smb, uSecHover);
      float anyH = max(max(uSecHover.x, uSecHover.y), uSecHover.z);
      if (anyH > 0.001) {
        float est = smoothstep(0.05, 0.12, gm.r);
        float other = anyH * (1.0 - clamp(hs / max(anyH, 1e-3), 0.0, 1.0)) * est;
        vec3 gr = vec3(dot(col, vec3(0.2126, 0.7152, 0.0722)));
        // (2026-12-06, row 7b: stronger, it hardly read from the estate view: the others greyer and darker, the
        // hovered section warmer, its lit inner edge and outer shadow twice as strong)
        col = mix(col, mix(col, gr, 0.5) * 0.6, other);
        col *= mix(vec3(1.0), vec3(1.16, 1.10, 0.92), hs);
        col *= 1.0 + 0.5 * max(hs - hb, 0.0);
        col *= 1.0 - 0.65 * max(hb - hs, 0.0);
      }
      if (uPlotHover.y > 0.001) {
        float pid = texelFetch(uGarden, ivec2(clamp(gu, 0.0, 0.9999) * uGN), 0).r * 255.0;
        vec4 bx = uPlotBox;
        float ph = (1.0 - step(0.5, abs(pid - uPlotHover.x))) * step(bx.x, vWp.x) * step(vWp.x, bx.z) * step(bx.y, vWp.z) * step(vWp.z, bx.w);
        col *= mix(vec3(1.0), vec3(1.13, 1.08, 0.94), ph * uPlotHover.y);
      }
    }
    if (uGoldFocus > 0.0) {
      vec2 perimeterUV = (clamp(gu, 0.0, 1.0) + uPerimeterTile) * 0.5;
      col += vec3(0.72, 0.39, 0.075) * texture2D(uGarden, perimeterUV).a * uGoldFocus;
    }
    diffuseColor.rgb = col;
  }`;

/** 2026-12-06 (row 7b): the houses take part in the section hover too. Before, only the ground and the plants eased
 * darker outside the hovered section, so from the estate view the other sections' bright houses kept them reading as
 * lit and the hover hardly showed. Chains onto any earlier onBeforeCompile (pbr.ts): the other sections' houses go
 * greyer and darker, the hovered section's warm a little. Same uniforms as the ground (one ease for everything). */
export function addHoverDim(m: THREE.Material) {
  if ((m as THREE.Material & { _hoverDim?: boolean })._hoverDim) return;
  (m as THREE.Material & { _hoverDim?: boolean })._hoverDim = true;
  const prev = m.onBeforeCompile; const key = m.customProgramCacheKey?.bind(m);
  m.onBeforeCompile = (sh, rd) => {
    prev?.call(m, sh, rd);
    Object.assign(sh.uniforms, { uSec: gardenU.uSec, uSecHover: gardenU.uSecHover, uGBox: gardenU.uGBox, uGardenOn: gardenU.uGardenOn, uGarden: gardenU.uGarden });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uSec, uGarden; uniform vec3 uSecHover; uniform vec4 uGBox; uniform float uGardenOn; varying float vHvO, vHvS;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        {
          vec4 hp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
          hp = instanceMatrix * hp;
          #endif
          hp = modelMatrix * hp; vHvO = 0.0; vHvS = 0.0;
          float anyH = max(max(uSecHover.x, uSecHover.y), uSecHover.z);
          if (uGardenOn > 0.5 && anyH > 0.001) {
            vec2 gu = (hp.xz - uGBox.xy) / (uGBox.zw - uGBox.xy);
            vec3 sm = textureLod(uSec, gu, 0.0).rgb;
            float hs = dot(sm, uSecHover);
            float est = smoothstep(0.05, 0.12, textureLod(uGarden, gu, 0.0).r);
            vHvO = anyH * (1.0 - clamp(hs / max(anyH, 1e-3), 0.0, 1.0)) * est; vHvS = hs;
          }
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vHvO, vHvS;`)
      .replace('#include <opaque_fragment>', `{
          vec3 hg = vec3(dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722)));
          outgoingLight = mix(outgoingLight, mix(outgoingLight, hg, 0.5) * 0.6, vHvO);
          outgoingLight *= mix(vec3(1.0), vec3(1.08, 1.05, 0.97), vHvS);
        }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `hv|${key ? key() : ''}`;
}
