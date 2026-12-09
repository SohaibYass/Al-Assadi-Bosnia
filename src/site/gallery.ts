import './gallery.css';

type Pic = { src: string; alt: string; caption?: string; thumbnail?: string; view?: string; fit?: 'contain'; size?: 'wide' | 'third' | '' };
type Collection = { name: string; number: string; prefix: string; id?: string };
const collections: Collection[] = [
  { name: 'Timber & Stone', number: '01', prefix: 'timber-stone-' },
  { name: 'Country', number: '02', prefix: 'country-' },
  { name: 'Cedar & Glass', number: '04', prefix: 'plan3-336-' },
];
const esc = (text: string) => text.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const imageUrl = (file: string) => new URL(`media/gallery/${file}`, document.baseURI).href;
const viewName = (pic: Pic) => {
  if (pic.view) return pic.view;
  if (pic.src.startsWith('play-yard-entrance-')) return 'Entrance view';
  if (pic.src.startsWith('play-yard-pavilion-')) return 'Picnic pavilion';
  if (pic.src === 'play-garden-sketch.webp') return 'Design sketch';
  if (pic.src === 'play-garden.webp') return 'Earlier concept';
  if (pic.src.includes('restaurant-ground-floor')) return 'Ground floor';
  if (pic.src.includes('restaurant-first-floor')) return 'First floor';
  if (pic.src === 'restaurant-front.webp') return 'Earlier concept';
  if (pic.src === '../sketches/restaurant.webp') return 'Design sketch';
  return pic.src.includes('floor-plan') ? 'Floor plan' : pic.src.includes('interior') ? 'Interior' : 'Exterior sketch';
};

