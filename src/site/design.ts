import '../styles/tokens.css';
import './site.css';
import '../explore/explore.css';

const box = document.getElementById('frames');
fetch(new URL('media/design/index.json', document.baseURI).href).then((r) => (r.ok ? r.json() : [])).catch(() => [])
  .then((list: { src: string; alt: string }[]) => {
    if (!box) return;
    if (!list.length) { box.innerHTML = '<p style="color:var(--ink-2)">No frames yet.</p>'; return; }
    box.innerHTML = list.map((f) => `<figure style="margin:0"><img src="media/design/${f.src}" alt="${f.alt}" loading="lazy"><figcaption style="font-size:var(--t-xs);color:var(--ink-2);margin-top:6px">${f.alt}</figcaption></figure>`).join('');
  });
