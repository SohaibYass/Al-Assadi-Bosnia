import * as THREE from 'three';
import { MapControls } from 'three/examples/jsm/controls/MapControls.js';

// The site's one motion curve, cubic-bezier(0.22, 0.7, 0.12, 1), as a function of t.
export function ease(t: number): number {
  const x1 = 0.22, y1 = 0.7, x2 = 0.12, y2 = 1;
  if (t <= 0) return 0; if (t >= 1) return 1;
  let u = t;
  for (let i = 0; i < 8; i++) {
    const x = 3 * (1 - u) * (1 - u) * u * x1 + 3 * (1 - u) * u * u * x2 + u * u * u - t;
    const dx = 3 * (1 - u) * (1 - u) * x1 + 6 * (1 - u) * u * (x2 - x1) + 3 * u * u * (1 - x2);
    if (Math.abs(dx) < 1e-6) break; u -= x / dx; u = Math.min(1, Math.max(0, u));
  }
  return 3 * (1 - u) * (1 - u) * u * y1 + 3 * (1 - u) * u * u * y2 + u * u * u;
}

// fov: the lens the view lands on (the estate view is the angle-C hero still's own camera); default the map lens
// shift: the frame centre's offset from the lens axis, tangent units [x, y] (an off-axis still, herocam.ts Cam.shift)
export interface View { pos: THREE.Vector3; target: THREE.Vector3; fov?: number; shift?: [number, number] }

/** an off-axis frame on a live camera: a view offset from the lens shift (tangent units); none clears it */
export function applyShift(cam: THREE.PerspectiveCamera, shift: [number, number] | undefined, W: number, H: number) {
  if (!shift || (Math.abs(shift[0]) < 1e-6 && Math.abs(shift[1]) < 1e-6)) { if (cam.view?.enabled) cam.clearViewOffset(); return; }
  const hy = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), hx = hy * W / H;
  cam.setViewOffset(W, H, shift[0] / (2 * hx) * W, -shift[1] / (2 * hy) * H, W, H);
}

// lenses: the map uses a long lens; at eye height a natural one, wider on a portrait phone
export const MAP_FOV = 38;
export const walkFov = (aspect: number) => (aspect < 1 ? 70 : 55);

const FENCE_RAYS = [[-1, 1], [0, 1], [1, 1], [-1, 0], [1, 0], [-1, -1], [1, -1]];
// the coverage fence looks at the whole frame edge and a few inner points (5 x 4)
const FENCE_RAYS_FINE = [-1, -0.5, 0, 0.5, 1].flatMap((x) => [-1, -0.33, 0.33, 1].map((y) => [x, y]));

export const FREE_MAP = typeof location !== 'undefined' && new URLSearchParams(location.search).has('freemap');

