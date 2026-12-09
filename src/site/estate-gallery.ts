// Progressive enhancement: image links still open the original without JavaScript.
function initEstateGallery() {
  const section = document.getElementById('estate-gallery');
  const dialog = document.getElementById('estate-viewer');
  if (!section || !(dialog instanceof HTMLDialogElement) || typeof dialog.showModal !== 'function') return;
  const slides = Array.from(section.querySelectorAll<HTMLAnchorElement>('[data-estate-slide]'));
  const image = dialog.querySelector<HTMLImageElement>('[data-estate-full]')!;
  const caption = dialog.querySelector<HTMLElement>('[data-estate-caption]')!;
  const counter = dialog.querySelector<HTMLElement>('[data-estate-count]')!;
  const error = dialog.querySelector<HTMLElement>('.estate-viewer-error')!;
  const original = dialog.querySelector<HTMLAnchorElement>('[data-estate-original]')!;
  if (!slides.length) return;
  let index = 0;
  let opener: HTMLAnchorElement | null = null;
  let previousOverflow = '';

  const show = (next: number) => {
    index = (next + slides.length) % slides.length;
    const slide = slides[index];
    error.hidden = true;
    image.alt = slide.querySelector('img')?.alt ?? '';
    image.src = slide.href;
    original.href = slide.href;
    caption.textContent = slide.dataset.caption ?? '';
    counter.textContent = String(index + 1).padStart(2, '0') + ' / ' + String(slides.length).padStart(2, '0');
    dialog.setAttribute('aria-label', (slide.dataset.caption ?? 'Estate image') + ', image ' + (index + 1) + ' of ' + slides.length);
  };

  image.addEventListener('error', () => { error.hidden = false; });
  image.addEventListener('load', () => { error.hidden = true; });
  slides.forEach((slide, at) => {
    slide.setAttribute('aria-haspopup', 'dialog');
    slide.setAttribute('aria-controls', dialog.id);
    slide.addEventListener('click', event => {
      // Preserve browser actions such as opening the original in a new tab.
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      opener = slide;
      show(at);
      previousOverflow = document.body.style.overflow;
      dialog.showModal();
      document.body.style.overflow = 'hidden';
    });
  });
  dialog.querySelector('[data-estate-prev]')!.addEventListener('click', () => show(index - 1));
  dialog.querySelector('[data-estate-next]')!.addEventListener('click', () => show(index + 1));
  dialog.querySelector('[data-estate-close]')!.addEventListener('click', () => dialog.close());
  dialog.addEventListener('keydown', event => {
    // Keep Tab cycling through viewer controls instead of moving to browser chrome.
    if (event.key === 'Tab' && !event.ctrlKey && !event.altKey && !event.metaKey) {
      const controls = Array.from(dialog.querySelectorAll<HTMLElement>('button, a[href]'))
        .filter(control => control.getClientRects().length > 0);
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault(); last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault(); first?.focus();
      }
    }
    if (event.key === 'ArrowLeft') { event.preventDefault(); show(index - 1); }
    if (event.key === 'ArrowRight') { event.preventDefault(); show(index + 1); }
  });
  dialog.addEventListener('close', () => {
    document.body.style.overflow = previousOverflow;
    opener?.focus({ preventScroll: true });
  });
}
initEstateGallery();
export {};
