import { isFocusedSection } from './estate';
import * as THREE from 'three';
import type { Overview } from './camera';
import { heroHover } from '../site/herohover';
import { stillSrc, stillView, heroView, loadPicture, overlay, fadeOut } from './herocam';

// KAISER RULE (2026-12-07, via the review session): the estate overview is a fixed photoreal still, never a 3D view the
// visitor can move: "I don't want the user to be able to like move around the model ... you only show the 3D model of
// the state when he gets close to it. And by close, I mean like clicking on a sector. Not zooming in himself ... as
// simple as possible and as polished as possible, yet it's foolproof."
// Two overview stills, the same in every way (hover lights a section, a click or a second tap goes in, no drag/zoom):
//   'c'   Drone view: the angle-C hero still (media/site/hero_c_*.webp, hero_sec{n} masks)
//   'top' Top view:   straight down, the v13final2 Blender top view (media/site/top_*.webp, top_sec{n} / top_tall_sec{n} masks)
// There is never a 3D flight over the terrain. Into a section: a slight push (6 %, 0.65 s) on the overview still while
// the section's own still dissolves in (0.5 s), then a 0.5 s cross-fade to the 3D at exactly that still's camera. Back:
// the section still over the 3D (0.4 s), then the overview still under it easing back from 6 % (row 64, 2026-12-07:
// Kaiser "go lightly on those transitioning animations"; it was a 1.2 s 1.75x push-in).
export type HomeView = 'c' | 'top';
export interface StillNav {
  atHome(): boolean;
  view(): HomeView;
  setView(v: HomeView): Promise<void>;
  /** overview still -> push-in -> section still -> section 3D at the still's camera (from a section: still to still) */
  toSection(s: number): Promise<void>;
  /** section still over the 3D, then a pull-out to the overview still */
  toHome(): Promise<void>;
  /** the overview still fades out over the 3D at the hero camera (walk, tour) */
  leaveHome(): Promise<void>;
  /** row 64: the overview still fades out over whatever the 3D shows now (on foot), the camera untouched */
  liftOff(): Promise<void>;
  /** already at a section's still camera (the home page hand-off): no transition, just take the still away */
  arrived(s?: number): Promise<void>;
}

