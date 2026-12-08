// Home hero: the estate picture answers the pointer section by section (Kaiser, approved 2026-12-06): hovering a section
// lights it, traces its exact edge, lifts it with a soft shadow and dims the rest; a click flies into that section in
// 3D (explore.html#section=N). Phone: the first tap lights the section and names it, the second tap goes in.
//
// Picture format (the stills come from the review session; any pixel size):
//   <section class="hero" data-hover-mask="media/site/hero_sec{n}.png" [data-hover-cut="media/site/hero_sec{n}_cut.webp"]
//            [data-hover-tall-mask="media/site/hero_tall_sec{n}.png" data-hover-tall-cut="media/site/hero_tall_sec{n}_cut.webp"]>
//   with the picture as .hero-img (the 9:16 phone picture as <source media="(max-aspect-ratio: 4/5)">)
//   masks: 8-bit grey, the picture's own pixel size, white = that section (soft edges welcome). Cut-outs (RGBA) are
//   optional: without them the section is cut from the picture itself by the mask (CSS mask-image).
// Placeholder for checks: ?hero=map shows the top-down map with masks drawn from estate.json (tools/hero_masks.mjs).
import { handOff } from './herohandoff';
const N = 3;

/** opts.go: what a section click does instead of opening explore.html (the explore overview, 2026-12-07: Kaiser's fixed
 * still with sector hotspots runs its own still -> section transition) */
