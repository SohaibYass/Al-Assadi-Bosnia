import '../styles/tokens.css';
import './site.css';
import '../styles/herohover.css';
import { VIEWS, type HomeView } from './overviewViews';
import { heroHover } from './herohover';

const base = (p: string) => new URL(p, document.baseURI).href;
const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// images that are not made yet hide their frame instead of showing a broken picture
document.querySelectorAll<HTMLImageElement>('main img, .hero img').forEach((img) => {
  const hide = () => {
    if (img.classList.contains('hero-img')) { img.style.visibility = 'hidden'; return; }
    (img.closest('.sec-pic, .type-pic, .loc-map') as HTMLElement | null)?.style.setProperty('visibility', 'hidden');
  };
  if (img.complete && img.naturalWidth === 0 && img.src) hide(); else img.addEventListener('error', hide, { once: true });
});

// the hero answers the pointer section by section (herohover.ts; active once the section masks are declared)
const heroEl = document.querySelector<HTMLElement>('section.hero');
if (heroEl) {
  const refresh = heroHover(heroEl);
  const control = document.querySelector<HTMLElement>('.home-views');
  const picture = heroEl.querySelector<HTMLImageElement>('.hero-img');
  const source = heroEl.querySelector<HTMLSourceElement>('picture source');
  if (control && picture && source && refresh) {
    let request = 0;
    const status = control.querySelector<HTMLElement>('.view-status')!;
    const buttons = control.querySelectorAll<HTMLButtonElement>('button[data-view]');
    for (const button of buttons) {
      button.addEventListener('click', async () => {
        const current = ++request;
        const view = button.dataset.view as HomeView;
        status.textContent = '';
        if (heroEl.dataset.view === view) return;
        const next = VIEWS[view];
        const preview = new Image();
        preview.src = matchMedia(source.media).matches ? next.tall : next.wide;
        try { await preview.decode(); } catch {
          if (current === request) status.textContent = 'This view could not load. Try again.';
          return;
        }
        if (current !== request) return;
        heroEl.dataset.view = view;
        heroEl.dataset.hoverMask = next.mask;
        heroEl.dataset.hoverTallMask = next.tallMask;
        if (next.land) heroEl.dataset.hoverLand = next.land; else delete heroEl.dataset.hoverLand;
        if (next.tallLand) heroEl.dataset.hoverTallLand = next.tallLand; else delete heroEl.dataset.hoverTallLand;
        source.srcset = next.tall;
        picture.src = next.wide;
        picture.alt = next.alt;
        buttons.forEach(b => b.setAttribute('aria-pressed', String(b === button)));
        void refresh();
      });
    }
    control.hidden = false;
  }
}

// gentle reveals on scroll: each block's heading, the section and house pictures and the gallery ease up into place
// once, as they come into view (marked from here, so without script everything simply shows; reduced motion: instant)
const revealIO = 'IntersectionObserver' in window ? new IntersectionObserver((es) => {
  for (const e of es) if (e.isIntersecting) { e.target.classList.add('in'); revealIO!.unobserve(e.target); }
}, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 }) : null;
const reveal = (el: Element, i = 0) => {
  if (!revealIO || el.closest('.hero')) return;
  const r = el.getBoundingClientRect(); if (r.top < innerHeight * 0.9) return;   // already on screen at load: leave it be
  el.classList.add('rv'); (el as HTMLElement).style.setProperty('--rv-i', String(i % 3)); revealIO.observe(el);
};
document.querySelectorAll('main .block h2, main .sec, main .types article, main .loc-map, main .block p.lead').forEach((el, i) => reveal(el, i));

// Each house opens its own finish options. Load previews on demand.
document.querySelectorAll<HTMLButtonElement>('.finish-trigger').forEach((trigger) => {
  const dialogId = trigger.getAttribute('aria-controls');
  const dialog = dialogId ? document.getElementById(dialogId) : null;
  if (!(dialog instanceof HTMLDialogElement)) return;
  const preview = dialog.querySelector<HTMLImageElement>('.finish-preview');
  if (!preview) return;
  const house = trigger.querySelector('img')?.alt ?? 'House';
  const options = dialog.querySelectorAll<HTMLButtonElement>('button[data-image]');

  const showFinish = (button: HTMLButtonElement) => {
    const source = button.dataset.image;
    if (!source) return;
    preview.src = base(source);
    preview.alt = `${house} in ${button.querySelector('b')?.textContent ?? 'the selected finish'}`;
    options.forEach((option) => option.setAttribute('aria-pressed', String(option === button)));
  };

  trigger.addEventListener('click', () => {
    const selected = dialog.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
    if (selected) showFinish(selected);
    dialog.showModal();
  });
  options.forEach((button) => button.addEventListener('click', () => showFinish(button)));
  dialog.addEventListener('close', () => trigger.focus({ preventScroll: true }));
});

