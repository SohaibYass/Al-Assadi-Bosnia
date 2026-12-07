import * as THREE from 'three';
import { idle } from './textures';

// Real materials (2026-12-06, Kaiser: "all the 3D elements ... real wood ... tiles are real, stone is real, roof is real,
// streets asphalt ... I don't want to see anything bland or plain"; "courtyard, pool, restaurant as well").
// 23 CC0 Poly Haven texture sets (tools/ph_textures.txt, made web-sized by tools/pbr_web.mjs) live in two texture arrays,
// one layer per set: colour (sRGB) and normal + roughness (x, y, roughness). One array pair serves every model and the
// ground, so no shader runs out of texture slots.
//
// Models: each material is matched by its name (RULES). The photo is laid on the surface by the surface's own direction
// (walls: rows along the wall, roofs: rows along the eaves, floors: flat), one colour and one normal fetch a pixel, in the
// model's own space (so the pattern stays on a house wherever it stands). Two ways:
//   'tex'   the photo's own colour (optionally brought to a set colour: `to`), for surfaces drawn as one plane: siding,
//           decks, slats, teak, pool tiles, chimneys, standing seam, the bridge's asphalt and concrete
//   'grain' the material's own colour, with the photo's grain, relief and roughness, for surfaces whose tiles or stones
//           are modelled one by one (roof tiles, shingles, wall stones): a second tile pattern would be wrong there
// Materials that already carry their own photo (the houses' ashlar, cedar, limestone, deck boards) are left as they are.

export const FAMILIES = ['road', 'kerb', 'path', 'terrace', 'gravel', 'grass', 'earth', 'chips', 'deck', 'teak', 'oak', 'timber',
  'siding', 'ashlar', 'drystone', 'plinth', 'plaster', 'concrete', 'clay', 'slate', 'shingle', 'seam', 'pooltile'] as const;
export type Family = typeof FAMILIES[number];
export const layerOf = (f: Family) => FAMILIES.indexOf(f);

