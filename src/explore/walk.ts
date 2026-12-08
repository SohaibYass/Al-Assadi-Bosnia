import { playGardenFootprints, playGardenRails } from './playGarden';
import { gardenFurnitureFootprints } from './picnicTables';
import * as THREE from 'three';
import type { World } from './world';
import type { Estate, Plot, V2 } from './estate';
import { pointInPoly, plotAt } from './estate';
import type { Ground } from './ground';
import type { Fences } from './fences';
import type { Houses } from './houses';
import { ease, walkFov } from './camera';

// W11 walk: eye height 1.7 m, click or tap to glide (row 39), drag to look. Fences, houses and the river stop you;
// garden gates swing open as you reach them and close behind you.
export interface Walk {
  active: boolean;
  /** instant: no flight down from the map (row 64: a dissolve covers the change) */
  enter: (pos: THREE.Vector3, yaw: number, pitch?: number, instant?: boolean) => Promise<void>;
  exit: () => void;
  update: (dt: number) => boolean;
  onMove: Set<(x: number, z: number, yaw: number) => void>;
  teleport: (x: number, z: number) => void;
  where: () => { x: number; z: number; yaw: number };
  setDeck: (deck: THREE.Object3D | null) => void;   // the bridge model, once it has loaded
  setHouseSpot: (f: (p: Plot) => { x: number; z: number; yaw: number; pitch: number } | null) => void;   // where a house tap takes you
  setPickables: (objs: THREE.Object3D[]) => void;     // other things a click can aim at (pool, restaurant ...)
  setTrunks: (t: [number, number, number][]) => void;  // tree trunks (x, z, r): walked round, never stood in
  trunksReady: Promise<void>;                          // resolves once the trunks are known (or failed to load)
  isFree: (x: number, z: number) => boolean;          // a walker could stand here (not in a house, the river, off the map)
}

const EYE = 1.7, R = 0.32, WALK = 1.7, RUN = 3.6;

