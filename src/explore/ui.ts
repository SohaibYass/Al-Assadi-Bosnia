import * as THREE from 'three';
import type { Hover } from './hover';
import type { Estate, Plot, V2 } from './estate';
import { plotAt, plotLabel, sectionLabel } from './estate';
import type { World } from './world';
import type { Ground } from './ground';
import type { Houses } from './houses';
import type { Overview, View } from './camera';
import { viewOfBox, viewOfPoints, walkFov, MAP_FOV, FREE_MAP } from './camera';
import type { Walk } from './walk';
import type { StillNav } from './stillnav';
import { terraceView } from './walk';
import { CONTACT, HOUSE } from '../config';
import { createGallery } from './gallery';
import { stillView } from './herocam';

export interface App {
  world: World; estate: Estate; ground: Ground; houses: Houses; ov: Overview; walk: Walk;
  home: View; est: [number, number, number, number]; hover: Hover;
  /** the fixed hero still as the estate overview (Kaiser 2026-12-07); without it the overview is the free 3D map */
  nav?: StillNav;
  /** row 64: resolves when the panorama for the walk just started is on (main.ts) */
  panoReady?: () => Promise<unknown>;
}
type Mode = 'overview' | 'walk' | 'tour';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const fmt = new Intl.NumberFormat('en-GB');
const m2 = (n: number) => `${fmt.format(Math.round(n))} m²`;

