import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { waterU } from './water';

export interface World {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  sun: THREE.DirectionalLight;
  sunDir: THREE.Vector3;          // direction the light travels (three coords)
  canvas: HTMLCanvasElement;
  isPhone: boolean;
  /** phones: 0 = 1.5 px per CSS px, 1 = 1.25, 2 = 1.0 (adaptive) */
  readonly prStep: number;
  onFrame: Set<(dt: number, t: number) => void>;
  requestRender: () => void;
  /** a still picture covers the canvas: no idle redraws (an asked-for render still happens) */
  setCovered: (on: boolean) => void;
  /** row 64: the frame as it is now, held over the canvas (under the map stills and the UI) until lift() dissolves it */
  freeze: (ms?: number) => { ready: Promise<void>; lift: () => Promise<void> };
  refreshShadows: () => void;   // something that casts shadows moved or arrived
  setShadowFocus: (center: THREE.Vector3, radius: number) => void;
  sky: THREE.Object3D;            // hidden on foot when a panorama replaces it (walkpano.ts)
  clouds: THREE.Object3D;
  dispose: () => void;
}

// Blender light direction (x, y, z) -> three (x, z, -y)
export function fromBlenderDir(d: [number, number, number]): THREE.Vector3 {
  return new THREE.Vector3(d[0], d[2], -d[1]).normalize();
}

// AgX "Punchy" look, as Blender applies it (slope 1, power 1.35, saturation 1.4 in AgX log space); three ships the
// base look only. Patched into the shared chunk once, before the first shader is built.
if (!THREE.ShaderChunk.tonemapping_pars_fragment.includes('agxPunchy')) {
  THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment
    .replace('vec3 AgXToneMapping( vec3 color ) {', `vec3 agxPunchy( vec3 v ) {
	const vec3 lw = vec3( 0.2126, 0.7152, 0.0722 );
	float luma = dot( v, lw );
	v = pow( max( v, vec3( 0.0 ) ), vec3( 1.35 ) );
	return luma + 1.4 * ( v - luma );
}
vec3 AgXToneMapping( vec3 color ) {`)
    .replace('color = agxDefaultContrastApprox( color );', 'color = agxDefaultContrastApprox( color );\n\tcolor = agxPunchy( color );');
}

/** the on-screen sky tint (linear, before tone mapping), fitted to the phone hero still's sky */
export const SKY_TINT: [number, number, number] = [0.18, 0.155, 0.18];   // phone hero sky: 3D 136,168,197 vs still 142,166,192