export async function renderGallery(root: HTMLElement, reveal: (element: Element, index?: number) => void) {
  try {
    const response = await fetch(new URL('media/gallery/index.json', document.baseURI));
    if (!response.ok) throw new Error('Gallery manifest unavailable');
    const pics: Pic[] = await response.json();
    if (!Array.isArray(pics) || !pics.length) throw new Error('Gallery manifest is empty');

    const lb = document.getElementById('lb') as HTMLDialogElement;
    const fullImage = document.getElementById('lb-img') as HTMLImageElement;
    const caption = document.getElementById('lb-cap')!;
    let active: Pic[] = [];
    let at = 0;
    let returnFocus: HTMLButtonElement | null = null;
    let previousOverflow = '';
    const show = () => {
      const pic = active[at];
      fullImage.src = imageUrl(pic.src);
      fullImage.alt = pic.alt;
      caption.textContent = `${pic.caption ?? pic.alt} (${at + 1} of ${active.length})`;
      lb.setAttribute('aria-label', pic.caption ?? pic.alt);
    };
    const open = (pictures: Pic[], index: number, opener: HTMLButtonElement) => {
      active = pictures; at = index; returnFocus = opener;
      show();
      previousOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      lb.showModal();
    };
    document.getElementById('lb-prev')!.onclick = () => { at = (at - 1 + active.length) % active.length; show(); };
    document.getElementById('lb-next')!.onclick = () => { at = (at + 1) % active.length; show(); };
    document.getElementById('lb-close')!.onclick = () => lb.close();
    lb.addEventListener('keydown', event => {
      if (event.key === 'ArrowLeft') { event.preventDefault(); document.getElementById('lb-prev')!.click(); }
      if (event.key === 'ArrowRight') { event.preventDefault(); document.getElementById('lb-next')!.click(); }
    });
    lb.addEventListener('close', () => {
      document.body.style.overflow = previousOverflow;
      returnFocus?.focus({ preventScroll: true });
    });

    const createCollection = (collection: Pick<Collection, 'name' | 'number' | 'id'>, pictures: Pic[], detail: string, featured = false) => {
      const article = document.createElement('article');
      const titleId = `collection-${collection.id ?? collection.number}`;
      article.className = `gallery-collection${featured ? ' gallery-collection--featured' : ''}${pictures.length > 4 ? ' gallery-collection--many' : ''}${pictures.length === 3 ? ' gallery-collection--three' : ''}`;
      article.setAttribute('aria-labelledby', titleId);
      article.innerHTML = `<div class="collection-heading"><div><h3 id="${titleId}">${esc(collection.name)}</h3><p>${esc(detail)} · ${pictures.length} views</p></div><span class="collection-number">${collection.number}</span></div>
        <button type="button" class="collection-picture"><img decoding="async" loading="lazy" alt=""><span class="collection-zoom" aria-hidden="true"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 7V2h5M13 2h5v5M18 13v5h-5M7 18H2v-5"/></svg></span></button>
        <div class="collection-current"><span class="collection-view" aria-live="polite"></span><span class="collection-counter"></span></div>
        <div class="collection-thumbnails" role="group" aria-label="${esc(collection.name)} views">${pictures.map(pic => `<button type="button" class="collection-thumbnail" aria-pressed="false" aria-label="${esc(collection.name)}: ${viewName(pic)}"><img src="${esc(imageUrl(pic.thumbnail ?? pic.src))}" alt="" loading="lazy" decoding="async"><span>${viewName(pic)}</span></button>`).join('')}</div>`;
      const opener = article.querySelector<HTMLButtonElement>('.collection-picture')!;
      const image = opener.querySelector('img')!;
      const thumbnails = article.querySelectorAll<HTMLButtonElement>('.collection-thumbnail');
      let selected = 0;
      const select = (index: number) => {
        selected = index;
        const pic = pictures[index];
        image.src = imageUrl(pic.thumbnail ?? pic.src);
        image.alt = pic.alt;
        opener.setAttribute('aria-label', `Open ${collection.name}: ${viewName(pic)} full screen`);
        article.querySelector('.collection-view')!.textContent = viewName(pic);
        article.querySelector('.collection-counter')!.textContent = `${index + 1} / ${pictures.length}`;
        thumbnails.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
      };
      thumbnails.forEach((button, index) => button.onclick = () => select(index));
      opener.onclick = () => open(pictures, selected, opener);
      select(0);
      return article;
    };

    root.replaceChildren();
    const houses = document.createElement('section');
    houses.className = 'gallery-section';
    houses.setAttribute('aria-labelledby', 'house-collections-title');
    houses.innerHTML = '<div class="gallery-section-heading"><h2 id="house-collections-title">House designs</h2><p>Sketch, interior and floor plan</p></div><div class="gallery-collections"></div>';
    const houseGrid = houses.querySelector('.gallery-collections')!;
    const grouped = new Set<Pic>();
    for (const collection of collections) {
      const pictures = pics.filter(pic => pic.src.startsWith(collection.prefix));
      if (!pictures.length) continue;
      pictures.forEach(pic => grouped.add(pic));
      houseGrid.append(createCollection(collection, pictures, '65 m² on one floor'));
    }
    if (grouped.size) root.append(houses);

    const restaurant = pics.filter(pic => pic.src === '../sketches/restaurant.webp' || pic.src.startsWith('restaurant-'));
    restaurant.forEach(pic => grouped.add(pic));
    const playYard = pics.filter(pic => pic.src.startsWith('play-garden') || pic.src.startsWith('play-yard-'));
    playYard.forEach(pic => grouped.add(pic));
    const pool = pics.filter(pic => pic.src === '../sketches/pool_sheet.webp' || pic.src.startsWith('pool-'));
    pool.forEach(pic => grouped.add(pic));
    const pavilion = pics.filter(pic => pic.src.startsWith('community-pavilion-'));
    pavilion.forEach(pic => grouped.add(pic));
    const shared = pics.filter(pic => !grouped.has(pic));
    if (!pool.length && !restaurant.length && !playYard.length && !pavilion.length && !shared.length) return;
    const sharedSection = document.createElement('section');
    sharedSection.className = 'gallery-section';
    sharedSection.setAttribute('aria-labelledby', 'shared-gallery-title');
    sharedSection.innerHTML = '<div class="gallery-section-heading"><h2 id="shared-gallery-title">Shared spaces</h2><p>The pool, restaurant, play yard and community pavilion</p></div><div class="gal"></div>';
    const sharedGrid = sharedSection.querySelector('.gal')!;
    if (pool.length) {
      sharedGrid.before(createCollection({ name: 'Pool', number: 'S02', id: 'pool' }, pool, 'Section 02', true));
    }
    if (restaurant.length) {
      sharedGrid.before(createCollection({ name: 'Restaurant', number: 'S02' }, restaurant, 'Section 02', true));
    }
    if (playYard.length) {
      sharedGrid.before(createCollection({ name: 'Play Yard', number: 'S01' }, playYard, 'Section 01', true));
    }
    if (pavilion.length) {
      sharedGrid.before(createCollection({ name: 'Valora Community Pavilion', number: '14/15', id: 'community-pavilion' }, pavilion, 'Plots 14 and 15 · Three levels', true));
    }
    shared.forEach((pic, index) => {
      const figure = document.createElement('figure');
      if (pic.size) figure.className = pic.size;
      if (pic.fit === 'contain') figure.classList.add('contain');
      const text = esc(pic.caption ?? pic.alt);
      figure.innerHTML = `<button type="button" aria-label="Open: ${text}"><img src="${esc(imageUrl(pic.thumbnail ?? pic.src))}" alt="${esc(pic.alt)}" loading="lazy" decoding="async"></button><figcaption>${text}</figcaption>`;
      const opener = figure.querySelector('button')!;
      opener.onclick = () => open(shared, index, opener);
      sharedGrid.append(figure);
    });
    if (!shared.length) sharedGrid.remove();
    root.append(sharedSection);
    sharedGrid.querySelectorAll('figure').forEach((figure, index) => reveal(figure, index));
  } catch {
    root.innerHTML = '<p class="gallery-error" role="alert">Gallery images could not be loaded. Please reload this page.</p>';
  }
}
