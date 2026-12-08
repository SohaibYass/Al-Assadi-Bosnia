import { configurePlot02A } from './plot02A';
import { gardenFurniture } from './picnicTables';
import { riverDetails } from './riverbed';
import '../styles/tokens.css';
import './explore.css';
import '../styles/herohover.css';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { loadEstate, plotAt, isFocusedSection, type Estate, type Plot } from './estate';
import { createWorld } from './world';
import { createGround } from './ground';
import { createHouses, setHouseDetailNear } from './houses';
import { buildFences } from './fences';
import { applyRoadFences, loadRoadFences } from './roadfences';
import { Overview, type View } from './camera';
import { createUI } from './ui';
import { createStillNav } from './stillnav';
import { createWalk } from './walk';
import { BALL_TREES, createExtras, loadExtraGroup, setPoolCut } from './extras';
import { loadShell, type Shell } from './shell';
import { createWalkPano } from './walkpano';
import { afterFirstFrame, scenerySchedule, uploadIdle } from './textures';
import { buildGarden, gardenU, sectionPerimeters } from './garden';
import { makeRiverDepth, waterU } from './water';
import { createHover } from './hover';
import { streetLampPosts, streetDetails } from './streets';
import { createPlants, loadTrunks, type ExtraPlant, type Plants } from './plants';
import { loadPbr, pbrU, pbrStats } from './pbr';
import { loadSurfaces } from './surfaces';
import { joinBridge } from './bridgejoin';
import { loadWalkCut, setWalkCut, WALKCUT_OFF } from './walkcut';
import { backdropU, setBackdrop, orderBackdrop, stillVP, loadStillTexture, type BackdropStill } from './backdrop';
import { takeHandOff, heroView, stillView, stillSrc, loadPicture, heroToStill, overlay as heroOverlay, fadeOut } from './herocam';

// the map's haze (v13final2 light match, 2026-12-07): the whole-estate still shows the far mountains nearly clear, the
// section stills show more haze at 1-2 km; one linear fog cannot do both, so the estate view (place 0, the hero camera)
// gets a lighter, bluer haze that reaches further, and the sections keep the haze they had
const FOG_SECTION = { c: new THREE.Color('#d6dfe3'), n: 900, f: 4200 };
const FOG_ESTATE = { c: new THREE.Color('#8a9fae'), n: 1200, f: 9000 };
function overviewFog(fog: THREE.Fog, place: number) { const k = place ? FOG_SECTION : FOG_ESTATE; fog.color.copy(k.c); fog.near = k.n; fog.far = k.f; }
/** the canvas grade follows the place too (explore.css #scene) */
const markPlace = (place: number) => { document.body.dataset.place = String(place); };

const ASSETS = new URL('media/', document.baseURI).href;

// Project the live section perimeter into the still's own frame. SVG slice and
// the picture's object-fit: cover then apply the same crop at every viewport size.
function drawLoadingBoundary(image: HTMLImageElement, section: number, groundY: number) {
  const tall = image.dataset.shape === 'tall';
  const [width, height] = tall ? [900, 1600] : [1600, 900];
  const view = stillView(section, tall, width, height, groundY);
  if (!view) return;
  const vp = stillVP(view.pos, view.target, view.fov, width / height, view.shift);
  const point = new THREE.Vector3();
  const points = sectionPerimeters[section - 1].map(([x, z]) => {
    point.set(x, groundY, z).applyMatrix4(vp);
    return [((1 + point.x) * width / 2).toFixed(2), ((1 - point.y) * height / 2).toFixed(2)].join(',');
  });
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'loading-boundary');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
  svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
  const outline = document.createElementNS(ns, 'polygon');
  outline.setAttribute('points', points.join(' '));
  svg.append(outline);
  image.after(svg);
}

