import * as THREE from 'three';
import type { Estate } from './estate';
import { section1Benches } from './section1Benches';
import { loadPhoto } from './textures';

export const pilotId = 's1-02a';
const frame = (x: number, z: number, yaw: number) => new THREE.Vector4(x, z, Math.cos(yaw), Math.sin(yaw));
// Each row uses the same parcel code as the existing garden mask. Five header
// texels hold the edge count and local frames, followed by one texel per edge.
const edgeStart = 5;
export const pilotU = {
  uHomeFrame: { value: new THREE.Vector4(1e6, 1e6, 1, 0) },
  uLawnRows: { value: null as THREE.DataTexture | null },
};
const reflection = { value: null as THREE.Texture | null };
const reflectionReady = { value: 0 };

export function configurePlot02A(estate: Estate) {
  const house = estate.plots.find(p => p.id === pilotId)?.house;
  if (house) pilotU.uHomeFrame.value.copy(frame(house.pos[0], house.pos[2], house.rotY));
}

export function buildSection1Lawns(estate: Estate, codes: ReadonlyMap<string, number>) {
  const lawns = estate.plots.filter(p => p.section === 1 && p.kind === 'house' && p.house && p.outline.length >= 3);
  const width = edgeStart + Math.max(0, ...lawns.map(p => p.outline.length));
  const height = 1 + Math.max(0, ...lawns.map(p => codes.get(p.id) ?? 0));
  const rows = new Float32Array(width * height * 4);
  for (const plot of lawns) {
    const code = codes.get(plot.id);
    if (code === undefined) continue;
    const start = code * width * 4;
    const house = plot.house!;
    const bench = section1Benches.find(b => b.plot === plot.id);
    const path = plot.path;
    rows.set([plot.outline.length, bench ? 1 : 0, path?.length === 4 ? 1 : 0, plot.type === 'v003' ? 1 : 0], start);
    frame(house.pos[0], house.pos[2], house.rotY).toArray(rows, start + 4);
    if (bench) frame(bench.x, bench.z, bench.yaw).toArray(rows, start + 8);
    if (path?.length === 4) {
      const [a,b,c,d] = path;
      rows.set([(a[0]+b[0])/2, (a[1]+b[1])/2, (c[0]+d[0])/2, (c[1]+d[1])/2], start + 12);
    }
    const footprint = plot.type && estate.types[plot.type]?.footprint;
    if (footprint) rows.set(footprint, start + 16);
    plot.outline.forEach(([x,z], i, ring) => {
      const [px,pz] = ring[(i + ring.length - 1) % ring.length];
      rows.set([px,pz,x,z], start + (edgeStart + i) * 4);
    });
  }
  const texture = new THREE.DataTexture(rows, width, height, THREE.RGBAFormat, THREE.FloatType);
  texture.needsUpdate = true;
  pilotU.uLawnRows.value?.dispose();
  pilotU.uLawnRows.value = texture;
}

export async function loadPlotReflection(url: string) {
  // A static eye-level capture beside 02A's front glazing, with this house hidden.
  const tex = await loadPhoto(url);
  tex.wrapT = THREE.ClampToEdgeWrapping;
  reflection.value = tex;
  reflectionReady.value = 1;
}

// World-space metres keep the grass pattern continuous across parcel boundaries.
export const pilotLawnGLSL = `
uniform highp sampler2D uLawnRows;
float segmentDistance(vec2 p, vec2 a, vec2 b) {
  vec2 e = b-a;
  return length(p-a-e*clamp(dot(p-a,e)/max(dot(e,e),0.00001),0.0,1.0));
}
vec2 gardenLocal(vec2 p, vec4 frame) {
  vec2 d = p-frame.xy;
  return vec2(dot(d,vec2(frame.z,-frame.w)),dot(d,frame.wz));
}
float boxDistance(vec2 p, vec2 halfSize) { return length(max(abs(p)-halfSize,vec2(0.0))); }
vec3 section1Meadow(vec3 c, vec2 p, vec2 gardenUV, float pathMask, float hedgeMask, vec3 lawnNoise) {
  ivec2 pixel = ivec2(clamp(gardenUV, 0.0, 0.99999) * uGN);
  int plot = int(texelFetch(uGarden, pixel, 0).r * 255.0 + 0.5);
  if (plot >= textureSize(uLawnRows, 0).y) return c;
  vec4 info = texelFetch(uLawnRows, ivec2(0, plot), 0);
  int edges = int(info.x);
  if (edges < 3) return c;
  bool inside = false;
  float fence = 100.0;
  for (int i = 0; i < edges; i++) {
    vec4 edge = texelFetch(uLawnRows, ivec2(${edgeStart} + i, plot), 0);
    vec2 a = edge.xy, b = edge.zw;
    if ((a.y > p.y) != (b.y > p.y)) {
      if (p.x < (b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x) inside = !inside;
    }
    fence = min(fence,segmentDistance(p,a,b));
  }
  // An antialiased boundary texel can encode a different parcel.
  if (!inside) return c;
  // The garden material already samples variation at 7 m, 1.5 m and tuft scales.
  float moisture = smoothstep(-0.25, 0.25, 0.64 * lawnNoise.x + 0.36 * lawnNoise.y);
  vec3 meadow = mix(vec3(0.244, 0.272, 0.078), vec3(0.135, 0.200, 0.060), moisture);
  // Soften the stripes baked into the sunny lawn while retaining the original shadows.
  float light = dot(c, vec3(0.2126, 0.7152, 0.0722)) / 0.165;
  light = mix(light, 1.0, 0.48 * smoothstep(0.38, 0.95, light));
  vec2 local = gardenLocal(p,texelFetch(uLawnRows,ivec2(1,plot),0));
  float foundation;
  if (info.w > 0.5) {
    // Approved clay-house plinth and entrance steps from the 02A sample.
    foundation = min(boxDistance(local-vec2(0.0,-4.0),vec2(4.06,4.0)),
                     boxDistance(local-vec2(0.85,1.08),vec2(1.22,1.18)));
  } else {
    vec4 fp = texelFetch(uLawnRows,ivec2(4,plot),0);
    foundation = boxDistance(local-(fp.xy+fp.zw)*0.5,(fp.zw-fp.xy)*0.5);
  }
  vec4 path = texelFetch(uLawnRows,ivec2(3,plot),0);
  float walkEdge = info.z > 0.5 ? max(0.0,segmentDistance(p,path.xy,path.zw)-0.58) : 100.0;
  float wildness = smoothstep(0.15, 2.2, min(walkEdge, foundation));
  meadow *= 1.0 + lawnNoise.y * 0.26 + lawnNoise.z * mix(0.14, 0.40, wildness);
  float worn = 1.0 - smoothstep(0.03, 0.27, min(walkEdge, foundation));
  meadow *= mix(vec3(1.0), vec3(1.12, 1.01, 0.91), worn);
  vec2 seat = gardenLocal(p,texelFetch(uLawnRows,ivec2(2,plot),0));
  float underSeat = info.y * exp(-2.2*dot(seat/vec2(1.08,0.48),seat/vec2(1.08,0.48)));
  float shelter = 0.36*exp(-foundation*3.4) + 0.26*underSeat
                + 0.25*hedgeMask*exp(-fence*1.6);
  float weight = smoothstep(0.0,0.32,fence)*(1.0-pathMask);
  return mix(c, meadow * light * (1.0 - min(0.48, shelter)), weight);
}
`;