export function heroHover(hero: HTMLElement, opts: { go?: (s: number) => void; calm?: (s: number) => string } = {}) {
  const img = hero.querySelector<HTMLImageElement>('img.hero-img'); if (!img) return;
  const q = new URLSearchParams(location.search);
  if (q.get('hero') === 'map') {   // the check placeholder
    hero.querySelector('picture source')?.remove();
    img.src = 'media/site/map.webp'; hero.dataset.hoverMask = 'media/site/map_sec{n}.png'; delete hero.dataset.hoverTallMask;
  }
  if (q.get('hero') === 'c') {     // alignment check with the real angle-C masks on the quarter-size previews (until hero.webp is the 4K)
    let src = hero.querySelector<HTMLSourceElement>('picture source');
    if (!src && img.parentElement?.tagName === 'PICTURE') { src = document.createElement('source'); src.media = '(max-aspect-ratio: 4/5)'; img.parentElement.insertBefore(src, img); }
    if (src) src.srcset = 'media/site/check/hero_tall_preview_540.jpg';
    img.src = 'media/site/check/hero_preview_960.jpg';
    hero.dataset.hoverMask = 'media/site/hero_sec{n}.png'; hero.dataset.hoverTallMask = 'media/site/hero_tall_sec{n}.png';
    hero.dataset.hoverLand = 'media/site/hero_land.png'; hero.dataset.hoverTallLand = 'media/site/hero_tall_land.png';
  }
  const tall = () => matchMedia('(max-aspect-ratio: 4/5)').matches && !!hero.dataset.hoverTallMask;
  const maskT = () => (tall() ? hero.dataset.hoverTallMask! : hero.dataset.hoverMask);
  if (!maskT()) return;
  const url = (t: string, s: number) => new URL(t.replace('{n}', String(s)), document.baseURI).href;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const coarse = matchMedia('(pointer: coarse)');
  // row 63 (Kaiser's pick b, 2026-12-07): on the explore overview a phone shows all three section names at rest, calm
  // serif tags in empty land on a hairline (row 24's rule holds: never over houses), and a tap on one goes straight in
  const calm = () => !!opts.calm && (coarse.matches || innerWidth < 760);

  // layers: the dim veil over the picture, then one lifted copy of each section (its shadow and edge light on the
  // wrapper, the mask on the inner layer, so the shadow follows the section's own outline)
  const stage = document.createElement('div'); stage.className = 'hh'; stage.setAttribute('aria-hidden', 'true');
  hero.insertBefore(stage, hero.querySelector('.hero-copy'));
  const lifts: HTMLDivElement[] = [];
  const pills: HTMLAnchorElement[] = [];
  const build = () => {
    stage.replaceChildren(); lifts.length = 0;
    const src = img.currentSrc || img.src;
    // the dim (row 24): the picture again, darkened a little, over the LAND only (data-hover-land / data-hover-tall-land:
    // white = land, same camera; until the peer's land mask is there, a soft fade keeps the top of the picture (sky) clear)
    const dim = document.createElement('div'); dim.className = 'hh-dim'; dim.style.backgroundImage = `url("${src}")`;
    const landT = tall() ? hero.dataset.hoverTallLand : hero.dataset.hoverLand;
    const lm = landT ? `url("${new URL(landT, document.baseURI).href}")` : 'linear-gradient(to bottom, transparent 0%, transparent 16%, #000 30%)';
    dim.style.maskImage = lm; dim.style.setProperty('-webkit-mask-image', lm); stage.appendChild(dim);
    for (let s = 1; s <= N; s++) {
      const w = document.createElement('div'); w.className = 'hh-lift';
      const i = document.createElement('div'); i.className = 'hh-sec';
      const cutT = tall() ? hero.dataset.hoverTallCut : hero.dataset.hoverCut;
      const cut = cutT ? url(cutT, s) : null;
      i.style.backgroundImage = `url("${cut ?? src}")`;
      if (!cut) { const m = `url("${url(maskT()!, s)}")`; i.style.maskImage = m; i.style.setProperty('-webkit-mask-image', m); }
      w.appendChild(i); stage.appendChild(w); lifts.push(w);
    }
  };

  // hit test: each mask read once into a small canvas (cover-fitted like the picture)
  const masks: { w: number; h: number; d: Uint8ClampedArray; cx: number; cy: number }[] = [];
  let gen = 0;
  const load = async (my: number) => {   // discard an older set if the view or screen orientation changed
    const got: typeof masks = [];
    for (let s = 1; s <= N; s++) {
      const m = new Image(); m.decoding = 'async'; m.src = url(maskT()!, s);
      try { await m.decode(); } catch { return false; }
      if (my !== gen) return false;
      const k = Math.min(1, 480 / Math.max(m.naturalWidth, m.naturalHeight));
      const w = Math.max(1, Math.round(m.naturalWidth * k)), h = Math.max(1, Math.round(m.naturalHeight * k));
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(m, 0, 0, w, h); const d = g.getImageData(0, 0, w, h).data;
      let sx = 0, sy = 0, n = 0;
      for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) { const v = d[(y * w + x) * 4]; if (v > 128) { sx += x; sy += y; n++; } }
      got.push({ w, h, d, cx: n ? sx / n / w : 0.5, cy: n ? sy / n / h : 0.5 });
    }
    if (my !== gen) return false;
    masks.splice(0, masks.length, ...got); return true;
  };
  // picture point under a screen point, with object-fit: cover and centred
  const toPic = (x: number, y: number, mw: number, mh: number) => {
    const r = hero.getBoundingClientRect(); const k = Math.max(r.width / mw, r.height / mh);
    const ox = (r.width - mw * k) / 2, oy = (r.height - mh * k) / 2;
    return [(x - r.left - ox) / k, (y - r.top - oy) / k];
  };
  const fromPic = (u: number, v: number, mw: number, mh: number) => {
    const r = hero.getBoundingClientRect(); const k = Math.max(r.width / mw, r.height / mh);
    return [(r.width - mw * k) / 2 + u * mw * k, (r.height - mh * k) / 2 + v * mh * k];
  };
  const sectionAt = (x: number, y: number) => {
    let best = 0, bv = 128;
    masks.forEach((m, i) => {
      const [u, v] = toPic(x, y, m.w, m.h); const X = Math.round(u), Y = Math.round(v);
      if (X < 0 || Y < 0 || X >= m.w || Y >= m.h) return;
      const val = m.d[(Y * m.w + X) * 4]; if (val > bv) { bv = val; best = i + 1; }
    });
    return best;
  };
  // the copy and its button sit over the picture; pointing there is not pointing at a section
  const overCopy = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.('.hero-copy a, .hero-copy h1, .hero-copy p');

  // labels (row 24, Kaiser 2026-12-06): never over houses. Desktop: a small label in empty land beside its section (outside
  // every section's mask, clear of the header and the hero text), joined to the section's nearest edge by a hairline.
  // Phone: no label over the picture; the section's name sits in a slim bar at the bottom of the hero.
  const inAny = (X: number, Y: number) => masks.some((m) => { const [u, v] = toPic(X, Y, m.w, m.h); const x = Math.round(u), y = Math.round(v);
    return x >= 0 && y >= 0 && x < m.w && y < m.h && m.d[(y * m.w + x) * 4] > 60; });
  const placePills = () => {
    const r = hero.getBoundingClientRect();
    const head = document.querySelector('header, .xbar')?.getBoundingClientRect().bottom ?? 0;
    const copy = (hero.dataset.view === 'top' ? null : hero.querySelector('.hero-copy h1'))?.getBoundingClientRect().top ?? r.bottom;
    const top = Math.max(0, head - r.top) + (calm() ? 16 : 56), bottom = Math.min(r.height, copy - r.top) - 24, side = calm() ? 12 : 40;
    hero.classList.toggle('hh-calm', calm());
    const taken: [number, number, number, number][] = [];   // calm: all three show at once, so none may touch another
    pills.forEach((p, i) => {
      const m = masks[i]; if (!m) return;
      const pts: [number, number][] = [];
      for (let y = 0; y < m.h; y += 3) for (let x = 0; x < m.w; x += 3) {
        if (m.d[(y * m.w + x) * 4] < 160) continue;
        const [X, Y] = fromPic(x / m.w, y / m.h, m.w, m.h);
        if (X > 0 && X < r.width && Y > 0 && Y < r.height) pts.push([X, Y]);
      }
      p.hidden = pts.length < 30 || (coarse.matches && !calm()); if (p.hidden) return;
      const cx = pts.reduce((t, q) => t + q[0], 0) / pts.length, cy = pts.reduce((t, q) => t + q[1], 0) / pts.length;
      const W = p.offsetWidth || 150, H = p.offsetHeight || 46;
      let best: [number, number] | null = null, bs = Infinity, anchor: [number, number] = [cx, cy];
      for (let y = top + H / 2; y < bottom - H / 2; y += 18) for (let x = side + W / 2; x < r.width - side - W / 2; x += 18) {
        let free = true;
        for (const [dx, dy] of [[-0.5, -0.5], [0, -0.5], [0.5, -0.5], [-0.5, 0], [0, 0], [0.5, 0], [-0.5, 0.5], [0, 0.5], [0.5, 0.5]]) {
          if (inAny(r.left + x + dx * (W + 16), r.top + y + dy * (H + 12))) { free = false; break; } }
        if (!free) continue;
        if (taken.some(([a, b, c, d]) => x + W / 2 + 8 > a && x - W / 2 - 8 < c && y + H / 2 + 8 > b && y - H / 2 - 8 < d)) continue;
        // its nearest section point: the leader should be short (30-160 px), the label near the section's middle
        let nd = Infinity, na: [number, number] = [cx, cy];
        for (let k = 0; k < pts.length; k += 4) { const d = (pts[k][0] - x) ** 2 + (pts[k][1] - y) ** 2; if (d < nd) { nd = d; na = pts[k]; } }
        nd = Math.sqrt(nd); if (nd < 24 || nd > 200) continue;
        const sc = nd + 0.25 * Math.hypot(x - cx, y - cy);
        if (sc < bs) { bs = sc; best = [x, y]; anchor = na; }
      }
      const [x, y] = best ?? [cx, cy];
      if (calm()) taken.push([x - W / 2, y - H / 2, x + W / 2, y + H / 2]);
      p.style.left = `${x}px`; p.style.top = `${y}px`;
      const ld = leads[i]; if (ld) {
        const dx = anchor[0] - x, dy = anchor[1] - y, L = best ? Math.hypot(dx, dy) : 0;
        ld.style.left = `${x}px`; ld.style.top = `${y}px`; ld.style.width = `${L}px`; ld.style.rotate = `${Math.atan2(dy, dx)}rad`;
      }
    });
  };
  const leads: HTMLDivElement[] = [];
  const bar = document.createElement('div'); bar.className = 'hh-bar'; bar.setAttribute('aria-live', 'polite'); hero.appendChild(bar);
  for (let s = 1; s <= N; s++) {
    const a = document.createElement('a'); a.className = 'hh-pill'; a.href = `explore.html#section=${s}`;
    a.innerHTML = `<b>Section ${s}</b><span>${opts.calm ? opts.calm(s) : 'Explore in 3D'}</span>`;
    a.addEventListener('focus', () => set(s)); a.addEventListener('blur', () => { if (!hero.matches(':hover')) set(0); });
    const l = document.createElement('div'); l.className = 'hh-lead'; l.setAttribute('aria-hidden', 'true'); hero.appendChild(l); leads.push(l);
    hero.appendChild(a); pills.push(a);
  }

  let cur = 0;
  function set(s: number) {
    if (s === cur) return; cur = s;
    hero.classList.toggle('hh-on', s > 0);
    lifts.forEach((l, i) => l.classList.toggle('on', i + 1 === s));
    pills.forEach((p, i) => p.classList.toggle('on', i + 1 === s));
    leads.forEach((l, i) => l.classList.toggle('on', i + 1 === s));
    if (s) bar.textContent = `Section ${s} · tap again to explore`; bar.classList.toggle('on', s > 0 && coarse.matches);
    hero.style.cursor = s ? 'pointer' : '';
  }
  // row 23: when the picture is angle C (its camera is known), the 3D opens at that camera with the picture over it
  const camC = () => hero.dataset.cam === 'c' || q.get('hero') === 'c';
  const remember = (s: number) => { if (camC()) handOff(s, img.currentSrc || img.src, matchMedia('(max-aspect-ratio: 4/5)').matches); };
  const go = (s: number) => { if (opts.go) { set(0); opts.go(s); return; } remember(s); location.href = new URL(`explore.html#section=${s}`, document.baseURI).href; };

  hero.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || !masks.length) return;
    set(overCopy(e.target) ? 0 : sectionAt(e.clientX, e.clientY));
  });
  hero.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') set(0); });
  // a press that travels is a drag (or a swipe, or a pinch), never a click: it must not open a section (2026-12-07)
  let down: { x: number; y: number } | null = null; let dragged = false;
  hero.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; dragged = !e.isPrimary; });
  hero.addEventListener('pointermove', (e) => { if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) dragged = true; });
  hero.addEventListener('touchstart', (e) => { if (e.touches.length > 1) dragged = true; }, { passive: true });
  hero.addEventListener('click', (e) => {
    const wasDrag = dragged; down = null; dragged = false;
    if (wasDrag) return;
    if (!masks.length || overCopy(e.target) || (e.target as HTMLElement).closest('.hh-pill')) return;
    const s = sectionAt(e.clientX, e.clientY);
    const touch = (e as PointerEvent).pointerType ? (e as PointerEvent).pointerType !== 'mouse' : coarse.matches;
    if (!s) { set(0); return; }
    if (touch && cur !== s) { set(s); return; }   // phone: the first tap lights and names the section
    go(s);
  });
  // a tap on a lit section's label goes in; a first tap on a label lights it
  pills.forEach((p, i) => p.addEventListener('click', (e) => { if (coarse.matches && cur !== i + 1 && !calm()) { e.preventDefault(); set(i + 1); return; }
    if (opts.go) { e.preventDefault(); go(i + 1); return; } remember(i + 1); }));

  const ready = async () => {   // also after a resize to another mask set; only the newest load finishes
    const my = ++gen;
    set(0);
    masks.length = 0;
    hero.classList.remove('hh-ready');
    stage.dataset.mask = maskT() ?? '';
    try { await img.decode(); } catch { return; }
    if (my !== gen || !(await load(my))) return;
    build(); placePills(); hero.classList.add('hh-ready');
  };
  img.addEventListener('load', ready);
  if (img.complete && img.naturalWidth) void ready();
  let rt = 0;
  addEventListener('resize', () => { cancelAnimationFrame(rt); rt = requestAnimationFrame(async () => {
    if (maskT() !== stage.dataset.mask) await ready(); else placePills();
  }); });
  reduce.addEventListener?.('change', () => hero.classList.toggle('hh-still', reduce.matches));
  hero.classList.toggle('hh-still', reduce.matches);
  return ready;
}