export class Overview {
  controls: MapControls;
  private flight: { from: View; to: View; t0: number; dur: number; resolve: () => void; fov0: number; sh0: [number, number] } | null = null;
  /** the lens shift now on the camera (tangent units); re-applied on resize by main.ts */
  shift: [number, number] = [0, 0];
  bounds = new THREE.Box3(new THREE.Vector3(-320, -40, -150), new THREE.Vector3(380, 60, 520));
  // Row 27 camera fence (Kaiser 20:45 via the top session: the site never shows the raw 3D valley). The sharp ground
  // render covers `box`; beyond it is the valley photo on low terrain. A move is kept only if the view's ground
  // footprint (its corner and edge rays on the ground plane) reaches no further outside the box than `allow` metres
  // (set from the section stills' own framing), or, when the view is already further out (the estate overview, the
  // hero camera), no further than it already did: the visitor can always move in, never further out. A ray that
  // misses the ground (sky) counts as far out. Over the limit, the move is cut back to the furthest point that fits.
  // allowAt: the allowance where the camera looks (each section's own still sets it near that section); else `allow`
  // cover (the peer ~00:35, "build the coverage fence"): outside the sharp box a view may only show ground (or sky) that
  // the current place's own still covers, so what the visitor sees there is that still, seen from close to its camera
  // (tall things painted in a still lean only a few px). place: 0 = the estate overview (the hero still), 1-3 = a section
  fence: { box: [number, number, number, number]; y: number; allow: number; allowAt?: (x: number, z: number) => number;
    cover?: (x: number, y: number, z: number) => boolean } | null = null;
  place = 0;
  /** the estate overview is a fixed still (stillnav.ts, Kaiser 2026-12-07): no drag, zoom or turn while this is on */
  locked = false;
  private good: { pos: THREE.Vector3; target: THREE.Vector3; score: number } | null = null;
  constructor(public camera: THREE.PerspectiveCamera, private dom: HTMLElement, private onChange: () => void) {
    const c = new MapControls(camera, dom);
    c.enableDamping = true; c.dampingFactor = 0.075; c.screenSpacePanning = false;
    c.minDistance = 22; c.maxDistance = 1150; c.maxPolarAngle = THREE.MathUtils.degToRad(62); c.minPolarAngle = THREE.MathUtils.degToRad(8);
    c.zoomSpeed = 0.9; c.panSpeed = 0.9; c.rotateSpeed = 0.55; c.zoomToCursor = true;
    // 2026-12-07: the section views are fixed like the estate overview. A section click flies to
    // that section's still camera and the visitor never moves it (no drag, pan, zoom, turn, wheel or pinch); plots,
    // cards, Find, the tour and the Estate/Section buttons fly it. On foot (walk.ts) keeps its own look-around.
    // ?freemap keeps the old free map for checks.
    c.enableZoom = c.enablePan = c.enableRotate = FREE_MAP;
    c.addEventListener('change', () => { this.clamp(); this.fenceIn(); onChange(); });
    this.controls = c;
  }
  /** 2026-12-06 ~00:10 ("the camera only moves inward"): the target stays over the place the visitor was taken to (the
   * section's box + 25 m, or the estate at the overview). Panning on into the next section had the backdrop drawn from a
   * still that sees that ground from far off at a grazing angle (8 m trees leaning 100+ px); the section buttons fly to
   * each section's own still camera instead. null = only the bounds. */
  area: THREE.Box3 | null = null;
  private clamp() {
    const t = this.controls.target; const before = t.clone();
    t.clamp(this.bounds.min, this.bounds.max);
    if (this.area) t.clamp(this.area.min, this.area.max);
    if (!t.equals(before)) this.camera.position.add(t.clone().sub(before));
  }
  /** metres the view's ground footprint reaches outside the fence box (0 inside; 1e4 when a ray sees sky) */
  fenceScore(pos = this.camera.position, target = this.controls.target): number {
    const f = this.fence; if (!f) return 0;
    const cam = this.camera; const save = cam.position.clone(), q = cam.quaternion.clone();
    cam.position.copy(pos); cam.lookAt(target); cam.updateMatrixWorld(true);
    let worst = 0; const p = new THREE.Vector3();
    const rays = f.cover ? FENCE_RAYS_FINE : FENCE_RAYS;
    for (const [x, y] of rays) {
      p.set(x, y, 0.5).unproject(cam).sub(cam.position).normalize();
      if (p.y > -0.01) {   // sky: fine only where the still shows sky too
        if (f.cover && f.cover(cam.position.x + p.x * 4000, cam.position.y + p.y * 4000, cam.position.z + p.z * 4000)) continue;
        worst = 1e4; break;
      }
      const t = (f.y - cam.position.y) / p.y; const hx = cam.position.x + p.x * t, hz = cam.position.z + p.z * t;
      const out = Math.max(f.box[0] - hx, hx - f.box[2], f.box[1] - hz, hz - f.box[3]);
      if (out <= 0 || (f.cover && f.cover(hx, f.y, hz))) continue;
      worst = Math.max(worst, f.cover ? out + 1 : out);
    }
    cam.position.copy(save); cam.quaternion.copy(q); cam.updateMatrixWorld(true);
    return Math.max(0, worst);
  }
  /** after any flight or jump: the view as it now stands is where the fence measures from */
  fenceReset() { this.good = { pos: this.camera.position.clone(), target: this.controls.target.clone(), score: this.fenceScore() }; }
  private fenceIn() {
    if (!this.fence || this.flight) return;
    const cam = this.camera, t = this.controls.target;
    if (!this.good) { this.fenceReset(); return; }
    const allow = this.fence.allowAt ? this.fence.allowAt(t.x, t.z) : this.fence.allow;
    const limit = Math.max(allow, this.good.score) + 0.5;
    const s = this.fenceScore();
    if (s <= limit) { this.good.pos.copy(cam.position); this.good.target.copy(t); this.good.score = s; return; }
    // cut the move back: the furthest fraction of it that still fits
    const p1 = cam.position.clone(), t1 = t.clone(); let lo = 0, hi = 1;
    const P = new THREE.Vector3(), T = new THREE.Vector3();
    for (let i = 0; i < 7; i++) {
      const m = (lo + hi) / 2; P.lerpVectors(this.good.pos, p1, m); T.lerpVectors(this.good.target, t1, m);
      if (this.fenceScore(P, T) <= limit) lo = m; else hi = m;
    }
    cam.position.lerpVectors(this.good.pos, p1, lo); t.lerpVectors(this.good.target, t1, lo); cam.lookAt(t);
    this.good.pos.copy(cam.position); this.good.target.copy(t);
  }
  get flying() { return !!this.flight; }
  /** where the current flight will land (null when not flying) */
  get destination(): View | null { return this.flight ? { pos: this.flight.to.pos.clone(), target: this.flight.to.target.clone(), fov: this.flight.to.fov } : null; }
  /** dur: seconds at a typical distance; range: [min, max] seconds the flight may take (default 0.9-2.6) */
  flyTo(to: View, dur = 1.6, range: [number, number] = [0.9, 2.6]): Promise<void> {
    return new Promise((resolve) => {
      this.flight?.resolve();
      const from = { pos: this.camera.position.clone(), target: this.controls.target.clone() };
      const d = from.pos.distanceTo(to.pos) + from.target.distanceTo(to.target);
      const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.flight = { from, to, t0: performance.now(), dur: reduce ? 0.01 : Math.min(range[1], Math.max(range[0], dur * (0.55 + d / 900))), resolve, fov0: this.camera.fov, sh0: [...this.shift] as [number, number] };
      this.controls.enabled = false;
    });
  }
  /** set the lens shift (tangent units) on the live camera */
  setShift(sh: [number, number]) {
    this.shift = sh; const W = this.dom.clientWidth || innerWidth, H = this.dom.clientHeight || innerHeight;
    applyShift(this.camera, sh, W, H);
  }
  /** row 64 (Kaiser: "go lightly on those transitioning animations"): straight to a view, no flight (a dissolve covers it) */
  jumpTo(to: View) {
    this.cancelFlight(); const c = this.camera;
    c.fov = to.fov ?? MAP_FOV; c.updateProjectionMatrix();
    this.setShift(to.shift ?? [0, 0]); this.area?.expandByPoint(to.target);
    c.position.copy(to.pos); this.controls.target.copy(to.target); c.lookAt(to.target);
    this.fenceReset(); this.controls.update(); this.fenceReset(); this.onChange();
  }
  cancelFlight() { if (this.flight) { const r = this.flight.resolve; this.flight = null; this.controls.enabled = !this.locked; r(); } }
  update(): boolean {
    if (this.flight) {
      const f = this.flight; const k = Math.min(1, (performance.now() - f.t0) / (f.dur * 1000)); const e = ease(k);
      // lift the path a little mid-way so long flights read as flights, not slides
      const lift = Math.sin(Math.PI * e) * Math.min(120, f.from.target.distanceTo(f.to.target) * 0.18);
      this.camera.position.lerpVectors(f.from.pos, f.to.pos, e); this.camera.position.y += lift;
      this.controls.target.lerpVectors(f.from.target, f.to.target, e);
      this.camera.lookAt(this.controls.target);
      const fov1 = f.to.fov ?? MAP_FOV;   // the view's own lens (the estate view: the hero still's), else back to the map lens
      if (f.fov0 !== fov1) { this.camera.fov = f.fov0 + (fov1 - f.fov0) * e; this.camera.updateProjectionMatrix(); }
      const sh1 = f.to.shift ?? [0, 0];
      if (f.sh0[0] || f.sh0[1] || sh1[0] || sh1[1]) this.setShift([f.sh0[0] + (sh1[0] - f.sh0[0]) * e, f.sh0[1] + (sh1[1] - f.sh0[1]) * e]);
      if (k >= 1) { this.flight = null; this.controls.enabled = !this.locked; if (this.area) this.area.expandByPoint(f.to.target); this.controls.update(); this.fenceReset(); f.resolve(); }
      this.onChange();
      return true;
    }
    return this.controls.update();
  }
}

