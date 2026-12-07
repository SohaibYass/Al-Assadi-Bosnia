import * as THREE from 'three';
import { layerOf, pbrU, type Family } from './pbr';

// Real ground surfaces (2026-12-06, Kaiser: "streets asphalt ... tiles are real, stone is real ... nothing bland or plain").
// The ground is a top-down Cycles render: right from above, but at 5 cm a pixel it turns soft close up, and some surfaces
// came out pale (the courtyard's arena near-white where the model's earth is brown). A surface ID map rendered from the
// same scene (tools/surface_map.py: every ground material its own ID, no anti-aliasing) says what each spot of ground is;
// data/surfaces.json turns IDs into texture families, and the ground shader lays the real photo there:
//   'tex'    the photo's own colour, lit by the render's own light and shade (its brightness over the surface's typical
//            brightness in the render): asphalt, kerbs, paving, gravel, the arena's earth, wood chips, decks
//   'detail' the render's colour with the photo's grain (lawns keep their own green and plot tones)
// plus relief from the photo's normal map under the scene's sun. Same textures as the models (pbr.ts arrays).

export interface SurfaceTable { box: [number, number, number, number]; px: Record<string, string>;
  ids: Record<string, { family: Family | 'paint'; mode: 'tex' | 'detail' | 'mark'; lum: number; strength?: number; to?: [number, number, number] }> }

// the same uniform objects as pbr.ts's road mode (the bridge deck reads the lane markings from this map too)
export const surfU = { uSid: pbrU.uRSid, uSlut: pbrU.uRSlut, uSBox: pbrU.uRSBox, uSN: pbrU.uRSN, uSOn: pbrU.uRSOn };

/** Load the ID map (desktop 8192, phone 4096: 7.7 / 15 cm a pixel) and the ID table. */
export async function loadSurfaces(base: string, dataBase: string, phone: boolean, renderer: THREE.WebGLRenderer, nextBatch: () => Promise<void>) {
  const tab: SurfaceTable = await fetch(`${dataBase}surfaces.json`).then((r) => r.json());
  const lut = new Uint8Array(256 * 4 * 2);   // row 0: layer, typical light, mode, strength; row 1: target colour (sRGB, a = set)
  for (const [id, v] of Object.entries(tab.ids)) {
    const k = +id * 4;
    // road paint: the ground keeps the render's own markings (no layer); the bridge deck draws them (mode byte 128)
    if (v.family === 'paint') { lut[k + 2] = 128; continue; }
    const L = layerOf(v.family); if (L < 0) continue;
    if (v.to) { const t = 1024 + k; lut[t] = v.to[0]; lut[t + 1] = v.to[1]; lut[t + 2] = v.to[2]; lut[t + 3] = 255; }
    lut[k] = L + 1; lut[k + 1] = Math.round(Math.sqrt(Math.min(1, v.lum)) * 255);
    lut[k + 2] = v.mode === 'tex' ? 0 : 255; lut[k + 3] = Math.round((v.strength ?? 1) * 255);
  }
  const lt = new THREE.DataTexture(lut, 256, 2, THREE.RGBAFormat); lt.needsUpdate = true;
  lt.magFilter = lt.minFilter = THREE.NearestFilter; lt.generateMipmaps = false;
  const url = `${base}ground/${tab.px[phone ? 'phone' : 'desktop']}`;
  const blob = await fetch(url).then((r) => { if (!r.ok) throw new Error(`${r.status} ${url}`); return r.blob(); });
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' } as ImageBitmapOptions);
  const t = new THREE.Texture(bmp as unknown as HTMLImageElement);
  t.format = THREE.RedFormat; t.internalFormat = 'R8'; t.type = THREE.UnsignedByteType; t.colorSpace = THREE.NoColorSpace;
  t.flipY = false; t.generateMipmaps = false; t.magFilter = t.minFilter = THREE.NearestFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
  await nextBatch();
  renderer.initTexture(t); renderer.initTexture(lt);
  surfU.uSid.value = t; surfU.uSlut.value = lt; surfU.uSN.value = bmp.width;
  surfU.uSBox.value.set(...tab.box); surfU.uSOn.value = 1;
}

/** Uniform declarations for the ground fragment shader (with PBR_GLSL from pbr.ts). */
export const SURF_DECL = `uniform highp sampler2D uSid; uniform sampler2D uSlut; uniform vec4 uSBox; uniform float uSN; uniform float uSOn;`;

