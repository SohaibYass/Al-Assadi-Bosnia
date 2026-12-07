// Row 28 (approved 2026-12-06 ~21:00): on foot the raw valley is never shown. The estate and ~200 m around it stay 3D;
// beyond that a photoreal 360 panorama per section (rendered in Blender at the section's eye height) takes over, joined by
// haze: the near 3D fades into the panorama's own horizon colour between HAZE_NEAR and HAZE_FAR, and past HAZE_FAR every
// fogged material is cut (fog_fragment below), so the panorama shows through.
//
// Panoramas: media/site/pano/index.json
//   { "1": { "src": "sec1.webp", "yaw": 0, "at": [x, z] }, "2": {...}, "3": {...}, "placeholder": false }
//   src: equirectangular 2:1 (8192x4096 desktop is plenty; a 4096 copy as "src_phone" is used on phones if given).
//   yaw: degrees, turns the image about the vertical (0 = the image's centre column looks toward three -Z, i.e. north;
//        Blender: render with the panorama camera's rotation Z = 0 and set yaw only if it differs).
//   at:  where it was rendered (three x, z); default the section's centre. Only used to pick the nearest panorama.
//   haze: optional "#rrggbb" seam colour; default = the mean of the image's horizon band, measured on load.
// "placeholder": true -> only active with ?pano (so a stand-in can never ship by accident). ?nopano turns it off.
import * as THREE from 'three';
import type { World } from './world';

export const HAZE_NEAR = 150, HAZE_FAR = 260;
// HAZE_FAR is also the 3D radius on foot (the cut). The pano4 set eased its terrain out to 260 m and that eased band
// showed above a 260 m cut as a grey ribbon (hill south of section 2), so the cut stood at 300 m for a while; pano5
// (2026-12-07 ~13:00) eases 40-220 m only, real terrain from 220 m, made for this 260 m cut (pano_report cut_r 260).
// ?debug&panocut=m tries another radius.
const CUT = (() => { const q = new URLSearchParams(location.search); const v = parseFloat(q.get('panocut') ?? '');
  return q.has('debug') && v > 160 && v < 400 ? v : HAZE_FAR; })();
// the cut: only while a panorama is on (fog far < 400 m never happens otherwise: the map's fog ends at 4.2 km, walking
// without a panorama at 750 m)
// PANO_HAZE (v13final2 walk proof, 2026-12-07): how far the haze goes at the cut. The panorama is a render of the same
// terrain past 260 m, so a full haze washed a steep hill near section 2 into a flat band ending in a hard edge on the
// panorama's own (unhazed) slope; a light haze keeps the 3D slope's texture so it runs on into the picture.
// ?debug&panohaze=0..1 tries other values.
const PANO_HAZE = (() => { const q = new URLSearchParams(location.search); const v = parseFloat(q.get('panohaze') ?? '');
  return q.has('debug') && v >= 0 && v <= 1 ? v : 0.25; })();
// The cut and its haze go by straight-line distance from the eye (vFogDist), not three's view depth: with depth the cut
// line slid across a near hill as the walker turned (v13final2 walk proof, sec 2 south); by distance it is a fixed
// 260 m circle, as the panoramas are made (estate hidden within 320 m, terrain eased inside 260 m). The map's fog is unchanged.
if (!THREE.ShaderChunk.fog_fragment.includes('walkPanoCut')) {
  THREE.ShaderChunk.fog_pars_vertex += `
#ifdef USE_FOG
  varying float vFogDist;
#endif
`;
  THREE.ShaderChunk.fog_vertex += `
#ifdef USE_FOG
  vFogDist = length( mvPosition.xyz );
#endif
`;
  THREE.ShaderChunk.fog_pars_fragment += `
#ifdef USE_FOG
  varying float vFogDist;
#endif
`;
  THREE.ShaderChunk.fog_fragment = (`#if defined( USE_FOG ) && !defined( FOG_EXP2 )
  if ( fogFar < 400.0 && vFogDist > fogFar ) discard; // walkPanoCut
#endif
` + THREE.ShaderChunk.fog_fragment).replace('float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );',
    `float fogFactor = fogFar < 400.0 ? smoothstep( fogNear, fogFar, vFogDist ) * ${PANO_HAZE.toFixed(3)} : smoothstep( fogNear, fogFar, vFogDepth );`);
}

interface Spec { s: number; src: string; srcPhone?: string; yaw: number; at: [number, number]; haze?: string }
export interface WalkPano {
  /** true once index.json is read and at least one panorama is declared */
  readonly ready: boolean;
  /** show the nearest panorama for this spot; resolves to the seam colour (null: none, keep the normal walk fog) */
  enter(x: number, z: number): Promise<THREE.Color | null>;
  exit(): void;
}

