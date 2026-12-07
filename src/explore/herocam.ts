import * as THREE from 'three';
import type { View } from './camera';
import { HERO_KEY, type HeroHandoff } from '../site/herohandoff';

// Hero -> 3D as one camera move (Kaiser via the top session, 2026-12-06, KAISER-LIST row 23): a click on a section of the
// home hero opens the 3D at the hero picture's exact camera, with the picture laid over it at the same framing; the
// picture cross-fades into the live 3D and the camera then flies into the section.
// The hero stills are Cycles renders of the final .blend (angle C). Their cameras, Blender coords (Z up), XYZ Euler:
//   desktop 16:9  loc 520.94,-327.70,255.17  rot 60,0,77  lens 28 mm on a 36 mm sensor (sensor fit: width)
//   phone   9:16  loc 628.04,-347.01,362.12  rot 60,0,77  lens 21 mm on a 36 mm sensor (sensor fit: height)
// three = Blender (x, z, -y). The page shows the picture object-fit: cover, centred, over the whole window, and so
// does the overlay here; the 3D camera takes the same cover crop (its vertical field from the picture's lens).
// The hero only hands over when it says its picture is angle C (data-cam="c" on .hero, or the ?hero=c check).
// shift: Blender's lens shift (shift_x, shift_y, in units of the frame's larger side), for an off-axis frame such as a
// 16:9 band cut from a portrait photo (the 0952 drone hero, the peer ~00:35). The view then carries the frame centre's
// offset from the lens axis in tangent units (View.shift); camera.ts applies it as a view offset, backdrop.ts in the
// still's projection
type Cam = { loc: number[]; rot: number[]; lens: number; aspect: number; fitW: boolean; shift?: [number, number] };
const CAMS: Record<'wide' | 'tall', Cam> = {
  wide: { loc: [520.94, -327.7, 255.17], rot: [60, 0, 77], lens: 28, aspect: 16 / 9, fitW: true },
  tall: { loc: [628.04, -347.01, 362.12], rot: [60, 0, 77], lens: 21, aspect: 9 / 16, fitW: false },
};
// Row 26 (Kaiser via the top session, 2026-12-06): hero -> a short transition -> the clicked section's still -> the
// live 3D cross-fades in at EXACTLY that still's camera (~0.8 s) and stays there. The section stills are Cycles plates
// of the final .blend (hero_rehaul_2026-12-06/plates_r1/plates_report.json). 2026-12-07: re-rendered with nothing hidden
// or dimmed (v13final2), so the 3D takes over at full colour too (no hover.flash at the hand-off).
const W = (loc: number[], rot: number[]): Cam => ({ loc, rot, lens: 32, aspect: 16 / 9, fitW: true });
const T = (loc: number[], rot: number[]): Cam => ({ loc, rot, lens: 24, aspect: 9 / 16, fitW: false });
// v13final2 (peer 2026-12-07, final4k_sec/plates_report.json): the final Blender stills' cameras
const SEC_CAMS: Record<number, Record<'wide' | 'tall', Cam>> = {
  1: { wide: W([-183.87, -65.91, 212.03], [50, 0, 257]), tall: T([-153.57, -72.97, 218.96], [50, 0, 257]) },
  2: { wide: W([-128.48, -236.07, 182.47], [50, 0, 257]), tall: T([-140.71, -234.34, 236.58], [50, 0, 257]) },
  3: { wide: W([473.36, -179.58, 344.1], [50, 0, 77]), tall: T([354.57, -146.47, 256.48], [50, 0, 77]) },
};
/** the section still for this screen shape (served next to the hero; ?debug&herocam uses the 960/540 plate previews) */
export function stillSrc(s: number, tall: boolean, debug = false): string | null {
  if (!SEC_CAMS[s]) return null;
  return debug ? `media/site/check/sec${s}_${tall ? 'tall' : 'wide'}_preview.jpg` : `media/site/sec${s}_${tall ? 'tall' : 'wide'}.webp`;
}
// The transition slot: hero picture -> section still. Today a dissolve; a generated clip per section and shape can
// replace it by naming it here (e.g. '1-wide': 'media/site/hero_to_sec1_wide.mp4'): the clip plays over the hero and
// its last frame must be the still.
const CLIPS: Record<string, string> = {};
const KEY = HERO_KEY;

/** explore: the hand-off, if the visitor came from the hero click just now (and for this section) */
export function takeHandOff(): HeroHandoff | null {
  let h: HeroHandoff | null = null;
  const q = new URLSearchParams(location.search); const dbg = q.get('herocam');
  if (dbg && q.has('debug')) {   // offline check: the angle-C previews, no home page needed (&herohold=0..1 holds the overlay)
    const tall = dbg === 'tall';
    return { s: +(new URLSearchParams(location.hash.slice(1)).get('section') ?? 0), tall, t: Date.now(),
      src: tall ? 'media/site/check/hero_tall_preview_540.jpg' : 'media/site/check/hero_preview_960.jpg' };
  }
  try { h = JSON.parse(sessionStorage.getItem(KEY) || 'null'); sessionStorage.removeItem(KEY); } catch { return null; }
  if (!h || Date.now() - h.t > 60000) return null;
  const s = +(new URLSearchParams(location.hash.slice(1)).get('section') ?? 0);
  return s === h.s ? h : null;
}