// A good view of a box on the ground (three xz), from the south-south-west: the sun is behind the viewer, so the
// houses show their lit fronts. azimuth 0 = camera due south (+z), 270 = due west.
export function viewOfBox(x0: number, z0: number, x1: number, z1: number, y: number, aspect: number, tilt = 52, azimuthDeg = 335): View {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const w = Math.abs(x1 - x0), h = Math.abs(z1 - z0);
  const span = Math.max(w / Math.max(aspect, 0.6), h) * 0.54 + 16;
  const dist = span / Math.tan(THREE.MathUtils.degToRad(19)) * (aspect < 1 ? 1.25 : 1);
  const el = THREE.MathUtils.degToRad(tilt), az = THREE.MathUtils.degToRad(azimuthDeg);
  const target = new THREE.Vector3(cx, y, cz);
  const pos = target.clone().add(new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(dist));
  return { pos, target };
}

// A composed view of a group of plots (three xz points): the camera looks across the group's long axis (along it on a
// portrait screen, where width is short), from the side nearest the preferred bearing (sun behind the viewer), at a
// low cinematic tilt, as close as it can be while every point stays inside the free part of the screen.
// free: the screen rectangle the points must fit, in pixels {top, right, bottom, left} insets.
export function viewOfPoints(pts: [number, number][], y: number, cam: THREE.PerspectiveCamera, free: { top: number; right: number; bottom: number; left: number },
  W: number, H: number, tiltDeg = 34, preferAz = 335): View {
  const n = pts.length; let cx = 0, cz = 0;
  for (const [x, z] of pts) { cx += x; cz += z; } cx /= n; cz /= n;
  let sxx = 0, szz = 0, sxz = 0;
  for (const [x, z] of pts) { sxx += (x - cx) ** 2; szz += (z - cz) ** 2; sxz += (x - cx) * (z - cz); }
  const axis = 0.5 * Math.atan2(2 * sxz, sxx - szz);          // long axis angle in the xz plane (from +x)
  const aspect = W / H;
  // camera bearing: perpendicular to the long axis on wide screens, along it on portrait ones
  const base = aspect >= 1 ? axis + Math.PI / 2 : axis;
  const cands0 = [base, base + Math.PI].map((a) => {   // a = direction from target to camera, in xz
    const az = Math.atan2(Math.cos(a), Math.sin(a));   // viewOfBox convention: offset (sin az, cos az)
    let deg = THREE.MathUtils.radToDeg(az); deg = ((deg % 360) + 360) % 360; return deg;
  });
  const diff = (d: number) => { const x = Math.abs(d - preferAz) % 360; return Math.min(x, 360 - x); };
  const el = THREE.MathUtils.degToRad(tiltDeg);
  const c = cam.clone(); c.aspect = aspect; c.fov = MAP_FOV; c.updateProjectionMatrix();
  const v = new THREE.Vector3();
  // the free rectangle in normalised device coordinates
  const fx0 = (free.left / W) * 2 - 1, fx1 = 1 - (free.right / W) * 2, yb = -1 + (free.bottom / H) * 2, fy1 = 1 - (free.top / H) * 2;
  const fit = (azDeg: number) => {
    const az = THREE.MathUtils.degToRad(azDeg);
    const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    const target = new THREE.Vector3(cx, y, cz);
    const place = (d: number) => { c.position.copy(target).addScaledVector(dir, d); c.lookAt(target); c.updateMatrixWorld(); };
    const bounds = () => {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const [x, z] of pts) { v.set(x, y, z).project(c); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
      return { x0, x1, y0, y1 };
    };
    let d = 200;
    for (let it = 0; it < 4; it++) {
      // shortest distance where the projected points fit the free rectangle (bisection), then centre them in it
      let lo = 20, hi = 3000;
      for (let k = 0; k < 28; k++) {
        const mid = (lo + hi) / 2; place(mid); const b = bounds();
        if (b.x0 >= fx0 && b.x1 <= fx1 && b.y0 >= yb && b.y1 <= fy1) hi = mid; else lo = mid;
      }
      d = hi; place(d); const b = bounds();
      const ox = ((b.x0 + b.x1) - (fx0 + fx1)) / 2, oy = ((b.y0 + b.y1) - (yb + fy1)) / 2;
      if (Math.abs(ox) < 0.01 && Math.abs(oy) < 0.01) break;
      const right = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 0); right.y = 0; right.normalize();
      const fwd = new THREE.Vector3(-dir.x, 0, -dir.z).normalize();
      const halfW = d * Math.tan(THREE.MathUtils.degToRad(MAP_FOV / 2)) * aspect;
      const halfH = d * Math.tan(THREE.MathUtils.degToRad(MAP_FOV / 2)) / Math.sin(el);
      target.addScaledVector(right, ox * halfW).addScaledVector(fwd, oy * halfH);
    }
    place(d);
    return { d, pos: c.position.clone(), target };
  };
  // try bearings all round (and the two square to the long axis): the closest framing wins (biggest houses), with a
  // mild preference for the sun behind the viewer, so long or bent sections run corner to corner instead of as a thin strip
  const cands = [...cands0];
  for (let k = 0; k < 360; k += 15) cands.push(k);
  let best = fit(cands[0]), bestScore = Infinity;
  for (const az of cands) {
    const r = fit(az); const score = r.d * (1 + 0.3 * (diff(az) / 180));
    if (score < bestScore) { bestScore = score; best = r; }
  }
  return { pos: best.pos, target: best.target };
}