export function createWorld(canvas: HTMLCanvasElement, sunDirBlender: [number, number, number]): World {
  const isPhone = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820;
  const renderer = new THREE.WebGLRenderer({
    canvas, antialias: true, powerPreference: 'high-performance',
    alpha: false, stencil: false, preserveDrawingBuffer: false,
  });
  // Kaiser 2026-12-07 ("the performance issues are too much"): a computer draws at most 1.5 device pixels per CSS pixel
  // (a 2x laptop screen at 1440x900 drew 5.2 M pixels a frame, now 2.9 M; antialiasing stays on).
  // Phones (row 62, Kaiser's S23 Ultra, DPR 3.5, "still a bit too much"): 1.5 too, now with antialiasing (it was off at
  // DPR >= 2.5 and drew 2x: 1.51 M pixels a frame at 412 px, now 0.85 M); if moving frames still run over 20 ms the
  // resolution steps down to 1.25, then 1.0, and back up once frames are quick again (PR_STEPS, adapt() below)
  const desktopRatio = Math.min(devicePixelRatio, 1.5);
  const PR_STEPS = isPhone ? [1.5, 1.25, 1.0] : [desktopRatio, desktopRatio * 0.65];
  let prStep = 0;
  const setPr = (k: number) => { prStep = k; renderer.setPixelRatio(Math.min(devicePixelRatio, PR_STEPS[k])); };
  setPr(0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // the same grade as the ground render (Blender AgX, look Punchy, exposure -0.15), so lit houses and the baked ground meet
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = Math.pow(2, -0.15);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#cfdbe3');
  scene.fog = new THREE.Fog(new THREE.Color('#d6dfe3'), 900, 4200);

  const camera = new THREE.PerspectiveCamera(38, 1, 0.3, 6000);

  const sunDir = fromBlenderDir(sunDirBlender);
  waterU.uSun.value.copy(sunDir).multiplyScalar(-1);
  // sky + environment (image-based light) from the same sun
  const sky = new Sky();
  sky.scale.setScalar(10000);
  const u = sky.material.uniforms;
  u['turbidity'].value = 2.2; u['rayleigh'].value = 1.1; u['mieCoefficient'].value = 0.004; u['mieDirectionalG'].value = 0.82;
  u['sunPosition'].value.copy(sunDir).multiplyScalar(-1);
  // the sky as the stills show it (deeper blue, darker): a tint on screen only; makeEnv lights the scene with the untinted
  // sky so the houses' light does not change (v13final2 light match, 2026-12-07)
  const skyK = new THREE.Vector3(...SKY_TINT); (sky.material.uniforms as Record<string, THREE.IUniform>).uSkyK = { value: skyK };
  sky.material.fragmentShader = 'uniform vec3 uSkyK;\n' + sky.material.fragmentShader.replace('gl_FragColor = vec4( texColor, 1.0 );', 'gl_FragColor = vec4( texColor * uSkyK, 1.0 );');
  const envScene = new THREE.Scene(); envScene.add(sky);
  // the sky light lives in a GPU render target: made here, and made again after a lost WebGL context is restored
  const makeEnv = () => {
    const pmrem = new THREE.PMREMGenerator(renderer); const keep = skyK.clone(); skyK.set(1, 1, 1);
    const old = scene.environment; scene.environment = pmrem.fromScene(envScene as unknown as THREE.Scene, 0.02).texture;
    pmrem.dispose(); if (old && old !== scene.environment) old.dispose(); skyK.copy(keep);
  };
  makeEnv();
  scene.environmentIntensity = 0.34;   // sky fill: shadow sides keep their depth (matched to the Cycles proof renders)
  scene.add(sky);
  sky.material.depthWrite = false;
  sky.frustumCulled = false;

  // a living sky: high fair-weather cloud drifting slowly from the west (a noise layer at 1.4 km, faded out well before
  // the far plane). The scene draws only when something changes, so between moves the clouds are redrawn five times a
  // second (each step is well under a pixel); hidden tabs draw nothing.
  const clouds = new THREE.Mesh(new THREE.PlaneGeometry(16000, 16000).rotateX(Math.PI / 2), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
    uniforms: { uT: { value: 0 }, uSun: { value: sunDir.clone().multiplyScalar(-1) } },
    vertexShader: `varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `varying vec3 vW; uniform float uT; uniform vec3 uSun;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int k = 0; k < 5; k++) { s += a * n(p); p = p * 2.03 + vec2(17.3, 9.1); a *= 0.5; } return s; }
      void main() {
        vec2 wind = vec2(uT * 2.2, uT * 0.6);
        vec2 p = (vW.xz + wind) / 2300.0;
        float d = fbm(p + 0.35 * vec2(fbm(p * 0.6 + 3.1), fbm(p * 0.6 - 7.7)));
        float c = smoothstep(0.50, 0.74, d);
        float lit = fbm(p + uSun.xz * 0.06) - d;                    // brighter on the sun side of each cloud
        vec3 col = mix(vec3(0.62, 0.68, 0.76), vec3(1.0, 0.985, 0.96), clamp(0.72 + lit * 3.0, 0.0, 1.0));
        float dist = length(vW.xz - cameraPosition.xz);
        float fade = 1.0 - smoothstep(2600.0, 5200.0, dist);
        gl_FragColor = vec4(col, c * 0.82 * fade);
        #include <colorspace_fragment>
      }`,
  }));
  clouds.position.y = 1400; clouds.frustumCulled = false; clouds.renderOrder = -1;
  scene.add(clouds);

  const sun = new THREE.DirectionalLight(new THREE.Color('#fff6ea'), 3.1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.00025;
  sun.shadow.normalBias = 0.035;
  sun.shadow.radius = 2.5;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(new THREE.Color('#dfe9f2'), new THREE.Color('#6b6a52'), 0.16);
  scene.add(hemi);

  const focus = new THREE.Vector3(); let focusR = 300;
  function setShadowFocus(center: THREE.Vector3, radius: number) {
    // snap to shadow texels so shadows do not crawl while moving
    const texel = (2 * radius) / sun.shadow.mapSize.x;
    focus.set(Math.round(center.x / texel) * texel, center.y, Math.round(center.z / texel) * texel);
    focusR = radius;
    const cam = sun.shadow.camera as THREE.OrthographicCamera;
    cam.left = -radius; cam.right = radius; cam.top = radius; cam.bottom = -radius;
    cam.near = 1; cam.far = radius * 2 + 800;
    cam.updateProjectionMatrix();
    sun.target.position.copy(focus);
    sun.position.copy(focus).addScaledVector(sunDir, -(radius + 400));
    sun.target.updateMatrixWorld(); sun.updateMatrixWorld();
    renderer.shadowMap.needsUpdate = true;
    requestRender();
  }

  const onFrame = new Set<(dt: number, t: number) => void>();
  let dirty = true; let raf = 0; let last = performance.now(); let alive = true; let lastDraw = 0;
  // idle: nothing moves on its own any more (see loop), so the scene holds still and
  // nothing is drawn until something changes (it redrew 30 times a second for as long as the page was open, also under
  // the drone still: 5.5 M triangles a frame, the laptop's fan and memory went with it - Kaiser 2026-12-07)
  let covered = false;
  let motion = false; let prevMotion = false; let ema = 16; let cpuEma = 4; let nSlow = 0; let nFast = 0; let lastStep = 0;
  function requestRender() { dirty = true; motion = true; }
  // phones: the time between two frames drawn back to back for a move (not the ambient cloud/water redraws). It steps
  // down only when the wait is the GPU's (the frame's own JS + draw submission under half the frame): fewer pixels do
  // nothing for a frame the CPU holds up, they would only cost sharpness
  function adapt(dtMs: number, now: number, cpuMs: number) {
    if (PR_STEPS.length < 2 || dtMs > 120) return;
    ema += (dtMs - ema) * 0.08; cpuEma += (cpuMs - cpuEma) * 0.08;
    nSlow = ema > 20 && cpuEma < ema * 0.5 ? nSlow + 1 : 0; nFast = ema < 12.5 ? nFast + 1 : 0;
    if (nSlow > 40 && prStep < PR_STEPS.length - 1 && now - lastStep > 2500) { setPr(prStep + 1); resize(); nSlow = 0; lastStep = now; }
    else if (nFast > 300 && prStep > 0 && now - lastStep > 10000) { setPr(prStep - 1); resize(); nFast = 0; lastStep = now; }
  }
  function refreshShadows() { renderer.shadowMap.needsUpdate = true; dirty = true; }
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const cw = Math.round(w * renderer.getPixelRatio()), ch = Math.round(h * renderer.getPixelRatio());
    if (canvas.width !== cw || canvas.height !== ch) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix();
      dirty = true;
    }
  }
  const ro = new ResizeObserver(resize); ro.observe(canvas);
  // the held frame (freeze): a full-screen quad of the copied pixels, passed through as they are (already graded)
  const fbSize = new THREE.Vector2(); let heldTex: THREE.FramebufferTexture | null = null; let heldSeq = 0;
  let held: { a: number; t0: number; ms: number; since: number } | null = null;
  const heldU = { uT: { value: null as THREE.Texture | null }, uA: { value: 1 } };
  const heldScene = new THREE.Scene(); const heldCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const heldQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: heldU, transparent: true, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform sampler2D uT; uniform float uA; varying vec2 vUv; void main() { gl_FragColor = vec4(texture2D(uT, vUv).rgb, uA); }' }));
  heldQuad.frustumCulled = false; heldScene.add(heldQuad);
  const previousPosition = new THREE.Vector3();
  const previousRotation = new THREE.Quaternion();
  let previousFov = camera.fov;
  let lastCameraMove = 0;
  let slowFrames = 0;
  let lastCpu = 0;
  function loop(now: number) {
    if (!alive) return;
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    for (const f of onFrame) f(dt, now / 1000);
    // Kaiser ~14:05 (2026-12-07): "the river doesn't have to move ... the trees don't have to move as well, since that
    // will affect performance". The water, the clouds and the plants stand still, so nothing moves on its own: the scene
    // is drawn only when something changes (a move, a load, a fade), never on an ambient clock. The clouds keep the one
    // shape they have at t = 0 (they drifted ~2 m/s at 1.4 km, too slow to see; only the redraws cost)
    if (covered && !held) return;
    if (!isPhone && !held) {
      const moved = !camera.position.equals(previousPosition) || !camera.quaternion.equals(previousRotation) || camera.fov !== previousFov;
      if (moved) {
        const elapsed = now - lastCameraMove;
        slowFrames = elapsed > 33 && elapsed < 250 ? slowFrames + 1 : 0;
        if (slowFrames >= 2 && prStep < PR_STEPS.length - 1) {
          setPr(prStep + 1); slowFrames = 0; dirty = true;
        }
        lastCameraMove = now;
        previousPosition.copy(camera.position); previousRotation.copy(camera.quaternion); previousFov = camera.fov;
      } else if (prStep > 0 && now - lastCameraMove > 220) {
        setPr(0); slowFrames = 0; dirty = true;
      }
    }
    if (dirty) {
      if (isPhone && motion && prevMotion) adapt(now - lastDraw, now, lastCpu);
      prevMotion = motion; motion = false;
      dirty = false; lastDraw = now;
      sky.position.copy(camera.position);
      clouds.position.x = camera.position.x; clouds.position.z = camera.position.z;
      renderer.render(scene, camera); lastCpu = performance.now() - now;   // this frame's JS + draw submission
      if (held) {
        if (held.t0 < 0 && performance.now() - held.since > 6000) held.t0 = performance.now();   // never stuck if a lift never comes
        if (held.t0 >= 0) { const k = Math.min(1, (performance.now() - held.t0) / held.ms); held.a = 1 - k * k * (3 - 2 * k); }
        heldU.uA.value = held.a;
        if (held.a > 0.001) { const ac = renderer.autoClear; renderer.autoClear = false; renderer.render(heldScene, heldCam); renderer.autoClear = ac; }
        if (held.t0 >= 0 && held.a <= 0.001) { held = null; document.body.classList.remove('held'); }
        else if (held.t0 >= 0 && held.a < 0.5) document.body.classList.remove('held');
        dirty = true;   // drawn every frame while held or fading
      }
    }
  }
  raf = requestAnimationFrame(loop);
  // keep going after a context loss; the browser restores it and three re-uploads everything
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); }, false);
  canvas.addEventListener('webglcontextrestored', () => {
    envScene.add(sky); makeEnv(); scene.add(sky);   // an object has one parent: lend the sky to the env scene
    renderer.shadowMap.needsUpdate = true; dirty = true;
  }, false);
  document.addEventListener('visibilitychange', () => { last = performance.now(); dirty = true; });

  setShadowFocus(new THREE.Vector3(0, -8.7, 200), focusR);
  return {
    renderer, scene, camera, sun, sunDir, canvas, isPhone, onFrame, requestRender, refreshShadows,
    get prStep() { return prStep; },
    setCovered(on: boolean) { covered = on; if (!on) requestRender(); }, setShadowFocus, sky, clouds,
    freeze(ms = 550) {
      // row 64: the frame as it is now is copied on the GPU (the drawing buffer's final pixels) and drawn over every new
      // frame until lift() fades it, inside the same render: it cannot reach the screen late, as a page overlay could
      sky.position.copy(camera.position); clouds.position.x = camera.position.x; clouds.position.z = camera.position.z;
      renderer.render(scene, camera);
      renderer.getDrawingBufferSize(fbSize);
      if (!heldTex || heldTex.image.width !== fbSize.x || heldTex.image.height !== fbSize.y) { heldTex?.dispose(); heldTex = new THREE.FramebufferTexture(fbSize.x, fbSize.y); heldU.uT.value = heldTex; }
      renderer.copyFramebufferToTexture(heldTex);
      const my = ++heldSeq; held = { a: 1, t0: -1, ms, since: performance.now() }; requestRender();
      document.body.classList.add('held');   // the tags wait under the held frame (explore.css)
      const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
      return { ready: Promise.resolve(), lift: () => new Promise<void>((res) => {
        if (my !== heldSeq || !held) { res(); return; }
        if (reduce) { held = null; document.body.classList.remove('held'); requestRender(); res(); return; }
        held.t0 = performance.now(); requestRender();
        setTimeout(res, ms + 40);
      }) };
    },
    dispose() { alive = false; cancelAnimationFrame(raf); ro.disconnect(); renderer.dispose(); },
  };
}