/** One surface's real colour at p (world xz) for ground colour c (linear, the render's), family entry e = LUT texel. */
export const SURF_FN = `
vec3 surfOne(vec4 e, vec4 to, vec2 p, vec3 c, vec3 sun) {
  float L = e.r * 255.0 - 1.0;
  vec2 uv = vec2(p.x, p.y) / max(uPSz[int(L)], 0.2);
  vec3 tc = texture(uPD, vec3(uv, L)).rgb;
  vec4 nn = texture(uPN, vec3(uv, L));
  vec2 nxy = nn.rg * 2.0 - 1.0;
  vec3 nw = normalize(vec3(nxy.x, sqrt(max(1.0 - dot(nxy, nxy), 0.04)), nxy.y));
  float relief = clamp(1.0 + (dot(nw, sun) - sun.y) * 0.9, 0.55, 1.35);
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float ref = e.g * e.g;
  vec3 real;
  // the photo's colour, the render's light (a surface the tiles barely show has no typical brightness: plain photo)
  if (e.b < 0.25) real = tc * (ref < 0.005 ? 1.0 : clamp(lum / ref, 0.25, 1.25));
  // 'detail' (lawns): only the photo's grain (its brightness over its own average) on the render's own green; never the
  // photo's colour (leafy_grass averages a dry tan, 151,131,89)
  else if (e.b > 0.75) { vec3 mean = textureLod(uPD, vec3(0.5, 0.5, L), 12.0).rgb; const vec3 W = vec3(0.2126, 0.7152, 0.0722);
    float grain = clamp(dot(tc, W) / max(dot(mean, W), 0.01), 0.35, 1.9);
    // a set colour (a surface that came out washed in the render, like the meadow round the courtyard): that colour,
    // with the render's own light and shade and the photo's grain
    // 2026-12-06 ~21:20 (row 25 "real grass grain"): the brightness grain alone flattened to a turf-like even green at
    // garden distance; a little more of it, plus half the photo's own blade-to-blade hue (its colour over its mean,
    // brightness taken out), reads as grass
    if (to.a > 0.5) { vec3 tl = pow(to.rgb, vec3(2.2));
      vec3 hue = clamp(tc / max(mean, vec3(0.01)) / grain, vec3(0.75), vec3(1.35));
      real = tl * (ref < 0.005 ? 1.0 : clamp(lum / ref, 0.3, 1.25)) * pow(grain, 1.3) * mix(vec3(1.0), hue, 0.5); }
    else real = c * grain; }
  else return c;   // road paint: the render's own white
  return mix(c, real * relief, e.a);
}
// the ground at p: the four nearest ID texels blended (soft edges at 7.7 cm), one photo where all four agree
vec3 surfAt(vec2 p, vec3 c, vec3 sun) {
  vec2 f = (p - uSBox.xy) / (uSBox.zw - uSBox.xy) * uSN - 0.5;
  vec2 i0 = floor(f), fr = f - i0;
  ivec2 b = ivec2(i0); int n = int(uSN) - 1;
  float id00 = texelFetch(uSid, clamp(b, ivec2(0), ivec2(n)), 0).r, id10 = texelFetch(uSid, clamp(b + ivec2(1, 0), ivec2(0), ivec2(n)), 0).r;
  float id01 = texelFetch(uSid, clamp(b + ivec2(0, 1), ivec2(0), ivec2(n)), 0).r, id11 = texelFetch(uSid, clamp(b + ivec2(1, 1), ivec2(0), ivec2(n)), 0).r;
  ivec2 i00 = ivec2(int(id00 * 255.0 + 0.5), 0), i10 = ivec2(int(id10 * 255.0 + 0.5), 0), i01 = ivec2(int(id01 * 255.0 + 0.5), 0), i11 = ivec2(int(id11 * 255.0 + 0.5), 0);
  vec4 e00 = texelFetch(uSlut, i00, 0); ivec2 R = ivec2(0, 1);
  if (id00 == id10 && id00 == id01 && id00 == id11) return e00.r > 0.0 ? surfOne(e00, texelFetch(uSlut, i00 + R, 0), p, c, sun) : c;
  vec4 e10 = texelFetch(uSlut, i10, 0), e01 = texelFetch(uSlut, i01, 0), e11 = texelFetch(uSlut, i11, 0);
  vec3 c00 = e00.r > 0.0 ? surfOne(e00, texelFetch(uSlut, i00 + R, 0), p, c, sun) : c, c10 = e10.r > 0.0 ? surfOne(e10, texelFetch(uSlut, i10 + R, 0), p, c, sun) : c;
  vec3 c01 = e01.r > 0.0 ? surfOne(e01, texelFetch(uSlut, i01 + R, 0), p, c, sun) : c, c11 = e11.r > 0.0 ? surfOne(e11, texelFetch(uSlut, i11 + R, 0), p, c, sun) : c;
  return mix(mix(c00, c10, fr.x), mix(c01, c11, fr.x), fr.y);
}
`;