export function createUI() {
  const body = document.body;
  const bar = document.querySelector('.loader-bar span') as HTMLElement;
  const barRole = document.querySelector('.loader-bar') as HTMLElement;
  let app: App | null = null;
  const modeFns = new Set<(m: 'overview' | 'walk') => void>();
  let mode: Mode = 'overview';
  let current: Plot | null = null;
  let labelsOn = localStorage.getItem('valora.labels') !== '0';

  // live regions are read out by screen readers: settle a changing text before it is spoken (typing, walking past plots)
  function settle(id: string, text: string, ms: number) {
    const el = $(id); clearTimeout((el as any)._s);
    if (!text || el.textContent === text) { if (!text) el.textContent = ''; return; }
    (el as any)._s = setTimeout(() => { el.textContent = text; }, ms);
  }
  function toast(t: string) {
    const el = $('toast'); el.textContent = t; el.classList.add('on');
    clearTimeout((el as any)._t); (el as any)._t = setTimeout(() => el.classList.remove('on'), 2200);
  }

  async function copyText(t: string): Promise<boolean> {
    try { await navigator.clipboard.writeText(t); return true; } catch { /* no clipboard (older browser, not https): the old way */ }
    const ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove(); return ok;
  }

  // ---------- derived facts ----------
  const near: Record<string, { river: boolean; pool: boolean; playground: boolean }> = {};
  function computeNear(e: Estate) {
    const segDist = (x: number, z: number, poly: V2[]) => {
      let best = Infinity;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [ax, az] = poly[j], [bx, bz] = poly[i]; const dx = bx - ax, dz = bz - az; const L2 = dx * dx + dz * dz || 1;
        let t = ((x - ax) * dx + (z - az) * dz) / L2; t = Math.max(0, Math.min(1, t));
        best = Math.min(best, Math.hypot(x - (ax + t * dx), z - (az + t * dz)));
      }
      return best;
    };
    const am = e.amenities ?? {};
    for (const p of e.plots) {
      let dr = Infinity;
      for (const r of e.river ?? []) for (const [x, z] of p.outline) dr = Math.min(dr, segDist(x, z, r));
      const d = (k: string) => (am[k] ? Math.hypot(p.center[0] - am[k][0], p.center[2] - am[k][2]) : Infinity);
      near[p.id] = { river: dr < 30, pool: d('pool') < 130, playground: d('playground') < 130 };
    }
  }

  // ---------- highlights on the ground ----------
  const hlGroup = new THREE.Group(); hlGroup.name = 'highlights';
  const selMat = new THREE.MeshBasicMaterial({ color: '#c9a57c', transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false });
  const matchMat = new THREE.MeshBasicMaterial({ color: '#f1ede4', transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false });
  const selFill = new THREE.MeshBasicMaterial({ color: '#c9a57c', transparent: true, opacity: 0.16, depthWrite: false, toneMapped: false });
  let selMesh: THREE.Object3D | null = null; let matchMesh: THREE.Mesh | null = null;
  function ribbon(polys: V2[][], y: number, w: number): THREE.BufferGeometry {
    const pos: number[] = []; const idx: number[] = [];
    for (const poly of polys) {
      const n = poly.length;
      for (let i = 0; i < n; i++) {
        const a = poly[i], b = poly[(i + 1) % n];
        const dx = b[0] - a[0], dz = b[1] - a[1]; const L = Math.hypot(dx, dz) || 1; const nx = -dz / L * w / 2, nz = dx / L * w / 2;
        const o = pos.length / 3;
        pos.push(a[0] - nx, y, a[1] - nz, a[0] + nx, y, a[1] + nz, b[0] + nx, y, b[1] + nz, b[0] - nx, y, b[1] - nz);
        idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
  }
  function fillGeo(poly: V2[], y: number) {
    const shape = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, -z)));
    const g = new THREE.ShapeGeometry(shape); g.rotateX(-Math.PI / 2); g.translate(0, y, 0); return g;
  }
  function setSelection(p: Plot | null) {
    if (selMesh) { hlGroup.remove(selMesh); selMesh.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); selMesh = null; }
    if (p && app) {
      const y = app.estate.lawnY + 0.12; const g = new THREE.Group();
      g.add(new THREE.Mesh(ribbon([p.outline], y + 0.01, 0.55), selMat), new THREE.Mesh(fillGeo(p.outline, y), selFill));
      g.children.forEach((c) => { c.renderOrder = 3; }); selMesh = g; hlGroup.add(g);
    }
    app?.world.requestRender();
  }
  function setMatches(list: Plot[] | null) {
    if (matchMesh) { hlGroup.remove(matchMesh); matchMesh.geometry.dispose(); matchMesh = null; }
    if (list && list.length && app) {
      matchMesh = new THREE.Mesh(ribbon(list.map((p) => p.outline), app.estate.lawnY + 0.1, 0.42), matchMat); matchMesh.renderOrder = 2; hlGroup.add(matchMesh);
    }
    app?.houses.setHighlight(list ? new Set(list.map((p) => p.id)) : null);
    pinDim = list ? new Set(list.map((p) => p.id)) : null;
    app?.world.requestRender();
  }

  // ---------- labels over the 3D ----------
  const pinsEl = $('pins');
  const secPins: { el: HTMLElement; pos: THREE.Vector3; s: number }[] = [];
  const plotPins: { el: HTMLElement; pos: THREE.Vector3; p: Plot }[] = [];
  let pinDim: Set<string> | null = null;
  const lastCam = new THREE.Matrix4(); const v = new THREE.Vector3();
  function buildPins(e: Estate) {
    for (const [k, s] of Object.entries(e.sections)) {
      const el = document.createElement('button'); el.className = 'pin pin-sec'; el.type = 'button'; el.tabIndex = -1;
      el.innerHTML = `<b>${s.name}</b><span>${s.houses} houses</span>`;
      el.addEventListener('click', () => goSection(+k));
      // hover: the section lights up and lifts with its label (mouse only; a tap flies in with the light playing)
      el.addEventListener('pointerenter', (ev) => { if (ev.pointerType === 'mouse') { app?.hover.section(+k); el.classList.add('hover'); } });
      el.addEventListener('pointerleave', () => { app?.hover.section(0); el.classList.remove('hover'); });
      pinsEl.appendChild(el);
      secPins.push({ el, s: +k, pos: new THREE.Vector3((s.bbox[0] + s.bbox[2]) / 2, e.lawnY + 6, (s.bbox[1] + s.bbox[3]) / 2) });
    }
    for (const p of e.plots) {
      const el = document.createElement('button'); el.type = 'button'; el.tabIndex = -1;
      el.className = `pin pin-plot${p.kind === 'shared' ? ' shared' : ''}`;
      el.textContent = p.kind === 'shared' ? (p.use ?? '').split(' and ')[0] : p.plot;
      // row 63 (phone): a tap on a dot puts it in focus; a second tap (or a tap on its tag) opens the card
      el.addEventListener('click', () => { if (phoneTags() && focusId !== p.id && card.hidden) setFocus(p, 'dot'); else openPlot(p, { fly: true }); });
      el.addEventListener('pointerenter', (ev) => { if (ev.pointerType === 'mouse') { app?.hover.plot(p); el.classList.add('hover'); } });
      el.addEventListener('pointerleave', () => { app?.hover.plot(null); el.classList.remove('hover'); });
      pinsEl.appendChild(el);
      const at = p.house ? [p.house.pos[0], e.lawnY + 7.6, p.house.pos[2]] : [p.center[0], e.lawnY + 2, p.center[2]];
      plotPins.push({ el, p, pos: new THREE.Vector3(at[0], at[1], at[2]) });
    }
  }
  const TAG_H = 26;   // a plot tag's height above its anchor (the tag sits 5 px above the roof point)
  function placePins(force = false) {
    if (!app || mode === 'walk') return;
    const cam = app.world.camera;
    if (!force && cam.matrixWorld.equals(lastCam)) return;
    lastCam.copy(cam.matrixWorld);
    const W = innerWidth, H = innerHeight; const dist = cam.position.distanceTo(app.ov.controls.target);
    const headB = (document.querySelector('.xbar') as HTMLElement).getBoundingClientRect().bottom + 4;
    const cardL = !card.hidden && W > 760 ? card.getBoundingClientRect().left - 8 : W;
    const cardT = !card.hidden && W <= 760 ? card.getBoundingClientRect().top - 8 : H;
    const tg = app.ov.controls.target; const sb = secNow ? app.estate.sections[String(secNow)]?.bbox : null;
    // still looking at that section (not panned away from it): its numbers only, at any distance up to a section view
    const inSec = !!sb && dist < 900 && tg.x > sb[0] - 40 && tg.x < sb[2] + 40 && tg.z > sb[1] - 40 && tg.z < sb[3] + 40;
    const showSec = dist > 420 && !inSec && mode !== 'tour';
    for (const sp of secPins) {
      v.copy(sp.pos).project(cam);
      const vis = showSec && v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 && ((1 - v.y) / 2) * H > headB + 40;
      sp.el.hidden = !vis;
      if (vis) {
        // whole label on screen: kept a margin inside the left and right edges (it points at its section from there)
        const el = sp.el as HTMLElement & { _w?: number }; if (!el._w) el._w = el.offsetWidth;
        const half = (el._w || 120) / 2 + 10; const sx = Math.min(W - half, Math.max(half, ((v.x + 1) / 2) * W));
        sp.el.style.transform = `translate3d(${sx}px, ${((1 - v.y) / 2) * H}px, 0) translate(-50%, -100%)`;
      }
    }
    const showPlots = labelsOn && (dist < 340 || inSec) && mode !== 'tour';
    if (phoneTags()) { placeDots(cam, W, H, headB, cardT, inSec, showPlots); return; }
    tagFocus.hidden = true; strip.hidden = true;
    const placed: { pp: (typeof plotPins)[number]; sx: number; sy: number; pr: number }[] = [];
    for (const pp of plotPins) {
      pp.el.classList.remove('dot', 'focus');
      if (!showPlots || (inSec && pp.p.section !== secNow)) { pp.el.hidden = true; continue; }
      v.copy(pp.pos).project(cam);
      const d = cam.position.distanceTo(pp.pos);
      const sx = ((v.x + 1) / 2) * W, sy = ((1 - v.y) / 2) * H;
      // never under the top bar or the open card
      const vis = v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05 && (d < 420 || inSec) && sy - TAG_H > headB && sx < cardL && sy < cardT;
      pp.el.hidden = !vis;
      if (vis) {
        // labels never sit on top of each other: shared places first, then the nearest plots; a pin that would
        // overlap one already placed waits until the camera is closer
        const pr = current?.id === pp.p.id ? -1 : (pp.p.kind === 'shared' ? 0 : 1) * 1e5 + d;
        placed.push({ pp, sx, sy, pr });
        pp.el.style.transform = `translate3d(${sx}px, ${sy}px, 0) translate(-50%, calc(-100% - 5px))`;   // above the roof, never on it
        pp.el.classList.toggle('on', current?.id === pp.p.id);
        pp.el.classList.toggle('dim', !!pinDim && !pinDim.has(pp.p.id));
      }
    }
    if (placed.length > 1) {
      placed.sort((a, b) => a.pr - b.pr);
      const kept: { sx: number; sy: number; w: number; h: number }[] = [];
      for (const q of placed) {
        const el = q.pp.el as HTMLElement & { _wh?: [number, number] };   // size measured once (labels never change)
        if (!el._wh || !el._wh[0]) el._wh = [el.offsetWidth, el.offsetHeight];
        const w = el._wh[0] || 30, h = el._wh[1] || 22;
        const gap = W < 760 ? 5 : 2;   // a little more air on a phone
        // Kaiser 2026-12-07: every house keeps its tag. A tag that would overlap one already placed takes the nearest
        // free spot beside its own house (above, the sides, below the roof) instead of disappearing
        // where houses bunch up in the distance a compact tag is tried before any tag would be dropped
        const find = (w: number, h: number, g: number) => {
          const hits = (x: number, y: number) => kept.some((k) => Math.abs(k.sx - x) < (k.w + w) / 2 + g && Math.abs(k.sy - y) < (k.h + h) / 2 + g)
            || y - h - 5 < headB || x - w / 2 < 2 || x + w / 2 > W - 2 || x > cardL || y > cardT;
          const dy = h + g, dx = w + g;
          const spots: [number, number][] = [[0, 0], [0, -dy], [-dx * 0.75, -dy * 0.5], [dx * 0.75, -dy * 0.5], [-dx, 0], [dx, 0], [0, dy + 10], [-dx * 0.75, -dy * 1.5], [dx * 0.75, -dy * 1.5], [0, -2 * dy], [-dx * 1.5, -dy], [dx * 1.5, -dy], [-dx * 1.5, 0], [dx * 1.5, 0], [-dx, dy + 10], [dx, dy + 10], [0, -3 * dy]];
          return spots.find(([ox, oy]) => !hits(q.sx + ox, q.sy + oy)) ?? null;
        };
        let at = find(w, h, gap); let mini = false; let ww = w, hh = h;
        if (!at && q.pp.p.kind !== 'shared') { ww = Math.round(w * 0.72); hh = Math.round(h * 0.78); at = find(ww, hh, 1); mini = !!at; }
        q.pp.el.classList.toggle('tagsm', mini);
        if (!at) { q.pp.el.hidden = true; continue; }
        const x = q.sx + at[0], y = q.sy + at[1]; kept.push({ sx: x, sy: y, w: ww, h: hh });
        if (at[0] || at[1]) q.pp.el.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, calc(-100% - 5px))`;
      }
    }
  }

  // ---------- row 63: phone tags (Kaiser 2026-12-07, option b with the review's three touches) ----------
  // On a phone every house is the same quiet dot (plaster, pine ring). ONE house is in focus: its dot grows (1.6x,
  // filled pine) and its tag rises from it on a hairline. The strip along the bottom lists every plot of the section and
  // the shared places; the focused chip is lit in the same pine. A tap on a dot or a chip moves the focus (the tag glides
  // there, 0.26 s) and the strip follows; a swipe on the strip moves the focus on the map. A second tap on the focused dot,
  // or a tap on its tag, opens the card. First time per visit: "Tap any house or swipe to explore" (3 s or the first touch).
  // Desktop is unchanged (the numbered tags).
  const phoneTags = () => innerWidth < 760;
  const tagFocus = document.createElement('button'); tagFocus.type = 'button'; tagFocus.className = 'tagfocus'; tagFocus.hidden = true;
  tagFocus.innerHTML = '<span class="tf-pill"><b></b><small></small></span><span class="tf-line"></span>';
  pinsEl.appendChild(tagFocus);
  const strip = document.createElement('nav'); strip.className = 'tagstrip'; strip.hidden = true; strip.setAttribute('aria-label', 'Plots in this section');
  const stripRow = document.createElement('div'); stripRow.className = 'tagstrip-row'; strip.appendChild(stripRow);
  const tagHint = document.createElement('p'); tagHint.className = 'tag-hint'; tagHint.textContent = 'Tap any house or swipe to explore'; tagHint.hidden = true;
  document.body.append(strip, tagHint);
  let focusId: string | null = null; let stripSec = 0; let progScroll = 0; let moveT = 0;
  const sharedName = (p: Plot) => (p.use ?? '').split(' and ')[0] || plotLabel(p);
  const chips = new Map<string, HTMLButtonElement>();
  function buildStrip(s: number) {
    if (!app || stripSec === s) return; stripSec = s; stripRow.innerHTML = ''; chips.clear();
    const list = app.estate.plots.filter((p) => p.section === s)
      .sort((a, b) => (a.kind === 'shared' ? 0 : 1) - (b.kind === 'shared' ? 0 : 1) || a.plot.localeCompare(b.plot, 'en', { numeric: true }));
    for (const p of list) {
      const b = document.createElement('button'); b.type = 'button'; b.className = p.kind === 'shared' ? 'shared' : '';
      b.textContent = p.kind === 'shared' ? sharedName(p) : p.plot; b.setAttribute('aria-pressed', 'false');
      b.setAttribute('aria-label', p.kind === 'shared' ? sharedName(p) : `Plot ${p.plot}`);
      b.addEventListener('click', () => { if (focusId === p.id) openPlot(p, { fly: true }); else setFocus(p, 'chip'); });
      stripRow.appendChild(b); chips.set(p.id, b);
    }
    if (focusId) chips.get(focusId)?.setAttribute('aria-pressed', 'true');
  }
  function centreChip(id: string, smooth: boolean) {
    const c = chips.get(id); if (!c) return;
    progScroll = performance.now();
    stripRow.scrollTo({ left: c.offsetLeft + c.offsetWidth / 2 - stripRow.clientWidth / 2, behavior: smooth ? 'smooth' : 'auto' });
  }
  function setFocus(p: Plot, from: 'dot' | 'chip' | 'swipe' | 'auto') {
    if (focusId === p.id) return;
    focusId = p.id; hideTagHint();
    chips.forEach((b, id) => b.setAttribute('aria-pressed', String(id === p.id)));
    if (from !== 'swipe') centreChip(p.id, from !== 'auto');
    if (from !== 'auto') { tagFocus.classList.add('moving'); clearTimeout(moveT); moveT = window.setTimeout(() => tagFocus.classList.remove('moving'), 300); }
    const t = app?.estate.types[p.type ?? ''];
    (tagFocus.querySelector('b') as HTMLElement).textContent = p.kind === 'shared' ? sharedName(p) : `Plot ${p.plot}`;
    (tagFocus.querySelector('small') as HTMLElement).textContent = p.kind === 'shared' ? 'Shared by every home' : `${p.area.toLocaleString('en-GB')} m² of land${t ? `, ${t.name.toLowerCase()}` : ''}`;
    tagFocus.setAttribute('aria-label', `Open ${p.kind === 'shared' ? sharedName(p) : `plot ${p.plot}`}`);
    (tagFocus as HTMLElement & { _w?: number })._w = 0;
    placePins(true);
  }
  tagFocus.addEventListener('click', () => { const p = app?.estate.plots.find((q) => q.id === focusId); if (p) openPlot(p, { fly: true }); });
  // a swipe on the strip: when it comes to rest, the chip in the middle is the focus
  let scrollT = 0;
  stripRow.addEventListener('scroll', () => {
    // a strip being hidden (the card opening) or re-laid out fires scroll too: only a visible strip with no card is a swipe
    if (performance.now() - progScroll < 700 || strip.hidden || !card.hidden) return;
    hideTagHint(); clearTimeout(scrollT);
    scrollT = window.setTimeout(() => {
      if (strip.hidden || !card.hidden) return;
      const mid = stripRow.scrollLeft + stripRow.clientWidth / 2; let best: string | null = null, bd = Infinity;
      chips.forEach((b, id) => { const d = Math.abs(b.offsetLeft + b.offsetWidth / 2 - mid); if (d < bd) { bd = d; best = id; } });
      const p = best ? app?.estate.plots.find((q) => q.id === best) : null; if (p) setFocus(p, 'swipe');
    }, 120);
  }, { passive: true });
  let hintShown = false; let hintT2 = 0;
  function hideTagHint() { if (!tagHint.hidden) { tagHint.classList.add('off'); window.setTimeout(() => { tagHint.hidden = true; }, 300); } }
  function maybeTagHint() {
    if (hintShown) return; hintShown = true;
    try { if (sessionStorage.getItem('valora.taghint')) return; sessionStorage.setItem('valora.taghint', '1'); } catch { /* private mode: show it */ }
    tagHint.hidden = false; tagHint.classList.remove('off');
    clearTimeout(hintT2); hintT2 = window.setTimeout(hideTagHint, 3000);
    addEventListener('pointerdown', hideTagHint, { once: true });
  }
  function placeDots(cam: THREE.PerspectiveCamera, W: number, H: number, headB: number, cardT: number, inSec: boolean, showPlots: boolean) {
    const on = showPlots && inSec && !!secNow && mode === 'overview' && !app?.nav?.atHome();
    const stripOn = on && card.hidden && find.hidden;
    if (stripOn) buildStrip(secNow);
    const wasHidden = strip.hidden; strip.hidden = !stripOn;
    if (stripOn && wasHidden && focusId) { const id = focusId; requestAnimationFrame(() => centreChip(id, false)); }
    const bottom = stripOn ? strip.getBoundingClientRect().top - 6 : cardT;
    let f: { sx: number; sy: number; p: Plot } | null = null; const vis: { sx: number; sy: number; p: Plot }[] = [];
    for (const pp of plotPins) {
      pp.el.classList.add('dot'); pp.el.classList.remove('tagsm');
      if (!on || pp.p.section !== secNow) { pp.el.hidden = true; continue; }
      v.copy(pp.pos).project(cam);
      const sx = ((v.x + 1) / 2) * W, sy = ((1 - v.y) / 2) * H;
      const ok = v.z < 1 && sx > 4 && sx < W - 4 && sy > headB + 4 && sy < bottom;
      pp.el.hidden = !ok; if (!ok) continue;
      pp.el.style.transform = `translate3d(${sx}px, ${sy}px, 0) translate(-50%, -50%)`;
      pp.el.classList.toggle('dim', !!pinDim && !pinDim.has(pp.p.id));
      const q = { sx, sy, p: pp.p }; vis.push(q); if (pp.p.id === (current?.id ?? focusId)) f = q;
    }
    if (on && !f && !current && vis.length) {   // nothing in focus here yet (an open plot keeps the focus even under its card): the house nearest the middle of the free screen
      const cx = W / 2, cy = (headB + bottom) / 2;
      const n = vis.filter((q) => q.p.kind === 'house').sort((a, b) => Math.hypot(a.sx - cx, a.sy - cy) - Math.hypot(b.sx - cx, b.sy - cy))[0] ?? vis[0];
      setFocus(n.p, 'auto'); return;   // setFocus places again
    }
    for (const pp of plotPins) pp.el.classList.toggle('focus', !!f && pp.p.id === f.p.id);
    tagFocus.hidden = !f || !card.hidden;
    if (f && !tagFocus.hidden) {
      const el = tagFocus as HTMLElement & { _w?: number }; if (!el._w) el._w = (tagFocus.querySelector('.tf-pill') as HTMLElement).offsetWidth;
      const half = (el._w || 140) / 2 + 12; const dx = Math.min(W - half, Math.max(half, f.sx)) - f.sx;   // the pill stays on screen, the line on the dot
      (tagFocus.querySelector('.tf-pill') as HTMLElement).style.translate = `${dx}px 0`;
      tagFocus.style.transform = `translate3d(${f.sx}px, ${f.sy - 8}px, 0) translate(-50%, -100%)`;
    }
    if (stripOn) maybeTagHint();
  }

  // ---------- camera moves ----------
  function sectionView(s: number): View {
    // composed for this section: its plots (outlines) fill the screen below the top bar, at a low cinematic tilt
    const pts: [number, number][] = [];
    for (const p of app!.estate.plots) if (p.section === s) for (const [x, z] of p.outline) pts.push([x, z]);
    const W = innerWidth, H = innerHeight; const phone = W < 760;
    const top = ((document.querySelector('.xbar') as HTMLElement | null)?.getBoundingClientRect().bottom ?? 70) + (phone ? 18 : 28);
    // portrait: steeper (less foreground forest), and the section may run a little past the sides so it fills the height
    // and the houses are big (round 2: on a phone the whole section sat small in the top half)
    const side = phone ? -Math.round(W * 0.1) : 36;
    return viewOfPoints(pts, app!.estate.lawnY, app!.world.camera, { top, right: side, bottom: phone ? 84 : 40, left: side }, W, H, phone ? 52 : 33);
  }
  /** Kaiser 2026-12-07 ("all the houses visible ... with their tags ... not underneath this banner"): the view that keeps
   * the current camera's direction and lens but moves back / across just enough that every house of section s and its
   * tag lie inside the free screen (below the bar, inside the edges) and fill it. null: the still's framing already does. */
  function fitSection(s: number): View | null {
    if (!app) return null;
    const cam = app.world.camera; const W = innerWidth, H = innerHeight; const phone = W < 760;
    const top = ((document.querySelector('.xbar') as HTMLElement | null)?.getBoundingClientRect().bottom ?? 70) + TAG_H + 10;
    const L = phone ? 16 : 28, R = W - L, B = H - (phone ? 92 : 24);   // row 63: above the phone's plot strip
    const pts: THREE.Vector3[] = [];
    for (const p of app.estate.plots) {
      if (p.section !== s) continue;
      const [x, , z] = p.house ? p.house.pos : p.center;
      pts.push(new THREE.Vector3(x, app.estate.lawnY, z), new THREE.Vector3(x, app.estate.lawnY + (p.house ? 7.6 : 2), z));
    }
    if (!pts.length) return null;
    const c = cam.clone(); c.updateProjectionMatrix(); const t = app.ov.controls.target.clone(); const q = new THREE.Vector3();
    const box = () => { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const p of pts) { q.copy(p).project(c); const sx = ((q.x + 1) / 2) * W, sy = ((1 - q.y) / 2) * H; x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy); }
      return { x0, x1, y0, y1 }; };
    // fits, and fills at least 80 % of the free screen one way: the still's own framing stays
    let b = box(); const fill = Math.max((b.x1 - b.x0) / (R - L), (b.y1 - b.y0) / (B - top));
    if (b.x0 >= L && b.x1 <= R && b.y0 >= top && b.y1 <= B && fill > 0.8) return null;
    // same direction and lens: for a distance d (along the view line through the target) centre the houses in the free
    // screen by sliding sideways / up (a few passes), then search the closest d at which they all fit
    const fwd = new THREE.Vector3(); cam.getWorldDirection(fwd);
    const right = new THREE.Vector3().crossVectors(fwd, cam.up).normalize(); const up = new THREE.Vector3().crossVectors(right, fwd).normalize();
    const d0 = cam.position.distanceTo(app.ov.controls.target); const t0 = app.ov.controls.target.clone();
    const tanH = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const at = (d: number) => {
      const tt = t0.clone();
      for (let k = 0; k < 6; k++) {
        c.position.copy(tt).addScaledVector(fwd, -d); c.lookAt(tt); c.updateMatrixWorld(); b = box();
        const pxW = (2 * d * tanH) / H;
        tt.addScaledVector(right, ((b.x0 + b.x1) / 2 - (L + R) / 2) * pxW).addScaledVector(up, -((b.y0 + b.y1) / 2 - (top + B) / 2) * pxW);
      }
      c.position.copy(tt).addScaledVector(fwd, -d); c.lookAt(tt); c.updateMatrixWorld(); b = box(); t.copy(tt);
      return b.x0 >= L && b.x1 <= R && b.y0 >= top && b.y1 <= B;
    };
    let lo = d0 * 0.45, hi = d0 * 2.2;
    if (!at(hi)) return null;   // never: would need to go too far out; keep the still's framing
    for (let k = 0; k < 18; k++) { const m = (lo + hi) / 2; if (at(m)) hi = m; else lo = m; }
    at(hi * 1.02);
    return { pos: c.position.clone(), target: t, fov: cam.fov, shift: app.ov.shift };
  }
  function settleSection(s: number) {
    if (!app || mode !== 'overview' || app.ov.place !== s) return;
    const v = fitSection(s); secBase.set(s, (v?.pos ?? app.world.camera.position).clone()); if (v) app.ov.flyTo(v, 1.1);
  }
  function plotView(p: Plot): View {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [x, z] of p.outline) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    const pad = 22; const cardSide = innerWidth > 760 ? 1 : 0;
    const v: View = viewOfBox(x0 - pad, z0 - pad, x1 + pad, z1 + pad, app!.estate.lawnY, app!.world.camera.aspect, 40, 335);
    if (app!.nav && !FREE_MAP) { const z = zoomView(p, x0, z0, x1, z1); if (z) return z; }
    const lensFov = MAP_FOV;
    if (cardSide) { // keep the plot clear of the card on the right
      const right = new THREE.Vector3().subVectors(v.target, v.pos).cross(new THREE.Vector3(0, 1, 0)).normalize();
      const shift = (x1 - x0 + 2 * pad) * 0.32; v.target.addScaledVector(right, shift); v.pos.addScaledVector(right, shift);
    }
    if (!cardSide && !card.hidden) { // phone: the sheet covers the bottom, so put the plot in the band above it
      const top = 120, bottom = card.getBoundingClientRect().top || innerHeight * 0.45;
      const want = ((top + bottom) / 2) / innerHeight;            // wanted screen height of the plot, 0 = top
      const el = Math.asin(Math.min(1, Math.max(0.1, (v.pos.y - v.target.y) / v.pos.distanceTo(v.target))));   // the view's own tilt
      const dist = v.pos.distanceTo(v.target);
      const groundH = (2 * dist * Math.tan(THREE.MathUtils.degToRad(lensFov / 2))) / Math.sin(el);   // the lens the flight lands on
      const fwd = new THREE.Vector3().subVectors(v.target, v.pos); fwd.y = 0; fwd.normalize();
      const shift = (0.5 - want) * groundH;
      v.target.addScaledVector(fwd, -shift); v.pos.addScaledVector(fwd, -shift);
    }
    return v;
  }
  // 2026-12-07 (the section views are fixed; a close-up from elsewhere showed smeared valley slopes): in a section a
  // plot is shown from where the section view stands, turned and zoomed in on it, never from another spot. Every pixel
  // is then one the section view already shows (its still's projection lines up exactly), so no slope past the estate
  // edge is ever seen from an angle no still covers (the old south-south-west close-up of plot 18A smeared it)
  const secBase = new Map<number, THREE.Vector3>();   // where each section's view stands (set when it settles)
  function zoomView(p: Plot, x0: number, z0: number, x1: number, z1: number): View | null {
    const a = app!; const y = a.estate.lawnY;
    const sv = stillView(p.section, matchMedia('(max-aspect-ratio: 4/5)').matches, innerWidth, innerHeight, y);
    const pos = secBase.get(p.section)?.clone() ?? sv?.pos.clone(); if (!pos || !sv) return null;
    const W = innerWidth, H = innerHeight, A = W / H, phone = W <= 760;
    // the free part of the screen: right of the card on a computer, above the sheet on a phone, below the bar
    const headB = ((document.querySelector('.xbar') as HTMLElement | null)?.getBoundingClientRect().bottom ?? 70) + TAG_H + 8;
    const L = phone ? 16 : 28, R = !phone && !card.hidden ? card.getBoundingClientRect().left - 16 : W - L;
    const B = phone && !card.hidden ? (card.getBoundingClientRect().top || H * 0.55) - 12 : H - 24;
    const nx0 = (2 * L) / W - 1, nx1 = (2 * R) / W - 1, ny0 = 1 - (2 * B) / H, ny1 = 1 - (2 * headB) / H;   // NDC
    const pad = 10; const pts: THREE.Vector3[] = [];
    for (const X of [x0 - pad, x1 + pad]) for (const Z of [z0 - pad, z1 + pad]) pts.push(new THREE.Vector3(X, y, Z), new THREE.Vector3(X, y + 9, Z));
    const bc = new THREE.Vector3((x0 + x1) / 2, y + 3, (z0 + z1) / 2);
    const up = new THREE.Vector3(0, 1, 0);
    const basis = (f: THREE.Vector3) => { const r = new THREE.Vector3().crossVectors(f, up).normalize(); return { r, u: new THREE.Vector3().crossVectors(r, f) }; };
    // box extents in tangent units around the box centre's direction
    const f0 = new THREE.Vector3().subVectors(bc, pos).normalize(); const { r: r0, u: u0 } = basis(f0);
    let ax = 0, ay = 0;
    for (const q of pts) { const d = new THREE.Vector3().subVectors(q, pos); const z = d.dot(f0); ax = Math.max(ax, Math.abs(d.dot(r0) / z)); ay = Math.max(ay, Math.abs(d.dot(u0) / z)); }
    // the lens: the box fills the free part, never wider than the section still's own lens
    const ht = Math.min(Math.tan(THREE.MathUtils.degToRad(sv.fov / 2)), Math.max(ay / ((ny1 - ny0) / 2), ax / (((nx1 - nx0) / 2) * A)) * 1.06);
    // turn so the box centre lands in the middle of the free part
    const cx = (nx0 + nx1) / 2, cy = (ny0 + ny1) / 2;
    const f = f0.clone().addScaledVector(r0, -cx * ht * A).addScaledVector(u0, -cy * ht).normalize();
    if (f.y > -0.02) return null;
    const target = pos.clone().addScaledVector(f, (y - pos.y) / f.y);
    return { pos, target, fov: THREE.MathUtils.radToDeg(2 * Math.atan(ht)) };
  }
  function sharpFor(x0: number, z0: number, x1: number, z1: number) { app?.ground.loadSharp(app.ground.tilesForBox(x0, z0, x1, z1)).then(() => app?.world.requestRender()); }
  // the target area for a section (0: the whole estate), camera.ts Overview.area
  function areaOf(s: number): THREE.Box3 | null {
    if (!app) return null; const b = s ? app.estate.sections[String(s)]?.bbox : app.est; if (!b) return null; const m = 25;
    return new THREE.Box3(new THREE.Vector3(Math.min(b[0], b[2]) - m, -1e3, Math.min(b[1], b[3]) - m), new THREE.Vector3(Math.max(b[0], b[2]) + m, 1e3, Math.max(b[1], b[3]) + m));
  }
  let secNow = 0;   // the section the camera was last flown to (its plot numbers show at section distance)
  function setSeg(s: number) { secNow = s; if (app) { app.ov.area = areaOf(s); app.ov.place = s; } document.querySelectorAll<HTMLButtonElement>('.seg button').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.s! === s))); }
  let holdOnce = false;   // row 26: arrived from the section's still, at its camera: name the section, don't fly
  function goSection(s: number, push = true) {
    if (!app) return;
    const hold = holdOnce; holdOnce = false;
    if (!app.estate.sections[String(s)] && s !== 0) s = 0;   // a section that does not exist goes to the whole estate
    if (mode === 'tour') endTour(false);
    closeFind(false); closePlot(false);
    setSeg(s);
    const nav = app.nav;
    if (s === 0) { if (nav) void nav.toHome(); else app.ov.flyTo(app.home, 1.5, [1.2, 1.8]); }
    else {
      const b = app.estate.sections[String(s)].bbox; sharpFor(b[0], b[1], b[2], b[3]);
      // with the still overview a section opens still -> 3D at that still's camera, never a free flight over the valley
      if (nav) { if (hold) nav.arrived(s); else void nav.toSection(s); }
      else if (!hold) { app.hover.flash(s, 2300); app.ov.flyTo(sectionView(s), 1.5, [1.2, 1.8]); }
    }
    if (push) setHash(s ? `section=${s}` : '');
  }

  // ---------- plot card ----------
  const card = $('card'); let cardReturn: HTMLElement | null = null;
  const gallery = createGallery();
  $('card-title').tabIndex = -1;
  function sectionPlots(p: Plot) { return app!.estate.plots.filter((q) => q.section === p.section).sort((a, b) => a.plot.localeCompare(b.plot, 'en', { numeric: true })); }
  function openPlot(p: Plot, o: { fly?: boolean; push?: boolean } = {}) {
    const placeWas = app?.ov.place ?? 0;   // setSeg below moves it to the plot's section
    if (!app) return;
    if (mode === 'tour') endTour(false);
    current = p; const e = app.estate;
    focusId = p.id; chips.forEach((b, id) => b.setAttribute('aria-pressed', String(id === p.id)));   // row 63: the strip follows the card
    closeFind(false);
    $('card-sec').textContent = sectionLabel(p.section);
    $('card-title').textContent = p.kind === 'shared' ? (p.use ?? plotLabel(p)) : plotLabel(p);
    const facts: [string, string][] = [];
    if (p.kind === 'shared') facts.push(['Plot', p.plot]);
    facts.push(['Land', m2(p.area)]);
    if (p.kind === 'house' && p.type) {
      facts.push(['House', e.types[p.type].name]);
      facts.push(['Inside', `${HOUSE.area} m² on ${HOUSE.floors}`]);
    }
    if (p.road) facts.push(['Faces', p.road]);
    const n = near[p.id]; const close = [n?.river && 'the river', n?.pool && 'the pool', n?.playground && 'the playground'].filter(Boolean) as string[];
    if (close.length) facts.push(['Close to', close.join(close.length > 2 ? ', ' : ' and ').replace(/, ([^,]*)$/, ' and $1')]);
    $('card-facts').innerHTML = facts.map(([k, val]) => `<dt>${k}</dt><dd>${val}</dd>`).join('');
    $('card-blurb').textContent = p.kind === 'house' && p.type ? e.types[p.type].blurb : '';
    const pic = $('card-pic'); const img = $<HTMLImageElement>('card-img');
    if (p.kind === 'house' && p.type) {
      pic.hidden = false; img.alt = `The ${e.types[p.type].name} house`;
      img.onerror = () => { pic.hidden = true; }; img.src = new URL(`media/types/${p.type}.webp`, document.baseURI).href;
    } else pic.hidden = true;
    void gallery.show(p.kind === 'house' ? (p.type ? `type:${p.type}` : null) : p.id);
    $('card-walk').textContent = p.kind === 'house' ? 'Walk this plot' : 'Walk here';
    $('card-view').hidden = p.kind !== 'house';
    const ask = $<HTMLAnchorElement>('card-ask');
    const msg = `Hello, I would like to know more about Valora ${sectionLabel(p.section)}, ${plotLabel(p)}.`;
    if (CONTACT.whatsapp) { ask.href = `https://wa.me/${CONTACT.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(msg)}`; ask.target = '_blank'; ask.rel = 'noopener'; }
    else { ask.href = `contact.html?plot=${encodeURIComponent(p.id)}`; ask.removeAttribute('target'); }
    const list = sectionPlots(p); const i = list.findIndex((q) => q.id === p.id);
    const prev = list[i - 1], next = list[i + 1];
    const pb = $('card-prev'), nb = $('card-next');
    pb.textContent = prev ? `Previous: ${prev.kind === 'shared' ? prev.use?.split(' and ')[0] : plotLabel(prev)}` : '';
    nb.textContent = next ? `Next: ${next.kind === 'shared' ? next.use?.split(' and ')[0] : plotLabel(next)}` : '';
    pb.onclick = prev ? () => openPlot(prev, { fly: true }) : null; nb.onclick = next ? () => openPlot(next, { fly: true }) : null;
    const wasOpen = !card.hidden;
    card.hidden = false; setSelection(p); setSeg(p.section);
    if (!wasOpen) cardReturn = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    if (!wasOpen || card.contains(document.activeElement)) $('card-title').focus({ preventScroll: true });
    if (o.fly !== false) {
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (const [x, z] of p.outline) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      sharpFor(x0 - 60, z0 - 60, x1 + 60, z1 + 60);
      // from the still overview (a finder result, a plot link): into the plot's section first, then to the plot
      const a = app; const fly = () => { if (current === p) a.ov.flyTo(plotView(p)); };
      // 2026-12-07: a section view draws only its own section (focus.ts), so a plot in another section is reached
      // through that section's still too (Find a plot, a link), never a flight across into a section that is not drawn
      const other = !!a.nav && !a.nav.atHome() && placeWas !== p.section && !!a.estate.sections[String(p.section)];
      if (a.nav?.atHome() || other) void a.nav!.toSection(p.section).then(fly); else fly();
    }
    if (o.push !== false) setHash(`plot=${p.id}`);
    placePins(true);
  }
  function closePlot(push = true) {
    if (card.hidden) return;
    const inside = card.contains(document.activeElement);
    gallery.close(); card.hidden = true; current = null; setSelection(null); placePins(true);
    if (inside) (cardReturn && document.contains(cardReturn) && !cardReturn.closest('[hidden]') ? cardReturn : $('scene')).focus({ preventScroll: true });
    cardReturn = null;
    if (push) setHash('');
  }

  // ---------- finder (W13) ----------
  const find = $('find'); const findBtn = $('btn-find');
  const F = { types: new Set<string>(), size: '', near: new Set<string>(), q: '' };
  const SIZES: [string, string, (a: number) => boolean][] = [
    ['s', 'Up to 500 m²', (a) => a <= 500], ['m', '501 to 999 m²', (a) => a > 500 && a < 1000], ['l', '1,000 m² or more', (a) => a >= 1000]];
  const NEAR: [keyof typeof near[string], string][] = [['river', 'The river'], ['pool', 'The pool'], ['playground', 'The playground']];
  function parseQ(q: string): ((p: Plot) => boolean) | null {
    const s = q.trim().toLowerCase().replace(/plot|section|no\.?/g, ' ').trim(); if (!s) return null;
    const m = s.match(/^(\d)\s*[-–/.,\s]\s*(\d{1,2}[ab]?)$/);
    const norm = (x: string) => x.replace(/^0+(?=\d)/, '');
    if (m) return /[ab]$/.test(m[2]) ? (p) => p.section === +m[1] && norm(p.plot.toLowerCase()) === norm(m[2])
      : (p) => p.section === +m[1] && norm(p.plot.toLowerCase()).replace(/[ab]$/, '') === norm(m[2]);
    const m2_ = s.match(/^(\d{1,2}[ab]?)$/);
    if (m2_) return (p) => norm(p.plot.toLowerCase()).startsWith(norm(m2_[1]));
    return (p) => (p.use ?? '').toLowerCase().includes(s);
  }
  function matches(skip?: string): Plot[] {
    if (!app) return [];
    const qf = parseQ(F.q);
    return app.estate.plots.filter((p) => {
      if (qf && !qf(p)) return false;
      if (skip !== 'type' && F.types.size && !(p.type && F.types.has(p.type))) return false;
      if (skip !== 'size' && F.size && !SIZES.find((s) => s[0] === F.size)![2](p.area)) return false;
      if (skip !== 'near') for (const k of F.near) if (!near[p.id]?.[k as 'river']) return false;
      if ((F.types.size || F.size) && p.kind !== 'house') return false;
      return true;
    });
  }
  function active() { return !!(F.types.size || F.size || F.near.size || F.q.trim()); }
  function renderFind() {
    if (!app) return; const e = app.estate;
    const tBox = $('f-type'), sBox = $('f-size'), nBox = $('f-near');
    const baseT = matches('type'), baseS = matches('size'), baseN = matches('near');
    const chip = (label: string, count: number, on: boolean, click: () => void) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.setAttribute('aria-pressed', String(on)); b.dataset.k = label;
      b.innerHTML = `${label} <small>${count}</small>`; b.disabled = !on && count === 0; b.onclick = click; return b;
    };
    const focusK = (document.activeElement as HTMLElement | null)?.classList?.contains('chip') ? (document.activeElement as HTMLElement).dataset.k : null;
    tBox.querySelectorAll('.chip').forEach((c) => c.remove()); sBox.querySelectorAll('.chip').forEach((c) => c.remove()); nBox.querySelectorAll('.chip').forEach((c) => c.remove());
    for (const t of ['v003', 'v001', 'plan336']) tBox.appendChild(chip(e.types[t].name, baseT.filter((p) => p.type === t).length, F.types.has(t), () => { F.types.has(t) ? F.types.delete(t) : F.types.add(t); update(); }));
    for (const [k, label, f] of SIZES) sBox.appendChild(chip(label, baseS.filter((p) => p.kind === 'house' && f(p.area)).length, F.size === k, () => { F.size = F.size === k ? '' : k; update(); }));
    for (const [k, label] of NEAR) nBox.appendChild(chip(label, baseN.filter((p) => near[p.id]?.[k]).length, F.near.has(k), () => { F.near.has(k) ? F.near.delete(k) : F.near.add(k); update(); }));
    if (focusK) find.querySelector<HTMLElement>(`.chip[data-k="${CSS.escape(focusK)}"]`)?.focus({ preventScroll: true });
    const list = matches(); const on = active();
    settle('find-count', on ? (list.length === 1 ? '1 plot matches' : `${list.length} plots match`) : `${e.plots.filter((p) => p.kind === 'house').length} house plots`, 450);
    $('find-clear').hidden = !on;
    const ol = $('find-list'); ol.innerHTML = '';
    const shown = (on ? list : e.plots).slice().sort((a, b) => a.section - b.section || a.plot.localeCompare(b.plot, 'en', { numeric: true }));
    for (const p of shown) {
      const li = document.createElement('li'); const b = document.createElement('button'); b.type = 'button';
      const name = p.kind === 'shared' ? (p.use ?? plotLabel(p)) : plotLabel(p);
      b.innerHTML = `<b>${sectionLabel(p.section)}, ${name}</b><span class="a">${m2(p.area)}</span><span>${p.type ? e.types[p.type].name : 'Shared'}</span>`;
      b.onclick = () => openPlot(p, { fly: true });
      li.appendChild(b); ol.appendChild(li);
    }
    setMatches(on ? list : null);
  }
  function update() { renderFind(); }
  function openFind() {
    if (mode === 'tour') endTour(false);
    closePlot(); find.hidden = false; findBtn.setAttribute('aria-expanded', 'true'); renderFind();
    if (innerWidth > 760) setTimeout(() => $<HTMLInputElement>('find-q').focus({ preventScroll: true }), 60);
  }
  function closeFind(clear = false) {
    if (find.hidden) return;
    const inside = find.contains(document.activeElement);
    find.hidden = true; findBtn.setAttribute('aria-expanded', 'false');
    if (inside && card.hidden) findBtn.focus({ preventScroll: true });
    if (clear) { F.types.clear(); F.size = ''; F.near.clear(); F.q = ''; $<HTMLInputElement>('find-q').value = ''; setMatches(null); }
  }

  // ---------- walk HUD + minimap ----------
  const mini = $<HTMLCanvasElement>('minimap'); const mctx = mini.getContext('2d')!;
  let miniBase: HTMLCanvasElement | null = null; let miniBox = [0, 0, 1, 1];
  function drawMiniBase() {
    if (!app) return; const e = app.estate; const r = mini.getBoundingClientRect(); const dpr = Math.min(2, devicePixelRatio);
    if (r.width < 1 || r.height < 1) return;   // hidden (clean frames, or the HUD not shown yet): draw it later
    mini.width = Math.round(r.width * dpr); mini.height = Math.round(r.height * dpr);
    const [x0, z0, x1, z1] = app.est; const pad = 12; const s = Math.min((mini.width - 2 * pad) / (x1 - x0), (mini.height - 2 * pad) / (z1 - z0));
    miniBox = [x0 - (mini.width / s - (x1 - x0)) / 2, z0 - (mini.height / s - (z1 - z0)) / 2, s, dpr];
    const c = document.createElement('canvas'); c.width = mini.width; c.height = mini.height; const g = c.getContext('2d')!;
    const X = (x: number) => (x - miniBox[0]) * s, Z = (z: number) => (z - miniBox[1]) * s;
    g.fillStyle = '#e3ded2'; g.fillRect(0, 0, c.width, c.height);
    for (const r of e.river ?? []) { g.beginPath(); r.forEach(([x, z], i) => (i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z)))); g.closePath(); g.fillStyle = '#6d8a84'; g.fill(); }
    for (const p of e.plots) {
      g.beginPath(); p.outline.forEach(([x, z], i) => (i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z)))); g.closePath();
      g.fillStyle = p.kind === 'shared' ? '#9fb39a' : '#b9c4a6'; g.fill(); g.strokeStyle = 'rgba(31,41,37,0.35)'; g.lineWidth = dpr * 0.6; g.stroke();
    }
    for (const p of e.plots) if (p.house) {
      const fp = app.houses.footprint(p); g.beginPath(); fp.forEach(([x, z], i) => (i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z)))); g.closePath(); g.fillStyle = '#4d5a55'; g.fill();
    }
    miniBase = c;
  }
  function drawMini(x: number, z: number, yaw: number) {
    if (!miniBase) drawMiniBase(); if (!miniBase) return;
    mctx.drawImage(miniBase, 0, 0);
    const s = miniBox[2], dpr = miniBox[3]; const px = (x - miniBox[0]) * s, pz = (z - miniBox[1]) * s;
    mctx.save(); mctx.translate(px, pz); mctx.rotate(-yaw);
    mctx.beginPath(); mctx.moveTo(0, 0); mctx.arc(0, 0, 26 * dpr, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55); mctx.closePath();
    mctx.fillStyle = 'rgba(154,113,70,0.35)'; mctx.fill();
    mctx.beginPath(); mctx.arc(0, 0, 4.5 * dpr, 0, Math.PI * 2); mctx.fillStyle = '#916a42'; mctx.fill();
    mctx.strokeStyle = '#fff'; mctx.lineWidth = 1.5 * dpr; mctx.stroke(); mctx.restore();
  }
  mini.addEventListener('click', (ev) => {
    if (!app) return; const r = mini.getBoundingClientRect(); const dpr = miniBox[3];
    const x = (ev.clientX - r.left) * dpr / miniBox[2] + miniBox[0], z = (ev.clientY - r.top) * dpr / miniBox[2] + miniBox[1];
    app.walk.teleport(x, z);
  });
  let whereId = '';
  function onWalkMove(x: number, z: number, yaw: number) {
    drawMini(x, z, yaw);
    if (!app) return;
    let at: Plot | undefined;
    for (const p of app.estate.plots) { if (Math.abs(p.center[0] - x) > 60 || Math.abs(p.center[2] - z) > 60) continue; if (pip(x, z, p.outline)) { at = p; break; } }
    const id = at?.id ?? '';
    if (id !== whereId) { whereId = id; settle('where', at ? `${sectionLabel(at.section)}, ${at.kind === 'shared' ? at.use : plotLabel(at)}` : '', 700); }
  }
  function pip(x: number, z: number, poly: V2[]) {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, zi] = poly[i], [xj, zj] = poly[j];
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
    }
    return c;
  }
  let walkFromHome = false;
  let returnView: View | null = null; let returnPlot: Plot | null = null; let walkHl: Set<string> | null = null; let hintT = 0;
  async function startWalk(x: number, z: number, yaw: number, pitch = -0.04, hash = '') {
    if (!app) return;
    if (mode === 'tour') endTour(false);
    // come back to where the map was going, not to a half-way point of a flight
    // row 64 (Kaiser: "go lightly on those transitioning animations"): no flight down from the map any more. From the
    // overview still the still stays up while the walk is set up under it, then lifts; from the 3D the frame as it was is
    // held and dissolves into the walk (0.55 s)
    walkFromHome = !!app.nav?.atHome(); const cover = walkFromHome ? null : app.world.freeze();
    if (cover) await cover.ready;
    returnView = app.ov.destination ?? { pos: app.world.camera.position.clone(), target: app.ov.controls.target.clone() }; returnPlot = current;
    app.ov.cancelFlight();
    // finder highlights (ghost houses, outlines) are for the map: off at eye height, back on afterwards
    walkHl = pinDim; if (walkHl) { app.houses.setHighlight(null); if (matchMesh) matchMesh.visible = false; }
    setMode('walk'); sharpFor(x - 80, z - 80, x + 80, z + 80);
    $('walkhud').hidden = false; whereId = '';
    const coarse = matchMedia('(pointer: coarse)').matches;
    const wh = $('walkhint'); wh.classList.remove('off');
    wh.textContent = coarse ? 'Tap the ground to walk there. Drag to look around.' : 'Click the ground to walk there. Drag to look around.';
    clearTimeout(hintT); hintT = window.setTimeout(() => wh.classList.add('off'), 6500);
    if (hash) setHash(hash);
    drawMiniBase();
    if (!app.houses.detailReady) {   // a direct link can arrive before the full-detail houses: say so, then swap in
      toast('Bringing the houses into full detail');
      app.houses.loadDetail().then(() => app?.world.requestRender(), () => toast('The detailed houses did not load. The simple ones stay.'));
    }
    await app.walk.enter(new THREE.Vector3(x, 0, z), yaw, pitch, true);
    await Promise.race([app.panoReady?.() ?? null, new Promise((r) => setTimeout(r, 3000))]);   // the panorama behind the edge
    app.world.requestRender(); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    if (walkFromHome && app.nav) await app.nav.liftOff(); else await cover?.lift();
    $('btn-back').focus({ preventScroll: true });
  }
  // the spot outside a house's garden gate, looking at the house, far enough back that the whole house is in view (some
  // houses sit only a few metres behind their gate), but never inside a neighbour's garden or the river. Used by "Walk this
  // plot" and by a tap on a house while walking (walk.ts).
  function houseSpot(p: Plot): { x: number; z: number; yaw: number; pitch: number } | null {
    if (!app) return null;
    const g = app.estate.gates.find((q) => q.section === p.section && q.plot === p.plot);
    const fp = p.house ? app.houses.footprint(p) : null;
    const cx = fp ? fp.reduce((a, q) => a + q[0], 0) / fp.length : (p.house?.pos[0] ?? p.center[0]);
    const cz = fp ? fp.reduce((a, q) => a + q[1], 0) / fp.length : (p.house?.pos[2] ?? p.center[2]);
    let x = p.center[0], z = p.center[2], yaw = 0;
    if (g) {
      const mx = (g.edge[0][0] + g.edge[1][0]) / 2, mz = (g.edge[0][2] + g.edge[1][2]) / 2;
      const dx = cx - mx, dz = cz - mz; const L = Math.hypot(dx, dz) || 1; const ux = dx / L, uz = dz / L;
      const cam = app.world.camera; const vHalf = THREE.MathUtils.degToRad(walkFov(cam.aspect) / 2);   // the walk lens, not the map's
      const hHalf = Math.atan(Math.tan(vHalf) * Math.max(cam.aspect, 0.4));
      const ext = fp ? Math.max(...fp.map((q) => Math.hypot(q[0] - cx, q[1] - cz))) : 6;
      // the house as a ball (footprint radius, about 7 m tall) has to fit both ways of the lens
      const need = (Math.hypot(ext, 3.5) * 1.05) / Math.sin(Math.min(hHalf, vHalf));
      // a fan of spots on the street side of the gate (straight back, and up to 80 degrees along the street);
      // pick the one that shows the most house: as far as needed, never in another garden, never blocked
      let bx = mx - ux * 2.2, bz = mz - uz * 2.2, best = -Infinity;
      const reach = Math.max(2.2, need - L + 1);
      for (let ad = -80; ad <= 80; ad += 10) {
        const a = THREE.MathUtils.degToRad(ad); const ox = -(ux * Math.cos(a) - uz * Math.sin(a)), oz = -(ux * Math.sin(a) + uz * Math.cos(a));
        for (let t = 2.2; t <= reach + 1e-6; t += 0.5) {
          const tx = mx + ox * t, tz = mz + oz * t; const at = plotAt(app.estate, tx, tz);
          if ((at && at.id !== p.id) || !app.walk.isFree(tx, tz)) break;
          const d = Math.hypot(cx - tx, cz - tz);
          const score = Math.min(d, need) - Math.abs(ad) * 0.012 - (at ? 3 : 0);
          if (score > best) { best = score; bx = tx; bz = tz; }
        }
      }
      x = bx; z = bz; yaw = Math.atan2(-(cx - x), -(cz - z));
    } else if (p.house) { yaw = Math.atan2(-(cx - x), -(cz - z)); }
    // aim at the middle of the house (about 3.5 m up; the eye is at 1.6 m)
    const pitch = p.house ? Math.min(0.12, Math.atan2(1.9, Math.hypot(cx - x, cz - z))) : -0.06;
    return { x, z, yaw, pitch };
  }
  // Kaiser 2026-12-07: "anytime someone click walk option it puts him on the street not the plot, he can then navigate
  // how he like". "Walk" starts on the street nearest the plot's gate (shared places: nearest their middle), at least
  // 1.5 m in from the road's edge, looking at the house; houseSpot (outside the gate) is only the fallback.
  let roadShapes: { P: V2[]; b: [number, number, number, number] }[] | null = null;
  function edgeDist(x: number, z: number, P: V2[]) {
    let d = Infinity;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      const [ax, az] = P[j], [bx, bz] = P[i]; const ex = bx - ax, ez = bz - az; const L2 = ex * ex + ez * ez || 1e-9;
      const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / L2)); d = Math.min(d, Math.hypot(x - ax - ex * t, z - az - ez * t));
    }
    return d;
  }
  function streetSpot(p: Plot): { x: number; z: number; yaw: number; pitch: number } | null {
    if (!app) return null;
    roadShapes ??= app.estate.roads.filter((P) => P.length >= 3).map((P) => {
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (const [x, z] of P) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
      return { P, b: [x0, z0, x1, z1] as [number, number, number, number] };
    });
    const g = app.estate.gates.find((q) => q.section === p.section && q.plot === p.plot);
    const fp = p.house ? app.houses.footprint(p) : null;
    const cx = fp ? fp.reduce((a, q) => a + q[0], 0) / fp.length : (p.house?.pos[0] ?? p.center[0]);
    const cz = fp ? fp.reduce((a, q) => a + q[1], 0) / fp.length : (p.house?.pos[2] ?? p.center[2]);
    const ox = g ? (g.edge[0][0] + g.edge[1][0]) / 2 : p.center[0], oz = g ? (g.edge[0][2] + g.edge[1][2]) / 2 : p.center[2];
    const onStreet = (x: number, z: number, m: number) => roadShapes!.some((r) => x > r.b[0] && x < r.b[2] && z > r.b[1] && z < r.b[3] && pip(x, z, r.P) && edgeDist(x, z, r.P) >= m);
    const look = (x: number, z: number) => { const d = Math.hypot(cx - x, cz - z);
      return { x, z, yaw: Math.atan2(-(cx - x), -(cz - z)), pitch: p.house ? Math.min(0.05, Math.atan2(1.0, d)) : -0.05 }; };   // the street in front, the house up to its roof
    // a house: straight out of its garden gate (the line from the house through the gate) onto the street, as far in as
    // the road allows up to 2.4 m from its edge, so the view runs through the open gate with the road in front
    if (g) {
      const L = Math.hypot(ox - cx, oz - cz) || 1; const ux = (ox - cx) / L, uz = (oz - cz) / L;
      let best: [number, number] | null = null, be = 0;
      for (let t = 0.25; t <= 14; t += 0.25) {
        const x = ox + ux * t, z = oz + uz * t; const r = roadShapes.find((q) => x > q.b[0] && x < q.b[2] && z > q.b[1] && z < q.b[3] && pip(x, z, q.P));
        if (!r) { if (best) break; continue; }
        const e = edgeDist(x, z, r.P); if (!app.walk.isFree(x, z) || plotAt(app.estate, x, z)) continue;
        if (e > be + 0.05) { be = e; best = [x, z]; }
        if (e >= 2.4) break;
      }
      if (best && be >= 1.0) return look(best[0], best[1]);
    }
    // otherwise (shared places, or a gate off the street): rings outward, the nearest free street spot that SEES the
    // place (no fence, wall or house in the line of sight), first well out in the street, then anywhere on it
    const ray = new THREE.Raycaster(); const eye = new THREE.Vector3(); const dir = new THREE.Vector3();
    const ground = new Set(app.ground.meshes as THREE.Object3D[]);
    const sees = (x: number, z: number) => {
      const y = (app!.ground.heightAt(x, z) ?? app!.estate.lawnY) + 1.6; eye.set(x, y, z);
      dir.set(cx - x, 0, cz - z); const d = dir.length(); dir.normalize();   // level, at eye height: a screen or wall taller than the eye blocks, a low fence doesn't
      ray.set(eye, dir); ray.far = Math.max(1, d - 4);
      const h = ray.intersectObjects(app!.world.scene.children, true).find((h) => h.object.visible && !ground.has(h.object) && !(h.object as THREE.Object3D & { isPoints?: boolean }).isPoints && h.distance > 0.3);
      return h ? h.distance : Infinity;   // how far the eye sees towards the place (Infinity: all the way)
    };
    // a place walled in all round (the pool's 1.9 m screen) is seen from nowhere: then the street spot whose view runs
    // furthest towards it (the screen at a distance, the pavilion over it), never a spot inside the place
    let far: [number, number] | null = null, farD = 0;
    for (const m of [2.4, 1.5]) for (let r = 1; r <= 40; r += 0.75) {
      const cand: [number, number, number][] = [];
      const n = Math.max(12, Math.round((2 * Math.PI * r) / 0.75));
      for (let k = 0; k < n; k++) {
        const a = (k / n) * 2 * Math.PI; const x = ox + Math.cos(a) * r, z = oz + Math.sin(a) * r;
        if (!onStreet(x, z, m) || !app.walk.isFree(x, z) || plotAt(app.estate, x, z)) continue;
        cand.push([Math.hypot(x - cx, z - cz), x, z]);
      }
      cand.sort((a, b) => a[0] - b[0]);
      for (const [, x, z] of cand.slice(0, 6)) { const v = sees(x, z); if (v === Infinity) return look(x, z); if (v > farD) { farD = v; far = [x, z]; } }
    }
    if (far) return look(far[0], far[1]);
    return null;
  }
  async function walkPlot(p: Plot) {
    if (app) await Promise.race([app.walk.trunksReady, new Promise((r) => setTimeout(r, 1500))]);   // never stand inside a tree
    const s = streetSpot(p) ?? houseSpot(p); if (!s) return;
    startWalk(s.x, s.z, s.yaw, s.pitch, `walk=${p.id}`);
  }
  // the picked terrace views (tools/terrace_views.py, checked by tools/terrace_check.py: open view, inside the plot,
  // clear of fences and tree crowns); the old rule (walk.ts terraceView) is the fallback for a plot not in the file
  const terraceViews: Promise<Record<string, { x: number; z: number; yaw: number }>> =
    fetch(new URL('data/terrace_views.json', document.baseURI).href).then((r) => (r.ok ? r.json() : { views: {} })).then((d) => d.views ?? {}).catch(() => ({}));
  async function terrace(p: Plot) {
    if (!app || !p.house) return;
    const t = (await terraceViews)[p.id] ?? terraceView(p, app.houses.footprint(p)); if (!t) return;
    startWalk(t.x, t.z, t.yaw, -0.02, `view=${p.id}`);
  }
  let ending = false;
  async function endWalk(push = true) {
    if (!app || mode !== 'walk' || ending) return;
    const hadFocus = $('walkhud').contains(document.activeElement);
    const cover = app.world.freeze();   // row 64: the walk frame held, then a dissolve (no flight up)
    ending = true; await cover.ready; ending = false; if (mode !== 'walk') { void cover.lift(); return; }
    app.walk.exit(); $('walkhud').hidden = true; setMode('overview');
    if (walkHl) { app.houses.setHighlight(walkHl); if (matchMesh) matchMesh.visible = true; walkHl = null; }
    const back = returnView ?? app.home; app.world.camera.up.set(0, 1, 0);
    if (walkFromHome && app.nav && !returnPlot) void app.nav.toHome().then(() => cover.lift());   // the overview still over the held frame
    else { app.ov.jumpTo(back); app.world.requestRender(); void cover.lift(); }
    walkFromHome = false;
    if (returnPlot) openPlot(returnPlot, { fly: false, push }); else if (push) setHash('');
    if (hadFocus) (returnPlot ? $('card-walk') : $('scene')).focus({ preventScroll: true });
  }

  // ---------- tour (W14) ----------
  let tourRun = 0;
  async function tour() {
    if (!app) return; const run = ++tourRun;
    closePlot(); closeFind(false); if (app.nav?.atHome()) await app.nav.leaveHome(); if (run !== tourRun) return;
    setMode('tour'); app.ov.area = areaOf(0); $('tourbar').hidden = false;
    const e = app.estate; const am = e.amenities ?? {};
    const near = (c: number[] | undefined, r: number): View => {
      const x = c?.[0] ?? 0, z = c?.[2] ?? 0; return viewOfBox(x - r, z - r, x + r, z + r, e.lawnY, app!.world.camera.aspect, 34, 345);
    };
    // row 64: the section stops are the section stills' own cameras (where the backdrop is the still itself)
    const secStop = (s: number): View => stillView(s, matchMedia('(max-aspect-ratio: 4/5)').matches, innerWidth, innerHeight, e.lawnY) ?? sectionView(s);
    const stops: [string, View][] = [
      ['Valora sits in a green valley, with the river running through the middle of it.', app.home],
      ['Section 3 lies across the river. Its 48 houses are reached over the bridge.', secStop(3)],
      ['The bridge joins Section 3 to the rest of the estate.', near(am['bridge'], 34)],
      ['Section 1 sits between the valley road and the river, around the shared garden and the animal courtyard.', secStop(1)],
      ['Section 2, south of the valley road, has the pool and the restaurant.', secStop(2)],
      ['The pool, with its deck and enclosure, is shared by every home.', near(am['pool'], 40)],
      ['The restaurant, with a playground and a shared garden beside it.', near(am['restaurant'], 42)],
      ['Open any plot to see its land and house, or walk it at eye height.', app.home],
    ];
    const dots = $('tour-dots'); dots.innerHTML = stops.map(() => '<i></i>').join('');
    for (let i = 0; i < stops.length; i++) {
      if (run !== tourRun) return;
      const [text, view] = stops[i];
      const t = $('tour-text'); t.style.opacity = '0';
      dots.querySelectorAll('i').forEach((d, k) => d.classList.toggle('on', k === i));
      sharpFor(view.target.x - 120, view.target.z - 120, view.target.x + 120, view.target.z + 120);
      // row 64: a 0.7 s dissolve between stops instead of a 2.6 s flight across the valley
      if (i > 0 || !app.world.camera.position.equals(view.pos)) {
        const cover = app.world.freeze(700); await cover.ready; if (run !== tourRun) { void cover.lift(); return; }
        app.ov.jumpTo(view); app.world.requestRender(); await cover.lift();
      }
      if (run !== tourRun) return;
      t.textContent = text; t.style.opacity = '1';
      await new Promise((r) => setTimeout(r, i === stops.length - 1 ? 4000 : 5200));
    }
    if (run === tourRun) endTour();
  }
  function endTour(refocus = true) {
    const was = mode === 'tour';
    tourRun++; $('tourbar').hidden = true; if (mode === 'tour') setMode('overview');
    app?.ov.cancelFlight(); if (refocus) $('btn-tour').focus({ preventScroll: true });
    // the tour's own flights end at the estate still, never in a free 3D view (refocus false: a section, plot or walk takes over)
    if (was && refocus && app?.nav) { setSeg(0); void app.nav.toHome(); }
  }

  // ---------- modes, history, hint ----------
  function setMode(m: Mode) {
    mode = m; body.dataset.mode = m;
    modeFns.forEach((f) => f(m === 'walk' ? 'walk' : 'overview'));
    if (app) app.ov.controls.enabled = m === 'overview' && !app.ov.locked;
    placePins(true);
  }
  let applying = false;
  function setHash(h: string) {
    if (applying) return;
    const url = h ? `#${h}` : location.pathname + location.search;
    if ((location.hash || '') === (h ? `#${h}` : '')) return;
    history.pushState(null, '', url);
  }
  // Links may carry the place as a query (?plot=s2-18a, as people type and share them) or as a hash (#plot=s2-18a, what
  // the page writes). A query is moved into the hash once, so closing the card or going back behaves the same.
  const LINK_KEYS = ['plot', 'section', 'walk', 'view'];
  function adoptQuery() {
    const q = new URLSearchParams(location.search); const key = LINK_KEYS.find((k) => q.get(k));
    if (!key || location.hash.length > 1) return;
    let val = q.get(key)!.trim().toLowerCase().replace(/\s+/g, ''); if (key !== 'section' && /^\d/.test(val)) val = `s${val}`;
    LINK_KEYS.forEach((k) => q.delete(k));
    const rest = q.toString();
    history.replaceState(null, '', `${location.pathname}${rest ? `?${rest}` : ''}#${key}=${encodeURIComponent(val)}`);
  }
  function applyHash() {
    if (!app) return; applying = true;
    try {
      adoptQuery();
      const h = new URLSearchParams(location.hash.slice(1));
      // forgiving ids: 'S2-18A', '2-18a', 's2-18a' all mean plot 18A of Section 2
      const norm = (id: string | null) => { if (!id) return null; const x = id.trim().toLowerCase().replace(/\s+/g, ''); return /^\d/.test(x) ? `s${x}` : x; };
      const byId = (id: string | null) => { const n = norm(id); return app!.estate.plots.find((p) => p.id === n); };
      if (mode === 'tour') endTour();
      if (h.get('walk') || h.get('view')) {
        const p = byId(h.get('walk') || h.get('view')); if (!p) return;
        if (mode === 'walk') app.walk.exit();
        current = p; h.get('walk') ? walkPlot(p) : terrace(p);
        return;
      }
      // row 64: leaving the walk is a dissolve that waits for its held frame; the rest of the link follows it
      if (mode === 'walk') { void endWalk(false).then(() => { if (mode !== 'walk') applyHash(); }); return; }
      if (h.get('plot')) { const p = byId(h.get('plot')); if (p) openPlot(p, { fly: true, push: false }); return; }
      if (h.get('section')) { goSection(+h.get('section')! || 0, false); return; }
      closePlot(false); closeFind(false); setSeg(0); if (app.nav) void app.nav.toHome(); else app.ov.flyTo(app.home);
    } finally { applying = false; }
  }
  addEventListener('popstate', applyHash);

  function hint() {
    if (localStorage.getItem('valora.hinted')) return;
    if (phoneTags() && !app?.nav?.atHome()) return;   // row 63: in a section the phone has its own hint over the strip
    const el = $('hint'); const coarse = matchMedia('(pointer: coarse)').matches;
    el.textContent = app?.nav?.atHome()
      ? (coarse ? 'Tap a section to name it, tap again to explore it in 3D.' : 'Click a section to explore it in 3D.')
      : coarse ? 'Tap a plot to open it.' : 'Click a plot to open it.';
    el.classList.add('on');
    const off = () => { el.classList.remove('on'); localStorage.setItem('valora.hinted', '1'); removeEventListener('pointerdown', later); };
    const later = () => setTimeout(off, 1600);
    setTimeout(() => addEventListener('pointerdown', later, { once: true }), 300); setTimeout(off, 9000);
  }

  // ---------- wiring ----------
  document.querySelectorAll<HTMLButtonElement>('.seg button').forEach((b) => b.addEventListener('click', () => goSection(+b.dataset.s!)));
  findBtn.addEventListener('click', () => (find.hidden ? openFind() : closeFind(false)));
  $('find-clear').addEventListener('click', () => { F.types.clear(); F.size = ''; F.near.clear(); F.q = ''; $<HTMLInputElement>('find-q').value = ''; update(); });
  $<HTMLInputElement>('find-q').addEventListener('input', (e) => { F.q = (e.target as HTMLInputElement).value; update(); });
  $<HTMLInputElement>('find-q').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { const l = matches(); if (l.length === 1 || (l.length && F.q.trim())) openPlot(l[0], { fly: true }); }
  });
  document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => (b.closest('#card') ? closePlot() : closeFind(false))));
  $('btn-labels').addEventListener('click', () => {
    labelsOn = !labelsOn; localStorage.setItem('valora.labels', labelsOn ? '1' : '0');
    $('btn-labels').setAttribute('aria-pressed', String(labelsOn)); placePins(true);
  });
  $('btn-labels').setAttribute('aria-pressed', String(labelsOn));
  $('btn-tour').addEventListener('click', () => tour());
  $('tour-skip').addEventListener('click', () => endTour());
  $('card-walk').addEventListener('click', () => current && walkPlot(current));
  $('card-view').addEventListener('click', () => current && terrace(current));
  $('card-share').addEventListener('click', async () => {
    if (!current) return; const url = `${location.origin}${location.pathname}#plot=${current.id}`;
    const title = `Valora, ${sectionLabel(current.section)}, ${current.kind === 'shared' && current.use ? current.use : plotLabel(current)}`;
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ title, url }); return; } catch (e) { if ((e as Error)?.name === 'AbortError') return; }   // closed sheet: nothing to do
    }
    toast((await copyText(url)) ? 'Link copied' : 'The link could not be copied. It is in the address bar.');
  });
  $('btn-back').addEventListener('click', () => { endWalk(); });
  addEventListener('keydown', (e) => {
    if ((e.target as HTMLElement)?.closest?.('input,textarea')) { if (e.key === 'Escape') (e.target as HTMLElement).blur(); return; }
    if (e.key === 'Escape') { if (mode === 'walk') endWalk(); else if (mode === 'tour') endTour(); else if (!find.hidden) closeFind(false); else closePlot(); }
    if (e.key === '/' && mode === 'overview') { e.preventDefault(); openFind(); }
  });
  // any hand on the map ends the tour. The section views are fixed (camera.ts FREE_MAP): a touch no longer stops a
  // flight half way (it left the camera between two framings with no way to move it), and the wheel, a trackpad pinch
  // (ctrl + wheel) and Safari's gesture events do nothing, not even the browser's own page zoom
  $('scene').addEventListener('pointerdown', () => { if (mode === 'tour') endTour(); else if (mode === 'overview' && FREE_MAP) app?.ov.cancelFlight(); });
  $('scene').addEventListener('wheel', (e) => {
    if (mode !== 'walk' && !FREE_MAP) e.preventDefault();
    if (mode === 'tour') endTour(); else if (mode === 'overview' && FREE_MAP) app?.ov.cancelFlight();
  }, { passive: false });
  $('scene').addEventListener('gesturestart', (e) => { if (!FREE_MAP) e.preventDefault(); });
  addEventListener('resize', () => { miniBase = null; placePins(true); });

  return {
    progress(f: number, text: string) {
      bar.style.transform = `scaleX(${Math.min(1, f)})`; barRole.setAttribute('aria-valuenow', String(Math.round(f * 100)));
      const t = document.querySelector('.loader-text')!; if (t.textContent !== text) t.textContent = text;
    },
    fail(msg: string) {
      body.dataset.state = 'error';
      const t = document.querySelector('.loader-text')!;
      t.innerHTML = `The estate did not load. ${msg.replace(/[<>&]/g, '')} <button class="btn btn-on-pine" type="button" id="retry">Try again</button>`;
      document.getElementById('retry')?.addEventListener('click', () => location.reload());
    },
    noWebGL(e: Estate) {
      body.dataset.state = 'ready'; $('fallback').hidden = false;
      $('fb-why').textContent = 'This browser cannot show the 3D estate, so here is the map and every plot instead.';
      $('fb-rows').innerHTML = e.plots.slice().sort((a, b) => a.section - b.section || a.plot.localeCompare(b.plot, 'en', { numeric: true }))
        .map((p) => `<tr><td>${p.section}</td><td>${p.kind === 'shared' ? `${p.plot} (${p.use})` : p.plot}</td><td>${m2(p.area)}</td><td>${p.type ? e.types[p.type].name : 'Shared'}</td></tr>`).join('');
    },
    attach(a: App) {
      app = a; computeNear(a.estate); buildPins(a.estate); a.world.scene.add(hlGroup);
      a.walk.onMove.add(onWalkMove);
    },
    onMode(f: (m: 'overview' | 'walk') => void) { modeFns.add(f); },
    openPlot, closePlot, goSection, settleSection, houseSpot,
    /** canvas hover (main.ts): the plot under the mouse and its section; pins and labels follow */
    hoverAt(p: Plot | null, sec: number) {
      for (const pp of plotPins) pp.el.classList.toggle('hover', !!p && pp.p.id === p.id);
      for (const sp of secPins) sp.el.classList.toggle('hover', sp.s === sec);
    },
    frame() { placePins(); },
    // site pictures: mark one section's plots the way the finder marks matches (null clears)
    mark(section: number | null) { setMatches(section && app ? app.estate.plots.filter((p) => p.section === section) : null); },
    ready(stay = false) {
      holdOnce = stay;
      const clean = new URLSearchParams(location.search).has('clean');
      if (clean) { body.classList.add('clean'); localStorage.setItem('valora.hinted', '1'); }
      body.dataset.state = 'ready';
      if (location.hash || LINK_KEYS.some((k) => new URLSearchParams(location.search).get(k))) applyHash(); else hint();
      holdOnce = false; placePins(true);
      if (app && !app.ov.area) app.ov.area = areaOf(secNow);   // the overview: the estate
    },
  };
}
