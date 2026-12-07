import * as THREE from 'three';

// Photos for the ground and the valley. Decoded off the main thread where the browser can (ImageBitmap, the same rule
// three's GLTFLoader uses: not Safari, not old Firefox), so a big photo arriving mid-flight costs only its GPU upload.
const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
const safari = /^((?!chrome|android).)*safari/i.test(ua);
const ffOld = /firefox\/(\d+)/i.exec(ua); const firefoxOld = !!ffOld && +ffOld[1] < 98;
const useBitmap = typeof createImageBitmap !== 'undefined' && !safari && !firefoxOld;

/** A colour photo as glTF expects it (no flip, sRGB, repeat wrap unless told, trilinear mipmaps). One fetch() in every
 *  browser, so explore.html can preload the first one with as="fetch" and the request is reused, not repeated. */
export async function loadPhoto(url: string, anisotropy = 1, wrap: THREE.Wrapping = THREE.RepeatWrapping, maxWidth?: number): Promise<THREE.Texture> {
  const res = await fetch(url, { credentials: 'same-origin' });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const blob = await res.blob();
  let img: ImageBitmap | HTMLImageElement;
  // maxWidth (phones, row 62): decoded straight to a smaller size off the main thread (same file, nothing extra to keep in step)
  if (useBitmap) img = await createImageBitmap(blob, { imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none',
    ...(maxWidth ? { resizeWidth: maxWidth, resizeQuality: 'high' } : {}) } as ImageBitmapOptions);
  else {
    const u = URL.createObjectURL(blob); const el = new Image(); el.src = u;
    try { await el.decode(); } finally { URL.revokeObjectURL(u); }
    img = el;
  }
  const t = new THREE.Texture(img as HTMLImageElement); t.needsUpdate = true;
  t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = anisotropy;
  t.wrapS = t.wrapT = wrap; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

/** After the first frame has been shown: two animation frames, then an idle moment (or 200 ms where there is no idle callback). */
export const afterFirstFrame = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => idle().then(r))));
export const idle = () => new Promise<void>((r) => {
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
  if (w.requestIdleCallback) w.requestIdleCallback(() => r(), { timeout: 400 }); else setTimeout(r, 200);
});

/** Give navigation and gestures priority over optional scenery, including between batches. */
export function scenerySchedule(cameraMoving: () => boolean) {
  const events = new AbortController();
  const options = { capture: true, passive: true, signal: events.signal };
  const pointers = new Set<number>();
  let quietAfter = 0;
  const activity = () => { quietAfter = performance.now() + 1800; };
  window.addEventListener('pointerdown', e => { pointers.add(e.pointerId); activity(); }, options);
  const end = (e: PointerEvent) => { pointers.delete(e.pointerId); activity(); };
  window.addEventListener('pointerup', end, options);
  window.addEventListener('pointercancel', end, options);
  window.addEventListener('blur', () => pointers.clear(), options);
  for (const event of ['wheel', 'keydown', 'click']) window.addEventListener(event, activity, options);
  const busy = () => pointers.size > 0 || cameraMoving() || performance.now() < quietAfter;
  async function nextBatch() {
    do {
      while (busy()) {
        await new Promise(resolve => setTimeout(resolve, Math.max(100, quietAfter - performance.now())));
      }
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      await idle();
    } while (busy());
  }
  return { activity, nextBatch, dispose: () => events.abort() };
}

/** Upload every texture under obj to the GPU, one per idle moment, so none is uploaded mid-frame later. */
export async function uploadIdle(renderer: THREE.WebGLRenderer, obj: THREE.Object3D, nextBatch = idle) {
  const seen = new Set<unknown>(); const list: THREE.Texture[] = [];
  obj.traverse((o) => {
    const m = (o as THREE.Mesh).material; if (!m) return;
    for (const mat of Array.isArray(m) ? m : [m]) for (const v of Object.values(mat)) {
      const t = v as THREE.Texture; if (t && t.isTexture && !seen.has(t.source)) { seen.add(t.source); list.push(t); }
    }
  });
  for (const t of list) { await nextBatch(); renderer.initTexture(t); }
}