// gallery
const gal = document.getElementById('gal');
if (gal) {
  type Pic = { src: string; alt: string; caption?: string; thumbnail?: string; fit?: 'contain'; size?: 'wide' | 'third' | '' };
  fetch(base('media/gallery/index.json')).then((r) => (r.ok ? r.json() : [])).catch(() => []).then((pics: Pic[]) => {
    if (!pics.length) { gal.innerHTML = '<p style="grid-column:1/-1;color:var(--ink-2)">Gallery images could not be loaded. Please reload this page.</p>'; return; }
    pics.forEach((p, i) => {
      const f = document.createElement('figure'); if (p.size) f.className = p.size;
      if (p.fit === 'contain') f.classList.add('contain');
      const alt = esc(p.alt);
      const caption = esc(p.caption ?? p.alt);
      f.innerHTML = `<button type="button" aria-label="Open: ${caption}"><img src="${base(`media/gallery/${encodeURI(p.thumbnail ?? p.src)}`)}" alt="${alt}" loading="${i < 2 ? 'eager' : 'lazy'}" decoding="async"></button><figcaption>${caption}</figcaption>`;
      f.querySelector('button')!.addEventListener('click', () => open(i));
      gal.appendChild(f); reveal(f, i);
    });
    const lb = document.getElementById('lb') as HTMLDialogElement; let at = 0;
    const show = () => { const p = pics[at]; (document.getElementById('lb-img') as HTMLImageElement).src = base(`media/gallery/${p.src}`); (document.getElementById('lb-img') as HTMLImageElement).alt = p.alt; document.getElementById('lb-cap')!.textContent = p.caption ?? p.alt; };
    function open(i: number) { at = i; show(); lb.showModal(); }
    document.getElementById('lb-prev')!.onclick = () => { at = (at - 1 + pics.length) % pics.length; show(); };
    document.getElementById('lb-next')!.onclick = () => { at = (at + 1) % pics.length; show(); };
    document.getElementById('lb-close')!.onclick = () => lb.close();
    lb.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') document.getElementById('lb-prev')!.click(); if (e.key === 'ArrowRight') document.getElementById('lb-next')!.click(); });
  });
}

// Keep contact links available even when estate data is unavailable.
const plotRef = document.getElementById('plot-ref');
const plotId = plotRef ? new URLSearchParams(location.search).get('plot') : null;
if (plotRef && plotId) {
  fetch(base('data/estate.json')).then((response) => response.ok ? response.json() : null).then((estate) => {
    const plot = estate?.plots.find((entry: { id: string }) => entry.id === plotId);
    if (!plot) return;

    const label = `Section ${plot.section}, ${plot.kind === 'shared' ? plot.use : `Plot ${plot.plot}`}`;
    const enquiry = `Hello, I would like to know more about Valora ${label}.`;
    const whatsapp = document.querySelector<HTMLAnchorElement>('#contact-whatsapp')!;
    const whatsappUrl = new URL(whatsapp.href);
    whatsappUrl.searchParams.set('text', enquiry);
    whatsapp.href = whatsappUrl.href;
    const email = document.querySelector<HTMLAnchorElement>('#contact-email')!;
    email.href += `?subject=${encodeURIComponent(`Valora enquiry: ${label}`)}&body=${encodeURIComponent(enquiry)}`;

    const house = plot.type ? estate.types[plot.type]?.name : null;
    document.getElementById('plot-name')!.textContent = label;
    const land = `${new Intl.NumberFormat('en-GB').format(plot.area)} m² of land.`;
    document.getElementById('plot-facts')!.textContent = house ? `${land} ${house} house, 65 m² on one floor.` : land;
    document.querySelector<HTMLAnchorElement>('#plot-back')!.href = `explore.html#plot=${encodeURIComponent(plot.id)}`;
    plotRef.hidden = false;
  }).catch(() => { /* The phone, email and WhatsApp links remain available. */ });
}