interface Meta { family: Family; size_m: number; mean_srgb: [number, number, number] }
// pre: the base colour until the photos arrive (mode 'tex' without `to` takes its colour from the photo, so it changes
// nothing once they are in): the photo's own average, measured offline
type Rule = { re: RegExp; fam: Family; mode: 'tex' | 'grain' | 'road'; size?: number; to?: string; n?: number; sat?: number; withMap?: boolean; pre?: string; mul?: [number, number, number] };
// order matters: the first match wins; SKIP first
const SKIP = /glass|glazing|water|lamp|glow|curtain|linen|upholster|cushion|fabric|canvas|parasol|umbrella|leaf|leaves|foliage|flower|olive trunk|soil|metal|bronze|stainless|steel|brass|hardware|satin|guardrail|interior|mortar|underlay|^(brown|white|grey|warm white|material)(\.\d+)?$|window frames|forest green/i;
const FOLIAGE: Rule = { re: /leaf|leaves|foliage/i, fam: 'grass', mode: 'grain', size: 0.9, to: '#46652f', n: 1.6, sat: 1.1 };
const RULES: Rule[] = [
  { re: /terracotta fired clay|fired terracotta/i, fam: 'plaster', mode: 'grain', size: 0.7, n: 1.3, sat: 1.12 },
  { re: /terracotta roof bed|clay roof/i, fam: 'clay', mode: 'tex', n: 1 },
  // mul (v13final2 light match, 2026-12-07): the shingles drew blue under three's sky light where the final stills show
  // slate grey (sRGB roof means 3D 58,72,86 -> 64,68,73 vs still 65,71,74)
  { re: /slate shingle/i, fam: 'concrete', mode: 'grain', size: 0.9, n: 1.2, sat: 1.05, mul: [1.25, 0.9, 0.62] },
  { re: /charcoal roof shingle|roof backing/i, fam: 'concrete', mode: 'grain', size: 0.9, n: 1.2, mul: [1.25, 0.9, 0.62] },
  { re: /standing seam/i, fam: 'seam', mode: 'tex', size: 4.0, to: '#4b5250', n: 1 },
  // the restaurant's stones came out a flat grey-beige (168,156,141): warm honey limestone, as the houses' own photos
  { re: /natural limestone|ashlar/i, fam: 'plaster', mode: 'grain', size: 0.8, n: 0.9, to: '#c2a27a' },
  { re: /foundation and chimney/i, fam: 'drystone', mode: 'tex', n: 1.1 },
  { re: /copings|stone planters|sandstone plinth/i, fam: 'plinth', mode: 'tex', size: 2.4, n: 0.9 },
  { re: /ivory lime plaster/i, fam: 'plaster', mode: 'grain', size: 1.0, n: 0.6, to: '#e8d3ad' },
  { re: /mineral plaster/i, fam: 'plaster', mode: 'grain', size: 1.0, n: 0.6, to: '#dfc49a' },
  { re: /plaster/i, fam: 'plaster', mode: 'grain', size: 1.0, n: 0.6 },
  { re: /weathered timber/i, fam: 'siding', mode: 'tex', n: 1.1 },
  // slats and posts: long grain without plank ends (the deck photo's short planks read as brick courses on a screen)
  // the pool's olive planters (extras.ts poolPlanters, 2026-12-07): dark thermo timber with grain, an earth top
  { re: /planter thermo timber/i, fam: 'teak', mode: 'tex', size: 1.2, to: '#553823', n: 0.9 },
  // the courtyard's animal troughs (extras.ts courtyardBoxes): the same weathered dark timber, boards a little wider
  { re: /trough thermo timber/i, fam: 'teak', mode: 'tex', size: 1.4, to: '#5a3e28', n: 0.9 },
  { re: /planter earth/i, fam: 'earth', mode: 'tex', size: 0.8, to: '#2f2217', n: 1.1 },
  { re: /thermo timber/i, fam: 'teak', mode: 'tex', size: 2.0, to: '#7a5a3e', n: 0.9 },
  { re: /teak/i, fam: 'teak', mode: 'tex', n: 0.8 },
  { re: /dark oak eaves/i, fam: 'timber', mode: 'tex', n: 1 },
  { re: /honey oak|larch|structural timber|end grain|oak window|golden window/i, fam: 'oak', mode: 'tex', n: 0.9 },
  { re: /mosaic basin|pool tile/i, fam: 'pooltile', mode: 'tex', to: '#7fc4cf', n: 0.8 },
  { re: /grout/i, fam: 'terrace', mode: 'tex', n: 0.9 },
  // road surfaces on models (the bridge deck and its end pieces): drawn exactly like the ground road they join (Kaiser
  // 2026-12-06: "make it like as one continuous flow ... just an extension of the road"): same photo at the same world
  // place and size, the same light (unlit like the ground), the ground render's lane markings
  // the bridge kerbs (granite, like a road kerb); pre: granite_tile's mean (the model's own pale grey drew two white
  // bands along the deck until the photos had faded in, 2026-12-07)
  { re: /kerb|curb/i, fam: 'kerb', mode: 'tex', n: 1, pre: '#4f4f4f' },
  { re: /asphalt|road/i, fam: 'road', mode: 'road', n: 1 },
  { re: /concrete/i, fam: 'concrete', mode: 'tex', n: 1 },
];
export function ruleFor(name: string, hasMap: boolean): Rule | null {
  const n = name.replace(/(\.\d+|_far)+$/, '');
  // 2026-12-06 (buyer pass): the .blend's own untextured topiary and bushes (courtyard "Leaves 0-2", restaurant "Leaf 0-3",
  // pool "olive foliage", playground "Landscape | leaf") drew as smooth pale mint balls. They take the leafy ground photo
  // as grain and relief in a rich leaf green. Leaf cards with their own (alpha) picture stay as they are.
  if (!hasMap && FOLIAGE.re.test(n) && !/olive trunk/i.test(n)) return FOLIAGE;
  if (SKIP.test(n)) return null;
  const r = RULES.find((x) => x.re.test(n)); if (!r) return null;
  if (hasMap && !r.withMap) return null;
  return r;
}

/** Shared by every patched material and the ground. Arrays arrive after the first view; until then uPOn is 0. */
export const pbrU = {
  uPD: { value: null as THREE.DataArrayTexture | null }, uPN: { value: null as THREE.DataArrayTexture | null }, uPOn: { value: 0 },
  uPSz: { value: new Array(FAMILIES.length).fill(2) as number[] },   // metres each photo covers, per layer
  uPSun: { value: new THREE.Vector3(0.4, 0.8, 0.3) },                   // towards the sun (world.ts sets it; the water shares it)
  // the ground's surface ID map and table (surfaces.ts fills them; road mode reads the lane markings from them)
  uRSid: { value: null as THREE.Texture | null }, uRSlut: { value: null as THREE.DataTexture | null },
  uRSBox: { value: new THREE.Vector4() }, uRSN: { value: 1 }, uRSOn: { value: 0 },
};
let meta: Record<string, Meta> = {};
const sizeOf = (f: Family) => Object.values(meta).find((m) => m.family === f)?.size_m ?? 2;