export function createWalkPano(world: World, base: string, centres: { s: number; cx: number; cz: number }[], hide: THREE.Object3D[]): WalkPano {
  const q = new URLSearchParams(location.search);
  let specs: Spec[] = []; let ready = false;
  const idx: Promise<unknown> = q.has('nopano') ? Promise.resolve() : (
    fetch(`${base}site/pano/index.json`).then((r) => (r.ok ? r.json() : null)).then((j) => {
      if (!j || (j.placeholder && !q.has('pano'))) return;
      for (const c of centres) {
        const e = j[String(c.s)]; if (!e?.src) continue;
        specs.push({ s: c.s, src: e.src, srcPhone: e.src_phone, yaw: +(e.yaw ?? 0), at: e.at ?? [c.cx, c.cz], haze: e.haze });
      }
      ready = specs.length > 0;
    }).catch(() => { /* no panoramas: walking keeps the normal haze */ }));

  // one sphere, drawn first and OPAQUE (a transparent one would be drawn after the whole scene and cover it), never
  // fogged; its shader samples two panoramas by view direction and cross-fades them when the nearest one changes
  const u = { uA: { value: null as THREE.Texture | null }, uB: { value: null as THREE.Texture | null }, uMix: { value: 1 },
    uYawA: { value: 0 }, uYawB: { value: 0 } };
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1500, 64, 32), new THREE.ShaderMaterial({
    uniforms: u, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    vertexShader: `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec3 vDir; uniform sampler2D uA, uB; uniform float uMix, uYawA, uYawB;
      // equirect: the centre column looks toward -Z (north), east to its right, top = up
      vec2 eq(vec3 d, float yaw) { float c = cos(yaw), s = sin(yaw); d = vec3(c * d.x + s * d.z, d.y, -s * d.x + c * d.z);
        return vec2(atan(d.x, -d.z) / 6.2831853 + 0.5, asin(clamp(d.y, -1.0, 1.0)) / 3.1415927 + 0.5); }
      void main() { vec3 d = normalize(vDir);
        vec3 a = texture2D(uA, eq(d, uYawA)).rgb; vec3 b = texture2D(uB, eq(d, uYawB)).rgb;
        gl_FragColor = vec4(mix(a, b, uMix), 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  mesh.renderOrder = -10; mesh.frustumCulled = false; mesh.visible = false;
  mesh.onBeforeRender = (_r, _s, cam) => { mesh.position.copy(cam.position); mesh.updateMatrixWorld(); };
  world.scene.add(mesh);
  const cache = new Map<string, Promise<{ tex: THREE.Texture; haze: THREE.Color }>>();
  const loader = new THREE.ImageBitmapLoader(); loader.setOptions({ imageOrientation: 'flipY' });
  function load(sp: Spec) {
    const src = `${base}site/pano/${world.isPhone && sp.srcPhone ? sp.srcPhone : sp.src}`;
    let p = cache.get(src);
    if (!p) {
      p = loader.loadAsync(src).then((bmp: ImageBitmap) => {
        const tex = new THREE.Texture(bmp as unknown as HTMLImageElement); tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false;
        // no mipmaps: at the wrap (u 0|1) the mip level jumps and draws a dashed line; 8192 wide is ~1 px a screen px anyway
        tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
        // the seam colour: the mean of the horizon band (rows 48-52 %), unless given
        let haze = sp.haze ? new THREE.Color(sp.haze) : null;
        if (!haze) {
          const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d')!;
          g.drawImage(bmp, 0, 0, 256, 128); const d = g.getImageData(0, 61, 256, 6).data; let r = 0, gg = 0, b = 0;
          for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; }
          const n = d.length / 4; haze = new THREE.Color().setRGB(r / n / 255, gg / n / 255, b / n / 255, THREE.SRGBColorSpace);
        }
        return { tex, haze };
      });
      cache.set(src, p);
    }
    return p;
  }
  const nearest = (x: number, z: number) => {
    let best = specs[0], d0 = Infinity;
    for (const sp of specs) { const d = (x - sp.at[0]) ** 2 + (z - sp.at[1]) ** 2; if (d < d0) { d0 = d; best = sp; } }
    return best;
  };

  let tok = 0; let on = false; let cur: Spec | null = null; let fade = 1;
  const fog = () => world.scene.fog as THREE.Fog;
  const show = async (sp: Spec, instant: boolean) => {
    const { tex, haze } = await load(sp); if (!on) return null;
    // B is the one shown: the old B becomes A, the new panorama B, fading in from 0
    u.uA.value = instant ? tex : u.uB.value ?? tex; u.uYawA.value = instant ? THREE.MathUtils.degToRad(sp.yaw) : u.uYawB.value;
    u.uB.value = tex; u.uYawB.value = THREE.MathUtils.degToRad(sp.yaw);
    fade = instant ? 1 : 0; u.uMix.value = fade; mesh.visible = true;
    fog().color.copy(haze); world.requestRender();
    return haze;
  };
  // follow the walker: a section change cross-fades (0.6 s), with 20 m of hysteresis so the border doesn't flicker
  world.onFrame.add((dt: number) => {
    if (!on || !specs.length) return;
    if (fade < 1) { fade = Math.min(1, fade + dt / 0.6); u.uMix.value = fade; world.requestRender(); }
    const p = world.camera.position; const n = nearest(p.x, p.z);
    if (cur && n !== cur) {
      const dc = Math.hypot(p.x - cur.at[0], p.z - cur.at[1]), dn = Math.hypot(p.x - n.at[0], p.z - n.at[1]);
      if (dc - dn > 20) { cur = n; void show(n, false); }
    }
  });

  return {
    get ready() { return ready; },
    async enter(x, z) {
      const t = ++tok; await idx;   // a walk link can start before the index has arrived
      if (!ready || t !== tok) return null;   // none, or the walk ended meanwhile
      on = true; cur = nearest(x, z);
      for (const h of hide) h.visible = false;
      const f = fog(); f.near = HAZE_NEAR; f.far = CUT;
      const haze = await show(cur, true).catch(() => null);
      if (t !== tok) return null;
      if (!haze) { this.exit(); return null; }
      return haze;
    },
    exit() {
      tok++; on = false; cur = null; mesh.visible = false;
      for (const h of hide) h.visible = true;
      world.requestRender();
    },
  };
}