export function createWalk(world: World, estate: Estate, ground: Ground, fences: Fences, houses: Houses): Walk {
  const cam = world.camera; const canvas = world.canvas;
  const pos = new THREE.Vector3(); let yaw = 0, pitch = 0; let active = false; let entering = false;
  const keys = new Set<string>();
  let look: { id: number; x: number; y: number } | null = null;
  const onMove = new Set<(x: number, z: number, yaw: number) => void>();

  // obstacles as 2D segments (fences, house walls) and polygons (river, minus bridges)
  const segs: number[][] = fences.layout.segments.map((s) => [...s]);
  segs.push(...playGardenRails);
  const housePolys: V2[][] = estate.plots.filter((p) => p.kind === 'house').map((p) => houses.footprint(p));
  const solidFootprints = [...housePolys, ...gardenFurnitureFootprints, ...playGardenFootprints];
  for (const hp of solidFootprints) for (let i = 0; i < hp.length; i++) { const a = hp[i], b = hp[(i + 1) % hp.length]; segs.push([a[0], a[1], b[0], b[1]]); }
  const river = estate.river ?? [];
  const bridge = estate.amenities?.['bridge_box'];
  const box = (() => {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const p of estate.plots) for (const [x, z] of p.outline) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    return [x0 - 40, z0 - 40, x1 + 40, z1 + 40];
  })();
  // spatial hash for segments (5 m cells)
  const CELL = 5; const grid = new Map<string, number[]>();
  segs.forEach((s, i) => {
    const cx0 = Math.floor(Math.min(s[0], s[2]) / CELL) - 1, cx1 = Math.floor(Math.max(s[0], s[2]) / CELL) + 1;
    const cz0 = Math.floor(Math.min(s[1], s[3]) / CELL) - 1, cz1 = Math.floor(Math.max(s[1], s[3]) / CELL) + 1;
    for (let x = cx0; x <= cx1; x++) for (let z = cz0; z <= cz1; z++) { const k = `${x},${z}`; (grid.get(k) ?? grid.set(k, []).get(k)!).push(i); }
  });
  const heightCache = new Map<string, number | null>();
  function groundY(x: number, z: number): number | null {
    const k = `${Math.round(x * 2)},${Math.round(z * 2)}`;
    if (heightCache.has(k)) return heightCache.get(k)!;
    const h = ground.heightAt(x, z); if (heightCache.size > 40000) heightCache.clear(); heightCache.set(k, h); return h;
  }
  // the bridge deck: over the water you may only stand where the deck really is (a ray down hits its top)
  let deck: THREE.Object3D | null = null; const dray = new THREE.Raycaster(); const down = new THREE.Vector3(0, -1, 0); const dfrom = new THREE.Vector3();
  const nearBridge = (x: number, z: number) => !!bridge && x > bridge[0] - 1 && x < bridge[2] + 1 && z > bridge[1] - 1 && z < bridge[3] + 1;
  function deckY(x: number, z: number): number | null {
    if (!deck || !nearBridge(x, z)) return null;
    dfrom.set(x, estate.lawnY + 25, z); dray.set(dfrom, down); dray.far = 40;
    for (const h of dray.intersectObject(deck, true)) if (h.object.visible && (!h.face || h.face.normal.clone().transformDirection(h.object.matrixWorld).y > 0.5)) return h.point.y;
    return null;
  }
  // tree trunks in 5 m cells (loadTrunks, plants.ts)
  const trunks = new Map<string, [number, number, number][]>(); let trunksDone: () => void = () => {};
  const trunksReady = new Promise<void>((r) => { trunksDone = r; });
  function nearTrunks(x: number, z: number) { return trunks.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`); }
  function blocked(x: number, z: number): boolean {
    if (x < box[0] || x > box[2] || z < box[1] || z > box[3]) return true;
    const tl = nearTrunks(x, z); if (tl) for (const [tx, tz, tr] of tl) if (Math.hypot(x - tx, z - tz) < tr + R) return true;
    // until the bridge model has loaded, its box stands in for it
    const onBridge = deck ? deckY(x, z) !== null : nearBridge(x, z);
    if (!onBridge) for (const r of river) if (pointInPoly(x, z, r)) return true;
    for (const hp of solidFootprints) if (Math.abs(hp[0][0] - x) < 20 && Math.abs(hp[0][1] - z) < 20 && pointInPoly(x, z, hp)) return true;
    return false;
  }
  function collide(p: THREE.Vector3) {
    // round a trunk, then out of nearby segments (two passes settle corners)
    const tl = nearTrunks(p.x, p.z);
    if (tl) for (const [tx, tz, tr] of tl) { const ex = p.x - tx, ez = p.z - tz; const d = Math.hypot(ex, ez); if (d < tr + R && d > 1e-6) { p.x = tx + ex / d * (tr + R); p.z = tz + ez / d * (tr + R); } }
    for (let pass = 0; pass < 2; pass++) {
      const list = grid.get(`${Math.floor(p.x / CELL)},${Math.floor(p.z / CELL)}`); if (!list) return;
      for (const i of list) {
        const s = segs[i]; const dx = s[2] - s[0], dz = s[3] - s[1]; const L2 = dx * dx + dz * dz || 1;
        let t = ((p.x - s[0]) * dx + (p.z - s[1]) * dz) / L2; t = Math.max(0, Math.min(1, t));
        const cx = s[0] + t * dx, cz = s[1] + t * dz; const ex = p.x - cx, ez = p.z - cz; const d = Math.hypot(ex, ez);
        if (d < R && d > 1e-6) { p.x = cx + (ex / d) * R; p.z = cz + (ez / d) * R; }
      }
    }
  }

  // gates: open when the walker is near, swing away from them
  const gates = fences.layout.gates.map((g) => ({ g, open: 0, side: 1, mid: g.a.clone().lerp(g.b, 0.5) }));
  function updateGates(dt: number): boolean {
    let changed = false;
    for (let i = 0; i < gates.length; i++) {
      const G = gates[i]; const d = Math.hypot(G.mid.x - pos.x, G.mid.z - pos.z);
      if (d > 8 && G.open === 0) continue;
      const want = d < 2.6 ? 1 : 0;
      if (want && G.open === 0) {
        const ab = new THREE.Vector3().subVectors(G.g.b, G.g.a); const ap = new THREE.Vector3().subVectors(pos, G.g.a);
        G.side = ab.x * ap.z - ab.z * ap.x > 0 ? -1 : 1;
      }
      const next = THREE.MathUtils.clamp(G.open + (want ? 1 : -1) * dt / 0.9, 0, 1);
      if (next !== G.open) { G.open = next; fences.setGate(i, ease(next), G.side); changed = true; world.refreshShadows(); }
    }
    return changed;
  }

  // input (row 39, click-to-walk): click or tap the ground to glide there, drag to look, tap a house to stand in front of
  // it facing it. A soft ring shows where you would land (mouse hover; on touch it marks the spot while you glide).
  // No joystick and no on-screen controls; W A S D and the arrows still work, unannounced. Pinch does nothing.
  const kd = (e: KeyboardEvent) => {
    if (!active || (e.target as HTMLElement)?.closest?.('input,textarea,select')) return;
    const k = e.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(k)) { keys.add(k); glide = null; if (k.startsWith('arrow')) e.preventDefault(); }
  };
  const ku = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
  addEventListener('keydown', kd); addEventListener('keyup', ku); addEventListener('blur', () => keys.clear());
  canvas.addEventListener('contextmenu', (e) => { if (active) e.preventDefault(); });   // right-drag looks around, no menu

  // the landing ring: a thin bright circle with a faint fill, lying on the ground
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const fillMat = ringMat.clone();
  const ring = new THREE.Group(); ring.name = 'walk_ring'; ring.visible = false; ring.renderOrder = 10;
  const rg = new THREE.RingGeometry(0.36, 0.42, 48).rotateX(-Math.PI / 2), fg = new THREE.CircleGeometry(0.36, 48).rotateX(-Math.PI / 2);
  ring.add(new THREE.Mesh(rg, ringMat), new THREE.Mesh(fg, fillMat));
  ring.traverse((o) => { o.raycast = () => {}; o.renderOrder = 10; });
  world.scene.add(ring);
  let ringOn = 0, ringWant = 0;
  function showRing(x: number, y: number, z: number, on: boolean) { ring.position.set(x, y + 0.035, z); ringWant = on ? 1 : 0; if (on) ring.visible = true; world.requestRender(); }

  // what a click or tap aims at
  let houseSpot: ((p: Plot) => { x: number; z: number; yaw: number; pitch: number } | null) | null = null;
  let extraPick: THREE.Object3D[] = [];
  const pray = new THREE.Raycaster(); const ndc = new THREE.Vector2();
  type Aim = { x: number; z: number; y: number; yaw?: number; pitch?: number; house?: Plot };
  function aimAt(cx: number, cy: number): Aim | null {
    const r = canvas.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    pray.setFromCamera(ndc, cam); pray.far = 400;
    const objs: THREE.Object3D[] = [...ground.meshes, houses.group, fences.group, ...extraPick]; if (deck) objs.push(deck);
    const hit = pray.intersectObjects(objs, true).find((h) => h.object.visible); if (!hit) return null;
    // a house: stand just in front of it (outside its gate), facing it
    let o: THREE.Object3D | null = hit.object; let isHouse = false;
    while (o) { if (o === houses.group) { isHouse = true; break; } o = o.parent; }
    if (isHouse && houseSpot) {
      const p = plotAt(estate, hit.point.x, hit.point.z);
      const sp = p && p.kind === 'house' ? houseSpot(p) : null;
      if (sp && !blocked(sp.x, sp.z)) { const h = groundY(sp.x, sp.z) ?? estate.lawnY; return { x: sp.x, z: sp.z, y: h, yaw: sp.yaw, pitch: sp.pitch, house: p }; }
    }
    // anything else: walk that way along the ground and stop before whatever is in the way (fence, wall, water, edge)
    return march(hit.point.x, hit.point.z, !(hit.object as THREE.Mesh).isMesh || !ground.meshes.includes(hit.object as THREE.Mesh));
  }
  const MAXGO = 45, STEP = 0.2;
  function clearOf(x: number, z: number, r: number): boolean {
    const list = grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`); if (!list) return true;
    for (const i of list) {
      const s = segs[i]; const dx = s[2] - s[0], dz = s[3] - s[1]; const L2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - s[0]) * dx + (z - s[1]) * dz) / L2));
      if (Math.hypot(x - (s[0] + t * dx), z - (s[1] + t * dz)) < r) return false;
    }
    return true;
  }
  // the straight line from where you stand towards (tx, tz): the last spot before anything stops it.
  // short: the target was an object (a fence, the restaurant), so stop a step short of it
  function march(tx: number, tz: number, short: boolean): Aim | null {
    let dx = tx - pos.x, dz = tz - pos.z; let L = Math.hypot(dx, dz); if (L < 0.3) return null;
    dx /= L; dz /= L; L = Math.min(L - (short ? 0.9 : 0), MAXGO);
    let bx = pos.x, bz = pos.z, by = pos.y - EYE, got = 0;
    for (let t = STEP; t <= L + 1e-6; t += STEP) {
      const x = pos.x + dx * t, z = pos.z + dz * t;
      if (blocked(x, z) || !clearOf(x, z, R - 0.02)) break;   // the walker already stands R off a fence: running along it is fine
      const g = groundY(x, z); const d = deckY(x, z);
      const h = d !== null && (g === null || d > g - 0.3) && Math.abs(d - by) < 1.2 ? d : g;
      if (h === null || h - by > 0.45) break;   // no ground there, or a step too high
      bx = x; bz = z; by = h; got = t;
    }
    if (got < 0.6) return null;
    return { x: bx, z: bz, y: by };
  }

  // the glide: ease in and out over about 1 to 2.4 s, at eye height all the way; a house glide also turns to face it
  let glide: { fx: number; fz: number; tx: number; tz: number; t0: number; dur: number; y0: number; p0: number; y1?: number; p1?: number } | null = null;
  const inOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
  function go(a: Aim) {
    const d = Math.hypot(a.x - pos.x, a.z - pos.z);
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    glide = { fx: pos.x, fz: pos.z, tx: a.x, tz: a.z, t0: performance.now(), dur: reduce ? 1 : THREE.MathUtils.clamp(900 + d * 45, 1000, 2400), y0: yaw, p0: pitch };
    if (a.yaw !== undefined) { let dy = a.yaw - yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); glide.y1 = yaw + dy; glide.p1 = a.pitch ?? pitch; }
    showRing(a.x, a.y, a.z, true); world.requestRender();
  }

  // pointers: a press that moves is a look; a short still press is a click/tap; two fingers do nothing at all
  const downs = new Map<number, { x: number; y: number; t: number }>();
  let pinch = false; let hoverXY: { x: number; y: number } | null = null; let hoverRaf = 0;
  canvas.addEventListener('pointerdown', (e) => {
    if (!active || entering) return;
    downs.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now() });
    if (downs.size > 1) { pinch = true; look = null; return; }
    look = { id: e.pointerId, x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!active) return;
    if (e.pointerType === 'mouse' && !e.buttons) {   // hover: where would a click take me?
      hoverXY = { x: e.clientX, y: e.clientY };
      if (!hoverRaf) hoverRaf = requestAnimationFrame(() => {
        hoverRaf = 0; if (!active || entering || !hoverXY) return;
        const a = aimAt(hoverXY.x, hoverXY.y);
        if (a) showRing(a.x, a.y, a.z, true); else if (!glide) { ringWant = 0; world.requestRender(); }
        canvas.style.cursor = a?.house ? 'pointer' : a ? 'default' : '';
      });
      return;
    }
    if (pinch || !look || e.pointerId !== look.id) return;
    const d0 = downs.get(e.pointerId);
    if (d0 && Math.hypot(e.clientX - d0.x, e.clientY - d0.y) < 6 && performance.now() - d0.t < 600) return;   // not a drag yet
    const k = e.pointerType === 'touch' ? 0.0065 : 0.0042;
    yaw -= (e.clientX - look.x) * k; pitch = THREE.MathUtils.clamp(pitch - (e.clientY - look.y) * k, -1.1, 0.9);
    if (glide) glide.y1 = glide.p1 = undefined;   // your own look wins over a house glide's turn
    look.x = e.clientX; look.y = e.clientY; applyCamera(); world.requestRender();
  });
  const up = (e: PointerEvent) => {
    const d0 = downs.get(e.pointerId); downs.delete(e.pointerId);
    if (look && e.pointerId === look.id) look = null;
    if (pinch) { if (!downs.size) pinch = false; return; }
    if (!active || entering || !d0 || e.type === 'pointercancel') return;
    if (Math.hypot(e.clientX - d0.x, e.clientY - d0.y) > 6 || performance.now() - d0.t > 600 || e.button > 0) return;
    const a = aimAt(e.clientX, e.clientY); if (a) go(a);
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { hoverXY = null; if (!glide) { ringWant = 0; world.requestRender(); } } });

  const fwd = new THREE.Vector3(), right = new THREE.Vector3(), next = new THREE.Vector3();
  function applyCamera() {
    cam.position.set(pos.x, pos.y, pos.z);
    cam.rotation.set(pitch, yaw, 0, 'YXZ');
  }
  function settle(x: number, z: number) {
    const h = groundY(x, z); pos.set(x, (h ?? estate.lawnY) + EYE, z);
  }
  let flight: { from: THREE.Vector3; fq: THREE.Quaternion; to: THREE.Vector3; tq: THREE.Quaternion; t0: number; dur: number; done: () => void; fov0: number } | null = null;

  return {
    get active() { return active; },
    onMove,
    where: () => ({ x: pos.x, z: pos.z, yaw }),
    setDeck(d) { deck = d; },
    setHouseSpot(f) { houseSpot = f; },
    setPickables(objs) { extraPick = objs; },
    setTrunks(t) {
      for (const tr of t) {   // a trunk goes in every cell its circle (plus the walker) can reach
        const r = tr[2] + R; const i0 = Math.floor((tr[0] - r) / CELL), i1 = Math.floor((tr[0] + r) / CELL), j0 = Math.floor((tr[1] - r) / CELL), j1 = Math.floor((tr[1] + r) / CELL);
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = `${i},${j}`; (trunks.get(k) ?? trunks.set(k, []).get(k)!).push(tr); }
      }
      heightCache.clear(); trunksDone();
    },
    trunksReady,
    isFree: (x, z) => !blocked(x, z),
    enter(p, y, pt = -0.04, instant = false) {
      return new Promise((resolve) => {
        let x = p.x, z = p.z;
        if (blocked(x, z)) { // find the nearest free spot (never start inside a house or the river)
          outer: for (let r = 1; r < 30; r += 1) for (let a = 0; a < 16; a++) {
            const nx = x + Math.cos(a / 16 * Math.PI * 2) * r, nz = z + Math.sin(a / 16 * Math.PI * 2) * r;
            if (!blocked(nx, nz)) { x = nx; z = nz; break outer; }
          }
        }
        settle(x, z); yaw = y; pitch = pt;
        const tq = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
        const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
        active = true; entering = true; cam.near = 0.12; cam.updateProjectionMatrix();
        flight = { from: cam.position.clone(), fq: cam.quaternion.clone(), to: pos.clone(), tq, t0: performance.now(), dur: reduce || instant ? 1 : 1900, done: () => { entering = false; resolve(); }, fov0: cam.fov };
        world.requestRender();
      });
    },
    exit() {
      active = false; entering = false; flight = null; glide = null; keys.clear(); look = null; downs.clear(); pinch = false;
      ring.visible = false; ringOn = ringWant = 0; canvas.style.cursor = '';
      cam.near = 0.3; cam.updateProjectionMatrix();
    },
    teleport(x, z) {
      if (blocked(x, z)) return;
      glide = null; ringWant = 0;
      settle(x, z); applyCamera(); onMove.forEach((f) => f(pos.x, pos.z, yaw)); world.requestRender();
    },
    update(dt) {
      if (!active) return false;
      if (flight) {
        const k = Math.min(1, (performance.now() - flight.t0) / flight.dur); const e = ease(k);
        cam.position.lerpVectors(flight.from, flight.to, e);
        cam.quaternion.slerpQuaternions(flight.fq, flight.tq, e);
        cam.fov = flight.fov0 + (walkFov(cam.aspect) - flight.fov0) * e; cam.updateProjectionMatrix();
        if (k >= 1) { const d = flight.done; flight = null; applyCamera(); d(); onMove.forEach((f) => f(pos.x, pos.z, yaw)); }
        return true;
      }
      if (Math.abs(cam.fov - walkFov(cam.aspect)) > 0.01) { cam.fov = walkFov(cam.aspect); cam.updateProjectionMatrix(); world.requestRender(); }   // phone turned
      let mx = 0, mz = 0;
      if (keys.has('w') || keys.has('arrowup')) mz += 1;
      if (keys.has('s') || keys.has('arrowdown')) mz -= 1;
      if (keys.has('a')) mx -= 1;
      if (keys.has('d')) mx += 1;
      if (keys.has('arrowleft')) yaw += dt * 1.6;
      if (keys.has('arrowright')) yaw -= dt * 1.6;
      let moved = keys.has('arrowleft') || keys.has('arrowright');
      const gm = updateGates(dt);
      // the landing ring fades in and out (and goes once a glide has arrived)
      let rc = false;
      if (ringOn !== ringWant) { ringOn = ringWant > ringOn ? Math.min(1, ringOn + dt / 0.18) : Math.max(0, ringOn - dt / 0.35); rc = true; }
      ringMat.opacity = 0.85 * ringOn; fillMat.opacity = 0.16 * ringOn; if (ringOn === 0) ring.visible = false;
      if (glide) {
        const k = Math.min(1, (performance.now() - glide.t0) / glide.dur); const e = inOut(k);
        const x = glide.fx + (glide.tx - glide.fx) * e, z = glide.fz + (glide.tz - glide.fz) * e;
        const g = groundY(x, z); const d = deckY(x, z);
        const h = d !== null && (g === null || d > g - 0.3) && Math.abs(d - (pos.y - EYE)) < 1.2 ? d : g;
        if (h !== null) pos.set(x, h + EYE, z);
        if (glide.y1 !== undefined) { yaw = glide.y0 + (glide.y1 - glide.y0) * e; pitch = glide.p0 + ((glide.p1 ?? glide.p0) - glide.p0) * e; }
        if (k >= 1) { glide = null; if (!hoverXY) ringWant = 0; }
        applyCamera(); onMove.forEach((f) => f(pos.x, pos.z, yaw));
        return true;
      }
      const len = Math.hypot(mx, mz);
      if (len > 0.04) {
        const sp = (keys.has('shift') ? RUN : WALK) * Math.min(1, len) * dt;
        fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw)); right.set(Math.cos(yaw), 0, -Math.sin(yaw));
        next.copy(pos).addScaledVector(fwd, (mz / len) * sp).addScaledVector(right, (mx / len) * sp);
        collide(next);
        if (!blocked(next.x, next.z)) {
          const g = groundY(next.x, next.z); const d = deckY(next.x, next.z);
          // on the deck when it is underfoot at about the walker's level (not when passing under an arch)
          const h = d !== null && (g === null || d > g - 0.3) && Math.abs(d - (pos.y - EYE)) < 1.2 ? d : g;
          if (h !== null && h + EYE - pos.y < 0.45) { pos.set(next.x, h + EYE, next.z); moved = true; }
        }
      }
      if (moved || look) { applyCamera(); onMove.forEach((f) => f(pos.x, pos.z, yaw)); }
      return moved || gm || rc || ringOn > 0 && ringOn < 1;
    },
  };
}

// The best standing spot for "view from the terrace": behind the house, away from the street, looking out.
export function terraceView(p: Plot, footprint: [number, number][]): { x: number; z: number; yaw: number } | null {
  if (!p.house) return null;
  const h = p.house; const cx = h.pos[0], cz = h.pos[2];
  let dx: number, dz: number;
  if (p.path && p.path.length >= 2) {
    const a = p.path[0], b = p.path[p.path.length - 1];
    const gate = Math.hypot(a[0] - cx, a[1] - cz) > Math.hypot(b[0] - cx, b[1] - cz) ? a : b;   // the far end is the gate
    dx = cx - gate[0]; dz = cz - gate[1];
  }
  else { dx = cx - p.center[0]; dz = cz - p.center[2]; }
  const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;    // gate -> door, i.e. pointing from the street into the garden
  let reach = 0; for (const [x, z] of footprint) reach = Math.max(reach, (x - cx) * dx + (z - cz) * dz);
  const x = cx + dx * (reach + 2.4), z = cz + dz * (reach + 2.4);
  return { x, z, yaw: Math.atan2(-dx, -dz) };
}
