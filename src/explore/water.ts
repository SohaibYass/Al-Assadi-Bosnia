import { riverU, BANK_RANGE, riverProfile } from './riverbed';
import * as THREE from 'three';
import { valleyU, VALLEY_GRADE_GLSL, NOISE_GLSL, CANOPY_GLSL, MEADOW_GLSL, FACILITY_GLSL, HIDDEN_ZONE_GLSL } from './groundfx';
import { backdropU, BACKDROP_PARS } from './backdrop';
import { pilotU, pilotLawnGLSL } from './plot02A';
import { gardenU, GARDEN_GLSL } from './garden';
import { layerOf, pbrU, PBR_GLSL } from './pbr';
import { surfU, SURF_DECL, SURF_FN } from './surfaces';

// Moving, reflecting water on the photographed ground. The river (and the pool) are part of the ground render, so the
// water is found by its colour (clear teal-blue: blue and green far above red; the slate-grey roads stay dry) and given small moving ripples that reflect the sky, with sun glints where the sun lies. Shared by
// every ground tile; world.ts advances the clock.
// Kaiser ~14:05 (2026-12-07): "the river doesn't have to move. And can it be like more bluish?" The water stands still
// (world.ts no longer advances uT: the ripple normals and sky reflection hold one shape) and uWTint is a clean clear blue
// for a bright day (was 1.18, 0.76, 0.43: the dark green-blue of the v13final2 stills)
export const waterU = {
  ...riverU,
  uT: { value: 0 }, uSun: pbrU.uPSun, uWTint: { value: new THREE.Vector3(0.92, 1.15, 1.7) } };   // one sun for the water, the ground and the road mode

// Distance inside the mapped riverbanks, shared by the Section 1 and Section 3 river views.
// A clipped set of strokes makes a short distance ramp on either side of the channel.
export function makeRiverDepth(rings: number[][][], x0: number, x1: number) {
  const scale = 2, z0 = -28, z1 = 112;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil((x1 - x0) * scale); canvas.height = (z1 - z0) * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(scale, 0, 0, scale, -x0 * scale, -z0 * scale);
  const channel = new Path2D();
  for (const ring of rings) {
    if (!ring.length) continue;
    channel.moveTo(ring[0][0], ring[0][1]);
    for (let i = 1; i < ring.length; i++) channel.lineTo(ring[i][0], ring[i][1]);
    channel.closePath();
  }
  ctx.clip(channel); ctx.fillStyle = '#fff'; ctx.fill(channel);
  ctx.lineJoin = 'round';
  for (let i = 32; i > 0; i--) {
    const gray = Math.round(20 + 235 * (i - 0.5) / 32);
    ctx.strokeStyle = `rgb(${gray},${gray},${gray})`;
    ctx.lineWidth = 2 * BANK_RANGE * i / 32;
    ctx.stroke(channel);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  waterU.uRiverDepth.value = tex;
  waterU.uRiverBox.value.set(x0, z0, x0 + canvas.width / scale, z1);
}

// edge: the sharp ground box [x0, z0, x1, z1] (scene coords). Its outer strip fades into the graded valley photo (the
// ring outside shows the same photo), so the box never shows as a line; the river is found after the fade, so it carries on.
const EDGE_M = 24;
export function addWater(mat: THREE.MeshBasicMaterial, edge?: [number, number, number, number]) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, waterU, valleyU, gardenU, pilotU, pbrU, surfU, backdropU);
    sh.vertexShader = 'varying vec3 vWp;\n' + riverProfile + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      if (uRiverOn * uBedOn > 0.5) {
        vec2 uv = (position.xz-uRiverBox.xy)/(uRiverBox.zw-uRiverBox.xy);
        if (all(greaterThan(uv,vec2(0.0))) && all(lessThan(uv,vec2(1.0)))) {
          float d = bankDistance(texture2D(uRiverDepth,uv).r);
          transformed.y = mix(position.y,uRiverLevel-bedDrop(d),smoothstep(0.02,0.48,d)*reachWeight(position.xz));
        }
      }`).replace('#include <project_vertex>',
      '#include <project_vertex>\n  vWp = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = `varying vec3 vWp; uniform float uT; uniform vec3 uSun; uniform vec3 uWTint;