/** the hero camera as a three view + vertical field of view for a W x H window (cover crop) */
export function heroView(tall: boolean, W: number, H: number, groundY: number): View & { fov: number } {
  return camView(CAMS[tall ? 'tall' : 'wide'], W, H, groundY);
}
/** a section still's camera, the same way */
export function stillView(s: number, tall: boolean, W: number, H: number, groundY: number): (View & { fov: number }) | null {
  const c = SEC_CAMS[s]?.[tall ? 'tall' : 'wide']; return c ? camView(c, W, H, groundY) : null;
}

function camView(c: Cam, W: number, H: number, groundY: number): View & { fov: number } {
  const r = c.rot.map((d) => THREE.MathUtils.degToRad(d));
  // Blender XYZ Euler = Rz * Ry * Rx; the camera looks down its local -Z with +Y up
  const m = new THREE.Matrix4().makeRotationZ(r[2]).multiply(new THREE.Matrix4().makeRotationY(r[1])).multiply(new THREE.Matrix4().makeRotationX(r[0]));
  const db = new THREE.Vector3(0, 0, -1).applyMatrix4(m);
  const dir = new THREE.Vector3(db.x, db.z, -db.y).normalize();
  const pos = new THREE.Vector3(c.loc[0], c.loc[2], -c.loc[1]);
  const t = (pos.y - groundY) / Math.max(0.05, -dir.y);
  const target = pos.clone().addScaledVector(dir, t);
  // picture half-tangents: the sensor's fitted side gets 18 mm / lens
  const k = 18 / c.lens; const hx = c.fitW ? k : k * c.aspect; const hy = c.fitW ? k / c.aspect : k;
  const A = W / H;
  const hyWin = A > c.aspect ? hx / A : hy;   // window wider than the picture: width fills, top and bottom cropped
  const big = 2 * Math.max(hx, hy);
  const shift: [number, number] | undefined = c.shift && (c.shift[0] || c.shift[1]) ? [c.shift[0] * big, c.shift[1] * big] : undefined;
  return { pos, target, fov: THREE.MathUtils.radToDeg(2 * Math.atan(hyWin)), shift };
}

/** load a picture fully (decoded) before it is shown; null if it is missing */
export async function loadPicture(src: string): Promise<HTMLImageElement | null> {
  const img = new Image(); img.src = src;
  try { await img.decode(); return img; } catch { return null; }
}

/** the transition slot: from the hero overlay to the section still, which ends up as the overlay over the 3D */
export async function heroToStill(hero: HTMLImageElement, still: HTMLImageElement, key: string): Promise<HTMLImageElement> {
  const top = overlay(still.src); top.style.opacity = '0'; top.style.zIndex = '1001';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clip = CLIPS[key];
  if (clip && !reduce) {
    const v = document.createElement('video');
    Object.assign(v, { src: clip, muted: true, playsInline: true, preload: 'auto' });
    v.setAttribute('aria-hidden', 'true');
    Object.assign(v.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', objectFit: 'cover', zIndex: '1000', pointerEvents: 'none' });
    document.body.appendChild(v);
    const ok = await v.play().then(() => true, () => false);
    if (ok) { hero.remove(); await new Promise((r) => { v.onended = r; v.onerror = r; }); }
    top.style.transition = 'none'; top.style.opacity = '1'; v.remove(); hero.remove();
    top.style.transition = 'opacity 800ms cubic-bezier(0.22, 0.7, 0.12, 1)';
    return top;
  }
  if (reduce || new URLSearchParams(location.search).has('herohold')) { top.style.transition = 'none'; top.style.opacity = '1'; hero.remove(); return top; }
  top.style.transition = 'opacity 700ms cubic-bezier(0.4, 0, 0.2, 1)';
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  top.style.opacity = '1';
  await new Promise((r) => setTimeout(r, 740));
  hero.remove(); top.style.transition = 'opacity 800ms cubic-bezier(0.22, 0.7, 0.12, 1)';
  return top;
}

/** the hero picture over the 3D, same cover framing as on the home page */
export function overlay(src: string): HTMLImageElement {
  const img = document.createElement('img');
  img.src = src; img.alt = ''; img.setAttribute('aria-hidden', 'true'); img.className = 'hero-handoff';
  Object.assign(img.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', objectFit: 'cover', zIndex: '1000',
    pointerEvents: 'none', transition: 'opacity 900ms cubic-bezier(0.22, 0.7, 0.12, 1)', opacity: '1' });
  document.body.appendChild(img);
  return img;
}

export function fadeOut(img: HTMLImageElement): Promise<void> {
  return new Promise((res) => {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const hold = new URLSearchParams(location.search).get('herohold');
    if (hold != null) { img.style.transition = 'none'; img.style.opacity = hold; res(); return; }
    if (reduce) { img.remove(); res(); return; }
    requestAnimationFrame(() => { img.style.opacity = '0'; });
    setTimeout(() => { img.remove(); res(); }, parseFloat(getComputedStyle(img).transitionDuration) * 1000 + 50);
  });
}