const patched = new WeakSet<THREE.Material>();
export function finishPlot02AMaterial(mat: THREE.Material) {
  if (patched.has(mat)) return;
  const name = mat.name;
  const clay = /terracotta fired clay (\d+)/i.exec(name);
  const wood = /oak (?:window surrounds|framing)|vertical cedar/i.test(name);
  const glass = /clear glass/i.test(name);
  if (!clay && !wood && !glass) return;
  patched.add(mat);
  const previous = mat.onBeforeCompile;
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => key() + (glass ? '|02a-glazing' : wood ? '|02a-wood' : '|02a-clay');
  mat.onBeforeCompile = (sh, renderer) => {
    previous.call(mat, sh, renderer);
    sh.uniforms.uHomeFrame = pilotU.uHomeFrame;
    sh.vertexShader = 'uniform vec4 uHomeFrame; varying float vIs02A;\n' + sh.vertexShader.replace(
      '#include <begin_vertex>', `#include <begin_vertex>
      vIs02A = 0.0;
      #ifdef USE_INSTANCING
        vIs02A = 1.0-step(0.08,distance(instanceMatrix[3].xz,uHomeFrame.xy));
      #endif`);
    sh.fragmentShader = 'varying float vIs02A;\n' + sh.fragmentShader;
    if (glass) {
      sh.uniforms.uValleyGlass = reflection;
      sh.uniforms.uGlassReady = reflectionReady;
      sh.fragmentShader = 'uniform sampler2D uValleyGlass; uniform float uGlassReady;\n' + sh.fragmentShader.replace(
        '#include <opaque_fragment>', `if (vIs02A*uGlassReady > 0.5) {
          vec3 viewDir = normalize(vViewPosition);
          vec3 ray = inverseTransformDirection(reflect(-viewDir,normal),viewMatrix);
          vec2 uv = vec2(0.5+atan(ray.x,-ray.z)/6.2831853,0.5-asin(clamp(ray.y,-1.0,1.0))/3.1415927);
          vec3 valley = textureLod(uValleyGlass,uv,0.55).rgb;
          float grazing = pow(1.0-clamp(abs(dot(viewDir,normal)),0.0,1.0),3.0);
          float interior = dot(outgoingLight,vec3(0.2126,0.7152,0.0722));
          outgoingLight = mix(vec3(interior)*0.43,valley,0.49+0.30*grazing);
          diffuseColor.a = 0.76 + 0.16*grazing;
        }
        #include <opaque_fragment>`);
    } else {
      sh.uniforms.uKiln = { value: clay ? Number(clay[1])/7 : 0 };
      sh.fragmentShader = 'uniform float uKiln;\n' + sh.fragmentShader.replace('#include <color_fragment>',
        `#include <color_fragment>
        if (vIs02A > 0.5) {
          ${wood ? `// The original oak photo supplies the grain, including its direction on each frame.
          float grain = dot(diffuseColor.rgb,vec3(0.299,0.587,0.114));
          diffuseColor.rgb *= mix(vec3(0.64,0.61,0.57),vec3(1.03,0.98,0.92),smoothstep(0.065,0.48,grain));` :
          `// The eight fired-clay slots already identify individual tiles in both house meshes.
          diffuseColor.rgb *= mix(vec3(0.70,0.79,0.86),vec3(0.98,1.10,1.06),uKiln);`}
        }`);
    }
  };
}