${riverProfile}
${FACILITY_GLSL}
${HIDDEN_ZONE_GLSL}
${BACKDROP_PARS}
uniform float uValOn; uniform vec3 uValU, uValV; uniform sampler2D uGarden; uniform float uGardenOn; uniform vec4 uGBox; uniform float uGN; uniform float uLawnK; uniform vec3 uLawnTint;
uniform float uGoldFocus; uniform vec2 uPerimeterTile; uniform sampler2D uSec; uniform vec3 uSecHover; uniform vec2 uPlotHover; uniform vec4 uPlotBox;
${NOISE_GLSL}
${pilotLawnGLSL}
${PBR_GLSL}
${SURF_DECL}
${SURF_FN}
float waves(vec2 p) { return wn(p * 0.55 + uT * vec2(0.32, 0.11)) * 0.55 + wn(p * 1.3 - uT * vec2(0.18, 0.41)) * 0.3 + wn(p * 3.1 + uT * vec2(0.5, -0.2)) * 0.15; }
` + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
  ${edge ? `if (uValOn > 0.5) {
    float d = min(min(vWp.x - (${edge[0].toFixed(2)}), (${edge[2].toFixed(2)}) - vWp.x), min(vWp.z - (${edge[1].toFixed(2)}), (${edge[3].toFixed(2)}) - vWp.z));
    float f = 1.0 - smoothstep(1.0, ${EDGE_M.toFixed(1)}, d);
    if (f > 0.0) {
      vec2 vu = vec2(dot(uValU, vec3(vWp.xz, 1.0)), dot(uValV, vec3(vWp.xz, 1.0)));
      vec3 c = texture2D(uVal, vu).rgb;
      // with the section stills on the valley (backdrop.ts) the edge fades into them instead of the raw photo
      vec3 outer = (uBdOn > 0.0 && uBdN > 0) ? mix(${VALLEY_GRADE_GLSL}, bdAt(vWp), uBdOn) : ${VALLEY_GRADE_GLSL};
      diffuseColor.rgb = mix(diffuseColor.rgb, outer, f * (1.0 - facility(vWp.xz)) * (1.0 - hiddenZone(vWp.xz)));
    }
  }
  // real surfaces (surfaces.ts): asphalt, kerbs, paving, gravel, the arena's earth, chips; lawns keep their green with real grain
  if (uPOn > 0.0 && uSOn > 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, surfAt(vWp.xz, diffuseColor.rgb, normalize(uSun)), uPOn);
  ${GARDEN_GLSL}
  if (uGardenOn > 0.5 && texture2D(uGarden, (vWp.xz - uGBox.xy) / (uGBox.zw - uGBox.xy)).r < 0.08) {
    // row 29 (Kaiser ~22:30: the sheds "messed up all around"): on the tiles the photo grades run only where they are
    // needed, the 40 m strip along the box edge where the tiles meet the valley ring (the pale wedge was the hills
    // there), and never on the facility east of the estate; everywhere else the tiles are the ground render as it is
    vec3 c0 = diffuseColor.rgb;
    float de = min(min(vWp.x - (${edge[0].toFixed(2)}), (${edge[2].toFixed(2)}) - vWp.x), min(vWp.z - (${edge[1].toFixed(2)}), (${edge[3].toFixed(2)}) - vWp.z));
    float kk = (1.0 - smoothstep(25.0, 40.0, de)) * (1.0 - facility(vWp.xz));
    if (kk > 0.0) {
  ${MEADOW_GLSL}
  ${CANOPY_GLSL}
    }
    diffuseColor.rgb = mix(c0, diffuseColor.rgb, kk);
  }
  // the peer 2026-12-06 ~00:35: "wherever a still covers ground, the still wins over the 1 m satellite, inside the box
  // too". The photographed ground (surface ID 2, not the estate's own render) takes the photoreal still that sees it; the
  // estate edge is softened over ~1 m (5 ID taps)
  if (uBdOn > 0.0 && uBdN > 0 && uSOn > 0.5) {
    float nat = 0.0; int n1 = int(uSN) - 1;
    for (int k = 0; k < 5; k++) {
      vec2 o = k == 0 ? vec2(0.0) : k == 1 ? vec2(0.6, 0.0) : k == 2 ? vec2(-0.6, 0.0) : k == 3 ? vec2(0.0, 0.6) : vec2(0.0, -0.6);
      vec2 f = (vWp.xz + o - uSBox.xy) / (uSBox.zw - uSBox.xy) * uSN;
      float id = texelFetch(uSid, clamp(ivec2(f), ivec2(0), ivec2(n1)), 0).r * 255.0;
      nat += abs(id - 2.0) < 0.5 ? 0.2 : 0.0;
    }
    nat *= 1.0 - hiddenZone(vWp.xz);   // row 30's hidden ground: the tiles win (the stills still show the sheds)
    if (nat > 0.0) { vec4 sc = bdCover(vWp); if (sc.a > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, sc.rgb / sc.a, nat * sc.a * uBdOn); }
  }` : ''}
  {
    vec3 c = diffuseColor.rgb;
    // measured on the ground render (linear): river ~(0.020, 0.090, 0.127), blue/red ~6, green/red ~4.5; the slate roads
    // ~(0.034, 0.051, 0.072) have blue/red ~2 and stay dry
    float rr = c.r + 0.003;
    float wet = clamp((c.b / rr - 3.0) * 1.5, 0.0, 1.0) * clamp((c.g / rr - 2.2) * 2.0, 0.0, 1.0) * step(0.012, c.b);
    if (wet > 0.0) {
      vec2 p = vWp.xz; float e = 0.35;
      float h0 = waves(p), hx = waves(p + vec2(e, 0.0)), hz = waves(p + vec2(0.0, e));
      vec3 N = normalize(vec3((h0 - hx) * 0.6, 1.0, (h0 - hz) * 0.6));
      vec3 V = normalize(cameraPosition - vWp);
      vec3 R = reflect(-V, N);
      float fres = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
      vec3 sky = mix(vec3(0.36, 0.48, 0.58), vec3(0.20, 0.34, 0.55), clamp(R.y * 1.4, 0.0, 1.0));   // the sky as the river sees it, darkened by the valley sides
      // still water: a broad soft sheen where the sun lies (the sharp moving glints froze into a hard white blob, 2026-12-07)
      float glint = pow(max(dot(R, normalize(uSun)), 0.0), 48.0) * 0.16;
      // a still river bed (top session 2026-12-07 evening: beside the photo stills' stony stream the flat blue read as a
      // ribbon): darker stones and pools, lighter shallows, finer grain only where a pixel is small enough to hold it; no
      // motion, the hue stays the clear blue Kaiser asked for
      float mpw = max(length(fwidth(p)), 1e-4);
      float fo = 1.0 - smoothstep(0.08, 0.3, mpw), fo2 = 1.0 - smoothstep(0.4, 1.2, mpw);
      float bedN = (wn(p * 0.45 + 3.0) - 0.5) * 0.5 + (wn(p * 1.6 - 7.0) - 0.5) * 0.35 * fo2 + (wn(p * 5.5 + 1.0) - 0.5) * 0.3 * fo;
      float shallow = smoothstep(0.55, 0.8, wn(p * 0.8 + 11.0));
      vec3 bed = c * (1.0 + bedN * 0.55);
      bed = mix(bed, bed * vec3(1.18, 1.14, 1.02) + vec3(0.006, 0.008, 0.006), shallow * 0.5);
      vec3 w = mix(bed * (0.92 + 0.16 * h0), sky, clamp(fres * 0.6 + 0.05, 0.0, 0.42)) + vec3(1.0, 0.97, 0.9) * glint;
      vec3 water = w * uWTint;
      if (uRiverOn > 0.5) {
        vec2 uv = (p - uRiverBox.xy) / (uRiverBox.zw - uRiverBox.xy);
        float mapped = texture2D(uRiverDepth, clamp(uv, 0.0, 1.0)).r;
        float depth = min(1.0, mapped + bankDistance(mapped)*(1.0/3.2-1.0/8.0)*235.0/255.0);
        float reach = smoothstep(0.0, 8.0, min(p.x - uRiverBox.x, uRiverBox.z - p.x));
        if (depth > 0.025 && reach > 0.0 && uv.y > 0.0 && uv.y < 1.0) {
          // The gravel photo shows through the shallows, with a little refraction.
          // The irregular transition fades before the deepest part of the channel.
          float bars = wn(p * 0.32 + 7.8);
          float shelf = 1.0 - smoothstep(0.10, 0.84, depth + 0.52 * (bars - 0.5));
          float detail = 1.0 - smoothstep(0.05, 0.28, mpw);
          float crossWave = sin(p.x * 2.8 + p.y * 10.1 + 4.5 * hx + 1.6 * sin(p.x + p.y * 1.5));
          float crest = smoothstep(0.78, 1.0, crossWave) * smoothstep(0.48, 0.72, hz) * detail;
          vec3 mineral = vec3(0.107, 0.115, 0.086) * (0.50 + 0.93 * bars);
          if (uPOn > 0.0) {
            vec2 gravelUV = (p + vec2(hx - h0, hz - h0) * 0.19) / 1.55;
            vec3 gravel = texture(uPD, vec3(gravelUV, ${layerOf('gravel')}.0)).rgb;
            float grain = dot(gravel, vec3(0.2126, 0.7152, 0.0722));
            mineral *= mix(1.0, clamp(grain / 0.20, 0.36, 2.0), uPOn);
          }
          // Rounded wet cobbles scattered among the finer gravel. Mip out
          // their silhouettes when a stone occupies less than a few pixels.
          if (shelf > 0.02 && detail > 0.0) {
            vec2 grid = mat2(1.82, 1.14, -1.32, 2.14) * p + vec2(hz, hx) * 0.8;
            grid.x += 0.43 * mod(floor(grid.y), 2.0);
            vec2 id = floor(grid);
            float seed = wh(id + 19.0);
            vec2 center = 0.50 + 0.20 * (vec2(seed, wh(id + 91.0)) - 0.5);
            vec2 q = (fract(grid) - center) / vec2(0.20 + 0.18 * seed, 0.18 + 0.13 * wh(id + 34.0));
            float r = dot(q, q);
            float rock = (1.0 - smoothstep(0.75, 1.04, r)) * smoothstep(0.20, 0.53, seed + bars * 0.28);
            vec3 stone = mix(vec3(0.075, 0.084, 0.070), vec3(0.29, 0.275, 0.21), wh(id + 4.2));
            float roundLight = 0.62 + 0.28 * sqrt(max(1.0 - r, 0.0)) + 0.24 * clamp(dot(q, vec2(-0.45, 0.83)), -1.0, 1.0);
            mineral = mix(mineral, stone * roundLight, rock * detail * 0.95);
          }
          vec3 shoal = mix(mineral, vec3(0.048, 0.129, 0.120), 0.23);
          shoal = mix(shoal, sky, 0.065 + 0.13 * fres);
          vec3 channel = mix(water, shoal, shelf * 0.94);
          channel += vec3(0.050, 0.065, 0.070) * crest * (0.25 + 0.75 * shelf);
          channel = mix(channel, mix(shoal, vec3(0.024,0.068,0.081), smoothstep(0.25,4.0,bankDistance(mapped))*0.88),0.63*uBedOn);
          water = mix(water, channel, reach * smoothstep(0.025, 0.10, depth));
        }
      }
      diffuseColor.rgb = mix(c, water, wet);
    }
  }`);
  };
  mat.customProgramCacheKey = () => 'valora-water-st3' + (edge ? '-edge' : '');
}
