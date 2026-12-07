// Pictures in the plot card (Kaiser 2026-12-07 ~10:00: "show for example the gallery of the thing they're looking at...
// the design image of the thing they clicked at"; GO for now: "just add to each one its correct sketch").
//
// data/gallery.json is the only list: item -> pictures. An item is a house type ("type:v003") or a shared plot's id
// ("s2-08"). Adding a picture later (an approved render, a photoreal) = put the WebP in media/sketches (or any media
// folder) and add one line; no code. Pictures are shown design first, then render, then photo.
//   { "src": "sketches/x.webp", "panel": "sketches/x_900.webp", "caption": "...", "kind": "design" | "render" | "photo",
//     "sheet": "sketches/x_sheet.webp" }   (src = full size for the viewer, panel = ~900 px for the card; sheet = the
//     uncropped original, unused by the page, kept so it can be switched in)
// Card: desktop = one large picture under the Walk buttons, thumbnails when there are more; phone = one small thumbnail
// in the card's header, so the sheet is no taller than before (the plot must stay in view above it). A tap opens the
// full-screen viewer: arrows, Esc, swipe.

export interface Pic { src: string; panel?: string; caption: string; kind: 'design' | 'render' | 'photo'; sheet?: string }
const ORDER = { design: 0, render: 1, photo: 2 } as const;
const media = (p: string) => new URL(`media/${p}`, document.baseURI).href;
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/** A horizontal swipe on el (touch or pen): dir -1 = to the previous picture, +1 = to the next */
function swipe(el: HTMLElement, go: (dir: number) => void) {
  let x0 = 0, y0 = 0, id = -1;
  el.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') return; id = e.pointerId; x0 = e.clientX; y0 = e.clientY; });
  el.addEventListener('pointerup', (e) => {
    if (e.pointerId !== id) return; id = -1;
    const dx = e.clientX - x0, dy = e.clientY - y0;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.4) go(dx < 0 ? 1 : -1);
  });
  el.addEventListener('pointercancel', () => { id = -1; });
}

export function createGallery() {
  let items: Record<string, Pic[]> = {};
  const ready = fetch(new URL('data/gallery.json', document.baseURI).href).then((r) => (r.ok ? r.json() : {}))
    .then((j: { items?: Record<string, Pic[]> }) => { items = j.items ?? {}; for (const k of Object.keys(items)) items[k].sort((a, b) => ORDER[a.kind] - ORDER[b.kind]); })
    .catch(() => { /* no list: the card shows no pictures */ });

  const block = $('card-gal'), main = $<HTMLButtonElement>('gal-main'), img = $<HTMLImageElement>('gal-img');
  const cap = $('gal-cap'), thumbs = $('gal-thumbs');
  const head = $<HTMLButtonElement>('gal-head'), headImg = $<HTMLImageElement>('gal-head-img');
  const lb = $<HTMLDialogElement>('lb'), lbImg = $<HTMLImageElement>('lb-img'), lbCap = $('lb-cap'), lbCount = $('lb-count');
  const lbPrev = $<HTMLButtonElement>('lb-prev'), lbNext = $<HTMLButtonElement>('lb-next');
  let pics: Pic[] = []; let at = 0; let lbAt = 0; let tok = 0;

  function pick(i: number) {
    at = (i + pics.length) % pics.length; const p = pics[at];
    img.src = media(p.panel ?? p.src); img.alt = p.caption; cap.textContent = p.caption;
    main.setAttribute('aria-label', `Open full screen: ${p.caption}`);
    thumbs.querySelectorAll('button').forEach((b, k) => b.setAttribute('aria-current', String(k === at)));
  }
  function lbShow(i: number) {
    lbAt = (i + pics.length) % pics.length; const p = pics[lbAt];
    lbImg.src = media(p.src); lbImg.alt = p.caption; lbCap.textContent = p.caption;
    lbCount.textContent = pics.length > 1 ? `${lbAt + 1} of ${pics.length}` : '';
  }
  function open(i: number) {
    if (!pics.length) return;
    lbPrev.hidden = lbNext.hidden = pics.length < 2; lbShow(i);
    if (!lb.open) lb.showModal();
  }

  main.addEventListener('click', () => open(at));
  head.addEventListener('click', () => open(0));
  swipe(main, (d) => { if (pics.length > 1) pick(at + d); });
  lbPrev.addEventListener('click', () => lbShow(lbAt - 1));
  lbNext.addEventListener('click', () => lbShow(lbAt + 1));
  $('lb-close').addEventListener('click', () => lb.close());
  swipe(lbImg, (d) => { if (pics.length > 1) lbShow(lbAt + d); });
  lb.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' && pics.length > 1) { e.preventDefault(); lbShow(lbAt - 1); }
    if (e.key === 'ArrowRight' && pics.length > 1) { e.preventDefault(); lbShow(lbAt + 1); }
    if (e.key === 'Escape') e.stopPropagation();   // Esc closes the viewer only, not the card under it
  });
  // a click on the dark around the picture closes it too
  lb.addEventListener('click', (e) => { if (e.target === lb) lb.close(); });

  return {
    /** show the pictures for this item in the card (nothing, and no empty box, when it has none) */
    async show(key: string | null) {
      const t = ++tok; await ready; if (t !== tok) return;
      pics = key ? items[key] ?? [] : [];
      block.hidden = head.hidden = !pics.length;
      thumbs.innerHTML = ''; thumbs.hidden = pics.length < 2;
      if (!pics.length) { img.removeAttribute('src'); headImg.removeAttribute('src'); return; }
      pics.forEach((p, k) => {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'gal-thumb';
        b.setAttribute('aria-label', p.caption);
        b.innerHTML = `<img alt="" decoding="async" src="${media(p.panel ?? p.src)}">`;
        b.addEventListener('click', () => pick(k)); thumbs.appendChild(b);
      });
      headImg.src = media(pics[0].panel ?? pics[0].src);
      head.setAttribute('aria-label', pics.length > 1 ? `See the ${pics.length} design pictures` : `See the picture: ${pics[0].caption}`);
      pick(0);
    },
    close() { if (lb.open) lb.close(); },
    get open() { return lb.open; },
  };
}
