// A quiet hint when the browser draws the 3D in software (hardware acceleration off or unavailable): the explorer then
// runs at a frame every few seconds. Shown once per browser until closed; never on a real GPU.
const KEY = 'valora.gpuhint.closed';
const SOFT = /swiftshader|llvmpipe|softpipe|software|basic render driver/i;

/** true when this page's 3D runs on a software renderer */
export function softwareGL(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const r = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
    if (SOFT.test(r)) return true;
  } catch { /* no renderer string: the probe below decides */ }
  // the browser refuses a context that would be slow (a software fallback) when asked to fail on a major performance caveat
  try {
    const c = document.createElement('canvas');
    const g = (c.getContext('webgl2', { failIfMajorPerformanceCaveat: true }) ?? c.getContext('webgl', { failIfMajorPerformanceCaveat: true })) as WebGLRenderingContext | null;
    if (!g) return true;
    g.getExtension('WEBGL_lose_context')?.loseContext();
  } catch { return true; }
  return false;
}

/** where the setting lives, for desktop Chromium browsers and Firefox; null elsewhere (Safari, phones) */
function settingPath(): string | null {
  if (matchMedia('(pointer: coarse)').matches) return null;
  const ua = navigator.userAgent;
  if (/Firefox\//.test(ua)) return 'Settings → General → Performance';
  if (/Edg\//.test(ua)) return 'Settings → System and performance → Use graphics acceleration when available';
  if (/Chrome\//.test(ua)) return 'Settings → System → Use graphics acceleration when available';
  return null;
}

export function gpuHint(gl: WebGLRenderingContext | WebGL2RenderingContext) {
  try { if (localStorage.getItem(KEY)) return; } catch { /* storage blocked: still show it */ }
  if (!softwareGL(gl)) return;
  const el = document.createElement('aside');
  el.id = 'gpuhint'; el.setAttribute('role', 'status'); el.setAttribute('aria-label', 'Graphics hint');
  const path = settingPath();
  el.innerHTML = `<p>For the smoothest 3D, turn on hardware acceleration in your browser settings.</p>${path ? `<p class="gh-path"></p>` : ''}
    <button type="button" class="x" aria-label="Close the hint"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15"/></svg></button>`;
  if (path) el.querySelector('.gh-path')!.textContent = path;
  el.querySelector('button')!.addEventListener('click', () => {
    el.classList.remove('on'); try { localStorage.setItem(KEY, '1'); } catch { /* nothing to remember it in */ }
    setTimeout(() => el.remove(), 400);
  });
  document.body.appendChild(el);
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('on')));
}