async function main() {
  // from the home hero (row 23): its picture covers the load, then fades into the 3D at the same camera
  const entryPicture = document.querySelector<HTMLImageElement>('#section-entry-picture');
  const directSection = Number(entryPicture?.dataset.section ?? 0);
  const handoff = takeHandOff();
  const heroH = directSection ? null : handoff;
  const heroImg = heroH ? heroOverlay(heroH.src) : null;
  // row 26: the clicked section's still loads alongside the model; with it, hero -> still -> 3D at the still's camera
  const qs = new URLSearchParams(location.search);
  const stillUrl = heroH ? stillSrc(heroH.s, heroH.tall, qs.has('debug') && qs.has('herocam')) : null;
  const stillP = stillUrl ? loadPicture(stillUrl) : Promise.resolve(null);
  const canvas = document.getElementById('scene') as HTMLCanvasElement;
  const ui = createUI();
  ui.progress(0.02, 'Preparing the valley');
  const gl = document.createElement('canvas').getContext('webgl2');
  // fetch and start the model decoder now, alongside the first files, not after the first model has arrived
  const draco = gl ? new DRACOLoader().preload() : null;
  let estate: Estate;
  let roadF: ReturnType<typeof loadRoadFences> = Promise.resolve(null);
  let meta: { box: [number, number, number, number, number]; sun_dir: [number, number, number] };
  let shell: Shell | null = null;
  try {
    roadF = loadRoadFences();   // the main-road fences of the final model (v13), applied once the ground is there
    // row 64: the backdrop shell (13 KB) replaces the 3D valley; it also lists the ground tiles worth loading
    [estate, meta, shell] = await Promise.all([loadEstate(), fetch(`${ASSETS}ground/ground.json`).then((r) => r.json()),
      loadShell(new URL('data/shell.json', document.baseURI).href).catch((e) => { console.warn('shell', e); return null; })]);
  } catch (e) { heroImg?.remove(); document.querySelectorAll('.hero-handoff').forEach((n) => n.remove()); ui.fail(String(e)); return; }
  if (!gl || !draco) { ui.noWebGL(estate); return; }

  if (entryPicture) drawLoadingBoundary(entryPicture, directSection, estate.lawnY);
  const world = createWorld(canvas, meta.sun_dir);
  // row 64: the estate edge (a 1024 px map, ~30 KB): the 3D ends there in every view, so it is part of the first view
  const cutP = loadWalkCut(ASSETS);
  if (world.isPhone) setHouseDetailNear(45);   // row 62: full-detail houses within 45 m on phones (95 m on computers)
  // the valley is never shown raw: the section stills are projected onto it (backdrop.ts); loading starts now, alongside
  // the model. Still shape: the hero hand-off's, else this screen's. ?nobackdrop for comparisons.
  const bdTall = heroH ? heroH.tall : matchMedia('(max-aspect-ratio: 4/5)').matches;
  const bdDebug = qs.has('debug') && (qs.has('herocam') || qs.has('backdrop'));
  // the Draco decoder is bundled and self-hosted by three's own URLs (started above)
  const ktx2 = new KTX2Loader().detectSupport(world.renderer);   // GPU-compressed textures (transcoder bundled, self-hosted)
  const loader = new GLTFLoader().setDRACOLoader(draco).setKTX2Loader(ktx2);

  let pGround = 0, pHouses = 0;
  const report = () => ui.progress(0.05 + (directSection ? 0.40 : 0.60) * pGround + (directSection ? 0.15 : 0.30) * pHouses, pGround < 1 ? 'Laying out the ground' : 'Placing the houses');
  // the sharp ground render's box in scene coordinates (Blender x, y -> three x, -z)
  const [bx0, by0, bt, bnx, bny] = meta.box;
  const sharpBox: [number, number, number, number] = [bx0, -(by0 + bt * bny), bx0 + bt * bnx, -by0];
  const backdropViews: Record<number, THREE.Matrix4> = {};
  const backdropImages = new Map<number, Promise<void>>();
  const backdrops: BackdropStill[] = [];
  let preferredBackdrop = directSection || heroH?.s || 0;
  function prioritiseBackdrop(s: number) {
    preferredBackdrop = s;
    const i = backdrops.findIndex(b => b.key === String(s));
    if (i >= 0) orderBackdrop(i);
  }
  function prepareBackdrop(s: number, picture?: HTMLImageElement): Promise<void> {
    if (qs.has('nobackdrop')) return Promise.resolve();
    const cached = backdropImages.get(s);
    if (cached) return cached;
    const aspect = bdTall ? 9 / 16 : 16 / 9;
    const view = s ? stillView(s, bdTall, aspect * 1000, 1000, estate.lawnY)
      : heroView(bdTall, aspect * 1000, 1000, estate.lawnY);
    const src = s ? stillSrc(s, bdTall, bdDebug) : bdDebug && qs.get('bdhero') === 'cg' && !bdTall
      ? 'media/site/check/hero_c_wide_cg.webp' : `media/site/hero_c_${bdTall ? 'tall' : 'wide'}.webp`;
    if (!src || !view) return Promise.resolve();
    const vp = stillVP(view.pos, view.target, view.fov!, aspect, view.shift);
    const pending = loadStillTexture(src, world.renderer, picture).then(tex => {
      if (!tex) { backdropImages.delete(s); return; }
      backdropViews[s] = vp;
      backdrops.push({ key: String(s), tex, vp });
      setBackdrop(backdrops, sharpBox);
      if (document.body.dataset.mode === 'walk') backdropU.uBdOn.value = 0;
      prioritiseBackdrop(preferredBackdrop);
      world.requestRender();
      if (qs.has('debug')) (window as any).__backdrop = { n: backdrops.length, tall: bdTall,
        secs: backdrops.map(b => +b.key).filter(Boolean), hero: !!backdropViews[0] };
    });
    backdropImages.set(s, pending);
    return pending;
  }
  const terrainCoverage = qs.has('nobackdrop') ? Promise.resolve() :
    loadStillTexture(`${ASSETS}ground/valley_coverage.webp`, world.renderer).then(texture => {
      if (!texture) return;
      backdropU.uVal.value = texture;
      backdropU.uBdTerrainReady.value = 1;
      world.requestRender();
    });
  const firstBackdrop = Promise.all([prepareBackdrop(preferredBackdrop, entryPicture ?? undefined), terrainCoverage]);
  let ground: Awaited<ReturnType<typeof createGround>>, houses: Awaited<ReturnType<typeof createHouses>>;
  let bridge: THREE.Object3D | null = null;
  try {
  // each part's shaders are compiled (in parallel, KHR_parallel_shader_compile) and its textures uploaded the moment it
  // arrives, while the rest is still downloading: on a cold visit the 'Almost there' step used to compile everything at
  // the end (round 2: 'Almost there' still showing past 2 s). The final compile below then finds every program cached.
  const warm = async <T extends { group?: THREE.Object3D } | THREE.Object3D | null>(x: T): Promise<T> => {
    const o = !x ? null : (x as THREE.Object3D).isObject3D ? (x as THREE.Object3D) : (x as { group?: THREE.Object3D }).group ?? null;
    if (o) {
      try {
        const seen = new Set<unknown>();
        o.traverse((n) => { const m = (n as THREE.Mesh).material; if (!m) return;
          for (const mat of Array.isArray(m) ? m : [m]) for (const v of Object.values(mat)) {
            const t = v as THREE.Texture; if (t && t.isTexture && !seen.has(t.source)) { seen.add(t.source); world.renderer.initTexture(t); } } });
        await world.renderer.compileAsync(o, world.camera, world.scene);
      } catch { /* the final compile covers it */ }
    }
    return x;
  };
  configurePlot02A(estate);
  [ground, houses, bridge] = await Promise.all([
    createGround(loader, { base: ASSETS, box: meta.box, renderer: world.renderer, tileMax: world.isPhone ? 1024 : undefined, only: shell?.tiles,
      flat: { polys: estate.plots.filter((p) => p.kind !== 'house').map((p) => p.outline as [number, number][]), y: estate.lawnY,
        levelParcel: estate.plots.find(p => p.id === 's1-12_13')?.outline } }, (f) => { pGround = f; report(); }).then(warm),
    createHouses(estate, loader, `${ASSETS}houses/`, async detail => {
      await uploadIdle(world.renderer, detail);
      await world.renderer.compileAsync(detail, world.camera, world.scene);
    }, world.refreshShadows, (f) => { pHouses = f; report(); }).then(warm),
    // the bridge too (0.4 MB): the ground render is black under it (16 % of its box) and it used to come last, after the
    // plants and the house detail, so the crossing showed a black wedge for the first seconds (preview self-check 12-07)
    loadExtraGroup(loader, ASSETS, 'bridge').catch(() => null).then(warm),
  ]);
  } catch (e) { heroImg?.remove(); document.querySelectorAll('.hero-handoff').forEach((n) => n.remove()); ui.fail('A part of the 3D model could not be downloaded. Check the connection and try again.'); console.warn(e); return; }
  applyRoadFences(estate, await roadF, (x, z) => ground.heightAt(x, z));   // road-edge fences, gates in line, pool screen 1.88 m
  setPoolCut(estate.poolCut);   // the pool model's old screen run is hidden where it stood (extras.ts)
  const fences = buildFences(estate);
  // row 62 (phones): fences cast no live shadow (0.54 M triangles in every shadow pass; the ground's own render has their
  // shadows baked in, and they still receive the houses' shadows)
  if (world.isPhone) fences.group.traverse((o) => { o.castShadow = false; });
  world.scene.add(ground.group, houses.group, fences.group);
  world.scene.add(streetDetails((x, z) => ground.heightAt(x, z), world.sunDir));
  await cutP;
  if (shell) world.scene.add(shell.mesh);
  if (bridge) {   // its end pieces ease down onto the road (bridgejoin.ts)
    const j = joinBridge(bridge, (x, z) => ground.heightAt(x, z)); if (qs.has('debug')) (window as any).__bridgeJoin = j;
    world.scene.add(bridge);
  }
  const hillAt = shell ? shell.heightAt : null;   // keeps the map camera out of the hills

  // compile every shader and upload every texture before the first visible frame (no hitch on first turn)
  ui.progress(directSection ? 0.61 : 0.97, directSection ? `Preparing Section ${directSection}` : 'Almost there');
  const ov = new Overview(world.camera, canvas, () => world.requestRender());
  const est = estateBox(estate);
  // the estate view is the angle-C hero still's own camera (the top session, 2026-12-06 ~22:40, Kaiser's "never show the
  // raw valley"): seen from there the hero still covers the whole valley ring as backdrop, so the overview shows no haze
  // and no raw photo. Same lens as the still; flights back to it land on that lens (camera.ts View.fov)
  const portrait = innerWidth / innerHeight < 0.9;
  const home: View = heroView(bdTall, innerWidth, innerHeight, estate.lawnY);
  world.camera.fov = home.fov!; world.camera.updateProjectionMatrix(); ov.setShift(home.shift ?? [0, 0]);
  addEventListener('resize', () => requestAnimationFrame(() => ov.setShift(ov.shift)));   // the view offset is in px
  world.camera.position.copy(home.pos); ov.controls.target.copy(home.target); world.camera.lookAt(home.target); ov.controls.update();
  let overTop: Promise<HTMLImageElement> | null = null;   // the picture the 3D cross-fades out of
  if (heroH && heroImg) {
    const still = await Promise.race([stillP, new Promise<null>((r) => setTimeout(() => r(null), 4000))]);
    const sv = still ? stillView(heroH.s, heroH.tall, innerWidth, innerHeight, estate.lawnY) : null;
    if (still && sv) {   // the transition plays now, over the hero, while the 3D finishes underneath at the still's camera
      overTop = heroToStill(heroImg, still, `${heroH.s}-${heroH.tall ? 'tall' : 'wide'}`);
      world.camera.fov = sv.fov; world.camera.updateProjectionMatrix();
      world.camera.position.copy(sv.pos); ov.controls.target.copy(sv.target); world.camera.lookAt(sv.target); ov.controls.update(); ov.setShift(sv.shift ?? [0, 0]);
      if (qs.has('debug')) (window as any).__stillView = sv;
    }
  }
  if (heroH && !overTop) {
    const v = heroView(heroH.tall, innerWidth, innerHeight, estate.lawnY);
    world.camera.fov = v.fov; world.camera.updateProjectionMatrix(); ov.setShift(v.shift ?? [0, 0]);
    world.camera.position.copy(v.pos); ov.controls.target.copy(v.target); world.camera.lookAt(v.target); ov.controls.update();
    if (new URLSearchParams(location.search).has('debug')) (window as any).__heroView = v;
  }
  if (directSection) {
    const view = stillView(directSection, bdTall, innerWidth, innerHeight, estate.lawnY);
    if (view) ov.jumpTo(view);
  }
  houses.update(world.camera.position);
  await Promise.race([firstBackdrop, new Promise<void>(resolve => setTimeout(resolve, 6000))]);
  ov.place = directSection || (overTop && heroH ? heroH.s : 0);
  const bdOrder = () => {
    if (ov.flying || preferredBackdrop === ov.place) return;
    prioritiseBackdrop(ov.place);
  };
  await world.renderer.compileAsync(world.scene, world.camera);
  world.setShadowFocus(home.target, 360);
  world.requestRender();

  const walk = createWalk(world, estate, ground, fences, houses);
  if (bridge) walk.setDeck(bridge);   // on foot over the water only where the deck is
  const hover = createHover();
  // KAISER RULE 2026-12-07: the estate overview is the fixed hero still (stillnav.ts); the 3D only opens at a section.
  // ?freemap keeps the old free 3D overview for checks.
  // The estate overview is a photograph. Start optional scene upgrades after the first
  // section is revealed, or when a walk or tour needs them.
  const scenery = scenerySchedule(() => ov.flying);
  let releaseDetails!: () => void;
  const firstReveal = new Promise<void>(resolve => { releaseDetails = resolve; });
  const nav = qs.has('freemap') ? undefined : createStillNav({
    ov, camera: world.camera, lawnY: estate.lawnY, go: (s) => ui.goSection(s),
    secLabel: (s) => `${estate.sections[String(s)]?.houses ?? ''} homes, tap to explore`,
    place: (s, flash = true) => { ov.place = s; markPlace(s); if (document.body.dataset.mode !== 'walk') overviewFog(world.scene.fog as THREE.Fog, s); bdOrder(); houses.update(world.camera.position); if (s && flash) hover.flash(s, 2300); world.requestRender(); },
    startAtHome: !directSection && !(overTop && heroH?.s),
    settle: (s, immediate) => ui.settleSection(s, immediate), covered: on => world.setCovered(on),
    prepareBackdrop, revealed: releaseDetails,
  });
  let panoP: Promise<unknown> = Promise.resolve();   // row 64: the walk's panorama (ui waits for it under the dissolve)
  const app = { world, estate, ground, houses, ov, walk, ui, home, est, hover, nav, panoReady: () => panoP };
  ui.attach(app);
  walk.setHouseSpot(ui.houseSpot);
  loadTrunks(ASSETS).then((t) => walk.setTrunks([...t, ...streetLampPosts]), (e) => { console.warn('trunks', e); walk.setTrunks(streetLampPosts); });   // tree trunks stop the walker   // on foot, a tap on a house glides to just in front of it, facing it
  if (new URLSearchParams(location.search).has('debug')) { (window as any).__valora = app; (window as any).__THREE = THREE; }
  if (new URLSearchParams(location.search).has('debug')) (window as any).__gardenU = gardenU;
  if (qs.has('debug')) (window as any).__waterU = waterU;
  if (qs.has('debug')) (window as any).__stillViewOf = (s: number) => stillView(s, matchMedia('(max-aspect-ratio: 4/5)').matches, innerWidth, innerHeight, estate.lawnY);

  let mode: 'overview' | 'walk' = 'overview';
  const shadowAt = new THREE.Vector3(Infinity, 0, 0);
  let riverGroup: THREE.Group | undefined;
  let plants: Plants | null = null;
  world.onFrame.add((dt, now) => {
    const riverView = ui.activeSection === 1 || ui.activeSection === 3;
    if (riverView && !riverGroup && estate.river?.length) {
      const first = estate.sections['1'].bbox;
      const third = estate.sections['3'].bbox;
      makeRiverDepth(estate.river, Math.min(first[0], third[0]) - 8, Math.max(first[2], third[2]) + 8);
      riverGroup = riverDetails(estate.river, estate.lawnY + 0.025, estate.amenities?.bridge_box);
      world.scene.add(riverGroup);
    }
    waterU.uRiverOn.value = riverView && riverGroup ? 1 : 0;
    if (riverGroup) riverGroup.visible = waterU.uRiverOn.value === 1;
    if (hover.update(dt, mode === 'overview' && isFocusedSection(ov.place) ? ov.place : 0)) world.requestRender();
    plants?.update(world.camera.position, now);
    if (ground.setFlightDetail(mode === 'overview' && ov.flying && world.camera.position.y > estate.lawnY + 35)) world.requestRender();
    if (mode === 'walk') {
      if (walk.update(dt)) world.requestRender();
      if (houses.update(world.camera.position)) world.requestRender();
      if (shadowAt.distanceTo(world.camera.position) > 6) { shadowAt.copy(world.camera.position); world.setShadowFocus(world.camera.position, 70); }
      return;
    }
    if (ov.update()) {
      const c = world.camera.position; const h = hillAt?.(c.x, c.z);
      if (h != null && c.y < h + 14) { c.y = h + 14; world.camera.lookAt(ov.controls.target); }
      world.requestRender();
    }
    if (houses.update(world.camera.position)) world.requestRender();
    bdOrder();
    const t = ov.controls.target; const d = world.camera.position.distanceTo(t);
    const r = Math.min(380, Math.max(60, d * 0.9));
    // The ground has baked shadows. Reframe the live shadow map once the aerial flight lands.
    if (!ov.flying && (shadowAt.distanceTo(t) > r * 0.15 || Math.abs((world.sun.shadow.camera as THREE.OrthographicCamera).right - r) > r * 0.25)) {
      shadowAt.copy(t); world.setShadowFocus(t, r);
    }
    ui.frame();
  });
  // on foot the hills behind the houses are close: a nearer, muted haze sets them back as distance (the photo is ~1 m a
  // pixel, too soft to show sharp at 300 m); the map keeps the clear far haze
  const fog = world.scene.fog as THREE.Fog; overviewFog(fog, ov.place); markPlace(ov.place);   // the start: whichever place the page opened on
  const fogWalk = { c: new THREE.Color('#a3afb2'), n: 40, f: 750 };
  // row 28: on foot, a 360 panorama per section replaces the sky and the valley, joined by haze (walkpano.ts)
  const pano = createWalkPano(world, ASSETS, Object.entries(estate.sections).map(([s, v]) => ({ s: +s, cx: (v.bbox[0] + v.bbox[2]) / 2, cz: (v.bbox[1] + v.bbox[3]) / 2 })),
    [world.sky, world.clouds]);
  let panoRun = 0; let bdOnSaved: number | null = null;
  ui.onMode((m) => {
    scenery.activity(); releaseDetails();
    mode = m; ov.controls.enabled = m === 'overview' && !ov.flying;
    if (m === 'walk') { fog.color.copy(fogWalk.c); fog.near = fogWalk.n; fog.far = fogWalk.f; } else overviewFog(fog, ov.place);
    const run = ++panoRun;
    // row 64: on foot nothing is drawn past the estate edge but the panorama (the shell wears map stills, taken from high up)
    if (shell) shell.mesh.visible = m !== 'walk';
    if (m === 'walk') {
      const p = world.camera.position;
      panoP = pano.enter(p.x, p.z).then((haze) => {
        if (run !== panoRun) return;
        if (!haze) { fog.color.copy(fogWalk.c); fog.near = fogWalk.n; fog.far = fogWalk.f; world.requestRender(); return; }
        // v13final2 walk proof (2026-12-07): the overview stills projected on the near valley ring are taken from high
        // up; on foot the slopes they don't see (the hill south of section 2, inside the 260 m cut) were filled with
        // their pale far haze, a white band over the hill. With the panorama on, the ring shows its own photo.
        if (bdOnSaved === null) bdOnSaved = backdropU.uBdOn.value;
        backdropU.uBdOn.value = 0;
        // row 64: the last metres of ground before the estate edge take the panorama's haze
        if (!WALKCUT_OFF) setWalkCut(true);
        world.requestRender();
      });
    } else {
      pano.exit();
      setWalkCut(false);
      if (bdOnSaved !== null) { backdropU.uBdOn.value = bdOnSaved; bdOnSaved = null; }
    }
    world.requestRender();
  });

  // picking: a click (not a drag) on a plot or house opens its card
  let down: { x: number; y: number; t: number } | null = null;
  canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  canvas.addEventListener('pointerup', (e) => {
    if (!down || mode !== 'overview') return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y); const held = performance.now() - down.t; down = null;
    if (moved > 6 || held > 600) return;
    const p = pick(e.clientX, e.clientY);
    if (isFocusedSection(ov.place) && p && p.section !== ov.place) return;
    if (p) ui.openPlot(p, { fly: true }); else ui.closePlot();
  });
  // mouse hover: far out (the estate view) the section under the cursor lights up and lifts; closer, the plot does
  let hoverXY: { x: number; y: number } | null = null; let hoverRaf = 0;
  const clearHover = () => { hover.section(0); hover.plot(null); ui.hoverAt(null, 0); };
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || e.buttons) return;
    hoverXY = { x: e.clientX, y: e.clientY };
    if (hoverRaf) return;
    hoverRaf = requestAnimationFrame(() => {
      hoverRaf = 0; if (!hoverXY || mode !== 'overview' || ov.flying) { clearHover(); return; }
      const hit = pick(hoverXY.x, hoverXY.y, true);
      const p = isFocusedSection(ov.place) && hit?.section !== ov.place ? undefined : hit;
      const far = !isFocusedSection(ov.place) && world.camera.position.distanceTo(ov.controls.target) > 420;
      const sec = p && far ? p.section : 0;
      hover.section(sec); hover.plot(p && !far && p.kind === 'house' ? p : null); ui.hoverAt(p && !far ? p : null, sec);
      canvas.style.cursor = p ? 'pointer' : '';
    });
  });
  canvas.addEventListener('pointerleave', () => { hoverXY = null; clearHover(); canvas.style.cursor = ''; });
  canvas.addEventListener('pointerdown', () => { canvas.style.cursor = ''; });
  const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2();
  function pick(x: number, y: number, groundOnly = false): Plot | undefined {
    const r = canvas.getBoundingClientRect();
    ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, world.camera);
    const hits = ray.intersectObjects(groundOnly ? ground.meshes : [houses.group, ground.group], !groundOnly);
    for (const h of hits) {
      const p = plotAt(estate, h.point.x, h.point.z);
      if (p) return p;
    }
    return undefined;
  }
  // Optional scenery yields to user input. Load facilities before the fine material maps.
  async function otherBackdrops() {
    for (const section of [0, 1, 2, 3]) {
      await scenery.nextBatch();
      await prepareBackdrop(section);
    }
  }
  const loadScenery = async (nextBatch: () => Promise<void>) => {
    await nextBatch();
    await ground.upgrade(nextBatch).then(world.requestRender).catch(e => console.warn('upgrade', e));
    await nextBatch();
    try {   // lawn detail, plot tones, planting strips and paths (one small map drawn here, no download)
      const gt = buildGarden(estate, sharpBox, matchMedia('(pointer: coarse)').matches);
      world.renderer.initTexture(gt); gardenU.uGarden.value = gt; gardenU.uGardenOn.value = 1; world.requestRender();
      if (new URLSearchParams(location.search).has('debug')) (window as any).__garden = gardenU;
    } catch (e) { console.error('garden', e); }
    await nextBatch();
    if (directSection) ui.progress(0.70, 'Planting the landscape');
    try {   // gardens and trees (plants.ts): ~0.2 MB layout + the plant pictures, after the first view
      // outside the sharp render there is no tile under a tree: take the valley's own surface there (00:40, the street
      // trees where the road leaves the box stood at lawn height over a falling valley and smeared in the phone hero)
      const valleyAt = (x: number, z: number) => shell?.heightAt(x, z) ?? null;   // row 64: past the edge they are cut anyway
      // the pool's six planter olives were round ball crowns: tree_small_02 in the same planters, as in the final bake
      // (peer 12-07). Measured from others_pool.glb (olive trunk clusters); the olive meshes are hidden (extras.ts)
      // + the restaurant's and the s1 shared garden's ball trees: all tree_small_02 as in the final model (extras.ts BALL_TREES)
      const POOL_TREES: ExtraPlant[] = BALL_TREES.map((b, i) => ({ kind: 'tree', v: 0, x: b.x, z: b.z, h: b.h, rot: i * 1.7 }));
      const pl = await createPlants(ASSETS, estate, world, houses.footprint, (x, z) => ground.heightAt(x, z) ?? valleyAt(x, z), POOL_TREES, nextBatch);
      await uploadIdle(world.renderer, pl.group, nextBatch);
      await nextBatch();
      await world.renderer.compileAsync(pl.group, world.camera, world.scene);
      await nextBatch(); world.scene.add(pl.group); plants = pl; world.requestRender();
      if (new URLSearchParams(location.search).has('debug')) (window as any).__plants = pl;
    } catch (e) { console.error('plants', e); }
    await nextBatch();
    if (directSection) ui.progress(0.78, 'Preparing site details');
    const extras = await createExtras(loader, ASSETS, world, sharpBox, bridge ? ['bridge'] : [], nextBatch).catch(() => null);
    if (new URLSearchParams(location.search).has('debug')) (window as any).__extras = extras;
    if (extras) {
      // compile while the group is visible but not yet in the scene (compile skips hidden objects), then add it
      const br = extras.group.getObjectByName('extras_bridge');   // only if it missed the first view
      if (br) { const j = joinBridge(br, (x, z) => ground.heightAt(x, z)); if (new URLSearchParams(location.search).has('debug')) (window as any).__bridgeJoin = j; }
      extras.group.add(await gardenFurniture(ASSETS, ground.heightAt, world.sunDir));
      await uploadIdle(world.renderer, extras.group, nextBatch);
      await nextBatch();
      await world.renderer.compileAsync(extras.group, world.camera, world.scene);
      await nextBatch();
      world.scene.add(extras.group); world.refreshShadows();
      walk.setPickables(extras.group.children.filter((o) => !o.name.startsWith('valley')));   // a click on the pool or the restaurant walks up to it
      if (!bridge) walk.setDeck(extras.group.getObjectByName('extras_bridge') ?? null);
    }
    await nextBatch();
    // real materials (pbr.ts): 23 texture sets, ~6.5 MB desktop / 1.7 MB phone, decoded in idle moments; they fade in
    if (directSection) ui.progress(0.85, 'Finishing surface materials');
    const pbrDone = new URLSearchParams(location.search).get('pbr') === '0' ? Promise.resolve()   // ?pbr=0: the before picture
      : loadSurfaces(ASSETS, new URL('data/', document.baseURI).href, matchMedia('(pointer: coarse)').matches, world.renderer, nextBatch)
        .catch((e) => console.warn('surfaces', e))
        .then(() => loadPbr(ASSETS, matchMedia('(pointer: coarse)').matches, world.renderer, () => world.requestRender(), nextBatch))
        .catch((e) => console.error('pbr', e));
    if (new URLSearchParams(location.search).has('debug')) Object.assign(window as any, { __pbr: pbrU, __pbrStats: pbrStats, __pbrDone: pbrDone });
    await pbrDone;
  };
  // first arrival (no shared link, once per visit): the view opens low and wide over the valley floor and rises and
  // swings round onto the estate on the site's one curve. Any touch, drag or wheel takes over at once (ui cancels the
  // flight); reduced motion skips it.
  const link = location.hash.length > 1 || ['plot', 'section', 'walk', 'view'].some((k) => new URLSearchParams(location.search).get(k));
  // 2026-12-06 ~22:40: off unless asked for (?arrive). It opened low and wide over the valley floor, outside every still,
  // where only raw terrain or haze can be drawn ("never show the raw valley"); the site opens on the hero camera instead
  const arrive = !nav && !link && new URLSearchParams(location.search).has('arrive') && !matchMedia('(prefers-reduced-motion: reduce)').matches && !sessionStorage.getItem('valora.arrived');
  if (arrive) {
    sessionStorage.setItem('valora.arrived', '1');
    const off = new THREE.Vector3().subVectors(home.pos, home.target);
    const r = off.length(); const az = Math.atan2(off.x, off.z) - THREE.MathUtils.degToRad(38);
    const el = THREE.MathUtils.degToRad(13);
    const start = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(r * 0.92).add(home.target);
    const h = hillAt?.(start.x, start.z); if (h != null && start.y < h + 30) start.y = h + 30;
    world.camera.position.copy(start); world.camera.lookAt(home.target); ov.controls.target.copy(home.target);
    houses.update(world.camera.position); world.requestRender();
  }
  if (heroImg) {   // the sharp estate first (at most 2.5 s), two drawn frames, then the cross-fade; the flight follows
    await Promise.race([ground.upgrade(), new Promise((r) => setTimeout(r, 2500))]).catch(() => null);
    if (overTop) {   // 2026-12-07: the section stills show every section at full colour, so no dim under them
      const top = await overTop;
      world.requestRender(); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      await fadeOut(top);
    } else {
      world.requestRender(); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      await fadeOut(heroImg);
    }
  }
  if (!directSection) await ui.ready(!!overTop);
  // row 27: the camera fence, from here on (the arrival views are the site's own). The allowance is the most the
  // section stills themselves show past the sharp render, at this screen's shape; ?nofence for checks.
  if (!qs.has('nofence')) {
    const [X0, Y0, T, NX, NY] = meta.box;
    const box: [number, number, number, number] = [X0, -(Y0 + T * NY), X0 + T * NX, -Y0];
    ov.bounds.set(new THREE.Vector3(box[0] + 15, -40, box[1] + 15), new THREE.Vector3(box[2] - 15, 60, box[3] - 15));
    ov.fence = { box, y: estate.lawnY, allow: 0 };
    // per section (2026-12-06 ~21:45: one allowance for all let a zoom-out from Section 1 reach as far as Section 3's
    // wide still, 360 m out): near a section, only as far as that section's own still shows
    const cam = world.camera; const fov0 = cam.fov; const per: { s: number; cx: number; cz: number; a: number }[] = [];
    for (const s of [1, 2, 3]) {
      const v = stillView(s, portrait, innerWidth, innerHeight, estate.lawnY); const b = estate.sections[String(s)]?.bbox; if (!v || !b) continue;
      cam.fov = v.fov; cam.updateProjectionMatrix();
      per.push({ s, cx: (b[0] + b[2]) / 2, cz: (b[1] + b[3]) / 2, a: Math.min(100, Math.max(40, ov.fenceScore(v.pos, v.target))) });   // capped: Section 3's wide still looks 360 m out (its own view stays reachable, from it only inward)
    }
    cam.fov = fov0; cam.updateProjectionMatrix();
    ov.fence.allow = per.length ? Math.min(...per.map((p) => p.a)) : 40;
    if (per.length) ov.fence.allowAt = (x, z) => { let best = per[0], d0 = Infinity; for (const p of per) { const d = (x - p.cx) ** 2 + (z - p.cz) ** 2; if (d < d0) { d0 = d; best = p; } } return best.a; };
    // the coverage fence (the peer ~00:35): outside the box, only what the current place's still covers
    if (backdropViews[0] || Object.keys(backdropViews).length) {
      const v4 = new THREE.Vector4();
      ov.fence.cover = (x, y, z) => {
        const m = backdropViews[ov.place] ?? backdropViews[0]; if (!m) return false;
        v4.set(x, y, z, 1).applyMatrix4(m); if (v4.w <= 0) return false;
        return Math.abs(v4.x / v4.w) <= 1.01 && Math.abs(v4.y / v4.w) <= 1.01;
      };
      if (hillAt) {
        // The visible hillside can be well above the lawn plane. Check the right edge
        // against the same photo margins used by the terrain shader before accepting a pan.
        ov.fence.rightEdgePenalty = (eye, ray, distance) => {
          for (let i = 0; i < 5; i++) {
            const h = hillAt(eye.x + distance * ray.x, eye.z + distance * ray.z);
            if (h === null) break;
            const next = (h - eye.y) / ray.y;
            if (next <= 0) break;
            if (Math.abs(next - distance) < 0.25) { distance = next; break; }
            distance = next;
          }
          const x = eye.x + distance * ray.x, y = eye.y + distance * ray.y, z = eye.z + distance * ray.z;
          let margin = -1;
          for (const photo of backdrops) {
            v4.set(x, y, z, 1).applyMatrix4(photo.vp);
            if (v4.w > 0) margin = Math.max(margin, 1 - Math.max(Math.abs(v4.x), Math.abs(v4.y)) / v4.w);
          }
          // 3% of the photo width is the projection blend, or 0.06 in clip coordinates.
          return Math.max(0, 0.065 - margin) * distance;
        };
      }
      ov.fence.allow = 0.5; ov.fence.allowAt = undefined;
    }
    ov.fenceReset();
    if (qs.has('debug')) (window as any).__fence = { box, per, cover: !!ov.fence.cover, now: ov.fenceScore() };
  }
  if (arrive) requestAnimationFrame(() => requestAnimationFrame(() => { void ov.flyTo(home, 3.4, [3.2, 3.6]); }));
  if (directSection) {
    // Sharp terrain is section-specific. The surrounding valley uses shared projection images when dragging.
    // Work under the loader without rendering every intermediate texture upload.
    world.setCovered(true);
    const b = estate.sections[String(directSection)].bbox;
    try {
      await Promise.all([
        firstBackdrop.then(() => Promise.all((directSection === 3 ? [0, 1, 2] : [0]).map(section => prepareBackdrop(section)))),
        ground.loadSharp(ground.tilesForBox(b[0], b[1], b[2], b[3]), true),
        loadScenery(() => Promise.resolve()),
      ]);
      await ui.ready(true, async () => {
        ui.progress(0.98, 'Drawing the first view');
        await world.renderer.compileAsync(world.scene, world.camera);
        world.setCovered(false);
        world.requestRender();
        await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        ui.progress(1, `Section ${directSection} ready`);
      });
    } catch (error) {
      console.error(`Section ${directSection} preparation`, error);
      ui.fail(`Section ${directSection} could not finish loading.`);
    } finally {
      scenery.dispose();
      world.setCovered(false);
    }
  } else {
    const later = async () => {
      if (nav) await firstReveal;
      scenery.activity();
      await afterFirstFrame();
      await otherBackdrops();
      await loadScenery(scenery.nextBatch);
    };
    later().catch(e => console.warn('detail', e)).finally(scenery.dispose);
  }

}

function estateBox(e: Estate): [number, number, number, number] {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const p of e.plots) for (const [x, z] of p.outline) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  return [x0, z0, x1, z1];
}

main().catch((e) => {
  console.error(e); document.body.dataset.state = 'error';
  const t = document.querySelector('.loader-text'); if (t) t.textContent = 'The estate did not load. Reload the page to try again.';
});