/** Load the 23 sets into the two arrays (desktop colour 1024 + normal 512, phone 512 + 256). Decoded one at a time in
 *  idle moments; the arrays go live together once all are in. */
export async function loadPbr(base: string, phone: boolean, renderer: THREE.WebGLRenderer, redraw: () => void, nextBatch = idle): Promise<void> {
  meta = await fetch(`${base}pbr/pbr.json`).then((r) => r.json());
  const ids = FAMILIES.map((f) => Object.keys(meta).find((k) => meta[k].family === f)!);
  pbrU.uPSz.value = FAMILIES.map((f) => sizeOf(f));
  const DS = phone ? 512 : 1024, NS = phone ? 256 : 512;
  const dData = new Uint8Array(DS * DS * 4 * ids.length), nData = new Uint8Array(NS * NS * 4 * ids.length);
  const cv = document.createElement('canvas'); const g = cv.getContext('2d', { willReadFrequently: true })!;
  const put = async (url: string, size: number, out: Uint8Array, layer: number) => {
    const blob = await fetch(url).then((r) => { if (!r.ok) throw new Error(`${r.status} ${url}`); return r.blob(); });
    const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' } as ImageBitmapOptions);
    await nextBatch();
    cv.width = cv.height = size; g.drawImage(bmp, 0, 0, size, size); bmp.close?.();
    out.set(g.getImageData(0, 0, size, size).data, layer * size * size * 4);
  };
  for (let i = 0; i < ids.length; i++) {
    await put(`${base}pbr/${ids[i]}_d${DS}.webp`, DS, dData, i);
    await put(`${base}pbr/${ids[i]}_n${NS}.webp`, NS, nData, i);
  }
  const mk = (data: Uint8Array, s: number, srgb: boolean) => {
    const t = new THREE.DataArrayTexture(data, s, s, ids.length);
    t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.anisotropy = Math.min(phone ? 4 : 8, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true; return t;
  };
  pbrU.uPD.value = mk(dData, DS, true); pbrU.uPN.value = mk(nData, NS, false);
  await nextBatch();
  renderer.initTexture(pbrU.uPD.value); await nextBatch(); renderer.initTexture(pbrU.uPN.value);
  // fade in over 0.7 s (a hard switch would pop every surface at once)
  const t0 = performance.now();
  await new Promise<void>((done) => { const step = () => {
    const f = Math.min(1, (performance.now() - t0) / 700); pbrU.uPOn.value = f * f * (3 - 2 * f); redraw();
    if (f < 1) requestAnimationFrame(step); else done(); }; requestAnimationFrame(step); });
}


/** The shared GLSL: the surface frame (t along the surface, b up it, n out of it) and the two fetches. */
export const PBR_GLSL = `
uniform highp sampler2DArray uPD; uniform highp sampler2DArray uPN; uniform float uPOn; uniform float uPSz[${FAMILIES.length}];
void pbrFrame(vec3 n, out vec3 t, out vec3 b) {
  vec3 c = cross(vec3(0.0, 1.0, 0.0), n); float l = length(c);
  t = l > 0.2 ? c / l : vec3(1.0, 0.0, 0.0); b = cross(n, t);
}
float pbrH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float pbrN(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(pbrH(i), pbrH(i + vec2(1, 0)), u.x), mix(pbrH(i + vec2(0, 1)), pbrH(i + vec2(1, 1)), u.x), u.y); }
`;

/** Road mode: the ground road's own formula (surfaces.ts surfOne 'tex' at the road's typical light) at world xz p, with the
 *  ground render's lane markings where the surface ID map says road paint (LUT mode byte 128). */
const ROAD_GLSL = `
uniform vec3 uPSun; uniform highp sampler2D uRSid; uniform sampler2D uRSlut; uniform vec4 uRSBox; uniform float uRSN, uRSOn;
vec3 pbrRoad(vec2 p) {
  int L = ${FAMILIES.indexOf('road')};
  vec2 uv = p / max(uPSz[L], 0.2);
  vec3 tc = texture(uPD, vec3(uv, float(L))).rgb;
  vec2 nxy = texture(uPN, vec3(uv, float(L))).rg * 2.0 - 1.0;
  vec3 nw = normalize(vec3(nxy.x, sqrt(max(1.0 - dot(nxy, nxy), 0.04)), nxy.y));
  vec3 sun = normalize(uPSun);
  vec3 c = tc * clamp(1.0 + (dot(nw, sun) - sun.y) * 0.9, 0.55, 1.35);
  if (uRSOn > 0.5) {
    vec2 f = (p - uRSBox.xy) / (uRSBox.zw - uRSBox.xy) * uRSN;
    ivec2 b = clamp(ivec2(floor(f)), ivec2(0), ivec2(int(uRSN) - 1));
    float id = texelFetch(uRSid, b, 0).r;
    vec4 e = texelFetch(uRSlut, ivec2(int(id * 255.0 + 0.5), 0), 0);
    if (abs(e.b - 0.502) < 0.05) c = mix(c, vec3(0.80, 0.80, 0.76) * clamp(dot(tc, vec3(0.333)) / 0.06, 0.85, 1.1), 0.92);
  }
  return c;
}`;

let patched = 0;
/** Give a model material its real texture (rule by name). Returns true if patched. */
export type PbrRule = Rule;
/** opts.world: map in world space even when instanced (instances stretched by their matrix, like the fence boards) */
export function applyPbr(mat: THREE.Material, opts: { rule?: Rule; world?: boolean } = {}): boolean {
  const s = mat as THREE.MeshStandardMaterial; if (!s.isMeshStandardMaterial) return false;
  const r = opts.rule ?? ruleFor(s.name || '', !!s.map); if (!r) return false;
  const L = layerOf(r.fam);
  // 'tex' with `to`: the photo scaled so its average is that colour (linear ratio); plain 'tex': the photo as it is
  // `to`: the photo brought to that average colour (linear; the photo's own average is read from its smallest mip in the
  // shader, so it is right even for materials patched before the texture list has loaded)
  if (r.pre && !r.to && r.mode === 'tex') s.color.set(r.pre);
  if (r.mul && !s.userData.pbrMul) { s.color.multiply(new THREE.Color(...r.mul)); s.userData.pbrMul = true; }
  const tint = new THREE.Vector3(1, 1, 1);
  if (r.to) { const c = new THREE.Color(r.to); tint.set(c.r, c.g, c.b); }
  // uPS 0: the photo's real size (uPSz, known once the list has loaded)
  const u = { uPL: { value: L }, uPS: { value: r.size ? 1 / r.size : 0 },
    uPM: { value: r.mode === 'tex' ? 0 : r.mode === 'grain' ? 1 : 2 }, uPT: { value: tint },
    uPNs: { value: r.n ?? 1 }, uPSat: { value: r.sat ?? 1 }, uPTo: { value: r.to ? 1 : 0 } };
  const prev = s.onBeforeCompile;
  s.onBeforeCompile = (sh, rd) => {
    prev?.call(s, sh, rd);
    Object.assign(sh.uniforms, pbrU, u);
    sh.vertexShader = 'varying vec3 vPp; varying vec3 vPn; varying vec3 vPr0; varying vec3 vPr1; varying vec3 vPr2;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
  {
  #if defined(USE_INSTANCING) && ${opts.world ? 0 : 1}
    vPp = transformed; vPn = objectNormal; mat3 pr = mat3(modelMatrix) * mat3(instanceMatrix);
  #elif defined(USE_INSTANCING)
    vPp = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz; vPn = mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal; mat3 pr = mat3(1.0);
  #else
    vPp = (modelMatrix * vec4(transformed, 1.0)).xyz; vPn = mat3(modelMatrix) * objectNormal; mat3 pr = mat3(1.0);
  #endif
    vPr0 = pr[0]; vPr1 = pr[1]; vPr2 = pr[2];
  }`);
    sh.fragmentShader = `varying vec3 vPp; varying vec3 vPn; varying vec3 vPr0; varying vec3 vPr1; varying vec3 vPr2;
uniform float uPL, uPS, uPM, uPNs, uPSat, uPTo; uniform vec3 uPT;
${PBR_GLSL}
${r.mode === 'road' ? (s.userData.noPaint ? ROAD_GLSL.replace('if (abs(e.b - 0.502) < 0.05)', 'if (false)') : ROAD_GLSL) + `
// three only brings in its tone-mapping functions for tone-mapped materials; this one is not (see below), and the
// sides' AgX needs them: without this the shader failed and every road surface went missing (brj3, 2026-12-06)
#ifndef TONE_MAPPING
#include <tonemapping_pars_fragment>
#endif` : ''}
vec3 pT, pB, pNg; vec2 pUv; vec4 pN4; float pRoadW = 0.0;
` + sh.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
  if (uPOn > 0.0) {
    vec3 c0 = diffuseColor.rgb;
    pNg = normalize(vPn) * (gl_FrontFacing ? 1.0 : -1.0);
    pbrFrame(pNg, pT, pB);
    pUv = vec2(dot(vPp, pT), -dot(vPp, pB)) * (uPS > 0.0 ? uPS : 1.0 / uPSz[int(uPL + 0.5)]);
    vec3 tc = texture(uPD, vec3(pUv, uPL)).rgb;
    pN4 = texture(uPN, vec3(pUv, uPL));
    // a slow tone across big surfaces so the repeat of the photo does not show
    float k = 1.0 + (pbrN(vPp.xz * 0.11 + vPp.y * 0.07) - 0.5) * 0.14;
    vec3 mean = textureLod(uPD, vec3(0.5, 0.5, uPL), 12.0).rgb;
    // base colour: the set colour, else the photo's own (tex) or the material's own (grain); the photo gives the detail
    vec3 base = uPTo > 0.5 ? uPT : (uPM < 0.5 ? mean : diffuseColor.rgb);
    vec3 c = base * clamp(tc / max(mean, vec3(0.01)), 0.0, 2.5) * k;
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    diffuseColor.rgb = max(mix(vec3(l), c, uPSat), 0.0);
    ${r.mode === 'road' ? `pRoadW = smoothstep(0.6, 0.85, pNg.y);
    // its sides are the bridge's concrete (the deck object's fascia shares the renamed slot: it drew a flat pale band)
    { const int CL = ${FAMILIES.indexOf('concrete')}; vec2 cuv = vec2(dot(vPp, pT), -dot(vPp, pB)) / max(uPSz[CL], 0.2);
      diffuseColor.rgb = texture(uPD, vec3(cuv, float(CL))).rgb * k; }
    if (pRoadW > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, pbrRoad(vPp.xz), pRoadW);` : ''}
    diffuseColor.rgb = mix(c0, diffuseColor.rgb, uPOn);
  }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  if (uPOn > 0.0) roughnessFactor = mix(roughnessFactor, pN4.b, 0.8 * uPOn);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  if (uPOn > 0.0) {
    vec2 nxy = (pN4.rg * 2.0 - 1.0) * uPNs * uPOn;
    vec3 nw = normalize(pT * nxy.x + pB * nxy.y + pNg * sqrt(max(1.0 - dot(nxy, nxy), 0.04)));
    normal = normalize(mat3(viewMatrix) * normalize(mat3(vPr0, vPr1, vPr2) * nw));
  }`)
      .replace('#include <opaque_fragment>', `${r.mode === 'road' ? `
  // the top of a road surface is unlit, like the ground it joins (the ground is a baked render): no seam in tone
  // and the lit sides take the scene's AgX here (the material is drawn without tone mapping for the top's sake: the
  // sides came out blown to white)
  // before the photos have arrived (uPOn 0) the top is the ground road's own colour, flat (sRGB 52 64 76, the median of
  // the render's road at both bridge ends): the bridge now comes with the first view, and its model colour drew a
  // pale white deck there for the first seconds (2026-12-07)
  { float pTop = smoothstep(0.6, 0.85, normalize(vPn).y * (gl_FrontFacing ? 1.0 : -1.0));
    vec3 pPre = mix(AgXToneMapping(outgoingLight), vec3(0.0343, 0.0513, 0.0723), pTop);
    outgoingLight = mix(pPre, mix(AgXToneMapping(outgoingLight), diffuseColor.rgb, pRoadW), uPOn); }` : ''}
#include <opaque_fragment>`);
  };
  const key = s.customProgramCacheKey?.bind(s);
  s.customProgramCacheKey = () => `valora-pbr-${r.mode}${opts.world ? '-w' : ''}${s.userData.noPaint ? '-np' : ''}|${key ? key() : ''}`;
  // road mode: the ground is drawn without tone mapping (a finished render); the road on the bridge must be too, or it
  // comes out darker than the road it joins (measured seam at the west end, 2026-12-06)
  if (r.mode === 'road') s.toneMapped = false;
  s.needsUpdate = true; patched++;
  return true;
}
export const pbrStats = () => ({ patched });

/** Every mesh material under root (models: houses, shared buildings). */
export function applyPbrTree(root: THREE.Object3D) {
  const seen = new Set<THREE.Material>(); let n = 0;
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material; if (!m) return;
    for (const x of Array.isArray(m) ? m : [m]) { if (seen.has(x)) continue; seen.add(x); if (applyPbr(x)) n++; }
  });
  return n;
}
