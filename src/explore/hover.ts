import * as THREE from 'three';
import type { Plot } from './estate';
import { gardenU, plotCode } from './garden';

// Hover craft (2026-12-06, Kaiser: "when I hover on a section, it highlights the whole section and it pops up a bit
// more"). Drives the ground shader's hover uniforms (garden.ts): a section warms and reads raised, the others ease
// darker; a plot warms. Every change eases with the site's curve over ~300 ms (critically damped, no overshoot), and
// reduced motion makes it instant. A 1 m lift of real geometry is under a pixel from the estate view, so the lift is
// drawn as light: a bright inner edge and a soft shadow just outside the section.
export interface Hover {
  section: (s: number) => void;               // 0 = none
  plot: (p: Plot | null) => void;
  flash: (s: number, ms: number) => void;     // phone tap / section button: the highlight plays during the flight
  update: (dt: number, focusedSection: number) => boolean;            // true while easing (render)
}

export function createHover(): Hover {
  const target = new THREE.Vector3(), cur = gardenU.uSecHover.value;
  let plotT = 0; const ph = gardenU.uPlotHover.value;
  let flashUntil = 0, flashSec = 0;
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const setSec = (s: number) => { target.set(s === 1 ? 1 : 0, s === 2 ? 1 : 0, s === 3 ? 1 : 0); };
  let hoverSec = 0;
  return {
    section(s) { hoverSec = s; if (performance.now() > flashUntil) setSec(s); },
    plot(p) {
      const code = p ? plotCode.get(p.id) : undefined;
      if (code === undefined) { plotT = 0; return; }
      if (ph.x !== code) {
        ph.x = code; ph.y = 0;
        let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
        for (const [x, z] of p!.outline) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
        gardenU.uPlotBox.value.set(x0 - 1, z0 - 1, x1 + 1, z1 + 1);
      }
      plotT = 1;
    },
    flash(s, ms) { flashSec = s; flashUntil = performance.now() + ms; setSec(s); },
    update(dt, focusedSection) {
      if (flashSec && performance.now() > flashUntil) { flashSec = 0; setSec(hoverSec); }
      const k = reduce() ? 1 : 1 - Math.exp(-dt / 0.085);   // ~300 ms to settle
      const dim = gardenU.uContextDim.value;
      const gold = gardenU.uGoldFocus;
      const goalGold = focusedSection === 3 ? 1 : 0;
      let moving = Math.abs(goalGold - gold.value) > 0.002;
      gold.value = moving ? gold.value + (goalGold - gold.value) * k : goalGold;
      for (let i = 0; i < 3; i++) {
        const goal = focusedSection && focusedSection !== 3 && focusedSection !== i + 1 ? 1 : 0;
        const value = dim.getComponent(i);
        const easing = Math.abs(goal - value) > 0.002;
        dim.setComponent(i, easing ? value + (goal - value) * k : goal);
        moving ||= easing;
      }
      for (const c of ['x', 'y', 'z'] as const) {
        const d = target[c] - cur[c]; if (Math.abs(d) > 0.002) { cur[c] += d * k; moving = true; } else cur[c] = target[c];
      }
      const d = plotT - ph.y; if (Math.abs(d) > 0.002) { ph.y += d * k; moving = true; } else ph.y = plotT;
      return moving;
    },
  };
}
