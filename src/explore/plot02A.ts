import * as THREE from 'three';
import type { Estate } from './estate';
import { section1Benches } from './section1Benches';
import { loadPhoto } from './textures';

export const pilotId = 's1-02a';
const frame = (x: number, z: number, yaw: number) => new THREE.Vector4(x, z, Math.cos(yaw), Math.sin(yaw));
export const pilotU = {
  uHomeFrame: { value: new THREE.Vector4(1e6, 1e6, 1, 0) },
  uSeatFrame: { value: new THREE.Vector4() },
  uPilotBounds: { value: new THREE.Vector4() },
  uPilotRing: { value: Array.from({ length: 6 }, () => new THREE.Vector2()) },
  uPilotPath: { value: new THREE.Vector4() },
};
const reflection = { value: null as THREE.Texture | null };
const reflectionReady = { value: 0 };

export function configurePlot02A(estate: Estate) {
  const plot = estate.plots.find(p => p.id === pilotId);
  const bench = section1Benches.find(b => b.plot === pilotId);
  if (!plot?.house || plot.outline.length !== 6 || plot.path?.length !== 4 || !bench) return;
  const { pos, rotY } = plot.house;
  pilotU.uHomeFrame.value.copy(frame(pos[0], pos[2], rotY));
  pilotU.uSeatFrame.value.copy(frame(bench.x, bench.z, bench.yaw));
  const ring = pilotU.uPilotRing.value;
  plot.outline.forEach(([x, z], i) => ring[i].set(x, z));
  const box = new THREE.Box2().setFromPoints(ring);
  pilotU.uPilotBounds.value.set(box.min.x, box.min.y, box.max.x, box.max.y);
  const [a, b, c, d] = plot.path;
  pilotU.uPilotPath.value.set((a[0]+b[0])/2, (a[1]+b[1])/2, (c[0]+d[0])/2, (c[1]+d[1])/2);
}

export async function loadPlotReflection(url: string) {
  // A static eye-level capture beside 02A's front glazing, with this house hidden.
  const tex = await loadPhoto(url);
  tex.wrapT = THREE.ClampToEdgeWrapping;
  reflection.value = tex;
  reflectionReady.value = 1;
}

// All distances are metres. This is evaluated only on lawn pixels inside the small pilot bounds.
export const pilotLawnGLSL = `
uniform vec4 uPilotBounds, uHomeFrame, uSeatFrame, uPilotPath;
uniform vec2 uPilotRing[6];
float segmentDistance(vec2 p, vec2 a, vec2 b) {
  vec2 e = b-a;
  return length(p-a-e*clamp(dot(p-a,e)/max(dot(e,e),0.00001),0.0,1.0));
}
vec2 gardenLocal(vec2 p, vec4 frame) {
  vec2 d = p-frame.xy;
  return vec2(dot(d,vec2(frame.z,-frame.w)),dot(d,frame.wz));
}
float boxDistance(vec2 p, vec2 halfSize) { return length(max(abs(p)-halfSize,vec2(0.0))); }
vec3 plot02ALawn(vec3 c, vec2 p, float pathMask, float hedgeMask) {
  if (any(lessThan(p,uPilotBounds.xy)) || any(greaterThan(p,uPilotBounds.zw))) return c;
  bool inside = false;
  float fence = 100.0;
  vec2 a = uPilotRing[5];
  for (int i=0; i<6; i++) {
    vec2 b = uPilotRing[i];
    if ((a.y > p.y) != (b.y > p.y)) {
      if (p.x < (b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x) inside = !inside;
    }
    fence=min(fence,segmentDistance(p,a,b));
    a=b;
  }
  if (!inside) return c;
  // Broad moisture variations are anchored in the terrain. The existing grass photo supplies the blades.
  float moist = 0.64*wn(p*0.187 + vec2(5.3,-1.7)) + 0.36*wn(p*0.49 + vec2(1.0,9.0));
  float dry = 1.0-smoothstep(0.29,0.65,moist);
  vec3 vegetation = mix(vec3(0.75,0.93,1.06),vec3(1.25,1.06,0.86),dry);
  vec2 local = gardenLocal(p,uHomeFrame);
  // The limestone plinth is 8.1 x 8 m. The smaller rectangle follows the entrance steps.
  float foundation = min(boxDistance(local-vec2(0.0,-4.0),vec2(4.06,4.0)),
                         boxDistance(local-vec2(0.85,1.08),vec2(1.22,1.18)));
  float walkEdge = max(0.0, segmentDistance(p,uPilotPath.xy,uPilotPath.zw)-0.58);
  float breakup = wn(p*3.1+4.0);
  float worn = 1.0-smoothstep(0.03,0.19+0.20*breakup,min(walkEdge,foundation));
  vegetation = mix(vegetation,vec3(1.28,1.015,0.80),0.65*worn);
  vec2 seat = gardenLocal(p,uSeatFrame);
  float underSeat = exp(-2.2*dot(seat/vec2(1.08,0.48),seat/vec2(1.08,0.48)));
  float shelter = 0.36*exp(-foundation*3.4) + 0.26*underSeat
                + 0.25*hedgeMask*exp(-fence*1.6);
  float weight = smoothstep(0.0,0.32,fence)*(1.0-pathMask);
  return c*mix(vec3(1.0),vegetation*(1.0-min(0.48,shelter)),weight);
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