const VIEWS: Record<HomeView, { label: string; wide: string; tall?: string; mask: string; tallMask?: string; land?: string; tallLand?: string; alt: string }> = {
  c: { label: 'Drone view', wide: 'media/site/hero_c_wide.webp', tall: 'media/site/hero_c_tall.webp',
    mask: 'media/site/hero_sec{n}.png', tallMask: 'media/site/hero_tall_sec{n}.png', land: 'media/site/hero_land.png', tallLand: 'media/site/hero_tall_land.png',
    alt: 'Valora from above: single-storey homes on green plots on both banks of the river, the forested valley around them' },
  top: { label: 'Top view', wide: 'media/site/top_wide.webp', tall: 'media/site/top_tall.webp',
    mask: 'media/site/top_sec{n}.png', tallMask: 'media/site/top_tall_sec{n}.png',
    alt: 'Valora seen straight from above: the three sections, their plots and roads, the river between them' },
};
// row 64 (Kaiser 2026-12-07: "go lightly on those transitioning animations, so that none of the ugly things are of any
// concern"): a short dissolve with a slight push (6 %), never a long zoom; every step 0.4-0.65 s (was a 1.2 s 1.75x push)
const PUSH = 650, FADE = 500, ZOOM = 1.06, DISSOLVE = 500;
const EASE = 'cubic-bezier(0.65, 0, 0.35, 1)';
const tallNow = () => matchMedia('(max-aspect-ratio: 4/5)').matches;
const frames = (n = 2) => new Promise<void>((r) => { const f = (k: number) => (k ? requestAnimationFrame(() => f(k - 1)) : r()); f(n); });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function createStillNav(o: {
  ov: Overview; camera: THREE.PerspectiveCamera; lawnY: number;
  /** a section was chosen on a still (main passes the UI's goSection, so the bar, the hash and the card follow) */
  go: (s: number) => void;
  /** row 63: the phone overview's calm section tags, the line under each name ("45 homes, tap to explore") */
  secLabel?: (s: number) => string;
  /** the place is now s (0 = home): backdrop order, house detail, section light, redraw */
  place: (s: number, flash?: boolean) => void;   // flash: the section highlight (others dimmed) for a moment
  startAtHome: boolean;
  /** the still covers the whole canvas (on, once faded in) or not: main stops the 3D's idle redraws under it */
  covered?: (on: boolean) => void;
  /** once the section's 3D shows: ease the view so every house and tag is clear of the bar (ui.settleSection) */
  settle?: (s: number, immediate?: boolean) => void;
  prepareBackdrop: (s: number, picture?: HTMLImageElement) => Promise<void>;
  revealed: () => void;
}): StillNav {
  const layers = {} as Record<HomeView, HTMLElement>;
  for (const k of ['c', 'top'] as HomeView[]) {
    const V = VIEWS[k]; const el = document.createElement('section');
    el.className = 'hero xhome off instant'; el.dataset.view = k; el.inert = true;
    el.setAttribute('aria-label', `Valora estate, ${V.label.toLowerCase()}. Choose a section to explore it in 3D.`);
    if (k === 'c') el.dataset.cam = 'c';
    el.dataset.hoverMask = V.mask; if (V.tallMask) el.dataset.hoverTallMask = V.tallMask;
    if (V.land) el.dataset.hoverLand = V.land; if (V.tallLand) el.dataset.hoverTallLand = V.tallLand;
    el.innerHTML = `<picture>${V.tall ? `<source media="(max-aspect-ratio: 4/5)" srcset="${V.tall}">` : ''}<img class="hero-img" src="${V.wide}" alt="${V.alt}"${k === 'c' ? ' fetchpriority="high"' : ''}></picture>`;
    // nothing reaches the 3D from here: no drag, no wheel or pinch zoom, no browser pinch either
    el.addEventListener('wheel', (e) => e.preventDefault(), { passive: false });
    el.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
    el.addEventListener('gesturestart', (e) => e.preventDefault());
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    document.body.appendChild(el);
    heroHover(el, { go: (s) => o.go(s), calm: o.secLabel });
    layers[k] = el;
  }
  // the switch between the two overview stills (only at home)
  const sw = document.createElement('div'); sw.className = 'xview off'; sw.setAttribute('role', 'group'); sw.setAttribute('aria-label', 'Overview');
  sw.innerHTML = (['c', 'top'] as HomeView[]).map((k) => `<button type="button" data-v="${k}" aria-pressed="${k === 'c'}">${VIEWS[k].label}</button>`).join('');
  document.body.appendChild(sw);
  const placeSwitch = () => { const b = document.querySelector('.xbar')?.getBoundingClientRect().bottom ?? 64; sw.style.top = `${Math.round(b + 12)}px`; };
  placeSwitch(); addEventListener('resize', () => requestAnimationFrame(placeSwitch));
  sw.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest('button'); if (b) void nav.setView(b.dataset.v as HomeView); });

  let view: HomeView = 'c'; let home = o.startAtHome; let seq = 0; let cur = 0; let coverSeq = 0;
  const lock = (on: boolean) => { o.ov.locked = on; o.ov.controls.enabled = !on; };
  const showLayer = (k: HomeView, on: boolean, instant: boolean) => {
    const el = layers[k]; el.classList.toggle('instant', instant); el.classList.toggle('off', !on); el.inert = !on;
  };
  const show = (instant: boolean) => {
    showLayer(view, true, instant); showLayer(view === 'c' ? 'top' : 'c', false, true);
    sw.classList.remove('off'); home = true; lock(true);
    const k = ++coverSeq; window.setTimeout(() => { if (home && k === coverSeq) o.covered?.(true); }, instant ? 0 : 800);
  };
  const hide = (instant: boolean) => {
    showLayer('c', false, instant); showLayer('top', false, instant); sw.classList.add('off'); home = false; lock(false);
    coverSeq++; o.covered?.(false);
  };
  const resetZoom = (el: HTMLElement) => { el.style.transition = ''; el.style.transform = ''; el.style.transformOrigin = ''; };
  if (home) show(true); else hide(true);

  const stills = new Map<string, Promise<HTMLImageElement | null>>();
  const still = (s: number) => {
    const src = stillSrc(s, tallNow()); if (!src) return Promise.resolve(null);
    let p = stills.get(src); if (!p) { p = loadPicture(src); stills.set(src, p); } return p;
  };
  // where a section sits on an overview still (its mask's centre, cover-fitted like the picture), for the push-in
  const centres = new Map<string, Promise<[number, number] | null>>();
  const centre = (k: HomeView, s: number) => {
    const V = VIEWS[k]; const src = (tallNow() && V.tallMask ? V.tallMask : V.mask).replace('{n}', String(s));
    let p = centres.get(src);
    if (!p) {
      p = (async () => {
        const im = new Image(); im.src = src; await im.decode();
        const w = 160, h = Math.max(1, Math.round((160 * im.naturalHeight) / im.naturalWidth));
        const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; g.drawImage(im, 0, 0, w, h);
        const d = g.getImageData(0, 0, w, h).data; let sx = 0, sy = 0, n = 0;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = d[(y * w + x) * 4]; if (v > 128) { sx += x; sy += y; n++; } }
        return n ? [sx / n / w, sy / n / h] as [number, number] : null;
      })().catch(() => null);
      centres.set(src, p);
    }
    return p.then((uv) => {
      if (!uv) return null;
      const img = layers[k].querySelector<HTMLImageElement>('img.hero-img'); const iw = img?.naturalWidth || 16, ih = img?.naturalHeight || 9;
      const W = innerWidth, H = innerHeight; const kk = Math.max(W / iw, H / ih);
      return [(W - iw * kk) / 2 + uv[0] * iw * kk, (H - ih * kk) / 2 + uv[1] * ih * kk] as [number, number];
    });
  };
  const camTo = (v: { pos: THREE.Vector3; target: THREE.Vector3; fov?: number; shift?: [number, number] }) => {
    const c = o.camera; o.ov.cancelFlight();
    if (v.fov) { c.fov = v.fov; c.updateProjectionMatrix(); }
    o.ov.setShift(v.shift ?? [0, 0]); o.ov.area?.expandByPoint(v.target);   // the still's own view is always allowed
    // the still's view is where the fence measures from BEFORE the controls see it (v13final2 match proof, 2026-12-07:
    // measured from the previous view, the fence cut the jump to 70-85 % of the way and the 3D sat 20-40 px off the still)
    c.position.copy(v.pos); o.ov.controls.target.copy(v.target); c.lookAt(v.target); o.ov.fenceReset(); o.ov.controls.update(); o.ov.fenceReset();
  };
  const toHeroCam = () => camTo(heroView(tallNow(), innerWidth, innerHeight, o.lawnY));

  const nav: StillNav = {
    atHome: () => home,
    view: () => view,
    async setView(v) {
      if (v === view) return; const my = ++seq; const from = view; view = v;
      sw.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v)));
      if (!home) return;
      // a cross-fade between the two overview stills; both stay locked
      layers[v].style.zIndex = '6'; showLayer(v, true, reduce());
      await wait(reduce() ? 0 : FADE + 20); if (my !== seq) return;
      showLayer(from, false, true); layers[v].style.zIndex = '';
    },
    async toSection(s) {
      const my = ++seq;
      const img = await still(s); if (my !== seq) return;
      const v = stillView(s, tallNow(), innerWidth, innerHeight, o.lawnY); if (!v) return;
      const top = overlay(img?.src ?? ''); top.classList.add('xstill'); top.style.zIndex = '6';
      if (isFocusedSection(s)) {
        if (!img) top.remove();
        try {
          // Paint the downloaded picture before uploading it to the GPU.
          if (img) await frames(1);
          if (my !== seq) return;
          await o.prepareBackdrop(s, img ?? undefined);
          if (my !== seq) return;
          hide(true); camTo(v); o.place(s, false); cur = s;
          (window as any).__handoffCam = o.camera.position.toArray();
          const q = new URLSearchParams(location.search);
          if (!(q.has('debug') && q.has('nosettle'))) o.settle?.(s, true);
          await frames(2);
          if (img && my === seq) {
            top.style.transition = 'opacity 180ms ease-out';
            await fadeOut(top);
          }
          if (my === seq) o.revealed();
        } finally { top.remove(); }
        return;
      }
      if (home && !reduce()) {
        // 1) push in on the overview still toward the section
        const el = layers[view]; const at = await centre(view, s); if (my !== seq) { top.remove(); return; }
        top.style.opacity = '0';
        if (at) {
          el.style.transformOrigin = `${at[0]}px ${at[1]}px`; el.style.transition = `transform ${PUSH}ms ${EASE}`;
          await frames(); el.style.transform = `scale(${ZOOM})`; await wait(PUSH - DISSOLVE);
        }
        // 2) the section's still dissolves in over the push
        if (img) { top.style.transition = `opacity ${DISSOLVE}ms ${EASE}`; await frames(); top.style.opacity = '1'; await wait(DISSOLVE + 40); }
        else top.remove();
        if (my !== seq) { top.remove(); resetZoom(el); return; }
        hide(true); resetZoom(el);
      } else if (img && !reduce()) {   // section to section: still over still, never a flight over the valley
        top.style.opacity = '0'; top.style.transition = `opacity ${FADE}ms cubic-bezier(0.4, 0, 0.2, 1)`;
        await frames(); top.style.opacity = '1'; await wait(FADE + 20);
        if (my !== seq) { top.remove(); return; }
        hide(true);
      } else { if (!img) top.remove(); hide(true); }
      // 3) under the still: the 3D at the still's own camera, then the still fades into it (pixels match)
      // 2026-12-07 (peer + top session): the section stills show everything at full colour, so the 3D under the still
      // does too: no highlight flash at the hand-off (only when there is no still to fade out of)
      await o.prepareBackdrop(s, img ?? undefined);
      if (my !== seq) { top.remove(); return; }
      camTo(v); o.place(s, !img); cur = s;
      await frames(3);
      if (img) { top.style.transition = `opacity ${DISSOLVE}ms cubic-bezier(0.22, 0.7, 0.12, 1)`; await fadeOut(top); }
      (window as any).__handoffCam = o.camera.position.toArray().map((x) => +x.toFixed(2));   // checks: the 3D under the still, before any settle
      // ?debug&nosettle: stay at the still's camera (the hand-off match proof photographs the 3D there)
      const q = new URLSearchParams(location.search);
      if (my === seq && !(q.has('debug') && q.has('nosettle'))) o.settle?.(s);
      if (my === seq) o.revealed();
    },
    async toHome() {
      const my = ++seq; if (home) return;
      const s = cur; const el = layers[view];
      const img = s && !reduce() ? await still(s) : null; if (my !== seq) return;
      lock(true);
      if (!img) { show(reduce()); await wait(reduce() ? 0 : FADE + 20); if (my !== seq) return; toHeroCam(); o.place(0); cur = 0; return; }
      // 1) the section's still over the 3D
      const top = overlay(img.src); top.classList.add('xstill'); top.style.zIndex = '6'; top.style.opacity = '0';
      top.style.transition = `opacity 400ms ${EASE}`; await frames(); top.style.opacity = '1'; await wait(430);
      if (my !== seq) { top.remove(); return; }
      // 2) the overview still under it, pushed in on that section, then the pull-out while the section still dissolves
      const at = await centre(view, s);
      if (at) { el.style.transition = 'none'; el.style.transformOrigin = `${at[0]}px ${at[1]}px`; el.style.transform = `scale(${ZOOM})`; }
      show(true); toHeroCam(); o.place(0); cur = 0;
      await frames(2);
      el.style.transition = `transform ${PUSH}ms ${EASE}`; el.style.transform = 'scale(1)';
      top.style.transition = `opacity ${DISSOLVE}ms ${EASE}`; top.style.opacity = '0';
      await wait(PUSH + 30); top.remove(); if (my === seq) resetZoom(el);
    },
    async leaveHome() {
      ++seq; if (!home) return;
      toHeroCam(); o.place(0); cur = 0;
      hide(reduce()); await wait(reduce() ? 0 : FADE + 20);
    },
    async liftOff() {
      ++seq; if (!home) return; cur = 0;
      showLayer('c', false, reduce()); showLayer('top', false, reduce()); sw.classList.add('off'); home = false;
      o.ov.locked = false; coverSeq++; o.covered?.(false);   // the map controls stay as the mode has them (off on foot)
      await wait(reduce() ? 0 : FADE + 20);
    },
    async arrived(s) {
      const my = ++seq;
      hide(true); cur = s ?? 0;
      if (s) o.settle?.(s, isFocusedSection(s));
      // Optional downloads can start after the startup picture has finished fading.
      const fades = document.getElementById('loader')?.getAnimations() ?? [];
      await Promise.allSettled(fades.map(animation => animation.finished));
      if (my === seq) o.revealed();
    },
  };
  return nav;
}
